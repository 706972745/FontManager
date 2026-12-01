# 四条「疑似缺陷」证伪式复核（2.9.0 Round 2）

> 复核人：QA 工程师 严过关 ｜ 时间：2026-12-01 08:0x ｜ 基线：工作区 2.9.0（未提交，含 Round 2 主理人改动）
> 任务性质：**独立证伪**。主理人已按「可能是 bug」的结论改过代码，本报告不采信结论，只采信代码路径。
> 约束遵守：未改任何产品代码；未跑 `npm test` / `npm run build` / `cargo`；未启动 GUI。
> 已跑：`node --test tests/round2ShellFixes.test.ts tests/overlayRegistry.test.ts tests/destructiveConfirm.test.ts tests/tagDeleteConfirm.test.ts` → **41 tests / 41 pass / 0 fail**（291 ms）。
> **未做运行期验证**（GUI 未启动，Tauri 沙箱内启动会假死）。凡涉及「用户可见后果」的段落，均由源码路径推导，标 P 级但注明推导链。

## 0. 一句话结论

| # | 主张 | 结论 |
|---|---|---|
| 1 | 三个确认框打开时全局快捷键穿透到背后字库 | **成立**（真实缺陷，修复正确） |
| 2 | 速览收起条鼠标点不开 | **不成立**（误报；主理人的修复多余，且当前工作区已自行移除） |
| 3 | 标签/分组右键危险项绕过确认链 | **成立**（`purgeTag` 是不可撤销的真删，且无确认、无反馈；`deleteTagGroup` 危害较低但口径一致） |
| 4 | 「贴顶收起」按钮图标与读屏文案语义反了 | **成立**（方向正确），**但修复方式有两个伤**：新造一个死键；`aria-pressed` 与随状态变的 label 叠加 |

---

## 1. 主张 1：三个确认框打开时，全局快捷键穿透到背后字库 —— **成立**

### 1.1 判定依据

**防线只有一条：`App.topLayerOpen()`。** 全局 keydown 在 `App.tsx:884` 整体让路：

```
App.tsx:884   if (topLayerOpen()) return;      // 后面的 Space / Delete / C / F / T 全在它之后
```

而 `topLayerOpen()`（`App.tsx:231-247`）只认 11 个来源：

```
App.tsx:233-246
  st.compare / settingsOpen / helpOpen / paletteOpen / tourStep /
  bulkTagFor / pendingCollectionFor / pendingSnapshotFor /
  duplicateReport / onlineDetail / isContextMenuOpen() / overlayOpen()
```

**三个确认框的 store 字段一个都不在里面**（`git diff src/App.tsx` 证实本轮没动过 `topLayerOpen`，HEAD 版本与本行号一致）：

| 对话框 | 状态字段 | 定义位置 | 在 topLayerOpen 里？ |
|---|---|---|---|
| `TrashConfirmDialog` | `trashConfirm` | `fontStore.ts:543` / `:2197` | ❌ |
| `DestructiveConfirmDialog` | `pendingDestructive` | `fontStore.ts:553` / `:2199` | ❌ |
| `ResumeBatchDialog` | `pendingResume` | `fontStore.ts:556` / `:2198` | ❌ |

改动前 `overlayOpen()` 也救不了它们：`useModalLayer` 当时只做「谁吃 Escape」的压栈（旧的 `modalLayer.ts` 只有 `layers.push`），**没有** `acquireOverlay`。整个 `src/` 里在本次改动前只有 `usePopoverMenu` 往登记表里写（`usePopoverMenu.ts:31`），模态层是登记表唯一的空白区。

### 1.2 我逐条排查过的「别的路径」（全部不足以挡住）

任务要求把 keydown 从头读到尾，找出所有 `return` 条件并逐条判断确认框打开时是否命中。结论：

| `return` 条件 | 位置 | 确认框打开时是否命中 | 说明 |
|---|---|---|---|
| `e.defaultPrevented` | `App.tsx:835` | **不命中** | 三个对话框的 window 监听都是 **capture + 只认 Escape + 只对 Escape 调 `stopImmediatePropagation`**（`TrashConfirmDialog.tsx:39-47`、`ResumeBatchDialog.tsx:33-41`、`DestructiveConfirmDialog.tsx:46-53`）。Space / Delete / F / C / T 没有任何 capture 拦截。 |
| `inField`（input/textarea/select/contenteditable/textbox） | `App.tsx:836-841` | **不命中** | 打开时焦点被显式放到**面板 div**，不是输入框。 |
| `st.quickbar` 早退 | `App.tsx:854` | 不命中（当前在完整界面） | 与本次问题无关，但确认过它不会误挡。 |
| `spaceTakenByTarget` | `App.tsx:851` | **不命中（关键）** | 见下。 |
| `topLayerOpen()` | `App.tsx:884` | **不命中**（改动前） | 这就是缺口本身。 |
| `st.compare \|\| settingsOpen \|\| helpOpen` | 分支内的局部校检（`934-943` 等） | 不命中 | 三个字段都是 false。 |

**`spaceTakenByTarget` 是唯一的「可能救下来」的守卫，但它救不了。** 三个对话框打开时都把自己的面板 `focus()` 到 `tabIndex={-1}` 的 **div** 上：

```
TrashConfirmDialog.tsx:38   panelRef.current?.focus({ preventScroll: true });
TrashConfirmDialog.tsx:78   tabIndex={-1}            // role="dialog" 的 div
DestructiveConfirmDialog.tsx:45 / :83  同上
ResumeBatchDialog.tsx:32 / :73         同上
```

于是 `document.activeElement` 是那个 div，`tgt.closest("button, a[href], select, [contenteditable='true']")`（`App.tsx:851`）返回 **null** → `spaceTakenByTarget === false` → Space 分支照吃。

> 反过来说：**如果面板当初把焦点默认放到「取消」按钮上，Space 这条本来就被挡住了**。这是这个缺陷侥幸存在的真实原因——不是「有别的守卫」，而是「焦点恰好落在 div 上」。这一条是我找到的唯一「差点成立被挡住」的路径，结论是没挡住。

`useFocusTrap` 也不管非 Tab 键（`useFocusTrap.ts:24` `if (e.key !== "Tab") return;`），所以焦点陷阱对 Space/Delete 完全无效。

### 1.3 用户会不会真的遇到：会，且后果分级不同

| 键 | 改动前的实际路径 | 后果 |
|---|---|---|
| **Space** | `App.tsx:934-943` → `setFamilyActive(fam, !fam.active)` | **真后台变更**：确认框里按空格（很多人按空格「等一等」），背后选中的字族被启停，注册表被改。能进 `trashConfirm` 的都是非系统字体，`deactivatable` 为真（`DetailPanel.tsx:1067` 用同一个 `!isSystem` 口径），所以这一下必然生效。**P1** |
| **F** | `App.tsx:952-957` → `toggleFavorite(selectedFamily)` | **静默改收藏**，用户在对话框上完全看不到。**P1** |
| **C** | `App.tsx:945-950` → `openCompare(selection)`（要求 `selection.length ≥ 2`） | **叠两层模态**：对比层盖在确认框上，Esc 先关对比，用户以为「取消」了其实确认框还开着。**P2** |
| **T** | `App.tsx:967-974` → `#detail-tag-input.focus()` | 焦点从确认框被抢到背后输入框，模态可访问性破功。**P2** |
| **Delete** | `App.tsx:975-1031` | **分两种**：① 普通库视图 → `requestTrash(doomed)` 再设一次同样的 `trashConfirm`，等于重开，**基本无害**；② 在**分组 / 快照**里（`nav.kind === "collection"/"snapshot"`）→ `removeFamiliesFromCollection/Snapshot` **立即执行**，成员被真删掉，确认框还杵在那儿。②是真数据变更。**P1** |
| `?` / `Ctrl+K` | `App.tsx:858-879` 里的 `topLayerOpen()` 校检 | 帮助层 / 命令面板叠在确认框上。**P2** |

触发步骤（最小复现，源码级）：全库 `Ctrl+A` → 按 `Delete`（> 阈值弹 `TrashConfirmDialog`，焦点在面板 div）→ 按 `Space` → 背后锚点字族被启停；按 `F` → 收藏被改；按 `?` → 快捷键面板盖上来。

### 1.4 修复评估：正确，且覆盖面是「刚好合适」而不是「抡大锤」

`modalLayer.ts:42/46` 加 `acquireOverlay("modal-layer")` + `releaseOverlay`（成对，在 effect cleanup 里，`[active]` 依赖）→ `topLayerOpen()` 的 `overlayOpen()` 从此能看到所有 `useModalLayer` 用户。

我核了全部 11 个使用者，**没有一个会因为这次改动出现「本来能用、现在被挡」的回归**：

- 已有 store 字段覆盖的 8 个：`settingsOpen`(`SettingsOverlay:281`)、`compare`(`CompareOverlay:70`)、`paletteOpen`(`CommandPalette:74`)、`duplicateReport`(`DuplicateDialog:22`)、`helpOpen`(`ShortcutsOverlay:108`)、`onlineDetail`(`OnlineView:96`)、`tourStep`(`Onboarding:308`)、`LabelResyncDialog:45`（挂在设置面板里，已被 `settingsOpen` 覆盖）。
- 新增覆盖的 3 个：`trashConfirm` / `pendingDestructive` / `pendingResume` —— 正是缺口本身。
- 计数语义安全：`overlayRegistry.ts:16-28` 是 Map 计数，不是布尔；StrictMode 双跑 acquire/release 配平。
- 副作用外溢（合理）：`HoverHint.tsx:3` 与 `App.tsx:258 wheelZoomBlocked` 也读 `overlayOpen()`，确认框开着时不再弹提示、不再 Ctrl+滚轮缩放——符合预期。

**结论：主张 1 成立，修复正确、最小、且顺手补上了 `LabelResyncDialog` 这种潜在同类缺口。无异议。**

---

## 2. 主张 2：速览收起条鼠标点不开 —— **不成立（误报）**

### 2.1 决定性证据：`useQuickbarDock` 早就在 document 捕获阶段接管了 pointerdown

```
useQuickbarDock.ts:1604  document.addEventListener("pointerdown", onEngage, true);

useQuickbarDock.ts:1500-1511
  const onEngage = () => {
    // 收成一条时点它就展开（等同于用鼠标把它拉下来）
    if (dockedRef.current) {
      hoverArmed = true;
      void expand();
      return;
    }
    markEngaged();
    void healGeometry();
  };
```

这条监听是 **capture 阶段挂在 `document` 上**，比元素自己的 React `onPointerDown`（`QuickBar.tsx:959 dragWindow`）**先执行**，而且**不关心点在哪个元素上**——点抓手线、点提示行、点窗口任何一处，只要 `docked` 就 `expand()`。

`expand()`（`useQuickbarDock.ts:924-1005`）的入口守卫是 `if (animating || mutating || !dockedRef.current) return;`，而 `dockedRef.current = true` 恰好只写在四个收起落点上（`:878`、`:908`、`:1174`、`:1219`），也就是 `hint`（34px 提示条）与 `bar`（12px 细线）两个阶段。**用户看到的「收起条」= docked 状态 = onEngage 的第一分支。**

这条路径不是新加的：`git log -S "const onEngage"` → **`22a6f84`（0.9.0，速览 peek dock 首次落地）**。也就是说，从前一轮 QA 报出这条到现在，代码一直没变。

### 2.2 主理人（以及前一轮 QA）到底看漏了什么

前两轮报告的推理截止在同一处，都只看了「组件自己」和「拖动 hook」：

- `docs/qa/round2/batch-A-B.md` §4-1：「`.qb-dockbar` 只有 `onPointerDown={dragWindow}` 与 `onKeyDown`，**没有 onClick**」——正确，但不完整。
- `docs/qa/round2/batch-X-and-crosscheck.md` X-016：「`useWindowDrag` 的 `stop()` 在死区内不做任何事，也没有 onClick」——`useWindowDrag.ts:99-122` 我逐行读过，这句是对的，但它只证明「拖动 hook 不展开」，**没有往下追一层「还有别人在 pointerdown 里展开」**。

两个报告都漏了 `document` 上的全局捕获监听。**「点不开」的前提不成立。**

另外补一条前一轮没说清的：`bar` 阶段 `.qb-dockbar` 是 `height: 0; opacity: 0; pointer-events: none`（`app.css:6675-6679`），所以 12px 细线阶段用户实际点到的是 `.qb-grip`/`.qb-pin`——但这**不影响结论**：`onEngage` 在 document 捕获阶段，target 是谁都一样。

### 2.3 关于主理人新加的 `onPointerUp`：多余，且当前工作区已经没了

我开工时（08:0x 前）读到的 `QuickBar.tsx` 是 **1258 行，含 `dockDown` / `onPointerUp` / `onPointerCancel`（约 968-985 行）**；几分钟后再读是 **1232 行，`grep dockDown` 零命中**——该段已从工作区消失（`git diff` 现在只剩字号下限与图标/文案那两组）。所以「修了但没过关」的最坏情况已经不存在，我只记录判断：

1. **多余**：`onEngage` 在 pointerdown 就已经展开，`onPointerUp` 是第二条通往同一个 `expand()` 的路。
2. **不会和拖拽打架**（假如它还在）：`expand()` 的第一行 `if (... || !dockedRef.current) return;`——第一次展开已经把 `dockedRef` 置 false，松手时第二次调用直接空转；真拖动（>3px）会因位移判断跳过；`pointercancel` 也已清标记。所以它是**冗余**而不是**有害**，但不是「修对了」。
3. 现在的状态是安全的：`tests/round2ShellFixes.test.ts` 已经把「收起条不要再挂第二条展开路径」和「`onEngage` + document capture 监听」钉成了契约（该文件 §2 注释也自己写了「初审以为鼠标点不开，实际是漏看了这条全局捕获监听」）。**我独立复核的结论与它一致。**

### 2.4 如果用户真的报过「点不开」，该查的是别的

按源码，能造成「点了没反应」的**真实**条件是：
- `expand()` 被 `animating || mutating || useFontStore.getState().morph` 挡住（`:925/:928`）——即收起/展开动画或速览↔完整界面形变的那 160–200ms 内点；
- 或 `isQuickbarGeometryBusy()` 期间（只影响 `dragWindow`，不影响 `onEngage`）。

也就是说用户体感上更像是「**点了要等一下 / 偶尔没反应**」，而不是「点了永远没反应」。这条我标 **待人工**（需真机点两下），但**不是**「鼠标点不开」这个定性。

---

## 3. 主张 3：标签/分组右键危险项绕过确认链 —— **成立**

### 3.1 底层函数是否自带确认：**没有，一行都没有**

```
fontStore.ts:3453-3485  purgeTag: async (tag) => {
                          if (isAutoTagId(tag)) { await removeTagEverywhere(tag); return; }
                          try { await ipc.deleteTag(tag); ... }     // 直接删，无 confirm()、无 pendingDestructive
                        }
fontStore.ts:3556-3564  deleteTagGroup: async (name) => {
                          await ipc.deleteTagGroup(name); ...        // 同上
                        }
```

`pendingDestructive` 只在 `request*` 里写（`:3540-3554`、`:3231`、`:3242`、`:3629`、`:4145`、`:4158`），`purgeTag`/`deleteTagGroup` 自己从来不写。

### 3.2 右键菜单那一侧是否统一包装：**没有**

```
ContextMenu.tsx:20    danger?: boolean;                       // 只有类型
ContextMenu.tsx:350   className={`ctx-item ${item.danger ? "ctx-danger" : ""}`}   // 只影响颜色
ContextMenu.tsx:327/353  item.action();                       // 直接调用，无任何包装
```

`openContextMenuAt`（`:127-129`）就是 `useMenuStore.show(...)`，不碰 action。

改动前的 TagDock：

```
TagDock.tsx(改前)  else void purgeTag(name);                              // 标签右键「从所有字体移除」
TagDock.tsx(改前)  action: () => void useFontStore.getState().deleteTagGroup(name);   // 分组右键「解散分组」
```

**同一个动作，卡片底部按钮有确认、右键没有。** 主张成立。

### 3.3 危害判定（区分两个动作，不要混为一谈）

**`purgeTag`：真删，不可撤销，且没有任何反馈。**
```
store.rs:1264-1274  delete_tag_in_state：遍历 state.tags 把该 tag 从每个字族的列表里 retain 掉 → 删 tag_meta
lib.rs:1736-1741    tag_delete → 上面的函数 + store::save
```
- 走的是**永久删除**，不进回收站（回收站是字族/文件粒度，`trash.rs` 里没有标签概念）；
- `purgeTag` 成功后**不弹 toast**（只有 catch 里 `toast.error`，`:3482-3484`），点了就没了，连「已删除」都不说；
- 无 undo 通道（全库没有 `undo` / `restoreTag` 入口）。

后果：误点右键第二项 → N 个字族上的这条标签全部消失、标签元数据/到期日/分组归属一起消失，**不可恢复**。这是本报告里最该修的一条。**P1**。

**`deleteTagGroup`：只丢分组关系，标签一条不少。**
```
store.rs:1276-1287  ungroup_in_state：把 meta.group == group 的置 None，返回 freed 数
lib.rs:1794-1800    tag_group_delete = ungroup_in_state + tag_groups.retain(...)
```
危害等级与 DEF-1（删非空分组）**完全同类**，而 DEF-1 已经在 `DestructiveConfirmDialog` 里有确认框（`collection` kind）。所以这里要求确认是**口径统一**，不是过度防御。**P2**。

### 3.4 用户可见后果 + 触发步骤

标签栏 → 右键任一**手工**标签 → 菜单最后一项（红色）「从所有字体移除「xxx」」→ 单击即执行，无二次确认、无提示、无撤销。分组同理：右键分组 →「解散分组」。

### 3.5 修复评估：正确，但**只改了 `else` 分支**

现在的实现（`TagDock.tsx:380-387`）：
```
action: () => {
  if (isAuto) void removeTagEverywhere(name);   // ← 仍然直连，无确认
  else requestPurgeTag(name);                    // ← 已走确认链
}
```
**同一个菜单项，两种行为**：自动标签（`isAutoTagId(name) && !storedNames.has(name)`）仍然点一下就直接 `removeTagEverywhere` —— 它会给每个相关字族写 `denyAutoTag` 否决名单（`fontStore.ts:3341-3343`），把手工标签从所有字族摘掉（`:3353-3359`）。破坏性小于 `purgeTag`（标签本身还在库里，只是不再挂在这些字族上；否决名单我没有找到「撤销否决」的 UI 入口），但**这是主理人这轮没改到的地方，属漏改而不是误改**。

---

## 4. 主张 4：「贴顶收起」按钮图标与读屏文案语义反了 —— **成立，但修复方式有两个伤**

### 4.1 先证伪「Pin 在本产品里是否本来就表示『收起』」：**不是，Pin 就是「固定」**

全库只有这一处用 `Pin`（`grep -rn "PinOff\|\bPin\b" src --include=*.tsx`，除本按钮外零命中；无 `pushpin` / `PinIcon`）。而文档里对同一字形给出的是「固定」语义：

- `README.md:1444`：「顶部：搜索已启用字体 · 改预览文字和字号 · **图钉固定** · 「完整界面」回主窗口」
- `CHANGELOG.md:574`：「**只有用户亲手点图钉才固定**，悬停 / 聚焦 / 右键 / 新建改名仍临时展开」

所以「Pin = 钉住 = 保持可见」是这个产品的既定语义。改动前的 `autoHide ? <Pin/> : <PinOff/>`（开启贴顶收起时画「钉住」）与 `aria-pressed={autoHide}` + 文案「拖到屏幕顶部时收起」**是自相矛盾的**：开关说「会收起」，图标说「钉住」。**主张成立，不是个人审美。**

### 4.2 `quickbar.autoHideOn/Off` 是否真的零引用：**改动前是，改动后不是；但主理人顺手造了一个新死键**

| 键 | 改动前 | 改动后 |
|---|---|---|
| `quickbar.autoHide`（"拖到屏幕顶部时收起"） | **唯一在用**（`aria-label`） | **零引用**（`grep -rn "quickbar.autoHide" src` 只剩一行注释） |
| `quickbar.autoHideOn` / `autoHideOff` | 零引用（9 个语言包都写了却没人用） | 在用（`QuickBar.tsx:1075`） |

净效果：**死键数量没变，只是从「这两个死」变成「那个死」**。而且 `check-locales.mjs` 只查语言包之间的键齐平与占位符，不查「en 有但代码不引用」，`tests/` 里也没有死键检测（`grep -rln "零引用\|unused\|dead key" tests` 零命中）——所以这条不会被任何门禁抓到，会一直留着。

**这是主理人这轮的「改错/改漏」之一**：`quickbar.autoHide` 现在应该二选一处理 —— ① 删掉它（9 个语言包同步删，`check-locales.mjs` 会立刻守住齐平）；② 保留它做长按/`data-hint` 的兜底文案。

### 4.3 第二个伤：`aria-pressed` 与「随状态变的 aria-label」叠加

```
QuickBar.tsx:1071  aria-pressed={autoHide}
QuickBar.tsx:1075  aria-label={t(autoHide ? "quickbar.autoHideOn" : "quickbar.autoHideOff")}
```
label 本身已经带状态（「…：已开启（点击关闭）」），同时又有 `aria-pressed`，读屏会念两遍状态。WAI-ARIA APG 对 toggle button 的要求是 **label 不随状态变化**，状态交给 `aria-pressed`（否则「已按下」的语义会和 label 里的话打架）。

建议二选一，不要叠加：
- **A（推荐，改动最小）**：`aria-label` 固定为 `t("quickbar.autoHide")`（顺便救活那个死键），状态交给 `aria-pressed` + 图标；
- **B**：保留随状态变的 label，但去掉 `aria-pressed`。

（`tests/round2ShellFixes.test.ts` 现在把 A 方案钉成了红灯——它断言 label 必须随状态变。若采纳 A，这条测试要一起改。）

### 4.4 图标方向本身：**改对了**

`autoHide === true` → 会在贴顶时收起 → 不是「钉住」→ `PinOff`；反之 `Pin`。与 `README:1444` / `CHANGELOG:574` 的 Pin=固定口径一致，且与 `aria-pressed` 的自洽性更好（按下=PinOff=不钉住）。**这部分无异议。**

---

## 5. 四条总表

| # | 主张 | 结论 | 关键证据 | 用户可见后果 | 修复评估 |
|---|---|---|---|---|---|
| 1 | 确认框键盘穿透 | **成立** | `App.tsx:231-247` 三个字段缺失；`:884` 是唯一总闸；焦点在 `tabIndex={-1}` 的 div 上使 `:851` 失效 | Space 改启停、F 改收藏、C 叠模态、② 分组/快照里 Delete 真删成员 | ✅ 正确（`modalLayer.ts:42/46`），覆盖 11 个层，无回归 |
| 2 | 收起条点不开 | **不成立** | `useQuickbarDock.ts:1604` capture 监听 + `:1500-1511 onEngage` + `:924 expand()`；该路径自 `22a6f84`(0.9.0) 就在 | 无（点一下就会展开） | ⚠️ **多余**，且工作区已自行移除；前两轮 QA 均漏看全局监听 |
| 3 | 右键危险项绕过确认 | **成立** | `ContextMenu.tsx:20/350/327` 只做颜色；`fontStore.ts:3453-3485`/`:3556-3564` 无确认 | 误点即永久删除标签（跨 N 个字族、无提示、无 undo） | ✅ 正确，但 **`isAuto` 分支仍直连**（漏改） |
| 4 | 图标/文案语义反 | **成立** | `README:1444`/`CHANGELOG:574` Pin=固定；改前 `autoHide ? Pin : PinOff` 与 `aria-pressed` 矛盾 | 图标暗示「钉住」，开关实际是「会收起」 | ⚠️ 方向对，**但新造死键 `quickbar.autoHide`** + `aria-pressed` 与动态 label 叠加 |

---

## 6. 我认为主理人**改错了 / 改漏了**的地方

1. **【多余·已自愈】主张 2 的 `qb-dockbar` `onPointerUp`。** 不存在的缺陷被修了一次。当前工作区已移除（我观测到 1258 行 → 1232 行的变化），`tests/round2ShellFixes.test.ts` §2 也已把它钉成「不得再加」。**无需再动，但这份误报应该回写到 review 记录里**：前两轮 QA（`batch-A-B.md` §4-1、`batch-X-and-crosscheck.md` X-016）的 P1 定性是错的，根因是只看了 `QuickBar.tsx` + `useWindowDrag.ts`，没读 `useQuickbarDock.ts` 的 document 级监听。

2. **【改错】主张 4 顺手造了一个新死键。** `quickbar.autoHide` 从「唯一在用」变成「零引用」，9 个语言包各多一条永远读不到的文案，且没有任何门禁能发现。应删键或改回用它当固定 label（见 §4.3 方案 A）。

3. **【改错·轻度】主张 4 的 `aria-pressed` + 动态 `aria-label` 叠加。** 读屏会重复播报状态；APG 明确 toggle button 的 label 不应随状态变化。二者留一个。

4. **【改漏】主张 3 只包了 `else` 分支。** `TagDock.tsx:384` 的自动标签路径仍直连 `removeTagEverywhere`，同一菜单项两种安全性。要么也走确认，要么在菜单项文案上区分（「不再建议此标签」vs「从所有字体移除」）。

5. **【改出来的新风险·P2·未运行期验证】** 主张 3 的修法让「编辑卡危险按钮 → 确认框」这条路出现了焦点竞争：
   - `TagEditCard` 点击危险按钮 → `requestPurgeTag()`（设 `pendingDestructive`）→ `onClose()` → `closeEdit()` → `setEdit(null)` **并 `requestAnimationFrame` 把焦点还给标签行**（`TagDock.tsx:143-157`，rAF 在 `:149`）；
   - 同一次 commit 里 `DestructiveConfirmDialog` 挂载并 `panelRef.current.focus()`（`:45`）；
   - React 18 事件内 passive effect 先于下一帧 rAF 执行 → 顺序上大概率是「确认框先拿到焦点、rAF 再把它抢回标签行」，**焦点落在模态外的标签行上**。
   - 后果：`aria-modal="true"` 的确认框不会被读屏播报（焦点不在里面），要等用户按一次 Tab 才被 `useFocusTrap`（`useFocusTrap.ts:37-39` 的 `!container.contains(cur)` 分支）拉回去。
   - 这条是**推断**，需要真机确认；若成立，最小修法是在 `closeEdit` 里判断「刚才是不是转交给了 `pendingDestructive`」，是则不还焦点。

---

## 7. 本轮没做的事（不要当成已验证）

- **未做运行期验证**。GUI（`src-tauri/target/debug/fontmanager.exe`）未启动（重建期内 + 沙箱内启动必然假死，按规则不跑）。主张 1 的按键穿透、主张 2 的点击展开、§6-5 的焦点竞争，全部是**源码路径推导**。
- 未跑全量 `npm test` / `build` / `cargo`（主线占用）。只跑了 4 个相关测试文件（41/41 pass）。
- 未验证真实 IPC 落盘（`tag_delete` / `tag_group_delete`），只核了 Rust 侧代码路径。
