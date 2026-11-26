#!/usr/bin/env bash
# ============================================================================
# spec 门禁（手册第四部分 ① / 附录 E）
#
# 作用：把「一页纸 spec」变成可机械判定的东西，堵住两种最常见的形式主义：
#       1) spec 写了但字段空着 / 过期了还在用 → 等于没写；
#       2) spec 没声明要碰承重墙，实现时却动了承重墙 → 人签形同虚设。
#
# 用法：
#   bash scripts/check-spec.sh --spec <path/to/spec.md> [--base <ref>]
#
#   --spec <path>   必填。spec 文件路径（通常 .spec/<feature-kebab>/spec.md）
#   --base <ref>    可选。与指定 ref 比较取 diff 文件清单（默认 HEAD）
#
# 判定（五条全过才 exit 0）：
#   1. spec 文件存在且可读
#   2. 9 个必填字段齐全且非空（`____` 与纯 `...`/`…` 视为空，空值不算填）
#   3. `过期时间：YYYY-MM-DD` 可解析且 >= 今天
#   4. `人签` 非 `____` 且含合法日期
#   5. 承重墙对账：CODEOWNERS 路径清单（去掉 owner 列）中，凡被本次 diff 触及的，
#      必须出现在 spec 的 `受影响文件：` 行内，缺失则逐条判红
#
# 退出码：
#   0 = 全过
#   1 = 判定失败（逐条打印原因）
#   2 = 用法错误 / spec 不可读 / 未在 git 仓库内（门禁无法判定 = 失败，绝不静默放行）
#
# 兼容性：Git Bash（Windows）与 ubuntu-latest 均可运行（纯 bash + git + sed/grep）。
#         日期合法性校验与比较自带实现，**不依赖 GNU `date -d`**（BSD/macOS 同样可跑）。
# ============================================================================

set -uo pipefail

readonly PROG="check-spec"
readonly USAGE="用法: bash scripts/check-spec.sh --spec <path/to/spec.md> [--base <ref>]"

die() {
  echo "[${PROG}] 错误：$*" >&2
  echo "[${PROG}] 门禁无法判定 → 按失败处理（绝不静默放行）" >&2
  exit 2
}

# ── 参数解析 ────────────────────────────────────────────────────────────────
SPEC=""
BASE_REF="HEAD"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --spec)
      [[ $# -ge 2 ]] || die "--spec 需要参数（$USAGE）"
      SPEC="$2"
      shift 2
      ;;
    --base)
      [[ $# -ge 2 ]] || die "--base 需要参数（$USAGE）"
      BASE_REF="$2"
      shift 2
      ;;
    -h|--help)
      echo "$USAGE"
      exit 0
      ;;
    -*)
      die "未知选项 $1（$USAGE）"
      ;;
    *)
      die "多余的参数 $1（$USAGE）"
      ;;
  esac
done

[[ -n "$SPEC" ]] || die "缺少 --spec 参数（$USAGE）"
[[ -f "$SPEC" ]] || die "spec 文件不存在：$SPEC"
[[ -r "$SPEC" ]] || die "spec 文件不可读：$SPEC"

# ── 定位仓库根（diff 与 CODEOWNERS 一律仓库相对）────────────────────────────
ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || die "当前目录不是 git 仓库"
cd "$ROOT" || die "无法进入仓库根 $ROOT"

git rev-parse --verify --quiet "${BASE_REF}^{commit}" >/dev/null 2>&1 \
  || die "无效的 --base 引用：$BASE_REF"

# ── 失败原因收集器 ──────────────────────────────────────────────────────────
REASONS=()
add_reason() { REASONS+=("$*"); }

# ── 字段抽取：接受 `- Key: ...` / `* Key：...` / `Key: ...` 三种写法 ────────
extract_value() {
  local key="$1"
  # -a：spec 里混进非 UTF-8 字节时按文本处理，避免 grep 输出 "Binary file ... matches"
  grep -a -m1 -E "^[[:space:]]*([-*][[:space:]]+)?${key}[[:space:]]*[:：]" "$SPEC" 2>/dev/null \
    | sed -E "s/^[[:space:]]*([-*][[:space:]]+)?${key}[[:space:]]*[:：][[:space:]]*//"
}

# 值 → 去掉占位符后的「实质内容」（为空 = 该字段没填）
# 刻意为之：勾选框 `[ ]`/`[x]`、`____`、`...`、`…`、纯空白全部抹掉再判，
#           否则模板原样照抄就能骗过门禁。
substantive() {
  local v="$1"
  v="${v//____/}"
  v="${v//…/}"
  printf '%s' "$v" \
    | sed -E 's/\[[ xX]\]//g' \
    | sed -E 's/\.\.\.//g' \
    | sed -E 's/[[:space:]]+//g'
}

# ── 日期合法性（自带实现，不依赖 date -d）───────────────────────────────────
is_valid_date() {
  local d="$1" y m day max leap
  [[ "$d" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || return 1
  y=$((10#${d:0:4}))
  m=$((10#${d:5:2}))
  day=$((10#${d:8:2}))
  (( m >= 1 && m <= 12 )) || return 1
  case "$m" in
    1|3|5|7|8|10|12) max=31 ;;
    4|6|9|11)        max=30 ;;
    2)
      leap=0
      (( y % 4 == 0 && ( y % 100 != 0 || y % 400 == 0 ) )) && leap=1
      if [[ "$leap" -eq 1 ]]; then max=29; else max=28; fi
      ;;
    *) return 1 ;;
  esac
  (( day >= 1 && day <= max )) || return 1
  return 0
}

# ── 1. 必填字段（9 项，字段名严格照抄手册附录 E + 本项目两扩展）─────────────
REQUIRED_FIELDS=(
  "Problem"
  "Success Metrics"
  "Acceptance Criteria"
  "Non-Goals"
  "Constraints"
  "Evidence"
  "受影响文件"
  "过期时间"
  "人签"
)

MISSING_FIELDS=()
declare -A FIELD_VALUE=()
for key in "${REQUIRED_FIELDS[@]}"; do
  raw="$(extract_value "$key")"
  FIELD_VALUE["$key"]="$raw"
  if [[ -z "$(substantive "$raw")" ]]; then
    MISSING_FIELDS+=("$key")
    # 人签的原因由下方专项判定输出（措辞更准），此处不重复刷屏
    if [[ "$key" != "人签" ]]; then
      add_reason "必填字段缺失或为空：$key（空值不算填；「____」与纯「...」同样视为空）"
    fi
  fi
done

# ── 2. 过期时间：可解析且 >= 今天 ───────────────────────────────────────────
TODAY="$(date +%Y-%m-%d)"
EXP_RAW="${FIELD_VALUE[过期时间]:-}"
EXP_DATE="$(printf '%s' "$EXP_RAW" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -n 1 || true)"

if [[ -n "$(substantive "$EXP_RAW")" ]]; then
  if [[ -z "$EXP_DATE" ]]; then
    add_reason "过期时间无法解析为 YYYY-MM-DD：$EXP_RAW"
  elif ! is_valid_date "$EXP_DATE"; then
    add_reason "过期时间不是合法日期：$EXP_DATE"
  elif [[ "$EXP_DATE" < "$TODAY" ]]; then
    add_reason "spec 已过期：过期时间 $EXP_DATE < 今天 $TODAY（到期必须复审改期或删除，过期即无效 spec）"
  fi
fi

# ── 3. 人签：非 ____ 且含合法日期 ───────────────────────────────────────────
SIGN_RAW="${FIELD_VALUE[人签]:-}"
SIGN_TEXT="$(substantive "$SIGN_RAW")"
SIGN_DATE="$(printf '%s' "$SIGN_RAW" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -n 1 || true)"

if [[ -n "$SIGN_TEXT" ]]; then
  if [[ -z "$SIGN_DATE" ]]; then
    add_reason "人签缺少日期：$SIGN_RAW（留痕格式必须是「姓名 YYYY-MM-DD」）"
  elif ! is_valid_date "$SIGN_DATE"; then
    add_reason "人签日期不是合法日期：$SIGN_DATE"
  fi
elif [[ -n "${FIELD_VALUE[人签]:-}" ]]; then
  add_reason "人签仍为占位符「____」（slow lane 唯一常规人批准点，未签 = 未批准）"
else
  add_reason "人签未填（slow lane 唯一常规人批准点，未签 = 未批准；格式「姓名 YYYY-MM-DD」）"
fi

# ── 4. 承重墙对账 ───────────────────────────────────────────────────────────
CO_FILE="CODEOWNERS"
[[ -f "$CO_FILE" ]] || die "$CO_FILE 不存在，无法解析承重墙路径（门禁无法判定）"

LB_PATHS=()
while IFS= read -r line || [[ -n "$line" ]]; do
  line="${line%%#*}"                                              # 去行内注释
  line="$(printf '%s' "$line" | sed -E 's/^[[:space:]]+//; s/[[:space:]]+$//')"
  [[ -n "$line" ]] || continue
  p="${line%%[[:space:]]*}"                                       # 第一列 = 路径，其余 = owner
  p="${p#\"}"; p="${p%\"}"                                        # CODEOWNERS 允许带引号
  p="$(printf '%s' "$p" | sed -E 's#^/+##; s#^\./##')"
  [[ -n "$p" ]] && LB_PATHS+=("$p")
done < "$CO_FILE"

[[ ${#LB_PATHS[@]} -gt 0 ]] || die "$CO_FILE 未解析出任何承重墙路径（格式异常）"

# 真实改动文件：已提交差异 + 已暂存 + 未跟踪（新增文件同样可能碰承重墙）
CHANGED=()
while IFS= read -r f; do
  [[ -n "$f" ]] && CHANGED+=("$f")
done < <(
  {
    git diff --name-only "$BASE_REF" 2>/dev/null || true
    git diff --name-only --cached 2>/dev/null || true
    git ls-files --others --exclude-standard 2>/dev/null || true
  } | sed '/^[[:space:]]*$/d' | sort -u
)

# spec 声明的受影响文件 → 路径数组（清洗规则与 scripts/check-scope.sh 保持一致）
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

DECLARED=()
while IFS= read -r p; do
  [[ -n "$p" ]] || continue
  [[ "$p" == *[[:space:]]* ]] && continue      # 含空格 = 解析噪音，不收（本仓路径无空格）
  DECLARED+=("$p")
done < <(split_paths "${FIELD_VALUE[受影响文件]:-}")

# 承重墙路径 P 是否被某个改动文件触及
lb_touched() {
  local lb="$1" f
  for f in "${CHANGED[@]}"; do
    [[ -n "$f" ]] || continue
    case "$lb" in
      *'*'*|*'?'*)
        # shellcheck disable=SC2254
        case "$f" in $lb) return 0 ;; esac
        ;;
      */)
        [[ "$f" == "$lb"* ]] && return 0
        ;;
      *)
        [[ "$f" == "$lb" ]] && return 0
        ;;
    esac
  done
  return 1
}

# 承重墙路径 P 是否已写进 spec 的受影响文件
lb_declared() {
  local lb="$1" e
  for e in "${DECLARED[@]}"; do
    [[ -n "$e" ]] || continue
    [[ "$e" == "$lb" ]] && return 0
    [[ "$e" == */ && "$lb" == "$e"* ]] && return 0
    case "$e" in
      *'*'*|*'?'*)
        # shellcheck disable=SC2254
        case "$lb" in $e) return 0 ;; esac
        ;;
    esac
  done
  return 1
}

TOUCHED=()
UNLISTED=()
for lb in "${LB_PATHS[@]}"; do
  if lb_touched "$lb"; then
    TOUCHED+=("$lb")
    if ! lb_declared "$lb"; then
      UNLISTED+=("$lb")
      add_reason "承重墙未在 spec 声明：$lb 已被本次 diff 触及，但未出现在「受影响文件：」行内（改承重墙必须过三问 + 人批准，手册 M9）"
    fi
  fi
done

# ── 汇总输出 ────────────────────────────────────────────────────────────────
echo "[${PROG}] spec：$SPEC"
echo "[${PROG}] 比较基线：$BASE_REF（今天 $TODAY）"
echo "[${PROG}] 必填字段：$(( ${#REQUIRED_FIELDS[@]} - ${#MISSING_FIELDS[@]} ))/${#REQUIRED_FIELDS[@]} 已填"
echo "[${PROG}] 过期时间：${EXP_DATE:-（未填）}"
echo "[${PROG}] 人签：${SIGN_RAW:-（未填）}"
echo "[${PROG}] 承重墙路径：${#LB_PATHS[@]} 条（来源 $CO_FILE，已去 owner 列）"
echo "[${PROG}] 本次改动文件：${#CHANGED[@]} 个；其中触及承重墙：${#TOUCHED[@]} 条"
for lb in "${TOUCHED[@]}"; do
  echo "[${PROG}]   · 触及 $lb"
done

if [[ ${#REASONS[@]} -eq 0 ]]; then
  echo "[${PROG}] 通过：spec 五条判定全过（字段齐全 / 未过期 / 人签有效 / 承重墙已声明）"
  exit 0
fi

echo "[${PROG}] ================= 判定失败（${#REASONS[@]} 条）================"
for r in "${REASONS[@]}"; do
  echo "[${PROG}]   ✗ $r"
done
echo "[${PROG}] 结论：spec 无效 → 不得进入 slow lane ②（手册第四部分 ①：spec 不达标的任务直接退回）"
exit 1
