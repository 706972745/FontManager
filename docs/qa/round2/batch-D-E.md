# 批次 D‑E 复核报告（2.9.0 Round 2）
> 复核人：QA 复核员（批次 D/E） ｜ 时间：2026-12-01 ｜ 基线：工作区 2.9.0（未提交）
> 范围：`test-plan-2.9.0.md` §4 批次 D（84）+ §5 批次 E（88）= 172 条
> 方法：只读源码，行号自行重新定位；可执行的门禁只有 `node check-locales.mjs` 与
> `node --test tests/batchDE_*.test.ts`（brief §4 禁止 `npm test/build`、`cargo`）。

## 1. 结论汇总

| 用例数 | PASS | FAIL | 待人工 | UNVERIFIED |
|---|---|---|---|---|
| 172（D 84 + E 88） | 133（D 73 / E 60） | 1（D 1 / E 0） | 38（D 10 / E 28） | 0 |

补充证据（非用例，供第 3 节参考）：
- `node check-locales.mjs` → 9 个语言包全部 `complete`，末行 `OK`（等价 G1）。
- `node --test tests/batchDE_logic.test.ts tests/batchDE_contract.test.ts` → `# tests 91 / # pass 91 / # fail 0`（含 D-029/D-035/D-036/D-037/D-040/D-047/D-080~D-083、E-001…E-029 的契约断言）。
- 2.9.0 新增键在 9 语言全部存在（逐键核对 `confirmDestructive.tagTitle/tagBody/tagGroupTitle/tagGroupBody`、`settings.registryRepairRunArmed`、`settings.pluginCenterDownloadingShort`、`settings.uiScaleAutoSub`、`settings.lastPackAt`、`tag.pickApplied`、`tag.deny`、`tag.groupDissolve`、`labelResync.apply` 等：de/en/es/fr/ja/pt-BR/ru/zh-CN/zh-TW 各 1 条）。

## 2. 逐条结论

### 2.1 批次 D（详情面板 / 标签 / 评分 / 版权 / 导出 / 对比）

| ID | 结论 | 证据（file:line + 片段） | 备注 |
|---|---|---|---|
| D-001 | PASS | `DetailPanel.tsx:1422` `transition={resizing \|\| noMotion ? { duration: 0 } : …}`；`:1428` `aria-label={t("detail.resize")}`；`:1179` `setPanelWidth(window.innerWidth - ev.clientX)` | 行号已漂移：1415‑1421 → 1417‑1428 |
| D-002 | PASS | `DetailPanel.tsx:1430` `onDoubleClick={() => setPanelWidth(348)}` | 与 `setPanelWidth` 下限 300 不冲突（`fontStore.ts:4956` max(300,…)） |
| D-003 | PASS | `DetailPanel.tsx:1188-1195` 同时挂 `pointerup` / `pointercancel` / `lostpointercapture`，`end()` 统一 `removeEventListener`；`:1202` 卸载时 `dragCleanup.current?.()` | 与用例描述一致 |
| D-004 | **FAIL** | `DetailPanel.tsx:1459-1465`：标题渲染 `{displayName(family)}`，点击却 `copyName(family.name, …)`；且只写 `data-hint-text={t("detail.copyNameHint")}`，**无 aria-label** | 详见 §3 |
| D-005 | PASS | `StarRating.tsx:133-140` `const undo = favorite && rating > 0; toggleFavorite(); setRating(family, undo ? 0 : 1)`；`:155-190` 浮层 5 星 + `:199-212` 清除 | 与 CARD-05 同组件同语义 |
| D-006 | PASS | `DetailPanel.tsx:1474` `aria-label={t("detail.close")} onClick={() => select(null)} data-hint="hint.closeDetail"` | — |
| D-007 | PASS | `DetailPanel.tsx:1520-1526` `family.partial ? t("detail.partial",{active,total}) : t(family.active?…)`；`:1531` `disabled={!family.deactivatable}` | 三态 + 系统族禁用齐 |
| D-008 | PASS | `DetailPanel.tsx:1390-1399` `family.faces.every(f => sn.entries.some(e => e.key === faceKey(f)))`；`:1552-1559` `toggleFamilyInSnapshot` + `snapAdd/snapRemove` | 整族口径正确 |
| D-009 | PASS | `DetailPanel.tsx:1597` `setAxisValues(...)`；`:1401-1406` `variation` 只喂 `fontVariationSettings`；`:1213-1220` 换族 `setAxisValues({})` | 不落盘、不写文件 |
| D-010 | PASS | `DetailPanel.tsx:273` `dirty = axes.some(…)`，`:295` `{dirty && <button … onReset>}` `data-hint="hint.axisReset"` | — |
| D-011 | PASS | `DetailPanel.tsx:174` `const DEFAULT_ON = new Set(["liga","calt"])`；`:1375` `setFeatures(tags.filter(t => featureLabel(t) !== null))`；`:1611-1619` overrides | 只渲染报告的特性 |
| D-012 | PASS | `DetailPanel.tsx:1621` `onReset={() => setFeatureOverrides({})}`；`:216-220` `hint.featReset` | — |
| D-013 | PASS | `DetailPanel.tsx:1683-1695` `{lead.postscriptName && (… copyName(lead.postscriptName …))}` | 无则整行不渲染 |
| D-014 | 待人工 | 前端 `DetailPanel.tsx:1359-1365` `ipc.openLocalFile(joinPath(...))` → catch `toast.error(t("toast.openFileFailed"))`；后端 `lib.rs:1548` `if !p.is_file() { return Err(...) }` | 人看：先把 OFL.txt 删掉再点该文件名，应是 toast 而不是系统错误框 |
| D-015 | PASS | `DetailPanel.tsx:1330` `ipc.fontLicenseFetch(forFamily, postscripts, writableDirs)`；`:1734` 三态文案；后端 `lib.rs:1506-1513` 目录先否定、`search_license` 双命中才写 | 双严格命中在后端 `online/github.rs` |
| D-016 | PASS | `DetailPanel.tsx:1309-1319` `licenseReqGen` 换族 `++`；`:1331/:1342/:1345` 每处 `gen !== licenseReqGen.current` return | 用例行号 1302‑1317 → 实际 1304‑1354 |
| D-017 | 待人工 | `DetailPanel.tsx:1741-1752` `ipc.revealInFolder(lead.path)` | 人看：系统族退化为打开父目录且不报错 |
| D-018 | 待人工 | `DetailPanel.tsx:1772-1779` `onClick={() => void exportFamily(family, lead?.path)}`；`lib/menus.tsx:66` `ipc.exportFontFolder(first, dest, paths)` | 人看：选中库子目录里的族 → zip 里含许可证文件 |
| D-019 | PASS | `lib/menus.tsx:60-72` `if (r.scope === "single" \|\| r.scope === "family") toast.success(t("toast.exportedFolderFamily" \| "toast.exportedSingleFont"))` | 退化路径有 toast 说明 |
| D-020 | PASS | `DetailPanel.tsx:86-88` `className="style-row style-selected" aria-pressed={selected}`；`:1788` `selected={lead?.id === face.id}`；`:1225-1229` lead 决定预览/字形/特性 | 单选语义由 lead 唯一值保证 |
| D-021 | PASS | `DetailPanel.tsx:108-117` `exportFace(face.path, pathBasename(face.path))`；`lib/menus.tsx:87-99` 成功后 `toast.success(t("toast.fontExported"))`；`:107` aria-label `detail.exportFace` | — |
| D-022 | PASS | `DetailPanel.tsx:127` `aria-label={t("menu.faceActions",{name:face.style})}`；`:129-140` `onClick` 与 `Enter`/`Space` 都 `openContextMenuAt(… buildFaceMenu(familyData, face))` | — |
| D-023 | PASS | `DetailPanel.tsx:1080-1089` `ipc.revealInFolder(path)` + `{pathBasename(path)}` | 文案为基名 |
| D-024 | PASS | `DetailPanel.tsx:1113` `onChange={(on) => void setFontFileActive(path, on)}`；`:1067` `canToggle = !isSystem && faces.some(f=>f.deactivatable)`；`:1104-1105` 系统族只给保护说明 | 文件级 ✔ |
| D-025 | 待人工 | `DetailPanel.tsx:1116-1122` `uninstallFontFile(path)`；`fontStore.ts:2929-2932` 系统族 `warnSystemFont()` 直接返回 | 人看：非系统文件进回收站、系统文件不渲染按钮 |
| D-026 | 待人工 | `DetailPanel.tsx:310` `createBoundedMap<string, number[]>(100)`；`:311` `GLYPH_LIMIT = 512`；`:353` `cps.slice(0, GLYPH_LIMIT)`；`:371-374` 复制 + `glyph.copied` | 人看：点字符格落剪贴板与 toast 文案 |
| D-027 | PASS | `DetailPanel.tsx:382-386` `{cps.length > GLYPH_LIMIT && !showAll && <button className="glyph-more" …>}` | 仅 >512 渲染 |
| D-028 | PASS | `DetailPanel.tsx:1829-1836` `{lead.copyright && (… t("detail.copyright") … <p>{lead.copyright}</p>)}` | 纯展示，无 onClick |
| D-029 | PASS | `DetailPanel.tsx:418` 选项表只含 4 项（无 paid）；`:464-481` `role="radio" aria-checked tabIndex`；`:440-462` 方向键 + Home/End + roving focus；`fontStore.ts:5136` `syncFamilyCopyright` | paid 不可新选 ✔；单测 `batchDE_logic` D-029 绿 |
| D-030 | 待人工 | `fontStore.ts:5134-5141` `ipc.syncFamilyCopyright(family,status).then(res => res.renamed>0 && scheduleCopyrightRescan)` | 人看：磁盘目录名后缀 + 刷新后一致 |
| D-031 | PASS | `DetailPanel.tsx:483-498` 日期控件 `copyright.expiryDate` + `!expiry && copyright.expiryForever`；`:511` `{expired && t("copyright.expired")}` | — |
| D-032 | PASS | `DetailPanel.tsx:499-508` `{expiry && <button … setCopyrightExpiry(family, null)>}`；`fontStore.ts:5163-5172` 落盘 | 仅在有日期时渲染 |
| D-033 | 待人工 | `DetailPanel.tsx:550-558` `{licenseUrl && <button … openUrl(licenseUrl)>}`，`:553` `aria-label={t("license.openPage")}` | 人看：系统浏览器打开 |
| D-034 | PASS | `DetailPanel.tsx:567-572` `license.length > 180 && <span>{t(expanded ? "license.less" : "license.more")}</span>` | ≤180 不渲染 |
| D-035 | PASS | `DetailPanel.tsx:772-778` `const next = draft.trim().toLowerCase(); … setFamilyTags(family, [...tags, next])`；`fontStore.ts:3302` `ipc.setTags` | 单测 D-035/036 绿 |
| D-036 | PASS | `DetailPanel.tsx:972` `<button aria-label={t("tag.addAria")} onClick={add} disabled={!draft.trim()}>` | — |
| D-037 | PASS | `DetailPanel.tsx:860-865` `setFamilyTags(family, tags.filter(x => x !== tag))`；`fontStore.ts:3281-3312` 只写本族 | 单测 D-037 绿 |
| D-038 | PASS | `DetailPanel.tsx:791-808` chip 只有 `initial/animate/exit/transition`，注释明写不能加 `layout` | — |
| D-039 | PASS | `DetailPanel.tsx:789` `const expirable = canSetExpiry(tag)`；`:832` `{expirable && (<button className="tag-expiry-btn" …>)}`；`tagExpiry.ts:67` | 自动标签不给日期 |
| D-040 | PASS | `DetailPanel.tsx:847-854` `if (expiryNeedsConfirm(n) && !tagExpiry[tag]) { … setExpiryWarn({tag,count:n}) }`；`:874-896` 继续/取消；`tagExpiry.ts:54-58` 阈值 2 | 每次点都问（无记忆） |
| D-041 | PASS | `DetailPanel.tsx:939` `setTagExpiry(expiryTag, …)`；`fontStore.ts:5173-5182` `persistPrefs`；`:5183-5201` `sweepExpiredTags` 逐个 `removeTagEverywhere` | 单测 D-083 覆盖 sweep 纯函数 |
| D-042 | PASS | `DetailPanel.tsx:641-644` `addable = available.filter(([n]) => !tags.includes(n)).length`；`:988` `{addable > 0 && <span className="tag-pick-badge">{addable}</span>}` | — |
| D-043 | PASS | `DetailPanel.tsx:999-1001` `if (e.key === "Enter" && picked.length > 0) commitPicked()`；`:671-710` `fitPicker` + resize 重算 | — |
| D-044 | PASS | `DetailPanel.tsx:653-657` `closePicker` 同时 `setPicked([]); setPq("")`；`:746-760` 点外部/Esc；`:1007` `tag.pickClose` | — |
| D-045 | PASS | `DetailPanel.tsx:1020-1035` `applied` → `aria-disabled` + `disabled` + `title={t("tag.pickApplied")}`，仍进 `visible` 列表 | 不隐藏 ✔ |
| D-046 | PASS | `DetailPanel.tsx:1011-1014` `available.length === 0 ? t("tag.pickEmpty") : t("tag.pickNoMatch")` | 两态不混用 |
| D-047 | PASS | `DetailPanel.tsx:1046` `disabled={picked.length === 0}`；`:762-770` 批量一次 `setFamilyTags` | 判据=勾选数 0（见 X-023 的宽严问题不在本条范围） |
| D-048 | PASS | `DetailPanel.tsx:915-921` `onClick={() => denyAutoTag(family, d.tag)}`；`fontStore.ts:3248-3256` 写 `denied` + `persistPrefs` | 刷新后不复现 |
| D-049 | PASS | `DetailPanel.tsx:926-931` `onClick={() => clearAutoTagDenials(family)}`；`fontStore.ts:3271-3279` | — |
| D-050 | PASS | `DetailPanel.tsx:403` `onBlur={() => draft !== saved && void setFamilyNote(family, draft)}`；`fontStore.ts:4379-4391` | 无变化不写盘 ✔ |
| D-051 | 待人工 | `DetailPanel.tsx:1863-1875` `{canUninstall && <button data-hint="hint.uninstall" … uninstallFamily>}`；`fontStore.ts:3064-3083` `ipc.uninstallFonts(items)` | 人看：整族进回收站、全系统族无按钮 |
| D-052 | PASS | `DetailPanel.tsx:1213-1220` `useLayoutEffect` on `[selectedFamily]`：`setStyleId(null); setAxisValues({}); setFeatureOverrides({})` | 不跨族残留 |
| D-053 | PASS | `TagDock.tsx:293-300` `showingPinned = pinned` + `togglePin`；`:519-532` 头部 `role="button" tabIndex={0} onClick={togglePin}` + `Enter/Space`；`:524-525` `tag.pinAria/unpinAria` + `tag.pinHint/pinnedHint` | 选中标签不自动撑开（`:204-205`） |
| D-054 | PASS | `TagDock.tsx:541-553` `aria-label={t("tag.filterClear")}` `onClick={e => {e.stopPropagation(); setNav({kind:"library"})}}` | — |
| D-055 | PASS | `TagDock.tsx:566` `{total > 8 && (<BlinkCaretInput …>)}`；`:574-576` `onFocus setFocusHold(true) / onBlur false` | — |
| D-056 | PASS | `TagDock.tsx:50-66` `PIN_KEY="zfm.tags.pinned"` + `loadPinned/savePinned`；`:579-587` `tag.pin/pinned` 切换 | — |
| D-057 | PASS | `TagDock.tsx:324-331` `targets.length === 0 → toast.info(t("toast.tagNeedFonts"), …)`，否则 `setBulkTagFor(targets)`；`:588-592` `aria-label={t("tag.addAria")}` | — |
| D-058 | PASS | `TagDock.tsx:349-351` `setNav(activeTag === name ? {kind:"library"} : {kind:"tag",tag:name})`；`:416-419` `role="option" aria-selected` | 再点回字体库 ✔ |
| D-059 | PASS | `TagDock.tsx:420-430` `Enter`/`" "` → `pickTag`；`F2 && !isAuto` 才开编辑卡 | 自动行不可 F2 ✔ |
| D-060 | PASS | `TagDock.tsx:448-459` `aria-label={t("tag.moreAria",{tag:name})} title={t("tag.edit")}` → `openEdit` | 见 §4-2：自动行也有这个按钮 |
| D-061 | PASS | `TagDock.tsx:354-381`：首项 `tag.menuUnfilter/menuOnly`，`!isAuto` 才 push `tag.edit`，最后 `isAuto ? t("tag.deny") : t("menu.removeTagEverywhere",{tag})` danger | 结构吻合；**危险项直连 `purgeTag`，绕过确认链** → §4‑1 |
| D-062 | PASS | `TagDock.tsx:431-435` `onMouseDown … if (e.button === 2) setMenuHold(true)`；`:436-441` contextmenu 再置一次；`:196-198` 菜单关才释放 | — |
| D-063 | PASS | `TagDock.tsx:302-308` `toggleGroup` + `saveClosed`（`CLOSED_KEY`）；`:636` `isClosed = !needle && closed.has(g.name)`；`:670-672` 计数取 `g.items.reduce(…)` 与折叠无关 | — |
| D-064 | PASS | `TagDock.tsx:658-669` 分组 ⋯ `aria-label={t("tag.groupEdit")}`；`:383-396` 右键两项（`tag.groupEdit` / `tag.groupDissolve`） | 结构吻合；**解散分组直连 `deleteTagGroup`，绕过确认链** → §4‑1 |
| D-065 | PASS | `TagDock.tsx:337-347` `dockMenu` 只有 1 项 `tag.newGroup`；`:628-632` 空白处 contextmenu | — |
| D-066 | PASS | `TagDock.tsx:310-315` `commitGroup → newTagGroup`；`:606-613` `Enter` 提交 / `Esc` `stopPropagation` 取消；`:604` `tag.newGroupPlaceholder` | — |
| D-067 | PASS | `TagDock.tsx:691-711` 自动区标题 toggle + `autoSections.map`；`:477-509` 按 `NAMESPACES` 分节；`:696` `tag.autoSectionHint` | — |
| D-068 | PASS | `TagDock.tsx:692-702` 点标题开合；行 `onClick=pickTag`、`onContextMenu=tagMenu`→`removeTagEverywhere`（`fontStore.ts:3325-3339` 自动标签转 `denyAutoTag` 写 prefs）；`:276-282` 自动行只来自 `autoOnly`，不落库 | — |
| D-069 | PASS | `TagDock.tsx:793-802` `commitName` → `renameTag/renameTagGroup`（后端合并、回来回读真值：`fontStore.ts:3420-3447`）；`:760` 卡片内部用 `current` | — |
| D-070 | PASS | `TagDock.tsx:33-44` 10 个语义色键；`:848-852` `const next = color === c ? null : c; setTagColor(current,next)`；`fontStore.ts:3380-3395` 只存键 | — |
| D-071 | PASS | `TagDock.tsx:863-883` `role="radiogroup"` + 每项 `role="radio" aria-checked={meta?.group === g.name}` | 互斥 ✔ |
| D-072 | PASS | `TagDock.tsx:894-901` `Enter` → `setTagGroup(current, newGroup.trim())`；`fontStore.ts:3406-3411` 组不存在先补一行 | — |
| D-073 | PASS | `TagDock.tsx:911-924` 底部危险按钮 → `requestPurgeTag(current)` / `requestDeleteTagGroup(current)` 后 `onClose()`；`fontStore.ts:3536-3539` → `pendingDestructive`；`:4182-4187` 确认后 `purgeTag` | 用例「无二次确认（现状）」已过期：2.9.0 起走确认链（见 §5‑1） |
| D-074 | PASS | `TagDock.tsx:925-927` `onClick={onClose}`（`tag.done`）；所有改动都是即时 `setTagColor/setTagGroup`，无草稿 | — |
| D-075 | PASS | `TagDock.tsx:775-791` 外部 mousedown + capture 阶段 `keydown`（`true`）`Escape` → `onClose`；`:135-148` `closeEdit` 还原焦点（退回 `[data-tag-row]`） | — |
| D-076 | PASS | `CompareOverlay.tsx:72-84` Esc + `isTopLayer()` 守卫；`:100` `onClick={closeCompare}`；`:115` 关闭按钮 `compare.close` | 三路齐 |
| D-077 | PASS | `CompareOverlay.tsx:124-128` `const next = compare.filter(…); if (next.length < 2) closeCompare(); else openCompare(next)`；`:28` 每列一个 `compare.remove` | — |
| D-078 | PASS | `fontStore.ts:4643` `openCompare: families => set({ compare: families.slice(0, 4) … })`；`CompareOverlay.tsx:13` `COMPARE_SIZES=[14,24,40]`；`:54-57` `detail.stylesCount` + 格式 | 用例行号 4542 → 4643 |
| D-079 | 待人工 | `CompareOverlay.tsx:119` `--cols` 由列数给出 | 人看：4 列等宽不重叠、长名不撑破、Esc 后选中保留 |
| D-080 | PASS | `lib/rating.ts:11-13` `isRating` 严格 1–5 整数；`fontStore.ts:5102-5111` 非法值 `delete next[family]`（清除，不是夹取） | 用例「越界值被夹」措辞不准 → §5‑3 |
| D-081 | PASS | `lib/license.ts:369-391` `familyCopyrightClass(faces, override)` 先吃手动覆盖，`manualCls === "paid" → copyright.paidBadge`，`expired → copyright.expired` | 单测 D-081 三条绿 |
| D-082 | PASS | `lib/tagVocabulary.ts` `isAutoTagId`/`namespaceOf`（`TagDock.tsx:12` 引用）；`lib/tagLabels.ts` `tagLabel`；单测「词表每条在 9 语言非空」绿 | — |
| D-083 | PASS | `lib/tagExpiry.ts:26/42/56/67/79` `isTagExpired`/`parseTagExpiry`/`expiryNeedsConfirm`/`canSetExpiry`/`sweepTagResult` | 单测 D-083 绿（含不修改输入） |
| D-084 | 待人工 | `DetailPanel.tsx` 12 段顺序：head/specimen/activate/snapshot/waterfall/axes/features/meta/styles/conflicts/glyphs/copyright/status/license/tags/notes/uninstall | 人看：面板 348 宽截图，无横向滚动、最窄控件不裁 |

### 2.2 批次 E（设置面板 / 更新 / 插件中心 / API‑MCP / 运行时）

| ID | 结论 | 证据（file:line + 片段） | 备注 |
|---|---|---|---|
| E-001 | PASS | `SettingsOverlay.tsx:1116` 遮罩 `onClick={() => setSettingsOpen(false)}`；`:1128` 面板根 `onClick={(e) => e.stopPropagation()}` | 单测 E-001/002 绿 |
| E-002 | PASS | `SettingsOverlay.tsx:710-720` capture `keydown`，`isTopLayer()` + `e.stopImmediatePropagation(); setSettingsOpen(false)` | 用例行号 705‑721 → 705‑721 一致 |
| E-003 | PASS | `SettingsOverlay.tsx:713` `if (recording) return; // 录制中由录制监听器处理` | — |
| E-004 | PASS | `SettingsOverlay.tsx:1031-1036` `navShown` 过滤（`t(item.label)` 或 `kw`）；`:1062-1081` 扫 `.set-group[data-section] .settings-row` 的 `.settings-label`；**:1073-1075 行内 `button` 文案也进索引（X-020）**；`:1142` `settings.searchPlaceholder` | 覆盖行内按钮文字 ✔ |
| E-005 | PASS | `SettingsOverlay.tsx:1038-1040` 注释 + `show()` 只按 `section`，搜索不触发 `setSection` | 不做边打边跳 |
| E-006 | PASS | `SettingsOverlay.tsx:85-92` kw 含 `dedupe / 去重 / registry / 注册表` 等中英双搜词 | — |
| E-007 | PASS | `SettingsOverlay.tsx:1146-1153` `aria-label={t("settings.searchClear")}` `onClick={() => setSettingQuery("")}` | — |
| E-008 | PASS | `SettingsOverlay.tsx:81-116` 6 项（`navGeneral/library/navIntegrations/libraryData/appearance/navUpdate`）；`:1165` `aria-current={section === item.key && !needle ? "page" : undefined}`；`:1166-1169` 切页同时 `setSettingQuery("")` | — |
| E-009 | PASS | `SettingsOverlay.tsx:1086-1104` `jumpToRow`：`scrollIntoView({block:"center"})` + `set-row-flash`，`:1102` `setTimeout(…, 1100)` | 用例 1164‑1180 → 实际 1086‑1104 |
| E-010 | PASS | `SettingsOverlay.tsx:1208-1215` `aria-label/title={t("settings.close")}` `onClick={() => setSettingsOpen(false)}` | — |
| E-011 | PASS | `LanguageSelect.tsx:151-156` `role="combobox" aria-expanded aria-activedescendant`；`:108-143` `↑↓/Home/End/Enter/Esc`；`:176-241` `createPortal(… document.body)`；`:27-43` `above` 翻转 | — |
| E-012 | PASS | `LanguageSelect.tsx:102-106` `setLocalePref`；`fontStore.ts:4917-4921` `applyLocalePref` + `persistPrefs` | 热切换不重启 |
| E-013 | 待人工 | `SettingsOverlay.tsx:39-40` `TRANSLATE_GUIDE_URL = .../FontManager/blob/main/docs/TRANSLATING.md`；`:1239` `openUrl(…)`；`:1242` `settings.translateGuide` | 人看：仓库确实存在该文件、打开成功 |
| E-014 | 待人工 | `SettingsOverlay.tsx:42` `REQUEST_LANGUAGE_URL = .../issues/new`；`:1247` | 人看：落点是本项目 issue 新建页 |
| E-015 | PASS | `SettingsOverlay.tsx:1269-1273` `setCloseToTray(on)`；`fontStore.ts:5250-5253` `persistPrefs` | 与 A-017 联动 |
| E-016 | 待人工 | `SettingsOverlay.tsx:1282-1306` 读取代次 + 保存代次 + 串行链；`:1296-1302` 失败回读真实值并 `toast.error(t("toast.autostartFailed"))` | 人看：断网/权限被拒时 UI 回填到系统真实状态 |
| E-017 | 待人工 | 同上 | 人看：注册表 Run 项真出现/消失 |
| E-018 | PASS | `App.tsx:601` `if (!useFontStore.getState().startMinimized) void getCurrentWindow().show();` | 单测 E-018 绿 |
| E-019 | PASS | `fontStore.ts:2548-2577` `restoreLastActivation` → `ipc.setFontsActive(missing, true, false, false)`（record=false） | 单测 E-018/019 绿 |
| E-020 | PASS | `SettingsOverlay.tsx:729-747` 录制 effect：`preventDefault + stopImmediatePropagation`，`hotkeyFromEvent` → `setQuickbarHotkey`；`:1344` `settings.quickbarHotkeyRecording` | — |
| E-021 | PASS | `SettingsOverlay.tsx:735-738` `if (e.key === "Escape") { setRecording(false); return; }` | — |
| E-022 | PASS | `SettingsOverlay.tsx:725-727` `if (!openState) setRecording(false)` | — |
| E-023 | PASS | `SettingsOverlay.tsx:1346-1355` `quickbarHotkey.label !== DEFAULT_HOTKEY.label && !recording` 才渲染，点击 `setQuickbarHotkey(DEFAULT_HOTKEY)` | — |
| E-024 | PASS | `App.tsx:710` 热键处理只在速览分支（`src/App.tsx` 内 `quickbarHotkeyOpens` 判定）；`:1359-1367` 开关 `settings.quickbarHotkeyOpens` | 单测 E-024 绿 |
| E-025 | PASS | `SettingsOverlay.tsx:1380-1386` `updateSettings({...settings, watchEnabled: on})`；`fontStore.ts:4657` `updateSettings` → `set_settings` | — |
| E-026 | PASS | `SettingsOverlay.tsx:1393-1398` `autoActivateImports`；后端 `lib.rs:478` `auto = state.auto_activate_imports && result.installed.len() < 64` | >64 不自动启用 ✔ |
| E-027 | 待人工 | `SettingsOverlay.tsx:1411-1422` `data-hint="hint.removeFolder"`，`extraDirs.filter(d => d !== dir)` | 人看：只是清单移除，文件仍在 |
| E-028 | PASS | `SettingsOverlay.tsx:1428` `disabled={scanning}`；`:749-753` `if (!dir \|\| settings.extraDirs.includes(dir)) return;` | 重复静默忽略 ✔ |
| E-029 | 待人工 | `SettingsOverlay.tsx:1451-1455` `ipc.openFolder(defaultLibDir)`（不是 reveal） | 人看：落在默认库目录而不是桌面 |
| E-030 | PASS | `SettingsOverlay.tsx:835-838` `setCustomDirEnabled` → `libraryDirEnabled`；`:1446`/`:1461`/`:1494` `customDirActive ? "" : "settings-dim"` | 视觉降级、不清数据 |
| E-031 | 待人工 | `SettingsOverlay.tsx:69` `MAX_LIBRARY_DIRS = 3`；`:1474` `disabled={libraryDirs.length >= MAX_LIBRARY_DIRS}`；`:1476-1479` 达上限给 `settings.libraryLimit` 提示 | 人看：与后端 `store::MAX_LIBRARY_DIRS` 同为 3 |
| E-032 | PASS | `SettingsOverlay.tsx:783-786` `if (libraryDirs.includes(picked)) { toast.info(t("settings.libraryAlreadyListed")); switchLibraryDir(picked); return; }` | 不新增重复项 ✔ |
| E-033 | 待人工 | `SettingsOverlay.tsx:1511-1519` 仅非当前库渲染「切换」按钮；`:764-767` `switchLibraryDir` → `updateSettings` | 人看：切换后重扫并只显示一列当前库 |
| E-034 | PASS | `SettingsOverlay.tsx:1524-1526` `ipc.openFolder(dir)`；`:1522` `settings.libraryReveal` | — |
| E-035 | 待人工 | `SettingsOverlay.tsx:816-833` `removeLibraryDir`：`libraryDir === dir ? next[0] : …`；不删文件 | 人看：移除当前库顺延第一个 |
| E-036 | 待人工 | `SettingsOverlay.tsx:551-563` `apiSetEnabled` → 回读 `apiStatus` → `toast.success(t("toast.apiOn",{port}))`；`:1558` 默认关（`on={!!api?.enabled}`） | 人看：默认不起监听、toast 端口与实际一致 |
| E-037 | PASS | `SettingsOverlay.tsx:529-549` 空串→`want = 0`；非法 `toast.error(t("toast.apiPortInvalid"))` 并 `setPortDraft(原值)`；`:1591` `settings.apiPortAuto` | — |
| E-038 | PASS | `SettingsOverlay.tsx:525-526` `portFellBack`；`:1574-1578` `t("settings.apiPortFallback",{port: requestedPort})` + 回读后的实际端口写回输入框（`:542-543`） | 文案只给「被占用的端口」，实际端口在输入框/标题里（§4‑6） |
| E-039 | PASS | `SettingsOverlay.tsx:220-224` `maskToken`；`:1609-1618` `showToken ? api.token : maskToken(api.token)` + `apiReveal/apiHide` | 默认掩码 ✔ |
| E-040 | 待人工 | `SettingsOverlay.tsx:596-604` `navigator.clipboard.writeText(api.token)`（真实令牌）+ toast | 人看：粘贴得到明文而非掩码 |
| E-041 | 待人工 | `SettingsOverlay.tsx:606-614` `ipc.apiResetToken()` → 回读 + `toast.tokenReset`；`ipc.ts:747` | 人看：旧令牌 curl 返回 401 |
| E-042 | PASS | `SettingsOverlay.tsx:1587-1594` `setDangerous`；后端 `api.rs:646-667` 总闸 `if !cfg.dangerous` + `client_allowed`；`:685-689` 两闸串联 | 与关系 ✔ |
| E-043 | PASS | `SettingsOverlay.tsx:1646-1656` 清单 = `api` + `mcp` + `plugins.map` + 具名 `api:/mcp:`；`:1660-1669` checkbox → `api_set_dangerous_allow` | — |
| E-044 | PASS | `SettingsOverlay.tsx:568-576` 正则 `^[a-z0-9._-]+:[a-z0-9._-]+$`，不匹配 `toast.error(t("settings.apiClientAddBad"))`；`api:foo` 通过 | 正则比用例写的「api/mcp 前缀」更宽 → §4‑5 |
| E-045 | 待人工 | `api.rs:425` `TcpListener::bind(SocketAddr::from((Ipv4Addr::LOCALHOST, port)))`；`:880-907` Host 白名单 | 人看：同网段另一台机器连不上 |
| E-046 | 待人工 | MCP 端点由 API 提供，未开 API 时无监听 | 人看：握手 + tools/list |
| E-047 | 待人工 | `SettingsOverlay.tsx:629-642` `pluginInstallZip` → `refreshPlugins()` → toast | 人看：覆盖安装后 config/secret/state 保留 |
| E-048 | PASS | `SettingsOverlay.tsx:645-652` `if (next.length === 0) toast.error(t("toast.pluginsScanEmpty")) else toast.success(…)` | 必有反馈 ✔ |
| E-049 | 待人工 | `SettingsOverlay.tsx:2570`(实为 `:1720`) `onClick={() => void ipc.pluginsOpenDir()}`；文案 `settings.pluginsOpenDir` | 人看：资源管理器打开插件目录 |
| E-050 | 待人工 | `SettingsOverlay.tsx:654-663` `pluginSetEnabled` → toast → `finally { await refreshPlugins() }`；`:1773-1777` 每行一个 PillToggle | 人看：失败也刷清单 |
| E-051 | PASS | `SettingsOverlay.tsx:1769` `onContextMenu={(e) => openPluginRowMenu(e, p)}` → `pluginMenu.tsx:52` `buildPluginMenu(p,{source})`；`:24` `source = opts.source ?? "plugin-row"`；`:31` `pluginInvoke(p.id,"context-menu",{menu,source})`；`:1708` `settings.pluginsRowHint` | — |
| E-052 | PASS | `SettingsOverlay.tsx:1814-1827` 仅 `p.error` 时渲染；`ipc.logFilePath().then(p => ipc.openFile(p)).catch(toast.error)`；文案 `settings.pluginsOpenLog` | — |
| E-053 | PASS | `SettingsOverlay.tsx:1830-1843` `disabled={!p.running}`，hint 非运行给 `settings.pluginsSettingsOff`；点击 `openPluginSettings(p)` | — |
| E-054 | 待人工 | `SettingsOverlay.tsx:1846-1853` 每行一个 `ipc.openFolder(p.dir)` | 人看：打开该插件自己的目录 |
| E-055 | PASS | `SettingsOverlay.tsx:1884-1898` `Math.min(100, Math.max(0, Math.round(received/total*100)))`；`:1924` 下载中 `disabled`；`:1931-1933` `pluginCenterDownloadingShort` | 0–100 夹取 ✔ |
| E-056 | PASS | `SettingsOverlay.tsx:437-441` `window.dispatchEvent(new CustomEvent(OPEN_WORKSHOP_EVENT))`；`PanelHost.tsx:70-74` 唯一监听 → `openWorkshop` | 与标题栏同一入口 |
| E-057 | PASS | `SettingsOverlay.tsx:1911-1918` 卸载按钮 `disabled={workshopDownloading}`；`:423-435` `workshopPanelUninstall` + `announceWorkshopPanel()` | — |
| E-058 | PASS | `PluginCenterAutoUpdate.tsx:26` `setOn(p?.pluginCenterAutoUpdate !== false)`（默认开）；`:48-51` `setPrefs({pluginCenterAutoUpdate:next})`，失败 `setOn(!next)` | 关掉后不发请求（后端同口径，见文件头注释） |
| E-059 | PASS | `SettingsOverlay.tsx:1944` `{!IS_LINUX && (…)}`；`:1958-1962` `updateSettings({affinityEnabled})` 后 `refreshAffinityConnection()`；`:1970-1975` `affinityDeactivateOnQuit` | Linux 不渲染 ✔ |
| E-060 | PASS | `SettingsOverlay.tsx:170-193` `AffinityStatusRow` 独立订阅；`:694-698` `setInterval(pollAffinityLink, 2000)`；三态文案 `affinityDisabled/affinityChecking/affinityOnline/affinityOffline` | 2s 轮询 ✔ |
| E-061 | 待人工 | `SettingsOverlay.tsx:1992-1999` `updateSettings({onlineFontsEnabled:on})`，`if (!on) useFontStore.setState({onlineFamilies:null, onlineDetail:null})` | 人看：侧栏「在线」入口消失、此后不再发网络请求 |
| E-062 | PASS | `SettingsOverlay.tsx:52` `EXPORT_FONTS_KEY="zfm.exportFonts"`；`:2013-2024` checkbox 写 localStorage；`:2028-2032` `exportFonts && lastPackAt !== null && settings.lastPackAt` | 不进 state.json ✔ |
| E-063 | 待人工 | `SettingsOverlay.tsx:978-1003` 勾选 → `.P-FontManager` + `setSettingsOpen(false)` 先关面板 + `exportLibraryPack`；否则 `.D-FontManager` + `exportLibraryData` | 人看：两种包内容与后缀 |
| E-064 | PASS | `SettingsOverlay.tsx:993-1002` 只有 `exportFonts` 才写 `LAST_PACK_AT_KEY`；`library_pack.rs:2,11-13` 单卷上限 2 GiB 自动分卷 | 纯数据包不记时间 ✔ |
| E-065 | 待人工 | `SettingsOverlay.tsx:1005-1026` 只按后缀做过滤器，`if (/\.(s\|p)-fontmanager$/i.test(src)) setSettingsOpen(false)`；注释「真正的类型按内容嗅探」 | 人看：改后缀后仍按内容分发 |
| E-066 | PASS | `SettingsOverlay.tsx:846-865` `dedupeFontLibrary(true)` → `if (r.moved === 0 && r.failed === 0) toast.info(t("settings.dedupeNone"), skippedNote)`（两类跳过原因拼接） | — |
| E-067 | 待人工 | `SettingsOverlay.tsx:867-868` 真跑后 `toast.success(t("settings.dedupeDone")) + rescan()` | 人看：真移到 `_重复字体/`、只移动不删除 |
| E-068 | 待人工 | `SettingsOverlay.tsx:875-890` `restoreDedupedFonts()` + `rescan()` | 人看：原位被占用则跳过该条 |
| E-069 | PASS | `SettingsOverlay.tsx:897-913` `registryRepair(true)` → `if (r.orphans === 0) toast.info(t("settings.registryRepairNone"))` | 只读 ✔ |
| E-070 | 待人工 | `SettingsOverlay.tsx:957-976` `armRegistryRepair`（`toast.info` + `setTimeout(…, 8000)` 复位）；`:2103-2107` 文案切 `settings.registryRepairRunArmed`；文件头 `:947-956` 明写不复用 DestructiveConfirmDialog | 人看：第一次不写注册表、第二次才写并备份 |
| E-071 | PASS | `SettingsOverlay.tsx:2122-2128` `disabled={scanning}` → `setResyncOpen(true)`；`:2127` `settings.labelResyncOpen` | — |
| E-072 | PASS | `SettingsOverlay.tsx:2142-2163` `role="radiogroup" onKeyDown={radioKeys}` + 3 项 `role="radio" aria-checked tabIndex`；`:200-213` `radioKeys` 焦点即选中；`fontStore.ts:4899-4903` `applyTheme + persistPrefs` | — |
| E-073 | PASS | `FrameGlowPicker.tsx:14-20` 5 档（accent/ink/paper/gray/none）`role="radio"` 互斥（`aria-checked={value === p.value}`）；`fontStore.ts:1352-1355` `if (v === FRAME_GLOW_NONE) { setProperty(widthVar,"0px"); removeProperty(colorVar) }` | 「无边框」= 宽度 0px，不是透明色 ✔ |
| E-074 | PASS | `fontStore.ts:1348-1352` `applyFrameBorder(which, v)` 变量名 `--frame-border-w-${which}` / `--frame-border-${which}`；`SettingsOverlay.tsx:2171/2178` 两个独立 `FrameGlowPicker pref="main"/"quick"` | 两边分开记 ✔ |
| E-075 | PASS | `SettingsOverlay.tsx:2191-2206` 二选项 `setMotionPref`；`App.tsx:1069/1085` `MotionConfig reducedMotion={motionPref === "reduced" ? "always" : "user"}`；显式接管 4 处：`DetailPanel.tsx:1154`、`FamilyCard.tsx:91`、`QuickBar.tsx:243`、`Onboarding.tsx:263`（+ `Titlebar.tsx:129`） | 双通道齐 |
| E-076 | PASS | `SettingsOverlay.tsx:2214-2218` `setTransparencyPref(on ? "reduced" : "full")`；`fontStore.ts:1320-1322` `dataset.transparency`；`app.css:7715-7723` `:root[data-transparency="reduced"] .detail/.settings-panel…` 换实心底 | 不是留 backdrop-filter |
| E-077 | 待人工 | `SettingsOverlay.tsx:2237-2252` 档位 `["auto",0.8,0.9,1,1.1,1.25]`；`:2226-2228` `uiScale === "auto" ? t("settings.uiScaleAutoSub",{percent: appliedScale*100})`；`fontStore.ts:5262-5270` `set_ui_scale` | 实际是 5 个数值档 + 自动 = 6 项（用例说「6 档 + 自动」→ §5‑4） |
| E-078 | 待人工 | `useQuickbarDock.ts:936/1107` `Math.round(QUICKBAR_WIDTH * scale)`；`fontStore.ts:848` `QUICKBAR_WIDTH = 472` | UI 最高 125%，**没有 150% 档**（§5‑4） |
| E-079 | PASS | `SettingsOverlay.tsx:2270-2285` 三档 `off/subtle/on` + `setSoundPref`；`fontStore.ts:4893-4897` `setSoundLevel + persistPrefs` | — |
| E-080 | PASS | `SettingsOverlay.tsx:233-274` `AutoTagSection`：统计 `settings.autoTagStats`（`{count:instances, families}`）；`fontStore.ts:3241-3246` `setAutoTagConfig({...cfg, enabled}) + persistPrefs` | 关掉后 `familiesFor` 缓存失效，不再派生 |
| E-081 | PASS | `UpdateSection.tsx:122-125` `setPrefs({updateCheck:on})`；`App.tsx:352` `if (prefs?.updateCheck === false) return;`（在 `checkUpdate` 之前） | 连版本号都不查 ✔ |
| E-082 | PASS | `UpdateSection.tsx:198-206` `disabled={busy \|\| downloading}` + `busy ? t("settings.updateChecking")`；`:113` `if (force && !silent) toast.error(t("settings.updateFailed"), …)` | 手点失败可见 ✔ |
| E-083 | PASS | `UpdateSection.tsx:140-177` `installLock` 一次性锁；`:166-168` `updateDownload` → `updateInstall`；`:147-149` 不可自动装 → `ipc.openUrl(info.url)`；`:211` `{!downloading && …}` 下载中整块隐藏；`:218-223` `updateDownload/updateInstallNow` | 6 条硬边界在文件头 `:31-53` |
| E-084 | PASS | `UpdateSection.tsx:127-133` `setPrefs({updateSkipped: info.latest})` + `toast.success(t("settings.updateSkipped",{version}))`；`:226-230` `info.hasUpdate && !info.skipped` 才显示「跳过」 | 文案体现为 toast + 按钮消失；依赖后端 `skipped`（X-022） |
| E-085 | PASS | `UpdateSection.tsx:190` `t("settings.updateCurrent") · APP_VERSION` 纯文本；`SettingsOverlay.tsx:2295-2307` `replayTour` = 关设置 + `startTour()`；`:2314-2319` 底栏只有 `settings.instantApply` 与 `settings.done`，无保存/应用 | 全面板无保存按钮 ✔ |
| E-086 | PASS | `LabelResyncDialog.tsx:118` `canApply`；`:193-199` 关闭按钮 `disabled={applying}`；`:93-116` 失败 `setReport(r)` + `toast.error(labelResync.partial)`，成功 `onClose()+rescan()`；`:212-217` `labelResync.apply` | 部分成功留在面板 ✔ |
| E-087 | 待人工 | `RuntimeManager.tsx:96-111` `window.confirm(t("settings.rtConfirmDelete",…))` + `window.alert(String(e))`；`ipc.ts:792/804/806` `runtimes_status` / `runtime_delete` / `runtime_download` | 人看：WebView2 里 `window.confirm` 是否真弹（X-008 的「恒返回 false」） |
| E-088 | 待人工 | 本轮只跑通 G1 等价（`node check-locales.mjs` → `OK`，9 语言 `complete`）与 `node --test tests/batchDE_*.test.ts`（91/91） | G2/G3/G4/G5 由主线执行：brief §4 明令禁止在本沙箱跑 `npm test/build`、`cargo`（抢锁） |

## 3. FAIL 明细

### D-004 详情面板「复制族名」复制的是族名键，不是界面上的显示名；且缺 aria-label
- 期望：点标题复制**显示名**（随界面语言，族名键不变）；就地「已复制」；`aria-label` 取 `detail.copyNameHint`。
- 实际：标题渲染 `displayName(family)`（随语言），但点击时复制 `family.name`（数据主键）；`detail.copyNameHint` 只挂在 `data-hint-text`（悬停气泡）上，没有 `aria-label`。
- 证据：`src/components/DetailPanel.tsx:1459-1465`
  ```tsx
  <button className="detail-title copy-name"
    onClick={() => copyName(family.name, t("copy.familyName"))}
    data-hint-text={t("detail.copyNameHint")}>{displayName(family)}</button>
  ```
  显示名来源：`src/lib/displayName.ts:14-17` → `displayFamilyName(family, activeLocale())`（`fontNames.ts` 按界面语言在 `localizedNames` 里取，确实可能与 `family.name` 不同，如「思源黑体」/「Source Han Sans」）。
- 影响：P2（低频但用户可见）。中文界面下点「思源黑体」标题，粘到的是英文名，与眼睛看到的不一致；屏幕阅读器读不到「点击可复制」的提示。
- 建议修法（最小变更）：`onClick={() => copyName(displayName(family), t("copy.familyName"))}`，并把 `detail.copyNameHint` 同时写成 `aria-label`（保留 `data-hint-text`）。

## 4. 可疑但未列入用例的发现

1. **【可能是 bug，P1】标签的两个「右键」入口绕过了确认链。** 「首轮 X-009 已把删标签/解散分组接到 `request*`」，但只接了编辑卡那一处（`TagDock.tsx:918-920`）。现状：
   - 标签行右键「从所有字体移除」→ `TagDock.tsx:377` `else void purgeTag(name)`；
   - 分组行右键「解散分组」→ `TagDock.tsx:393` `action: () => void useFontStore.getState().deleteTagGroup(name)`。
   同一动作两个入口，一个确认一个直接执行（正是 brief §3「重复入口」红线）。**交接文档说的「右键入口未改」属实**。
   对照：清空回收站 / 永久删单条 / 删快照 / 清快照 均已全量改到 `request*`（`grep` 结果只有 TagDock 这两处直连底层 action）。
   最小修法：`action: () => { if (isAuto) void removeTagEverywhere(name); else requestPurgeTag(name); }`、`action: () => requestDeleteTagGroup(name)`。
2. **【可能是 bug，P2】自动标签行也渲染「⋯」编辑入口**：`TagDock.tsx:448-459` 的 ⋯ 对 `isAuto` 行同样渲染（`row(..., true)` 见 `:707`），点开可给自动标签改名/改色/归组；而 F2 与右键都明确不给自动标签编辑（`:424`、`:365`）。口径不一致，且 `renameTag` 对未落库的名字无意义。
3. **【可能是 bug，P2】详情「全部导出」没有 `disabled` 条件**：`DetailPanel.tsx:1772-1779` 无条件渲染并直接 `exportFamily`。系统字族（`C:\Windows\Fonts`）或字族无自有字面时仍可点，只能靠后端 `scope=single` 兜底 + toast。用例里没有这一条，但它正是「导出按钮在空/无法打包时是否 disabled」的落点。
4. **【可能是设计选择，P2】`FrameGlowPicker` 有 `role="radiogroup"` + roving tabindex，但没有方向键处理**（`FrameGlowPicker.tsx:34-57`），与同页其它 `seg` 单选组（`radioKeys`，`SettingsOverlay.tsx:200-213`）不一致；键盘用户只能 Tab 进出。
5. **【可能是 bug，P2】具名客户端正则比设计宽**：`SettingsOverlay.tsx:570` `^[a-z0-9._-]+:[a-z0-9._-]+$` 接受 `foo:bar`，而用例与文档口径是 `api:` / `mcp:` 前缀。可加入 `foo:bar` 这种永不会被匹配的项（`api.rs:640-643` 只按 `class:` 前缀判）。
6. **【可能是设计选择，P3】** `settings.apiPortFallback` 只显示「被占用的端口」，新端口只出现在端口输入框里（`SettingsOverlay.tsx:1574-1578` + `:542-543`）；用例写的「+ 实际端口号」没有直接显示在提示里。

## 5. 用例本身的缺陷（供回写清单）

1. **D-073 的期望已过期**：写的是「无二次确认（现状，见 X-009）」。2.9.0 已接确认链（`TagDock.tsx:918-920` → `fontStore.ts:3536` → `DestructiveConfirmDialog`），现状是**有**二次确认。建议改期望为「点删除 → 弹确认框（`confirmDestructive.tagTitle/tagBody`）→ 确认后从所有字体移除并关闭卡片」。
2. **D-004 期望与实现不一致**，二选一：改实现的 `copyName(displayName(family))` + 补 `aria-label`（推荐），或把期望改成「复制族名键」。
3. **D-080 「越界值被夹」措辞错误**：实现是**丢弃/清除**（`fontStore.ts:5102-5111`、`rating.ts:11-13`），`tests/batchDE_logic.test.ts:39-40` 已注明这是方案缺陷。建议改成「越界/非整数一律按清除处理」。
4. **E-077 / E-078 档位与用例不符**：UI 只有 `auto / 80% / 90% / 100% / 110% / 125%`（`SettingsOverlay.tsx:2237`），既不是「6 档 + 自动」，也**没有 150% 档**，E-078 的「选 150%」无法执行。建议 E-077 改成「5 个数值档 + 自动档」，E-078 改成「选 125%」。
5. **E-088 与 brief §4 冲突**：用例要求本批跑 G2/G3/G4/G5，但作业须知禁止在本沙箱跑 `npm test` / `npm run build` / `cargo`（抢锁）。建议在用例里注明「门禁只由主线执行，复核人贴 G1 + 单测」。
6. **行号漂移**（结论仍 PASS，仅需刷新文档）：D-001 `1415-1421`→`1417-1428`；D-016 `1302-1317`→`1304-1354`；D-026 `305-311`→`310-311`；D-078 `fontStore.ts:4542`→`4643`；E-009 `1164-1180`→`1086-1104`；E-016 `1262-1295`→`1282-1306`；E-038 `525-526 / 1560-1564`→`525-526 / 1574-1578`；E-049 `:2570` 实际为 `:1720`；E-055 `1870-1884`→`1884-1898`；E-083 `UpdateSection.tsx:31-53` 为注释段（实现在 `:140-177`）。
7. **E-084 的「文案在 `updateSkip`/`updateSkipped` 间切换」不准确**：跳过后按钮消失、只弹一条 `settings.updateSkipped` toast（`UpdateSection.tsx:127-133`），并没有按钮文案切换态。
