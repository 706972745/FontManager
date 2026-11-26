#!/usr/bin/env bash
# ============================================================================
# FontManager · 黄金路径冒烟（golden path smoke）
#
# 依据：《大型项目AI-Agent可控开发操作手册（交付版）》第五部分 5.2
#       ——「冒烟脚本列入承重墙；人写或独立会话写+人签（Agent 写冒烟=被测者造尺子）」。
#       本脚本由 QA 独立编写（不参考实现者的自检结论），**脚本本身列入承重墙候选，
#       需人工签收后才能作为验收依据**。签名栏：
#           QA 编写：严过关 2026-11-26 ｜ 人工签收：__________ 日期：__________
#
# ---------------------------------------------------------------------------
# 覆盖范围（本脚本能判定的东西）
#   S1 环境         pnpm 可用（找不到时自动 source 共享工具链 env.sh）
#   S2 构建可产出    `pnpm build` EXIT 0 且 `dist/index.html` 存在
#                    → 防 2.4.3「发出去还是旧前端」那类事故的最低判据
#   S3 启动兜底链    `tests/bootBoundary.test.ts` 单独跑全绿
#                    → 渲染守卫 + BootErrorBoundary 包裹（2.4.4 装完打不开的防线）
#   S4 启停状态机    familyState + installDir + libraryData 三个测试文件全绿
#   S5 套字与名解析  applyPlan + fontNames 两个测试文件全绿
#   S6 状态持久化    snapshot + autoTagPersistence 两个测试文件全绿
#   S7 i18n 完整性   `pnpm i18n:check` EXIT 0
#   S8 安全闸·静默   `tools/check-silent-paths.mjs` 输出 `FAIL 0`
#   S9 安全闸·路线C  `tools/route-c.mjs --assert-on` 输出 `on`
#
# ---------------------------------------------------------------------------
# 边界（必须读：本脚本**不是**端到端冒烟）
#   本机为无头/CI 可行环境，Tauri 真机 GUI 链路跑不起来（需要 WebView2 窗口、
#   真实字体库、真实安装/启停权限）。因此下列「业务闭环」**不在**本脚本覆盖内，
#   只能由人真机签收：
#     1. 冷启动 → 启动页结束 → 主界面出现（真机，含 WebView2 数据目录迁移）
#     2. 速览悬停/切换 → 完整界面（真空转、白圈类视觉回归只有肉眼可判）
#     3. 套字：在设计软件里对选中文本套用字体（真机 + 第三方软件）
#     4. 启停/安装字体：真机写注册表/字体目录，可撤销性验证
#     5. 设置保存 → 重启后仍在（真实 data 根、原子写、.bak 回滚链）
#     6. 安装器：`installer.nsi` 静默安装/卸载全流程（本脚本只做静态扫描）
#
#   待补清单（期 2/期 3 补齐，每加一条都要人签）：
#     [ ] 真机黄金路径录屏+日志签收单（无自动化，人工清单化）
#     [ ] Rust 侧关键不变量冒烟（`cargo test --lib` 336 项已存在，但不在本脚本：
#         便携工具链下冷构建分钟级，不适合做每任务必跑的冒烟，归 AGENTS.md G5）
#     [ ] 安装器静默安装/卸载的端到端脚本（需 Windows runner + 数字签名策略）
#     [ ] 状态文件损坏自愈链（state.corrupt → .bak → 认命）的故障注入冒烟
#     [ ] flaky 隔离舱接入（手册 5.2：flaky <5% 是门禁健康度指标）
#
# ---------------------------------------------------------------------------
# 用法（Git Bash / WSL / Linux 均可）：
#     bash scripts/smoke/golden-path.sh              # 全跑
#     bash scripts/smoke/golden-path.sh s3 s7        # 只跑指定项（调试用）
#     ZFM_ENV_SH=/path/to/env.sh bash scripts/...    # 指定工具链引导脚本
#
# 退出码：0 = 全部 PASS；1 = 有 FAIL（任一项 FAIL 即 1，不做"部分通过"）
# 输出格式：`[PASS]/[FAIL] <编号> <名称>  <耗时>ms`，末尾 `PASS n / FAIL m`。
# 判定口径：只认「命令退出码 + 关键产物/关键输出断言」，**不解析测试数量**——
# 数量断言留给手册 M7 的单调性检查，冒烟只回答"主链路还活着吗"。
# ============================================================================

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)" || {
  echo "无法定位仓库根" >&2
  exit 1
}
cd "$ROOT" || exit 1

PASS=0
FAIL=0
FAILED_ITEMS=()

# ── 计时（毫秒）──────────────────────────────────────────────────────────────
now_ms() {
  local ns
  ns="$(date +%s%N 2>/dev/null)"
  case "$ns" in
    *N|'') echo $(( $(date +%s) * 1000 )) ;;   # 无 %N 支持的 date：退化为秒精度
    *)     echo $(( ns / 1000000 )) ;;
  esac
}

# ── 单项执行器：命令退出码即判据，FAIL 时把最后 25 行原始输出贴出来 ──────────
check() {
  local id="$1" name="$2" fn="$3"
  local start end ms out code
  start="$(now_ms)"
  out="$("$fn" 2>&1)"
  code=$?
  end="$(now_ms)"
  ms=$(( end - start ))

  if [ "$code" -eq 0 ]; then
    printf '[PASS] %-3s %-34s %6dms\n' "$id" "$name" "$ms"
    PASS=$(( PASS + 1 ))
  else
    printf '[FAIL] %-3s %-34s %6dms  (exit=%d)\n' "$id" "$name" "$ms" "$code"
    printf '%s\n' "$out" | tail -n 25 | sed 's/\r$//; s/^/       | /'
    FAIL=$(( FAIL + 1 ))
    FAILED_ITEMS+=("$id $name")
  fi
}

# ── S1 环境：pnpm 引导（手册 5.1 的命令表全部以 pnpm 为入口）─────────────────
bootstrap_pnpm() {
  command -v pnpm >/dev/null 2>&1 && return 0

  local f
  local candidates=()
  [ -n "${ZFM_ENV_SH:-}" ] && candidates+=("$ZFM_ENV_SH")
  candidates+=(
    "$ROOT/../../软件/FontManager/Fonts工程文件/env.sh"
    "E:/Users/87557/文档/wordbuddy/软件/FontManager/Fonts工程文件/env.sh"
  )
  for f in "${candidates[@]}"; do
    if [ -f "$f" ]; then
      # shellcheck disable=SC1090
      source "$f" >/dev/null 2>&1
      command -v pnpm >/dev/null 2>&1 && return 0
    fi
  done

  echo "找不到 pnpm。请先 source 共享工具链 env.sh，或设 ZFM_ENV_SH 指向它。"
  echo "（本仓库 pnpm 与 cargo 均为便携工具链，不在系统 PATH，见 AGENTS.md 命令节）"
  return 1
}

# 注意：环境引导必须在**当前 shell 顶层**执行（不能只放在某个 check 子 shell 里），
# 否则 source 出来的 PATH 随子 shell 一起丢掉——后续所有 pnpm 项都会假红。
PNPM_READY=0
if bootstrap_pnpm >/dev/null 2>&1; then
  PNPM_READY=1
fi

item_env() {
  [ "$PNPM_READY" -eq 1 ] || {
    echo "pnpm 不可用：未在 PATH 中找到，且未能 source 到共享工具链 env.sh"
    echo "请设 ZFM_ENV_SH 指向 env.sh（或手动 source 后再跑本脚本）"
    return 1
  }
  echo "pnpm $(pnpm --version)"
  node --version
}

# ── S2 构建可产出：EXIT 0 且 dist/index.html 真的新生成 ──────────────────────
item_build() {
  rm -f dist/index.html
  pnpm build || return 1
  [ -f dist/index.html ] || { echo "构建 EXIT 0 但 dist/index.html 不存在"; return 1; }
  echo "dist/index.html $(wc -c < dist/index.html) bytes"
}

# ── S3 启动兜底链：渲染守卫 + BootErrorBoundary 必须有测试守（单独跑）────────
item_boot() {
  node --test tests/bootBoundary.test.ts
}

# ── S4/S5/S6 核心链路测试（选定的关键文件，不做全量——全量属 AGENTS.md G3）────
item_state_machine() {
  node --test tests/familyState.test.ts tests/installDir.test.ts tests/libraryData.test.ts
}

item_apply_parse() {
  node --test tests/applyPlan.test.ts tests/fontNames.test.ts
}

item_persistence() {
  node --test tests/snapshot.test.ts tests/autoTagPersistence.test.ts
}

# ── S7 i18n 完整性 ──────────────────────────────────────────────────────────
item_i18n() {
  pnpm i18n:check
}

# ── S8 安全闸：安装器静默路径必须 FAIL 0 ────────────────────────────────────
item_silent_paths() {
  local out
  out="$(node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi)" || {
    echo "$out"
    return 1
  }
  if printf '%s\n' "$out" | grep -q 'FAIL 0'; then
    printf '%s\n' "$out" | tail -n 1
    return 0
  fi
  echo "$out"
  echo "输出中未找到 'FAIL 0'——静默路径检查结论不可判定"
  return 1
}

# ── S9 安全闸：路线 C 开关必须开着 ──────────────────────────────────────────
item_route_c() {
  local out
  out="$(node tools/route-c.mjs --assert-on)" || {
    echo "$out"
    return 1
  }
  if printf '%s\n' "$out" | tr -d '\r' | grep -qx 'on'; then
    echo "on"
    return 0
  fi
  echo "$out"
  echo "route-c 输出不是 'on'（当前开关状态见上）"
  return 1
}

# ── 项目表：id → 名称 → 函数 ────────────────────────────────────────────────
ALL_ITEMS=(s1 s2 s3 s4 s5 s6 s7 s8 s9)
declare -A ITEM_NAME=(
  [s1]='环境引导(pnpm 可用)'
  [s2]='构建产出 dist/index.html'
  [s3]='启动兜底链 bootBoundary'
  [s4]='启停状态机 state-machine'
  [s5]='套字与名解析 apply/parse'
  [s6]='状态持久化 persistence'
  [s7]='i18n 完整性'
  [s8]='安全闸 静默路径 FAIL 0'
  [s9]='安全闸 route-c = on'
)
declare -A ITEM_FN=(
  [s1]='item_env'
  [s2]='item_build'
  [s3]='item_boot'
  [s4]='item_state_machine'
  [s5]='item_apply_parse'
  [s6]='item_persistence'
  [s7]='item_i18n'
  [s8]='item_silent_paths'
  [s9]='item_route_c'
)

SELECTED=("${ALL_ITEMS[@]}")
if [ "$#" -gt 0 ]; then
  SELECTED=("$@")
fi

echo "======================================================================"
echo " FontManager 黄金路径冒烟（构建 + 关键链路级；真机 E2E 待人工签收）"
echo " 仓库：$ROOT"
echo " 时间：$(date '+%Y-%m-%d %H:%M:%S') ｜ 节点：$(hostname 2>/dev/null || echo '-')"
echo "======================================================================"

for id in "${SELECTED[@]}"; do
  fn="${ITEM_FN[$id]:-}"
  if [ -z "$fn" ]; then
    echo "[FAIL] $id —— 未知检查项（可选：${ALL_ITEMS[*]}）"
    FAIL=$(( FAIL + 1 ))
    FAILED_ITEMS+=("$id 未知项")
    continue
  fi
  check "$id" "${ITEM_NAME[$id]}" "$fn"
  # 环境没起来时后续 pnpm 项必然连带红，直接收尾更诚实（不制造二次噪音）
  if [ "$id" = "s1" ] && [ "$FAIL" -gt 0 ]; then
    echo
    echo "环境引导失败，后续 pnpm 相关检查无法执行——按失败处理，先修工具链（见 AGENTS.md 命令节）。"
    break
  fi
done

echo "----------------------------------------------------------------------"
echo "PASS $PASS / FAIL $FAIL"
if [ "$FAIL" -gt 0 ]; then
  echo "失败项："
  for f in "${FAILED_ITEMS[@]}"; do echo "  - $f"; done
  echo "结论：冒烟不通过。原始输出见上方每个 [FAIL] 项。"
  exit 1
fi
echo "结论：本次冒烟全部通过。"
echo "注意：本脚本只证明「构建可产出 + 关键链路单测活着 + 三道安全闸未失效」；"
echo "      真机端到端（冷启动→速览→套字→设置保存）仍需人工签收，见文件头部边界与待补清单。"
exit 0
