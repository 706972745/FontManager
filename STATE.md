# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-30 21:55（Round 3：速览收起字重不跳 + A6 首批异步订阅，已重打包/重装/真机验收）

## 任务

Round 3：用户补充「收起字重，卡片会跳一下是速览界面才会出现」后，修复 QuickBar（以及同根的主界面）收起结尾跳动；随后按优先级继续 A6 首批异步订阅助手。要求不放宽安全边界，**不上传 GitHub**。

## 现状

速览/主界面跳变已由共享 `FaceListExpansion` 修复；A6 助手与 6 条非启动链订阅迁移完成。NSIS 已重打包并覆盖安装，2.8.8 正在运行。未 commit / 未 push。

## 已完成

| 项 | 状态 | 证据 |
|---|---|---|
| 速览收起跳变 | ✅ | `.qb-faces` 外层只裁剪，8/1/5 间距移入 `.qb-faces-inner`；GDI 轨迹 558→487，末段 3/1/1px，无 14px 尾跳 |
| 主界面同根回归 | ✅ | `.card-styles` 10/1/6 移入 `.card-styles-inner`；轨迹 443→387，末段 1px |
| 共享组件 | ✅ | `FaceListExpansion` 统一外层动画 + 内层间距；两处均迁移 |
| A6 helper | ✅ | `subscribeAsync` + 7 条单测：晚到竞态、幂等、同步抛错、reject、off 抛错 |
| A6 迁移 | ✅ | SettingsOverlay 2 条 + useQuickbarDock 4 条；未碰 App/fontStore/tray |
| 前端门禁 | ✅ | G3 657/656/0/1；tsc EXIT 0；G2 ✓5.48s |
| Rust 门禁 | ✅ | G4 Finished 0.95s；G5 361/0/16 |
| 公共门禁 | ✅ | G1 OK · G6 FAIL0/WARN2 · G7 on · M6/M2-M3 PASS · M10 81 · M11 92/0 |
| 任务级门禁 | ✅ | 跳变卡 slow S7 7/520 + M1 + spec；A6 fast 5/333 + M1 |
| wb-exec | ✅ | `458e7592ed01`、`cfb5d0048421` 均 done / exit 0 / violations=[] |
| 打包/安装 | ✅ | 9,835,788 B；SHA-256 `eba97a94…b756cb`；NSIS 静默安装 EXIT 0；FileVersion 2.8.8 |
| 健康检查 | ✅ | ok=true、families 4215、faces 6895、routeCount 66；进程 Responding=true |

## 已做决策

1. **共享组件而不是两处各贴 CSS**：外层只 animating height/opacity/overflow，内层承担 margin/border/padding，避免两种视图再次漂移。
2. **A6 首批只改非启动链**：`src/App.tsx`、`fontStore.ts`、`tray.ts` 不碰；Settings 两个事件没注入真实 payload，不虚报端到端。
3. **版本仍 2.8.8**：本地优化构建，不是正式发版。
4. **QuickBar 为主诉证据**：用户澄清后专门以 QuickBar 水平分隔线做高帧轨迹；主界面是同组件回归。

## 待办

1. 用户按 `docs/qa/2026-11-30-round3-collapse-a6-qa.md` 复测速览/主界面收起、A6 热键与焦点、设置插件刷新。
2. 下一批优化：A8 需要先做扫描 profiling；A9 路径键专项；A1/A2 Profiler 基准仍可补。
3. 若用户仍感到尾帧跳动，优先检查 TanStack virtualizer 的 row measure 时序，不要回退 FaceListExpansion 的两层职责拆分。

## 上下文健康度

五个闭环齐：问题复现与根因 → wb-exec 实现 + 主控逐行复核 → 两卡 M15/M1/spec → NSIS 重装 → QuickBar 高帧轨迹与用户复测清单。已知缺口：Settings 事件未注入端到端、DPI 矩阵未跑、A6 其余调用点未迁移。
