# 2.9.0 Round 2 · 5 处修复的**回归**审查（工程侧）

- 审查人：寇豆码（软件工程师）
- 时间：2026-12-01 08:0x
- 范围：只判断「这 5 处改动有没有引入新问题」，**未修改任何产品代码**
- 手段：通读相关文件（modalLayer / overlayRegistry / QuickBar / useQuickbarDock / useWindowDrag /
  ContextMenu / DestructiveConfirmDialog / TagDock / fontStore / tourQuickbar / App / app.css）、
  全仓 grep 引用、`./node_modules/.bin/tsc --noEmit`（**通过，exit 0**）。
  未跑 `npm test` / `npm run build` / `cargo build`。

## 结论

**IS_PASS: NO** —— 有两处会让用户看出来的问题，都在第 5 处改动（`quickbarAutoHide` 落盘）上；
另外**任务书里的第 2 处改动在当前工作区里不存在**（见 §0），需要主理人确认口径。

| 项 | 结论 | 一句话 |
| --- | --- | --- |
| A overlay 计数 | **可以接受** | 成对、StrictMode 安全、无泄漏；只覆盖了真正该拦的 5 个新弹层，无误伤 |
| B 过度拦截 | **可以接受** | 11 个调用点全过了一遍，没有任何弹层内部依赖被拦掉的全局键 |
| C 收起条点击/拖动 | **当前工作区不需要改** | 收起态下 `pointerdown` 早于一切就会展开，不存在「拖完松手误展开」；**但若按任务书把 `onPointerUp` 加回去，会破测试且有 3 个坑** |
| D 右键危险项→确认框 | **可以接受** | 菜单同一次点击里就关，z-index 上菜单(81) > 确认框(76)，但只重叠 120–180ms 淡出残影 |
| E `quickbarAutoHide` 落盘 | **必须再改（P1）** | payload 与 init 都接了，**但开关本身不触发写盘**，修复目标只完成一半；导览还会写错值 |
| F 类型/未用变量 | **可以接受** | `tsc --noEmit` exit 0；`dockDown` 当前不存在，历史版本也不与任何 ref 重名 |

---

## 0. 前置异常：任务书第 2 处改动不在工作区

任务书描述 `.qb-dockbar` 增加了 `dockDown` ref + `onPointerDown` / `onPointerUp` / `onPointerCancel`。
本次审查**开始时**读到的 `src/components/QuickBar.tsx`（1258 行）确实有这一段；**但现在文件是 1232 行，
那 26 行已消失**：

- `QuickBar.tsx` mtime = `2026-12-01 08:00:49`（其余 5 个被改文件都在 07:55–07:57）
- `grep -n dockDown src/components/QuickBar.tsx` → **无输出**
- `git diff src/components/QuickBar.tsx` 里**完全没有** dockbar 的 pointer 相关 diff
- 当前 `.qb-dockbar`（QuickBar.tsx:956-971）只有：
  ```
  onPointerDown={dragWindow}
  ...
  onKeyDown={... Enter / Space → void expandQuickbarPanel() }
  ```

⇒ 第 2 处改动**要么被回退，要么从未落到磁盘**。我按「当前工作区」给结论，并把「假设加回来」的风险单列（§C）。
请主理人确认是不是自己回退了、或还有第二个写同一文件的 agent。

---

## A. overlayRegistry 计数是否泄漏 / 过度拦截

### A-1 计数成对，无泄漏

`modalLayer.ts:37-48` 的 effect 结构是标准成对写法：

```
useEffect(() => {
  if (!active) return;                 // 未激活不登记
  const id = Symbol(); idRef.current = id;
  layers.push(id);   acquireOverlay("modal-layer");
  return () => { layers.splice(...); releaseOverlay("modal-layer"); };
}, [active]);
```

逐个推演（`overlayRegistry.ts:19-28` 是带计数的 Map，`:25-27` 归零才删、负数不残留）：

| 场景 | 执行序列 | 计数 |
| --- | --- | --- |
| 挂载 active=true | acquire | 1 |
| active true→false | cleanup(release) → 新 effect 早退（**不返回 cleanup**） | 0 |
| active false→true | acquire（新 Symbol） | 1 |
| 卸载（active=true 时） | cleanup(release) | 0 |
| StrictMode 双跑（`main.tsx:46` 确认开着） | effect / cleanup / effect | 1 → 0 → 1 |
| 同组件两层嵌套（如 `SettingsOverlay.tsx:281` + 子组件 `LabelResyncDialog.tsx:45`） | 各自 acquire 一次 | 2 → 逐层释放到 0 |

两个补充确认：

1. `active` 的取值都是**布尔表达式**且都由 store 驱动（`!!pending` / `Boolean(detail || detailLoading)` /
   `openState && resyncOpen`），不会永远停在 true。
2. `LabelResyncDialog` 常驻挂载、靠 `open` prop 开关，所以它 push 的时机是「用户点开时」，
   晚于父层的 push —— 栈顶判定（`modalLayer.ts:14-17`）仍然正确。

⇒ **不会泄漏**，也就不会出现「全局快捷键永久失效」。

### A-2 只多拦了 5 个弹层，且都是该拦的

`App.tsx:231-247` 原本已含 `compare / settingsOpen / helpOpen / paletteOpen / tourStep /
bulkTagFor / pendingCollectionFor / pendingSnapshotFor / duplicateReport / onlineDetail /
contextMenu / overlayOpen`。本次新增实际生效的只有：

| 新增被拦 | 依据 | 之前能不能穿透 |
| --- | --- | --- |
| `TrashConfirmDialog` | `:29 useModalLayer(!!targets)` | 能（Space/Delete/F/C/T 全穿透）→ 修的就是这个 |
| `DestructiveConfirmDialog` | `:36 useModalLayer(!!pending)` | 能 |
| `ResumeBatchDialog` | `:25 useModalLayer(!!cp)` | 能 |
| `LabelResyncDialog` | `:45 useModalLayer(open)` | 能 |
| `OnlineView` **仅 `detailLoading`** 的那段 | `:96 Boolean(detail \|\| detailLoading)` | 能（`onlineDetail` 为空但正在加载） |

`DuplicateDialog` / `Onboarding` / `SettingsOverlay` / `ShortcutsOverlay` / `CompareOverlay` /
`CommandPalette` 早已在 `topLayerOpen()` 里，**本次不改变它们的行为**（无回归面）。

### A-3 副作用（不是问题，但要知情）

`HoverHint.tsx:74` 也读 `overlayOpen()`。新增的 5 个弹层打开时，全站 hover 提示一起被压掉 —— 与设置面板
等既有行为一致，可接受。

---

## B. `topLayerOpen()` 变真之后，有没有「本来允许用全局键」的弹层被误伤

**11 个 `useModalLayer` 调用点**（任务书说 12 个，实测 11 个，另 1 个是 hook 定义本身）：

| # | 位置 | active 条件 | 会在弹层内部用到的键 | 被新拦掉后是否受损 |
| --- | --- | --- | --- | --- |
| 1 | `CommandPalette.tsx:74` | `open` | 输入框里的 ↑↓/Enter/Esc | 否（自带 handler，且 `inField` 已挡） |
| 2 | `CompareOverlay.tsx:70` | `Boolean(compare)` | 自己的 Esc/方向键 | 否（同上，早已被拦） |
| 3 | `DestructiveConfirmDialog.tsx:36` | `!!pending` | Esc（`:46-52` capture + `stopImmediatePropagation`） | 否 |
| 4 | `DuplicateDialog.tsx:22` | `!!report` | Esc / Enter | 否（早已被拦） |
| 5 | `LabelResyncDialog.tsx:45` | `open` | Tab / Esc | 否 |
| 6 | `Onboarding.tsx:308` | `tourStep!==null && (showCard\|\|morphing\|\|quickbarStep)` | **`Esc` / `→` / `←` / `Enter`**（`:417-423`，window capture） | **否** —— 它自己的 listener 是 capture 且 `stopImmediatePropagation`，与 `topLayerOpen()` 无关；且 `st.tourStep!=null` 早在旧白名单里 |
| 7 | `OnlineView.tsx:96` | `detail\|\|detailLoading` | **只用 Esc**（`:97-112`，window capture） | **否** —— 详情面板不依赖方向键/其他全局键；`:102 isTopLayer()` 自己管栈顶 |
| 8 | `ResumeBatchDialog.tsx:25` | `!!cp` | Esc / Enter | 否 |
| 9 | `SettingsOverlay.tsx:281` | `openState` | 里面所有控件都是 `inField` 或自带 handler；Esc 在 `:281` 之后自处理 | 否（早已被拦） |
| 10 | `ShortcutsOverlay.tsx:108` | `open` | Esc | 否（早已被拦） |
| 11 | `TrashConfirmDialog.tsx:29` | `!!targets` | Esc / Enter | 否 |

几点需要说清的：

- **`?` 与 `Ctrl+K` 仍然能关掉自己**：`App.tsx:858-867`（Ctrl+K 先判 `st.paletteOpen`）与 `:869-879`
  （`?` 先判 `st.helpOpen`）都在 `:884` 的整体让路**之前**。所以命令面板 / 快捷键表不会因为自己登记了
  overlay 而关不掉 —— 这是这套改法最容易踩的坑，这里没踩。
- **在线详情不依赖方向键**：`OnlineView` 全文只有 `:100 if (e.key !== "Escape") return;` 一个按键分支。
  「在线详情想用方向键」的担心不成立（列表面板在遮罩下面，本来也不该响应）。
- **导览不用 Esc 以外的键**？用，但它是 `capture` + `stopImmediatePropagation`（`Onboarding.tsx:425`），
  自己先吃掉，`App` 的 bubble 监听根本收不到。**新登记不影响它**。
- 唯一的行为变化：这 5 个弹层打开时，`Ctrl+滚轮调字号`（`App.tsx:258 wheelZoomBlocked`）也一起失效。
  这是同一条判据的自然结果，符合预期。

⇒ **B：无误伤。**

---

## C. `.qb-dockbar` 的 pointerup 与拖动结束

### C-1 当前工作区（无 `onPointerUp`）：不存在任何问题

关键事实：**收起态下「点一下就展开」本来就已经实现了**，而且比我原先以为的更早：

```
useQuickbarDock.ts:1500-1506
const onEngage = () => {
  if (dockedRef.current) { hoverArmed = true; void expand(); return; }   // ← 收起态：任意 pointerdown 就展开
  markEngaged(); ...
};
...
useQuickbarDock.ts:1604  document.addEventListener("pointerdown", onEngage, true);   // document 捕获阶段
```

即：`pointerdown` 一发生（**捕获阶段、早于 React 的任何合成事件**）就已经 `expand()` 了。

由此推出两条：

1. **不会重复展开。** `zfm:window-drag-end` 只在 `moved === true` 时派发（`useWindowDrag.ts:121`），
   而 `moved` 只有在拖过 3px 死区后才置真（`:84-88`）。可在 dockbar 上根本走不到那一步：
   `onEngage` → `expand()`（`useQuickbarDock.ts:929` **同步**置 `mutating = true`，在第一个 `await` 之前）
   → React 的 `onPointerDown={dragWindow}` 进来时 `useWindowDrag.ts:44`
   `isQuickbarGeometryBusy()` 已为真 → **提前 return，根本没挂 pointermove/pointerup 监听**。
   所以 `moved` 恒为 false，`zfm:window-drag-end` 永远不会从 dockbar 派发。
2. **「拖完松手会不会意外展开」：不存在这个场景。** 松手之前窗口已经展开了（`expand()` 在
   pointerdown 就跑了），`docked` 已经变 false、dockbar 已经卸载，没有「松手」可判。
   顺带说明：`.qb-dockbar` 上现有的 `onPointerDown={dragWindow}`（`:959`）在收起态其实一直是**死代码**
   （永远被 geometry busy 挡掉），「抓收起条拖窗口」这个能力从来没有过 —— 这是既有事实，不是本次引入。

### C-2 如果把任务书里的 `onPointerUp` 版本加回来，会踩 3 个坑

（**当前不在代码里**，仅作为「别加回去」的依据）

1. **直接让测试失败**：`tests/round2ShellFixes.test.ts:71-89` 明确断言
   `assert.equal(/onPointerUp=/.test(bar), false, "收起条不要再挂第二条展开路径（会与全局监听重复）")`。
   该用例的注释还写着「2026-12-01 复核更正：初审以为鼠标点不开，实际是漏看了这条全局捕获监听」——
   **第 2 处改动的立论本身就是误判**，功能早已可用。
2. **右键/中键会展开**：`dragWindow` 对 `e.button !== 0` 早退（`useWindowDrag.ts:39`），但
   `onPointerUp` 没有 `button` 判断。右键点一下收起条 → 位移 0 → `expandQuickbarPanel()`。
3. **死区判断在收起态永远用不上**，代码意图（「真拖动不触发展开」）与运行时相反 ——
   因为 `onEngage` 在 pointerdown 就先展开了，`dockDown` 那套逻辑是纯装饰。

### C-3 「拖动中窗口跟着走 → `screenX/screenY` 差值被误判成 0」这个担心不成立

`PointerEvent.screenX/screenY` 是**指针的屏幕绝对坐标**，与窗口位置无关；窗口跟着指针移动并不会把
指针的屏幕坐标改写。所以「位移 = 抬起点 − 按下点」这种算法在真拖动里得到的仍是真实位移
（`useWindowDrag.ts:49-50` 的 `startX/startY` 与 `:81-82` 的 `dx/dy` 本来就是同一个假设，一直工作正常）。
唯一会让这套判据出错的形状是「拖出去又拖回原点再松手」（末位移 ≈ 0，但 `moved` 已为真）——
在收起条上不可达（见 C-1），若将来复用到别的元素上需要额外看 `moved` 而不是只看末位移。

⇒ **C：当前工作区不需要改；请勿按原方案加回 `onPointerUp`。**

---

## D. 右键危险项改走 `request*` 后：遮挡与菜单关闭

### D-1 菜单会自动关闭（同一次点击里）

`ContextMenu.tsx:352-355`（普通项）与 `:326-329`（check 项）都是：

```
onClick={() => { item.action(); close(); }}
```

`close()`（`:82-95`）立刻 `open:false, closing:true`。所以点「从所有字体移除 / 解散分组」之后，
菜单在同一帧就进入退出动画，**不会一直压在确认框上**。

### D-2 层级：菜单确实在确认框之上，但只重叠一段淡出

| 元素 | z-index | 出处 |
| --- | --- | --- |
| `.trashconfirm-backdrop`（确认框遮罩 + 面板） | **76** | `app.css:2466` |
| `.ctx-backdrop`（透明点击拦截层） | 80 | `app.css:2667` |
| `.ctx-menu` | **81** | `app.css:2671` |
| `.ctx-submenu-panel` | 82 | `app.css:2804` |
| `.tag-edit`（编辑卡，"从卡片删除"那条路径） | 70 | `app.css:11142` |

⇒ 淡出期间（`exit` 0.12s + `scrimFade`，`ContextMenu.tsx:576`）菜单面板在确认框之上，
约 **120–180ms** 后随 `onExitComplete` 从 DOM 移除（`:721`）。肉眼来不及看清，可接受。

**唯一的边缘**：`.ctx-backdrop`（z 80，透明，`onClick={close}`）在这 180ms 里也还在，
它盖在确认框（76）之上 —— 一个**极快的**点击（确认框出现后 <180ms 就点到按钮）会被这层吃掉一次。
180ms 内完成「松手→移到按钮→按下」现实中不成立，判定 **P3/可接受**。

### D-3 焦点与「菜单不关」的连带

- `menuHold`（`TagDock.tsx:170/204-206`）随 `menuOpen` 变 false 自动清，标签面板会正常收起。
- `close()` 会 `prev.focus()`（`ContextMenu.tsx:87-89`），随后确认框的
  `useEffect` 里 `panelRef.current?.focus()`（`:45`）接管，最终焦点在确认框 —— 顺序正确
  （React 合成事件里 store 更新引起的重渲染发生在 handler 之后）。
- 确认框挂载在 `App.tsx:1142`（**只在完整界面分支**），而 `TagDock` 只在 `Sidebar.tsx:955`（同一分支）
  ⇒ 不会出现「请求了确认框但那个窗口没挂载它」的死路。

### D-4 顺带发现（既有、非本次引入）

`TagDock.tsx:384` 自动标签那一支仍是 `void removeTagEverywhere(name)` 直连（label 是「不再建议」）。
它不是不可逆删除（进否决名单，可恢复），与「危险项统一走确认」的口径不冲突 —— 记录，不算缺陷。

---

## E. `quickbarAutoHide` 落盘：**有问题（P1）**

### E-1 后端合并语义：**不冲突**

`src-tauri/src/lib.rs:3423-3436` 是逐 key `insert` 合并，不是整体覆盖；注释 `:3426-3428` 也写清了为什么。
⇒ payload 里多带一个键完全安全。

### E-2 老 `prefs.json` 缺这个键：**默认 true，正确**

`fontStore.ts:2394  quickbarAutoHide: prefs.quickbarAutoHide !== false` —— 键不存在 → `undefined !== false`
→ `true`；`fontStore.ts:2163` 的初始值也是 `true`。✔

### E-3 **但是开关本身不写盘 —— 修复目标只完成一半**

```
fontStore.ts:5030
setQuickbarAutoHide: (quickbarAutoHide) => set({ quickbarAutoHide }),
                                          ↑ 没有 persistPrefs(get)
```

全仓只有这一处赋值；`QuickBar.tsx:462 const setAutoHide = useFontStore((s) => s.setQuickbarAutoHide)`
→ `:1076 onClick={() => setAutoHide(!autoHide)}`。也就是说：

> 用户点 Pin 关掉「贴顶收起」→ **不会有任何写盘**。这个值只能搭「别处某次 `persistPrefs`」的顺风车
> （`persistPrefs` 的 600ms 防抖一触发，就会把当时内存里的 `quickbarAutoHide` 一起写进去）。

用户可见后果：**「关掉 → 直接退出 → 重启又变回开」仍然可复现**（这是本轮第 5 处要修的那个 bug）。
大概率被掩盖（用户通常会再改点别的偏好），但只要「改完就退」，必现。

修法（一行，属主理人决定是否本轮改）：
`setQuickbarAutoHide: (v) => { set({ quickbarAutoHide: v }); persistPrefs(get); }`

### E-4 由此引出的**新**回归：导览会把 `false` 写进 prefs.json（P1）

同一行缺失 + 新增的 payload 项，合起来打开了一条以前不存在的写错值通道：

1. `tourQuickbar.ts:93-94`：进速览那一步会 `savedAutoHide = store.quickbarAutoHide; store.setQuickbarAutoHide(false);`
   （**只在内存里**，此时正确——因为以前它不落盘）
2. `tourQuickbar.ts:69-71` 的注释「它不在 `ipc.setPrefs` 的落盘字段里……所以临时改不会写进 state.json」
   **现在已经与事实相反**：`fontStore.ts:1442 quickbarAutoHide: s.quickbarAutoHide,` 就在 payload 里。
3. `endTour()`（`fontStore.ts:4937-4940`）`persistPrefs(get)`，600ms 后落盘；
   而 `restoreAutoHide()` 要等 `leaveTourQuickbar()` 的 `await setQuickbar(false)`（窗口动画 + IPC）
   在 `finally` 里才执行（`tourQuickbar.ts:139-151`）。两者**没有顺序保证**。

⇒ 在速览那一步走完 / 跳过导览的用户，`prefs.json` 可能被写成 `quickbarAutoHide: false`。
   内存随后虽被还原成 true，但（因为 E-3）不会写回去。
   **结果：一个从没碰过那个开关的用户，重启后「贴顶收起」变成关闭。**
   这是第 5 处改动引入的**新**用户可见回归（改动前这个键根本不落盘，永远回到默认 true）。

建议一起改：`tourQuickbar.ts:68-71` 的注释必须同步更正；更稳的做法是给导览一个「不落盘」的通道
（例如临时值走一个不参与 `persistPrefs` 的字段），而不是靠「两次防抖写最后一条赢」。

---

## F. TypeScript / 未使用变量

- `./node_modules/.bin/tsc --noEmit` → **exit 0**（`tsconfig` 含 `noUnusedLocals`，即 TS6133 也会报；
  现在没有输出）。⇒ `TagDock.tsx` 删掉 `purgeTag` 订阅后**没有**遗留引用：
  - `TagDock.tsx:99` `removeTagEverywhere`（自动标签仍在用，`:384`）
  - `TagDock.tsx:107-108 / 757-758` 只有 `requestPurgeTag` / `requestDeleteTagGroup`
  - `purgeTag` 现在只出现在 `fontStore.ts:609/3453/4187`（类型 / 实现 / 确认分支），不再被任何组件直连
- `dockDown` **当前不存在**（见 §0）。历史版本里 `QuickBar` 的 ref 只有
  `bodyRef`（`:728`）、`hintTimer`（`:577`）、`dockDown`；`useWindowDrag()` 返回的 `dragWindow` 是值不是 ref ——
  **无重名**，`tsc` 当时也能过。
- 其余改名无残留：`quickbar.autoHideOn/Off` 在 9 个语言包里**都存在且非空**
  （`en/zh-CN/zh-TW/ja/de/es/fr/pt-BR/ru`，见 `src/locales/*.json:455-463` 一带），
  图标与文案方向（`autoHide === true → PinOff`）语义正确。

---

## 必须再改（按严重度）

| # | 级别 | 位置 | 问题 | 建议 |
| --- | --- | --- | --- | --- |
| 1 | **P1** | `fontStore.ts:5030` | `setQuickbarAutoHide` 不调 `persistPrefs` → 第 5 处改动的目标（开关记住）只完成了一半，「改完就退 → 重启变回开」仍可复现 | 加一行 `persistPrefs(get)` |
| 2 | **P1** | `tourQuickbar.ts:93-94` + `fontStore.ts:1442/4939` | 导览期间临时把 autoHide 置 false，而现在这个键**在** payload 里；`endTour()` 的 600ms 防抖写盘与 `restoreAutoHide()` 无先后保证 → 可能把 `false` 写进 `prefs.json`，用户没碰过开关也会在重启后变成「关闭」 | ① 改 #1 之后确认「false → true」两次写最后一条赢；② 更正 `tourQuickbar.ts:69-71` 已失效的注释；③ 更稳：给导览临时值一条不落盘的通道 |
| 3 | **P2（口径）** | `git status` / `QuickBar.tsx` mtime 08:00:49 | 任务书第 2 处改动（`dockDown`/`onPointerUp`）**当前不在工作区**，无法按原描述审查；且该方案本身是误判（`useQuickbarDock.ts:1500-1506` 早已实现点击展开），加回去会破 `tests/round2ShellFixes.test.ts:87` | 请确认是否为有意回退；**建议维持现状（不加）**，并把「点击收起条即展开」的证据补进验收记录 |

## 可以接受（记录在案，不必改）

| # | 事项 | 理由 |
| --- | --- | --- |
| 1 | A：`useModalLayer` 同时登记 overlay | 成对、StrictMode 安全（`main.tsx:46` 开着）、嵌套安全；泄漏风险推演为空 |
| 2 | A：被新拦的是 5 个确认框/详情层 | 之前全局键确实穿透（`batch-F-G.md:226` 就是这条），属修复而非回归 |
| 3 | B：11 个调用点逐个过了一遍 | 没有任何弹层依赖被拦掉的全局键；`?` / `Ctrl+K` 的「关自己」分支仍在让路之前（`App.tsx:858-879`） |
| 4 | B：`OnlineView` 只用 Esc（`:100`） | 「在线详情要方向键」不成立 |
| 5 | B：`Onboarding` 的 Esc/→/← | 走 window **capture** + `stopImmediatePropagation`（`:425`），不受让路影响 |
| 6 | C：`zfm:window-drag-end` 不会触发展开 | 它只 `evaluate()`（`useQuickbarDock.ts:1607-1612`），且 dockbar 上永远走不到 `moved=true` |
| 7 | C：`.qb-dockbar` 现有 `onPointerDown={dragWindow}` 是死代码 | 既有事实（被 `isQuickbarGeometryBusy()` 挡掉），本次未改，不引入风险 |
| 8 | D：菜单在 `action()` 同帧 `close()` | 不会出现「菜单长期压在确认框上」 |
| 9 | D：z 80 透明 `.ctx-backdrop` 在淡出期吞一次点击 | 窗口只有 120–180ms，实际点不中（P3） |
| 10 | D：`TagDock.tsx:384` 自动标签仍直连 `removeTagEverywhere` | 是「不再建议」的黑名单，可逆，不属不可逆删除 |
| 11 | E：后端 `set_prefs` 合并 + 老 prefs 默认 true | 与新增 payload 键不冲突（`lib.rs:3429-3436`、`fontStore.ts:2394`） |
| 12 | F：`tsc --noEmit` | exit 0；无未用变量、无重名、9 个语言包键齐全 |
| 13 | 第 6 处：`.license-file-link` → `var(--t-micro)` | 令牌确有定义（`design/tokens.css:86 = 100ms`，`:416` 减动效 1ms），`tokens.css` 在 `main.tsx:5` 先于 `app.css` 载入。**注意视觉上 120ms → 100ms**，与全站口径统一，可接受 |

## 证据索引（供复核）

```
src/lib/modalLayer.ts:34-48             hook + acquire/release 成对
src/lib/overlayRegistry.ts:16-33        计数 Map，归零才删
src/App.tsx:231-247 / :854 / :858-879 / :884   白名单 / 速览早退 / 关自己分支 / 整体让路
src/lib/useQuickbarDock.ts:1500-1511    onEngage：收起态任意 pointerdown 即 expand
src/lib/useQuickbarDock.ts:924-929      expand() 同步置 mutating
src/lib/useQuickbarDock.ts:1316-1358    evaluate（离开顶边才 expand）
src/lib/useQuickbarDock.ts:1607-1612    zfm:window-drag-end → evaluate()
src/lib/useWindowDrag.ts:31,44,84-88,121  死区 / geometry busy 早退 / moved / 派发
src/design/primitives/ContextMenu.tsx:82-95, 306-364, 719-746   close / action+close / AnimatePresence
src/components/DestructiveConfirmDialog.tsx:36,45,66-122       登记 / 焦点 / 结构
src/app.css:2466 / :2667 / :2671 / :2804 / :11142              z-index 76/80/81/82/70
src/state/fontStore.ts:1400-1451(payload :1442) / :2163 / :2394 / :5030 / :4937-4940
src/lib/tourQuickbar.ts:68-80, 93-94    临时 false + 已失效的注释
src-tauri/src/lib.rs:3423-3444          set_prefs 合并语义
src/components/TagDock.tsx:99,107-108,383-386,398-402,919-929
tests/round2ShellFixes.test.ts:71-89, 103-115, 129-133, 135-141
```
