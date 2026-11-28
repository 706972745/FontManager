# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-28 18:45（速览动画修复已发版 v2.8.4）

## 目标（本次会话）

用户反馈「速览界面的展开动画和收起动画看起来不流畅」→ 诊断 → 修复 → 真机验收 → 发版。
任务卡：`docs/agents/cards/2026-11-28-quickbar-anim-easing.md`（修复，fast）+ `2026-11-28-release-2-8-4.md`（发版，slow）。

## 现状（一句话）

动画三处修正已落地并通过用户真机验收，版本号升到 **2.8.4**，全门禁绿，准备推私有仓 + 公开仓 + 发 release。

| 项 | 状态 | 证据 |
|---|---|---|
| 曲线换 `cubic-bezier(0.4,0,0.2,1)` | ✅ | `lib/quickbarAnim.ts` 的 `standardEase`；与 `tokens.css` 的 `--ease-std` 逐位对账单测 |
| 时长 200 → 280ms | ✅ | `QUICKBAR_ANIM_MS`（搬到 lib 后 hook 与单测共用同一份） |
| LEAD 由「压缩」改「相位延迟」 | ✅ | `leadNormalized` 实现 `(t(D+L)-L)/D`，7 条旧断言原样通过 |
| 帧位移护栏（变异验证） | ✅ | 改 `QUICKBAR_ANIM_MS` → 200 时 `not ok 9 ... 216.3px` 变红（修前是假护栏） |
| 实测收益（Δ=980/60fps） | ✅ | 窗口 225.2→153.7、内容 264.4→155.4；首帧 225→8.2；空档 523.8→76 |
| 用户真机验收 | ✅ | 2026-11-28 18:38「我测试没什么问题」 |
| G1 / G2 / G3 | ✅ | `OK` / `✓ built in 6.39s` / `tests 554 / pass 553 / fail 0 / skipped 1` |
| G4 / G5 | ✅ | `Finished dev profile in 34.18s` / `338 passed; 0 failed; 16 ignored` |
| G6 / G7 | ✅ | `FAIL 0 · WARN 2` / `on` |
| M1 / M2-M3 / M6 | ✅ | `通过：11 个改动文件` / `PASS` / `PASS`（锁文件命中发版豁免） |
| M10 / M11 | ✅ | `AGENTS.md` 81 行 / 92 条路径引用无失效 |
| M15 | ✅ | 修复卡 `fast（3 文件/496 行）`；发版卡 `slow（S3 + S4 + S7 11 文件/602 行）` |
| spec `release-2-8-4` | ✅ | 9/9 字段、未过期、人签有效、承重墙 0 命中，EXIT 0 |
| 两仓推送 / tag / release | ⏳ 进行中 | 见发版卡 §5 |

## 已做决策

1. **不做「只换曲线」**：实测只换曲线时内容轨 264 → 276（更差），峰值由时长决定，曲线只挪位置 → 曲线与时长必须成对。
2. **不做「压缩内容」的 LEAD**：那正是顿的根因（前 45ms 静止 + 之后 155ms 冲完）。
3. **常量搬到 `lib/quickbarAnim.ts`**：测试与 hook 吃同一份，护栏才咬得住（这是 QA 变异测试逼出来的）。
4. **公开仓只带白名单文件**：本地 `main` 上的 workshop 方案 B（`src/workshop/*` 13000+ 行）尚未公开，不能整包 merge 进 `public`；公开侧 = `origin/main` + 本次 3 个源码/测试 + 5 个版本号 + README/CHANGELOG。
5. **版本号用 2.8.4**：`v2.8.3` tag 与 release 已存在，不可复用。

## 下一步（交接）

1. 两仓推送 + tag + release 的结论回填发版卡 §5。
2. 真机复测放在 release 产物上（`FontManager_2.8.4_x64-setup.exe`），重点仍是「起步不再暴起」与底边两角圆角。
3. 另开卡：`toolchain/env/bin/pnpm` shim 硬编码 node `22.22.2-6`（本机 `22.23.4-6`）→ `source env.sh && pnpm test` 失效，绕法用 corepack 路径。
4. 另开卡（可选）：`QuickBar.tsx` 的 `frameStyle` bar 分支可能在 `setBar(null)` 时被 React 清掉行内 height（机制成立、需抓帧证实）。

## 约束

- 不碰 LB-01~LB-10 任何路径；不动 `tokens.css` / `springs.ts`（曲线副本放 lib 并用单测对账）
- 不删任何守卫与兜底；不动 Rust 侧
- 公开仓禁止出现 `AGENTS.md` / `docs/agents/` / `scripts/` / `.spec/` / `STATE.md` 等治理文件

## 上下文健康度

修复 + 发版两条线都在本轮闭环，无未完成事务；遗留两个可选卡（pnpm shim、frameStyle 抓帧）已在上面列明。
