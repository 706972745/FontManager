#!/usr/bin/env bash
# ============================================================================
# M1 · 越界检查（手册第一部分 1.2 机械防线 M1）
#
# 作用：把「任务卡声明的写入范围」与「当前工作区真实 diff」对账。
#       出现范围外文件 → 整个任务打回，不解释（手册第四部分 ③ 判据原话）。
#
# 用法：
#   bash scripts/check-scope.sh <任务卡.md> [--base <ref>] [--no-untracked]
#
#   <任务卡.md>       必填。需含 `- 写入范围：` 一行（可选 `- 允许新增：` 一行），
#                     格式见 docs/agents/playbooks/change-budget.md
#   --base <ref>      与指定 ref 比较（默认 HEAD，即比较已提交 + 已暂存 + 未暂存）
#   --no-untracked    不计入未跟踪的新文件（默认计入，因为新增文件同样可能越界）
#
# 退出码：
#   0 = 全部改动都在写入范围内
#   1 = 有越界文件（已逐条打印）
#   2 = 用法错误 / 任务卡缺字段（门禁无法判定 = 视为失败，绝不静默放行）
#
# 兼容性：Git Bash（Windows）与 ubuntu-latest 均可运行（纯 bash + git，无 GNU 扩展依赖）。
# ============================================================================

set -uo pipefail

readonly PROG="check-scope"
readonly USAGE="用法: bash scripts/check-scope.sh <任务卡.md> [--base <ref>] [--no-untracked]"

die() {
  echo "[${PROG}] 错误：$*" >&2
  exit 2
}

# ── 参数解析 ────────────────────────────────────────────────────────────────
CARD=""
BASE_REF="HEAD"
INCLUDE_UNTRACKED=1

while [[ $# -gt 0 ]]; do
  case "$1" in
    --base)
      [[ $# -ge 2 ]] || die "--base 需要参数"
      BASE_REF="$2"
      shift 2
      ;;
    --no-untracked)
      INCLUDE_UNTRACKED=0
      shift
      ;;
    -h|--help)
      echo "$USAGE"
      exit 0
      ;;
    -*)
      die "未知选项 $1（$USAGE）"
      ;;
    *)
      [[ -z "$CARD" ]] || die "只接受一个任务卡路径"
      CARD="$1"
      shift
      ;;
  esac
done

[[ -n "$CARD" ]] || die "缺少任务卡路径（$USAGE）"
[[ -f "$CARD" ]] || die "任务卡不存在：$CARD"

# ── 定位仓库根（git 路径一律仓库相对，与任务卡写法对齐）────────────────────
ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || die "当前目录不是 git 仓库"
cd "$ROOT" || die "无法进入仓库根 $ROOT"

# ── 从任务卡抽取字段 ────────────────────────────────────────────────────────
# 接受 `- 写入范围：...` / `写入范围: ...` / `* 写入范围：...` 三种写法
extract_field() {
  local key="$1"
  # -a：即便任务卡里混进非 UTF-8 字节也按文本处理，避免 grep 输出
  #     "Binary file ... matches" 这类状态行被当成一个路径模式（幽灵越界）
  grep -a -m1 -E "^[[:space:]]*([-*][[:space:]]+)?${key}[[:space:]]*[:：]" "$CARD" 2>/dev/null \
    | sed -E "s/^[[:space:]]*([-*][[:space:]]+)?${key}[[:space:]]*[:：][[:space:]]*//"
}

SCOPE_RAW="$(extract_field '写入范围')"
NEW_RAW="$(extract_field '允许新增')"

if [[ -z "${SCOPE_RAW//[[:space:]]/}" ]]; then
  echo "[${PROG}] 错误：任务卡缺「写入范围」字段，门禁无法判定 → 按失败处理" >&2
  echo "[${PROG}] 期望格式见 docs/agents/playbooks/change-budget.md" >&2
  exit 2
fi

# 一行文本 → 路径数组：切分隔符、去反引号、去括号备注、去首尾空白与中文标点
#
# 注意：这里**不能用 tr 处理中文分隔符**——tr 按字节工作，会把多字节字符
# 拆成若干字节各自映射，产生乱码碎片（历史坑：`（≤1 文件）` 被拆出幽灵路径）。
# 全角分隔符统一先用 sed 归一到 ASCII，再交给 tr 按单字节切分。
split_paths() {
  local raw="$1"
  printf '%s\n' "$raw" \
    | sed -E 's/，|、|；|｜|;/,/g' \
    | sed -E 's/`//g' \
    | sed -E 's/（[^）]*）//g' \
    | sed -E 's/\([^)]*\)//g' \
    | tr ',' '\n' \
    | sed -E 's/^[[:space:]]+//; s/[[:space:]]+$//' \
    | sed -E 's#^\./##; s#^/+##' \
    | sed -E 's/(。|，|、|；|：|:)+$//' \
    | grep -a -v '^$' || true
}

# 收集模式：拒绝含空白的条目（本仓库路径不含空格；含空格必然是解析噪音，
# 例如 grep 的 "Binary file <x> matches" 状态行 —— 放进比较集合会产生幽灵越界）
add_patterns() {
  local raw="$1" p
  while IFS= read -r p; do
    [[ -n "$p" ]] || continue
    if [[ "$p" == *[[:space:]]* ]]; then
      echo "[${PROG}] 警告：忽略无法解析的写入范围条目（含空白字符）：$p" >&2
      continue
    fi
    PATTERNS+=("$p")
  done < <(split_paths "$raw")
}

PATTERNS=()
add_patterns "$SCOPE_RAW"
add_patterns "$NEW_RAW"

[[ ${#PATTERNS[@]} -gt 0 ]] || die "「写入范围」解析后为空，检查任务卡格式"

# ── 逐条核对任务卡路径是否真实存在（范围写错的文件名 = 门禁假绿）──────────
BAD_PATTERN=0
for p in "${PATTERNS[@]}"; do
  case "$p" in
    *'*'*)   # 通配模式：至少要求其字面前缀目录存在
      prefix="${p%%[*?]*}"
      prefix="${prefix%/*}"
      if [[ -n "$prefix" && ! -e "$prefix" ]]; then
        echo "[${PROG}] 警告：写入范围模式的前缀目录不存在：$p（前缀 $prefix）" >&2
        BAD_PATTERN=1
      fi
      ;;
    */)      # 目录
      if [[ ! -d "$p" ]]; then
        echo "[${PROG}] 警告：写入范围目录不存在：$p" >&2
        BAD_PATTERN=1
      fi
      ;;
    *)
      if [[ ! -e "$p" ]]; then
        echo "[${PROG}] 提示：写入范围内的文件当前不存在（可能是「允许新增」以外的笔误）：$p" >&2
      fi
      ;;
  esac
done

# ── 收集真实改动文件 ────────────────────────────────────────────────────────
CHANGED="$(
  {
    git diff --name-only "$BASE_REF" 2>/dev/null || true
    git diff --name-only --cached 2>/dev/null || true
    if [[ "$INCLUDE_UNTRACKED" -eq 1 ]]; then
      git ls-files --others --exclude-standard 2>/dev/null || true
    fi
  } | sed '/^[[:space:]]*$/d' | sort -u
)"

if [[ -z "$CHANGED" ]]; then
  echo "[${PROG}] 通过：相对于 $BASE_REF 没有任何改动（无越界可能）"
  echo "[${PROG}] 写入范围共 ${#PATTERNS[@]} 条模式"
  exit 0
fi

# ── 匹配 ────────────────────────────────────────────────────────────────────
matches_any() {
  local f="$1" p
  for p in "${PATTERNS[@]}"; do
    case "$p" in
      */)
        [[ "$f" == "$p"* ]] && return 0
        ;;
      *'*'*|*'?'*)
        # 未加引号的 case 模式 = 通配匹配（这是我们想要的行为）
        # shellcheck disable=SC2254
        case "$f" in $p) return 0 ;; esac
        ;;
      *)
        [[ "$f" == "$p" ]] && return 0
        ;;
    esac
  done
  return 1
}

OUT_OF_SCOPE=()
OK_COUNT=0
while IFS= read -r f; do
  [[ -n "$f" ]] || continue
  if matches_any "$f"; then
    OK_COUNT=$((OK_COUNT + 1))
  else
    OUT_OF_SCOPE+=("$f")
  fi
done <<< "$CHANGED"

TOTAL=$((OK_COUNT + ${#OUT_OF_SCOPE[@]}))

if [[ ${#OUT_OF_SCOPE[@]} -eq 0 ]]; then
  echo "[${PROG}] 通过：$TOTAL 个改动文件全部在写入范围内"
  [[ "$BAD_PATTERN" -eq 1 ]] && echo "[${PROG}] 注意：写入范围里有不存在的路径模式（见上方警告），建议修正任务卡"
  exit 0
fi

echo "[${PROG}] ================= 越界（M1）================"
echo "[${PROG}] 任务卡：$CARD"
echo "[${PROG}] 比较基线：$BASE_REF"
echo "[${PROG}] 写入范围模式（${#PATTERNS[@]} 条）："
for p in "${PATTERNS[@]}"; do echo "[${PROG}]   ✓ $p"; done
echo "[${PROG}] 范围内：$OK_COUNT 个文件；范围外：${#OUT_OF_SCOPE[@]} 个文件"
echo "[${PROG}] 越界文件清单："
for f in "${OUT_OF_SCOPE[@]}"; do echo "[${PROG}]   ✗ $f"; done
echo "[${PROG}] 结论：任务整体打回（手册第四部分 ③：出现范围外文件 → 整个任务打回，不解释）"
exit 1
