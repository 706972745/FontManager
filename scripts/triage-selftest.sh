#!/usr/bin/env bash
# ============================================================================
# M15 判级引擎自测（手册 3.2 末段：判级规则本身必须可测试）
#
# 作用：用**临时 git 仓库**构造符合 / 不符合各条规则的 diff，断言
#       ① `scripts/triage.sh` 退出码符合预期（0 fast / 1 slow）
#       ② stdout 里出现（或不出现）对应 `S<n>` 证据行
#       用例直接照 docs/agents/triage-rules.md §5「自测正反例表」，
#       每条规则 1 正例 + 1 反例；S3/S4/S6/S7 的边界反例必须有。
#       另加「回归用例组」（删除 D 状态 + S4 依赖区段边界）与 2 个边界用例。
#
# 用法：bash scripts/triage-selftest.sh [--verbose]
# 退出码：0 = 全部 PASS ｜ 1 = 有 FAIL（逐条打印实际输出）｜ 2 = 用法错误 / 找不到 triage.sh
#
# 隔离性：全部用例在 ${TMPDIR:-/tmp} 下的临时仓库里跑，**不触碰主仓工作区**，用例结束即删。
# 兼容性：Git Bash（Windows）与 ubuntu-latest（纯 bash + git + grep）。
# ============================================================================

set -uo pipefail

readonly PROG="triage-selftest"
VERBOSE=0
[[ "${1:-}" == "--verbose" ]] && VERBOSE=1

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || {
  echo "[${PROG}] 错误：当前目录不是 git 仓库" >&2; exit 2; }
TRIAGE="$ROOT/scripts/triage.sh"
[[ -f "$TRIAGE" ]] || { echo "[${PROG}] 错误：找不到 $TRIAGE" >&2; exit 2; }

TMPBASE="${TMPDIR:-/tmp}"
[[ -d /tmp ]] && TMPBASE="/tmp"

CASE_TOTAL=0
CASE_PASS=0
CASE_FAIL=0
FAIL_NAMES=()

# ── 临时仓库工具 ────────────────────────────────────────────────────────────
new_repo() {
  REPO="$(mktemp -d "${TMPBASE}/triage-case.XXXXXX")" || {
    echo "[${PROG}] 错误：无法创建临时目录" >&2; exit 2; }
  (
    cd "$REPO" || exit 1
    git init -q .
    git config user.email selftest@local
    git config user.name selftest
    git config core.autocrlf false
    git config commit.gpgsign false
  ) >/dev/null 2>&1
}

# 写文件（自动建父目录）：put <相对路径> <内容>
put() {
  local p="$1" c="${2:-}"
  mkdir -p "$REPO/$(dirname "$p")" 2>/dev/null
  printf '%s\n' "$c" > "$REPO/$p"
}

# 追加一行：app <相对路径> <内容>
app() {
  local p="$1" c="${2:-}"
  mkdir -p "$REPO/$(dirname "$p")" 2>/dev/null
  printf '%s\n' "$c" >> "$REPO/$p"
}

commit_base() {
  ( cd "$REPO" && git add -A >/dev/null 2>&1 && git commit -qm 'baseline' >/dev/null 2>&1 )
}

# ── 断言 ────────────────────────────────────────────────────────────────────
# check <用例名> <期望退出码> <必须出现的规则号|空> <必须不出现的规则号|空>
# 证据行形如 `  - S12 治理文件 AGENTS.md`；用 `^  - S1 ` 匹配可避免 S1 误命中 S10
CARD_FILE=""

check() {
  local name="$1" want_exit="$2" want_has="${3:-}" want_lack="${4:-}"
  CASE_TOTAL=$((CASE_TOTAL + 1))

  local out code
  if [[ -n "$CARD_FILE" ]]; then
    out="$( cd "$REPO" && bash "$TRIAGE" --base HEAD --card "$CARD_FILE" 2>&1 )"
    code=$?
  else
    out="$( cd "$REPO" && bash "$TRIAGE" --base HEAD 2>&1 )"
    code=$?
  fi

  local ok=1 why=""
  if [[ "$code" -ne "$want_exit" ]]; then
    ok=0; why="退出码 ${code}≠期望 ${want_exit}"
  fi
  # 证据行形如 `  - S12 治理文件 …` / `  - S8=是（…）`：
  # 用 `($|[^0-9])` 收尾，既能匹配 S8=是，又能避免 S1 误命中 S10/S12。
  if [[ -n "$want_has" ]] && ! printf '%s\n' "$out" | grep -qE "^  - ${want_has}($|[^0-9])"; then
    ok=0; why="${why} 缺证据行「${want_has}」"
  fi
  if [[ -n "$want_lack" ]] && printf '%s\n' "$out" | grep -qE "^  - ${want_lack}($|[^0-9])"; then
    ok=0; why="${why} 误命中「${want_lack}」"
  fi

  if [[ "$ok" -eq 1 ]]; then
    CASE_PASS=$((CASE_PASS + 1))
    echo "PASS  ${name}"
    [[ "$VERBOSE" -eq 1 ]] && printf '%s\n' "$out" | sed 's/^/      | /'
  else
    CASE_FAIL=$((CASE_FAIL + 1))
    FAIL_NAMES+=("$name")
    echo "FAIL  ${name} ——${why}"
    printf '%s\n' "$out" | sed 's/^/      | /'
  fi

  CARD_FILE=""
  rm -rf "$REPO" 2>/dev/null || true
}

# check_cmd <用例名> <期望退出码> <输出必须包含的文本|空> <triage.sh 参数...>
# 用于「不靠 S 编号断言」的边界用例（无效 ref / 未提供 --card）
check_cmd() {
  local name="$1" want_exit="$2" want_text="${3:-}"
  shift 3 || true
  CASE_TOTAL=$((CASE_TOTAL + 1))

  local out code
  out="$( cd "$REPO" && bash "$TRIAGE" "$@" 2>&1 )"
  code=$?

  local ok=1 why=""
  if [[ "$code" -ne "$want_exit" ]]; then
    ok=0; why="退出码 ${code}≠期望 ${want_exit}"
  fi
  if [[ -n "$want_text" ]] && ! printf '%s\n' "$out" | grep -qF "$want_text"; then
    ok=0; why="${why} 输出里没有「${want_text}」"
  fi

  if [[ "$ok" -eq 1 ]]; then
    CASE_PASS=$((CASE_PASS + 1))
    echo "PASS  ${name}"
    [[ "$VERBOSE" -eq 1 ]] && printf '%s\n' "$out" | sed 's/^/      | /'
  else
    CASE_FAIL=$((CASE_FAIL + 1))
    FAIL_NAMES+=("$name")
    echo "FAIL  ${name} ——${why}"
    printf '%s\n' "$out" | sed 's/^/      | /'
  fi
  # 注意：这里**不删仓库**——check_cmd 允许对同一仓库连跑多个边界用例，
  # 由调用方在用例组末尾显式 `rm -rf "$REPO"`。
}

# ============================================================================
# S1 承重墙
# ============================================================================
new_repo
put "src/state/fontStore.ts" 'export const a = 1;'
put "src/components/FamilyCard.tsx" 'export const card = 1;'
commit_base
app "src/state/fontStore.ts" 'export const a = 2;'
check "S1+ 改 fontStore.ts 一行" 1 "S1" ""

new_repo
put "src/components/FamilyCard.tsx" 'export const card = 1;'
commit_base
app "src/components/FamilyCard.tsx" 'export const card = 2;'
check "S1- 只改普通组件" 0 "" "S1"

# ============================================================================
# S2 app.css 的 qb-radius（app.css 不进 S1）
# ============================================================================
new_repo
put "src/app.css" '.qb { border-radius: var(--qb-radius, 8px); }
.tag-row { color: #111; }'
commit_base
put "src/app.css" '.qb { border-radius: var(--qb-radius, 4px); }
.tag-row { color: #111; }'
check "S2+ app.css 改 qb-radius 数值" 1 "S2" "S1"

new_repo
put "src/app.css" '.qb { border-radius: var(--qb-radius, 8px); }
.tag-row { color: #111; }'
commit_base
put "src/app.css" '.qb { border-radius: var(--qb-radius, 8px); }
.tag-row { color: #222; }'
check "S2- app.css 只改颜色（无 qb-radius 增删行）" 0 "" "S2"

# ============================================================================
# S3 跨边界（模块桶 ≥3 且两侧）
# ============================================================================
new_repo
put "src/lib/ipc.ts" 'export const ipc = 1;'
put "src/components/X.tsx" 'export const X = 1;'
put "src-tauri/src/api.rs" 'pub fn hello() {}'
commit_base
app "src/lib/ipc.ts" 'export const ipc = 2;'
app "src/components/X.tsx" 'export const X = 2;'
app "src-tauri/src/api.rs" 'pub fn hello2() {}'
check "S3+ 前端两侧 3 桶" 1 "S3" ""

new_repo
for i in 1 2 3 4 5; do put "src/lib/f$i.ts" "export const f$i = 1;"; done
commit_base
for i in 1 2 3 4 5; do app "src/lib/f$i.ts" "export const f$i = 2;"; done
check "S3- 只改 src/lib 下 5 个文件（1 桶）" 0 "" "S3"

# ============================================================================
# S4 依赖（scripts 字段反例必须不命中）
# ============================================================================
new_repo
put "package.json" '{
  "name": "demo",
  "scripts": {
    "build": "tsc && vite build"
  },
  "devDependencies": {
    "typescript": "^5.0.0"
  }
}'
commit_base
put "package.json" '{
  "name": "demo",
  "scripts": {
    "build": "tsc && vite build"
  },
  "devDependencies": {
    "typescript": "^5.0.0",
    "left-pad": "1.3.0"
  }
}'
check "S4+ devDependencies 加一行" 1 "S4" ""

new_repo
put "package.json" '{
  "name": "demo",
  "scripts": {
    "build": "tsc && vite build"
  },
  "devDependencies": {
    "typescript": "^5.0.0"
  }
}'
commit_base
put "package.json" '{
  "name": "demo",
  "scripts": {
    "build": "tsc && vite build --minify"
  },
  "devDependencies": {
    "typescript": "^5.0.0"
  }
}'
check "S4- 只改 scripts 字段（§5 反例）" 0 "" "S4"

# ============================================================================
# S5 对外契约
# ============================================================================
new_repo
put "src/lib/ipc.ts" 'export interface FontFace {
  family: string;
}'
put "src/lib/faceName.ts" 'export function parseName(raw: string) { return raw; }'
commit_base
put "src/lib/ipc.ts" 'export interface FontFace {
  family: string;
  subfamily: string;
}'
check "S5+ ipc.ts 的 export interface 加字段" 1 "S5" ""

new_repo
put "src/lib/faceName.ts" 'export function parseName(raw: string) { return raw; }'
commit_base
put "src/lib/faceName.ts" 'export function parseName(raw: string, strict: boolean) { return raw; }'
check "S5- 私有模块内部函数改签名" 0 "" "S5"

# ============================================================================
# S6 权限点 / 数据迁移（词边界）
# ============================================================================
new_repo
put "src/lib/loader.ts" 'export const x = 1;'
commit_base
app "src/lib/loader.ts" 'export const p = data_root();'
check "S6+ 新增文件出现 data_root( 调用" 1 "S6" ""

new_repo
put "src/lib/naming.ts" 'export const a = 1;'
commit_base
app "src/lib/naming.ts" 'export const b = data_room(); export const c = data_rooms;'
check "S6- 变量名 data_room / data_rooms（不误伤）" 0 "" "S6"

# S-1.1 新增反例（§5 S6-b）：文档正文引用字面量 ≠ 权限变更
new_repo
put "docs/agents/metrics.md" '# 度量'
put "src/lib/a.ts" 'export const a = 1;'
commit_base
app "docs/agents/metrics.md" '权限表叫 PERMS，数据根由 data_root( ) 解析。'
check "S6-b docs/ 正文出现 PERMS 与 data_root( → 不命中" 0 "" "S6"

# ============================================================================
# S7 规模（严格大于；边界反例 10 文件 / 500 行 必须不命中）
# ============================================================================
new_repo
for i in $(seq 1 11); do put "src/components/C$i.tsx" "export const C$i = 1;"; done
commit_base
for i in $(seq 1 11); do
  { for j in 1 2 3; do echo "export const C${i}_$j = $j;"; done; } >> "$REPO/src/components/C$i.tsx"
done
check "S7+ 11 文件（>10）" 1 "S7" ""

new_repo
for i in $(seq 1 10); do put "src/components/D$i.tsx" "export const D$i = 1;"; done
commit_base
for i in $(seq 1 10); do
  { for j in $(seq 1 50); do echo "export const D${i}_$j = $j;"; done; } >> "$REPO/src/components/D$i.tsx"
done
check "S7- 10 文件 / 500 行（正好等于阈值，严格大于才命中）" 0 "" "S7"

# ============================================================================
# S8 卡片声明项（机械不可判）
# ============================================================================
CARD_FILE="$(mktemp "${TMPBASE}/triage-card-yes.XXXXXX")"
printf '## 任务卡：自测\n- 通道：fast\n- S8=是\n' > "$CARD_FILE"
new_repo
put "src/lib/a.ts" 'export const a = 1;'
commit_base
app "src/lib/a.ts" 'export const a = 2;'
check "S8+ 任务卡写 S8=是" 1 "S8" ""
rm -f "$CARD_FILE" 2>/dev/null || true

CARD_FILE="$(mktemp "${TMPBASE}/triage-card-no.XXXXXX")"
printf '## 任务卡：自测\n- 通道：fast\n- S8=否\n' > "$CARD_FILE"
new_repo
put "src/lib/a.ts" 'export const a = 1;'
commit_base
app "src/lib/a.ts" 'export const a = 2;'
check "S8- 任务卡写 S8=否" 0 "" "S8"
rm -f "$CARD_FILE" 2>/dev/null || true

# ============================================================================
# S9 运行数据
# ============================================================================
new_repo
put "src-tauri/src/store.rs" 'pub fn load() {}'
put "src/lib/notes.ts" 'export const n = 1;'
commit_base
app "src-tauri/src/store.rs" 'pub fn load() { let d = ZFM_DATA_DIR; }'
check "S9+ store.rs 出现 ZFM_DATA_DIR" 1 "S9" ""

new_repo
put "src/lib/notes.ts" 'export const n = 1;'
commit_base
app "src/lib/notes.ts" '// state.json 里的文案字段名调整（纯注释）'
check "S9- 只改注释（剔除纯注释后不命中）" 0 "" "S9"

# S-1.1 新增反例（§5 S9-b）：文档正文提到 state.json ≠ 碰运行数据
new_repo
put "docs/agents/metrics.md" '# 度量'
commit_base
app "docs/agents/metrics.md" '坏文件恢复链读 state.json 与 state.corrupt 备份。'
check "S9-b docs/ 正文提到 state.json → 不命中" 0 "" "S9"

# S-1.1 保留的全局口径：`data/` 前缀不分文件类型
new_repo
put "data/fixtures/a.txt" 'x'
commit_base
app "data/fixtures/a.txt" 'y'
check "S9-c data/ 路径口径保持全局（非代码文件也命中）" 1 "S9" ""

# ============================================================================
# S10 安装器 / 权限表 / 发版链
# ============================================================================
new_repo
put ".github/workflows/release.yml" 'jobs: {}'
put "tools/nsis-fork-audit.js" 'export const audit = 1;'
commit_base
app ".github/workflows/release.yml" 'on: push'
check "S10+ 改 release.yml" 1 "S10" ""

new_repo
put "tools/nsis-fork-audit.js" 'export const audit = 1;'
commit_base
app "tools/nsis-fork-audit.js" 'export const audit = 2;'
check "S10- 改 tools/ 下审计脚本（非安装器产物）" 0 "" "S10"

# ============================================================================
# S11 动效令牌（仅注释变动不命中）
# ============================================================================
new_repo
put "src/design/tokens.css" ':root { --t-quick: 180ms; }'
commit_base
put "src/design/tokens.css" ':root { --t-quick: 200ms; }'
check "S11+ tokens.css 改令牌数值" 1 "S11" ""

new_repo
put "src/design/tokens.css" '/* 说明：速览动效 */ 
:root { --t-quick: 180ms; }'
commit_base
put "src/design/tokens.css" '/* 说明：速览动效，文案修正 */ 
:root { --t-quick: 180ms; }'
check "S11- tokens.css 只改注释（令牌行一字未动）" 1 "" "S11"

# ============================================================================
# S12 治理文件 / 判级规则自身
# ============================================================================
new_repo
put "CODEOWNERS" 'src/main.tsx @owner'
put "docs/agents/metrics.md" '# 度量'
commit_base
app "CODEOWNERS" 'src/App.tsx @owner'
check "S12+ 改 CODEOWNERS" 1 "S12" ""

new_repo
put "docs/agents/metrics.md" '# 度量'
commit_base
app "docs/agents/metrics.md" '- 新增采集口径'
check "S12- 改 docs/agents/metrics.md（非治理清单）" 0 "" "S12"

# ============================================================================
# 回归用例组：删除（D）状态 + S4 依赖区段边界
# 来源：QA 期 2 验收 D-01（P0：`--diff-filter=ACMR` 把删除过滤掉 → 删承重墙判 fast 假绿）
#       与 D-03（P1：package.json 依赖区段边界按花括号配对才算，改 dependencies 之后的
#       `main` 曾被误判成 S4）。
# 规矩：这三条删除用例**必须存在**——删除是"最危险又最容易漏"的改动类型，
#       29 例时代正是因为一例都没覆盖删除，P0 假绿才没被自测发现。
# ============================================================================
new_repo
put "src/state/fontStore.ts" 'export const a = 1;'
put "src/components/FamilyCard.tsx" 'export const card = 1;'
commit_base
( cd "$REPO" && git rm -q src/state/fontStore.ts )
check "D1 删除承重墙文件 fontStore.ts → S1（D-01）" 1 "S1" ""

new_repo
for i in $(seq 1 12); do put "src/components/C$i.tsx" "export const C$i = 1;"; done
commit_base
( cd "$REPO" && git rm -q -r src/components )
check "D2 删除 12 个文件 → S7 规模（D-01）" 1 "S7" ""

new_repo
put "src/lib/perm.ts" 'export const p = perm_for(x);'
put "src/components/FamilyCard.tsx" 'export const card = 1;'
commit_base
( cd "$REPO" && git rm -q src/lib/perm.ts )
check "D3 删除含 perm_for( 的普通文件 → S6（删除行内容取自基线原文）" 1 "S6" ""

new_repo
put "package.json" '{
  "name": "demo",
  "dependencies": {
    "typescript": "^5.0.0"
  },
  "main": "dist/index.js"
}'
commit_base
put "package.json" '{
  "name": "demo",
  "dependencies": {
    "typescript": "^5.0.0"
  },
  "main": "dist/main.js"
}'
check "D4 改 dependencies 之后的 main（区段边界，D-03）" 0 "" "S4"

# ── S-1.3：路径类规则的重命名口径（§5 S1-r 正反例）─────────────────────────
# `git mv` 若被识别成 R 就只输出新路径 → 把承重墙换个名字搬走即可绕过 S1。
# 规则表 S-1.3 §2 写死取法：一律 `git diff --name-only --no-renames <base>`（R 拆回 D + A）。
new_repo
put "src/state/fontStore.ts" 'export const a = 1;'
put "src/components/FamilyCard.tsx" 'export const card = 1;'
commit_base
( cd "$REPO" && git mv src/state/fontStore.ts src/state/fontStore2.ts )
check "S1-r+ git mv 承重墙文件（旧路径仍命中 S1）" 1 "S1 承重墙 src/state/fontStore.ts" ""

new_repo
put "src/components/A.tsx" 'export const A = 1;'
put "src/components/Keep.tsx" 'export const keep = 1;'
commit_base
( cd "$REPO" && git mv src/components/A.tsx src/components/B.tsx )
check "S1-r- git mv 普通组件（两端都不在承重墙表 → fast）" 0 "" "S1"

# ============================================================================
# 边界用例（不属 S1–S12，但门禁必须「绝不静默放行」）
# ============================================================================
new_repo
put "src/lib/a.ts" 'export const a = 1;'
commit_base
check_cmd "E1 无效 --base 引用 → exit 2（不静默放行）" 2 "无效的 --base 引用" --base nosuch-ref-xyz
check_cmd "E2 未提供 --card → fast，且留痕写明 S8 未判" 0 "S8 未判" --base HEAD
rm -rf "$REPO" 2>/dev/null || true

# ============================================================================
# 汇总
# ============================================================================
echo ""
echo "[${PROG}] ================= 汇总 ================="
echo "PASS ${CASE_PASS} / FAIL ${CASE_FAIL}（共 ${CASE_TOTAL} 例）"

if [[ "$CASE_FAIL" -eq 0 ]]; then
  echo "[${PROG}] 通过：S1–S12 正反例全部符合 triage-rules.md §5"
  exit 0
fi

echo "[${PROG}] 失败用例："
for n in "${FAIL_NAMES[@]}"; do echo "  - $n"; done
echo "[${PROG}] 判级引擎与规则表不一致 → 修 scripts/triage.sh，不许改规则表迁就脚本（triage-rules.md 是唯一权威）"
exit 1
