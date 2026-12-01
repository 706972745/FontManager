# 批次 C 复核报告（2.9.0 Round 2）
> 复核人：QA 复核员（批次 C）｜ 时间：2026-12-01 ｜ 基线：工作区 2.9.0（未提交）
> 范围：侧栏 + 顶栏 + 主区（`Sidebar.tsx` / `TopBar.tsx` / 网格·列表·样张三视图 / 选择条 / 对比 / 右键菜单 / 全局键盘）
> 说明：文档里的行号一律**重新定位**；凡「行号漂移但行为吻合」按 PASS 并在备注写新行号。

## 1. 结论汇总

| 用例数 | PASS | FAIL | 待人工 | UNVERIFIED |
|---|---|---|---|---|
| 135 | 118 | 10 | 7 | 0 |

- FAIL 10 条：其中 **8 条是用例口径已过时**（源码更严格/更合理，需回写用例），**2 条是真实产品小缺陷**（新建分组 / 新建快照取消后焦点不归还）。
- 待人工 7 条全部是「真 IPC 落盘 / 真剪贴板 / 真 toast 音效」类，沙箱内无法执行。
- ⚠️ 用例标题写「122 条」，实际表内 ID 为 **C-001 … C-135（135 条，无跳号、无重复）**。本报告按 135 条全覆盖。

## 2. 逐条结论

| ID | 结论 | 证据（file:line + 片段） | 备注 |
|---|---|---|---|
| C-001 | PASS | `Sidebar.tsx:587-599` `onClick={() => toggleSection("browse")}` + `aria-expanded={!collapsed.includes("browse")}`；`fontStore.ts:5240-5244` `toggleSection` 内 `persistPrefs(get)` | 持久化进 `prefs.collapsedSections`（`fontStore.ts:1416`） |
| C-002 | PASS | `Sidebar.tsx:79` `aria-current={active ? "page" : undefined}`；`:90` `onClick={() => setNav(nav)}`；`fontStore.ts:193-206` Nav 含 `library` | 全文件仅此一处写 `aria-current`，同一时刻只有一行成立 |
| C-003 | PASS | `Sidebar.tsx:424` `const familyCount = wholeCountsKnown ? familiesFor(fonts, tags).size : null`；`seedOverrides.ts:83-87` `null→"…" / number→String` | 三态齐备；用例写的 `Sidebar.tsx:44-50` 已漂移到注释 43-50 + 逻辑 424/73 |
| C-004 | PASS | `Sidebar.tsx:610-616` `nav={{kind:"favorites"}}`；`fontStore.ts:6008-6010` `out.filter((f)=>s.favorites.includes(f.name))` | — |
| C-005 | PASS | `Sidebar.tsx:617-623`；`fontStore.ts:6011-6013` `lastImported.includes` | — |
| C-006 | PASS | `fontStore.ts:6014-6016` `(f.active \|\| f.partial) && !sessionActivated.includes(...)` | 部分启用（`partial`）确实进结果 |
| C-007 | PASS | `fontStore.ts:6017-6019`；`persistPrefs` (`:1400-1431`) 字段表**不含** `sessionActivated` | 退出即空成立 |
| C-008 | PASS | `fontStore.ts:6020-6022` `out.filter((f) => !f.active)`；`Sidebar.tsx:435-437` `deactivatedCount` 受 `wholeCountsKnown` 门控 | 扫描未完成时计数为 `…`，不展示确定值 |
| C-009 | FAIL | `fontStore.ts:5900-5902` `isSystemFamily = f.faces.some(source==="system")`；`fontStore.ts:5724` `fam.deactivatable \|\|= f.deactivatable`；`FamilyCard.tsx:343-355` 仅 `deactivatable` 为假才画锁 | **[用例]** 「所有开关禁用」字面不成立：系统目录与库内副本并存的族（Arial / Book Antiqua 等，源码注释点明 166 个）仍是 `deactivatable=true`，系统视图里会渲染**可用**开关。行为本身合理（那份库内副本确实能停），建议用例改成「系统独有族」。 |
| C-010 | PASS | `Sidebar.tsx:87-88` `data-hint={hint} / data-hint-text={compact ? label : undefined}`；`hint.sideLibrary` `:607`、`hint.sideActivated` `:629`、`hint.sideDeactivated` `:644`、`hint.sideSystem` `:652` | 仅这 4 行带 hint（收藏/最近/会话/回收站/关于无），与用例「如…」举例一致；`data-hint` 不绑事件，不抢点击 |
| C-011 | PASS | `Sidebar.tsx:108-113` `<motion.span layoutId="nav-pill" layout="position" transition={spring}/>`；`App.tsx:1085` `<MotionConfig reducedMotion={motionPref==="reduced"?"always":"user"}>` | reducedMotion 会关掉 transform/layout 动画 → 立即到位 |
| C-012 | PASS | `app.css:202-212` `.app-shell.shell-specimen .sidebar { width: 62px }` + `.nav-label/.nav-count{display:none}`；`App.tsx:1105` `className={... "app-shell shell-specimen"}`；`App.tsx:1125` `{viewMode !== "specimen" && <DetailPanel />}` | 用例 `App.tsx:1106` 已漂移到 1125 |
| C-013 | PASS | `Sidebar.tsx:661-671` `toggleSection("snapshots")` + `aria-expanded`；`fontStore.ts:5241-5243` | — |
| C-014 | PASS | `Sidebar.tsx:672-695` `openContextMenu(e,[{side.importOnly},{side.importSwitch},{side.importMerge}])` | 由 `ContextMenuHost`（App:1138）渲染 |
| C-015 | PASS | `Sidebar.tsx:562-573` `importSnapshotsFlow("none")` → `importSnapshots(src, mode)` | 模式字面与用例一致 |
| C-016 | PASS | 同上 `("switch")` | — |
| C-017 | PASS | 同上 `("merge")` | — |
| C-018 | PASS | `Sidebar.tsx:702-709` `onClick={() => setCreatingSnapshot(true)}`；`Sidebar.tsx:173` `useEffect(() => ref.current?.focus(), [])`；`:197` placeholder `side.snapshotPlaceholder` | — |
| C-019 | 待人工 | `Sidebar.tsx:175-178` `void createSnapshot(name)`（→ `save_snapshot`） | 人要看：真窗口输入名字回车后，`state.json`/后端快照表是否新增、行尾计数是否 = `entries.length`、输入框是否收起 |
| C-020 | FAIL | `Sidebar.tsx:713-720` `onDone={() => { setCreatingSnapshot(false); ... }}`；`NewSnapshotInput` 内只有 `ref.current?.focus()`（进入），**无任何回焦** | **[产品]** P2：Esc / 失焦取消后焦点落回 `body`，不回到右上角「新建」按钮（`sidebar-add`）。其余子句（不落盘、不出现新行）成立 |
| C-021 | FAIL | `Sidebar.tsx:457` `snapshotLimitReached = snapshotNames.length >= SNAPSHOT_LIMIT`；`:701-704` `data-hint-text={...t("toast.snapshotLimitReached")} disabled={snapshotLimitReached}` | **[用例]** 现状是「按钮 disabled + 悬停气泡说明」，**没有 toast**。用例写着「而是 toast 上限提示」，与实现不符（`fontStore.ts:15 SNAPSHOT_LIMIT = 5` 一致）。建议回写为气泡口径 |
| C-022 | PASS | `Sidebar.tsx:83-86` `data-nav-kind={nav.kind}` `data-nav-name={...nav.name}`；`:733-737` `nav={{kind:"snapshot",name}}` | 全局 Delete 靠 `closest("[data-nav-kind]")` 定位（`App.tsx:1014-1018`） |
| C-023 | PASS | `Sidebar.tsx:741-769`：`menu.applySwitch`→`menu.applyMerge`→`menu.rename`→`menu.exportSnapshot`→`menu.clearSnapshot`→sep→`menu.deleteSnapshot` | 6 项、顺序与用例逐字一致 |
| C-024 | PASS | `Sidebar.tsx:756-760` `action: () => requestClearSnapshot(name)`；`confirmDestructive.clear` 在 9 个语言包均存在 | 取消后内容不变（pendingDestructive 仅登记） |
| C-025 | FAIL | `Sidebar.tsx:762-767` `action: () => requestDeleteSnapshot(name)`；`fontStore.ts:4154` `pendingDestructive: { kind: "snapshotDelete", ... }` | **[用例]** 用例要求「直接 `deleteSnapshot`（无确认框）」。2.9.0 已按 L-01 统一走确认入口（与 C-024 同口径），现状**有**确认框。行为正确，用例需回写 |
| C-026 | PASS | `Sidebar.tsx:773-777` `{snapshotNames.length===0 && !creatingSnapshot && <button className="sidebar-hint" onClick={() => setCreatingSnapshot(true)}>{t("side.firstSnapshot")}</button>}` | 是可点按钮，非纯文本 |
| C-027 | PASS | `Sidebar.tsx:793-806` `onClick={toggleCollPin}` `onKeyDown` Enter/Space；`:379` `const collShowingPinned = collPinned` | 选中分组不再自动撑开（注释 `:378`） |
| C-028 | PASS | `Sidebar.tsx:816-828` `onClick={(e)=>{e.stopPropagation(); setNav({kind:"library"})}}` `aria-label={translate("tag.filterClear")}` | — |
| C-029 | PASS | `Sidebar.tsx:447-450` `!collNeedle \|\| n.toLowerCase().includes(collNeedle)`；`:849-850` `onFocus/onBlur → setCollFocusHold`；`:380-386` `collOpen` 含 `collFocusHold`；`:846` aria-label `side.collectionSearch` | — |
| C-030 | PASS | `Sidebar.tsx:334` `COLL_PIN_KEY="zfm.collections.pinned"`；`:404-405` `localStorage.setItem(...)`；`:855` `aria-pressed={collShowingPinned}`；`:859` `tag.pin / tag.pinned` | — |
| C-031 | PASS | `Sidebar.tsx:861-872` `onClick={() => { setCreating(true); setCollQ(""); }}` `aria-label={t("side.newCollection")}` | 清空过滤词成立 |
| C-032 | 待人工 | `Sidebar.tsx:137-140` → `createCollection(name)` | 人要看：落盘 `set_collection`、重名 toast `toast.collectionExists`、不产生重复行 |
| C-033 | FAIL | `Sidebar.tsx:878-882` `onDone={() => { setCreating(false); ... }}`（`NewCollectionInput` 同样无回焦） | **[产品]** P2：Esc 退出后焦点不归还触发按钮（与 C-020 同因）。不落盘、退出新建态成立 |
| C-034 | PASS | `Sidebar.tsx:896-921` `onClick` + `onKeyDown`(Enter/Space) → `setNav({kind:"collection",name})`；`:906` `whileTap={{scale:0.985, transition:springSnappy}}` 与 `TagDock.tsx:442` 逐字一致 | — |
| C-035 | PASS | `Sidebar.tsx:917-919` `else if (e.key === "F2") { e.preventDefault(); setRenaming(name); }` | 行内重命名，非全局 |
| C-036 | PASS | `Sidebar.tsx:502-546`：rename→sep→`coll.applySwitch`(`disabled: applying`)→`snap.applyMerge`(`disabled: applying`)→sep→`menu.snapshotFromCollection`→submenu `menu.snapshots`→`menu.exportFontList`→sep→`menu.deleteCollection` | 7 个动作项，顺序与用例一致；跑批禁用靠 `applyBusy` |
| C-037 | PASS | `Sidebar.tsx:923-929` `onMouseDown={e => { if (e.button===2) setCollMenuHold(true) }}` + `onContextMenu`；`:345-348` 菜单关闭后才解除 | 右键按下即钉住，行不消失 |
| C-038 | 待人工 | `Sidebar.tsx:889-891` → `renameCollection(name, next)` | 人要看：`rename_collection` 回包、撞名合并口径、`side.renameAria` 读屏文案 |
| C-039 | PASS | `Sidebar.tsx:228-232` `if (e.key==="Escape") onCancel()`；`:893` `onCancel={() => setRenaming(null)}` | 卸载不触发 onBlur，名字不变 |
| C-040 | PASS | `Sidebar.tsx:943-948` `collectionNames.length===0 ? t("side.firstCollection") : translate("side.noCollectionMatch",{q})`，容器是 `<div className="tag-dock-empty">` | 纯文本、无 onClick |
| C-041 | PASS | `Sidebar.tsx:962-969` `{onlineEnabled && <NavRow nav={{kind:"online"}} .../>}`；`onlineEnabled = s.settings.onlineFontsEnabled`（`:302`） | — |
| C-042 | 待人工 | `Sidebar.tsx:970-976` `nav={{kind:"trash"}}`；`App.tsx:427` `if (nav.kind === "trash") return <TrashView />`；`App.tsx:250-252 familyNav()` 排除 trash | 人要看：进入即 `list_trash` IPC、顶栏动作区（`FilterMenu`/`SortMenu`）对字库确实无效 |
| C-043 | PASS | `Sidebar.tsx:977-982` `nav={{kind:"about"}}`；`App.tsx:428` `AboutView`；`App.tsx:1111` `{nav.kind !== "online" && nav.kind !== "about" && <TopBar />}` | 用例 `App.tsx:1090-1092` 已漂移到 1108-1111 |
| C-044 | PASS | `Sidebar.tsx:984-996` `onClick={() => useFontStore.getState().setHelpOpen(true)}`；`:996` `<kbd className="kbd nav-kbd">?</kbd>`；`:995` 文本 `t("side.shortcuts")` | 备注：按钮**无** `aria-label` 属性，可访问名由 `side.shortcuts` 文本提供（同一词条），语义等价 |
| C-045 | PASS | `TopBar.tsx:910-915` `setSearchText(e.target.value)`（跟手）；`:839-845` `setTimeout(() => setSearch(searchText), 125)`；`:952-960` 清除立即 `setSearch("")` | 两个不同时机写入口确实存在（防抖 / 立即） |
| C-046 | PASS | `TopBar.tsx:829-838` `useEffect(..., [search])` → `setSearchText(search)`；例外只在 `pickedRef` 那一次「只显示不筛选」 | 命令面板改 `search` 会回填 |
| C-047 | PASS | `TopBar.tsx:942` `{searchFocus && searchText.trim().length > 0 && <SearchSuggest .../>}`；`:925-931` `onBlur` 内 `setTimeout(..., 120)` 且焦点在 `.suggest-list` 内则跳过 | 用例 `941-951` 已漂移到 925-951 |
| C-048 | PASS | `TopBar.tsx:952-965` `{searchText.length > 0 && <button className="search-clear" onClick={() => { pickedRef.current=null; setSearchText(""); setSearch(""); }}>` | 退出「只显示不筛选」成立 |
| C-049 | PASS | `SearchSuggest.tsx:153-211` 五类（plugin/tag/collection/snapshot/family）；`TopBar.tsx:865-881` plugin→`openPluginSettings`、family→`jumpToFamily`、其余→`setNav` | — |
| C-050 | PASS | `SearchSuggest.tsx:254-260` `onMouseDown={(e)=>{ if (e.button!==0) return; e.preventDefault(); onPick(it); }}` | 用例 `240-255` 已漂移到 254-260 |
| C-051 | PASS | `SearchSuggest.tsx:267-269` `onClick={(e) => { if (e.detail === 0) onPick(it); }}` | 键盘合成的 click `detail===0` |
| C-052 | PASS | `fontStore.ts:4960-4963` `setSampleText` → `persistPrefs`；消费点 `FamilyCard.tsx:81`、`SpecimenView.tsx:100`、`DetailPanel.tsx:1141/1234` | 三处同步成立 |
| C-053 | PASS | `TopBar.tsx:775-793` `sampleFace` 取 Regular/含拉丁字面；`:977` `style={sampleFont ? { fontFamily: sampleFont } : undefined}` | 不是界面字体 |
| C-054 | PASS | `TopBar.tsx:982` `{viewMode !== "list" && (<div className="topbar-size" ...>)}` | 列表视图下整块不渲染 |
| C-055 | PASS | `fontStore.ts:129` `SIZES=[8,14,18,24,32,48,64,96]`；`:163` `MIN_PREVIEW_SIZE_INDEX = 3`；`TopBar.tsx:890-892` `minSizeIndex = inSpecimen ? 0 : MIN_PREVIEW_SIZE_INDEX` | 网格最左 24px、样张可到 8px |
| C-056 | PASS | `TopBar.tsx:984-998` `type="range"` + `aria-label={t("top.sizeAria")}` + `aria-valuetext={`${SIZES[shownSizeIndex]}px`}` | 备注：无显式 `role="slider"`，由 `input[type=range]` 提供隐式 role=slider；↑↓ 由原生 range 提供 |
| C-057 | PASS | `TopBar.tsx:372-380` `aria-label={t("filter.aria")}`、`aria-expanded={open}`、`{activeCount > 0 && <span className="filter-count">}`；`:360` `activeFilterCount(s, membership)` | 角标 0 不渲染 |
| C-058 | PASS | `usePopoverMenu.ts:30-33` `acquireOverlay(id)` / cleanup `releaseOverlay`；`App.tsx:231-247 topLayerOpen()` 含 `overlayOpen()` | 排序/筛选两个菜单都走这个 hook（`TopBar.tsx:93`、`:269`） |
| C-059 | PASS | `TopBar.tsx:409-414` `<button className="rating-any" onClick={() => setRatingFilter(0)}>` | — |
| C-060 | PASS | `TopBar.tsx:416-428` `onClick={() => setRatingFilter(ratingFilter === n ? 0 : n)}` | 同值归零、异值改档 |
| C-061 | PASS | `TopBar.tsx:437-449` `{membership && (<li>…t("side.favorites")…)}`；`TopBar.tsx:1003` 主界面 `<FilterMenu />` 不传 membership | 完整界面无「收藏」项 |
| C-062 | PASS | `TopBar.tsx:648-718` `<ul className="filter-submenu" role="menu" style={{top:sub.top,left:sub.left}}>` 渲染在 `.sort-menu` **之外**；`:338` `setTimeout(tick, 240)`；`:329-334` 到点 `matches(":hover")` 复查 | 子面板 `position: fixed`（app.css 另行定义），不被菜单 `overflow:auto` 裁切 |
| C-063 | PASS | `TopBar.tsx:661-662` `onClick={() => toggleTagFilter(tagName)}`；`:675` 每项计数；角标 `activeFilterCount` 里 `s.tagFilter.length`（`fontStore.ts:5880`） | 连点两项 → 角标 +2 |
| C-064 | PASS | `TopBar.tsx:462-472` `{collectionNames.length > 0 && <FilterSubTrigger ... />}`；`:687` `toggleCollectionFilter(name)` | 无分组不渲染 |
| C-065 | PASS | `TopBar.tsx:474-484` `{snapshots.length > 0 && ...}`；`:706` `toggleSnapshotFilter(snap.name)` | 无快照不渲染 |
| C-066 | FAIL | `TopBar.tsx:498` `onClick={() => (src === "all" ? setShowFilter("all") : setSourceFilter(src))}`；`fontStore.ts:5211-5213` `setSourceFilter: (v) => { set({ sourceFilter: v }); }` | **[用例]** 「三项互斥」成立（单值字段），但「点任一项会清空其它所有条件」**只对「全部」成立**：「系统 / 用户」只改这一项，评分/标签等条件保留（与 C-077「多条件为与」一致）。用例引用的 `fontStore.ts:4980-4999` 已是 `setSampleText`，行号完全失效 |
| C-067 | FAIL | `TopBar.tsx:86` `COPYRIGHT_FILTERS = [...,"paid",...]`；`:510-522` `onClick={() => toggleLicenseFilter(c)}`（**无禁用分支**）；`fontStore.ts:5097-5100` 直接 toggle | **[用例]** 「paid 项存在但新值不可再选（仅存量兼容）」不成立：paid 与其它四项完全等价可勾选/取消。多选并存本身成立 |
| C-068 | PASS | `TopBar.tsx:161-175` 11 项且 `han`/`kana` 分开；`fontStore.ts:5802-5803` `every(sc => f.scripts.includes(sc))` | 只有假名的日文字无 `han` → 被排除 |
| C-069 | PASS | `TopBar.tsx:81` 四项；`:544-556` `toggleFormat`；`fontStore.ts:5805-5806` `formats.some(...)` | 多选成立 |
| C-070 | PASS | `TopBar.tsx:83` 六项 swsh/salt/dlig/smcp/onum/frac；`fontStore.ts:5808-5809` `every(tag => f.features.includes(tag))` | 备注：`f.features` 来自扫描（后端 `get_features`），本轮未做前后端对照 |
| C-071 | PASS | `fontStore.ts:5214-5239` `setCharFilter` → `ipc.fontsWithChar(paths, cp)` → `charMatches`；`TopBar.tsx:593` `U+${...padStart(4,"0")}` | — |
| C-072 | PASS | `TopBar.tsx:590-594` `charSearching ? t("filter.containsCharSearching") : charFilter ? \`U+…\` : t("filter.containsCharHint")` | 三态，无空字符串 |
| C-073 | PASS | `TopBar.tsx:596-604` `{charFilter && <button aria-label={t("filter.containsCharClear")} onClick={() => setCharFilter("")}>}` | — |
| C-074 | PASS | `TopBar.tsx:607-618` `onClick={() => setShowFilter("variable")}`；`fontStore.ts:5081-5096` 先 `resetFilters()` 再置位 | 清空其它条件成立 |
| C-075 | PASS | `TopBar.tsx:619-630` `setShowFilter("toggleable")`；`fontStore.ts:5827-5828` `filter(f => f.deactivatable)` | — |
| C-076 | PASS | `TopBar.tsx:631-642` `setShowFilter("incomplete")`；`fontStore.ts:5830-5831` `filter(f => f.incomplete)` | — |
| C-077 | PASS | `fontStore.ts:5801-5845` 各维度顺序 `filter`（与）；`:5938` 起始 `let out = applyFamilyFilters(families, s)`；`:6026-6033` 文本搜索再 `filter`（与）；char 与文本可叠加 | 空条件集合 = 返回全量（每个 `if` 都要求非空） |
| C-078 | PASS | `TopBar.tsx:93` `usePopoverMenu("sort-menu")`；`:107` 按钮文案 `t(SORT_KEYS[sort])`；`:128` `onKeyDown={listboxKeys}` | 打开期间登记 overlay（同 C-058） |
| C-079 | PASS | `TopBar.tsx:70` `SORT_MODES=["name","styles","size","glyphs","added","activated"]`；`:140-143` `setSort(mode); close();`；`fontStore.ts:5749-5775 sortFamilies` | 6 项、点后立即关闭、顺序重排成立 |
| C-080 | PASS | `usePopoverMenu.ts:57-64` 打开时优先聚焦 `[role='option'][aria-selected='true']`；`TopBar.tsx:50-68 listboxKeys` ↑↓/Home/End；`:140-143` Enter（button 默认）执行并 close | 初始焦点 = 当前项 |
| C-081 | PASS | `TopBar.tsx:729` `armed = selection.length >= 2`；`:741-744` `if (armed) openCompare(selection); else setComparePicking(!picking)`；`:749-755` 文案 `compare.buttonCount / compare.picking / compare.button` | 三态齐全 |
| C-082 | PASS | `TopBar.tsx:1011-1027` `role="tablist"` + `onKeyDown` ←/→ → `setViewMode(next)` + focus；`:1051-1054` `role="tab"`、`tabIndex={viewMode===mode?0:-1}`、`aria-selected` | roving tabindex 成立（三个 tab 同一 tablist） |
| C-083 | PASS | `TopBar.tsx:1042-1046` `<span className="view-pill" style={{"--i": VIEW_MODES.indexOf(viewMode)}}/>`；`app.css:1066-1084` `transform: translateX(calc(var(--i,0) * (100% + 2px)))` | 不用 layoutId |
| C-084 | PASS | `app.css:202`（62px 图标条）+ `App.tsx:1125`（无 DetailPanel）+ `TopBar.tsx:890-891`（样张 min=0）+ `App.tsx:1111`（样张仍渲染 TopBar） | 四条副作用齐备 |
| C-085 | PASS | `FamilyCard.tsx:218-221` `tabIndex={0} role="button" aria-label={family.name} aria-pressed={selected}`；`:247` `animate={{opacity: family.active ? 1 : 0.94}}`；无 `scale` | 用例 `241-258` 已漂移到 241-258 内仍成立 |
| C-086 | PASS | `FamilyCard.tsx:229-230` `mode = ctrl/meta ? "toggle" : shift ? "range" : "single"` → `selectWith(name, "single", visibleOrder)` | 单选覆盖旧选择（store `selectWith` 单值语义） |
| C-087 | PASS | 同上；`:229` 修饰键分流；整卡 `onClick` 内**无**剪贴板调用 | Ctrl=toggle、Shift=range、不写剪贴板 |
| C-088 | PASS | `FamilyCard.tsx:225-228` `if (st.comparePicking) { st.togglePick(family.name); return; }` | 不触碰 `selected` 单选语义 |
| C-089 | PASS | `FamilyCard.tsx:273` `{scope.total > 1 && (...)}`；`:277` `aria-label={t(expanded ? "card.collapseStyles" : "card.expandStyles")}`；`:275` `data-hint={partial ? "hint.partialStyles" : "hint.expandStyles"}` | 角标随收窄/部分启用变化（`styleScopeLabel`） |
| C-090 | PASS | `FamilyCard.tsx:280-284` `onPointerDown={(e)=>e.stopPropagation()}` + `onClick={(e)=>{e.stopPropagation(); setExpanded(v=>!v)}}`；`:278` `aria-expanded` | — |
| C-091 | PASS | `FamilyCard.tsx:89-91` `noMotion = systemReduce \|\| motionPref === "reduced"`；`:486` `<FaceListExpansion noMotion={noMotion}>` | 直给终态；关闭减少动效时有过渡 |
| C-092 | PASS | `FamilyCard.tsx:311-316` `<span className={\`lic-chip lic-${licCls}\`} data-hint-text={licTitle}>`（无 button/role）；`lib/license.ts:377-399` 手动 override 先判（`manualCls==="paid" ? copyright.paidBadge : …`） | 不可点、手动优先 |
| C-093 | PASS | `FamilyCard.tsx:317-335` 活跃 `conflict-badge` / 休眠 `conflict-badge conflict-badge-dormant`，`aria-label={t("card.conflict")}` / `t("card.conflictResolved")` | 备注：`:320`/`:329` 有**空行残留**，`data-hint-text` 被删空 → 只剩 aria-label 提示。圆点样式由 `.conflict-badge(-dormant)` 区分 |
| C-094 | PASS | `StarRating.tsx:133-140` `const undo = favorite && rating > 0;` → `toggleFavorite` + `setRating(family, undo ? 0 : 1)` | 一步到位给 1 星 |
| C-095 | PASS | 同上 `undo` 分支 `setRating(family, 0)` + `toggleFavorite` | 取消收藏同时清评分 |
| C-096 | FAIL | `StarRating.tsx:161` `role="radiogroup"`；`:177` `role="radio"`（5 项） | **[用例]** 用例要求每项 `role="menuitemradio"`。2.9.0 明确改成 radiogroup/radio（源码注释即标注 C-096：「语义上是单选组」），`aria-label` 仍取 `card.ratingStar` ✓。行为（未收藏先收藏再 `setRating(3)`）成立，仅 role 词表不符 → 回写用例 |
| C-097 | PASS | `StarRating.tsx:199-212` `{rating > 0 && <button className="rating-pop-clear" onClick={() => setRating(family, 0)}>`；`fontStore.ts:5102-5111` valid=false 时 `delete next[family]` | 保留收藏（不动 `favorites`） |
| C-098 | PASS | `StarRating.tsx:25-26` `OPEN_DELAY=110` / `CLOSE_DELAY=220`；`:111` `onMouseEnter={() => show(OPEN_DELAY)}`；`:81-88 hide`；`:152-218` `createPortal(..., document.body)` | 用例里「50ms/110ms」的 50ms 是旧值，判据取 110ms |
| C-099 | PASS | `PillToggle.tsx:16-26` `role="switch" aria-checked={isMixed ? "mixed" : on}`；`FamilyCard.tsx:343-355` `deactivatable ? PillToggle : card-os-lock` | 系统族无开关、显示 `card.osManaged` |
| C-100 | PASS | `PillToggle.tsx:44-51` `style={{ "--pill-sx": pressed ? 1.25 : 1, "--pill-origin": on ? "100%" : "0%" }}`，按钮本体无 `whileTap` | 只滑块 scaleX，热区不缩 |
| C-101 | PASS | `MemberChip.tsx:48-58` `<span className="member-chip …">`（无 onClick）；`FamilyCard.tsx:359` `.card-members onClick={e=>e.stopPropagation()}`；`:360-365` 传 `badge`（短名/序号）；气泡 `card.inSnapshot/inCollection` | 不可点、全名走气泡 |
| C-102 | PASS | `FamilyCard.tsx:388` `<AnimatePresence mode="popLayout">`；五分支 `:391` noscript(`card.noScript` via ScriptChip) / `:403` thumb / `:415` real / `:437` failed(`card.noPreview`) / `:453` pending | 占位分支存在；popLayout 满足「当帧进入」 |
| C-103 | 待人工 | `FaceLine.tsx:110-113` `copyText(faceFullName(...), t("copy.faceName")); markCopied();` | 人要看：真剪贴板内容 = 族名+Bold、toast 与 tick 音、就地「已复制」1500ms |
| C-104 | PASS | `FaceLine.tsx:203-205` `onKeyDown={(e)=>{ if (e.key === "Enter" \|\| e.key === " ") e.stopPropagation(); }}` | 只吞 Enter/Space，其它键放行（注释 `:189-192` 明确不许无差别拦截） |
| C-105 | 待人工 | `FaceLine.tsx:136-142` `isOwnActionTarget`(button/a/input/select/textarea) → `stopPropagation(); copyFaceName()` | 人要看：点行内空白真复制、点眼睛/胶囊不复制 |
| C-106 | PASS | `FaceLine.tsx:250-258` `disabled={!toggleable}`（`canToggleFace`，`menus.tsx:359-370`）`onClick={() => void setFaceActive(face.id, !face.active)}`；`setFaceActive` → `setFontFileActive` → `set_fonts_active`；`:254` `data-hint={face.active ? "hint.faceToggleOn" : "hint.faceToggleOff"}` | 备注：`aria-label` 用的是 `menu.activate/menu.deactivate`（`:252`），`hint.faceToggle*` 落在 `data-hint`。两个词条都在 9 语言包里，语义等价，仅属性错位 |
| C-107 | PASS | `FaceLine.tsx:164-168` `onContextMenu={(e)=>{e.preventDefault();e.stopPropagation();openContextMenu(e, buildFaceMenu(family, face))}}`；`menus.tsx:372-512` 8 个动作项（启用/停用、分组▸、快照▸、Adobe、复制全名、复制 PS 名、复制路径、资源管理器） | 备注：`menu.faceActions` 实际只用于**详情面板**那颗按钮（`DetailPanel.tsx:127-128`），字重行右键入口没有这句文案 |
| C-108 | PASS | `ScriptChip.tsx:35-39` `card.noScript` / `card.partialScript`；`FaceLine.tsx:221-225` `{face.incomplete && <span className="card-broken">{t("card.brokenFace")}</span>}` | 三态纯文本、不可点 |
| C-109 | PASS | `lib/faceContainers.ts:58/78/85` 序号由 `sortContainers(...)` 生成；`FaceLine.tsx:229-245` 只渲染 `String(c.index)`，真名进 `card.inSnapshotIndex/inCollectionIndex` | 与侧栏同源（`Sidebar.tsx:444/451` 同样调 `sortContainers`） |
| C-110 | PASS | `FontList.tsx:77-83` 5 列 `list.family/styles/format/size/active`，**纯 `<span>` 无 onClick**；`app.css:8319-8350` 表头与行共用同一套列宽 + `.list-header .col-styles/.col-format/.col-size{text-align:right}`（2.9.0 右对齐修复在位） | 表头不可点、对齐一致 |
| C-111 | PASS | `FontList.tsx:150-163` `role="button" aria-pressed={selected}` + inline `height: 40`；`:44-50` `useVirtualizer({ overscan: 20 })` 只渲 `getVirtualItems()` | 备注：`app.css:8380` 的 `height: 32px` 被内联 40 覆盖，属死规则（见 §4） |
| C-112 | PASS | `FontList.tsx:164-171` `comparePicking → togglePick`；`ctrlKey\|\|metaKey ? "toggle" : shiftKey ? "range" : "single"` | 三视图一致 |
| C-113 | PASS | `FontList.tsx:172-183` `if (e.key === "Enter") { …; if (st.comparePicking) st.togglePick(...) else handlePick("single") }` | — |
| C-114 | FAIL | `FontList.tsx:184-194` `// 现在行内只在**挑字模式**（对比）下消费它，其余一律放行给 App 的全局 Space`；`if (!st.comparePicking) return;` | **[用例]** 用例要求「选中该行并 `stopPropagation`（按现状断言）」。2.9.0 已按 L-10/X-010 把 Space 对齐成「启停字体」（全局分支 `App.tsx:934-943`），行内不再消费。行为是本次修复目标，用例需按新语义回写 |
| C-115 | PASS | `FontList.tsx:215-233` `PillToggle onChange={(on)=>void setFamilyActive(fam.name,on)}`；`deactivatable ? 开关 : card-os-lock` | — |
| C-116 | PASS | `FontList.tsx:195` `onContextMenu={(e)=>openContextMenu(e, buildFamilyMenu(fam))}`；`ContextMenu.tsx:490-499` `x=Math.max(8,Math.min(x, innerWidth-w-8))`、y 同理 + 高度变化后重新 clamp | 不越出视口 |
| C-117 | PASS | `FontList.tsx:199-208` `<span className="row-members">` 内 `<MemberChip>`（纯 span，无 onClick），`card.inSnapshot/inCollection` | 不可点 |
| C-118 | 待人工 | `SpecimenView.tsx:207-217` `selectWith(...); if (mode === "single") copyName();` | 人要看：真剪贴板写入族名 + 「已复制」1.5s + toast |
| C-119 | PASS | `SpecimenView.tsx:213-216` 注释与判据 `if (mode === "single") copyName();` → Ctrl/Shift 不复制 | — |
| C-120 | PASS | `SpecimenView.tsx:197` `singleWeight = stylesCount <= 1`；`:289` `aria-disabled={singleWeight \|\| undefined}`；`:291` `onClick={singleWeight ? undefined : pickWeight}`；`:295` 单字重不画箭头 | 用 `aria-disabled` 而非 `disabled`（注释 `:190-196` 与用例一致） |
| C-121 | PASS | `SpecimenView.tsx:44` `FACE_STORE_KEY="zfm.specimen.faces"`；`:180-182` `setFaceId(face.id); rememberFace(family.name, face.id)`；`:177` 菜单 label 与按钮同用 `faceStyleLabel`（两者都 trim） | — |
| C-122 | PASS | `SpecimenView.tsx:257-263` 星标同 `StarRating`；`:264-270` `PillToggle onChange=setFamilyActive`；`:272-280` 系统族 `card-os-lock` + `card.osManagedShort`；`:225` 右键 `buildFamilyMenu` | 系统族无开关 |
| C-123 | PASS | `SpecimenView.tsx:403-407` `rowsSpan=h-14; loRow=ceil(rowsSpan/4); rowHeight=max(152,min(loRow, max(hiRow,152)))`（与字号无关）；`:432-445` `useLayoutEffect` 按比例补偿 `scrollTop` | 行高公式取 `loRow` ≈ 视口/4 |
| C-124 | FAIL | `App.tsx:183-193` `action = searching ? {clearSearch} : anyFilter \|\| inScopeView ? {clearFilters} : null`；`:212-216` 只渲染**这一个**按钮 | **[用例]** 用例要求「导入文件夹 / 重扫 / 打开设置等按钮组」。现状刻意只给一个「按下去真能结束空态」的按钮，无导入/重扫/设置入口（理由见 `:168-179` 注释）。无死按钮这一点成立，但「按钮组」不存在 → 回写用例 |
| C-125 | PASS | `App.tsx:86-87` `Array.from({length:6})` + `animationDelay: ${i * 0.08}s`；`tokens.css:369-401` `.skeleton` + `::after` shimmer，且有 `@media (prefers-reduced-motion: reduce)` 与 `:root[data-motion="reduced"]` 双通道 | 6 片 + 0.08s + 双通道齐备 |
| C-126 | PASS | `App.tsx:934-943` `if (e.key === " " && !inField && !spaceTakenByTarget) { if (!familyNav(st.nav)) return; … void st.setFamilyActive(fam.name, !fam.active) }`；`:851` `spaceTakenByTarget = closest("button, a[href], select, [contenteditable='true']")` | 让路与视图门控都在 |
| C-127 | PASS | `App.tsx:907-916` `(ctrl\|\|meta)+a`；`if (st.compare \|\| st.settingsOpen \|\| st.helpOpen \|\| st.paletteOpen) return;` `if (st.phase !== "ready") return;` 后 `st.selectAll()` | 全选可见项（`selectAll` 用 `visibleOrder`） |
| C-128 | PASS | `App.tsx:918-933` arrows 数组含 Home/End；`:923` `if (order.length === 0) return;`；`:926-932` Home→0 / End→len-1 / 其余 ±1 夹紧；`e.shiftKey ? "range" : "single"` | — |
| C-129 | PASS | `App.tsx:945-950` `C`：`!e.ctrlKey && !e.metaKey && !e.altKey && selection.length >= 2` → `openCompare`；`:952-957` `F`：同门控 → `toggleFavorite(selectedFamily)` | — |
| C-130 | PASS | `App.tsx:975-1009` `if (!familyNav(st.nav)) return;` → 有选中时：collection→`removeFamiliesFromCollection`、snapshot→`removeFamiliesFromSnapshot`、其余→`st.requestTrash(doomed)` | 回收站/关于/在线一律不碰字库 |
| C-131 | PASS | `App.tsx:994-1008` `if (!e.shiftKey && st.nav.kind === "collection")`（同 snapshot）→ 否则落到 `st.requestTrash(doomed)` | Shift 绕过视图语义；阈值与 `TrashConfirmDialog` 由 `requestTrash` 内部判定（`App.tsx:1140` 挂载） |
| C-132 | PASS | `App.tsx:1033-1047` `e.key === "ContextMenu" \|\| (e.key === "F10" && e.shiftKey)`；`if (inField \|\| … ) return;`；`openContextMenuAt(r.left + Math.min(r.width/2, 240), Math.min(r.top+40, innerHeight-80), buildFamilyMenu(fam))` | 卡片中部、输入框内不生效 |
| C-133 | PASS | `App.tsx:496` `useCtrlWheelZoom(wheelZoomBlocked)`；`useCtrlWheelZoom.ts:33` `e.preventDefault()`（按着 Ctrl 一律接管，吃掉 WebView2 整页缩放）、`:39-42` `if (skip?.()) return;`（`wheelZoomBlocked = topLayerOpen`）、`:56-62` 写 `setSpecimenSizeIndex/setSizeIndex` | 网格改 `sizeIndex`、样张改 `specimenSizeIndex` |
| C-134 | PASS | `App.tsx:869-878` `?`（`!inField`）开合 `helpOpen`；`:902-905` `/` → `getElementById("global-search").focus()`；`:886-901` 搜索框内 Esc：有词清空、无词 blur；其余位置 `setComparePicking(false)+select(null)` | — |
| C-135 | PASS | `App.tsx:517-542` 指针落在 `clientX >= r.right - 14` 且 `scrollHeight-clientHeight>2` 的容器上 → `classList.add("scroll-hot")`；`:538-542` 换目标即 `clearHot()`；`:545-552` `mouseleave`/`blur` 清；`app.css:8102-8130` 槽位 10px、thumb `border-width:2px` + `padding-box` → 视觉 6px | 只挂真能滚的容器 |

## 3. FAIL 明细

### C-009 系统字体视图里「所有开关禁用」不成立（混合来源族仍可启停）
- 期望：`nav={system}` 视图内所有启停开关为禁用 / 只显示锁标记。
- 实际：`isSystemFamily` 是 `some(source==="system")`，而族级 `deactivatable` 是 `||=`（任一库内字面可停即为真）。系统目录 + 库内副本并存的族（源码注释点名 Arial / Book Antiqua，共 166 个系统族里的一部分）在「系统字体」里仍渲染**可用** `PillToggle`。
- 证据：`fontStore.ts:5900-5902` `return f.faces.some((face) => face.source === "system");`；`fontStore.ts:5724` `fam.deactivatable ||= f.deactivatable;`；`FamilyCard.tsx:343` `family.deactivatable ? <PillToggle …/> : <span className="card-os-lock">`。
- 影响：P1（用例口径，非功能错误）。用户可见后果：系统视图里少数行能点开关，看起来与「系统字体动不了」的说法矛盾；实际是那份库内副本可停，行为合理。
- 建议修法（最小变更）：**改用例**为「系统独有族（全部字面 source=system）显示锁标记且无开关」。若要产品侧统一，则把 `familyDeactivatable` 改成「存在非 system 来源的可停字面」——不建议，会削弱能力。

### C-020 新建快照按 Esc 取消后焦点不归还
- 期望：`Esc` → 不落盘、不出现新行、**焦点回到触发按钮**。
- 实际：前两条成立，第三条不成立。`NewSnapshotInput` 只有进入时的 `focus()`，`onDone` 仅 `setCreatingSnapshot(false)`，卸载后 `document.activeElement === body`。
- 证据：`Sidebar.tsx:713-720` `onDone={() => { setCreatingSnapshot(false); useFontStore.setState({...}); }}`；`Sidebar.tsx:173` 只有 `useEffect(() => ref.current?.focus(), [])`。
- 影响：P2。键盘用户取消后必须重新 Tab 一串才能回到「新建」。
- 建议修法：`Sidebar` 里给右上角 `sidebar-add`（`Sidebar.tsx:696-709`）挂 ref，`onDone` 里 `ref.current?.focus({ preventScroll: true })`；`NewCollectionInput`/`RenameInput` 同理。

### C-021 快照上限的提示是气泡，不是 toast
- 期望：点「新建」不再进入新建态，而是 **toast** 上限提示。
- 实际：按钮直接 `disabled`，鼠标悬停出 `data-hint-text` 气泡（文案复用 `toast.snapshotLimitReached`）。
- 证据：`Sidebar.tsx:457` `snapshotLimitReached = snapshotNames.length >= SNAPSHOT_LIMIT;`；`:701-704` `data-hint-text={snapshotLimitReached ? t("toast.snapshotLimitReached") : undefined}` `disabled={snapshotLimitReached}`。
- 影响：P2（用例口径）。
- 建议修法：改用例为「入口直接锁死 + 悬停气泡说明上限」。若坚持要 toast，可把 `disabled` 换成 `aria-disabled` 并在 onClick 里 `toast.error`——但那会与「别再让人白点」的初衷相悖。

### C-025 删除快照现在有确认框
- 期望：右键「删除快照」直接 `deleteSnapshot`（无确认）。
- 实际：走 `requestDeleteSnapshot` → `pendingDestructive.kind="snapshotDelete"` → `DestructiveConfirmDialog`。
- 证据：`Sidebar.tsx:762-767` `action: () => requestDeleteSnapshot(name)`；`fontStore.ts:4154` `set({ pendingDestructive: { kind: "snapshotDelete", … } })`。
- 影响：P1（用例口径，属安全增强）。
- 建议修法：改用例（与 C-024「清空走确认」同口径），并在 X-001/X-009 里销案。

### C-033 新建分组按 Esc 取消后焦点不归还
- 期望：退出新建态、不落盘、**焦点归还**。
- 实际：同 C-020，`onDone` 无回焦。
- 证据：`Sidebar.tsx:878-882` `onDone={() => { setCreating(false); … }}`；触发点 `Sidebar.tsx:861-872` 无 ref。
- 影响：P2。
- 建议修法：同 C-020，给「新建分组」按钮挂 ref 并在 `onDone` 恢复焦点。

### C-066 「系统 / 用户」不会清空其它筛选条件
- 期望：来源三项互斥，点任一项**清空其它所有条件**；点「全部」= `setShowFilter("all")`。
- 实际：只有「全部」走 `setShowFilter("all")`（内部 `resetFilters()` 全清）；「系统 / 用户」走 `setSourceFilter(v)`，只改这一个字段，评分/标签/格式等全部保留。
- 证据：`TopBar.tsx:498` `onClick={() => (src === "all" ? setShowFilter("all") : setSourceFilter(src))}`；`fontStore.ts:5211-5213` `setSourceFilter: (v) => { set({ sourceFilter: v }); }`（无 reset）；对照 `fontStore.ts:5089` `get().resetFilters();`。
- 影响：P0（用例口径）。后果：用例若被当成验收标准，实现会被判错；而实现行为与 C-077「多条件是『与』」自洽，是对的。
- 建议修法：改用例为「三选一互斥；仅『全部』清空其它条件（与空态『清除筛选』同口径）」。用例里引用的 `fontStore.ts:4980-4999` 已指向 `setSampleText`，须一并改行号。

### C-067 版权筛选里 `paid` 可被新勾选
- 期望：`paid` 项存在但**新值不可再选**（仅存量兼容）。
- 实际：与其它四项完全等价，点击即 `toggleLicenseFilter("paid")`，无任何禁用/只读分支；勾选后按 `familyCopyrightClass === "paid"` 过滤（`license.ts:266`）。
- 证据：`TopBar.tsx:510-522` `onClick={() => toggleLicenseFilter(c)}`（无 `disabled`）；`fontStore.ts:5097-5100` 直接 toggle。
- 影响：P1（用例口径）。
- 建议修法：or 直接补用例为「5 项均可多选」；or 若产品真要不允许新选 paid，则 `TopBar.tsx:510-522` 加 `disabled={c === "paid" && !licenseFilter.includes(c)}` 并同步文案。**需产品拍板**，本轮按现状判 FAIL（与用例不符）。

### C-096 评分浮层的 role 是 radio 组，不是 menuitemradio
- 期望：浮层内 5 项 `role="menuitemradio"`。
- 实际：`role="radiogroup"` + 每项 `role="radio" aria-checked`。
- 证据：`StarRating.tsx:161` `role="radiogroup"`；`:177-179` `role="radio" aria-checked={n === rating} aria-label={t("card.ratingStar", …)}`。
- 影响：P1（用例口径）。radiogroup/radio 对「五选一星级」语义更准确。
- 建议修法：改用例；`aria-label` 那一半已成立。

### C-114 列表行不再消费 Space
- 期望：`Space` 选中该行并 `stopPropagation`（按现状断言）。
- 实际：行内只在挑字模式下消费 Space，其余放行给全局（全局把它当「启停字体」）。
- 证据：`FontList.tsx:184-194` 注释明写「现在行内只在**挑字模式**（对比）下消费它，其余一律放行给 App 的全局 Space」；`if (!st.comparePicking) return;`。
- 影响：P1（用例口径）。这是本轮 L-10/X-010 的修复目标，行为正确。
- 建议修法：改用例为「Space = 启停（与卡片视图一致），挑字模式下 = 选中/取消」。

### C-124 空态没有「引导按钮组」
- 期望：空态渲染导入文件夹/重扫/打开设置等按钮组，每个按钮都可执行、无死按钮。
- 实际：只有一个按钮，且仅在「有搜索词 / 有生效筛选 / 停在标签·分组·快照视图」时出现（清除搜索或清除筛选）；其余空态只有标题+说明。
- 证据：`App.tsx:183-193` `const action = searching ? {…clearSearch} : anyFilter || inScopeView ? {…clearFilters} : null;`；`:212-216` `{action && <button className="empty-action" onClick={action.run}>}`。
- 影响：P1（用例口径）。源码的设计约束（「按钮只在按下去真能结束空态时出现」）比用例更严。
- 建议修法：改用例为「至多一个主行动；判据 = `activeFilterCount>0` 或 scope 视图或搜索词；无行动时不渲染按钮」。若产品确实要「导入文件夹」入口，那是新需求，需另立条目。

## 4. 可疑但未列入用例的发现

1. **可能是 bug（P2）：搜索建议下拉没有 ↑/↓ 键盘导航。** `SearchSuggest.tsx` 全文件无 `onKeyDown`，条目靠 Tab 走到、Enter 提交（`:267-269`）。用户在顶栏按 ↑↓ 时期望在建议间移动，实际方向键被全局「换选中字族」吃掉（`App.tsx:918-933`）。修法：给 `.suggest-list` 加 `listboxKeys` 同类处理。
2. **可能是 bug（P2）：`.list-row` 行高双份定义、CSS 那份是死规则。** `FontList.tsx:161` 内联 `height: 40` 覆盖 `app.css:8380` 的 `height: 32px`；而 `.list-header`（`app.css:8319-8331`）仍按 32px 视觉节奏写 `padding: 12px 24px`，表头比行高一截。要么删内联让 32px 生效，要么把表头 padding 调成行高对齐。
3. **可能是 bug（P3）：冲突徽标的提示被删空。** `FamilyCard.tsx:319-321` 与 `:328-330` 留有**空行**，`data-hint-text` 已不存在，只剩 `aria-label`。鼠标用户看不到「为什么冲突」的说明（`card.conflict` 文案本身也不解释是哪两个文件冲突）。
4. **可能是设计选择：排序菜单只有 6 档**（`TopBar.tsx:70`）。与用例 C-079（6 项）一致，但若有人按「应支持 8 种排序」验收会判错——建议在 feature-inventory 里钉死。
5. **可能是设计选择：字重眼睛按钮两套词条。** `aria-label` 用 `menu.activate/deactivate`、`data-hint` 用 `hint.faceToggleOn/Off`（`FaceLine.tsx:252/254`）。语义重复但文案不同，读屏与气泡会念出两句话。
6. **待确认：`f.features` 与后端 `get_features` 的一致性**（C-070）。本轮只核到前端用 `f.features` 过滤，未验证扫描写入路径。

## 5. 用例本身的缺陷（供回写清单）

| 用例 | 问题 |
|---|---|
| 批次 C 标题 | 写「122 条」，表内实际 **C-001…C-135 共 135 条**（无跳号/重复）。统计口径需修正，否则 §9 总数对不上 |
| C-003 | 引用 `Sidebar.tsx:44-50`（现为注释），三态逻辑实际在 `Sidebar.tsx:73/424` + `seedOverrides.ts:83-87` |
| C-009 | 「所有开关禁用」字面不可满足（混合来源族反例，见 §3） |
| C-011 | `Sidebar.tsx:94-111` → 实际 108-113 |
| C-012 | `App.tsx:1106` → 实际 1125 |
| C-043 | `App.tsx:1090-1092` → 实际 1108-1111 |
| C-050 | `SearchSuggest.tsx:240-255` → 实际 254-260 |
| C-055 | `fontStore.ts:128` → 实际 129（`SIZES`） |
| C-066 | 期望与实现不符（见 §3）；引用的 `fontStore.ts:4980-4999` 现已指向 `setSampleText`，整段失效 |
| C-067 | 「paid 不可再选」不成立（见 §3），需产品确认后回写 |
| C-096 | `role="menuitemradio"` → 实现为 `radio`/`radiogroup` |
| C-098 | 「悬停 50ms」是旧值，源码常量 110ms（`StarRating.tsx:25`） |
| C-104 | `FaceLine.tsx:183-193` → 实际 203-205 |
| C-107 | `menu.faceActions` 只在详情面板使用，字重行右键入口没有这句文案；「8 项」在装了 Adobe 时数量会变（3 个 app = 11 项） |
| C-110 | 未覆盖 2.9.0 的「表头右对齐」修复本身（只查了 5 列文案 + 不可点），建议补一条对齐契约 |
| C-111 | 「行高固定 40px」与 `app.css:8380` 的 32px 冲突（内联生效），用例应写明以 TSX 内联为准 |
| C-114 | 「按现状断言」已被 2.9.0 修复推翻（见 §3） |
| C-123 | `SpecimenView.tsx:390-445` → 实际 403-445；「行高 = 视口行区/4」实现为 `max(152, min(ceil(rowsSpan/4), …))`，极矮窗口会钳到 152，用例建议补这条下限 |
| C-124 | 空态按钮组不存在（见 §3） |
| C-128 | 用例未说明 `Home/End` 在无选中（`cur=-1`）时的落点；实现里 `Home`→0、`End`→末项，`←` 会停在第 0 项（`Math.max(cur-1,0)`） |
| 待人工项 | C-019 / C-032 / C-038 / C-042 / C-103 / C-105 / C-118 共 7 条，须真窗口跑；建议组长一次性过完侧栏+三视图，避免重复启动 |
