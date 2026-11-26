#!/usr/bin/env bash
# ============================================================================
# M11 · 文档新鲜度检查（手册第一部分 1.2 机械防线 M11）
#
# 作用：扫描 `AGENTS.md` 与 `docs/agents/rules/*.md` 里出现的**仓库内路径引用**，
#       被引用的文件/目录若已不存在 → 报警并以 1 退出。
#       为什么只管这两处：它们是 Agent 每会话必读的入口，腐化的路径会直接制造
#       「幻觉路径」——Agent 按文档去找一个已被删掉的文件，是最典型的返工来源。
#
# 用法：
#   bash scripts/check-doc-freshness.sh [--verbose]
#
# 退出码：
#   0 = 无失效引用
#   1 = 存在失效引用（逐条打印 文件:行号 与失效路径）
#   2 = 用法错误 / 未在 git 仓库内
#
# 兼容性：Git Bash（Windows）与 ubuntu-latest 均可运行（纯 bash + grep/sed）。
#
# 已知取舍（刻意为之，避免假阳性）：
#   - 只检查**反引号内**的路径，正文里的自然语言不猜；
#   - 含通配符 `*` `?`、占位符 `<...>`、`YYYY-MM-DD` 的引用跳过；
#   - `:行号` / `:起-止` 后缀在检查前剥离（文档会写 `tests/x.test.ts:18-29`）。
# ============================================================================

set -uo pipefail

readonly PROG="check-doc-freshness"
VERBOSE=0
[[ "${1:-}" == "--verbose" ]] && VERBOSE=1

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || {
  echo "[${PROG}] 错误：当前目录不是 git 仓库" >&2
  exit 2
}
cd "$ROOT" || { echo "[${PROG}] 错误：无法进入仓库根 $ROOT" >&2; exit 2; }

# 被扫描的文档（手册 M11 的巡检范围：规则文件 + 根 AGENTS.md）
TARGETS=()
[[ -f AGENTS.md ]] && TARGETS+=("AGENTS.md")
for f in docs/agents/rules/*.md; do
  [[ -f "$f" ]] && TARGETS+=("$f")
done

if [[ ${#TARGETS[@]} -eq 0 ]]; then
  echo "[${PROG}] 通过：没有需要巡检的文档（AGENTS.md / docs/agents/rules/*.md 均不存在）"
  exit 0
fi

# 仓库内路径模式：带已知顶层前缀的路径
PATH_RE='(src|tests|src-tauri|tools|docs|scripts|mcp|public|\.github)/[A-Za-z0-9_./-]*[A-Za-z0-9_/.-]'
# 仓库根的关键文件名（必须真实存在于仓库根，否则算失效）
ROOT_RE='(package\.json|pnpm-lock\.yaml|tsconfig\.json|tsconfig\.node\.json|vite\.config\.ts|check-locales\.mjs|index\.html|CODEOWNERS|AGENTS\.md|DECISIONS\.md|STATE\.md|CHANGELOG-agent\.md)'

CHECKED=0
MISSING=0

report_missing() {
  local file="$1" line="$2" token="$3"
  echo "[${PROG}] ✗ $file:$line 引用了不存在的路径：$token"
  MISSING=$((MISSING + 1))
}

check_token() {
  local file="$1" line="$2" token="$3"

  # ── 归一化 ──
  token="${token%:}"                       # 尾部冒号
  token="$(printf '%s' "$token" | sed -E 's/:[0-9]+(-[0-9]+)?$//')"   # :行号 / :起-止
  token="$(printf '%s' "$token" | sed -E 's/^\.\///; s#^/+##')"        # ./ 与 / 前缀
  token="$(printf '%s' "$token" | sed -E 's/[，,。；;、）)]+$//')"        # 尾随标点
  [[ -n "$token" ]] || return 0

  # ── 跳过刻意不判的情形（避免假阳性）──
  case "$token" in
    *'*'*|*'?'*) return 0 ;;             # 通配模式
    *'<'*|*'>'*) return 0 ;;             # 占位符 <ref>
    *'$'*) return 0 ;;                   # shell 变量
    *YYYY*) return 0 ;;                  # 日期模板
    *xxx*) return 0 ;;                   # 模板占位符（手册附录模板里的 src/xxx/a.ts 等）
    *' '*) return 0 ;;                   # 含空格 = 自然语言碎片
  esac

  CHECKED=$((CHECKED + 1))

  # 目录写法（尾斜杠）→ 目录存在即可
  if [[ "$token" == */ ]]; then
    [[ -d "$token" ]] || report_missing "$file" "$line" "$token"
    return 0
  fi

  if [[ ! -e "$token" ]]; then
    report_missing "$file" "$line" "$token"
    return 0
  fi

  [[ "$VERBOSE" -eq 1 ]] && echo "[${PROG}] ✓ $file:$line $token"
  return 0
}

for doc in "${TARGETS[@]}"; do
  # grep -n 输出 `行号:内容`；用 IFS 拆分，避免 for 循环按空白切碎中文内容
  while IFS= read -r raw; do
    line="${raw%%:*}"
    text="${raw#*:}"

    # 只取行内反引号包裹的片段
    spans="$(printf '%s' "$text" | grep -oE '`[^`]*`' | tr -d '`' || true)"
    [[ -n "$spans" ]] || continue

    while IFS= read -r span; do
      [[ -n "$span" ]] || continue

      # 前缀式路径
      while IFS= read -r tok; do
        [[ -n "$tok" ]] && check_token "$doc" "$line" "$tok"
      done < <(printf '%s' "$span" | grep -oE "$PATH_RE" || true)

      # 根级关键文件名
      while IFS= read -r tok; do
        [[ -n "$tok" ]] && check_token "$doc" "$line" "$tok"
      done < <(printf '%s' "$span" | grep -oE "$ROOT_RE" || true)
    done <<< "$spans"
  done <<< "$(grep -n '' "$doc")"
done

echo "[${PROG}] 巡检文档：${#TARGETS[@]} 个（${TARGETS[*]}）"
if [[ "$MISSING" -eq 0 ]]; then
  echo "[${PROG}] 通过：检查 $CHECKED 条路径引用，无失效引用"
  exit 0
fi
echo "[${PROG}] 失败：检查 $CHECKED 条路径引用，$MISSING 条失效 —— 修正文档里的路径，或把已废弃的引用删掉（过期即删，不归档）"
exit 1
