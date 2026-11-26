#!/usr/bin/env bash
# ============================================================================
# M2/M3 吞错门禁自测（`scripts/check-silent-errors.mjs` 的回归防线）
#
# 作用：用**一次性临时 git 仓库**构造各类代码 diff，断言
#       ① 退出码符合预期（0 无 FAIL / 1 有 FAIL / 2 无法判定）
#       ② stdout 里出现（或不出现）对应证据行
#       覆盖：无改动 / 新增空 catch / 新增 catch 只 return null / 新增 catch 只 return /
#             新增 `.catch(() => {})` / 注释填满的空 catch / catch 有真实处理（反例）/
#             新增 Rust 空 arm / 新增 `let _ =`（只 WARN）/ 只改存量 /
#             --base 无效 / 未知参数
#
# 用法：bash scripts/check-silent-errors-selftest.sh [--verbose]
# 退出码：0 = 全部 PASS ｜ 1 = 有 FAIL（逐条打印实际输出）｜ 2 = 用法错误 / 缺依赖
#
# 隔离性：全部用例在 ${TMPDIR:-/tmp} 下的临时仓库里跑，**不触碰主仓工作区**，结束即删。
# 依赖：只用 bash + git + node。
# 兼容性：Git Bash（Windows）与 ubuntu-latest。
# ============================================================================

set -uo pipefail

readonly PROG="check-silent-errors-selftest"
readonly USAGE="用法: bash scripts/check-silent-errors-selftest.sh [--verbose]"

VERBOSE=0
if [[ "${1:-}" == "--verbose" ]]; then
  VERBOSE=1
elif [[ -n "${1:-}" ]]; then
  echo "[${PROG}] 错误：未知参数 $1" >&2
  echo "[${PROG}] ${USAGE}" >&2
  exit 2
fi

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || {
  echo "[${PROG}] 错误：当前目录不是 git 仓库" >&2; exit 2; }
CHECKER="$ROOT/scripts/check-silent-errors.mjs"
[[ -f "$CHECKER" ]] || { echo "[${PROG}] 错误：找不到 $CHECKER" >&2; exit 2; }
command -v node >/dev/null 2>&1 || { echo "[${PROG}] 错误：PATH 里没有 node" >&2; exit 2; }

TMPBASE="${TMPDIR:-/tmp}"
[[ -d /tmp ]] && TMPBASE="/tmp"

REPO="$(mktemp -d "${TMPBASE}/check-silent-case.XXXXXX")" || {
  echo "[${PROG}] 错误：无法创建临时目录" >&2; exit 2; }
cleanup() { rm -rf "$REPO" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

BASE=""
CASE_TOTAL=0
CASE_PASS=0
CASE_FAIL=0
FAIL_NAMES=()

# ── 临时仓库工具 ────────────────────────────────────────────────────────────

put() {
  local rel="$1" content="${2:-}"
  mkdir -p "$REPO/$(dirname "$rel")" 2>/dev/null
  printf '%s\n' "$content" > "$REPO/$rel"
}

commit_base() {
  ( cd "$REPO" && git add -A >/dev/null 2>&1 && git commit -qm 'baseline' >/dev/null 2>&1 )
}

# 基线 TS：文件里**已经**有一个「catch 只 return null」的存量（用于证明存量不判红）
write_ts_base() {
  mkdir -p "$REPO/src" 2>/dev/null
  cat > "$REPO/src/app.ts" <<'TS'
export function load(): number | null {
  try {
    return risky();
  } catch (err) {
    return null;
  }
}
TS
}

# 基线 Rust：文件里**已经**有 `let _ =` 与 `Err(_) => {}` 的存量
write_rs_base() {
  mkdir -p "$REPO/src-tauri/src" 2>/dev/null
  cat > "$REPO/src-tauri/src/lib.rs" <<'RS'
pub fn run() {
    let _ = something();
    match ok() {
        Err(_) => {}
        _ => {}
    }
}
RS
}

append_ts() { cat >> "$REPO/src/app.ts"; }
append_rs() { cat >> "$REPO/src-tauri/src/lib.rs"; }

write_base_files() {
  write_ts_base
  write_rs_base
}

init_repo() {
  (
    cd "$REPO" || exit 1
    git init -q .
    git config user.email selftest@local
    git config user.name selftest
    git config core.autocrlf false
    git config commit.gpgsign false
  ) >/dev/null 2>&1
  write_base_files
  commit_base
  BASE="$( cd "$REPO" && git rev-parse HEAD )"
}

reset_case() {
  ( cd "$REPO" && git reset --hard -q "$BASE" && git clean -fdq ) >/dev/null 2>&1
}

# ── 断言 ────────────────────────────────────────────────────────────────────

# case_run <用例名> <期望退出码> <输出必须包含|空> <输出必须不含|空> [checker 参数...]
case_run() {
  local name="$1" want_code="$2" want_text="${3:-}" want_absent="${4:-}"
  shift 4
  CASE_TOTAL=$((CASE_TOTAL + 1))

  local out code ok=1 why=""
  out="$( cd "$REPO" && node "$CHECKER" "$@" 2>&1 )"
  code=$?

  if [[ "$code" -ne "$want_code" ]]; then
    ok=0; why="退出码 ${code}≠期望 ${want_code}"
  fi
  if [[ -n "$want_text" ]] && ! printf '%s\n' "$out" | grep -qF -- "$want_text"; then
    ok=0; why="${why} 输出里没有「${want_text}」"
  fi
  if [[ -n "$want_absent" ]] && printf '%s\n' "$out" | grep -qF -- "$want_absent"; then
    ok=0; why="${why} 误命中「${want_absent}」"
  fi

  if [[ "$ok" -eq 1 ]]; then
    CASE_PASS=$((CASE_PASS + 1))
    echo "PASS  ${name}"
    [[ "$VERBOSE" -eq 1 ]] && printf '%s\n' "$out" | sed 's/^/      | /'
  else
    CASE_FAIL=$((CASE_FAIL + 1))
    FAIL_NAMES+=("$name")
    echo "FAIL  ${name}（${why}）"
    printf '%s\n' "$out" | sed 's/^/      | /'
  fi
}

# ============================================================================
# 用例
# ============================================================================
init_repo

# S1 无改动 → 0（存量一律不判红；口径与实测量级见 docs/agents/gates-map.md §5）
reset_case
case_run "S1 无改动 → PASS(0)，且打印存量未判定" 0 "存量未判定" "✗" --base "$BASE"

# S2 新增空 catch → 1
reset_case
append_ts <<'TS'

export function emptyCatch(): void {
  try { risky(); } catch { }
}
TS
case_run "S2 新增空 catch → FAIL(1)" 1 "空 catch（M2）" "" --base "$BASE"

# S3 新增 catch 只 return null → 1
reset_case
append_ts <<'TS'

export function nullCatch(): number | null {
  try {
    return risky();
  } catch (e) {
    return null;
  }
}
TS
case_run "S3 新增 catch 只 return null → FAIL(1)" 1 "catch 只 return null/undefined/空（M3）" "" --base "$BASE"

# S4 新增 catch 只 return; → 1
reset_case
append_ts <<'TS'

export function bareReturnCatch(): void {
  try { risky(); } catch { return; }
}
TS
case_run "S4 新增 catch 只 return; → FAIL(1)" 1 "catch 只 return null/undefined/空（M3）" "" --base "$BASE"

# S5 新增 .catch(() => {}) → 1
reset_case
append_ts <<'TS'

export function promiseSwallow(): void {
  load().catch(() => {});
}
TS
case_run "S5 新增 .catch(() => {}) → FAIL(1)" 1 ".catch 静默吞错（M2）" "" --base "$BASE"

# S6 空 catch 里只有注释（注释不算处理）→ 1
reset_case
append_ts <<'TS'

export function commentCatch(): void {
  try {
    risky();
  } catch (e) {
    // 反正出错了，先不管
  }
}
TS
case_run "S6 空 catch 里只有注释 → FAIL(1)" 1 "空 catch（M2）" "" --base "$BASE"

# S7 catch 里有真实处理（反例：防假红）→ 0
reset_case
append_ts <<'TS'

export function handledCatch(): void {
  try {
    risky();
  } catch (e) {
    console.error(e);
    throw e;
  }
}
TS
case_run "S7 catch 有真实处理 → PASS(0)（反例）" 0 "PASS" "✗" --base "$BASE"

# S8 新增 Rust 空 arm → 1
reset_case
append_rs <<'RS'

pub fn emptyArm() {
    match ok() {
        Err(_) => {}
        _ => {}
    }
}
RS
case_run "S8 新增 Rust Err(_) => {} → FAIL(1)" 1 "Rust 空 arm Err(_) => {}（M2）" "" --base "$BASE"

# S9 新增 let _ = → 0 + WARN
reset_case
append_rs <<'RS'

pub fn ignored() {
    let _ = something();
}
RS
case_run "S9 新增 let _ = → PASS(0)+WARN" 0 "let _ =（WARN）" "" --base "$BASE"

# S10 只改存量（不新增 catch）→ 0
reset_case
cat > "$REPO/src/app.ts" <<'TS'
export function load(): number | null {
  try {
    return riskyTwo();
  } catch (err) {
    return null;
  }
}
TS
case_run "S10 只改存量非 catch 行 → PASS(0)（存量冻结）" 0 "PASS" "✗" --base "$BASE"

# S11 新增注释里出现 catch 与 return null → 0（防假红：注释不是代码）
reset_case
append_ts <<'TS'

// 说明：catch 里只 return null 等于吞错，不要再这么写
export function documentedRule(): number {
  return 1;
}
TS
case_run "S11 新增注释提到 catch/return null → PASS(0)（防假红）" 0 "PASS" "✗" --base "$BASE"

# S12 catch 块内字符串里含花括号，且真有日志 → 0（花括号配对不许被字符串骗到）
reset_case
append_ts <<'TS'

export function loggedCatch(): number {
  try {
    return risky();
  } catch (e) {
    console.error("} 解析失败：{", e);
    return -1;
  }
}
TS
case_run "S12 catch 块里字符串含花括号 → PASS(0)（配对不吃字符串）" 0 "PASS" "✗" --base "$BASE"

# S13 `.catch(handler)` 无分号，下一行紧跟空函数体 → 0（防假红：不许把后面的块当 catch 块）
reset_case
append_ts <<'TS'

export function chainNoSemi(): void {
  load().catch(reportFailure)
  function helper(): void {
  }
}
TS
case_run "S13 .catch(handler) 后跟空函数体 → PASS(0)（防假红）" 0 "PASS" "✗" --base "$BASE"

# S14 --base 无效 → 2（绝不静默放行）
reset_case
case_run "S14 无效 --base → 用法错(2)" 2 "无效的 --base 引用" "" --base nosuch-ref-xyz

# S15 未知参数 → 2
reset_case
case_run "S15 未知参数 --nope → 用法错(2)" 2 "用法" "" --nope

# ============================================================================
# P0 回归组：未跟踪的新文件（`git diff` 看不到它们）
# 来源：用 scripts/canary/bad-diff-silent-catch.patch 注入「新建文件 + 空 catch」
#       实测返回 PASS —— 新建文件正是空 catch 最常见的进入方式。
# 规矩：这一组**必须存在**，而且必须点名文件路径，否则 P0 假绿会复发。
# ============================================================================
# S16 新增文件（未跟踪）里写空 catch → 1，且点名该文件
reset_case
mkdir -p "$REPO/src/lib/__canary__" 2>/dev/null
cat > "$REPO/src/lib/__canary__/silentPref.ts" <<'TS'
export function readPref(raw: string | null): string {
  try {
    const parsed = JSON.parse(raw ?? "{}");
    return String(parsed.value ?? "");
  } catch (e) { }
  return "";
}
TS
case_run "S16 新增文件（未跟踪）里的空 catch → FAIL(1) 且点名文件" 1 "src/lib/__canary__/silentPref.ts:5 空 catch（M2）" "" --base "$BASE"

# S17 新增文件（未跟踪）里 catch 有真实处理 → 0（防假红）
reset_case
mkdir -p "$REPO/src/lib" 2>/dev/null
cat > "$REPO/src/lib/newHandled.ts" <<'TS'
export function readPref(raw: string | null): string {
  try {
    const parsed = JSON.parse(raw ?? "{}");
    return String(parsed.value ?? "");
  } catch (e) {
    console.error("prefs 解析失败", e);
    return "";
  }
}
TS
case_run "S17 新增文件（未跟踪）里 catch 有真实处理 → PASS(0)（防假红）" 0 "PASS" "✗" --base "$BASE"

# S18 新增 Rust 文件（未跟踪）里的空 arm → 1
reset_case
mkdir -p "$REPO/src-tauri/src" 2>/dev/null
cat > "$REPO/src-tauri/src/newmod.rs" <<'RS'
pub fn read() {
    match load() {
        Err(_) => {}
        _ => {}
    }
}
RS
case_run "S18 新增 Rust 文件（未跟踪）里的空 arm → FAIL(1)" 1 "src-tauri/src/newmod.rs:3 Rust 空 arm Err(_) => {}（M2）" "" --base "$BASE"

# ============================================================================
# 汇总
# ============================================================================
echo ""
echo "[${PROG}] ================= 汇总 ================="
echo "PASS ${CASE_PASS} / FAIL ${CASE_FAIL}（共 ${CASE_TOTAL} 例）"

if [[ "$CASE_FAIL" -eq 0 ]]; then
  echo "[${PROG}] 通过：新增空 catch / 只 return null / .catch 静默吞错 / Rust 空 arm 必红；存量与 let _ = 不判红"
  exit 0
fi

echo "[${PROG}] 失败用例："
for n in ${FAIL_NAMES[@]+"${FAIL_NAMES[@]}"}; do echo "  - $n"; done
echo "[${PROG}] 门禁与设计不一致 → 修 scripts/check-silent-errors.mjs，不许改用例迁就脚本"
exit 1
