#!/usr/bin/env bash
# ============================================================================
# M15 · 判级引擎（手册第三部分 3.2 —— 必须是代码，不许裁量）
#
# 作用：把「这个改动该走 fast 还是 slow」变成一条可复现、可测试、可贴进任务卡的结论。
#       规则**不在本脚本里定义**——唯一权威副本是 docs/agents/triage-rules.md（S1–S12）。
#       本脚本只负责按编号机械实现，**不新增、不删除、不修改规则语义**。
#
# 用法：
#   bash scripts/triage.sh [--base <ref>] [--card <任务卡.md>]
#
#   --base <ref>   与指定 ref 比较（默认 HEAD）
#   --card <path>  只用于读 `S8=是/否`（S8 机械不可判，是卡片声明项）
#
# 输出（stdout 第一行可原样贴进任务卡「通道」字段，手册附录 B）：
#   判级：slow（命中 S12 治理文件 AGENTS.md；S7 规模 12 文件/712 行；base=HEAD；rules=<version>）
#     - S12 治理文件 AGENTS.md
#     - S7 规模 12 文件/712 行
#   判级：fast（未命中 S1–S12；diff 3 文件/12 行；base=HEAD；rules=<version>）
#
# 数据源只用 git（不读 IDE、不读聊天记录）：
#   文件集 = `git diff --name-only --no-renames --diff-filter=ACMRD <base>` ∪ 未跟踪文件
#            **D=删除必须在内**：`git rm src/state/fontStore.ts` 是「改到了承重墙」，
#            删掉 12 个文件是「规模超预算」——过滤掉 D 会让最危险的改动判成 fast（假绿）。
#            与 `check-scope.sh` / `check-spec.sh` 口径一致（那两个脚本不带 --diff-filter）。
#            **`--no-renames` 是规则表 S-1.3 §2 写死的唯一取法**（禁用重命名检测，git 把 R 拆回 D + A）：
#            路径类规则 S1/S10/S11/S12 必须让 `git mv` 的**旧路径**也进入集合——把承重墙文件
#            换个名字搬走等同于删除承重墙。禁止改用 `--diff-filter=R --summary` 另行取 old path
#            （两套口径必然漂移）。已知副作用（有意为之）：重命名时 S7 文件数按 2 计（删 1 + 增 1）。
#   行数    = `git diff --numstat` 的 Σ(增+删)（二进制按 1 行）+ 未跟踪文件行数
#   内容级  = `git diff -U0` 的增删行（带文件与行号）+ 未跟踪文件全文
#            + **删除文件的基线原文**（`git show <base>:<path>`，行号取被删文件里的真实行号；
#              否则「删掉那个含 perm_for( 的文件」这类内容级规则看不到任何行）
#
# 退出码：0 = fast ｜ 1 = slow ｜ 2 = 用法错误 / 未在 git 仓库 / 无效 ref
# 兼容性：Git Bash（Windows）与 ubuntu-latest（纯 bash + git + sed/grep/awk；无 jq、无 date -d）。
# ============================================================================

set -uo pipefail

readonly PROG="triage"
readonly USAGE="用法: bash scripts/triage.sh [--base <ref>] [--card <任务卡.md>]"
readonly RULES_DOC="docs/agents/triage-rules.md"
readonly RULES_VERSION_FALLBACK="S-<unreadable>"

die() {
  echo "[${PROG}] 错误：$*" >&2
  exit 2
}

# ── 参数解析 ────────────────────────────────────────────────────────────────
BASE_REF="HEAD"
CARD=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --base)
      [[ $# -ge 2 ]] || die "--base 需要参数（$USAGE）"
      BASE_REF="$2"; shift 2 ;;
    --card)
      [[ $# -ge 2 ]] || die "--card 需要参数（$USAGE）"
      CARD="$2"; shift 2 ;;
    -h|--help)
      echo "$USAGE"; exit 0 ;;
    -*)
      die "未知选项 $1（$USAGE）" ;;
    *)
      die "多余的参数 $1（$USAGE）" ;;
  esac
done

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || die "当前目录不是 git 仓库"
cd "$ROOT" || die "无法进入仓库根 $ROOT"
git rev-parse --verify --quiet "${BASE_REF}^{commit}" >/dev/null 2>&1 \
  || die "无效的 --base 引用：$BASE_REF"
[[ -z "$CARD" || -f "$CARD" ]] || die "--card 指向的任务卡不存在：$CARD"

# 规则版本：以 triage-rules.md 里那一行为准（单源），读不到再退回内置值
RULES_VERSION="$RULES_VERSION_FALLBACK"
if [[ -f "$RULES_DOC" ]]; then
  v="$(grep -a -m1 -oE '规则版本[：:][[:space:]]*S-[0-9]+\.[0-9]+' "$RULES_DOC" 2>/dev/null | sed -E 's/.*S-/S-/' | tr -d '[:space:]' || true)"
  [[ -n "$v" ]] && RULES_VERSION="$v"
fi

# ── 命中收集器 ──────────────────────────────────────────────────────────────
# EVIDENCE 逐条追加（输出里每条一行）；HIT_COUNT[rule] 计数；HIT_FIRST[rule] 首条证据
EVIDENCE=()
declare -A HIT_COUNT=()
declare -A HIT_FIRST=()

add_hit() {
  local rule="$1" ev="$2"
  EVIDENCE+=("$ev")
  HIT_COUNT["$rule"]=$(( ${HIT_COUNT["$rule"]:-0} + 1 ))
  [[ -z "${HIT_FIRST["$rule"]:-}" ]] && HIT_FIRST["$rule"]="$ev"
}

# ── 数据源采集 ──────────────────────────────────────────────────────────────
# 临时文件放 POSIX /tmp：Git Bash 下 TMPDIR 可能是 `C:\...` 形式，用相对沙箱不可删
TMPBASE="${TMPDIR:-/tmp}"
[[ -d /tmp ]] && TMPBASE="/tmp"
WORKDIR_FILE="$(mktemp "${TMPBASE}/triage-diff.XXXXXX")" || die "无法创建临时文件"
REC_FILE="$(mktemp "${TMPBASE}/triage-rec.XXXXXX")" || die "无法创建临时文件"
cleanup() { rm -f "$WORKDIR_FILE" "$REC_FILE" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

git diff -U0 --no-renames --diff-filter=ACMRD "$BASE_REF" > "$WORKDIR_FILE" 2>/dev/null || : > "$WORKDIR_FILE"

# 改动文件集：已跟踪差异（A/C/M/R/**D**）+ 未跟踪新文件
# `--no-renames`：规则表 S-1.3 写死的唯一取法（R 拆回 D + A，旧路径自然进入集合）
CHANGED=()
while IFS= read -r f; do
  [[ -n "$f" ]] && CHANGED+=("$f")
done < <(
  {
    git diff --no-renames --name-only --diff-filter=ACMRD "$BASE_REF" 2>/dev/null || true
    git ls-files --others --exclude-standard 2>/dev/null || true
  } | sed '/^[[:space:]]*$/d' | sort -u
)

UNTRACKED=()
while IFS= read -r f; do
  [[ -n "$f" ]] && UNTRACKED+=("$f")
done < <(git ls-files --others --exclude-standard 2>/dev/null || true)

# 删除文件集：内容不在工作区了，改从基线原文取（`git show <base>:<path>`）
# 同样带 `--no-renames`：重命名的旧路径在这里也是 D，其原文必须参与 S6/S9 内容级判定
DELETED=()
while IFS= read -r f; do
  [[ -n "$f" ]] && DELETED+=("$f")
done < <(git diff --no-renames --name-only --diff-filter=D "$BASE_REF" 2>/dev/null || true)

# 记录流：path \t 行号 \t +/- \t 内容
#   tracked：解析 `git diff -U0`（+b/path 定位文件，@@ 定位新侧行号）
#   untracked：全文按新增行计（行号从 1 起）
awk -v OFS='\t' '
  /^\+\+\+ b\//  { cur = substr($0, 7); newln = 0; next }
  /^\+\+\+ \/dev\/null/ { cur = ""; next }
  /^--- a\//     { next }
  /^diff --git/  { next }
  /^@@ / {
    hdr = $0
    sub(/^@@ /, "", hdr)
    sub(/ @@.*$/, "", hdr)
    n = split(hdr, parts, " ")
    for (i = 1; i <= n; i++) {
      if (parts[i] ~ /^\+/) {
        s = substr(parts[i], 2)
        sub(/,.*$/, "", s)
        newln = s + 0
      }
    }
    next
  }
  /^\+/          { if (cur != "") { print cur, newln, "+", substr($0, 2); newln++ } ; next }
  /^-/           { if (cur != "") { print cur, newln, "-", substr($0, 2) } ; next }
' "$WORKDIR_FILE" > "$REC_FILE"

for f in ${UNTRACKED[@]+"${UNTRACKED[@]}"}; do
  [[ -n "$f" && -f "$f" ]] || continue
  awk -v f="$f" -v OFS='\t' '{ print f, NR, "+", $0 }' "$f" >> "$REC_FILE" 2>/dev/null || true
done

# 删除文件的原文按「删除行」计入（行号 = 被删文件里的真实行号，从 1 起）
# 说明：`git diff -U0` 对整文件删除其实也会带出 `-` 行，但这里统一走 `git show`：
#       ①行号与基线原文一一对应，证据可直接 `git show <base>:<path>` 核对；
#       ②避免与 diff 解析出的删除行重复计数；
#       ③二进制 / 超大文件不会静默漏掉内容级判定。
for f in ${DELETED[@]+"${DELETED[@]}"}; do
  [[ -n "$f" ]] || continue
  git show "${BASE_REF}:${f}" 2>/dev/null \
    | awk -v f="$f" -v OFS='\t' '{ print f, NR, "-", $0 }' >> "$REC_FILE" 2>/dev/null || true
done

# ── 通用小工具 ──────────────────────────────────────────────────────────────
# 「纯注释行」口径（S2 / S9 / S11 要求剔除；S10 按规则原文不剔除）：
#   去空白后为空，或以 `//` `/*` `*` `#` `<!--` 开头 → 视为注释。
#   实现直接写在下方 awk 里（`text ~ /^[[:space:]]*(\/\/|\/\*|\*|#|<!--)/`），
#   避免「每行 spawn 一个 grep/sed」——大 diff 上那是 O(行数) 个进程。

# 文件是否在改动集里
file_changed() {
  local want="$1" f
  for f in ${CHANGED[@]+"${CHANGED[@]}"}; do
    [[ "$f" == "$want" ]] && return 0
  done
  return 1
}

# 某文件的记录（path \t line \t kind \t text）
recs_of() {
  local want="$1"
  awk -F'\t' -v OFS='\t' -v w="$want" '$1 == w' "$REC_FILE"
}

# 内容级规则：在指定文件里找第一处命中行（可选剔除纯注释）
# 性能要求：大 diff 上不能「每行 spawn 一个 grep」——单次 awk 扫完，正则经 ENVIRON 传入
#          （-v 会解释反斜杠转义，破坏 `\.` `\(` 这类 ERE）。
# 参数：文件 正则 是否剔注释
first_match_in() {
  local want="$1" re="$2" strip="${3:-0}"
  RE="$re" awk -F'\t' -v want="$want" -v strip="$strip" '
    {
      if ($1 != want) next
      p = $1; ln = $2
      text = $0
      sub(/^[^\t]*\t[^\t]*\t[^\t]*\t/, "", text)
      if (strip == 1 && (text ~ /^[[:space:]]*$/ || text ~ /^[[:space:]]*(\/\/|\/\*|\*|#|<!--)/)) next
      if (text ~ ENVIRON["RE"]) { print p ":" ln; found = 1; exit }
    }
    END { if (!found) exit 1 }
  ' "$REC_FILE"
}

# 全 diff 内容级规则：任意文件里找第一处命中（可剔注释，可跳过路径）
# 参数：正则 剔注释 跳过路径正则 只扫路径正则 排除 *.md
# S-1.1 起 S6/S9 的内容正则**只扫代码路径**（docs/** 与所有 *.md 排除），见 triage-rules.md §2。
first_match_any() {
  local re="$1" strip="${2:-0}" skip_paths="${3:-}" only_paths="${4:-}" no_md="${5:-0}"
  RE="$re" SKIP="$skip_paths" ONLY="$only_paths" awk -F'\t' -v strip="$strip" -v no_md="$no_md" '
    {
      p = $1; ln = $2
      if (no_md == 1 && p ~ /\.md$/) next
      if (ENVIRON["ONLY"] != "" && p !~ ENVIRON["ONLY"]) next
      if (ENVIRON["SKIP"] != "" && p ~ ENVIRON["SKIP"]) next
      text = $0
      sub(/^[^\t]*\t[^\t]*\t[^\t]*\t/, "", text)
      if (strip == 1 && (text ~ /^[[:space:]]*$/ || text ~ /^[[:space:]]*(\/\/|\/\*|\*|#|<!--)/)) next
      if (text ~ ENVIRON["RE"]) { print p ":" ln; found = 1; exit }
    }
    END { if (!found) exit 1 }
  ' "$REC_FILE"
}

# ============================================================================
# S1 · 改承重墙（17 条中 16 条整文件命中；src/app.css 交 S2，不进 S1）
# ============================================================================
S1_PATHS=(
  "src/main.tsx"
  "src/design/primitives/BootErrorBoundary.tsx"
  "src/state/fontStore.ts"
  "src-tauri/src/store.rs"
  "src-tauri/src/parser.rs"
  "src-tauri/src/api.rs"
  "src-tauri/src/installer.rs"
  "src-tauri/windows/installer.nsi"
  ".github/workflows/release.yml"
  "src/design/tokens.css"
  "src/design/springs.ts"
  "src/App.tsx"
  "src-tauri/src/window_round.rs"
  "src-tauri/src/window_dock.rs"
  "src-tauri/src/lib.rs"
  "src-tauri/src/services/fonts.rs"
)

# 单源自检：triage-rules.md §6 的 fenced 块应为 17 条（本脚本 16 + app.css）
if [[ -f "$RULES_DOC" ]]; then
  doc_count="$(awk '/^## 6\./{f=1} f&&/^```/{c++; next} f&&c==1&&NF{n++} END{print n+0}' "$RULES_DOC")"
  if [[ "$doc_count" != "17" ]]; then
    echo "[${PROG}] 警告：$RULES_DOC §6 解析到 $doc_count 条路径（应为 17），脚本内置 16 条 + app.css 特例" >&2
  fi
fi

for lb in "${S1_PATHS[@]}"; do
  file_changed "$lb" && add_hit "S1" "S1 承重墙 $lb"
done

# ============================================================================
# S2 · app.css 里动了窗口圆角变量（剔除纯注释后含 qb-radius）
# ============================================================================
if file_changed "src/app.css"; then
  if m="$(first_match_in "src/app.css" 'qb-radius' 1)"; then
    add_hit "S2" "S2 qb-radius app.css:${m#*:}"
  fi
fi

# ============================================================================
# S3 · 跨边界：模块桶去重 ≥3 且同时含 src-tauri/* 与 src/*
# ============================================================================
bucket_of() {
  local p="$1" first rest
  case "$p" in */*) ;; *) return 1 ;; esac          # 仓库根单文件不算跨边界
  first="${p%%/*}"
  case "$first" in docs|tests) return 1 ;; esac       # docs/**、tests/** 排除
  rest="${p#*/}"
  case "$rest" in
    */*) printf '%s/%s' "$first" "${rest%%/*}" ;;
    *)   printf '%s' "$first" ;;
  esac
  return 0
}

BUCKETS=()
for f in ${CHANGED[@]+"${CHANGED[@]}"}; do
  if b="$(bucket_of "$f")" && [[ -n "$b" ]]; then
    dup=0
    for x in ${BUCKETS[@]+"${BUCKETS[@]}"}; do [[ "$x" == "$b" ]] && dup=1 && break; done
    [[ "$dup" -eq 0 ]] && BUCKETS+=("$b")
  fi
done

if [[ ${#BUCKETS[@]} -ge 3 ]]; then
  has_src=0; has_tauri=0
  for b in "${BUCKETS[@]}"; do
    case "$b" in src-tauri|src-tauri/*) has_tauri=1 ;; esac
    case "$b" in src|src/*) has_src=1 ;; esac
  done
  if [[ "$has_src" -eq 1 && "$has_tauri" -eq 1 ]]; then
    add_hit "S3" "S3 跨边界 $(printf '%s + ' "${BUCKETS[@]:0:3}" | sed 's/ + $//')"
  fi
fi

# ============================================================================
# S4 · 新增 / 升级依赖（①package.json、Cargo.toml 依赖区段 ②lock 文件 ③白名单）
# 必须过 §5 反例：只改 package.json 的 scripts 字段 → 不命中
#
# 实现要点：`git diff -U0` 没有上下文行，无法从 diff 自身判断"这一行是不是在依赖区段里"，
# 因此改为读**工作区文件**算出依赖区段的行号集合，再看改动行号是否落在集合内。
# ============================================================================

# 输出 manifest 中「依赖区段」的行号（每行一个）
# package.json 按 **JSON 花括号深度** 判区段：`"dependencies": {` 起、与之配对的 `}` 止。
#   旧实现只靠「遇到 scripts/engines/… 就收工」，不认 `}`，于是 dependencies 之后的
#   `main` / `module` / `types` / `exports` 全被当成依赖 → 改 `"main"` 会误报 S4（已修）。
dep_linenos() {
  local f="$1"
  case "$f" in
    package.json)
      awk '
        BEGIN { in_dep = 0; opened = 0; depth = 0 }
        {
          line = $0
          if (!in_dep) {
            # 区段起点：`"dependencies": {`（值也可能是同行 `{`）
            if (line ~ /"(dependencies|devDependencies|optionalDependencies|peerDependencies)"[[:space:]]*:[[:space:]]*\{/) {
              in_dep = 1; opened = 1; depth = 1; next
            }
            next
          }
          if (!opened) {                      # 极少见写法：`"dependencies":` 换行后才是 `{`
            if (line ~ /\{/) { opened = 1; depth = 1; next }
            next
          }
          tmp = line; o = gsub(/\{/, "", tmp)
          tmp = line; c = gsub(/\}/, "", tmp)
          if (line ~ /^[[:space:]]*"[^"]+"[[:space:]]*:[[:space:]]*"/) print NR
          depth += o - c
          if (depth <= 0) { in_dep = 0; opened = 0; depth = 0 }
        }
      ' "$f" 2>/dev/null
      ;;
    src-tauri/Cargo.toml)
      awk '
        /^\[/ { if ($0 ~ /^\[(target\..*\.)?(dependencies|dev-dependencies|build-dependencies)\]/) in_dep = 1; else in_dep = 0; next }
        { if (in_dep && $0 ~ /^[[:space:]]*[A-Za-z0-9_.-]+[[:space:]]*=/) print NR }
      ' "$f" 2>/dev/null
      ;;
  esac
}

# 从依赖行里取包名：`    "left-pad": "1.3.0",` → left-pad ｜ `serde = { … }` → serde
dep_name_of() {
  printf '%s' "$1" | sed -E 's/^[[:space:]]*"?'"'"'?([A-Za-z0-9_@/.-]+).*/\1/'
}

# 从依赖行里取版本串：`    "typescript": "^5.0.0",` → ^5.0.0 ｜ `serde = { version = "1.0" }` → 1.0
dep_ver_of() {
  printf '%s' "$1" | sed -E 's/^[[:space:]]*"?[A-Za-z0-9_@/.-]+"?[[:space:]]*[:=][[:space:]]*\{?[[:space:]]*("?version"?[[:space:]]*[:=][[:space:]]*)?"?([^",}]+)"?.*/\2/'
}

# S4 证据行（格式见 triage-rules.md §2：`S4 依赖 package.json:+axios`）
#   ① 优先找「新出现的包名」= 依赖区段内的 `+` 行，且该包名没被同一次 diff 的 `-` 行拿掉
#      （`-typescript` + `+typescript` 是**版本升级**，不是新包，不算 `+新包`）
#   ② 没有新包时退化为 `修改 <包名>` / `删除 <包名>`
#   旧实现取「区段内第一条增删行」，实测加 axios 却输出 `+typescript` → 会误导 M6 白名单判定（已修）
s4_manifest() {
  local f="$1" dep_lines p ln kind text name="" removed=" "

  dep_lines=" $(dep_linenos "$f" | tr '\n' ' ')"
  [[ "$dep_lines" == " " ]] && return 1

  # 被删掉的包名集合（用来判「这个 + 行是新包还是升级」）
  while IFS=$'\t' read -r p ln kind text; do
    [[ -n "$p" && "$kind" == "-" ]] || continue
    case "$dep_lines" in *" $ln "*) : ;; *) continue ;; esac
    name="$(dep_name_of "$text")"
    [[ -n "$name" ]] && removed="${removed}${name} "
  done <<< "$(recs_of "$f")"

  # ① 新增包名
  while IFS=$'\t' read -r p ln kind text; do
    [[ -n "$p" && "$kind" == "+" ]] || continue
    case "$dep_lines" in *" $ln "*) : ;; *) continue ;; esac
    name="$(dep_name_of "$text")"
    [[ -n "$name" ]] || continue
    case "$removed" in *" $name "*) continue ;; esac
    printf '%s:+%s' "$f" "$name"
    return 0
  done <<< "$(recs_of "$f")"

  # ② 退化：区分「升级 / 新增 / 删除（含降级）」——按包名把两侧版本配对
  #    `-  "typescript": "^5.0.0"` + `+  "typescript": "^6.0.0"` → `typescript ^5.0.0→^6.0.0`
  #    旧实现直接取「区段内第一条增删行」，于是**版本升级会被报成 `删除 typescript`**（QA D-12）。
  local -A OLDV NEWV
  local names=() n
  while IFS=$'\t' read -r p ln kind text; do
    [[ -n "$p" ]] || continue
    case "$kind" in "+"|"-") : ;; *) continue ;; esac
    case "$dep_lines" in *" $ln "*) : ;; *) continue ;; esac
    name="$(dep_name_of "$text")"
    [[ -n "$name" ]] || name="<未知>"
    case " ${names[*]:-} " in *" $name "*) : ;; *) names+=("$name") ;; esac
    if [[ "$kind" == "-" ]]; then
      OLDV["$name"]="$(dep_ver_of "$text")"
    else
      NEWV["$name"]="$(dep_ver_of "$text")"
    fi
  done <<< "$(recs_of "$f")"

  for n in ${names[@]+"${names[@]}"}; do
    if [[ -n "${OLDV[$n]:-}" && -n "${NEWV[$n]:-}" ]]; then
      # 两侧同名同版本 = 只动了行尾逗号之类的格式（删邻居留下的尾巴），不是依赖事件 → 看下一个包
      [[ "${OLDV[$n]}" == "${NEWV[$n]}" ]] && continue
      printf '%s:%s %s→%s' "$f" "$n" "${OLDV[$n]}" "${NEWV[$n]}"
      return 0
    fi
    if [[ -n "${NEWV[$n]:-}" ]]; then
      printf '%s:新增 %s %s' "$f" "$n" "${NEWV[$n]}"
      return 0
    fi
    printf '%s:删除 %s %s' "$f" "$n" "${OLDV[$n]}"
    return 0
  done

  return 1
}

for f in "package.json" "src-tauri/Cargo.toml"; do
  file_changed "$f" || continue
  if ev="$(s4_manifest "$f")"; then
    add_hit "S4" "S4 依赖 $ev"
  fi
done

for f in "pnpm-lock.yaml" "src-tauri/Cargo.lock"; do
  file_changed "$f" && add_hit "S4" "S4 依赖 $f（lock 文件有增删行）"
done

# 新增的依赖清单文件本身（未跟踪）= 依赖事件
for f in ${UNTRACKED[@]+"${UNTRACKED[@]}"}; do
  case "$f" in
    */package.json|package.json|*/Cargo.toml|src-tauri/Cargo.toml|pnpm-lock.yaml|*/pnpm-lock.yaml|src-tauri/Cargo.lock)
      add_hit "S4" "S4 依赖 $f（新增依赖清单文件）" ;;
  esac
done

# ============================================================================
# S5 · 对外契约：tauri command 签名 / ipc.ts DTO / api.rs 路由 / mcp
# ============================================================================
# ① src-tauri/src/**/*.rs 中 #[tauri::command] 后的 fn 签名行
while IFS=$'\t' read -r p ln kind text; do
  [[ -n "$p" ]] || continue
  case "$p" in src-tauri/src/*.rs|src-tauri/src/*/*.rs|src-tauri/src/*/*/*.rs) ;; *) continue ;; esac
  printf '%s' "$text" | grep -qE '^[[:space:]]*(pub[[:space:]]+)?(async[[:space:]]+)?fn[[:space:]]+[A-Za-z0-9_]+' || continue
  # 用工作区文件回看该行前 6 行里是否有 #[tauri::command]（-U0 没有上下文行）
  if [[ -f "$p" ]]; then
    ctx="$(sed -n "$(( ln > 6 ? ln - 6 : 1 )),${ln}p" "$p" 2>/dev/null || true)"
    if printf '%s' "$ctx" | grep -q '#\[tauri::command'; then
      fn_name="$(printf '%s' "$text" | sed -E 's/.*fn[[:space:]]+([A-Za-z0-9_]+).*/\1/')"
      add_hit "S5" "S5 契约 command:$fn_name"
    fi
  fi
done < "$REC_FILE"

# ② src/lib/ipc.ts 的导出契约 / ipc 方法签名
#    同样受 `-U0` 限制：改的是 interface 里的字段，header 行不在 diff 里。
#    因此先算出工作区文件里「契约行」的行号集合，再看改动行号是否落在集合内。
ipc_contract_map() {
  awk '
    /^export[[:space:]]+interface[[:space:]]+[A-Za-z0-9_]+/ {
      nm = $0
      sub(/^export[[:space:]]+interface[[:space:]]+/, "", nm)
      sub(/[^A-Za-z0-9_].*/, "", nm)
      blk = nm; in_blk = 1; print NR "\t" nm; next
    }
    /^export[[:space:]]+type[[:space:]]+[A-Za-z0-9_]+/ {
      nm = $0
      sub(/^export[[:space:]]+type[[:space:]]+/, "", nm)
      sub(/[^A-Za-z0-9_].*/, "", nm)
      print NR "\t" nm; next
    }
    in_blk && /^}/ { in_blk = 0; blk = ""; next }
    {
      if (in_blk) { print NR "\t" blk }
      else if ($0 ~ /^[[:space:]]*[A-Za-z0-9_]+[[:space:]]*(<[^>]*>)?[[:space:]]*\(.*\)[[:space:]]*:/) {
        m = $0
        sub(/^[[:space:]]*/, "", m)
        sub(/[[:space:]]*(<.*)?\(.*$/, "", m)
        print NR "\tmethod:" m
      }
    }
  ' "src/lib/ipc.ts" 2>/dev/null || true
}

if file_changed "src/lib/ipc.ts" && [[ -f "src/lib/ipc.ts" ]]; then
  IPC_MAP="$(ipc_contract_map)"
  s5_ipc=""
  while IFS=$'\t' read -r p ln kind text; do
    [[ -n "$p" ]] || continue
    hit_name="$(printf '%s\n' "$IPC_MAP" | awk -F'\t' -v l="$ln" '$1 == l { print $2; exit }')"
    if [[ -n "$hit_name" ]]; then
      s5_ipc="ipc.ts:${hit_name}"
      break
    fi
  done <<< "$(recs_of "src/lib/ipc.ts")"
  [[ -n "$s5_ipc" ]] && add_hit "S5" "S5 契约 $s5_ipc"
fi

# ③ api.rs 路由串 / mcp 目录
if file_changed "src-tauri/src/api.rs"; then
  if m="$(first_match_in "src-tauri/src/api.rs" '/api/v1/')"; then
    add_hit "S5" "S5 契约 路由 api.rs:${m#*:}"
  fi
fi
for f in ${CHANGED[@]+"${CHANGED[@]}"}; do
  case "$f" in
    mcp/*) add_hit "S5" "S5 契约 mcp 面 $f" ;;
  esac
done

# ============================================================================
# S6 · 权限点 / 数据隔离 / 数据迁移（全 diff 内容正则，词边界）
# S-1.1：内容正则**只扫代码路径**，排除 docs/** 与所有 *.md
#        （理由见 triage-rules.md §2 末尾：文档引用字面量≠权限变更，假阳会造成红灯疲劳）
# ============================================================================
CODE_PATHS='^(src|src-tauri|tools|mcp|scripts|\.github)/'
if m="$(first_match_any '(^|[^A-Za-z0-9_])(DANGEROUS_PERMS|PERMS|perm_for|sanitize_permissions|data_root\(|migrate_|state\.corrupt)' 0 '' "$CODE_PATHS" 1)"; then
  add_hit "S6" "S6 权限/迁移 $(printf '%s' "$m" | sed -E 's#^(.*)/([^/]*):#\2:#')"
fi

# ============================================================================
# S7 · 规模超预算（严格 >10 文件 或 >500 行；**未跟踪与删除均计入**）
# ============================================================================
S7_FILES=${#CHANGED[@]}
S7_LINES=0
while IFS=$'\t' read -r add del _path; do
  [[ -n "${_path:-}" ]] || continue
  if [[ "$add" == "-" || "$del" == "-" ]]; then
    S7_LINES=$(( S7_LINES + 1 ))                 # 二进制按 1 行
  else
    S7_LINES=$(( S7_LINES + add + del ))
  fi
done <<< "$(git diff --no-renames --numstat --diff-filter=ACMRD "$BASE_REF" 2>/dev/null || true)"

for f in ${UNTRACKED[@]+"${UNTRACKED[@]}"}; do
  [[ -f "$f" ]] || continue
  n="$(awk 'END{print NR}' "$f" 2>/dev/null || echo 0)"
  S7_LINES=$(( S7_LINES + n ))
done

if [[ "$S7_FILES" -gt 10 || "$S7_LINES" -gt 500 ]]; then
  add_hit "S7" "S7 规模 ${S7_FILES} 文件/${S7_LINES} 行"
fi

# ============================================================================
# S8 · fast lane 三件套失败后顶格重试（机械不可判，读任务卡声明）
# ============================================================================
S8_NOTE=""
if [[ -z "$CARD" ]]; then
  S8_NOTE="S8 未判（未提供 --card，S8 是卡片声明项）"
else
  s8="$(grep -a -m1 -oE 'S8[[:space:]]*[=＝][[:space:]]*(是|否|yes|no|YES|NO)' "$CARD" 2>/dev/null | sed -E 's/.*[=＝][[:space:]]*//' | tr -d '[:space:]' || true)"
  case "$s8" in
    是|yes|YES) add_hit "S8" "S8=是（任务卡声明 fast lane 三件套失败后顶格重试）" ;;
    否|no|NO)   S8_NOTE="S8=否（任务卡声明，未触发顶格重试）" ;;
    *)          S8_NOTE="S8 未判（任务卡未写 S8=是/否，按否处理并在留痕中标明）" ;;
  esac
fi

# ============================================================================
# S9 · 碰运行数据（ZFM_DATA_DIR / state.json / state.corrupt / .bak / data/ 前缀）
# S-1.1：①内容正则只扫代码路径（排除 docs/** 与 *.md），剔除纯注释后再判（§5 反例）
#        ②`data/` 路径口径**保持全局**——真碰到数据目录，什么文件都算
# ============================================================================
s9_hit="$(CODE_PATHS="$CODE_PATHS" awk -F'\t' '
  {
    p = $1; ln = $2
    if (p ~ /^data\//) { print p ":" ln; found = 1; exit }          # ② 全局路径口径
    if (p ~ /\.md$/) next                                            # ① 排除 *.md
    if (p !~ ENVIRON["CODE_PATHS"]) next
    text = $0
    sub(/^[^\t]*\t[^\t]*\t[^\t]*\t/, "", text)
    if (text ~ /^[[:space:]]*$/ || text ~ /^[[:space:]]*(\/\/|\/\*|\*|#|<!--)/) next
    if (text ~ /ZFM_DATA_DIR|state\.json|state\.corrupt|\.bak/) { print p ":" ln; found = 1; exit }
  }
' "$REC_FILE")"
[[ -n "$s9_hit" ]] && add_hit "S9" "S9 运行数据 $(printf '%s' "$s9_hit" | sed -E 's#^(.*)/([^/]*):#\2:#')"

# ============================================================================
# S10 · 插件权限表 / 安装器 / 发版链
# ============================================================================
for f in "src-tauri/windows/installer.nsi" ".github/workflows/release.yml"; do
  file_changed "$f" && add_hit "S10" "S10 安装/发版 $f"
done
if file_changed "src-tauri/src/api.rs"; then
  if m="$(first_match_in "src-tauri/src/api.rs" '(^|[^A-Za-z0-9_])(DANGEROUS_PERMS|PERMS)')"; then
    add_hit "S10" "S10 安装/权限 api.rs:${m#*:}（PERMS 区块）"
  fi
fi

# ============================================================================
# S11 · 动效令牌数值变更（跨仓契约；仅注释变动不命中）
# ============================================================================
for f in "src/design/tokens.css" "src/design/springs.ts"; do
  file_changed "$f" || continue
  if m="$(first_match_in "$f" '(--t-|--ease|--spring|stiffness|damping|mass|[0-9]+ms)' 1)"; then
    add_hit "S11" "S11 动效令牌 ${f##*/}:${m#*:}"
  fi
done

# ============================================================================
# S12 · 治理文件 / 判级规则自身
# ============================================================================
for f in "docs/agents/load-bearing.md" "CODEOWNERS" "docs/agents/triage-rules.md" \
         "docs/agents/gates-map.md" "AGENTS.md" "DECISIONS.md"; do
  file_changed "$f" && add_hit "S12" "S12 治理文件 $f"
done

# ============================================================================
# 输出
# ============================================================================
RULE_ORDER=(S1 S2 S3 S4 S5 S6 S7 S8 S9 S10 S11 S12)
SUMMARY=""
HIT_RULES=0
for r in "${RULE_ORDER[@]}"; do
  c="${HIT_COUNT[$r]:-0}"
  [[ "$c" -eq 0 ]] && continue
  HIT_RULES=$((HIT_RULES + 1))
  part="${HIT_FIRST[$r]}"
  [[ "$c" -gt 1 ]] && part="$part（共 ${c} 处，其余见明细）"
  if [[ -z "$SUMMARY" ]]; then SUMMARY="$part"; else SUMMARY="$SUMMARY；$part"; fi
done

if [[ "$HIT_RULES" -eq 0 ]]; then
  echo "判级：fast（未命中 S1–S12；diff ${S7_FILES} 文件/${S7_LINES} 行；base=${BASE_REF}；rules=${RULES_VERSION}）"
  [[ -n "$S8_NOTE" ]] && echo "  - 注：$S8_NOTE"
  exit 0
fi

echo "判级：slow（命中 ${SUMMARY}；base=${BASE_REF}；rules=${RULES_VERSION}）"
for e in "${EVIDENCE[@]}"; do
  echo "  - $e"
done
[[ -n "$S8_NOTE" ]] && echo "  - 注：$S8_NOTE"
echo "  - 规模统计：${S7_FILES} 文件/${S7_LINES} 行（阈值 >10 文件或 >500 行）"
exit 1
