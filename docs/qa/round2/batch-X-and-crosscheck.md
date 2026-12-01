# 批次 X 复核 + 全库交叉扫描（2.9.0 Round 2）

> 复核人：QA 复核员（批次 X + 交叉扫描）｜ 时间：2026-12-01 ｜ 基线：工作区 2.9.0（未提交，HEAD `52fc086`）
> 范围一：`docs/qa/test-plan-2.9.0.md` §8 批次 X（X-001…X-028，28 条）
> 范围二：`src/` 全库机器可判定扫描（死按钮 / i18n / CSS 类名 / 硬编码动效 / 吞错 / disabled）
> 约束遵守：未改 `src/` 任何文件、未启动 GUI、未跑 `npm test` / `pnpm build` / `cargo`；扫描脚本放在系统临时目录（`C:/Users/87557/AppData/Local/Temp/fm_scan_round2.py`），不入库。

---

## 0. 方法与可复现性

```bash
cd "E:/Users/87557/文档/wordbuddy/Manager 项目/FontManager"
python C:/Users/87557/AppData/Local/Temp/fm_scan_round2.py 1   # 死按钮
python C:/Users/87557/AppData/Local/Temp/fm_scan_round2.py 2   # i18n 对账
python C:/Users/87557/AppData/Local/Temp/fm_scan_round2.py 3   # CSS 类名
python C:/Users/87557/AppData/Local/Temp/fm_scan_round2.py 4   # 硬编码动效
python C:/Users/87557/AppData/Local/Temp/fm_scan_round2.py 5   # 空 catch（★标记本轮新增行）
python C:/Users/87557/AppData/Local/Temp/fm_scan_round2.py 6   # disabled 表达式
node check-locales.mjs                                          # 项目自带 i18n 体检（交叉验证）
git diff HEAD -- src/ | grep -c "^+"                             # 488
git diff HEAD -- src/ | grep "^+.*catch" | wc -l                 # 0
```

脚本要点（决定结论可信度的三件事，必须写清）：

1. **先剥注释再扫**。JSX 注释里出现 `<button>`（`FaceLine.tsx:118`、`QuickBar.tsx:252`）会直接变成假阳性——第一版脚本因此报 3 条「死按钮」。`strip_comments()` 把 `//`、`/* */` 替换为等长空格（保留换行与列号），字符串里的 `//` 不动。
2. **开标签边界按括号/引号深度收**，不能用「第一个 `>`」：`onClick={() => x(1)}` 里的 `=>` 会提前截断。
3. **i18n 必须做复数折叠**。本项目用 `key_one` / `key_other`（`i18n.ts:206-211` 按 `Intl.PluralRules` 选类），且**各语言需要的类不同**（ja/zh 只需 `_other`，ru 需要 one/few/many）。第一版「缺 `_one` 就算缺」得出的「ja/zh-TW 缺 17 条」全是假阳性，已作废。
4. **CSS 选择器提取要包含 `src/workshop/panel.css`、`src/setup/setup.css`**，否则 70+ 个 `.ws-*` 会被误判为「样式缺失」（已修）。

---

## 1. 结论汇总

### 1.1 第一部分：批次 X（28 条）

| 用例数 | 已修 | 未修（FAIL） | 不修（设计选择） | 仍需人工/裁定 |
|---|---|---|---|---|
| 28 | 13 | 6 | 6 | 3 |

- **已修 13**：X-001、X-002、X-003、X-004、X-005、X-010、X-012、X-020、X-022、X-023、X-025、X-026、X-028
- **未修 6（FAIL）**：X-006、X-009、X-011、X-016、X-021、X-027
- **不修（设计选择成立）6**：X-007、X-013、X-015、X-017、X-018、X-024（X-019 归人工）
- **仍需人工/裁定 3**：X-008（运行期）、X-014（产品口径）、X-019（运行期，已知限制）

### 1.2 第二部分：交叉扫描（6 类 + 1 项追加）

| 类目 | 命中 | 真问题 | 疑似误报 | 结论 |
|---|---|---|---|---|
| 1 死按钮 | 268 个交互元素（222 `<button>` / 33 `<motion.button>` / 13 `role="button"`），`type="submit"` 0 处 | **0** | 1（QuickBar 收起态，见 X-016） | 无「点了没反应」的裸按钮 |
| 2 i18n | 引用键 976 个 / 语言包 1377 键 | **0 条引用缺键**、**0 条语言间缺键**、**33 条死键**（X 批只列了 25 条） | 76 条（动态拼接前缀） | 接线健康；死键是历史债 |
| 3 CSS 类名 | TSX 静态类 823 / 样式表选择器 1110 | **1**（`.card-e3`） | 11（纯语义钩子，无样式也无害） | 无「规则整块丢失」 |
| 4 硬编码动效 | CSS 168 条 `transition`（157 用 `--t-*`）/ 27 条 `animation`；TSX 108 处 `transition=`（99 用 spring/ease 令牌） | **1 + 18** | 16 条 animation（转圈/呼吸，本就该裸） | CSS 侧基本干净，TSX 侧 exit 动画散落 |
| 5 吞错 | 空 catch 65 处、`catch { return 空值 }` 18 处（合计 83） | **本轮新增 0** | 83 全为存量 | 门禁 `check-silent-errors` 的判据成立 |
| 6 disabled 恒假/恒真 | 33 条表达式 | **0** | — | 全部为状态派生；X-023 的「假可用」已不可达 |
| 7（追加）不可逆操作确认链 | 6 类动作 × 全部 UI 入口 | **3 处绕过**（同一文件） | — | 见 §4.7，本轮最重要发现 |

---

## 2. 逐条结论（X-001…X-028）

| ID | 结论 | 证据（file:line + 片段） | 备注 |
|---|---|---|---|
| X-001 | **已修** | `SnapshotBar.tsx:111` `data-hint="hint.deleteSnapshot"`；`:113` `onClick={() => requestDeleteSnapshot(name)}`；另两个入口 `Sidebar.tsx:766`、`App.tsx:1029` 同一 `request*`；`fontStore.ts:4151-4157` 建 pending、`:4161` `confirmPendingDestructive` 分发 | 文案/提示/动作三信号已一致；三条入口走同一个框。文档 `82-91` 已漂到 `106-118` |
| X-002 | **已修** | `TrashView.tsx:41` `onClick={() => requestEmptyTrash()}`；`:66`（右键）、`:88`（行内）`requestDeleteTrashEntry(entry)`；`fontStore.ts:3224-3245` | 「无二次确认」已不成立。文档 `:36-43 / :82-91` → 实际 `41 / 66 / 88` |
| X-003 | **已修（改实现而非改文案）** | `App.tsx:967` `if ((e.key === "t" \|\| e.key === "T") && !inField && …)`，`:970` `getElementById("detail-tag-input")`；`DetailPanel.tsx:962-963` `id="detail-tag-input"`（`BlinkCaretInput.tsx:85,251` `…rest` 透传）；`en.json:810` 文案仍写「press T」 | 6 条护栏（compare/settings/help/无选中/无输入框）齐 |
| X-004 | **已修（文案侧）** | 9 份 `tour.plugins.body` 逐一核对，均已无「总开关 / master switch / Hauptschalter」语义（`en.json:1105`） | 但 4 个键 `settings.pluginsMaster*` / `toast.pluginsMaster*` 仍零引用 → 记入 X-011 死键 |
| X-005 | **已修** | `SearchSuggest.tsx:63` `export function tagSuggestHit(raw, label, q)`；`:174` `if (!tagSuggestHit(tag, tagLabel(tag, t), q)) continue;` | id 与显示名双侧命中。**用例描述对 TopBar 不成立**，见 §6-① |
| X-006 | **未修（FAIL）** | `fontStore.ts:645` 声明 / `:4045` 实现 `addActiveToCollection`，全仓**无调用方**；`menu.addAllToCollection`、`hint.collAddActive` 0 引用 | 死代码 + 死键，功能缺口未补 |
| X-007 | **不修（设计选择成立）** | `DetailPanel.tsx:897-904` 注释明示「用户 2026-11-14 明确不需要 ✓『认可成我的标签』」，自动标签只留 × | 但 `fontStore.ts:627` 声明 / `:3258` 实现 `allowAutoTag` 仍无调用方、`tag.acceptAuto` 0 引用 → 应删 |
| X-008 | **仍需人工** | `RuntimeManager.tsx:98` `!window.confirm(...)`；`:107`、`:119` `window.alert(String(e))` | **用例前提被削弱**：`src-tauri/capabilities/default.json:42` 已给 `"dialog:default"`（含 allow-confirm/message），不存在「命令被 ACL 拦」的失败模式。人要看：真机上 confirm 弹的是原生框还是 WebView2 脚本框、取消后是否真的不删 |
| X-009 | **未修（FAIL，部分修）** | 卡片已修：`TagDock.tsx:918-919` `requestPurgeTag / requestDeleteTagGroup`。**未修**：`:376-377` 右键「从所有字体移除」直接 `void removeTagEverywhere(name)` / `void purgeTag(name)`；`:393` 右键「解散分组」直接 `deleteTagGroup(name)` | 同一文件两套标准；四类入口未统一。这是本轮 **P1** 发现（见 §4.7） |
| X-010 | **已修** | `FontList.tsx:184-196` 行内只有 `if (!st.comparePicking) return;` 才 `preventDefault/stopPropagation`；`App.tsx:934-943` 全局 Space 的排除器 `:851` 只排 `button, a[href], select, [contenteditable]`——行是 `div[role=button]`，不被排除 | 两视图同键同效 |
| X-011 | **未修（FAIL）** | 用例列的 25 个键**全部仍在** `en.json` 且代码里 0 引用（逐键 `grep -F '"key"' src/**/*.ts*` 全 0）。`drop.title` 未渲染：`DropZone.tsx:140` 只有 `<div className="dropchoice-hint">{t("drop.sub")}</div>` | 另发现 8 条用例没列的死键，见 §4.2.3 |
| X-012 | **已修（部分）** | `QuickBar.tsx:1070-1072` `className={…qb-btn-on}` + `aria-pressed={autoHide}` + `aria-label={t("quickbar.autoHide")}`；图标 Pin / PinOff 双态 | 满足用例「aria-pressed + 提示句」之一。`quickbar.autoHideOff/On` 仍 0 引用（死键） |
| X-013 | **不修（记录项）** | `SettingsOverlay.tsx:1708` `data-hint-text={plugins.length > 0 ? t("settings.pluginsRowHint") : undefined}`；`:1775` 每行 `onContextMenu` 无条件挂 | 断言「空清单时无提示、行仍可右键」成立，未变 |
| X-014 | **仍需裁定** | 卡片 `FamilyCard.tsx:300-303` `card.stylesPartial`（x/y）；详情 `DetailPanel.tsx:1521` `detail.partial`（x/y）；列表 `FontList.tsx:216-222` 只有 `mixed={fam.partial}`，**无数字**（`PillToggle.tsx:22` 只给 `aria-checked="mixed"`） | 三处数字口径仍不齐；需产品拍板「列表是否必须出数字」 |
| X-015 | **不修（设计约束成立）** | `App.tsx:975-1042`：先 `const doomed = selection.length>0 ? …`，`:1005` `if (doomed.length > 0)` 在侧栏 kind 判定之前；`:990-993` 注释解释「顺序反了是数据灾难」 | 断言成立 |
| X-016 | **未修（FAIL）** | `QuickBar.tsx:955-959` `role="button" tabIndex={0} onPointerDown={dragWindow}`，无 `onClick`；`useWindowDrag.ts:85` 死区内 `< 3px` 直接 `return`，`:120-134` `stop()` 只落位置、不派发点击 | 收起态**单击在任何情况下都不会展开**（只有 `:963-970` Enter/Space，或 dock 悬停）。用例写「待人工」，但源码已可判定 |
| X-017 | **不修（代码注释明示意图）** | `Titlebar.tsx:167` `if (!installed) return null;`；`:155-163` 注释「没装面板就不渲染，和侧栏时代同一条口径」 | 可发现性诉求未实现，但属显式设计 |
| X-018 | **不修（有意取舍，记录）** | `OnlineView.tsx:451` `visible.slice(0, 400)`；`:456` `{visible.length > 400 && <p className="online-more">{t("online.narrowDown", {count: visible.length - 400})}</p>}` | 400 + 提示文案都在 |
| X-019 | **待人工（已知限制）** | `PanelHost.tsx:97-107` 注释「焦点在 iframe 里时收不到，属于已知限制：点遮罩或右上角 X 都能关」；`:110` 遮罩 `onClick={close}` | 断言「点遮罩与 X 都能关」源码成立；Esc 跨 iframe 无法在沙箱判 |
| X-020 | **已修** | `SettingsOverlay.tsx:1073-1078` `const rowText = [label, ...row.querySelectorAll("button").map(b => b.textContent ?? "")].join(" ").toLowerCase()`；`:1079` `if (!rowText.includes(needle)) continue;` | 去重行的 label 是「与系统重复的字体」（`zh-CN.json:552`），搜「去重」只可能命中按钮文案 → 修复真实有效 |
| X-021 | **未修（FAIL）** | `CommandPalette.tsx` 共 17 条命令：`nav-*`×9、`view-*`×3、`select-all`、`compare-selected`、`rescan`、`settings`、`shortcuts`（`:91-244`） | 仍无「启用/停用选中」「打标签」「导出」；与快捷键面板 `sc.act` 宣称不对等 |
| X-022 | **已修（源码链成立）** | 前端写：`UpdateSection.tsx:130` `.setPrefs({ updateSkipped: info.latest })`；后端回报：`src-tauri/src/lib.rs:3625-3635` `skipped == info.latest` 写进 doc；前端拦截：`App.tsx:355` `if (!alive \|\| !info.hasUpdate \|\| info.skipped) return;` | 用例担心的「字段缺失」不成立；端到端仍需一次真网回包 |
| X-023 | **已修（失败模式已不可达）** | `DetailPanel.tsx:1028` 已应用项 `disabled={applied}` → 进不了 `picked`；`:1046` `disabled={picked.length === 0}`；`:762-770` `commitPicked` 先去重再比长度 | 「全选已应用的再点添加」无法构造，故「点了无写入」不再发生；`addable===0` 未加进 disabled 属冗余未清，不是缺陷 |
| X-024 | **不修（记录项）** | `FamilyCard.tsx:318-335` 冲突徽标只有 `aria-label={t("card.conflict")}` + 图标，无 `onClick`、无 `data-hint-text` | 断言「不可点」成立 |
| X-025 | **已修（角标随状态派生，不会残留）** | `fontStore.ts:5081-5087` `setShowFilter` 先 `get().resetFilters()` 再 `set({variableOnly/…})`；角标来源 `TopBar.tsx:360` `useFontStore((s) => activeFilterCount(s, membership))` 为纯派生 | 「清空行为存在」成立，且不存在本地计数器可与状态脱钩 |
| X-026 | **不修（设计约束成立）** | `DetailPanel.tsx:1717-1718` `: writableDirs.length === 0 ? <span className="license-file-missing">{t("detail.licenseFileSystem")}</span>`；`:1726-1735` 搜索按钮只在上一个分支渲染 | 系统字体族走 `writableDirs===0`（`:1264` 已过滤 `source!=="system"`）→ 永远显示「系统字体目录」、不出按钮 |
| X-027 | **未修（FAIL，基线失真）** | 31 处 `file:line` 中 **9 处漂移 > 10 行**：`fontStore.ts:4980→5081`（+101）、`TagDock.tsx:869→911`（+42）、`TagDock.tsx:653→688`（+35）、`fontStore.ts:629→645`、`fontStore.ts:611→627`（各 +16）、`SettingsOverlay.tsx:1694→1708`（+14）、`QuickBar.tsx:1056→1071`（+15）、`SearchSuggest.tsx:158→174`（+16）、`en.json:1094→1105`（+11） | 其余 22 处 ≤10 行（含 `DropZone.tsx:140`、`TopBar.tsx:673` 精确命中） |
| X-028 | **已修** | `fontStore.ts:3208-3216` `emptyTrash` 无撤销；取消路径 `:4191` `cancelPendingDestructive: () => set({ pendingDestructive: null })`——只清 pending，`trash` 不动 | 断言「无撤销入口」仍为真；按用例转「确认框取消后条目仍在」→ 成立 |

---

## 3. FAIL 明细

### X-006 「把当前启用的都加进分组」仍是死代码
- 期望：要么有 UI 入口，要么 action + 2 个键一并删除。
- 实际：`addActiveToCollection` 有实现无调用方，两个键 9 语言包都在、0 引用。
- 证据：`fontStore.ts:645` `addActiveToCollection: (collection: string) => Promise<void>;`、`:4045` 实现；`grep -rn "addActiveToCollection" src --include=*.tsx` → 无命中。
- 影响：**P2**。用户不可见，但每次改 store 都有人会以为它有入口。
- 建议修法：在分组右键菜单加一项（`menu.addAllToCollection` 键已就绪），或删 `:645/:4045` + 两键 ×9 语言。

### X-009 删除标签 / 解散分组：右键菜单绕过确认框
- 期望：四类危险动作全部走同一个确认组件（用例原文），且「同一动作两个入口」都走 `request*` 链。
- 实际：卡片底部已修（`TagDock.tsx:918-919`），但同一文件的右键菜单三处仍裸执行。
- 证据：`TagDock.tsx:376-377` `if (isAuto) void removeTagEverywhere(name); else void purgeTag(name);`；`:393` `action: () => void useFontStore.getState().deleteTagGroup(name)`。
- 影响：**P1**。标签会从 N 个字族上一次抹掉且不可撤销；2.9.0 本轮刚为「点一下就执行太狠」加了闸（`fontStore.ts:610-614` 注释），右键却漏了。
- 建议修法：最小改动——`:377` → `requestPurgeTag(name)`；`:393` → `useFontStore.getState().requestDeleteTagGroup(name)`；`removeTagEverywhere`（自动标签否决）保留不确认（它可被重新学习）。

### X-011 25 个死键仍在（+8 个用例漏列）
- 期望：死键清零或接入 UI；`drop.title` 要么渲染要么删。
- 实际：25 键全在 9 语言包里、代码 0 引用；`DropZone.tsx:140` 只用 `drop.sub`，浮层确实只有副标题。
- 证据：逐键 `grep -F '"card.noCjk"' src --include=*.tsx` = 0；`en.json:218` `"drop.title": "Drop to install"` 全仓无引用点。
- 影响：**P2**（体积 + 误导译者；`drop.title` 是轻微视觉缺失）。
- 建议修法：一次性 `tools/` 脚本删 33 键 ×9 语言（见 §4.2.3 的完整清单），或在 `DropZone.tsx:140` 上方补 `<div className="dropchoice-title">{t("drop.title")}</div>`。

### X-016 速览收起态单击永不展开
- 期望：位移小于阈值时按点击处理。
- 实际：收起条只有 `onPointerDown={dragWindow}`，`stop()` 在死区内不做任何事，也没有 `onClick`。
- 证据：`QuickBar.tsx:955-959`；`useWindowDrag.ts:31` `const DRAG_DEAD_PX = 3;`、`:85` `if (Math.hypot(dx, dy) < DRAG_DEAD_PX) return;`、`:120-134` `stop()`。
- 影响：**P1**。用户「点一下那条灰条」没有任何反馈；只有 Enter/Space 或悬停（dock sensor）能展开。用例把它归「运行期人工」，但源码已能定论。
- 建议修法：`stop()` 里 `if (!moved && e.type === "pointerup") expandQuickbarPanel();`——但 `useWindowDrag` 是通用 hook，需加参数 `onTapClick`；更小的改法是在 `qb-dockbar` 上补 `onClick={() => void expandQuickbarPanel()}`（拖拽越过死区时 `is-dragging` 会标记，可用它挡住误触）。

### X-021 命令面板缺三类动作
- 期望：至少「启用/停用选中」「打标签」两条命令。
- 实际：17 条命令全是导航/视图/杂项。
- 证据：`CommandPalette.tsx:91-244` 的 `id:` 列表。
- 影响：**P2**（与 `sc.act`「Act on selection」文案不对等）。
- 建议修法：加 `toggle-selected`（`st.setFamilyActive`）与 `tag-selected`（聚焦 `detail-tag-input`，复用 X-003 的落点）。

### X-027 文档行号漂移（9/31 超 ±10）
- 期望：每条引用落在元素 ±10 行内。
- 实际：见 §2 X-027 行的 9 条。最严重 `fontStore.ts:4980 → 5081`（空 101 行、指向 `setQuickbar` 尾部的 `},`）。
- 影响：**P2**。「按行号找代码」的复核方式会失效，Round 3 会重复踩。
- 建议修法：回写 §8 表格行号（本报告 §2 已给出全部新行号）。

---

## 4. 交叉扫描明细

### 4.1 死按钮

统计：`<button>` 222 处、`<motion.button>` 33 处、`role="button"` 13 处，合计 268；`type="submit"` **0 处**（本项目不用表单提交，故判据的 submit 分支恒空）。

| # | 位置 | 类型 | 判断 |
|---|---|---|---|
| 1 | `QuickBar.tsx:955-959` `<div className="qb-dockbar" role="button" tabIndex={0} onPointerDown={dragWindow} …>` | 有键盘、无点击 | **不是死按钮**（Enter/Space 可用），但单击无效 → 归 X-016 |

补充校验（避免「扫不到就以为没有」）：

- 空壳 handler：`onClick={() => {}}` / `onClick={(e) => e.preventDefault()}` / `onClick={() => undefined}` → **0 处**。
- onClick 目标是空实现：`getElementById` 的 3 个 id（`global-search`、`detail-tag-input`、`root`）全部有定义（`TopBar.tsx:907`、`DetailPanel.tsx:963`、`index.html`）→ 无「目标不存在」。
- store action 拼写：237 个 `useFontStore(... s.X)` / `getState().X` 引用，全部能在 `fontStore.ts` 找到定义（7 条告警均为其它 store 的 `useToastStore/useMenuStore/usePluginStore`，疑似误报已排除）。

### 4.2 i18n

#### 4.2.1 引用缺键：0

- 主包（不含 `src/workshop/`）引用 976 个键，`en.json` 1377 键 → **缺失 0**。
- `src/workshop/` 是**自带字典**的独立产物（`workshop/i18n.ts:1913` 行，独立于 `src/locales`，理由见文件头注释「面板能脱离主程序单独更新」）→ 与 `src/locales` 对账是**口径错误**，第一版脚本因此误报 160+ 条。单独对账后：**缺 0**。

#### 4.2.2 语言包之间：0 缺

`node check-locales.mjs`：de 1377/1377、es 1394/1394、fr 1394/1394、ja 1360/1360、pt-BR 1394/1394、ru 1411/1411、zh-CN 1360/1360、zh-TW 1360/1360，全部 `complete`，`OK`。

差异只有复数类：es/fr/pt-BR 多 17 个 `_many`、ru 多 34 个 `_few/_many`（CLDR 要求，**不是缺陷**）；ja/zh/zh-TW 只有 `_other`（同理）。→ **按语言自己的复数规则，9 语言 100% 齐。**

#### 4.2.3 死键：33（用例 X-011 只列了 25 条，漏 8 条）

判据：`"key"` / `'key'` / `` `key` `` 字面量在 `src/**/*.ts(x)`（不含 locales、含注释剥离后）零出现，且其动态前缀 `` `prefix.${` `` 也不存在。

用例已列的 25 条全部命中；**新增 8 条**：

| 键 | en.json 值（截断） | 说明 |
|---|---|---|
| `card.licFree` / `card.licPaid` / `card.licUnknown` | `Free` / `Paid` / `Unknown` | 版权胶囊已改用 `copyright.*`（`FamilyCard.tsx:313` `licText`） |
| `snap.apply` | `Activate all` | 快照应用按钮改用 `snap.applyMerge` / `snap.applySwitch` |
| `toast.exported` | `Exported {name}` | 已拆成 `exportedFolder` / `exportedFolderFamily` / `exportedSingleFont`（`menus.tsx:68-76`） |
| `settings.reduceMotion` | `Reduce motion` | UI 用的是 `settings.motion` + `settings.reduceMotionSub`（`SettingsOverlay.tsx:2183`） |
| `hint.collAddActive` | `Append every currently enabled…` | 与 X-006 同源，无入口 |
| `menu.addAllToCollection` | `Add all to collection` | 同上 |

**疑似误报 76 条**（`adobe.*` / `axis.*` / `class.*` / `copyright.*` / `feat.*` / `format.*` / `license.*` / `online.cat.*` / `script.*` / `search.kind.*` / `sound.*` / `source.*` / `theme.*`）——这些前缀在源码里有 `` `script.${k}` `` 这类模板拼接，静态扫描必然误报，**不可据此判死键**。

#### 4.2.4 动态键 31 处（静态不可判）

`CommandPalette.tsx:178,204`、`DetailPanel.tsx:479,542,544,563,1638`、`TopBar.tsx:500,518,535,552,569`、`menus.tsx:467,557`、`fontStore.ts:1932,4516,4552,6064`、`license.ts:390`、`specimen.ts:106` 等，均在 §4.2.3 的「前缀白名单」覆盖内，已人工核对前缀存在。

### 4.3 CSS 类名

TSX 静态 `className` 去重 823 个，样式表（`app.css` + `design/**` + `setup/**` + `workshop/**`，共 1110 个类选择器）对账后 **12 个用而未定义**：

| 类 | 位置 | 判断 |
|---|---|---|
| `.card-e3` | `TagDock.tsx:811` `className="tag-edit card-e3"` | **真问题（P2，遗留）**：`grep -rn "card-e" src/**/*.css` = 0，`e1/e2/e3` 整套已不存在；`.tag-edit`（`app.css:11139`）自己带样式，所以只是死名 |
| `.ctx-hit` | `ContextMenu.tsx:645` `className="ctx-item ctx-hit"`（只挂在搜索结果项上）；`:600,605` 用它做 `querySelector` 的 JS 钩子 | **疑似误报（无害）**：类确实挂上了，`:605` 的查询成立（只覆盖「菜单内搜索」这一层，主菜单项由 `MenuItems` 自己管焦点）；它没有 CSS 规则是因为设计上不需要——纯 JS 钩子 |
| `.detail-snapshot` / `.license-file-pending` / `.qb-dock-lead` / `.qb-sample` / `.qb-size` / `.tag-group` / `.tag-ns` / `.warm-name` / `.labelresync-backdrop` / `.grid-inner` | `DetailPanel.tsx:1540,1702`、`QuickBar.tsx:978,1116,1130`、`TagDock.tsx:638,705`、`WarmFooter.tsx:58`、`LabelResyncDialog.tsx:124`、`FontGrid.tsx:120` | **疑似误报（无害钩子）**：要么与已有类叠加（`trashconfirm-backdrop labelresync-backdrop`、`topbar-field qb-sample`、`topbar-size qb-size`），要么带内联样式（`grid-inner` 有 `style={{height, position}}`），要么只是语义锚点。无样式不影响渲染 |

反向（样式有、TSX 未见字面使用）299 个，绝大多数是状态类/伪类组合（`is-*`、`ctx-checked`、`lang-option-active`…），不作为缺陷依据。

> `.ctx-hit` 值得单独确认：`ContextMenu.tsx:605` 用 `querySelector<HTMLButtonElement>("button.ctx-hit:not(:disabled)")` 找第一个可聚焦菜单项，如果菜单项从来没挂 `ctx-hit` 类，这条键盘导航就是**恒 null** → 菜单打开后首项聚焦失效。属「源码可判定、行为需真机确认」的候选，建议主线用一条 `tests/` 断言钉住（菜单项 className 含 `ctx-hit`）。

### 4.4 硬编码动效

**CSS 侧基本干净**：168 条 `transition` 声明，157 条用 `--t-*`；`--t-micro/quick/state/layout/scene` 定义在 `design/tokens.css:86-90`，`@media (prefers-reduced-motion)` 与 `[data-motion="reduced"]` 两条通道都在（`:416-424` 把令牌降到 `1ms`），`app.css` 里 `var(--t-` 出现 225 次。

真问题只有 1 条：

- `app.css:1733-1734` `color 120ms ease,` / `border-color 120ms ease;` —— 该 `transition` 是多行声明，唯一没用令牌的一处，也因此**不跟随 reduced-motion**。应改 `var(--t-micro)`。

其余 15 条 `animation` 裸时间（`app.css:20,522,2584,3039,3060,3080,3335,4318,4527,5799,5807,6490,6568,6578,7084,11619`）是转圈/呼吸/闪光循环，没有对应令牌，属**可接受**；`animation-duration: 1ms` 的那些是 reduced-motion 的关闭开关，**必须裸**。

**TSX 侧**：108 处 `transition=`，99 处用 `spring*` / `easeTop` / `scrimFade` / `INTRO_OFF`；**18 处写死 duration**：

| 位置 | 值 |
|---|---|
| `App.tsx:207`、`CommandPalette.tsx:333`、`LanguageSelect.tsx:192`、`StarRating.tsx:165`、`ContextMenu.tsx:576` | `duration: 0.12` |
| `DestructiveConfirmDialog.tsx:87`、`DuplicateDialog.tsx:79`、`LabelResyncDialog.tsx:141`、`ResumeBatchDialog.tsx:77`、`SearchSuggest.tsx:240`、`TopBar.tsx:131,402`、`TrashConfirmDialog.tsx:82` | `duration: 0.13` |
| `HoverHint.tsx:111` `0.14`、`Toast.tsx:178` `0.16`、`Titlebar.tsx:145` `0.2`、`BottomBar.tsx:45` `0.18`、`SelectionBar.tsx:58` `0.9`（循环）、`Titlebar.tsx:144` `1.2`（循环） | 各 1 处 |
| `DetailPanel.tsx:1422` `{ duration: 0 }`、`useIntro.ts:23` `INTRO_OFF = { duration: 0 }` | 关闭动画，**应保留** |

判断：**12/13 这组 0.12 vs 0.13 是手抄痕迹**（同一个「浮层退出」语义两种值），应抽成 `exitFast`（建议 0.12 对齐 `--t-micro` 的观感）放进 `design/springs.ts`。`springs.ts:3-27` 里 `stiffness/damping/mass` 是令牌本体，不算硬编码。

### 4.5 吞错

- 空 `catch {}`：65 处；`catch { return null/undefined/false/[]/{} }`：18 处；`catch` 只有注释：0 处；合计 **83 处**。
- **本轮 diff 新增 0 处**：`git diff HEAD -- src/ | grep "^+.*catch" | wc -l` → `0`（488 条新增行里没有任何 catch），与门禁 `check-silent-errors` 的 `PASS` 一致。
- 存量 83 处按文件分布：`state/fontStore.ts` 20、`workshop/App.tsx` 10、`components/SettingsOverlay.tsx` 5、`workshop/upload.ts` 4、`lib/useQuickbarDock.ts` 4、`tray.ts` 3、`lib/i18n.ts` 3 …… 绝大多数是 **localStorage / window 几何 / JSON.parse 的「读失败就用默认值」**，属该写法。

### 4.6 disabled 恒假/恒真

33 条 `disabled={…}` 全部为状态派生，**0 条常量 / 0 条永假**。逐条过了一遍，两条值得记录的语义：

- `DetailPanel.tsx:1027` `aria-disabled={applied || undefined}` + `:1028` `disabled={applied}` — 布尔与 `undefined` 混用，React 下渲染为「无属性」，正确。
- `DetailPanel.tsx:1046` `disabled={picked.length === 0}` — 未纳入 `addable`，但已不可触发（见 X-023），属**冗余未清**而非缺陷。
- `Sidebar.tsx:704` `disabled={snapshotLimitReached}`（`snapshotLimitReached` 于 `:457` 由上限算出）— 可达，双保险（提交侧仍有判据）。

---

### 4.7 追加扫描：不可逆操作的确认链一致性（本轮最有价值）

判据：不可逆 action（`purgeTag` / `removeTagEverywhere` / `deleteTagGroup` / `deleteSnapshot` / `emptyTrash` / `deleteTrashEntry` / `deleteCollection`）在 `src/**/*.tsx` 里的**直接调用**（非经 `request*`）。

```
grep -rn "purgeTag(\|removeTagEverywhere(\|deleteTagGroup(\|deleteSnapshot(\|emptyTrash()" src --include=*.tsx | grep -v request
```

结果只有 3 条，全在 `TagDock.tsx`：

| 位置 | 直接调用 | 应改为 | 严重度 |
|---|---|---|---|
| `TagDock.tsx:377` | `void purgeTag(name)`（右键「从所有字体移除标签」） | `requestPurgeTag(name)` | P1 |
| `TagDock.tsx:393` | `deleteTagGroup(name)`（右键「解散分组」） | `requestDeleteTagGroup(name)` | P1 |
| `TagDock.tsx:376` | `void removeTagEverywhere(name)`（自动标签「不再建议」） | 保留（可重新学习，不是数据删除） | — |

其余五类动作已 100% 收口：`SnapshotBar.tsx:113`、`Sidebar.tsx:766`、`App.tsx:1029`（快照）、`TrashView.tsx:41/66/88`（回收站）、`Sidebar.tsx` + `App.tsx`（分组）。**即：2.9.0 把五脏六腑都装了闸，只漏了标签右键这一处，而它恰好是最容易误触的入口（右键菜单，鼠标悬停即选中）。**

---

## 5. 可疑但未列入用例的发现

| # | 位置 | 判断 |
|---|---|---|
| 1 | `ContextMenu.tsx:645` `ctx-hit`（CSS 无规则） | **已排除**：类只作 JS 钩子（`:605` 查询搜索结果项），本以为「没挂上导致首项聚焦失败」，核到 `:645` 确实挂了 → 无害。留档以防下轮重复怀疑 |
| 2 | `TagDock.tsx:811` `className="tag-edit card-e3"` | **可能是历史债**：`card-e1/e2/e3` 整套样式已不存在，纯死名。无害但是「样式改名没跟」的证据 |
| 3 | `FamilyCard.tsx:319,329` 两处空行（原 `data-hint-text` 位置） | **可能是删改残留**：冲突徽标现在既不可点、也无 hover 提示，只有 `aria-label`。若要「悬停说明是哪个文件冲突」，缺的正是这一行 |
| 4 | `app.css:1733-1734` | **确认缺陷（P2）**：唯一不跟随 reduced-motion 的 transition |
| 5 | `useWindowDrag.ts:31` `DRAG_DEAD_PX = 3` 与 `qb-dockbar` 无 click 的组合 | **确认缺陷（P1）**：见 X-016，也是「死按钮」类里唯一真实的一个 |
| 6 | `en.json` 33 条死键 | **确认（P2）**：其中 8 条用例没列 |
| 7 | `DetailPanel.tsx:1027-1028` `applied \|\| undefined` vs `applied` | **可能是设计选择**：`aria-disabled` 用三态、`disabled` 用布尔，正确写法 |

---

## 6. 用例本身的缺陷（供回写清单）

1. **X-005 对 TopBar 的描述失实**：标签子面板里**没有搜索框**（`TopBar.tsx:649-682` 只有按钮列表，全文件仅 3 个 `input`：`filter-charinput`/`top.searchPlaceholder`/样张），`TopBar.tsx:673` 只是 `{tagLabel(tagName, t)}` 渲染。所以「在筛选菜单标签子面板输入『宋体』」这个操作**不存在**，「两处口径不一致」的另一侧其实是「一处根本没有搜索」。建议改为「标签建议 vs 命令面板/搜索框」的对账。
2. **X-004 的期望写法自相矛盾**：既说「键有 UI 或被删」，又把遗留 4 个死键算在本条里；实际修复只动了 `tour.plugins.body` 文案。建议把「删键」并入 X-011。
3. **X-008 的前提与 ACL 冲突**：用例假设「WebView2/TAO 未实现脚本对话框 → confirm 恒 false」，但 `capabilities/default.json:42` 已授 `dialog:default`，Tauri 会走原生对话框。判据应改为「确认框是原生还是脚本框 / 取消是否真的不删」，并给出「若为原生则 UI 风格不一致」的记录项。
4. **X-011 死键清单漏 8 条**（`card.licFree/Paid/Unknown`、`snap.apply`、`toast.exported`、`settings.reduceMotion`、`hint.collAddActive`、`menu.addAllToCollection`），且未说明「动态前缀键不可静态判死」。
5. **X-014 自相矛盾**：正文说「三处都必须给数字，缺数字判 FAIL」，括号里又说「属记录项，需产品确认」。必须先钉死判据才能判。
6. **X-018 不可构造**：「在线目录命中 900」需要一个 fixture 或 mock 的目录响应，源码契约无法制造。建议改为断言「`slice(0,400)` + `visible.length>400` 的提示」两点。
7. **X-016 判定方式偏低**：归「运行期人工」，但「无 click handler」是纯静态事实，应拆成「源码契约（无 onClick）」+「人工（悬停是否先展开）」两半。
8. **X-027 与 §8 全表冲突**：本表自己就有 9 处 >10 行漂移，「打点必须 ±10 行」这条规则在写方案时就没守住。建议方案里只写「元素名 + 附近代码片段」，不写绝对行号。

---

## 7. 最值得修的 5 条

| # | 位置 | 一句话 | 级别 |
|---|---|---|---|
| 1 | `TagDock.tsx:377` + `:393` | 标签右键菜单的「从所有字体移除」「解散分组」直接执行，绕过本轮刚建的 `request*` 确认链 | P1 |
| 2 | `QuickBar.tsx:955-959`（+ `useWindowDrag.ts:85`） | 收起态灰条单击没有任何处理，用户「点一下」永远无反应 | P1 |
| 3 | `en.json` 33 条死键 + `fontStore.ts:4045` 的 `addActiveToCollection` | 无入口的 action 与 33 条永不显示的文案，删或接入口二选一 | P2 |
| 4 | `app.css:1733-1734` + 13 处 `duration: 0.12/0.13` | 唯一不跟随 reduced-motion 的 transition，以及散落的退出动效时长（0.12 与 0.13 两种值并存=手抄） | P2 |
| 5 | `docs/qa/test-plan-2.9.0.md` §8 行号 | 31 处引用 9 处漂移 >10 行（最大 +101），会让下一轮复核反复踩空 | P2 |

---

## 8. 本轮未做的事（避免误读为「已通过」）

- 未跑 `pnpm build` / `pnpm test` / `cargo`（简报明令禁止，会抢锁）。
- 未启动 GUI，所有「运行期人工」项（X-008、X-019、托盘、DWM、拖放 OLE、真 IPC 落盘）**均未执行**，请不要把本报告当作它们的通过凭据。
- i18n 只做静态对账，未做占位符类型校验（那部分由 `check-locales.mjs` 负责，本轮已跑，`OK`）。
- CSS 只比「类名是否存在于选择器」，未做几何/像素级验证（那属于主线视觉验收）。
