# 批次 F+G 复核报告（2.9.0 Round 2）

> 复核人：QA 复核员（批次 F/G） ｜ 时间：2026-12-01 ｜ 基线：工作区 2.9.0（未提交）
> 范围：F-001…F-064（回收站 / 分组·快照 / 选择条 / 对话框 / 导入导出 / 拖放 / 文件关联）、G-001…G-068（在线字体 / 托盘 / 热键 / i18n / 命令面板 / 快捷键面板 / 导览）。
> 方法：只读源码；`node check-locales.mjs` 与 `node -e` 静态统计（未跑 `npm test` / `npm run build` / `cargo`）。
> 所有行号均按当前工作区重新定位；文档行号漂移已在备注里注明。

## 1. 结论汇总

| 用例数 | PASS | FAIL | 待人工 | UNVERIFIED |
|---|---|---|---|---|
| 132 | 103 | 8 | 21 | 0 |

FAIL 的 8 条构成：
- **1 条真产品缺口**：G-027（托盘语言子菜单缺 system，后端白名单还断言拒绝 system）→ P1/P2，需改代码。
- **2 条是「用例过时、产品已修得更好」**：F-005、F-007（2.9.0 给清空回收站 / 单条永久删除加了确认框）。
- **5 条是数字 / 状态 / 语义口径与用例不符**：G-022（引用了不存在的 `missing`/`licenseOnly` 状态）、G-037（九语言键数各少 26）、G-038（1366 对不上 1377 或 1360）、G-053（面板 5 组 24 行 vs 用例 4 组 27 行）、G-009（来源 chip 未按「该来源存在族」过滤）。
除 G-027 外均只需改用例或文档，产品主链路无回归。

## 2. 逐条结论

### 批次 F（64 条）

| ID | 结论 | 证据（file:line + 片段） | 备注 |
|---|---|---|---|
| F-001 | PASS | `SelectionBar.tsx:15` `const show = (picking \|\| ready) && !compare;`；`:32` `aria-label={t("sel.aria")}` | 已选<2 且非挑字时 `show=false`；对比打开时隐藏 |
| F-002 | PASS | `SelectionBar.tsx:51` `disabled={!ready}`；`:55-60` `animate={picking && ready ? { scale: [1,1.06,1] } …}`；`:63-64` `compare.buttonCount` / `<kbd …>C</kbd>` | 行号由 49-65 漂移到 51-64 |
| F-003 | PASS | `SelectionBar.tsx:17-20` `setComparePicking(false); … select(null)`；`:69` `aria-label={picking ? t("sel.cancelCompare") : t("sel.clear")}` | 两态文案齐 |
| F-004 | PASS | `SelectionBar.tsx:38-42` `ready ? t("sel.ready") : selection.length===1 ? t("sel.pickMore") : t("sel.pickHint")`；`:66` `{!picking && <span …>{t("sel.rightClick")}</span>}` | 四态齐，纯展示 `span` |
| F-005 | FAIL | `TrashView.tsx:41` `onClick={() => requestEmptyTrash()}`；`fontStore.ts:3224-3228` `set({ pendingDestructive: { kind: "trashEmpty", … } })` | **期望过时**：用例写「直接 empty_trash 无二次确认（现状）」，2.9.0 已加确认框。产品更安全，非缺陷 |
| F-006 | 待人工 | `TrashView.tsx:76-84` `data-hint="hint.trashRestore"` + `restoreTrash(entry.id)`；`fontStore.ts:3188-3196` | 人要看：点还原后条目消失、字体回库、`rescan` 后能被筛到、`toast.fontRestored` 出现 |
| F-007 | FAIL | `TrashView.tsx:88` `onClick={() => requestDeleteTrashEntry(entry)}`；`fontStore.ts:3236-3239` | **期望过时**：用例写「delete_trash_entry 无二次确认」，实际先弹确认。真删路径在 `confirmPendingDestructive` 的 `trashEntry` 分支 |
| F-008 | PASS | `TrashView.tsx:59-68` `{ label: t("trash.restore") }, { kind: "separator" }, { label: t("trash.deletePermanently"), danger: true }` | 2 个可动作项 + 1 条分隔线（用例写 2 项，成立） |
| F-009 | PASS | `TrashView.tsx:18-31` `trash.length === 0` → `trash.emptyTitle` + `trash.emptyBody`，无任何按钮 | — |
| F-010 | PASS | `App.tsx:936` `if (!familyNav(st.nav)) return;`（Space）；`App.tsx:979`（Delete）；`App.tsx:308-311` 非浏览视图 `visibleOrder: []` → `selectAll` (`:4637-4640`) 空序直接返回 | Ctrl+A 无 familyNav 分支，但靠 `visibleOrder` 清空兜住，不碰字库 |
| F-011 | PASS | `DuplicateDialog.tsx:32-34` `setTimeout(…, 6500)`；`:70-76` `onFocusCapture` 置 `pausedRef`、`onBlurCapture` 复位 | 遮罩关闭 `:56` `onClick={close}` |
| F-012 | PASS | `DuplicateDialog.tsx:35-43` `if (!isTopLayer()) return; e.stopImmediatePropagation(); close();` | `useModalLayer` 压栈（`modalLayer.ts:22-36`），仅栈顶生效 |
| F-013 | PASS | `fontStore.ts:3186` `cancelTrash: () => set({ trashConfirm: null })` | 见 §5：阈值 `TRASH_CONFIRM_THRESHOLD = 50`（`:1771`），**30 族根本不会弹框**，前置条件不可达 |
| F-014 | 待人工 | `TrashConfirmDialog.tsx:31` `const [busy,setBusy]`；`:55-59` `if (busy) return; setBusy(true); confirm();`；`:114` `disabled={busy}`；`fontStore.ts:3180-3183` 一次 `uninstallFamilies(targets)` | 人要看：60+ 族确认后只有**一次** `uninstall_fonts` IPC（DevTools 或后端日志），按钮点击后变 spinner 不再可点 |
| F-015 | PASS | `fontStore.ts:4510-4513` `set({ pendingResume: null }); clearBatchCheckpoint();`；`fontStore.ts:1718-1720` 断点写 `null` 即清 | — |
| F-016 | 待人工 | `fontStore.ts:4500` `for (const p of cp.remaining) {…}`；`ResumeBatchDialog.tsx:47-51` | 人要看：续做只跑剩余清单（批次日志不重复前 N 个）、必须手点才动注册表 |
| F-017 | PASS | `fontStore.ts:4191` `cancelPendingDestructive: () => set({ pendingDestructive: null })`；`DestructiveConfirmDialog.tsx:33` | — |
| F-018 | PASS | `destructiveCopy.ts:81` `confirmKey: "confirmDestructive.delete"`（collection）/ `:89` `"clear"`（snapshot）；`fontStore.ts:4165-4174` 分发 `deleteCollection` / `clearSnapshot`；`fontStore.ts:4116-4124` 清快照走 `ipc.saveSnapshot({… entries: []})` | 只清元数据；IPC 名 `delete_collection` / `save_snapshot` 与用例一致 |
| F-019 | PASS | `BulkTagPrompt.tsx:100-103` `if (e.key === "Enter") apply(); if (e.key === "Escape") setBulkTagFor(null);`；`:104-105` `bulk.placeholder` / `bulk.tagNameAria` | Esc 只关框；`bulkTagFor` 在 `topLayerOpen()`（`App.tsx:239`）里，全局 Esc 让路 |
| F-020 | PASS | `BulkTagPrompt.tsx:39-47` 数据源仅 `storeTags`（手工），`.slice(0, 24)`；`:115` `onClick={() => applyWith(name)}`；`:110` `bulk.candidatesAria` | 自动标签不进候选 |
| F-021 | PASS | `BulkTagPrompt.tsx:49-56` `applyTagToFamilies(clean, bulkTagFor)`；`:126` `disabled={!tag.trim()}` | — |
| F-022 | PASS | `BulkTagPrompt.tsx:69` 遮罩 `onClick={() => setBulkTagFor(null)}`；`:87-93` 关闭按钮 `aria-label={t("bulk.cancel")}` | — |
| F-023 | PASS | `QuickBar.tsx:606` `getCurrentWebview().onDragDropEvent(() => {})`（空监听吃掉事件）；`DropZone.tsx:66-68` `if (useFontStore.getState().quickbar) { setDragging(false); return; }`；`:140` `drop.sub` | — |
| F-024 | 待人工 | `DropZone.tsx:74-97` `installPaths(fontPaths, mode)`，`sideAt()` 判 `moveRef` 矩形 | 人要看：拖到左半松手后 `installPaths(...,"link")`（日志/`install:progress` 文件路径仍在原处）、源文件仍存在 |
| F-025 | 待人工 | `DropZone.tsx:124-127` `libraryDirEnabled && libraryDir ? libraryDir : defaultDir`；`drop.moveTitle/moveTitleDefault/moveSub` | 人要看：右半松手走 `"move"`；跨盘时降级「复制 + 原件进回收站」；库目录开关切换后提示路径随之变化 |
| F-026 | 待人工 | `DropZone.tsx:80-95` `pluginProbeZip` → `pluginInstallZip` / catch 归入 `fontPaths`；`toast.pluginZipInstalled/Failed` | 人要看：字体 zip / 插件 zip 分流 toast；混多字族的包整包拒绝且提示 |
| F-027 | PASS | `DropZone.tsx:28-34` `scheduleHideProgress()` 900ms 且先 `clearTimeout`；`:107-117` 新进度先清旧定时器 | 行号 22-34 → 28-34 |
| F-028 | PASS | `LoadProgress.tsx:18-55` `useFlashGuard(active, 150, 320)`；`:107` `useFlashGuard(reading \|\| justReady \|\| degraded)`；`:136` `hint="hint.loadProgress"` | 用例引用的 `:104-107` 已漂移 |
| F-029 | 待人工 | `LoadProgress.tsx:151-157` `degraded` 分支 `onClick={() => void rescan()}`、`t("load.retry")`；`:116` `load.partialData` | 人要看：`phase=error` 且有种子时列表**不清空**，重试后不闪骨架屏 |
| F-030 | 待人工 | `ApplyProgress.tsx:70-78` `{!cancelled && !row.undo && <button … cancelApply …>}`；`snap.cancel/cancelTip` | 人要看：撤销途中「取消」按钮消失；取消后已完成批次保留、未做批次回原值 |
| F-031 | PASS | `ApplyProgress.tsx:80-92` `undoLastApply` + `snap.cancelUndo` / `snap.cancelUndoTip` | 常驻条（不退场），非 6s toast |
| F-032 | PASS | `ApplyProgress.tsx:93-99` `dismissApplyNotice` + `snap.noticeClose`；`fontStore.ts:2080` | — |
| F-033 | PASS | `PackProgress.tsx:44-52` `{kind === "export" && <button … cancelExportPack … data-hint-text={t("pack.cancelHint")}>}` | 导入无取消，与用例一致 |
| F-034 | PASS | `PluginProgress.tsx:28` `listen("plugin:progress")`；`:59-71` 纯 `div` + `role="status"`，无按钮 | — |
| F-035 | PASS | `Sidebar.tsx:501-545`：rename → `coll.applySwitch` → `snap.applyMerge` → `menu.snapshotFromCollection` → `menu.snapshots` 子菜单 → `menu.exportFontList` → `menu.deleteCollection` | 7 项顺序与清单 §4.4 一致（另有 3 条分隔线） |
| F-036 | PASS | `Sidebar.tsx:503-514` `label: translate("coll.applySwitch"), disabled: applying` / `label: translate("snap.applyMerge"), disabled: applying` | 其余项无 `disabled` |
| F-037 | PASS | `Sidebar.tsx:526-538` `items: snapItems.length > 0 ? snapItems : [{ label: translate("menu.noSnapshots"), disabled: true, action: () => {} }]` | 占位项禁用，非空子菜单 |
| F-038 | PASS | `Sidebar.tsx:731-753` `menu.applySwitch` / `menu.applyMerge` / `menu.rename` / `menu.exportSnapshot` / `menu.clearSnapshot`（`requestClearSnapshot`）/ `menu.deleteSnapshot`（`requestDeleteSnapshot`） | 6 项顺序与清单一致；清单 §4.5 里「删除快照（无确认）」已过时 |
| F-039 | PASS | `menus.tsx:531-711` 核心 10 项；`:538-546` 启用至关闭；`:552-563` 应用×3；`:684-697` 复制本地化名；`:713-732` 移出容器×2；`:734-746` 移到回收站；`:748-784` 插件 ▸ → 与清单 17 项逐项对上 | 行号 515-786 未漂移 |
| F-040 | PASS | `menus.tsx:524` `canUninstall = family.faces.some(f => f.source !== "system")`；`:734` `if (canUninstall)`；`:535` `disabled: !family.deactivatable`；`:538` `!family.active && family.deactivatable` | 系统族无「移到回收站」「启用至关闭」，「启用/停用」禁用 |
| F-041 | PASS | `menus.tsx:578` `checked: (s.collections[name] ?? []).includes(family.name)`；`:610-616` `familyKeys.every(k => entryKeys.has(k))` | 备注：「点击后 ✓ 立即变」不可观察——勾选项 `onClick` 里 `item.action(); close();`（`ContextMenu.tsx:326-329`）会立刻关菜单，重开后状态正确（见 §5） |
| F-042 | PASS | `menus.tsx:756-783`；`:763-771` 多插件加 `{ kind: "heading", label: g.plugin.name }`；`:767-769` `pluginInvoke(g.plugin.id, "context-menu", { family, menu })` | 单插件不加标题 |
| F-043 | PASS | `menus.tsx:203-341` heading → compareCount → activate/deactivate → collections ▸ → snapshots ▸ → tags ▸ → exportFamiliesCount → exportFontList → removeCountFromContainer（容器内）→ moveCountToTrash | `disabled: n < 2`（`:208`）；文案全带 `Count` |
| F-044 | PASS | `menus.tsx:339` `action: () => s.requestTrash(names)`；`fontStore.ts:3164-3178` 过滤系统字体后 `targets.length <= 50` 直接删，否则 `set({ trashConfirm })` | 见 §5：用例写「已选 30 族」，30 < 阈值 50，实际**不会**弹确认 |
| F-045 | PASS | `menus.tsx:377-511`：heading(全名) → 启用/停用字重 → 分组 ▸ → 快照 ▸ → 应用×3 → 复制字体名/PostScript 名/文件路径 → 文件管理器 | 8 项 + 灰标题，与清单 §4.3 一致 |
| F-046 | PASS | `menus.tsx:463-481` 应用项无 `disabled`（注释说明 2.5.4 起后端兜底）；`:469-475` 注释引用 `font-not-found` | — |
| F-047 | PASS | `ContextMenu.tsx:675-693` capture 监听：`input.value !== ""` 时只清词并 `stopImmediatePropagation`，否则 `close()` | 两段 Esc 成立 |
| F-048 | PASS | `ContextMenu.tsx:702-706` `if (t.closest(".ctx-menu")) return; close();`；`:447-451` `.ctx-hits` 滚动到底才追加 | 菜单外滚才关 |
| F-049 | PASS | `ContextMenu.tsx:82-95` `prev.focus({preventScroll:true})`；`:710` `window.addEventListener("resize", onScroll)`；`:725-741` `.ctx-backdrop` 透明拦截层 `onClick={close}` | — |
| F-050 | PASS | `ContextMenu.tsx:82-94` `set({ open:false, closing:true, … })` + 400ms 兜底；`:99-102` `return st.open \|\| st.closing`；`:719-721` `onExitComplete` 复位 | 退出动画期间 `topLayerOpen()` 仍为真 |
| F-051 | PASS | `ContextMenu.tsx:187-205` 右侧够 `MIN_SUBMENU_WIDTH=168` 就压窄放右，否则选较宽一侧；`:229-235` `→/Enter` 展开、`:269-275` `←` 收起 | 与用例描述一致（极窄窗口仍有左侧兜底） |
| F-052 | PASS | `ContextMenu.tsx:523-531` `onType`（`e.isComposing \|\| e.keyCode === 229` 直接 return）；`:538-546` `onTabScope` 捕获层切范围 | 输入法合成不劫持 |
| F-053 | PASS | `TagDock.tsx:339-357` 标签行 3 项（自动标签无 `tag.edit`）；`:383-396` 分组 2 项；`:345-356` 面板空白 1 项；`TrashView.tsx:59-68` 回收站 2 项 | 键名与清单 §4.6–4.9 一致 |
| F-054 | 待人工 | `SnapshotBar.tsx:46-51` `.S-FontManager`；`menus.tsx:129-133` 清单 `.md`；`ipc.ts:686-700` `export_font_folder` / `export_library_pack` | 人要看：四种导出各自的扩展名与文件头魔数（`.zip` / `.P-` / `.D-` / `.S-` / `.md`）一致 |
| F-055 | 待人工 | `ipc.ts:642-643` `detect_file_kind`（按内容）；`fontStore.ts` `importLibraryFile` | 人要看：把 `.P-FontManager` 改名 `.zip` 后能按整包导入，后缀只当过滤器 |
| F-056 | 待人工 | `file_assoc.rs:34-62` 三个扩展名 `shell\open\command`；`App.tsx:572-577` `takePendingOpenFile()` → `importLibraryFile` | 人要看：双击 `.S` 包 → 起应用 + 自动导入；导入中**不弹**「选择文件」框 |
| F-057 | 待人工 | `App.tsx:611-635` `app://activate` → `setQuickbar(false)` → `unminimize` → `show` → `setFocus`；`single_instance.rs` 命名互斥体 | 人要看：速览态下再点图标回到完整界面；任务管理器只有一个进程 |
| F-058 | 待人工 | `fontStore.ts:4039-4043` `applySnapshot` → `applyEntries`；`applyPlan.ts:30-46` `planBatches`；`App.tsx:462-469` `SnapshotBar` | 人要看：3 个启用 → 全启用 → 切回快照后逐族一致，进度条走完 |
| F-059 | PASS | `fontStore.ts:1790-1795` `mode === "switch" ? … filter(!snapshotSet.has) : []`（合并=并集）；`:1886-1907` `reverseBatches(applied)` + `ipc.setFontsActive` | 两向都写 `set_fonts_active` |
| F-060 | PASS | `fontStore.ts:15` `SNAPSHOT_LIMIT = 5`；`:3735-3745` 同名 `toast.snapshotExists` 拒绝、超限 `toast.snapshotLimitReached`；`Sidebar.tsx:704` `disabled={snapshotLimitReached}` | 不产生两条同名 |
| F-061 | PASS | `menus.tsx:129-156` 生成 `## 族名 / - styles / - format`（`.md`）；`CollectionBar.tsx:96-98` `disabled={members.length === 0}` | 空分组禁用 + `data-hint-text` 说明 |
| F-062 | PASS | `ipc.ts:654-666` 八个命令名逐一核对；`lib.rs:1803/1808/1815/1822/1836/1842/1850/1859` 同名 `#[tauri::command]` | G4 编译未由本复核执行（主线门禁） |
| F-063 | PASS | `applyPlan.ts:30-46` 先停用后启用分批（差集语义）；`fontStore.ts:1714` `remaining: flatPaths.slice(done)`；`:2575` `ipc.setFontsActive(missing, true, false, false)`（record=false） | 启动恢复不写台账 |
| F-064 | PASS | `containerRemove.ts:10-23` `pickRemovedFamilyNames` / `withoutFamilies`；`collectionScope.ts:21-30` 整族成员不收窄；`App.tsx:996-1005` 容器视图 Delete = `removeFamiliesFromCollection/Snapshot` | 只动成员关系，不动启用态 |

### 批次 G（68 条）

| ID | 结论 | 证据（file:line + 片段） | 备注 |
|---|---|---|---|
| G-001 | PASS | `OnlineView.tsx:304-306` `onClick={() => setSettingsOpen(true)}` + `online.openSettings`；`en.json` `online.offBody` = "…Nothing is contacted until you do." | 引导页确实写明「联网前不联系任何服务器」 |
| G-002 | PASS | `OnlineView.tsx:317-319` `onClick={() => void load(true)}`；`fontStore.ts:4751` `set({ onlineLoading: true, onlineError: null })` | 加载中 `error` 被清空 → 渲染 `loading && !families` 分支（`:324-332`），重试按钮消失（等效禁用） |
| G-003 | PASS | `OnlineView.tsx:125-131` `setTimeout(() => setQuery(draft.trim()), 300)`；`:343` `online.searchPlaceholder` | 输入框绑 `draft`，跟手 |
| G-004 | PASS | `OnlineView.tsx:347-351` `{draft && <button … aria-label={t("top.searchClear")}>}` | 仅在 `draft` 非空时渲染 |
| G-005 | PASS | `OnlineView.tsx:36` 六分类；`:360` `aria-pressed={category === c}`；`:361` `setCategory(category === c ? null : c)` | 再点同项取消 |
| G-006 | PASS | `OnlineView.tsx:37` 三许可证；`:367` `aria-label={t("online.licences")}`；`:372` `aria-pressed={license === l}` | — |
| G-007 | PASS | `OnlineView.tsx:380-383` `PillToggle on={variableOnly} onChange={setVariableOnly}`；`:278` `if (variableOnly && !f.variable) return false` | — |
| G-008 | PASS | `OnlineView.tsx:389` `onClick={() => void load(true)} disabled={loading}` | — |
| G-009 | FAIL | `OnlineView.tsx:394-405` `ONLINE_SOURCES.map(s => <button …>{s.host}</button>)` 无条件渲染三个源；过滤只作用于**族**（`:280` `if (src && !sourceHasFamily(f, src)) return false`） | 期望「只显示该来源存在族的来源」未实现（设计上三源覆盖同一批族，`onlineSources.ts:22-27` 注释说明差异在分片）。P2；建议放宽用例或按 `sourceHasFamily` 计数隐藏 chip |
| G-010 | 待人工 | `OnlineView.tsx:406-415` `e.preventDefault(); void openUrl((sourceById(source) ?? ONLINE_SOURCES[0]).url)` | 人要看：点「打开来源」由系统默认浏览器打开，应用内不导航 |
| G-011 | PASS | `OnlineView.tsx:419-433` `{source && sourceById(source)?.providesSubsets && subsetList.length > 0 && …}`；`:420` `aria-label={t("online.subsetsLabel")}`；`:282` 子集过滤 | 无子集支持时不渲染该组 |
| G-012 | PASS | `OnlineView.tsx:635-643` `if (e.key === "Enter" \|\| e.key === " ") { e.preventDefault(); e.stopPropagation(); onOpen(); }`；`:628` `tabIndex={0}` + `role="button"` | Space 自行消费 |
| G-013 | PASS | `OnlineView.tsx:457-459` `visible.length > 400 && <p>{t("online.narrowDown", { count: visible.length - 400 })}</p>` | 纯文本不可点 |
| G-014 | PASS | `OnlineView.tsx:446` `visible.slice(0, 400).map(…)` | 无追加加载 |
| G-015 | PASS | `OnlineView.tsx:468` `onClick={() => !downloading && closeFamily()}`；`:99-108` `if (downloading) return;`；`:495` `disabled={!!downloading}` | 下载中三路都关不掉 |
| G-016 | 待人工 | `OnlineView.tsx:518-520` `onClick={() => void openUrl(detail.licenseUrl)}` + `online.fullText` | 人要看：有 licenseUrl 时点按钮打开许可证页 |
| G-017 | PASS | `OnlineView.tsx:561-582` 下载中 `online.downloadingProgress` / `online.downloading`；否则 `fillLicense`（`:571-575`）/ `fillMissing`（`:576-580`）/ `addToLibrary`（`:581`）；`:555` 完整时不出按钮 | 三态文案齐 |
| G-018 | PASS | `OnlineView.tsx:226-231` `filesToDownload(detail.files, libFacesFor(...))` 只传缺的；`fontStore.ts:4803-4832` `ipc.onlineDownload(id, files, wantLicense)` → `installOnline(paths)` | 已有字重不重下 |
| G-019 | PASS | `OnlineView.tsx:230` `license: !detailCoverage.hasLicense` + `files=[]` 时 `fontStore.ts:4808` `if (files.length === 0 && !wantLicense) return;`（只补许可证仍继续） | 字体文件一个都不下 |
| G-020 | PASS | `OnlineView.tsx:247-258` 首次仅 `setArmReinstall(true)` + `setTimeout(…, 4000)`；再次 `reinstall(detail.id)`；`:594` `online.confirmRedownload`；`:591` `online.redownloadHint` | 两步 + 4s 复位 |
| G-021 | PASS | `OnlineView.tsx:597-599` `online.systemLocked` 纯 `span`；`:435-437` `online.selfFontFailed`（`failedFamilyCount()` 驱动） | — |
| G-022 | FAIL | `onlineCoverage.ts:9` `export type CoverageState = "none" \| "partial" \| "complete";`；`:159` `state: missing === 0 && hasLicense ? "complete" : "partial"` | 用例要求四态 `missing/partial/licenseOnly/complete`，源码不存在 `missing` / `licenseOnly` 两种状态 → 期望不可能成立。P2；建议把用例改成 `none/partial/complete` 三态 |
| G-023 | PASS | `tray.ts:415-437` 顺序 = `openMain`(main) → `pluginCenter` → `settings` → `libs`(`length>1`) → `langs` → `updateRow` → `.trm-sep` → `quit`；`:400` 每次 `tray://show` 走 `render(data)` 整棵重建 | 与用例顺序逐项一致 |
| G-024 | PASS | `tray.ts:411-414` `invoke("tray_open_main", { target: "pluginCenter" })`；`App.tsx:769-773` `dispatchEvent(new CustomEvent(OPEN_WORKSHOP_EVENT))`；`PanelHost.tsx:64-66` catch → `toast.error(t("toast.pluginCenterOpenFailed"))` | 未装面板时报错不静默 |
| G-025 | PASS | `App.tsx:763-768` `if (st.quickbar) await st.setQuickbar(false);` 再 `setSettingsOpen(true)` | 先还原完整界面 |
| G-026 | PASS | `tray.ts:424-427` `if (data.libs.length > 1)`；`:447-455` `subRow(lib.name, …, lib.active, () => invoke("tray_switch_library", {dir}))`；`lib.rs:3201-3229` 写盘 + `emit_to("main","tray://library-changed")`；`App.tsx:781-790` 重拉 settings + `rescan` | 单库不渲染二级 |
| G-027 | FAIL | `tray.ts:64-74` `LOCALE_CODES` 只有 9 个码；`:457-463` 子菜单只遍历 `LOCALE_CODES`（`code === locale` 打勾）；`lib.rs:2847` `const TRAY_LOCALES: [&str; 9] = [...];`；`lib.rs:4497` `assert!(!TRAY_LOCALES.contains(&"system"));` | 语言子菜单**缺 system**（「跟随系统」），后端白名单还专门断言拒绝 `system`。P2：用户在托盘里切到某语言后无法切回「跟随系统」 |
| G-028 | PASS | `tray.ts:22` 文件头「只调用 check_update…绝不触发 download/install」；`:384` `invoke("check_update", { force: true })`；`:392-404` 就地改 `.trm-label` 文案（found / upToDate / failed），3s 复原 | 未调用任何下载命令 |
| G-029 | 待人工 | `tray.ts:436` `actionRow(copy.quit, () => void invoke("tray_quit"))`；`lib.rs:3278-3282` `prepare_exit(&app); app.exit(0);` | 人要看：点「退出」进程真的结束（`closeToTray` 开着也一样），托盘图标不留幽灵 |
| G-030 | 待人工 | `tray.ts:627` `if (e.key === "Escape") void invoke("tray_menu_hide")`；`lib.rs:3270-3272` | 人要看：托盘菜单显示时按 Esc 收起；点别处靠失焦隐藏 |
| G-031 | PASS | `App.tsx:705-718`：`if (st.quickbar) return;` / `if (!st.quickbarHotkeyOpens) return;` / 否则 `unminimize + show + openQuickbarPanel()`；`useQuickbarDock.ts:157, 1636` 速览内 `listen("quickbar://hotkey", onGlobalHotkey)` | 三个分支齐全（行号 700-731 未漂移） |
| G-032 | PASS | `App.tsx:350-374` `dueForUpdateCheck(prefs?.updateLastCheck)` 不过就 return、`catch { /* 静默 */ }`；`:356-361` `toast.success(update.availableTitle, …, { label: translate("update.openRelease"), run })` | 24h 节流 + 失败静默 + 带「查看」按钮 |
| G-033 | PASS | `App.tsx:390-408` `setTimeout(…, 12_000)`；`prefs?.pluginCenterAutoUpdate === false` return；`status.installed` 才查；`toast.pluginCenterUpdated` + `workshop-panel-changed` | PanelHost 也起一份节拍（`PanelHost.tsx:51`），后端 6h TTL + in-flight 互斥 |
| G-034 | PASS | `App.tsx:419-425` `setInterval(… sweepExpiredTags …, 10*60*1000)`；`fontStore.ts:5183-5201` 逐标签 `removeTagEverywhere` → `persistPrefs` → `toast.info(t("tag.autoRemoved"))` | 落盘 `set_tags` + `set_prefs` |
| G-035 | PASS | `App.tsx:815-825` `listen("plugins:changed", () => void refreshPluginList())`；`SettingsOverlay.tsx:505-511` 同样的订阅；`pluginMenuBridge.ts:38-41` | 菜单缓存 / 搜索建议 / 设置页三处同步 |
| G-036 | PASS | `QuickBar.tsx:569-583` `clearTimeout(hintTimer.current)` → `setHint(text)` → 单一定时器；空文本立即清 | 不叠加计时器（行号 552-581 → 564-590） |
| G-037 | FAIL | `node check-locales.mjs` 实测：de 1377 / es 1394 / fr 1394 / pt-BR 1394 / ru 1411 / ja·zh-CN·zh-TW 1360，输出 `OK` + 8 个 `complete` | 门禁本身通过，但用例写死的六组数字（1351/1368/1368/1368/1385/1334）全部比实测少 26 → 用例过时，P2 |
| G-038 | FAIL | `en.json` 叶子键实测 **1377**；按复数家族折叠（`_one/_other/…` 归一）后 **1360**：`node -e` 输出 `leaves 1377 bases 1360 diff 17` | 口径问题，非产品缺陷：用例写 **1366**，两种口径都对不上。方案内引用的键**全部**存在（`tour.*` 45 个、`online.*`、`bulk.*`、`sel.*`、`trash.*`、`drop.*`、`palette.*`、`sc.*`、`confirmDestructive.*` 均命中，`online.narrowDown` / `drop.installing` 走复数 `_one/_other`），这一半成立 |
| G-039 | PASS | 废弃键静态引用计数：`card.noCjk` / `drop.title` / `quickbar.autoHideOff` / `quickbar.autoHideOn` / `settings.pluginsMaster` 均 **0**；`settings.pluginsMasterHint` 在 `en.json` 已不存在 | 备注：另有约 109 个基键静态零引用，绝大多数是动态拼接（`script.${x}` / `feat.${tag}` / `adobe.${app}` / `axis.${tag}`），需人工确认清单口径 |
| G-040 | 待人工 | `fontStore.ts:4917-4921` `setLocalePref → applyLocalePref + persistPrefs` | 人要看：切 zh-CN 后主界面/设置/命令面板无英文残留、无 `undefined`、无裸键名（形如 `side.library`）；日期数字格式随之变化 |
| G-041 | PASS | `App.tsx:858-867` `if (st.paletteOpen) { st.setPaletteOpen(false); return; } if (topLayerOpen()) return;` | 同键关自己；别的顶层弹层开着不再开 |
| G-042 | PASS | `CommandPalette.tsx:252` `if (!q) return base.slice(0, 9);`；`:261` `q.length >= 2 ? … : []`；`:347-348` `palette.placeholder` / `palette.searchAria` | 1 字无字体结果 |
| G-043 | PASS | `CommandPalette.tsx:293-315` ↑/↓/Enter/Esc；`:311-313` `commands[cursor]?.run()`（`run` 已包 `close()`，`:249`）；`:360` `aria-selected={i === cursor}` | 选中项唯一 |
| G-044 | PASS | `CommandPalette.tsx:90-143` 九项：`nav-library/favorites/last-imported/activated/session/deactivated/system/trash/about` | `setNav` 到对应 kind |
| G-045 | PASS | `CommandPalette.tsx:144-153` `Object.keys(s.collections).sort().map(...)` → `palette.openCollection` + `setNav({ kind: "collection", name })` | 无分组自然为空 |
| G-046 | PASS | `CommandPalette.tsx:154-183` 3 个 `view-*`（`palette.viewGrid/List/Specimen`）+ 3 个 `theme-*`（`palette.theme`）；`:4899-4903` `setThemePref` 立即 `applyTheme` | — |
| G-047 | PASS | `CommandPalette.tsx:184-197` `["system", ...LOCALES.map(l => l.code)]` → 10 项；`:194` `checked: localePref === code`；`:363` `aria-current`；`:372-376` `✓` | 落盘见 `fontStore.ts:4917-4921` |
| G-048 | PASS | `CommandPalette.tsx:198-210` `s.adobeAvailable && s.selectedFamily` 才生成；`:207` `applyFamilyInApp`；`ipc.ts:210-221` `AVAILABLE_ADOBE_APPS` 过滤 `coreldraw`（`IS_WINDOWS`） | `adobeAvailable=false` 时整组不出现 |
| G-049 | PASS | `CommandPalette.tsx:211-220` 全选（`selection.length < visibleOrder.length` 才出现）；`:221-230` 对比；`:231-248` rescan/settings/shortcuts | 备注：对比项在 <2 时是**不渲染**而非「禁用」；about 由 `nav-about` 提供（见 §5） |
| G-050 | PASS | `CommandPalette.tsx:260-278` `.slice(0, 6)`；`:270` `hint: t("detail.stylesCount")`；`:272-276` `close(); setNav({kind:"library"}); select(f.name)` | — |
| G-051 | PASS | `App.tsx:869-879` `if (e.key === "?" && !inField)`；`inField` 含 `contenteditable` / `role=textbox`（`:837-841`），`spaceTakenByTarget` 不含 `?` | 输入框内不开；按钮不消费 |
| G-052 | PASS | `ShortcutsOverlay.tsx:110-122` Esc（仅栈顶）；`:133` 遮罩；`:148-155` Esc 键帽按钮；`shortcuts.close` | 三路都 `setHelpOpen(false)` |
| G-053 | FAIL | 实测 `ShortcutsOverlay.tsx:13-70`：**5 组**（`sc.navigate` / `sc.select` / `sc.act` / `sc.quickview` / `sc.help`）、**24 行** | 用例写「4 组 / 27 行」，且自身又列了 5 个组标题键。与清单 §3（22 行）比对差异：面板多 `Enter 选择聚焦`、`Ctrl+Click`、`Shift+Click`、`DragTop 拖到顶边`；面板**缺** `F2 重命名容器/标签`（实现在 `Sidebar.tsx:917`、`TagDock.tsx:424`）。P2 |
| G-054 | PASS | `ShortcutsOverlay.tsx:169` `<footer className="shortcuts-foot">{t("shortcuts.footer")}</footer>` | `footer` 非可点元素 |
| G-055 | PASS | `fontStore.ts:4927-4931` `const stuck = nav.kind === "trash" \|\| "about" \|\| "online"; set(stuck ? { tourStep: 0, nav: { kind: "library" } } : { tourStep: 0 });`（**无** `persistPrefs`）；`Onboarding.tsx:485` `tour.take` | 开始不落盘 |
| G-056 | PASS | `fontStore.ts:4933-4936` `set({ tourStep: null, onboarded: true, selectedFamily: null, selection: [] }); persistPrefs(get);`；`Onboarding.tsx:487` `aria-label={t("tour.skipAria")}` | 只有结束路径落盘 |
| G-057 | PASS | `Onboarding.tsx:559-561` `tour.skip`；`:562-571` `{tourStep! > 0 && … aria-label={t("tour.back")}}`；`:572-580` `t(last ? "tour.finish" : "tour.next")` | 第一步不渲染「上一步」 |
| G-058 | PASS | `Onboarding.tsx:379-427` `e.stopImmediatePropagation()`；`:388-415` Tab 循环锁在卡片内；`:417` Esc；`:418-423` `→/Enter/←` | capture 阶段，压住速览 Esc |
| G-059 | PASS | `Onboarding.tsx:128-132` `target: '[data-tour="quickbar"]', quickbarTarget: ".qb-body"`；`tourQuickbar.ts:83-125` `setQuickbar(true)` / `setQuickbarAutoHide(false)` / 失败 `publish({ phase: "main", failedStep })` | 进出由相位机收敛；失败退回指入口按钮 |
| G-060 | PASS | `Onboarding.tsx:30-149` 恰好 18 步；`:372-377` `if (tourStep === null \|\| !missing) return; … setTourStep(tourStep+1)` | 45 个 `tour.*` 键在 9 个语言包里 **0 缺失**（脚本核对） |
| G-061 | PASS | `Onboarding.tsx:507-537` `animate={{ x: rect.left-PAD, y: …, width: …, height: … }}` + `transition={noMotion ? { duration: 0 } : spring}` | 减少动效整块瞬移 |
| G-062 | PASS | `fontStore.ts:4927-4931` 开始不写 pref；`:4933-4936` 结束才 `persistPrefs`；`Onboarding.tsx:445-446` `showWelcomePrompt = … !onboarded && tourStep === null && !inQuickbar` | 中途退出仍会再见邀请卡 |
| G-063 | PASS | 逐条比对 `App.tsx:832-1051`：Ctrl+K `:858`、`?` `:869`、Esc `:886`、`/` `:902`、Ctrl+A `:907`、方向/Home/End `:918-933`、Shift+方向 `:932`、Space `:934`、C `:945`、F `:952`、T `:967`、Delete/Shift+Delete `:975-1031`、Shift+F10/Menu `:1033`、Alt+`（`App.tsx:702-731`）、速览 Esc（`QuickBar`）、菜单打字/Tab（`ContextMenu.tsx:523-546`）、Ctrl+滚轮（`useCtrlWheelZoom.ts`）、F2（`Sidebar.tsx:917`） | 唯一无全局分支的是 `Tab`（浏览器默认 + `useFocusTrap`/`ContextMenu` 内自管），见 §5 |
| G-064 | PASS | 面板 24 行 vs 实现 20+ 条：面板每条都能找到分支；实现里有而面板漏写的 = `T`（跳到标签输入框，`App.tsx:967-974`）与 `F2`（`Sidebar.tsx:917`） | 已在 G-053/§5 记录，不静默 |
| G-065 | PASS | `hotkey.ts:26-33` `DEFAULT_HOTKEY`（vk 192 = `Alt + \``）；`:54-80` `hotkeyFromEvent` 拒绝纯修饰键 / 无修饰且非 F1–F24；`:105-117` `normalizeHotkey` 脏数据退默认 | 备注：无 ⌘ 与 Ctrl 的跨平台显示（纯 keyCode 存储 + Windows-only 发布），该项不可判定，见 §5 |
| G-066 | 待人工 | `window_dock.rs:382-460` 热键线程；`tray.ts` 自绘菜单 | 人要看：Explorer 重启后托盘图标仍可用；托盘各项点击有响应；应用失焦时热键仍生效；在线目录能拉取渲染 |
| G-067 | 待人工 | — | 门禁（`pnpm build` + `pnpm test`，测试数 ≥529）。本复核按 brief 禁止跑 `npm test` / `npm run build`，须主线执行并贴原始输出 |
| G-068 | 待人工 | `installer.nsi:500-546`（`/S` 与界面互斥）、`:663`（`MessageBox` 在 `/S` 下会阻塞，已分支处理） | 门禁：M6 / M2-M3 / G6 `check-silent-paths` / G7 `route-c --assert-on` / M10 / M11，须主线跑 |

## 3. FAIL 明细

### F-005 清空回收站已加二次确认（期望过时）
- 期望：点「清空回收站」直接 `empty_trash`，**无二次确认**。
- 实际：先 `requestEmptyTrash()` → `pendingDestructive.kind="trashEmpty"` → `DestructiveConfirmDialog` 确认后才 `emptyTrash()`。
- 证据：`src/components/TrashView.tsx:41` `onClick={() => requestEmptyTrash()}`；`src/state/fontStore.ts:3224-3228` `set({ pendingDestructive: { kind: "trashEmpty", name: "", count } })`；`fontStore.ts:4175-4177` 确认分支才 `await get().emptyTrash()`。
- 影响：P0（用户可见 = 更安全），**不是缺陷**。
- 建议修法（最小变更）：改用例为「先弹确认，确认后一次 `empty_trash`；空回收站点不了」。

### F-007 回收站单条永久删除已加二次确认（期望过时）
- 期望：`delete_trash_entry(entry.id)` 无二次确认，文件从磁盘消失。
- 实际：`requestDeleteTrashEntry(entry)` → 确认框 → 确认后 `deleteTrashEntry(id)`。
- 证据：`TrashView.tsx:66` / `:88`；`fontStore.ts:3236-3239`；`fontStore.ts:4178-4181` `if (pending.id) await get().deleteTrashEntry(pending.id)`。
- 影响：P0（更安全），非缺陷。
- 建议修法：改用例为「右键 / 行内删除都先弹确认；确认后文件从磁盘消失」。

### G-009 来源 chip 未按「该来源存在族」过滤
- 期望：每来源一个 chip，**只显示该来源存在族的来源**。
- 实际：`ONLINE_SOURCES` 三项恒渲染；`sourceHasFamily` 只用于过滤族列表。
- 证据：`src/components/OnlineView.tsx:394-405` `{ONLINE_SOURCES.map((s) => (<button …>{s.host}</button>))}`；对照 `:280` `if (src && !sourceHasFamily(f, src)) return false;`。
- 影响：P2（信息密度，无数据风险）。
- 建议修法：chip 渲染条件加 `families.some(f => sourceHasFamily(f, s))`，或在用例里写明「三源覆盖同一批族，chip 恒显示」。

### G-022 覆盖状态机用了不存在的状态
- 期望：`missing / partial / licenseOnly / complete` 四态判定。
- 实际：`CoverageState = "none" | "partial" | "complete"`，没有 `missing` 与 `licenseOnly`；「字重齐但缺许可证」被归入 `partial`（可用 `covered === expected && !hasLicense` 区分）。
- 证据：`src/lib/onlineCoverage.ts:9`、`:159`。
- 影响：P2（用例不可执行，产品行为正确）。
- 建议修法：用例改成三态 + 两个子条件；若要四态，需产品新增枚举（不建议）。

### G-027 托盘语言子菜单缺 system，后端白名单显式拒绝
- 期望：9 语言 + system 全在。
- 实际：托盘只渲染 9 个语言行；`resolveLocale("system")` 把 system 折成当前语言打勾，用户没有任何一行可以切回「跟随系统」；后端 `TRAY_LOCALES` 9 项且单测断言 `!contains("system")`。
- 证据：`src/tray.ts:64-74`（`LOCALE_CODES` 9 项）、`:457-463`（只遍历 `LOCALE_CODES`）、`:241-261`（`resolveLocale` 折叠 system）；`src-tauri/src/lib.rs:2847` `const TRAY_LOCALES: [&str; 9] = [...]`、`:4497` `assert!(!TRAY_LOCALES.contains(&"system"));`。
- 影响：P1 ~ P2：从托盘切过一次语言后，无法再回到「跟随系统」（只能开主界面设置）。
- 建议修法（最小变更）：`tray.ts` 在语言面板首行加 `system`（显示「跟随系统 / Follow system」，`code === "system"` 时按 `langPref === "system"` 打勾）；`lib.rs` 白名单加 `"system"` 并把 `:4497` 的单测改成 `assert!(contains("system"))`；`tray_set_locale` 已按字符串写 pref，无需改逻辑。

### G-037 九语言键数与用例写死数字不符
- 期望：`pnpm i18n:check` 输出 OK + 8 个 `complete`，键数 de 1351 / es 1368 / fr 1368 / pt-BR 1368 / ru 1385 / ja·zh-CN·zh-TW 1334。
- 实际：`node check-locales.mjs` → `OK`，8 语言全 `complete`，实测 de 1377 / es 1394 / fr 1394 / pt-BR 1394 / ru 1411 / ja·zh-CN·zh-TW 1360（每组 +26）。
- 证据：命令原始输出（见 §4 附录）。
- 影响：P2（门禁通过，仅文档数字过时）。
- 建议修法：把六组数字更新为实测值，或改成「以脚本输出为准」不写死。

### G-038 en.json 叶子键数不是 1366
- 期望：叶子键总数 = 1366。
- 实际：`JSON` 叶子 **1377**；按复数家族（`_one/_other/…`）折叠后 **1360**。
- 证据：`node -e` 输出 `leaves 1377 bases 1360 diff 17`。
- 影响：P2（用例断言会红，产品无问题；方案引用键全部存在）。
- 建议修法：写明口径——「叶子 1377 / 复数折叠后 1360」，二选一。

### G-053 快捷键面板与 §3 表行数、组数不符
- 期望：4 组 / 27 行与 §3 表逐行一致（组标题 `sc.navigate/select/act/quickview/help`）。
- 实际：5 组 / 24 行。
- 证据：`src/components/ShortcutsOverlay.tsx:13-35`（LEFT：navigate 6 行 + select 5 行）、`:38-70`（RIGHT：act 9 行 + quickview 3 行 + help 1 行）。
- 差异行：面板多 `Enter 选择聚焦`、`Ctrl+Click`、`Shift+Click`、`DragTop`；面板缺 `F2 重命名分组/标签`（实现见 `Sidebar.tsx:917`、`TagDock.tsx:424`）。
- 影响：P2（用户查不到 F2）。
- 建议修法：面板 `sc.navigate` 组补一行 `[F2] → sc.renameContainer`（新键，9 语言各加一条）；用例计数改为「5 组 / 25 行」。

## 4. 可疑但未列入用例的发现

1. **【可能是 bug · P1】三个确认框不在 `topLayerOpen()` 里，键盘会穿透模态。**
   `App.tsx:231-247` 的白名单只有 `compare / settingsOpen / helpOpen / paletteOpen / tourStep / bulkTagFor / pendingCollectionFor / pendingSnapshotFor / duplicateReport / onlineDetail / contextMenu / overlayOpen`，**缺 `trashConfirm`、`pendingDestructive`、`pendingResume`**。
   后果：批量移到回收站的确认框、删除快照/清空回收站/删分组的确认框、断点续做框打开期间，按 `Space` 仍会启停背后选中的字族（写注册表）、按 `Delete` 会再次 `requestTrash`、按 `C` 会开对比。Esc 由于各对话框在 capture 阶段 `stopImmediatePropagation` 而安全。
   最小修法：`topLayerOpen()` 增加 `st.trashConfirm != null || st.pendingDestructive != null || st.pendingResume != null`。
   证据：`App.tsx:231-247`；`fontStore.ts:543/553` 字段存在；`TrashConfirmDialog.tsx:39-48` 只处理 Escape。

2. **【是 bug · P1】标签分组右键「解散分组」绕过确认链。**
   `TagDock.tsx:383-396` 的 `groupMenu` 里 `action: () => void useFontStore.getState().deleteTagGroup(name)`，而同文件编辑卡按钮 `:919` 走的是 `requestDeleteTagGroup(current)`。两个入口一个确认一个直接删，正是 brief「重复入口必须走同一 `request*` 链」要防的情况。
   最小修法：`groupMenu` 里改成 `requestDeleteTagGroup(name)`。

3. **【是设计选择 · P2】快照行右键的「切换 / 合并」在跑批期间没有禁用。**
   `Sidebar.tsx:731-736` 两项无 `disabled`，而分组菜单同名两项有 `disabled: applying`（`:503-514`）。`applyEntries` 有 `if (s.applyBusy) return;`（`fontStore.ts:1780`）兜底，所以点了是静默无反应，不会双跑。

4. **【可能是 bug · P2】`tray_open_main` 对 `target:"main"` 不发事件，主界面停在速览以外的状态无法被「打开主界面」纠正。**
   `lib.rs:3249-3259`：只有 `target != "main"` 才 emit。`show_main` 自身会还原窗口，但前端不知道要不要退出速览态；实测需人工确认（G-023/G-025 未覆盖 `main` 分支）。属待人工项，不是确认的缺陷。

## 5. 用例本身的缺陷

| ID / 位置 | 问题 | 建议 |
|---|---|---|
| F-005、F-007 | 「现状无二次确认」已被 2.9.0 修复（L-01/L-02），期望与产品反向 | 改写成「先确认后执行」 |
| F-013、F-014、F-044 | 前置条件写「已选 30 族触发确认」，实际阈值 `TRASH_CONFIRM_THRESHOLD = 50`（`fontStore.ts:1771`），30 族**直接执行不弹框** | 前置条件改 60+ 族，或注明阈值 50 |
| F-041 | 「点击切换后 ✓ 立即变」不可观察：勾选项点击即 `close()`（`ContextMenu.tsx:326-329`） | 改成「关闭并重新打开菜单后 ✓ 反映新状态」 |
| F-045 | 用例说「8 项」，清单 §4.3 实为 8 项 + 灰标题（另 PostScript 名一项条件出现） | 注明条件项 |
| G-009 | 「只显示该来源存在族的来源」与产品设计（三源覆盖同一批族，差异在分片）不一致 | 放宽为「chip 恒显示，筛选生效」或要求实现过滤 |
| G-022 | 引用不存在的 `missing` / `licenseOnly` 状态 | 改三态 |
| G-037 | 六组键数全部比实测少 26 | 更新数字或去掉写死值 |
| G-038 | 1366 既不是叶子数（1377）也不是复数折叠数（1360） | 明确口径 |
| G-049 | 写「对比 <2 时禁用」，实际该项不渲染 | 改为「不出现」 |
| G-053 | 「4 组 / 27 行」自相矛盾（同句列了 5 个组标题键），实测 5 组 / 24 行 | 改为 5 组，并把 F2 差异回写 |
| G-065 | 「跨平台修饰键显示（⌘ vs Ctrl）」在 Windows-only 构建里不可判定，`hotkey.ts` 无 ⌘ 分支 | 删掉该子句或标 N/A |
| G-063 | 列出的 `Tab` 没有全局实现分支（浏览器默认 + 组件内自管） | 注明「Tab 由默认行为 + 焦点陷阱承担」 |
| G-036 / F-027 / G-059 等 | 文档行号普遍漂移（如 `QuickBar.tsx:552-581` → 564-590，`DropZone.tsx:22-34` → 28-34，`fontStore.ts:4826-4835` → 4927-4936） | 报告已按实际行号回写 |

### 附录：i18n 门禁原始输出（G-037 证据）

```
de.json — 1377/1377 keys (100.0%)  plurals: one, other        complete
es.json — 1394/1394 keys (100.0%)  plurals: many, one, other  complete
fr.json — 1394/1394 keys (100.0%)  plurals: many, one, other  complete
ja.json — 1360/1360 keys (100.0%)  plurals: other             complete
pt-BR.json — 1394/1394 keys (100.0%)  plurals: many, one, other complete
ru.json — 1411/1411 keys (100.0%)  plurals: few, many, one, other complete
zh-CN.json — 1360/1360 keys (100.0%)  plurals: other          complete
zh-TW.json — 1360/1360 keys (100.0%)  plurals: other          complete
OK
```
