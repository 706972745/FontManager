# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-28 21:49（2.8.6 已发版，公开仓 release 流水线 success）

## 目标（本次会话）

用户反馈「速览展开/收起动画一卡一卡，过程越快越好」→ 定性为「每帧改窗口尺寸」而非曲线问题 → 改成裁切框动画（方案 A）+ 修掉展开「闪一下」→ 发版 2.8.6 到公开仓。
任务卡：`2026-11-28-quickbar-anim-easing.md`（fast）、`2026-11-28-quickbar-expand-start.md`（fast）、`2026-11-28-quickbar-dock-clip-anim.md`（fast，含 §8 闪烁修复）、`2026-11-28-release-2-8-4/5/6.md`（4/5 为 slow，6 为 fast）。

## 现状（一句话）

三轮修复全部发版，**最新 = v2.8.6**（公开仓 release 已发布、5 个资产可下载），两仓 tag 各指自己那侧，全门禁绿。

| 项 | 状态 | 证据 |
|---|---|---|
| 曲线换 `cubic-bezier(0.4,0,0.2,1)` | ✅ 2.8.4 | `lib/quickbarAnim.ts` 的 `standardEase`；与 `--ease-std` 逐位对账单测 |
| 时长 200 → 280ms | ✅ 2.8.4（后续被 2.8.6 的 180ms 取代） | `QUICKBAR_ANIM_MS`（hook 与单测共用同一份） |
| 起步跳一截（起表时刻） | ✅ 2.8.5 | 首个 rAF 时间戳起表，首帧进度恒为 0 |
| **动画期间窗口尺寸不动** | ✅ 2.8.6 | `animateHeight` 逐帧只写 `.qb-frame` 高度；展开前一次 `setSize` 到位、收起末帧后才缩 |
| **时长 325 → 180ms** | ✅ 2.8.6 | `QUICKBAR_ANIM_MS = 180`；165Hz 下约 30 帧 |
| **展开起点 0px** | ✅ 2.8.6 | `fromH = 0`；收起节奏不变（满高 → 34px → 1s → 细线） |
| **展开「闪一下」** | ✅ 2.8.6 | `QuickBar.frameStyle` 不再持有 `.qb-frame` 的 height；`app.css:6469` 注释写明「不要再加回来」 |
| G1/G2/G3 | ✅ 2.8.6 复跑 | `OK` / `✓ built in 6.61s` / `tests 554 / pass 553 / fail 0 / skipped 1` |
| G4/G5 | ✅ 2.8.6 复跑 | `Finished 16.31s` / `338 passed; 0 failed; 16 ignored` |
| G6/G7 | ✅ | `FAIL 0 · WARN 2` / `on` |
| M1/M2-M3/M6 | ✅ | `通过：4 个改动文件` / `PASS` / `PASS` |
| M10/M11 | ✅ | `AGENTS.md` 81 行 / 92 条路径引用无失效 |
| M15 / spec | ✅ | 发版卡 `fast（4 文件/94 行）`；`release-2-8-6` spec 9/9 通过 |
| 两仓推送 / tag / release | ✅ | origin/main `7f11c0a` · private/main `79ec401` · run 46149929400 success |

## 已做决策

1. **曲线与时长必须成对改**（2.8.4 结论，仍有效）：只换曲线时内容轨 264 → 276（更差）。
2. **LEAD 用真·相位延迟**（2.8.4）；2.8.6 改成单轨后 LEAD 已不参与动画，相关常量保留。
3. **常量搬进 `lib/quickbarAnim.ts`**：hook 与单测吃同一份，帧位移护栏才咬得住（QA 变异测试逼出来的）。
4. **病根不在曲线、在每帧代价**（2.8.6）：速览与主界面是同一个窗口同一个 WebView，每帧 `setSize` 必然让 WebView2 重建呈现目标 + 整页重新合成；165Hz 每帧预算 6.1ms。改成「窗口不动、只动裁切框」后每帧 0 次 IPC。
5. **React 不持有 `.qb-frame` 的 height**（2.8.6）：否则 `setBar(null)` 那次提交会把它清空，外壳回落满高 → 「闪一下」。
6. **公开仓只带白名单文件**：本地 `main` 的 workshop 方案 B 尚未公开，不整包 merge。

## 下一步（交接）

1. 真机复测可下 release 的 `FontManager_2.8.6_x64-setup.exe`；本机已装的是同码本地构建。
2. 卡 §9 记的 4 条后续（均未做，需另开卡）：`bar` state 已成死输出（10 处 `setBar`、每周期白触发 1~2 次虚拟列表重渲染）；「减少动效」下 `morph` 恒 null 导致进速览无 React 钉高；「不要给 bar 写行内 height」没有机械护栏；`HINT_HOLD_MS=1000` 属产品参数（用户要求保持）。
3. 另开卡：`toolchain/env/bin/pnpm` shim 硬编码 node `22.22.2-6`（本机 `22.23.4-6`）→ `source env.sh && pnpm test` 失效，绕法用 corepack 路径。

## 约束

- 不碰 LB-01~LB-10；不动 `tokens.css` / `springs.ts`（曲线副本放 lib 并单测对账）
- 不删任何守卫与兜底；本轮不动 Rust（`morph_window` 未被使用，仍保留）
- 公开仓禁止 `AGENTS.md` / `docs/agents/` / `scripts/` / `.spec/` / `STATE.md`；公开 tag 不得指向含治理文件的提交

## 上下文健康度

三轮修复 + 三次发版全部闭环；遗留 4 条可选改进已在上面列明，均不影响当前发布态。
