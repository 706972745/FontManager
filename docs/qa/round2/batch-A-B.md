# 批次 A + B 复核报告（2.9.0 Round 2）

> 复核人：QA 复核员 B（批次 A/B） ｜ 时间：2026-12-01 ｜ 基线：工作区 2.9.0（未提交）
> 范围：`docs/qa/test-plan-2.9.0.md` §1 批次 A（A-001…A-034）+ §2 批次 B（B-001…B-046），共 80 条。
> 只读源码，未改产品代码，未启动 GUI。行号按当前工作区重新定位（文档行号普遍漂移 1–15 行，已在备注注明「仅行号漂移」）。
> 补充证据：跑过一次既有契约测试 `node --test`（batchAWindowContract / batchBQuickbarContract / dragSnap / dockHint / momentumScroll / quickbarSizeFloor / quickbarAnim）→ **105 tests, 105 pass, 0 fail**。

## 1. 结论汇总

| 用例数 | PASS | FAIL | 待人工 | UNVERIFIED |
|---|---|---|---|---|
| 80 | 61 | 5 | 13 | 1 |

批次 A（34）：PASS 28 ／ FAIL 1（A-019）／ 待人工 5 ／ UNVERIFIED 0
批次 B（46）：PASS 33 ／ FAIL 4（B-030、B-033、B-035、B-045）／ 待人工 8 ／ UNVERIFIED 1（B-016）

## 2. 逐条结论

### 批次 A — 窗口框架与标题栏

| ID | 结论 | 证据（file:line + 片段） | 备注 |
|---|---|---|---|
| A-001 | PASS | `Titlebar.tsx:195` `data-tauri-drag-region`；`:200` `<div className="titlebar-brand" data-tauri-drag-region>`；全文件 `grep onPointerDown` = 0 命中 | 行号准确（文档写 200-205，实际 193-205） |
| A-002 | 待人工 | 源码路径：`app.css:113` `-webkit-app-region: drag`（系统标题栏拖动）；`Titlebar.tsx:195` | 人要看：按住品牌区拖动窗口是否跟手；松手后按钮是否仍能单击一次就触发（无 drag 残留）；**注意** 系统 `app-region: drag` 在 Win11 上拖到顶仍可能触发系统 Snap（不属 Tauri 可控范围），要看是否出现「贴顶放大成半屏」 |
| A-003 | PASS | `Titlebar.tsx:167` `if (!installed) return null;`；`:166` `const installed = useWorkshopInstalled();`；`useWorkshopPanel.ts:16-31` 真相来自 `workshopPanelStatus()` | 未装 → 整块不渲染，按钮总数少 1 |
| A-004 | PASS | `Titlebar.tsx:177` `window.dispatchEvent(new CustomEvent(OPEN_WORKSHOP_EVENT));`；该文件 import 里无 `invoke`（`:1-11`），无 `workshop_panel_url` | 单一入口成立 |
| A-005 | PASS | `Titlebar.tsx:135` `disabled={scanning}`（`:117` `phase === "scanning"`）；`:134` `aria-label={t("top.rescan")}` | `top.rescan` 在 9 语言包均存在（脚本校验 45 键 × 9 文件全通过） |
| A-006 | PASS | `Titlebar.tsx:129` `const slowSpin = systemReduce \|\| motionPref === "reduced"`；`:140-146` `className={... "rescan-spin-slow"}` 且 `animate` 只在 `!slowSpin` 时 rotate；`app.css:5806-5808` `.rescan-spin-slow { animation: online-spin 3s linear infinite }` | 3s 档成立；减少动效下不交给 motion |
| A-007 | PASS | `Titlebar.tsx:55` `disabled={busy}`；`:54` `aria-label={t("top.importFolder")}` | `busy` 由 `:63` `setBusy(true)` / `:69` `setBusy(false)` 真实翻转，可达 |
| A-008 | PASS | `Titlebar.tsx:67` `await installPaths([dir], "copy");` | 第 2 实参字面量 `"copy"`，非 link/move；源目录保留（运行期核对） |
| A-009 | PASS | `Titlebar.tsx:225` `onClick={() => void setQuickbar(true)}`；`:223` `data-tour="quickbar"` | — |
| A-010 | PASS | `Titlebar.tsx:233` `onClick={() => setSettingsOpen(true)}`；`:231` `data-tour="settings"` | — |
| A-011 | PASS | `Titlebar.tsx:239` `onClick={() => void win.minimize()}`；最小化分支不读 `closeToTray`（全文件无该标识） | — |
| A-012 | PASS | `Titlebar.tsx:242` `win.toggleMaximize()`；`App.tsx:643-671` `win.isMaximized().then(v => document.documentElement.dataset.maximized = v ? "true" : "false")` + `onResized(sync)` | 行号漂移（637-671 → 643-671） |
| A-013 | PASS | `app.css:6549-6551` `:root[data-maximized="true"] { --frame-inset: 0px }`；`:6552-6555` `border-radius: 0; border-color: transparent` | 行号一致 |
| A-014 | PASS | `app.css:44` `--frame-inset: 0px`（在 `:root` 内）；`:51` `box-sizing: border-box`；`:69` `border: var(--frame-border-w-main, 1px) solid var(--frame-border-main, var(--accent-a))` | 文档写 59-74，实际 47-81 整块 |
| A-015 | PASS | `app.css:74` `.app-frame { border-radius: var(--qb-radius, 8px) }`；`:6303` `.qb-frame` 同值；另 `:2252/:2409/:2465/:3876/:4548` 均为 `var(--qb-radius,…)`；全文件无 `.app-frame`/`.qb-frame` 硬编码圆角 | 同源成立 |
| A-016 | PASS | `FrameGlowPicker.tsx:14-20` 5 档（accent / `#141412` / `#ffffff` / `#8a8a86` / `none`）；`fontStore.ts:1352-1355` `none → s.setProperty(widthVar,"0px"); s.removeProperty(colorVar)`；`:1366/:1370` 分别 `applyFrameBorder("main"/"quick")` | 「无边框」是宽度归零而非透明色，成立 |
| A-017 | 待人工 | 源码：`lib.rs` CloseRequested 分支 `tray_ok && (busy \|\| close_to_tray_enabled)` → `prevent_close()` + `hide()`，否则 `prepare_exit()`（`lib.rs:4190-4206`） | 人要看：`closeToTray=true` 关窗后进程仍在、托盘可唤回；改 false 后关窗进程退出 |
| A-018 | PASS | `lib.rs:4195-4201` `let busy = BATCH_RUNNING.load(...); if tray_ok && (busy \|\| close_to_tray_enabled) { api.prevent_close(); w.hide() }`；`fontStore.ts:1679-1691` `batchRunBegin/End → ipc.setBatchRunning(true/false)` | 行为成立；**用例表述错**：置位发生在**批量路径**（batchRunBegin），关窗路径只读取标志（见 §5-3） |
| A-019 | FAIL | `App.tsx:1077` 速览分支内确有 `<ResizeGrips />`（`:1067-1081`）；`tests/batchBQuickbarContract.test.ts:79` 也把 `<ResizeGrips />` 断言为速览分支必需元素；手柄数 8 成立（`ResizeGrips.tsx:7-16` GRIPS 8 项，`:27-34` map 渲染） | 前半（8 个手柄）成立；后半「速览分支不挂载该组件」**与源码相反**，且与本方案 B-007 自相矛盾 → 用例需回写，见 §3/§5-1 |
| A-020 | 待人工 | `ResizeGrips.tsx:19-23` `startResizeDragging(dir)` | 人要看：8 向都能改宽高；缩到最小尺寸被夹住、不出屏 |
| A-021 | PASS | `App.tsx:1061-1065` `document.body.classList.toggle("is-morphing", morph != null)`；`:1090-1099` `style={{ width: \`max(${morph.width}px, 100%)\`, … }}`；`app.css:62-63` `max-width/max-height: calc(100% - var(--frame-inset) * 2)` | 行号漂移（1043-1047 → 1061-1065）；见 §4-5：max-* 会把行内钉住值夹回视口 |
| A-022 | PASS | `useIntro.ts:20-24` `allowRef.current = useFontStore.getState().morph == null`；`:31` `export const INTRO_OFF = { duration: 0 }`；`Titlebar.tsx:196/198`、`QuickBar.tsx:935-937` 均 `intro ? … : false/INTRO_OFF` | 形变期间 intro=false |
| A-023 | PASS | `app.css:6567-6569` `.morph-fade > * { animation: morph-fade 240ms cubic-bezier(0.4, 0, 0.2, 1) 20ms both; }` | 只命中直接子节点，外壳不淡 |
| A-024 | PASS | `springs.ts:3-7` `spring 300/30/1`、`springSnappy 500/35`、`springSoft 180/24`、`springBouncy 560/24`；`:13` `easeTop 0.2s [0.32,0.72,0,1]`；`:27` `scrimFade 0.18`；`:29-31` `Math.min(index, STAGGER_CAP(14)) * 0.04` | 全部命中；唯 `staggerDelay` 尾段实为**封顶 560ms**（增量 0）而非「之后 0」，见 §5-2 |
| A-025 | PASS | `App.tsx:1069` 与 `:1085` 两处 `reducedMotion={motionPref === "reduced" ? "always" : "user"}` | 双通道都在；行号漂移（1051/1067 → 1069/1085） |
| A-026 | PASS | `FamilyCard.tsx:91`、`DetailPanel.tsx:1154`、`QuickBar.tsx:243`、`Onboarding.tsx:263` 均为 `const noMotion = systemReduce \|\| motionPref === "reduced"`，且各自落到 `transition={… noMotion ? {duration:0} …}`（`DetailPanel.tsx:1422`、`Onboarding.tsx:536`、`QuickBar.tsx:424` `noMotion={noMotion}`） | QuickBar 处行号漂移 231-233 → 241-243 |
| A-027 | PASS | 骨架屏降级在 `src/design/tokens.css:394-401`（`@media (prefers-reduced-motion: reduce) { .skeleton::after { animation: none } }` + `:root[data-motion="reduced"]` 同款）；`App.tsx:87` `className="skeleton skeleton-card"` | 首个断言成立（但规则在 tokens.css，不在 app.css:81-94）；「`.scroll-hot` 粗细过渡降级」**无对象**——滚动条 thumb 未定义任何 transition（`app.css:8100-8132`），见 §5-8 |
| A-028 | PASS | `App.tsx:231-247` `topLayerOpen()` 含 `compare/settingsOpen/helpOpen/paletteOpen/tourStep/bulkTagFor/pendingCollectionFor/pendingSnapshotFor/duplicateReport/onlineDetail/isContextMenuOpen()/overlayOpen()`；`:884` `if (topLayerOpen()) return;`（在 Escape 分支之前） | Esc 只被栈顶弹层消费 |
| A-029 | PASS | `App.tsx:858-866` `if (e.key === "k" && (metaKey \|\| ctrlKey)) { … if (topLayerOpen()) return; st.setPaletteOpen(true) }` | 已有弹层则不叠开 |
| A-030 | PASS | 6 处调用：`SettingsOverlay.tsx:298`、`CommandPalette.tsx:73`、`ShortcutsOverlay.tsx:107`、`CompareOverlay.tsx:69`、`BulkTagPrompt.tsx:20`、`DestructiveConfirmDialog.tsx:35`；循环与归还：`useFocusTrap.ts:35-60`（Tab 首尾闭环、`trapStack` 只有最上层响应、`opener?.focus?.()` 归还） | — |
| A-031 | 待人工 | 焦点顺序来自 DOM 顺序（`Titlebar.tsx:217-247` 动作区→3 窗口键；`TopBar.tsx` 控件组） | 人要看：Tab 40 步能否依次到达标题栏 5+3、侧栏各行、顶栏控件、卡片、详情面板；是否出现「不可见但可聚焦」 |
| A-032 | PASS | `App.tsx:432` `if (phase === "scanning" && fonts.length === 0) return <ScanSkeleton />;`；`:433-` `families.length === 0 ? <EmptyLibrary …>` | 守卫与空态互斥成立 |
| A-033 | PASS | `App.tsx:590-607`：`void ipc.splashDone().catch(() => { if (!useFontStore.getState().startMinimized) void getCurrentWindow().show(); })` | catch 内 `show()` 成立；`startMinimized` 时按设计不抢焦点 |
| A-034 | 待人工 | — | 人要看：干净配置下连续冷启 5 次都进主窗；若卡在启动页，附 `log_frontend` 尾部与 `splash_done` 返回 |

### 批次 B — 速览 QuickBar

| ID | 结论 | 证据（file:line + 片段） | 备注 |
|---|---|---|---|
| B-001 | PASS | `fontStore.ts:848` `export const QUICKBAR_WIDTH = 472`；`:1026` `targetWidth = Math.min(Math.max(QUICKBAR_WIDTH, menuMin.width), availWidth)`；`:1028` `const width = Math.round(targetWidth * scale)`；`:1096` `win.setSize(new PhysicalSize(width, dockHeight))` | 100% 缩放下 = 472；**但** 右键菜单实测宽 > 472 时会变宽（`menuMin` 参与 max），故「恒 472」只在菜单不宽于 472 时成立 |
| B-002 | PASS | `fontStore.ts:849` `const QUICKBAR_HEIGHT = 992`；`:1027` `targetHeight = Math.min(Math.max(QUICKBAR_HEIGHT, menuMin.height), availHeight)`；`:1023-1025` `availHeight = monitor.size.height / scale - QUICKBAR_SCREEN_MARGIN` | 行号漂移（827/828、1001-1006 → 848/849、1022-1027） |
| B-003 | PASS | `app.css:7140` `min-height: 112px`（在 `.qb-item`）；`:7141` `padding: 14px var(--qb-pad) 10px`；无固定 `height` | 112 ∈ [96,120]，展开不被裁（行高由虚拟列表实测） |
| B-004 | PASS | `app.css:7138` `grid-template-columns: 32px 44px minmax(0, 1fr) 62px 18px 48px`；`:7482-7483` 窄档 5 列 `32px minmax(0,1fr) 62px 18px 48px`；`:7445` `.qb-item-expand { min-width: 48px }`；`:7507-7511` `.qb-faces { overflow: hidden }` + `:7513-7519` `.qb-faces-inner { gap:1px; margin-top:8px }` | 四要素全对 |
| B-005 | PASS | `app.css:6258` `--qb-pad: 24px`；`:6246-6259` 深色一套、`:6260-6271` 浅色一套（`--qb-bg/--qb-fg/--qb-hair/--qb-accent` 齐）；`:7141` 内边距读 `var(--qb-pad)` | 行号略漂（6247-6265 → 6246-6271） |
| B-006 | 待人工 | — | 人要看：472×992 下末列「› N / 20/20」与 ★ 不重叠、长族名与中文族名省略不压星标、展开字重行不被行底发丝线切断（截图） |
| B-007 | PASS | `App.tsx:1067-1081`：`<QuickBar /> <Onboarding /> <ContextMenuHost /> <Toaster /> <ResizeGrips /> <HoverHintHost /> {DIAG_HUD && <DiagHud/>}`，全包在 `<MotionConfig>` 内；进速览 IPC：`fontStore.ts:1009` `ipc.setQuickbarMode(true)` + `:1096-1126` 几何形变 | 与源码逐项吻合（含 ResizeGrips，故此条与 A-019 冲突时以本条为准） |
| B-008 | PASS | 速览分支 `App.tsx:1067-1082` 内 `<DropZone`/`<SelectionBar`/`<SettingsOverlay`/`<CompareOverlay`/`<CommandPalette` 命中数 = 0（仅完整界面分支 `:1128-1135` 有） | — |
| B-009 | PASS | `App.tsx:705-717`：`if (st.quickbar) return;` → `if (!st.quickbarHotkeyOpens) return;` → `unminimize/show` → `await st.openQuickbarPanel()`；`openQuickbarPanel` 见 `fontStore.ts:5015-5025`（先落细线再 `expandQuickbarPanel()`） | 行号漂移（700-731 → 702-731） |
| B-010 | 待人工 | 源码：速览内热键由 dock 状态机接管 `useQuickbarDock.ts:1636` `listen(GLOBAL_HOTKEY_EVENT, () => onGlobalHotkey())`；`App.tsx:707` 明确让路 | 人要看：速览展开态按 Alt+` 是否收起、收起态再按是否展开，且**不跳回完整界面** |
| B-011 | PASS | `App.tsx:735-753` `listen<string>("quickbar://hotkey-error", e => toast.error(t("toast.hotkeyFailed"), String(e.payload ?? "")))` | `toast.hotkeyFailed` 9 语言齐全；带被占用组合键文本 |
| B-012 | PASS | `QuickBar.tsx:945-949` `<div className="qb-grip" onPointerDown={dragWindow}>`；`useWindowDrag.ts:40-58` 自实现（`win.setPosition` + rAF 合并），拖到顶只做 `snapDragTop` 吸附（`dragSnap.ts:25-28`），无系统 Snap；不依赖 `data-tauri-drag-region` | **用例表述不精确**：handler 末尾确有 `e.preventDefault()`（`useWindowDrag.ts:158`），但 pointerdown 的 preventDefault 不影响 click 派发，故「点击穿透」结论仍成立，见 §5-4 |
| B-013 | PASS | `QuickBar.tsx:954-970` `role="button" tabIndex={0}` + `onKeyDown` Enter/Space → `void expandQuickbarPanel()`；`useQuickbarDock.ts:170-172` 实现 | 收起态可键盘唤出；**鼠标点提示条无入口**，见 §4-1 |
| B-014 | PASS | `QuickBar.tsx:548` `const dockHotkey = dockKeysFor(hotkeyLabel)`；`:980-989` `dockHotkey.plain ? <span className="qb-dock-hotkey"> : keys.map(<kbd className="qb-kbd">)`；`dockHint.ts:56-58` `parts.length <= 2 ? {keys:parts} : {keys:[], plain:label}`；键帽描边 `app.css:9583-9585` `border-color: var(--qb-hair-strong)`（覆盖 `:6741` 的 `--qb-hair`） | ≤2 枚判据在 `dockHint.ts` 而非 QuickBar.tsx:966-978（行号/位置漂移） |
| B-015 | 待人工 | 源码：`ipc.ts:419` `setDockSensor: active => invoke("set_dock_sensor", {active})`；`window_dock.rs:292` `pub fn set_dock_sensor(...)`；收起延时在 `useQuickbarDock.ts`（`HINT_HOLD_MS=1000`、`REVEAL_COOLDOWN_MS=350`、`RECALL_IDLE_MS=0`） | 人要看：鼠标移到屏幕上缘是否唤起、移开后是否按延时收起、任务栏置顶时是否仍能触发 |
| B-016 | UNVERIFIED | 找不到可参数化的纯函数：`src/lib/dockOpen.ts` 是**侧栏面板**（tags/collections）store，不是速览；`src/lib/dockHint.ts` 只做文案拆分；arm/延时/`autoHide=false` 逻辑全部内联在 `useQuickbarDock.ts`（依赖 window/tauri，无法 node 跑） | 判定方式不可执行 → 建议改「运行期人工」或先抽 `dockDelay()` 纯函数，见 §5-5 |
| B-017 | PASS | `dragSnap.ts:25-28` `snapDragTop(rawY,dpr)`：`rawY <= SNAP_TOP_LOGICAL(8)*dpr → 0`，否则 `Math.max(-OVER_TOP(-4), rawY)`；`dragSnap.test.ts` 通过 | 吸附/保持/负坐标夹取三项与函数一致（`docked` 由 `useWindowDrag.ts:150` 的 `zfm:window-drag-end` 驱动） |
| B-018 | 待人工 | 源码：`useWindowDrag.ts:120-125` 拖到顶吸附 y=0，松手 `drag-end` 事件 → dock 判贴顶收起；`dragSnap.ts:18` 阈值 8 逻辑像素 | 人要看：拖到顶松手 → 贴顶吸附 + 收起态出现 + sensor 生效；再拖离能否恢复自由窗 |
| B-019 | PASS | `QuickBar.tsx:631-635` 先把 `fonts→familiesFor→filter(isEnabledNow)` 再筛；`:690-695` `familyMatches(searchableFamily(f, notes[f.name]), tokens, searchLabelMaps())`（与完整界面同一 `lib/familySearch.ts`）；搜索建议侧 `SearchSuggest.tsx` 由 QuickBar 传 `onlyActive`（`QuickBar.tsx:1037`） | `familySearch.test.ts` 通过；匹配字段含族名/标签/格式/厂商/备注/许可/本地化名（见 `familySearch.ts` 的 `searchableFamily`） |
| B-020 | PASS | `SearchSuggest.tsx:29-30` `kind: "family" \| "tag" \| "collection" \| "snapshot" \| "plugin"`；`QuickBar.tsx:1040-1052`：plugin → `void openPluginSettings(sg.plugin)`，其余 `setQuery(sg.label)`；`pluginMenu.tsx:63-73` → `ipc.pluginInvoke(p.id, hook, {source:"settings"})` | 5 类齐全；插件项走 `plugin_invoke` 而非 `plugin_invoke_settings` 之类的独立命令 |
| B-021 | PASS | `QuickBar.tsx:1056-1064` `{query && <button className="search-clear" onClick={() => setQuery("")} aria-label={t("top.searchClear")}>}` | 清词后列表回到全量已启用（`families` 由 query 派生） |
| B-022 | PASS | `QuickBar.tsx:1068-1076` `onClick={() => setAutoHide(!autoHide)}`、`{autoHide ? <Pin/> : <PinOff/>}`、`aria-pressed={autoHide}`、`aria-label={t("quickbar.autoHide")}` | 动作/图标/文案齐；**该值不落盘**且图标语义疑似倒置，见 §4-2、§4-3 |
| B-023 | PASS | `QuickBar.tsx:1081` `onClick={() => void setQuickbar(false)}`；`:1080` `aria-label={t("quickbar.back")}`；`:1083` `{t("quickbar.backShort")}`；几何还原 `fontStore.ts:1183-1294`（含 `setAlwaysOnTop(false)`、`geometry` 回写） | — |
| B-024 | PASS | `QuickBar.tsx:1089-1100` `minimizeQuickbar().then(h => { if (!h) void win.minimize() }).catch(() => void win.minimize())`；`useQuickbarDock.ts:208-211` | catch 有可见处理（退回系统最小化），无 unhandled rejection（行号漂移 1083-1087 → 1089-1100） |
| B-025 | 待人工 | 源码：`QuickBar.tsx:1108` `onClick={() => void win.close()}`；托盘分流见 `lib.rs:4190-4206` | 人要看：`closeToTray=true` 时速览关闭进托盘不退出；false 时进程退出 |
| B-026 | PASS | `QuickBar.tsx:1119-1121` `value={sampleText} onChange={e => setSampleText(e.target.value)}`；`fontStore.ts:4960-4963` `setSampleText` → `persistPrefs` | 同一份 `sampleText` 偏好，两界面共用 |
| B-027 | PASS | `QuickBar.tsx:1136` `min={MIN_PREVIEW_SIZE_INDEX}`、`:1139` `value={sizeIdx}`（`:497` `Math.max(MIN_PREVIEW_SIZE_INDEX, sizeIndex)`）；`fontStore.ts:163` `MIN_PREVIEW_SIZE_INDEX = 3`、`SIZES[3] = 24`（`:129`） | 另 `fontStore.ts:4967` 非样张视图夹到 3，双保险；`quickbarSizeFloor.test.ts` 通过 |
| B-028 | PASS | 速览 ⇄ 完整界面共用 store 字段：`QuickBar.tsx:469-495` 直接订阅 `scriptFilter/formatFilter/.../favoriteOnly/collectionFilter/snapshotFilter`；`TopBar.tsx:231` `FilterMenu({membership = false})`、`:437` `{membership && …}` 段内渲染「范围（收藏/分组/快照）」；`QuickBar.tsx:1149` `FilterMenu membership` | 收藏范围项仅在 `membership=true` 时出现 |
| B-029 | 待人工 | 源码：`QuickBar.tsx:276` `onClick={copyName}`、`:248-251` `copyText + markCopied`、`:272` `data-copied={copied ? "true" : undefined}`、`:273` `data-hint-text={t("quickbar.copyHint", {name})}`、`:316-318` `.qb-copied` 就地「已复制」 | 人要看：单击是否真写进剪贴板、行首锚点变蓝、1.5s 消退 |
| B-030 | FAIL | `QuickBar.tsx:283-287` `onDoubleClick` → `copyName(); applyToActiveApp(family.name, previewFace.id)`；`applyActive.ts:26-37` 只找插件里标题以「自动：」开头的菜单项并 `ipc.pluginInvoke(p.id, "context-menu", {...})`——**不调用 `apply_font_in_app`** | 行号/链路整体漂移：套用改由插件承接（1.9.12）。功能可能等价，但期望的 IPC 名已失效，见 §3-B030 与 §5-6 |
| B-031 | PASS | `QuickBar.tsx:252-253` 注释「`<button>` 不能嵌套 `<button>`，所以根节点用 div + role」；`:253` `const Item = animated ? motion.div : "div"`；`:268-271` `<Item role="button" tabIndex={0} className="qb-item">` | 行根恒为 div（motion.div 也是 div）；键盘 Enter/Space 手动接在 `:288-297` |
| B-032 | PASS | `QuickBar.tsx:194-197` `enabledFaces = family.faces.filter(f => f.active)`；`:195` `visibleFaces = enabledFaces.length > 0 ? enabledFaces : family.faces`；`:392` `data-hint="hint.qbExpand"`、`:396` `aria-label={expanded ? t("card.collapseStyles") : t("card.expandStyles")}`；`:429-441` 只 map `visibleFaces` | 「3 启用 + 1 停用」场景下列出 3 条，成立（整族全停用时退回全量属兜底，与该场景无关） |
| B-033 | FAIL | `QuickBar.tsx:439` `onApply={(id) => applyToActiveApp(family.name, id)}` → 同 B-030 的 `pluginInvoke` 链路，未调 `apply_font_in_app` | 复制字重全名（FaceLine 内）成立，套用段 IPC 名不符 |
| B-034 | PASS | `StarRating.tsx:128-136` `const undo = favorite && rating > 0; toggleFavorite(family); setRating(family, undo ? 0 : 1)`；`rating` 浮层 `rate()` `:96-102` 收藏时同时 `setRating` | 未收藏→收下+1 星；已收藏且有评分→取消+清评分。`toggleFavorite` 内部走 `set_favorite`（异步落盘） |
| B-035 | FAIL | `QuickBar.tsx:374-378` `.qb-lic` 是 `<span>`（不可点，成立）；文案来自 `copyrightBadgeModel`（`:223-227`），实际键是 `copyright.${cls}` / `copyright.paidBadge` / `copyright.purchasedBadge`（`license.ts:385-399`）。`card.licFree/licPaid/licUnknown` 在 9 个语言包里**都存在但全仓零引用**（`grep -rn "card.lic" src --include=*.tsx --include=*.ts` 无业务命中） | 用例引用了死键，见 §3-B035 / §5-7 |
| B-036 | PASS | `QuickBar.tsx:1184-1187` `{enabledCount > 0 && query.trim() && <button className="qb-empty-clear" onClick={() => setQuery("")}>{t("top.searchClear")}</button>}` | 清词后回列表（`families` 重新计算） |
| B-037 | PASS | `QuickBar.tsx:867-886` `if (e.key !== "Escape") return;` → `if (inField && query) { e.preventDefault(); setQuery(""); return; }`；不调用 `stopPropagation` | 首按只清词；**条件成立前提是焦点在输入框**（`inField`），焦点在行上时首按会直接退出，见 §4-6 |
| B-038 | PASS | `QuickBar.tsx:878-882` 注释「空搜索框也要能退出：以前这里是 `if (inField) return;`…（0.9.9-1 实测确认）」→ `e.preventDefault(); void setQuickbar(false)` | 空框必能退出，历史事故已修 |
| B-039 | PASS | `QuickBar.tsx:566-593` `window.clearTimeout(hintTimer.current)` 先清旧计时器再 `setHint`／`if (!text) { setHint(null); return; }`（空文本立即清）、`seconds` 缺省 15；`:1156` `<span className="qb-aim" role="status" aria-live="polite">` | 后到覆盖前一条、不叠加计时器、空文本立即清除 |
| B-040 | PASS | `QuickBar.tsx:835-853` `el.dataset.scrolling = "true"` + `QB_SCROLL_IDLE_MS(140)` 后 `delete`；`app.css:7200-7202` `.qb-body[data-scrolling="true"] .qb-item { transition: none }` | 整条 transition 关闭（含 background-color），停稳即恢复 |
| B-041 | PASS | `momentumScroll.ts:129` `decayVelocity(v, dt, decay = GLIDE_DECAY(7))`、`:134` `glideDistance`、`:143` `glideCap`、`:173` `renderStep(diff, dt, speedLimit)` | 指数衰减 ⇒ 增量单调不增、收敛到 0、`glideCap/canScrollFurther` 防越界；`momentumScroll.test.ts` 通过 |
| B-042 | PASS | `QuickBar.tsx:82` `QB_OVERSCAN = experiment.quickbarOverscan()`（`experiment.ts:89` 默认 4、范围 0–20）；`:774-810` `useVirtualizer({count: families.length, overscan: QB_OVERSCAN, sample; }`，只渲染 `getVirtualItems()`（`:1195-1215`）；`app.css:7150-7161` 注释明确已移除 `content-visibility/contain-intrinsic-size` 且规则里确实没有 | 992px 高 ÷ 112 ≈ 8.8 行 + 上下各 4 ≈ **17 行**，落在 12–19 |
| B-043 | PASS | `QuickBar.tsx:298` `onContextMenu={e => openContextMenu(e, buildFamilyMenu(family))}`；`menus.tsx` 内速览分支去掉新建入口：`:582-590` `if (!s.quickbar) { … t("menu.newCollection") }`、`:621-630`（快照）、`:654-658`（新建标签），且子菜单存在条件为 `collectionNames.length > 0 \|\| !s.quickbar`（`:565`、`:595`） | 速览里「分组 ▸ / 快照 ▸ 新建…」确实不给 |
| B-044 | 待人工 | 源码：`fontStore.ts:1128` `await win.setAlwaysOnTop(true)`（进入末段）；`:1194` 与 `:1309-1311` `setAlwaysOnTop(false)`（退出/异常统一） | 人要看：速览被其它应用窗口盖住还是常在最上层；返回完整界面后主窗不再强制置顶 |
| B-045 | FAIL | 无任何尺寸/位置记忆：`enterQuickbar` 的目标宽高每次由常量算出（`fontStore.ts:1026-1027` `QUICKBAR_WIDTH/HEIGHT` 经 `menuMin`、`avail*` 夹取），全仓无「读上次速览宽高」的 prefs 字段（`persistPrefs` 收集列表见 `:1419-1441`，无速览尺寸）；退出时只还原**主界面**几何 `quickbarGeometry`（`:906-907`、`:1235-1236`） | 退出再进即回到 472×992；重启必然丢失 → 按用例口径应 FAIL 并记已知问题（连进程内记忆都没有，不是「只保留进程内记忆」） |
| B-046 | 待人工 | 源码：Tab 顺序由 DOM 决定 `QuickBar.tsx:1007(P搜索) → 1057(清空) → 1068(Pin) → 1077(返回) → 1085(最小化) → 1104(关闭) → 1118(示例) → 1133(字号) → 1149(筛选) → 1195(首行带 tabIndex=0)` | 人要看：Tab 是否按上述顺序走；↑/↓ 是否移动选中、Enter 是否复制；Esc 不被其它层吃掉；收起态元素不可聚焦 |

## 3. FAIL 明细

### A-019 速览分支「不挂载 ResizeGrips」与源码相反
- 期望：`ResizeGrips.tsx` 渲染 8 个手柄；**速览分支不挂载该组件**。
- 实际：速览分支明确挂载 `<ResizeGrips />`，且这是有意设计（速览窗口无系统边框，全靠这 8 个手柄缩放）。
- 证据：`src/App.tsx:1077` `<ResizeGrips />`（位于 `:1067-1081` 的 `if (quickbar) return (…)` 内）；`tests/batchBQuickbarContract.test.ts:79` 把 `<ResizeGrips />` 列为速览分支必需元素；`src/components/ResizeGrips.tsx:7-16` 8 项 GRIPS。
- 影响：P1（**文档级**，非产品缺陷）。若按此条写回归断言，会把正确的产品行为判成 bug；且与本方案 B-007 直接矛盾。
- 建议修法（最小变更）：把 A-019 期望改为「8 个手柄；速览分支**同样**挂载（`App.tsx:1077`），完整界面为 `:1146`」。

### B-030 双击套用的期望 IPC 名已失效
- 期望：复制 + 调 `apply_font_in_app`。
- 实际：双击走 `applyToActiveApp()` → 在插件菜单里找标题以「自动：」开头的项 → `plugin_invoke(id, "context-menu", {family, menu, faceId})`。`apply_font_in_app` 仍存在（`lib.rs:3807`），但只由 `fontStore.ts:4533/4568`（显式「应用到 Adobe 软件」菜单）使用，与速览双击无关。
- 证据：`src/lib/applyActive.ts:26-37`；`src/components/QuickBar.tsx:283-287`。
- 影响：P1。若插件未装/未运行，双击只剩复制——需人工确认「已配置设计软件」场景下套用仍生效；否则用户可见功能退化。
- 建议修法：用例回写为「调 `plugin_invoke` 的『自动：』菜单项，由插件执行套用」，并在真机上补一次人工确认。

### B-033 字重行双击同 B-030
- 期望：复制该字重全名 + `apply_font_in_app` 套用该字重。
- 实际：`onApply` → `applyToActiveApp(family.name, id)`（同一 `plugin_invoke` 链路）。
- 证据：`src/components/QuickBar.tsx:437-440`；`src/lib/applyActive.ts:26-37`。
- 影响：P1（同上，与 B-030 同根因）。
- 建议修法：与 B-030 合并回写。

### B-035 版权徽标引用了死 i18n 键
- 期望：文案键取 `card.licFree` / `card.licPaid` / `card.licUnknown`。
- 实际：文案由 `copyrightBadgeModel()` 产出，键为 `copyright.free|paid|unknown`、`copyright.paidBadge`、`copyright.purchasedBadge`、`copyright.purchasedWithDate`；`card.lic*` 在 9 个语言包都存在但全仓无引用（死键）。
- 证据：`src/lib/license.ts:385-400`；`src/components/QuickBar.tsx:223-227`、`:373-378`（`<span>`，不可点成立）。
- 影响：P2（文档级 + i18n 清理）。断言 `card.lic*` 会把实现改坏（改成引用死键）。
- 建议修法：用例改为断言 `copyright.${cls}`；另开一条清理 `card.lic*`（或改成 alias 后统一引用）。

### B-045 速览窗口尺寸/位置零记忆
- 期望：退出→重进保持上次宽高；重启后也恢复上次宽高与位置。
- 实际：进入每次都按 `QUICKBAR_WIDTH/HEIGHT` + `menuMin` + 屏幕可用区重新算；无 prefs 字段、无进程内变量保存「用户拖过的速览尺寸/位置」；退出只还原主界面几何。
- 证据：`src/state/fontStore.ts:1026-1028`（目标尺寸计算）、`:1096-1097`（落位）、`:1419-1441`（`persistPrefs` 白名单无速览尺寸）、`:1235-1236`（只还原 `quickbarGeometry`）。
- 影响：P2。用户把速览调宽 / 挪位后，每次进出、每次重启都回到默认 472 宽 + 固定偏移位置。
- 建议修法（最小变更）：新增 `prefs.quickbarSize = {w,h,x,y}`，在 `exitQuickbar()` 读一次 `win.innerSize()/outerPosition()` 落盘，`enterQuickbar()` 优先用它（再经 `avail*` 夹取）。

## 4. 可疑但未列入用例的发现

1. **【可能是 bug / P1】收起态提示条鼠标点不开。** `.qb-dockbar` 只有 `onPointerDown={dragWindow}` 与 `onKeyDown`（Enter/Space），**没有 onClick**（`QuickBar.tsx:955-971`）；而 CSS 明确把它当可点元素处理：`.qb-dockbar:hover { background: …; }` 且 hover 时右端文案加下划线（`app.css:9573-9579`，注释「B4：折叠提示带可点」），`cursor: grab`。结果：鼠标用户看到下划线、点下去只有一次「几乎不动」的拖动，面板不展开——只能靠热键或键盘。
2. **【可能是 bug / P2】`quickbarAutoHide` 不落盘。** `setQuickbarAutoHide: (v) => set({ quickbarAutoHide: v })`（`fontStore.ts:5026`）没有 `persistPrefs`，`persistPrefs` 白名单（`:1419-1441`）与 `init` 读取（`:2390` 一带）也都没有它；默认值 `true`（`:2162`）。用户关掉「贴顶自动隐藏」后重启又变回开。
3. **【可能是设计选择 / 可能语义倒置】** `autoHide=true` 时显示 `Pin` 图标、`false` 时 `PinOff`（`QuickBar.tsx:1075`），`aria-pressed={autoHide}`。Pin 的通用语义是「固定住（不收起）」，与「自动隐藏开」相反；读屏用户听到的也是「自动隐藏，已按下」，容易误判。
4. **【可能是清理项 / P2】死 i18n 键 `card.licFree/Paid/Unknown`** 在 9 个语言包里都存在但零引用（见 B-035）。
5. **【可能是设计选择】`.app-frame` 的 `max-width: calc(100% - var(--frame-inset)*2)`（`app.css:62-63`）会把 `morph` 写入的行内宽度夹回视口**，所以「形变期间内容钉在目标尺寸」实际不生效（内容仍逐帧重排）。注释解释了为什么用 `max()` 保证铺满，但如果目标是「防重排」，需另想办法（如 `position: absolute; width: <pin>px` 不受父 max-width 约束）。
6. **【可能是设计选择】** Esc 清词只在焦点位于输入框时生效（`QuickBar.tsx:870-877` 的 `inField && query`）：用户点过某一行后再按 Esc 会直接退出速览而不是先清词，与 B-037 期望的「第一次只清空关键词」不一致（期望未写焦点前提）。
7. **【可能是 bug / P2】** `.qb-dockbar` 同时是拖动区与「可点」区，`cursor: grab` 与下划线 hover 暗示点击，实际只有拖动生效（同 §4-1，属同一处设计冲突）。

## 5. 用例本身的缺陷（供回写清单）

1. **A-019** 期望「速览分支不挂载 `<ResizeGrips`」，与 `App.tsx:1077` 和 B-007 相反 → 该期望直接写错。
2. **A-024** `staggerDelay(i)` 尾段实际是「封顶 560ms（增量 0）」（`springs.ts:29-31` `Math.min(index, 14) * 0.04`），不是「之后 0」；建议改为「前 14 项 i×40ms，第 15 项起恒 560ms」。
3. **A-018** 措辞「关窗路径先 `setBatchRunning(true)`」颠倒：置位在 `batchRunBegin()`（`fontStore.ts:1679-1685`），关窗路径只**读** `BATCH_RUNNING`（`lib.rs:4195-4201`）。
4. **B-012** 「`onPointerDown` 不 `preventDefault` 点击穿透」与源码不符（`useWindowDrag.ts:158` 明确 `e.preventDefault()`）；结论（不影响 click、拖到顶不最大化）仍成立，建议改为「`onPointerDown` 自行处理指针位移，不经过系统 drag-region」。
5. **B-016** 判定方式标「纯逻辑单测」，但 dock 的 arm/延时/`autoHide` 逻辑没有可从 node 导入的纯函数（`lib/dockOpen.ts` 是侧栏面板 store，名字撞车极易误导）→ 建议改「运行期人工」，或先抽出 `dockDelay(state, event, now)` 再立用例。
6. **B-030 / B-033** 引用的 IPC `apply_font_in_app` 已被 `plugin_invoke`（「自动：」菜单项）取代；两条应合并改写并与插件套用能力的真机验收挂钩。
7. **B-035** 引用的 `card.licFree/Paid/Unknown` 零引用（实现用 `copyright.*`）。
8. **A-027** 两点偏差：①骨架屏降级规则在 `src/design/tokens.css:394-401`，不在 `app.css:81-94`；②`.scroll-hot` 的滚动条 thumb **没有任何 transition**（`app.css:8100-8132`），「粗细过渡降级」无对象可降（结论无害，但断言会落空）。
9. **行号普遍漂移**：A-013/A-014（准）、A-012（637-671→643-671）、A-021（1043-1047→1061-1065）、A-025（1051/1067→1069/1085）、A-026（QuickBar 231-233→241-243；FamilyCard 83-91→91 附近；DetailPanel 1150-1152→1154）、B-001/B-002（827/828→848/849；1001-1006→1022-1027）、B-003（7141→7140）、B-005（6247-6265→6246-6271）、B-014（966-978→`lib/dockHint.ts:56-58`）、B-024（1083-1087→1089-1100）、B-009（700-731→702-731）。建议用例里只保留「函数/选择器名」，不写行号。
