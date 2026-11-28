# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-28 19:47（2.8.5 已发版，公开仓 release 流水线 success）

## 目标（本次会话）

用户反馈「速览界面展开/收起动画不流畅」→ 诊断 → 修曲线/时长/LEAD（2.8.4）→ 用户复测「还是会卡一下」→ 修起表时刻（2.8.5）→ 发版到公开仓。
任务卡：`2026-11-28-quickbar-anim-easing.md`（fast）、`2026-11-28-quickbar-expand-start.md`（fast）、`2026-11-28-release-2-8-4.md` / `2026-11-28-release-2-8-5.md`（slow）。

## 现状（一句话）

两轮修复都已发版，**最新 = v2.8.5**（公开仓 release 已发布、5 个资产可下载），两仓 tag 各指自己那侧，全门禁绿。

| 项 | 状态 | 证据 |
|---|---|---|
| 曲线换 `cubic-bezier(0.4,0,0.2,1)` | ✅ 2.8.4 | `lib/quickbarAnim.ts` 的 `standardEase`；与 `--ease-std` 逐位对账单测 |
| 时长 200 → 280ms | ✅ 2.8.4 | `QUICKBAR_ANIM_MS`（hook 与单测共用同一份） |
| LEAD 由「压缩」改「相位延迟」 | ✅ 2.8.4 | `leadNormalized` 实现 `(t(D+L)-L)/D`，7 条旧断言原样通过 |
| 起步跳一截（起表时刻） | ✅ 2.8.5 | `animateHeight` 用第一个 rAF 时间戳起表，首帧进度恒为 0（改前约 29px） |
| 实测收益（Δ=980/60fps） | ✅ | 窗口 225.2→153.7、内容 264.4→155.4；首帧 225→8.2；空档 523.8→76 |
| G1/G2/G3 | ✅ 2.8.5 复跑 | `OK` / `✓ built in 6.82s` / `tests 554 / pass 553 / fail 0 / skipped 1` |
| G4/G5 | ✅ 2.8.5 复跑 | `Finished 16.84s` / `338 passed; 0 failed; 16 ignored` |
| G6/G7 | ✅ | `FAIL 0 · WARN 2` / `on` |
| M1/M2-M3/M6 | ✅ | `通过：8 个改动文件` / `PASS` / `PASS`（锁文件命中发版豁免） |
| M10/M11 | ✅ | `AGENTS.md` 81 行 / 92 条路径引用无失效 |
| M15 / spec | ✅ | 发版卡 `slow（S4：Cargo.lock 版本行）`；`release-2-8-5` spec 9/9 通过 |
| 两仓推送 / tag / release | ✅ | origin/main `a379b31` · private/main `3176c71` · run 46140287027 success |

## 已做决策

1. **曲线与时长必须成对改**：只换曲线时内容轨 264 → 276（更差），峰值由时长决定。
2. **LEAD 用真·相位延迟**，不再把内容压缩进 155ms（那是「先停一下再猛窜」的根因）。
3. **常量搬进 `lib/quickbarAnim.ts`**：hook 与单测吃同一份，帧位移护栏才咬得住（QA 变异测试逼出来的）。
4. **起表时刻改第一帧**：首帧成本（IPC + React 提交）不该被算进动画行程，代价 1 帧。
5. **版本号抬到 2.8.5**：`v2.8.4` tag 与 release 已存在不可复用；「覆盖最新版本」= 发一版更新的，不是重写旧 tag。
6. **公开仓只带白名单文件**：本地 `main` 的 workshop 方案 B 尚未公开，不整包 merge。

## 下一步（交接）

1. 真机复测可下 release 的 `FontManager_2.8.5_x64-setup.exe`；本机已装的是同码本地构建。
2. 仍可选的独立改进（都有卡内记录，未做）：收起到 34px 的「换脸」加 120ms 淡入（CSS 2 行，另开卡）；`restoreWindowHints()` 挪到动画结束；`await win.scaleFactor()` 缓存。
3. 另开卡：`toolchain/env/bin/pnpm` shim 硬编码 node `22.22.2-6`（本机 `22.23.4-6`）→ `source env.sh && pnpm test` 失效，绕法用 corepack 路径。
4. 另开卡（可选）：`QuickBar.tsx` 的 `frameStyle` bar 分支可能在 `setBar(null)` 时被 React 清掉行内 height（机制成立、需抓帧证实）。

## 约束

- 不碰 LB-01~LB-10；不动 `tokens.css` / `springs.ts`（曲线副本放 lib 并单测对账）
- 不删任何守卫与兜底；本轮不动 Rust
- 公开仓禁止 `AGENTS.md` / `docs/agents/` / `scripts/` / `.spec/` / `STATE.md`；公开 tag 不得指向含治理文件的提交

## 上下文健康度

两轮修复 + 两次发版全部闭环；遗留 4 条可选改进已在上面列明，均不影响当前发布态。
