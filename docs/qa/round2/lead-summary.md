# Round 2 复核：四条「疑似缺陷」最终判定

> 主理人汇编 ｜ 2026-12-01 ｜ 依据：`verify-qa.md`（QA 证伪复核）、`verify-eng.md`（工程师回归审查）
> 性质：对第一轮团队报告里 5 条「最值得修」的再审核。**结论不采信报告，只采信代码路径与测试。**

## 1. 最终判定表

| # | 主张 | 判定 | 处置 |
|---|---|---|---|
| 1 | 三个确认框打开时全局快捷键穿透 | **成立（P1）** | 已修：`modalLayer` 同步登记 `overlayRegistry` |
| 2 | 速览收起条鼠标点不开 | **不成立（误报）** | 已撤回；测试改为锁定真实展开路径 |
| 3 | 标签/分组右键危险项绕过确认链 | **成立（P1/P2）** | 已修：两处改走 `request*`；补焦点回填 |
| 4 | 「贴顶收起」图标语义反了 | **成立（P2，仅图标）** | 只翻图标；可访问名固定 |
| 5 | 「贴顶收起」不落盘 | **不成立（刻意设计）** | 已撤回；加测试锁住不变量 |

## 2. 每条的依据

### 1）确认框键盘穿透 —— 成立

- `App.topLayerOpen()` 只认 11 个来源，`trashConfirm` / `pendingDestructive` / `pendingResume` 均不在内。
- 三个对话框的 window 监听是 capture + 只对 Escape 生效，Space / Delete 一路放行。
- `spaceTakenByTarget` 救不了：对话框把焦点打到 `tabIndex={-1}` 的 div 面板上，`closest("button,…")` 为 null。
- `overlayRegistry` 在改动前只有 `usePopoverMenu` 写入，模态层是唯一空白区。
- 实际后果：Space 改启停、F 改收藏、C 叠对比、T 抢焦点；**分组/快照视图按 Delete 会立即移出成员**，确认框还开着就已经生效。
- 修复覆盖面：11 个 `useModalLayer` 调用点全部核过，无「本来该放行却被挡」的键（`?` / Ctrl+K 的「关自己」在让路之前）。

### 2）收起条点不开 —— 不成立

- `useQuickbarDock.ts:1604` 在 **document 捕获阶段** 监听 `pointerdown`；`:1500-1506` 里 `if (dockedRef.current) { void expand(); }`。
- 这条路径比元素自身的 React `onPointerDown` 更早，且不关心点在哪 —— 点收起条当然会展开。
- 前两轮只审了 `QuickBar.tsx` + `useWindowDrag.ts`，漏了这层全局监听。
- 真实体感问题只可能是「动画的 160–200ms 内点没反应」，不是「永远点不开」。
- 处置：撤回多余的 `onPointerUp`，并把「收起条不要再挂第二条展开路径」写成契约测试，防止再次误修。

### 3）右键绕过确认 —— 成立

- `ContextMenu` 的 `danger` 只影响颜色（`:350`），`action()` 裸调（`:327/353`）。
- `purgeTag` 走 `tag_delete`：从全库所有字族摘掉 + 删元数据，**不进回收站、无 undo、无成功提示**。
- `deleteTagGroup` 只解散分组，标签不丢 —— 危害低一档，但口径应与编辑卡一致。
- 处置：`tagMenu` → `requestPurgeTag`，`groupMenu` → `requestDeleteTagGroup`；D-060 / D-063 断言同步翻新。
- 自动标签那条仍直连 `removeTagEverywhere`：走的是**可逆**的否决名单（有 `allowAutoTag` / 「恢复自动标签」入口），与 `purgeTag` 语义不同，不改。

### 4）图标语义 —— 成立，但只算 P2

- README / CHANGELOG 口径是「点图钉 = 固定」，代码却在“会自动收起”时画 `Pin`。
- 处置：只对调图标（`autoHide → PinOff`）。**可访问名不改** —— 第一版按状态切 `autoHideOn/Off`，与 `aria-pressed` 叠成重复播报，且违反 APG「toggle 名字不随状态变」，已回退。
- `quickbar.autoHideOn/Off` 仍是零引用死键：`git show HEAD` 证实是存量，不在本轮清理范围。

### 5）不落盘 —— 不成立

- `tourQuickbar.ts:69-71` 注释明确把它当不变量：「它不在 `ipc.setPrefs` 的落盘字段里，所以临时改不会写进 state.json」。
- 导览期间会临时置 `false` 再还原；一旦进入落盘载荷，任何一次 600ms 防抖写盘都可能把临时值写死，用户走完导览重启后被**动关掉**「贴顶收起」。
- 处置：撤回载荷与恢复逻辑，加测试钉住「不得混进 setPrefs」。

## 3. 本轮真实改动清单

| 文件 | 改动 |
|---|---|
| `src/lib/modalLayer.ts` | `useModalLayer` 成对 `acquireOverlay` / `releaseOverlay` |
| `src/components/TagDock.tsx` | 右键两处改 `request*`；`closeEdit` 让出焦点并记账；确认框关闭后回填标签行（行消失时退到任意标签行 → 面板头） |
| `src/components/QuickBar.tsx` | 「贴顶收起」图标对调（Pin/PinOff） |
| `src/app.css` | `.license-file-link` 过渡 120ms → `var(--t-micro)` |
| `tests/round2ShellFixes.test.ts` | 9 条：穿透 / 收起条真实路径 / 右键确认 / 图标 / 焦点回填 / 不落盘不变量 / 动效令牌 |
| `tests/batchBQuickbarContract.test.ts` | B-022 断言按新口径更新 |
| `tests/batchDE_contract.test.ts` | D-060 / D-063 断言按新口径更新 |
| `tests/tagDeleteConfirm.test.ts` | 末条改为「两处右键也走确认链」 |

## 4. 未做与限制

- **无真机运行期证据**：本环境 `explorer.exe` 拉起静默失败，沙箱内直接启动只有 18×18 空壳窗（已知环境限制，非软件回归）。第 1、3 条的证据是源码路径 + 契约测试。
- **焦点回填的时序已复核**：`request*` 是 zustand 同步 set，记账读的是 `getState()` 而非渲染闭包，同一事件内必然先于下一帧；`editReturn` 在记账前已置 null，同一张卡不会重复触发。
- **观感权衡**：确认框退出动画 0.13s，rAF 只等一帧，会有约 130ms 的「框还在淡出、焦点圈已在侧栏行」重叠。不影响可访问性，未改。
- **未验证的系统级项**：托盘、全局热键、单实例、拖放 OLE、输入法、DWM 边框，仍需真机人工。
- **遗留**：`quickbar.autoHideOn/Off` 存量死键、标签面板「自动标签 ⋯ 入口」口径不一致，均另开卡。
