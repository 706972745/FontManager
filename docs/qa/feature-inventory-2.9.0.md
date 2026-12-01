# FontManager 2.9.0 功能与按钮清单（QA 测试基线）

> 本文档是 FontManager 2.9.0 全量测试的**唯一基线**：只描述「有什么、在哪里、点下去会发生什么」，
> 不写测试用例（用例由 QA 另行产出）。凡本文件与源码不一致，以源码为准并回写本文件。

---

## 0. 文档说明

### 0.1 代码基线

| 项 | 值 |
|---|---|
| 仓库 | `706972745/FontManager`（GPL-3.0） |
| 基线 commit | `52fc086`（`docs(plugins): 新增「让 AI 帮你写插件」章节…`，2026-11-30） |
| `package.json` version | `2.8.9`（本文档面向 **2.9.0** 发版前的功能面） |
| 前端 | Tauri 2 + React 19 + TypeScript + Vite 7 + Zustand 5 + motion 12 |
| 后端 | Rust（`src-tauri/src/`，`lib.rs` 内 128 个 `#[tauri::command]`） |
| 界面语言 | 9 个语言包（以 `src/locales/en.json` 为基准，1366 个键） |

### 0.2 统计口径

1. **可交互元素** = 能响应用户输入并产生状态变化/视图跳转/外部副作用的界面元素：按钮、菜单项（含二级菜单每一项）、开关、单选/复选项、滑杆、输入框、可点击行、可拖拽区、快捷键、拖放热区、托盘项。
2. **不计入**：纯展示徽标（`FormatBadge`、`lic-chip`、`System` 锁标记、`MemberChip` 静态展示、进度条本体）、纯容器、装饰性元素。可悬停出提示但不响应点击的（`data-hint`/`data-hint-text`）单独在表中标注「悬停提示」。
3. 每个元素必须有 `file:line` 证据；行号指向**元素定义或绑定处**。
4. 「关联 IPC/后端命令」列写前端 `ipc.*` 名与后端命令名（后端命令名见 `src-tauri/src/lib.rs` 的 `#[tauri::command] fn`）。
5. 元素总数见 §8 统计表。

### 0.3 覆盖范围

- 覆盖：完整界面（标题栏/侧栏/顶栏/主区三视图/详情栏）、速览界面、启动页交接、设置面板全部 6 个分区、命令面板、快捷键面板、导览、全部对话框与浮层、全部右键菜单、托盘菜单、全局快捷键、拖放导入、底部进度条。
- 未覆盖（系统级/非界面行为，仅登记入口，不做元素级描述）：
  - 启动页窗口本身（`splash.html` + `src/splash.ts`，由原生侧 `lib.rs::splash_*` 驱动）。
  - 单实例唤起（`app://activate`）、双击文件打开（`app://open-file`）、托盘自绘菜单窗口（`tray.html`/`src/tray.ts`，仅登记为系统级入口 §X）。
  - 安装器（NSIS）、签名策略、CI 门禁、MCP / 本地 HTTP API 的**协议面**（只登记设置页开关，不登记 API 端点）。
  - 窗口圆角/阴影/DWM、窗口形变的几何重算内部实现（只登记触发点）。

### 0.4 阅读约定

- 「条件」列：`隐藏` / `禁用` / `条件渲染` 的具体判据；空 = 恒显示。
- 「约束」列：源码注释里明确写下的设计约束（这些是被刻意做成这样的，QA 不得当作缺陷）。
- 文案统一写 i18n 键名，英文原文见 §附录A 的关键键摘录。

---

## 1. 应用总体结构

### 1.1 窗口形态

| 形态 | 触发 | 渲染树 | 证据 |
|---|---|---|---|
| 启动页 | 进程启动 | `splash.html`（原生侧窗口，独立） | `src/App.tsx:56-79`、`src/App.tsx:590-607` |
| 完整界面 | 默认 | `App.tsx` 主分支：`Titlebar` + `Sidebar` + `TopBar` + 主区 + `DetailPanel` | `src/App.tsx:1066-1131` |
| 速览界面 | `setQuickbar(true)` / `Alt+\`` / 标题栏按钮 / 托盘 | `App.tsx` 提前 return：只渲染 `QuickBar` + 导览 + 右键菜单宿主 + Toast + `ResizeGrips` + 悬停气泡（**不带** DropZone / SelectionBar / 设置 / 对比 / 命令面板） | `src/App.tsx:1049-1064` |
| 插件中心 / 插件设置 | 标题栏按钮 / 设置页按钮 / 插件 `open-url` | `PanelHost` 的遮罩层 + iframe（**不新开窗口**） | `src/components/PanelHost.tsx:1-19`、`:109-155` |
| 托盘菜单 | 点击托盘图标 | 原生侧自绘 `tray.html` 窗口 | `src-tauri/src/lib.rs:2742-2767`、`src/tray.ts:409-437` |

窗口形变（速览↔完整）期间：`body.is-morphing`（`src/App.tsx:1043-1047`），内容按 `morph` 钉住目标尺寸（`src/App.tsx:1071-1081`、`src/components/QuickBar.tsx:911-915`）。

### 1.2 完整界面四大区域

| 区域 | 组件 | 代码 | 说明 |
|---|---|---|---|
| 标题栏 | `Titlebar` | `src/components/Titlebar.tsx:186-251` | 品牌区可拖动窗口；右侧为窗口级动作区（插件中心→刷新→导入文件夹→速览→设置）+ 窗口按钮 |
| 侧栏 | `Sidebar` + `TagDock` | `src/components/Sidebar.tsx:237-986`、`src/components/TagDock.tsx:91-695` | 上半滚动区（浏览/快照）+ 底部两个停靠面板（分组、标签）+ 页脚导航 |
| 顶栏 | `TopBar` | `src/components/TopBar.tsx:760-1068` | 搜索 / 示例文字 / 字号滑条 / 筛选 / 排序 / 对比 / 视图切换（在线页**不渲染**：`src/App.tsx:1090-1092`） |
| 主区 | `FontGrid` / `FontList` / `SpecimenView` / `TrashView` / `AboutView` / `OnlineView` | `src/App.tsx:427-479` | 路由见 §1.3 |
| 详情栏 | `DetailPanel` | `src/components/DetailPanel.tsx:1128-1879` | 选中字族时出现；样张视图下**不渲染**（`src/App.tsx:1106`） |

### 1.3 视图路由（`nav.kind` → 组件）

| `nav.kind` | 组件 | 代码 | 备注 |
|---|---|---|---|
| `trash` | `TrashView` | `src/App.tsx:427` | 不显示顶栏动作对字库的作用（`familyNav()` 为 false，`src/App.tsx:250-252`） |
| `about` | `AboutView` | `src/App.tsx:428` | 同上 |
| `online` | `OnlineView` | `src/App.tsx:429` | 顶栏不渲染；在线功能未开启时渲染引导空态 |
| `snapshot` | 主区 + `SnapshotBar` | `src/App.tsx:462-469` | 顶部操作条 |
| `collection` | 主区 + `CollectionBar` | `src/App.tsx:471-478` | 顶部操作条 |
| `library` / `favorites` / `lastImported` / `activated` / `activatedSession` / `deactivated` / `system` / `tag` | 主区三视图之一 | `src/App.tsx:433-461` | 视图由 `viewMode` 决定：`grid` / `list` / `specimen` |

主区内容判据：`phase==="scanning" && fonts.length===0` → 骨架屏（`src/App.tsx:432`、`:81-94`）；`families.length===0` → 空态（`src/App.tsx:96-220`）。

### 1.4 顶层弹层与「让路」规则

`topLayerOpen()`：任一顶层弹层/右键菜单/下拉菜单/导览打开时，全局快捷键整体让路（`src/App.tsx:231-247`）。
弹层清单：对比、设置、帮助、命令面板、导览、批量打标签、待建分组、待建快照、重复字体报告、在线详情、右键菜单、`overlayRegistry` 登记项（排序/筛选下拉）。

---

## 2. 功能域清单（按域分表）

### 域 A：外壳与标题栏

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| TTL-01 | 标题栏品牌区 | 拖拽区 | — | `src/components/Titlebar.tsx:200-205` | `data-tauri-drag-region` 拖动窗口 | — | — | — |
| TTL-02 | 标题栏动作区第 1 位 | 按钮 | `side.pluginCenter`（「插件中心」） | `src/components/Titlebar.tsx:164-184` | `dispatch(OPEN_WORKSHOP_EVENT)` → `PanelHost` 取地址并开 iframe 遮罩 | `workshop_panel_url`（`src-tauri/src/workshop.rs`） | **未装面板不渲染**（`useWorkshopInstalled`） | 只发事件，不在本组件开窗/取址（单一入口） |
| TTL-03 | 动作区第 2 位 | 按钮 | `top.rescan` | `src/components/Titlebar.tsx:114-152` | `rescan()` 重扫全部字体目录 | `scan_fonts` | 扫描中**禁用** | 减少动效时改用 CSS 慢转，禁止交给 motion（`Titlebar.tsx:118-129`） |
| TTL-04 | 动作区第 3 位 | 按钮 | `top.importFolder` | `src/components/Titlebar.tsx:46-77` | 开目录选择框 → `installPaths([dir],"copy")`（递归复制进字体库，源目录保留） | 系统对话框 + `install_fonts` | 执行期间**禁用**（`busy`） | 不走链接、不移动源文件 |
| TTL-05 | 动作区第 4 位 | 按钮 | `quickbar.enter`（`data-tour="quickbar"`） | `src/components/Titlebar.tsx:221-228` | `setQuickbar(true)` → 进速览 | `set_quickbar_mode`、`window_morph`（几何） | — | — |
| TTL-06 | 动作区第 5 位 | 按钮 | `titlebar.settings`（`data-tour="settings"`） | `src/components/Titlebar.tsx:229-236` | `setSettingsOpen(true)` | — | — | — |
| TTL-07 | 窗口按钮 | 按钮 | `titlebar.minimize` | `src/components/Titlebar.tsx:239-241` | `win.minimize()` | Tauri window API | `closeToTray` 设置会影响「关窗」而非最小化 | — |
| TTL-08 | 窗口按钮 | 按钮 | `titlebar.maximize` | `src/components/Titlebar.tsx:242-244` | `win.toggleMaximize()` | Tauri window API | — | 最大化时 `data-maximized=true` 去掉 3px 内缩与圆角（`src/App.tsx:643-671`） |
| TTL-09 | 窗口按钮 | 按钮 | `titlebar.close` | `src/components/Titlebar.tsx:245-247` | `win.close()`；`closeToTray` 开则收进托盘 | 原生侧 close 拦截 | — | 批量启停进行中关窗=后台继续（`set_batch_running`） |
| TTL-10 | 窗口四周 | 拖拽手柄 | — | `src/components/ResizeGrips.tsx:20-37` | 8 向缩放窗口 | Tauri window API | 仅完整界面挂载 | — |

### 域 B：顶栏（Main 界面）

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| TOP-01 | 左起第 1 个输入框 | 输入 | `top.searchPlaceholder` / `hint.search` | `src/components/TopBar.tsx:906-938` | 输入 125ms 防抖写 `search`；聚焦出建议下拉 | 纯前端 | — | 输入框跟手、筛选延后（`TopBar.tsx:804-845`）；命令面板/别处改 `search` 会同步回填 |
| TOP-02 | 搜索框内 | 按钮 | `top.searchClear` | `src/components/TopBar.tsx:952-965` | 清空显示值与 `search`，退出「只显示不筛选」状态 | — | `searchText.length>0` | — |
| TOP-03 | 搜索建议项 | 菜单项（下拉） | 5 类：字体/标签/分组/快照/插件 | `src/components/SearchSuggest.tsx:232-283` | 字体→`jumpToFamily`；标签/分组/快照→`setNav`；插件→弹插件设置 | `plugin_invoke`（插件设置钩子） | 有输入且聚焦 | 用 `onMouseDown` 抢在 blur 前；键盘 `click(detail===0)` 兜底（`:240-255`） |
| TOP-04 | 第 2 个输入框 | 输入 | `top.samplePlaceholder` / `hint.sample` | `src/components/TopBar.tsx:970-978` | 写 `sampleText`，全库卡片/样张/详情同步换示例文字 | — | — | 用当前选中字体的真实字体渲染（`TopBar.tsx:775-793`） |
| TOP-05 | 字号滑条 | 滑杆 | `top.sizeAria` / `hint.size` | `src/components/TopBar.tsx:984-995` | 改 `sizeIndex`（样张视图改 `specimenSizeIndex`） | — | **列表视图隐藏** | 卡片/列表下限 24px（index≥3），样张可到 8px；阶梯 `[8,14,18,24,32,48,64,96]`（`fontStore.ts:128,162`） |
| TOP-06 | 筛选按钮 | 按钮 | `filter.aria` / `hint.filter` | `src/components/TopBar.tsx:368-381` | 开合筛选菜单；角标显示生效条件数 | — | — | 打开期间登记 overlay，全局快捷键让路（`usePopoverMenu.ts:29-33`） |
| TOP-07 | 筛选菜单·评分「任意」 | 菜单项 | `filter.ratingAll` | `src/components/TopBar.tsx:409-414` | `setRatingFilter(0)` | — | — | — |
| TOP-08 | 筛选菜单·评分星 1–5 | 菜单项×5 | `filter.ratingAtLeast` | `src/components/TopBar.tsx:416-428` | 点第 n 颗 → 至少 n 星；再点同值 → 归零 | — | — | — |
| TOP-09 | 筛选菜单·「收藏」 | 菜单项 | `side.favorites` | `src/components/TopBar.tsx:437-449` | `setFavoriteOnly(!)` | — | **仅速览**（`membership=true`） | 完整界面走侧栏导航 |
| TOP-10 | 筛选菜单·「标签」二级入口 | 菜单项（含子面板） | `side.tags` | `src/components/TopBar.tsx:450-461` | 悬停/点击开子面板；子面板每项 `toggleTagFilter` | — | 库里有标签才渲染 | 子面板 fixed 定位在菜单外（菜单 `overflow:auto` 会裁切，`:647-718`）；移开 240ms 后收，到点复查 hover |
| TOP-11 | 筛选菜单·「分组」二级入口 | 菜单项（含子面板） | `side.collections` | `src/components/TopBar.tsx:462-473` | 同上，`toggleCollectionFilter` | — | 有分组才渲染 | 同上 |
| TOP-12 | 筛选菜单·「快照」二级入口 | 菜单项（含子面板） | `side.snapshots` | `src/components/TopBar.tsx:474-485` | 同上，`toggleSnapshotFilter` | — | 有快照才渲染 | 同上 |
| TOP-13 | 筛选菜单·来源 3 项 | 菜单项×3 | `source.all/system/user` | `src/components/TopBar.tsx:490-505` | 「全部」→`setShowFilter("all")`（清空全部筛选）；其余→`setSourceFilter` | — | — | 三个「显示」项互斥且会**清空其它所有条件**（`fontStore.ts:4980-4999`） |
| TOP-14 | 筛选菜单·版权 5 项 | 菜单项×5 | `copyright.free_commercial/free_personal/paid/timelimited/unknown` | `src/components/TopBar.tsx:510-522` | `toggleLicenseFilter`（多选） | — | — | `paid` 仅存量兼容（新值不可再选，`DetailPanel.tsx:412-418`） |
| TOP-15 | 筛选菜单·语言支持 11 项 | 菜单项×11 | `script.*`（latin/cyrillic/greek/arabic/hebrew/devanagari/thai/han/kana/korean/vietnamese） | `src/components/TopBar.tsx:527-539` | `toggleScriptFilter`（多选） | — | — | 中文/日文分开筛（0.9.3-7） |
| TOP-16 | 筛选菜单·文件格式 4 项 | 菜单项×4 | `format.otf/ttf/woff/woff2` | `src/components/TopBar.tsx:544-556` | `toggleFormat` | — | — | — |
| TOP-17 | 筛选菜单·排版特性 6 项 | 菜单项×6 | `feat.swsh/salt/dlig/smcp/onum/frac` | `src/components/TopBar.tsx:561-573` | `toggleFeature` | — | — | — |
| TOP-18 | 筛选菜单·包含字符 | 输入 | `filter.containsChar` / 占位 `Aa` | `src/components/TopBar.tsx:579-588` | 输入 1 字 → `setCharFilter`（异步查 `fonts_with_char`） | `fonts_with_char` | — | 输入时右侧显示 `U+XXXX` 或「搜索中…」 |
| TOP-19 | 筛选菜单·清字符 | 按钮 | `filter.containsCharClear` | `src/components/TopBar.tsx:596-604` | `setCharFilter("")` | — | 有字符时渲染 | — |
| TOP-20 | 筛选菜单·变量字体 | 菜单项 | `filter.variableOnly` / `hint.variableOnly` | `src/components/TopBar.tsx:607-618` | `setShowFilter("variable")` | — | — | 互斥显示项，会清空其它条件 |
| TOP-21 | 筛选菜单·隐藏系统锁字体 | 菜单项 | `filter.toggleableOnly` / `hint.toggleableOnly` | `src/components/TopBar.tsx:619-630` | `setShowFilter("toggleable")` | — | — | 同上 |
| TOP-22 | 筛选菜单·仅损坏/无法预览 | 菜单项 | `filter.incompleteOnly` / `hint.incompleteOnly` | `src/components/TopBar.tsx:631-642` | `setShowFilter("incomplete")` | — | — | 同上 |
| TOP-23 | 排序按钮 | 按钮 | `sort.*` 当前值 / `hint.sort` | `src/components/TopBar.tsx:97-108` | 开合排序菜单 | — | — | 同上让路规则 |
| TOP-24 | 排序菜单项 1–6 | 菜单项×6 | `sort.name/styles/size/glyphs/added/activated` | `src/components/TopBar.tsx:134-149` | `setSort(mode)` 并关闭 | — | — | 方向键在菜单内移动（`listboxKeys`，`:50-68`）；焦点打开时落到当前项 |
| TOP-25 | 对比按钮 | 按钮 | `compare.button` / `compare.buttonCount` / `compare.picking` | `src/components/TopBar.tsx:723-758` | 已选≥2 → `openCompare(selection)`；否则切换「挑字模式」 | — | — | 文案随状态三态切换 |
| TOP-26 | 视图切换·网格 | tab | `hint.viewMode` / `top.viewMode` | `src/components/TopBar.tsx:1044-1055` | `setViewMode("grid")` | — | — | 三 tab roving tabindex + ←/→ 切换（`:1008-1024`） |
| TOP-27 | 视图切换·列表 | tab | 同上 | 同上 | `setViewMode("list")` | — | — | 指示器用 `--i` 序号定位（不用 layoutId，避免陈旧 box） |
| TOP-28 | 视图切换·样张 | tab | 同上 | 同上 | `setViewMode("specimen")` | — | — | 样张下侧栏收成图标条、详情面板隐藏、字号下限 8px |

### 域 C：侧栏（导航 + 快照区 + 页脚）

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| NAV-01 | 「浏览」分区标题 | 按钮（折叠） | `side.browse` / `hint.collapse` | `src/components/Sidebar.tsx:578-589` | `toggleSection("browse")` | — | — | 折叠状态持久化（`collapsedSections`） |
| NAV-02 | 浏览·字体库 | 行 | `side.library` / `hint.sideLibrary` | `src/components/Sidebar.tsx:593-600` | `setNav({kind:"library"})` | — | — | 计数按**字族**，读库期间显示 `…`（三态计数，`:44-50`） |
| NAV-03 | 浏览·收藏 | 行 | `side.favorites` | `src/components/Sidebar.tsx:601-607` | `setNav({kind:"favorites"})` | — | — | — |
| NAV-04 | 浏览·最近导入 | 行 | `side.lastImported` | `src/components/Sidebar.tsx:608-614` | `setNav({kind:"lastImported"})` | — | — | — |
| NAV-05 | 浏览·已启用 | 行 | `side.activated` / `hint.sideActivated` | `src/components/Sidebar.tsx:615-622` | `setNav({kind:"activated"})` | — | — | 含「部分启用」的字族 |
| NAV-06 | 浏览·启用至关闭 | 行 | `side.activatedUntilClose` | `src/components/Sidebar.tsx:623-629` | `setNav({kind:"activatedSession"})` | — | — | 会话级启用（退出即失效） |
| NAV-07 | 浏览·已停用 | 行 | `side.deactivated` / `hint.sideDeactivated` | `src/components/Sidebar.tsx:630-637` | `setNav({kind:"deactivated"})` | — | — | 需等全量扫描计数才准 |
| NAV-08 | 浏览·系统字体 | 行 | `side.system` / `hint.sideSystem` | `src/components/Sidebar.tsx:638-645` | `setNav({kind:"system"})` | — | — | 系统字体不可启停 |
| SNAP-01 | 快照分区标题 | 按钮（折叠） | `side.snapshots` / `hint.snapshotsSection` | `src/components/Sidebar.tsx:652-662` | `toggleSection("snapshots")` | — | — | — |
| SNAP-02 | 快照标题右侧·导入 | 按钮 | `side.importSnapshots` / `hint.importSnapshots` | `src/components/Sidebar.tsx:663-686` | 打开三项菜单（见 SNAP-03/04/05） | — | — | 菜单是右键菜单宿主渲染 |
| SNAP-03 | 导入菜单·仅导入 | 菜单项 | `side.importOnly` | `src/components/Sidebar.tsx:670-672` | 选文件 → `importSnapshots(src,"none")` | `import_library_pack`/内容嗅探 | — | 导入端按内容判类型，后缀只作过滤器（`:553-564`） |
| SNAP-04 | 导入菜单·导入并切换 | 菜单项 | `side.importSwitch` | `src/components/Sidebar.tsx:674-676` | `importSnapshots(src,"switch")` | 同上 | — | — |
| SNAP-05 | 导入菜单·导入并合并 | 菜单项 | `side.importMerge` | `src/components/Sidebar.tsx:678-680` | `importSnapshots(src,"merge")` | 同上 | — | — |
| SNAP-06 | 快照标题右侧·新建 | 按钮 | `side.newSnapshot` / `hint.newSnapshot` | `src/components/Sidebar.tsx:687-695` | 就地展开命名输入（SNAP-07） | — | — | — |
| SNAP-07 | 新建快照输入 | 输入 | `side.snapshotPlaceholder` | `src/components/Sidebar.tsx:164-200` | Enter/失焦提交 `createSnapshot(name)`；Esc 取消 | `save_snapshot` | 新建态 | 上限 5 个（超限 toast） |
| SNAP-08 | 快照行 | 行 | 快照名 + 条目数 | `src/components/Sidebar.tsx:719-755` | 点击 `setNav({kind:"snapshot",name})` | — | 每个快照一行 | `data-nav-kind/data-nav-name` 供全局 Delete 定位（`:80-83`） |
| SNAP-09 | 快照行右键菜单（6 项） | 菜单项×6 | 见 §4 右键菜单全表 | `src/components/Sidebar.tsx:727-754` | 切换/合并/重命名/导出/清空/删除 | 见各 action | — | 清空走 `requestClearSnapshot`（确认框），删除直接执行 |
| SNAP-10 | 空快照提示 | 按钮 | `side.firstSnapshot` | `src/components/Sidebar.tsx:758-762` | 进入新建态 | — | 无快照且未在新建 | — |
| COLL-01 | 分组面板头部 | 按钮 | `side.collections` / `tag.pinHint`/`tag.pinnedHint` | `src/components/Sidebar.tsx:778-823` | 点击切换「固定展开」；Enter/Space 同效 | — | — | 只认用户手点的图钉，选中分组不再自动撑开（`:374-375`） |
| COLL-02 | 分组头部·当前筛选项 × | 按钮 | `tag.filterClear` | `src/components/Sidebar.tsx:801-813` | `setNav({kind:"library"})` | — | 正在某分组视图 | 在头部内 stopPropagation |
| COLL-03 | 分组工具条·过滤框 | 输入 | `side.collectionSearch` | `src/components/Sidebar.tsx:827-836` | 过滤分组行；聚焦期间临时钉住面板 | — | — | 聚焦钉住防输入法候选窗把面板收起（`TagDock.tsx:119-129` 同源） |
| COLL-04 | 分组工具条·固定 | 按钮 | `tag.pin`/`tag.pinned` | `src/components/Sidebar.tsx:837-845` | 写 localStorage `zfm.collections.pinned` | — | — | — |
| COLL-05 | 分组工具条·新建分组 | 按钮 | `side.newCollection` / `tag.groupShort` | `src/components/Sidebar.tsx:846-857` | 进入新建态并清空过滤词 | — | — | — |
| COLL-06 | 新建分组输入 | 输入 | `side.collectionPlaceholder` | `src/components/Sidebar.tsx:125-162` | Enter/失焦 `createCollection(name)`；Esc 取消 | `set_collection` | 新建态 | 重名 toast（`toast.collectionExists`） |
| COLL-07 | 分组行 | 行 | 分组名 + 成员数 | `src/components/Sidebar.tsx:881-925` | 点击 `setNav({kind:"collection",name})`；F2 重命名；Enter/Space 同效 | — | 每个分组一行 | 按压动效与标签行逐字一致（`:886-891`） |
| COLL-08 | 分组行右键菜单（8 项） | 菜单项×8+ | 见 §4 | `src/components/Sidebar.tsx:493-537` | 重命名/切换/合并/存快照/加入快照子菜单/导出清单/删除 | 见各 action | — | 右键按下即钉住面板（`:908-914`） |
| COLL-09 | 分组重命名输入 | 输入 | `side.renameAria` | `src/components/Sidebar.tsx:202-235` | Enter/失焦 `renameCollection`；Esc 取消 | `rename_collection` | 重命名态 | — |
| COLL-10 | 分组空态 | 文本 | `side.firstCollection` / `side.noCollectionMatch` | `src/components/Sidebar.tsx:928-934` | 不可点（引导文案） | — | 无分组/无匹配 | — |
| NAV-09 | 页脚·在线 | 行 | `side.online` | `src/components/Sidebar.tsx:947-954` | `setNav({kind:"online"})` | — | `settings.onlineFontsEnabled` | 关闭在线功能时整行隐藏 |
| NAV-10 | 页脚·回收站 | 行 | `side.trash` | `src/components/Sidebar.tsx:955-961` | `setNav({kind:"trash"})` | `list_trash` | — | — |
| NAV-11 | 页脚·关于 | 行 | `side.about` | `src/components/Sidebar.tsx:962-967` | `setNav({kind:"about"})` | — | — | — |
| NAV-12 | 页脚·快捷键 | 按钮 | `side.shortcuts` + `kbd ?` | `src/components/Sidebar.tsx:969-982` | `setHelpOpen(true)` | — | — | — |

### 域 D：卡片视图（`FamilyCard` / `FaceLine`）

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| CARD-01 | 整张卡片 | 可点击卡（`role=button`） | `aria-label=族名` | `src/components/FamilyCard.tsx:215-261` | 挑字模式→`togglePick`；Ctrl/⌘→toggle；Shift→range；否则单选 | — | — | 停用态只改 `opacity`（0.94），**不缩放**——避免按钮横移（`:241-258`） |
| CARD-02 | 卡片头部·展开字重 | 按钮 | `card.expandStyles`/`card.collapseStyles`、`hint.expandStyles`/`hint.partialStyles` | `src/components/FamilyCard.tsx:274-308` | `expanded` 开合；文案/角标随「部分启用 / 被容器收窄」变化 | — | `scope.total>1` | 按下 `stopPropagation` 防整卡压暗；高度动画在减少动效下直给终态（`:83-91`） |
| CARD-03 | 卡片头部·版权徽标 | 展示（悬停提示） | `card.licFree/Paid/Unknown`、`copyright.*` | `src/components/FamilyCard.tsx:311-316` | 不可点，悬停显示判定依据 | — | — | 手动设置优先于自动判定（`copyrightBadgeModel`） |
| CARD-04 | 卡片头部·命名冲突徽标 | 展示（悬停提示） | `card.conflict` / `card.conflictResolved` | `src/components/FamilyCard.tsx:317-335` | 不可点 | — | 存在同名文件 | 活跃冲突=实心，休眠冲突=淡色 |
| CARD-05 | 卡片头部·星标 | 按钮 + 浮层 | `card.favorite` / `card.unfavorite` | `src/components/StarRating.tsx:125-149` | 单击：未收藏→收下并给 1 星；已收藏且有评分→取消收藏并清评分；悬停 110ms 出浮层 | `set_favorite`（异步落盘） | — | 直接点=收下并一星，不与「打分」分两步（文件头注释 `:1-15`） |
| CARD-06 | 星标浮层·1–5 星 | 菜单项×5 | `card.ratingStar` | `src/components/StarRating.tsx:170-186` | 点第 n 星：未收藏先收藏，再 `setRating(n)` | `set_favorite` | 浮层打开 | 浮层 portal 到 body（父级 overflow/transform 会裁切） |
| CARD-07 | 星标浮层·清除 | 按钮 | `card.ratingClear` | `src/components/StarRating.tsx:195-208` | `setRating(family,0)`，保留收藏 | — | 已有评分 | — |
| CARD-08 | 卡片头部·启停开关 | 开关（`role=switch`） | `card.activate`/`card.deactivate` | `src/components/FamilyCard.tsx:343-349` → `src/design/primitives/PillToggle.tsx:14-83` | `setFamilyActive(name,!active)` | `set_fonts_active` | `family.deactivatable` | 支持 mixed 态（部分启用）；按下不缩放（避免热区漂移，`PillToggle.tsx:44-51`） |
| CARD-09 | 卡片头部·系统锁标记 | 展示（悬停提示） | `card.osManaged` / `card.osManagedShort` | `src/components/FamilyCard.tsx:350-355` | 不可点 | — | 非 `deactivatable` | — |
| CARD-10 | 卡片成员胶囊 | 展示（悬停提示） | `card.inSnapshot`/`card.inCollection` | `src/components/FamilyCard.tsx:358-367` | 不可点（父级 stopPropagation） | — | 属于快照/分组 | 行上只写序号/短名，全名走气泡 |
| CARD-11 | 卡片预览区 | 展示 | `card.noScript`/`card.noPreview` | `src/components/FamilyCard.tsx:369-472` | 不可点；悬停触发跑马灯 | — | 5 个分支：缺字标注/缩略图/真字体/失败/占位 | `popLayout` 让新节点当帧进入，避免「先灰后黑」空档（`:370-387`） |
| FACE-01 | 字重行·字重名 | 按钮 | `hint.copyFaceName` | `src/components/FaceLine.tsx:194-209` | 复制「族名 + 样式」到剪贴板（toast + tick 音），就地显示「已复制」 | — | 展开后每字重一行 | 只吞 Enter/Space 的冒泡，其它键必须放行到全局 handler（`:183-193`） |
| FACE-02 | 字重行空白区 | 可点击区 | `copy.done` | `src/components/FaceLine.tsx:136-142` | 整行其余区域点击=复制字体全名 | — | 同上 | 行内已有自己动作的元素让路 |
| FACE-03 | 字重行·眼睛按钮 | 开关按钮 | `hint.faceToggleOn`/`hint.faceToggleOff`、`menu.activate`/`menu.deactivate` | `src/components/FaceLine.tsx:247-271` | `setFaceActive(face.id,!active)` 单字重启停 | `set_fonts_active` | `canToggleFace(face)` 否则禁用 | 系统那份动不了时会改库内副本（`fontStore.ts:2836-2900`）；TTC 共享文件先提示 |
| FACE-04 | 字重行右键 | 右键 | `menu.faceActions` | `src/components/FaceLine.tsx:164-168` | 打开字重菜单（§4） | — | — | — |
| FACE-05 | 字重行·缺字/损坏标注 | 展示（悬停提示） | `card.noScript`/`card.partialScript`/`card.brokenFace` | `src/components/FaceLine.tsx:219-225` | 不可点 | — | 有缺字或损坏 | — |
| FACE-06 | 字重行·归属胶囊 | 展示（悬停提示） | `card.inSnapshotIndex`/`card.inCollectionIndex` | `src/components/FaceLine.tsx:229-246` | 不可点 | — | 该字重在容器里 | 只写序号，序号与侧栏同源（`sortContainers`） |

### 域 E：列表视图（`FontList`）

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| LIST-01 | 表头 5 列 | 展示 | `list.family/styles/format/size/active` | `src/components/FontList.tsx:77-83` | 不可排序（排序走顶栏菜单） | — | — | — |
| LIST-02 | 行点击 | 可点击行 | `aria-pressed` | `src/components/FontList.tsx:164-171` | 挑字模式→`togglePick`；Ctrl→toggle；Shift→range；否则单选 | — | 每族一行（虚拟滚动） | 行高固定 40px |
| LIST-03 | 行键盘 Enter | 快捷键（行内） | — | `src/components/FontList.tsx:172-183` | 等同于点一下（挑字模式=选中/取消） | — | 焦点在行本体 | — |
| LIST-04 | 行键盘 Space | 快捷键（行内） | — | `src/components/FontList.tsx:184-190` | 选中该行（Shift=range），并 `stopPropagation` | — | 焦点在行本体 | ⚠️ 列表行消费 Space，导致列表视图里「Space 启停字体」失效（与卡片视图不一致，见 §7 线索 L-16） |
| LIST-05 | 行·启停开关 | 开关 | `card.activate`/`card.deactivate` | `src/components/FontList.tsx:212-218` | `setFamilyActive` | `set_fonts_active` | `fam.deactivatable` | — |
| LIST-06 | 行·系统锁 | 展示 | `card.osManaged` | `src/components/FontList.tsx:219-229` | 不可点 | — | 系统字体 | — |
| LIST-07 | 行右键 | 右键 | — | `src/components/FontList.tsx:191` | 打开字族菜单（§4） | — | — | — |
| LIST-08 | 行·成员胶囊 | 展示 | `card.inSnapshot`/`inCollection` | `src/components/FontList.tsx:195-204` | 不可点 | — | 属于容器 | — |

### 域 F：样张视图（`SpecimenView`）

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| SPEC-01 | 样张格整体 | 可点击卡 | 族名 | `src/components/SpecimenView.tsx:200-228` | 挑字模式→togglePick；否则选中；**纯点击还复制族名** | — | 每格一族 | Ctrl/Shift 点击不复制（选择手势不该写剪贴板） |
| SPEC-02 | 样张格·字重选择 | 按钮 + 菜单 | `hint.specimenWeight`/`hint.specimenWeightSingle` | `src/components/SpecimenView.tsx:284-296` | 打开字重菜单（勾选式，选完记 localStorage `zfm.specimen.faces`） | — | 单字重时 `aria-disabled` 且不出菜单 | 用 `aria-disabled` 而非 `disabled`：`disabled` 会连提示都弹不出来（`:190-197`） |
| SPEC-03 | 字重菜单项 | 菜单项×N | `faceStyleLabel(face)` | `src/components/SpecimenView.tsx:164-187` | 切该格显示的字重并持久化 | — | 菜单打开 | 菜单 label 与按钮同口径（trim） |
| SPEC-04 | 样张格·星标 | 按钮 | `card.favorite` | `src/components/SpecimenView.tsx:257-263` | 同 CARD-05 | `set_favorite` | — | — |
| SPEC-05 | 样张格·启停开关 | 开关 | `card.activate` | `src/components/SpecimenView.tsx:264-280` | `setFamilyActive` | `set_fonts_active` | `deactivatable` | — |
| SPEC-06 | 样张格·系统标记 | 展示 | `card.osManagedShort` | `src/components/SpecimenView.tsx:241-250`、`:271-280` | 不可点 | — | 系统字体 | — |
| SPEC-07 | 样张格右键 | 右键 | — | `src/components/SpecimenView.tsx:225` | 字族菜单 | — | — | — |
| SPEC-08 | 视图滚动/字号联动 | 隐式 | — | `src/components/SpecimenView.tsx:390-445` | 拖顶栏字号 → 行高不变、滚动位置按比例补偿 | — | — | 行高恒为「视口行区/4」且与字号无关（用户报过按钮上下跳） |

### 域 G：详情面板（`DetailPanel`）

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| DET-01 | 面板左边缘 | 拖拽手柄 + 双击 | `detail.resize` | `src/components/DetailPanel.tsx:1422-1431` | 拖动改 `panelWidth`；双击复位 348 | — | — | pointercancel/lostpointercapture 都要收监听（`:1179-1194`）；宽度动画在减少动效下直给终值 |
| DET-02 | 标题 | 按钮 | `detail.copyNameHint` | `src/components/DetailPanel.tsx:1457-1463` | 复制族名（显示名） | — | — | 显示名随界面语言，族名键不变 |
| DET-03 | 标题右侧·星标 | 按钮+浮层 | `detail.favorite`/`detail.unfavorite` | `src/components/DetailPanel.tsx:1464-1471` | 同 CARD-05 | `set_favorite` | — | — |
| DET-04 | 标题右侧·关闭 | 按钮 | `detail.close` / `hint.closeDetail` | `src/components/DetailPanel.tsx:1472-1474` | `select(null)` 收起面板 | — | — | — |
| DET-05 | 启用区开关 | 开关（lg） | `detail.active`/`detail.inactive`/`detail.partial` | `src/components/DetailPanel.tsx:1517-1533` | `setFamilyActive(name,on)` | `set_fonts_active` | 系统字体禁用 | 文案「已启用 / 已停用 / 部分启用 x/y」 |
| DET-06 | 快照开关行 | 开关×N | `detail.snapshotToggle`/`snapAdd`/`snapRemove` | `src/components/DetailPanel.tsx:1536-1563` | `toggleFamilyInSnapshot` | `save_snapshot` | 有快照 | 勾=整族所有字面都在该快照 |
| DET-07 | 变量轴滑杆 | 滑杆×N | `detail.variableAxes` / `detail.axisAria` | `src/components/DetailPanel.tsx:261-303`、`:1587-1599` | 改 `axisValues`，实时改预览 `fontVariationSettings` | — | `lead.isVariable` 且有轴 | 不改字体文件、不持久化 |
| DET-08 | 变量轴·重置 | 按钮 | `detail.reset` / `hint.axisReset` | `src/components/DetailPanel.tsx:295-300` | 清空所有轴覆盖 | — | 有改动时出现 | — |
| DET-09 | OpenType 特性芯片 | 开关按钮×N | `feat.*` / `feat.stylisticSet` | `src/components/DetailPanel.tsx:184-223`、`:1601-1622` | 切换 `featureOverrides`，改预览 `fontFeatureSettings` | `get_features`（读可用特性） | 该字体报告了特性 | 默认开启 `liga`/`calt`（`:174`）；不持久化 |
| DET-10 | 特性·重置 | 按钮 | `detail.reset` / `hint.featReset` | `src/components/DetailPanel.tsx:216-220` | 清空覆盖 | — | 有改动 | — |
| DET-11 | 元信息·PostScript 值 | 按钮 | `detail.postscript` / `detail.copyNameHint` | `src/components/DetailPanel.tsx:1685-1693` | 复制 PostScript 名 | — | 有 PostScript 名 | — |
| DET-12 | 元信息·版权文件（有文件） | 按钮×N | `detail.licenseFileOpen` | `src/components/DetailPanel.tsx:1703-1713` | 用系统默认程序打开该文件 | `open_local_file` | 目录里找到版权文件 | 点开前再校验存在性 |
| DET-13 | 元信息·版权文件（未找到） | 按钮 | `detail.licenseSearch` / `detail.licenseSearching` / `detail.licenseSearchHint` | `src/components/DetailPanel.tsx:1725-1733` | 按族名+PostScript 名反查并写入许可证文件 | `font_license_fetch` | 非系统字体所在目录 | 双严格命中，否则不写（toast 说明）；切族即作废在途请求（`:1302-1317`） |
| DET-14 | 元信息·位置 | 按钮 | `detail.location` | `src/components/DetailPanel.tsx:1739-1750` | 打开所在目录并选中文件 | `reveal_in_folder` | — | 系统字体虚拟目录会退化为打开父目录 |
| DET-15 | 样式区·「全部导出」 | 按钮 | `detail.exportAll` / `hint.exportFace` | `src/components/DetailPanel.tsx:1770-1777` | 选保存路径 → 打包该字族所在文件夹为 zip（含许可证） | `export_font_folder` | — | 库根/系统字体退化为「只打包本字族」，toast 说明（`src/lib/menus.tsx:35-83`） |
| DET-16 | 样式行 | 可点击行 | `aria-pressed` | `src/components/DetailPanel.tsx:85-101` | 切换 `styleId` → 改大预览/字形图/特性所用字面 | — | 每字面一行 | — |
| DET-17 | 样式行·导出该字重 | 按钮 | `detail.exportFace` | `src/components/DetailPanel.tsx:103-121` | 选路径 → `exportFont(src,dest)` | `export_font` | — | — |
| DET-18 | 样式行·字重菜单 | 按钮（⋯） | `menu.faceActions` | `src/components/DetailPanel.tsx:123-144` | 打开字重菜单（§4） | — | — | 键盘 Enter/Space 同效 |
| DET-19 | 冲突区·文件卡片路径 | 按钮 | 文件基名 | `src/components/DetailPanel.tsx:1078-1087` | 打开所在目录并选中 | `reveal_in_folder` | 有命名冲突 | — |
| DET-20 | 冲突区·文件启停 | 开关 | `detail.active`/`detail.inactive` | `src/components/DetailPanel.tsx:1106-1113` | `setFontFileActive(path,on)`（文件级） | `set_fonts_active` | 非系统文件且可停用 | 系统文件显示保护说明（`:1102-1104`） |
| DET-21 | 冲突区·移到回收站 | 按钮 | `detail.conflictTrash` | `src/components/DetailPanel.tsx:1114-1120` | `uninstallFontFile(path)` | `uninstall_font` | 非系统文件 | — |
| DET-22 | 字形图·字符格 | 按钮×N | `glyph.copyAria` / `glyph.copied` | `src/components/DetailPanel.tsx:361-380` | 复制该字符 | `get_charset`（读码位表） | 有 cmap | 首屏最多 512 格；字符集缓存上限 100（`:305-311`） |
| DET-23 | 字形图·显示全部 | 按钮 | `glyph.showAll` / `hint.glyphMore` | `src/components/DetailPanel.tsx:382-386` | 展开全部码位 | — | 总数 >512 | — |
| DET-24 | 版权·版权原文 | 展示 | `detail.copyright` | `src/components/DetailPanel.tsx:1827-1834` | 不可点 | — | 字体自带 copyright | — |
| DET-25 | 版权状态·4 选项 | 单选按钮×4 | `copyright.auto/free_commercial/free_personal/timelimitedChip` | `src/components/DetailPanel.tsx:421-482` | `setCopyrightStatus`（并同步库目录名） | `sync_family_copyright` | — | `paid` 不可新选，仅存量兼容（`:412-418`）；方向键在组内 roving（`:440-462`） |
| DET-26 | 版权状态·到期日 | 日期输入 | `copyright.expiryDate` / `copyright.expiryForever` | `src/components/DetailPanel.tsx:483-510` | `setCopyrightExpiry` | 随 setCopyrightStatus 落盘 | 选了「限时」 | 过期显示 `copyright.expired` |
| DET-27 | 版权状态·清除到期日 | 按钮 | `copyright.clearExpiry` | `src/components/DetailPanel.tsx:499-508` | 清空日期 | — | 有日期 | — |
| DET-28 | 许可证框·外链 | 按钮 | `license.openPage` | `src/components/DetailPanel.tsx:550-558` | 系统浏览器打开许可证页 | `open_url` | 有 licenseUrl | — |
| DET-29 | 许可证框·展开/收起 | 按钮 | `license.more`/`license.less` | `src/components/DetailPanel.tsx:566-573` | 展开全文 | — | 文本 >180 字 | — |
| DET-30 | 标签区·新增输入 | 输入 + 按钮 | `tag.addPlaceholder` / `tag.addAria` | `src/components/DetailPanel.tsx:960-973` | Enter 或点 ✓ → `setFamilyTags`；空输入时按钮禁用 | `set_tags` | — | 自动小写 `trim().toLowerCase()`（`:772-779`） |
| DET-31 | 标签区·标签 chip × | 按钮×N | `tag.removeAria` | `src/components/DetailPanel.tsx:860-868` | 从该族移除该标签（仅本族） | `set_tags` | 有手工标签 | chip 不加 `layout`（会与 scale 入场互相干扰，`:800-808`） |
| DET-32 | 标签区·设到期日 | 按钮（日历） | `tag.expiryDate` | `src/components/DetailPanel.tsx:832-859` | 打开日期行；标签被 ≥2 族共用且未定过日期 → 先弹波及面提示 | — | 非自动标签（`canSetExpiry`） | 自动标签不允许设日期（到期又会被推导回来，`:785-789`） |
| DET-33 | 标签到期·波及警告 继续/取消 | 按钮×2 | `tag.expiryWarnOk`/`tag.expiryWarnCancel` | `src/components/DetailPanel.tsx:874-896` | 继续→展开日期行；取消→收起 | — | 警告态 | 每次点击都问，不记忆（`:840-853`） |
| DET-34 | 标签到期·日期输入 | 日期输入 | `tag.expiryDate` / `tag.expiryForever` | `src/components/DetailPanel.tsx:932-958` | `setTagExpiry`；到期由 `sweepExpiredTags` 每 10 分钟清理 | `set_prefs`（落盘） | 日期行打开 | 到期会从**所有**带该标签的族移除 |
| DET-35 | 标签区·从已有标签挑 | 按钮 | `tag.pickAria` / `tag.pickOpen` | `src/components/DetailPanel.tsx:977-987` | 展开选择面板 | — | — | 角标 = 还能加几个 |
| DET-36 | 标签选择面板·搜索 | 输入 | `tag.pickSearch` | `src/components/DetailPanel.tsx:994-1004` | 过滤候选；Enter 提交已勾项 | — | 面板打开 | 打开时自动把面板滚到完整可见（`fitPicker`，`:671-702`） |
| DET-37 | 标签选择面板·关闭 | 按钮 | `tag.pickClose` | `src/components/DetailPanel.tsx:1005-1007` | 关闭并清空勾选 | — | 面板打开 | 点外部/Esc 也关（`:746-760`） |
| DET-38 | 标签选择面板·候选行 | 复选框按钮×N | `tag.pickApplied` / `tag.pickEmpty` / `tag.pickNoMatch` | `src/components/DetailPanel.tsx:1014-1041` | 勾选/取消；已在本族上的**禁用**并显示勾 | — | 面板打开 | 已应用的列出来但不可点（用户搜自己的标签不该「没有匹配」，`:628-640`） |
| DET-39 | 标签选择面板·添加 | 按钮 | `tag.pickConfirm` | `src/components/DetailPanel.tsx:1044-1047` | 批量写入 `setFamilyTags` | `set_tags` | 至少勾 1 项 | — |
| DET-40 | 自动标签·× | 按钮×N | `tag.rejectAuto` | `src/components/DetailPanel.tsx:905-925` | `denyAutoTag(family,tag)`（记入否决名单） | `set_prefs` | 自动标签开关开且有建议 | 自动标签只有「不再建议」一个按钮（认可流程已删） |
| DET-41 | 自动标签·恢复 | 按钮 | `tag.restoreAuto` | `src/components/DetailPanel.tsx:926-931` | `clearAutoTagDenials(family)` | `set_prefs` | 有被否决项 | — |
| DET-42 | 备注输入 | 多行输入 | `note.placeholder` / `note.aria` | `src/components/DetailPanel.tsx:391-410` | 失焦时若有变化则 `setFamilyNote` | `set_note` | — | — |
| DET-43 | 底部·移到回收站 | 按钮 | `detail.moveToTrash` / `hint.uninstall` | `src/components/DetailPanel.tsx:1861-1873` | `uninstallFamily(name)` → 进回收站 | `uninstall_fonts` | 存在非系统字面 | — |

### 域 H：标签停靠面板与标签编辑（`TagDock`）

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| TAG-01 | 标签面板头部 | 按钮 | `side.tags` / `tag.pinHint`/`tag.pinnedHint` | `src/components/TagDock.tsx:484-498` | 切换固定；Enter/Space 同效 | — | — | 只认用户手点的图钉，选中标签不自动撑开（`:168-173`） |
| TAG-02 | 头部·当前标签 × | 按钮 | `tag.filterClear` | `src/components/TagDock.tsx:506-518` | `setNav({kind:"library"})` | — | 正在按标签筛 | — |
| TAG-03 | 工具条·过滤框 | 输入 | `tag.filterPlaceholder` | `src/components/TagDock.tsx:531-543` | 过滤标签/分组；聚焦期间临时钉住 | — | `total>8` | 聚焦钉住防输入法候选窗收起面板（`:119-127`） |
| TAG-04 | 工具条·固定 | 按钮 | `tag.pin`/`tag.pinned` | `src/components/TagDock.tsx:544-552` | 写 `zfm.tags.pinned` | — | — | — |
| TAG-05 | 工具条·+ 标签 | 按钮 | `tag.addAria` / `side.tags` | `src/components/TagDock.tsx:553-561` | 对「选中集合」或「当前详情那一个族」打开批量打标签框；都没选 → toast 提示 | — | — | 标签必须落在具体字体上（反向表，`:285-299`） |
| TAG-06 | 标签行 | 行（`role=option`） | 标签名 + 计数 | `src/components/TagDock.tsx:366-427` | 点击 = 用该标签筛选 / 再点取消；Enter/Space 同效；F2 打开编辑卡 | — | 每个手工标签一行 | 自动标签行不可 F2（`:389-394`） |
| TAG-07 | 标签行·⋯ | 按钮 | `tag.moreAria` / `tag.edit` | `src/components/TagDock.tsx:413-424` | 打开标签编辑卡 | — | — | — |
| TAG-08 | 标签行右键菜单（3–4 项） | 菜单项 | 见 §4 | `src/components/TagDock.tsx:322-349` | 只看这个/清除筛选、编辑、移除该标签 | `tag_delete`/`set_tags` | — | 右键按下即钉住面板，否则菜单还没点面板就收起（`:396-406`） |
| TAG-09 | 分组标题行 | 行 | 分组名 + 计数 | `src/components/TagDock.tsx:604-638` | 点击折叠/展开该组 | — | 有标签分组 | 折叠状态持久化 `zfm.tags.groups.closed` |
| TAG-10 | 分组标题·⋯ | 按钮 | `tag.groupEdit` | `src/components/TagDock.tsx:623-634` | 打开分组编辑卡 | — | — | — |
| TAG-11 | 分组标题右键菜单（2 项） | 菜单项×2 | `tag.groupEdit` / `tag.groupDissolve` | `src/components/TagDock.tsx:351-364` | 编辑 / 解散分组 | `tag_group_delete` | — | — |
| TAG-12 | 面板空白右键 | 菜单项×1 | `tag.newGroup` | `src/components/TagDock.tsx:305-315`、`:590-597` | 进入「新建标签分组」输入 | `tag_group_new` | — | 低频动作挪到右键，避免工具栏挤 |
| TAG-13 | 新建分组输入 | 输入 | `tag.newGroupPlaceholder` | `src/components/TagDock.tsx:564-583` | Enter/失焦 `newTagGroup`；Esc 取消 | `tag_group_new` | 新建态 | — |
| TAG-14 | 自动标签区标题 | 可点击行 | `tag.autoSection` / `tag.autoSectionHint` | `src/components/TagDock.tsx:656-667` | 开合自动标签区（按命名空间分节） | — | 有自动标签 | — |
| TAG-15 | 自动标签行 | 行 | `tagl.*` | `src/components/TagDock.tsx:668-675` | 点一下按该自动标签筛选；右键=「不再建议」 | `set_prefs` | 自动标签开关开 | 自动标签不落库（`:224-250`） |
| TAG-16 | 编辑卡·名称输入 | 输入 | `tag.name` / `tag.namePlaceholder` / `tag.groupNamePlaceholder` | `src/components/TagDock.tsx:792-802` | Enter/失焦提交改名；撞名=合并 | `tag_rename`/`tag_group_rename` | 编辑卡打开 | 改名后卡片内部用 `current` 而不是 `target.name`（`:717-726`） |
| TAG-17 | 编辑卡·颜色点 | 单选按钮×10 | `tag.color` | `src/components/TagDock.tsx:804-819` | `setTagColor`/`setTagGroupColor`；再点同色=清除 | `tag_set_color` | — | 只存语义色键，不存色值（`:32-48`） |
| TAG-18 | 编辑卡·「未分组」 | 单选按钮 | `tag.ungrouped` | `src/components/TagDock.tsx:825-830` | `setTagGroup(current,null)` | `tag_set_group` | 编辑标签 | — |
| TAG-19 | 编辑卡·分组选项 | 单选按钮×N | 分组名 | `src/components/TagDock.tsx:831-840` | `setTagGroup(current,group)` | `tag_set_group` | 编辑标签 | — |
| TAG-20 | 编辑卡·新建分组 | 按钮 → 输入 | `tag.newGroup` / `tag.newGroupPlaceholder` | `src/components/TagDock.tsx:841-863` | Enter → `setTagGroup(current,新名)` 并建组 | `tag_set_group` | 编辑标签 | — |
| TAG-21 | 编辑卡·删除标签/解散分组 | 按钮 | `tag.delete` / `tag.groupDissolve` | `src/components/TagDock.tsx:869-878` | `purgeTag`（从所有字体移除）/`deleteTagGroup`；随即关卡片 | `tag_delete`/`tag_group_delete` | — | 无二次确认（危险操作） |
| TAG-22 | 编辑卡·完成 | 按钮 | `tag.done` | `src/components/TagDock.tsx:879-881` | 关闭卡片 | — | — | 改动即时生效，没有「保存」（`:697-703`） |

### 域 I：选择条与对比

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| SEL-01 | 底部选择条 | 工具条 | `sel.aria` | `src/components/SelectionBar.tsx:22-77` | 已选≥2 或挑字模式时出现 | — | 对比打开时隐藏 | — |
| SEL-02 | 选择条·对比 | 按钮 | `compare.buttonCount` / `compare.button` + `kbd C` | `src/components/SelectionBar.tsx:49-65` | 已选≥2 → `openCompare` | — | 不足 2 项禁用 | 挑字模式且够了会呼吸强调动画 |
| SEL-03 | 选择条·关闭/清空 | 按钮 | `sel.cancelCompare`/`sel.clear` | `src/components/SelectionBar.tsx:67-73` | 退出挑字模式并 `select(null)` | — | — | — |
| SEL-04 | 选择条·提示文案 | 展示 | `sel.pickHint`/`sel.pickMore`/`sel.ready`/`sel.rightClick` | `src/components/SelectionBar.tsx:34-48`、`:66` | 不可点 | — | — | — |
| CMP-01 | 对比面板·关闭 | 按钮 | `compare.close` | `src/components/CompareOverlay.tsx:115-117` | `closeCompare()` | — | — | Esc（栈顶才吃）与点遮罩同效（`:72-84`、`:100`） |
| CMP-02 | 对比列·移除该列 | 按钮 | `compare.remove` | `src/components/CompareOverlay.tsx:28-30` | 移除该项；剩 <2 项直接关面板 | — | 每列一个 | — |
| CMP-03 | 对比列内容 | 展示 | `detail.stylesCount` + 格式 | `src/components/CompareOverlay.tsx:32-57` | 不可点（14/24/40px 三档 + Aa） | — | 2–4 列 | 上限 4 项在 `openCompare` 里截断（`fontStore.ts:4542`） |

### 域 J：速览界面（`QuickBar`）

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| QB-01 | 顶部抓手条 | 拖拽区 | `quickbar.topbarHint` / `quickbar.collapsedHint` | `src/components/QuickBar.tsx:933-940` | 自实现拖动（绕开系统标题栏「拖到顶部即最大化」） | — | — | 走 `useWindowDrag`，不捕获点击 |
| QB-02 | 收起态提示条 | 可点击条 + 拖拽 | `quickbar.collapsedHint` + 键帽 | `src/components/QuickBar.tsx:942-982` | Enter/Space → `expandQuickbarPanel()`；指针经过由原生 dock sensor 展开 | `set_dock_sensor` | `docked=true` | 键帽 ≤2 枚才画，否则退回纯文本（`:966-978`） |
| QB-03 | 搜索框 | 输入 | `quickbar.search` | `src/components/QuickBar.tsx:997-1016` | 过滤已启用字体（族名/标签/格式/厂商/备注/许可证/本地化名） | — | 展开态 | 与完整界面共用匹配链 `lib/familySearch.ts` |
| QB-04 | 搜索建议 | 下拉项 | 5 类 | `src/components/QuickBar.tsx:1020-1043` | 插件→弹设置；其它→把关键词填成选中名 | `plugin_invoke` | 有输入且聚焦 | 用 `onlyActive`（只搜已启用） |
| QB-05 | 搜索框·清空 | 按钮 | `top.searchClear` | `src/components/QuickBar.tsx:1044-1052` | 清空关键词 | — | 有输入 | — |
| QB-06 | 顶栏·自动收起开关 | 开关按钮 | `quickbar.autoHide` / `hint.qbAutoHide` | `src/components/QuickBar.tsx:1056-1064` | `setQuickbarAutoHide(!)` | 原生 dock sensor | — | 图标区分开/关（Pin/PinOff） |
| QB-07 | 顶栏·回完整界面 | 按钮 | `quickbar.back` / `quickbar.backShort` | `src/components/QuickBar.tsx:1065-1072` | `setQuickbar(false)` | `set_quickbar_mode` + 几何 | — | — |
| QB-08 | 顶栏·最小化 | 按钮 | `titlebar.minimize` | `src/components/QuickBar.tsx:1073-1091` | `minimizeQuickbar()`（贴顶时先收内容再最小化，无飞行动画）；失败退回 `win.minimize()` | 原生 | — | 不能留 unhandled rejection（`:1083-1087`） |
| QB-09 | 顶栏·关闭 | 按钮 | `titlebar.close` | `src/components/QuickBar.tsx:1092-1099` | `win.close()`（可能收进托盘） | 原生 | — | — |
| QB-10 | 示例文字输入 | 输入 | `top.samplePlaceholder` | `src/components/QuickBar.tsx:1106-1112` | 写 `sampleText`（与完整界面同一偏好） | — | — | — |
| QB-11 | 字号滑条 | 滑杆 | `top.sizeAria` | `src/components/QuickBar.tsx:1121-1129` | 改 `sizeIndex` | — | — | 速览没有样张视图，恒用卡片档 |
| QB-12 | 筛选菜单（速览版） | 菜单 | 同 TOP-06…TOP-22 + `side.favorites` | `src/components/QuickBar.tsx:1135` → `src/components/TopBar.tsx:231-721` | 同完整界面，额外有「收藏」范围项 | — | — | 速览与完整界面共用同一份筛选状态 |
| QB-13 | 列表行 | 可点击行（`role=button`） | `quickbar.copyHint` | `src/components/QuickBar.tsx:258-290` | 单击复制族名（就地「已复制」）；双击=复制+套用到最近设计软件；右键=字族菜单 | `apply_font_in_app`（双击） | 只列已启用族 | 行内 `<button>` 不能套 `<button>`，根节点用 div+role（`:242-243`） |
| QB-14 | 列表行·展开字重 | 按钮 | `card.expandStyles` / `hint.qbExpand` | `src/components/QuickBar.tsx:380-401` | 展开已启用字重列表 | — | `scope.total>1` | 只列**已启用**字重（`:179-185`） |
| QB-15 | 列表行·字重行 | 同 FACE-01…FACE-06 + 双击套用 | — | `src/components/QuickBar.tsx:410-432` | 双击字重行=复制+套用该字重 | `apply_font_in_app` | 展开态 | 只有速览传 `onApply`（完整界面双击=两次复制） |
| QB-16 | 列表行·星标 | 按钮+浮层 | `card.favorite` | `src/components/QuickBar.tsx:371-378` | 同 CARD-05 | `set_favorite` | — | 速览里也能收藏/打分 |
| QB-17 | 列表行·版权徽标 | 展示 | `card.lic*` | `src/components/QuickBar.tsx:363-368` | 不可点 | — | — | — |
| QB-18 | 空态·清除搜索 | 按钮 | `top.searchClear` | `src/components/QuickBar.tsx:1170-1172` | 清空关键词 | — | 有已启用字体但搜索无结果 | — |
| QB-19 | 速览·Esc | 快捷键 | `sc.quickbarExit` | `src/components/QuickBar.tsx:855-874` | 有关键词→先清空；否则退出速览 | `set_quickbar_mode` | — | 空搜索框也必须能退出（曾经把人关在速览里） |
| QB-20 | 速览·插件常驻提示 | 展示（`role=status`） | 插件给文案 | `src/components/QuickBar.tsx:552-581`、`:1140-1160` | 不可点；到点自动消失；空文本=立即清除 | 事件 `plugin:hint` | 插件发过 hint | 新 hint 覆盖旧的，不叠加计时器 |

### 域 K：设置面板（`SettingsOverlay`）

> 全部**即时生效**，没有「保存/应用」（`SettingsOverlay.tsx:1121-1123`、`:2298-2305`）。左导航 6 个分区 + 搜索。

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| SET-01 | 设置遮罩 | 点击关闭 | — | `src/components/SettingsOverlay.tsx:1099-1106` | 点遮罩关闭设置 | — | — | 面板内点击 stopPropagation |
| SET-02 | 设置·Esc | 快捷键 | — | `src/components/SettingsOverlay.tsx:705-721` | 栈顶时才关；录制快捷键时不关（交给录制监听） | — | — | 用 `stopImmediatePropagation` 防同一次 Esc 清掉背后选择 |
| SET-03 | 左导航·搜索框 | 输入 | `settings.searchPlaceholder` | `src/components/SettingsOverlay.tsx:1128-1134` | 过滤导航 + 二级项命中（扫已渲染 DOM 的 `.settings-label`） | — | — | 不做「边打字边跳页」（`:1037-1039`） |
| SET-04 | 左导航·清空搜索 | 按钮 | `settings.searchClear` | `src/components/SettingsOverlay.tsx:1136-1143` | 清空 | — | 有输入 | — |
| SET-05 | 左导航·6 个分区 | 按钮×6 | `settings.navGeneral`/`library`/`navIntegrations`/`libraryData`/`appearance`/`navUpdate` | `src/components/SettingsOverlay.tsx:1149-1162` | 切分区并清空搜索 | — | 被搜索过滤时只显示命中项 | 关键词表支持中英双搜（`:74-117`） |
| SET-06 | 左导航·二级命中行 | 按钮×N | 命中行标题 + 所属分区 | `src/components/SettingsOverlay.tsx:1164-1180` | 跳分区并滚动到该行 + 1.1s 高亮 | — | 搜索有命中 | — |
| SET-07 | 右上·关闭 | 按钮 | `settings.close` | `src/components/SettingsOverlay.tsx:1194-1201` | 关闭设置 | — | — | — |
| SET-08 | 通用·语言 | 下拉（自定义） | `settings.language` | `src/components/LanguageSelect.tsx:145-243` | 选语言 → 立即热切（持久化） | `set_prefs` | — | 组合框语义 + ↑↓/Home/End/Enter/Esc（`:108-143`）；菜单 portal 到 body 并按空间上下翻转 |
| SET-09 | 通用·翻译指南 | 按钮 | `settings.translateGuide` | `src/components/SettingsOverlay.tsx:1223-1230` | 系统浏览器打开 `docs/TRANSLATING.md` | `open_url` | — | 链接固定为本项目仓库（`:34-42`） |
| SET-10 | 通用·申请添加语言 | 按钮 | `settings.requestLanguage` | `src/components/SettingsOverlay.tsx:1231-1238` | 打开本项目 issue 新建页 | `open_url` | — | — |
| SET-11 | 系统·关闭到托盘 | 开关 | `settings.closeToTray` | `src/components/SettingsOverlay.tsx:1251-1260` | `setCloseToTray` | `set_prefs` | — | — |
| SET-12 | 系统·开机自启 | 开关 | `settings.autostart` | `src/components/SettingsOverlay.tsx:1262-1295` | `ipc.setAutostart`；失败回填真实状态并 toast | `set_autostart`/`get_autostart` | Windows | 串行化落盘 + 读取代次防旧值覆盖（`:1270-1291`） |
| SET-13 | 系统·启动时最小化 | 开关 | `settings.startMinimized` | `src/components/SettingsOverlay.tsx:1297-1306` | `setStartMinimized` | `set_prefs` | — | 影响启动页交接后是否 show 主窗（`src/App.tsx:601`） |
| SET-14 | 系统·启动恢复上次启用 | 开关 | `settings.restoreOnLaunch` | `src/components/SettingsOverlay.tsx:1308-1317` | `setRestoreOnLaunch` | `set_prefs` + 启动时 `set_fonts_active`（record=false） | — | PRD §6：恢复不算用户意图，不续台账 |
| SET-15 | 系统·速览快捷键 | 按钮（录制） | `settings.quickbarHotkey` / `...Recording` | `src/components/SettingsOverlay.tsx:1324-1331`、`:729-747` | 点击开始录制；按键组合→`setQuickbarHotkey`；Esc 取消 | `set_quickbar_hotkey` | — | 录制期间 capture 拦全应用按键；关面板必退录制（`:723-727`） |
| SET-16 | 系统·快捷键复位 | 按钮 | `settings.quickbarHotkeyReset` | `src/components/SettingsOverlay.tsx:1332-1341` | 恢复 `DEFAULT_HOTKEY` | `set_quickbar_hotkey` | 非默认值且未录制 | — |
| SET-17 | 系统·主界面按键唤出速览 | 开关 | `settings.quickbarHotkeyOpens` | `src/components/SettingsOverlay.tsx:1345-1354` | `setQuickbarHotkeyOpens` | `set_prefs` | — | 关掉后热键只在速览内展开/收起（`src/App.tsx:710`） |
| SET-18 | 字体库·监视文件夹 | 开关 | `settings.watch` | `src/components/SettingsOverlay.tsx:1362-1373` | `updateSettings({watchEnabled})` | `set_settings` | — | — |
| SET-19 | 字体库·导入后自动启用 | 开关 | `settings.autoActivate` | `src/components/SettingsOverlay.tsx:1375-1386` | `updateSettings({autoActivateImports})` | `set_settings` | — | >64 个不自动启用（文案已说明） |
| SET-20 | 字体库·被监视文件夹 × | 按钮×N | `settings.removeFolder` / `hint.removeFolder` | `src/components/SettingsOverlay.tsx:1393-1410` | 从 `extraDirs` 移除（不删文件） | `set_settings` | 有额外目录 | — |
| SET-21 | 字体库·添加监视文件夹 | 按钮 | `settings.addFolder` | `src/components/SettingsOverlay.tsx:1411-1418` | 目录选择 → 追加 `extraDirs` | `set_settings` | 扫描中**禁用** | 重复目录静默忽略（`:749-753`） |
| SET-22 | 字体库·默认库路径 | 按钮 | `settings.libraryDefault` | `src/components/SettingsOverlay.tsx:1432-1446` | 打开该文件夹 | `open_folder` | — | 用 `open_folder` 而非 reveal（否则落到桌面，`:428-433` ipc 注释） |
| SET-23 | 字体库·启用自定义文件夹 | 开关 | `settings.libraryCustom` | `src/components/SettingsOverlay.tsx:1450-1454` | `setCustomDirEnabled` | `set_settings` | — | 关掉后整段 `settings-dim` |
| SET-24 | 字体库·添加库 | 按钮 | `settings.libraryAddFolder` | `src/components/SettingsOverlay.tsx:1457-1469` | 目录选择 → 追加（并切到新库） | `set_settings` | 已满 3 个**禁用** | 上限 3（与后端 `MAX_LIBRARY_DIRS` 一致） |
| SET-25 | 字体库·库地址行 | 按钮 | `settings.libraryChangeHint` | `src/components/SettingsOverlay.tsx:1483-1491` | 把这一行的库改指到另一个文件夹 | `set_settings` | — | 选到列表里已有的 → 直接切过去并 toast |
| SET-26 | 字体库·切换 | 按钮 | `settings.librarySwitch` / `settings.librarySwitchHint` | `src/components/SettingsOverlay.tsx:1497-1505` | 切换到该库（重扫） | `set_settings` | 非当前库 | 同一个库不重复触发 |
| SET-27 | 字体库·打开文件夹 | 按钮 | `settings.libraryReveal` | `src/components/SettingsOverlay.tsx:1506-1515` | `openFolder(dir)` | `open_folder` | — | — |
| SET-28 | 字体库·移除库 | 按钮 | `settings.libraryRemove` | `src/components/SettingsOverlay.tsx:1516-1523` | `removeLibraryDir`（只移除清单，不删文件；移除当前库则顺延第一个） | `set_settings` | — | — |
| SET-29 | 集成·本地 API 开关 | 开关 | `settings.apiOn` / `settings.apiOff` | `src/components/SettingsOverlay.tsx:1543-1547`、`:551-564` | `apiSetEnabled` 并回读状态；成功 toast 带端口 | `api_set_enabled`/`api_status` | — | 默认关；只监听 127.0.0.1 |
| SET-30 | 集成·端口输入 | 输入 | `settings.apiPort` / `settings.apiPortAuto` / `settings.apiPortHint` | `src/components/SettingsOverlay.tsx:1571-1588`、`:529-549` | 失焦/Enter 提交；空=自动(0)；非法值 toast 并回填 | `api_set_port` | — | 占用时会回退随机端口并显示 `settings.apiPortFallback`（`:525-526`、`:1560-1564`） |
| SET-31 | 集成·令牌显示/隐藏 | 按钮 | `settings.apiReveal`/`settings.apiHide` | `src/components/SettingsOverlay.tsx:1598-1604` | 切换明文/掩码 | — | API 开且有令牌 | 默认掩码（防录屏，`:394-395`） |
| SET-32 | 集成·复制令牌 | 按钮 | `settings.apiCopy` | `src/components/SettingsOverlay.tsx:1605-1607` | 写剪贴板 + toast | — | 同上 | — |
| SET-33 | 集成·重置令牌 | 按钮 | `settings.apiResetToken` | `src/components/SettingsOverlay.tsx:1608-1610` | `apiResetToken`（旧令牌立即失效） | `api_reset_token` | 同上 | — |
| SET-34 | 集成·允许危险操作 | 开关 | `settings.apiDangerous` | `src/components/SettingsOverlay.tsx:1616-1620` | `apiSetDangerous` | `api_set_dangerous` | API 开 | 与「谁可以做」是两道闸（与） |
| SET-35 | 集成·危险操作客户端勾选 | 复选×N | `settings.apiDangerousAllow` / `apiClientApi` / `apiClientMcp` / 插件名 | `src/components/SettingsOverlay.tsx:1628-1657` | 勾/取消 → `apiSetDangerousAllow` | `api_set_dangerous_allow` | 危险操作开 | 清单 = api + mcp + 每个插件 + 已存在的具名客户端 |
| SET-36 | 集成·添加具名客户端 | 输入 + 按钮 | `settings.apiClientAdd` / `apiClientAddHint` / `apiClientAddBad` | `src/components/SettingsOverlay.tsx:1658-1672`、`:566-576` | 校验 `^(api\|mcp):name$` 后加入允许清单 | `api_set_dangerous_allow` | 危险操作开 | 格式不符直接 toast 拒绝 |
| SET-37 | 插件·从 ZIP 安装 | 按钮 | `settings.pluginsInstallZip` | `src/components/SettingsOverlay.tsx:1698-1701`、`:629-642` | 选 zip → `pluginInstallZip` → 刷清单 + toast | `plugin_install_zip`/`plugins_list` | — | 更新只覆盖代码，config/secret/state 保留 |
| SET-38 | 插件·重新扫描 | 按钮 | `settings.pluginsRefresh` | `src/components/SettingsOverlay.tsx:1702-1705`、`:645-652` | 刷清单；空则提示「暂无插件」 | `plugins_list` | — | 必须有反馈，否则像没反应 |
| SET-39 | 插件·打开插件目录 | 按钮 | `settings.pluginsOpenDir` | `src/components/SettingsOverlay.tsx:1706-1709` | 打开插件文件夹 | `plugins_open_dir` | — | — |
| SET-40 | 插件行·启停 | 开关×N | 插件名 | `src/components/SettingsOverlay.tsx:1759-1763`、`:654-663` | `pluginSetEnabled` → 刷清单 + toast | `plugin_set_enabled` | 每个插件一行 | 失败 toast，最终必刷清单 |
| SET-41 | 插件行·右键 | 右键 | `settings.pluginsRowHint` | `src/components/SettingsOverlay.tsx:1752-1756` | 打开插件菜单（插件声明的 `on:"plugin"` 项 + 打开目录） | `plugin_invoke`（hook=`context-menu`） | — | payload 带 `source:"plugin-row"`（`src/lib/pluginMenu.tsx`） |
| SET-42 | 插件行·打开日志 | 按钮 | `settings.pluginsOpenLog` | `src/components/SettingsOverlay.tsx:1800-1813` | `logFilePath()` → `openFile()` | `log_file_path`/`open_file` | 仅插件出错时出现 | 失败 toast |
| SET-43 | 插件行·设置齿轮 | 按钮 | `settings.pluginsSettings` / `settings.pluginsSettingsOff` | `src/components/SettingsOverlay.tsx:1816-1829` | 让插件自己弹设置面板 | `plugin_invoke`（`settings.hook`） | 插件声明了 settings；未运行则**禁用** | — |
| SET-44 | 插件行·打开该插件文件夹 | 按钮 | `settings.pluginsOpenOne` | `src/components/SettingsOverlay.tsx:1831-1839` | `openFolder(p.dir)` | `open_folder` | 每行都有 | — |
| SET-45 | 插件中心·下载面板 | 按钮 | `settings.pluginCenterDownload` / `...DownloadingShort` | `src/components/SettingsOverlay.tsx:1906-1920`、`:408-421` | 下载安装面板（进度走 `workshop:progress`）+ toast | `workshop_panel_download` | 未安装；下载中禁用 | 进度百分比夹在 0–100（`:1870-1884`） |
| SET-46 | 插件中心·打开面板 | 按钮 | `settings.pluginCenterOpen` | `src/components/SettingsOverlay.tsx:1889-1896` | `dispatch(OPEN_WORKSHOP_EVENT)` | `workshop_panel_url` | 已安装 | 与标题栏同一入口 |
| SET-47 | 插件中心·卸载面板 | 按钮 | `settings.pluginCenterUninstall` | `src/components/SettingsOverlay.tsx:1897-1904` | `workshopPanelUninstall` + 公告侧栏 | `workshop_panel_uninstall` | 已安装；下载中禁用 | — |
| SET-48 | 插件中心·面板自动更新 | 开关 | `settings.pluginCenterAutoUpdate` | `src/components/PluginCenterAutoUpdate.tsx:38-54` | `setPrefs({pluginCenterAutoUpdate})`，失败回滚 | `set_prefs` | prefs 读成功后渲染 | 默认开；关掉后一次请求都不发 |
| SET-49 | 亲和·启用 | 开关 | `settings.affinityEnable` | `src/components/SettingsOverlay.tsx:1938-1951` | `updateSettings({affinityEnabled})` 后刷新连接状态 | `set_settings`/`affinity_connection` | **非 Linux** | — |
| SET-50 | 亲和·退出时停用 | 开关 | `settings.affinityDeactivate` | `src/components/SettingsOverlay.tsx:1952-1963` | `updateSettings({affinityDeactivateOnQuit})` | `set_settings` | 非 Linux | — |
| SET-51 | 亲和·连接状态行 | 展示 | `settings.affinityConnection` + 在线/离线/已停用 | `src/components/SettingsOverlay.tsx:170-193` | 不可点；每 2 秒轮询 | `affinity_link` | 非 Linux | 独立子组件订阅，避免整面板重渲染 |
| SET-52 | 在线·启用在线字体 | 开关 | `settings.onlineEnable` | `src/components/SettingsOverlay.tsx:1974-1986` | `updateSettings({onlineFontsEnabled})`；关掉时清空在线缓存与详情 | `set_settings` | — | 关掉后侧栏入口消失、不发任何网络请求 |
| SET-53 | 数据·连字体一起导出 | 复选 | `settings.exportPackToggle` / `settings.exportPackHint` / `settings.lastPackAt` | `src/components/SettingsOverlay.tsx:1998-2018`、`:348-363` | 写 localStorage `zfm.exportFonts`；勾上后显示上次打包日期 | — | — | 本机习惯，不进 state.json |
| SET-54 | 数据·导出 | 按钮 | `settings.export` / `settings.exportDataTitle` / `settings.exportPackTitle` | `src/components/SettingsOverlay.tsx:2021-2029`、`:977-1002` | 勾了「连字体」→ 打包 `.P-FontManager`（先关设置让进度条露出来）；否则导出 `.D-FontManager` | `export_library_pack`/`export_library_data` | — | 整包 >2GB 自动分卷；只有整包才记「上次导出时间」 |
| SET-55 | 数据·导入 | 按钮 | `settings.import` / `settings.importDataTitle` | `src/components/SettingsOverlay.tsx:2030-2033`、`:1004-1025` | 选文件 → 按内容嗅探分发（P/S/D/L/json） | `import_library_file`→ 内部 `import_library_pack`/`merge` | — | 后缀只作过滤器；S/P 包会先关设置露出进度条 |
| SET-56 | 数据·去重预览 | 按钮 | `settings.dedupePreview` / `hint.dedupePreview` | `src/components/SettingsOverlay.tsx:2048-2054`、`:846-872` | `dedupeFontLibrary(true)` 只统计 | `dedupe_font_library` | — | 0 个时 info toast（附两类跳过原因） |
| SET-57 | 数据·去重执行 | 按钮 | `settings.dedupeRun` / `hint.dedupeRun` | `src/components/SettingsOverlay.tsx:2055-2061` | 真移动到 `_重复字体/`，成功后 `rescan()` | `dedupe_font_library` | — | 只移动不删除；同名不同内容保留 |
| SET-58 | 数据·去重还原 | 按钮 | `settings.dedupeRestore` / `hint.dedupeRestore` | `src/components/SettingsOverlay.tsx:2062-2068`、`:875-890` | `restoreDedupedFonts()` 并重扫 | `restore_deduped_fonts` | — | 原位被占用则跳过 |
| SET-59 | 数据·注册表重名·预览 | 按钮 | `settings.registryRepairPreview` / `hint.registryRepairPreview` | `src/components/SettingsOverlay.tsx:2079-2085`、`:897-945` | `registryRepair(true)` 只读统计 | `registry_repair` | — | 0 个 orphan → info「无需修复」 |
| SET-60 | 数据·注册表重名·修复 | 按钮（两步） | `settings.registryRepairRun` / `...RunArmed` / `registryRepairConfirmAsk` | `src/components/SettingsOverlay.tsx:2086-2094`、`:956-975` | 第一次点=「武装」（8s 自动复位 + toast 说明），第二次点才真写注册表（先备份） | `registry_repair` | — | 不复用 DestructiveConfirmDialog（只认删除类 kind） |
| SET-61 | 数据·目录名重算 | 按钮 | `settings.labelResyncOpen` | `src/components/SettingsOverlay.tsx:2108-2114` | 打开 `LabelResyncDialog`（默认只预演） | `resync_library_labels` | 扫描中**禁用** | — |
| SET-62 | 外观·主题 | 单选×3 | `theme.light/dark/system` | `src/components/SettingsOverlay.tsx:2123-2151` | `setThemePref` | `set_prefs` | — | roving tabindex + 方向键（`:200-213`） |
| SET-63 | 外观·主窗口边框色 | 单选×5 | `settings.glowAccent/glowInk/glowPaper/glowGray/glowNone` | `src/components/FrameGlowPicker.tsx:33-57` | `setFrameGlowMain` | `set_prefs` | — | 「无边框」= 宽度归零，不是透明色（DWM 会填白） |
| SET-64 | 外观·速览面板边框色 | 单选×5 | 同上 | `src/components/FrameGlowPicker.tsx:33-57` | `setFrameGlowQuick` | `set_prefs` | — | 与主窗口分开记 |
| SET-65 | 外观·动效 | 单选×2 | `settings.motionSystem` / `motionReduced` | `src/components/SettingsOverlay.tsx:2166-2194` | `setMotionPref` | `set_prefs` | — | 影响 `MotionConfig reducedMotion` 与各处显式接管（width/height 类动画） |
| SET-66 | 外观·减少透明度 | 开关 | `settings.reduceTransparency` | `src/components/SettingsOverlay.tsx:2195-2205` | `setTransparencyPref(reduced\|full)` | `set_prefs` | — | — |
| SET-67 | 外观·界面缩放 | 单选×6 | `settings.uiScale` / `uiScaleAuto` / `uiScaleAutoSub` | `src/components/SettingsOverlay.tsx:2206-2240`、`src/state/fontStore.ts:5161` | `setUiScale(step)` → 写窗口缩放 | `set_ui_scale` | — | 自动档显示当前实际百分比 |
| SET-68 | 外观·界面音效 | 单选×3 | `sound.off/subtle/on` | `src/components/SettingsOverlay.tsx:2243-2274` | `setSoundPref` | `set_prefs` + `play_sound` | — | — |
| SET-69 | 外观·自动标签开关 | 开关 | `settings.autoTag` / `autoTagSub` / `autoTagStats` | `src/components/SettingsOverlay.tsx:233-275` | `setAutoTagEnabled`；统计「N 个自动标签覆盖 M 族」 | `set_prefs` | — | 只给开关不给阈值滑条（阈值是校准参数不是偏好） |
| SET-70 | 更新·自动检查 | 开关 | `settings.updateAuto` / `updateAutoSub` | `src/components/UpdateSection.tsx:186-195`、`:122-125` | `setPrefs({updateCheck})` | `set_prefs` | — | 关掉后连版本号都不查 |
| SET-71 | 更新·立即检查 | 按钮 | `settings.updateCheck` / `updateChecking` / `updateCheckHint` | `src/components/UpdateSection.tsx:198-206` | `checkUpdate(true)`，显示结果或错误 | `check_update` | 检查中/下载中禁用 | 手点失败会弹 toast |
| SET-72 | 更新·下载并安装 / 打开发布页 | 按钮（双态） | `settings.updateInstallNow` / `settings.updateDownload` | `src/components/UpdateSection.tsx:211-225`、`:140-177` | 有新版且可自动装→下载+校验+静默安装；不可自动装→跳发布页 | `check_update`/`update_download`/`update_install`/`open_url` | 下载中整块隐藏 | 6 条硬边界（`:31-53`）；一次性锁防连点下两份 |
| SET-73 | 更新·跳过此版本 | 按钮 | `settings.updateSkip` / `updateSkipped` | `src/components/UpdateSection.tsx:226-230`、`:127-133` | `setPrefs({updateSkipped: latest})` | `set_prefs` | 有新版且未跳过 | — |
| SET-74 | 更新·关于版本行 | 展示 | `settings.updateCurrent` | `src/components/UpdateSection.tsx:189-191` | 不可点 | — | — | — |
| SET-75 | 底栏·重播导览 | 按钮 | `settings.replayTour` | `src/components/SettingsOverlay.tsx:2284-2292` | 关设置 + `startTour()` | — | — | — |
| SET-76 | 底栏·完成 | 按钮 | `settings.done` | `src/components/SettingsOverlay.tsx:2300-2305` | 关闭设置 | — | — | 没有「应用」按钮是刻意的 |
| SET-77 | 目录名重算对话框·关闭 | 按钮 | `labelResync.close` | `src/components/LabelResyncDialog.tsx:195-201` | 关闭 | — | — | 执行中禁用 |
| SET-78 | 目录名重算对话框·重命名 | 按钮 | `labelResync.apply` | `src/components/LabelResyncDialog.tsx:202-216`、`:93-116` | `resyncLibraryLabels(false)` → 成功关窗并重扫 | `resync_library_labels` | 有可改项 | 有失败项则留在面板上并 toast 部分成功 |

### 域 L：在线字体浏览（`OnlineView`）

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| ONL-01 | 未开启引导·打开设置 | 按钮 | `online.openSettings` | `src/components/OnlineView.tsx:304-306` | `setSettingsOpen(true)` | — | `onlineFontsEnabled=false` | 显示「联网前不联系任何服务器」 |
| ONL-02 | 报错态·重试 | 按钮 | `online.retry` | `src/components/OnlineView.tsx:317-319` | `loadOnlineCatalogue(true)` | `online_catalogue` | 取目录失败 | — |
| ONL-03 | 搜索框 | 输入 | `online.searchPlaceholder` | `src/components/OnlineView.tsx:339-346` | 300ms 防抖写 `onlineQuery` | — | — | — |
| ONL-04 | 搜索框·清空 | 按钮 | `top.searchClear` | `src/components/OnlineView.tsx:347-351` | 清空 | — | 有输入 | — |
| ONL-05 | 分类 chips | 按钮×6 | `online.cat.sans-serif/serif/display/handwriting/monospace/icons` | `src/components/OnlineView.tsx:353-363` | 单选切换（再点取消） | — | — | — |
| ONL-06 | 许可证 chips | 按钮×3 | `online.licences` / OFL/Apache/UFL | `src/components/OnlineView.tsx:364-375` | 单选切换 | — | — | — |
| ONL-07 | 变量字体开关 | 开关 | `online.variableOnly` | `src/components/OnlineView.tsx:376-379` | `setOnlineVariableOnly` | — | — | — |
| ONL-08 | 刷新目录 | 按钮 | `online.refresh` | `src/components/OnlineView.tsx:385-387` | `loadOnlineCatalogue(true)`（强制刷新） | `online_catalogue` | 加载中禁用 | — |
| ONL-09 | 来源 chips | 按钮×N | `online.sourcesLabel` + 主机名 | `src/components/OnlineView.tsx:388-401` | 选/取消来源筛选 | — | — | 来源只有该来源存在的族才显示 |
| ONL-10 | 来源·打开 | 链接 | `online.sourcesOpen` | `src/components/OnlineView.tsx:402-411` | 系统浏览器打开来源地址 | `open_url` | — | — |
| ONL-11 | 子集 chips | 按钮×N | `online.subsetsLabel` | `src/components/OnlineView.tsx:415-428` | 按 unicode-range 子集筛选 | — | 选的来源支持子集 | — |
| ONL-12 | 字体卡片 | 可点击卡 | 族名 + 分类/风格数/许可证 | `src/components/OnlineView.tsx:622-667` | 打开详情（Enter/Space 同效） | `online_family` | 最多渲染 400 张 | Space 自行消费，防冒泡成「启停选中字体」（`:631-639`） |
| ONL-13 | 超出 400 提示 | 展示 | `online.narrowDown` | `src/components/OnlineView.tsx:453-455` | 不可点 | — | 命中 >400 | — |
| ONL-14 | 详情浮层·关闭 | 按钮 | `online.close` | `src/components/OnlineView.tsx:491-493` | `closeFamily()` | — | 下载中禁用 | 点遮罩不关（下载中）；Esc 在栈顶且非下载中才关（`:97-112`） |
| ONL-15 | 详情·许可证全文 | 按钮 | `online.fullText` | `src/components/OnlineView.tsx:514-516` | 打开许可证页 | `open_url` | — | — |
| ONL-16 | 详情·加入字库 / 补全缺失 / 补许可证 | 按钮（三态文案） | `online.addToLibrary` / `fillMissing` / `fillLicense` / `downloading` / `downloadingProgress` | `src/components/OnlineView.tsx:551-581`、`:224-231` | 计算缺哪些文件后 `installOnlineFamily(id,{files,license})` | `online_download` + `install_online_family` | 覆盖状态非 complete | 已有的字重不重下；只缺许可证时不下字体文件 |
| ONL-17 | 详情·删除并重新下载 | 按钮（两步） | `online.redownload` / `online.confirmRedownload` / `online.redownloadHint` | `src/components/OnlineView.tsx:582-592`、`:233-258` | 第一次点武装（4s），第二次点 `reinstallOnlineFamily` | `uninstall_fonts`+`online_download` | 有可移除的本地副本 | 二次确认内嵌在按钮上 |
| ONL-18 | 详情·系统锁定说明 | 展示 | `online.systemLocked` | `src/components/OnlineView.tsx:593-594` | 不可点 | — | 全部齐全且不可移除 | — |
| ONL-19 | 页面提示·字体自渲染失败数 | 展示 | `online.selfFontFailed` | `src/components/OnlineView.tsx:431-433` | 不可点 | — | 有取不到自身字体的族 | 回退界面字体但不静默 |

### 域 M：回收站

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| TRS-01 | 回收站·清空 | 按钮 | `trash.empty` | `src/components/TrashView.tsx:36-43` | `emptyTrash()` **无二次确认** | `empty_trash` | 有条目 | 见 §7 线索 L-2 |
| TRS-02 | 条目·还原 | 按钮 | `trash.restore` / `hint.trashRestore` | `src/components/TrashView.tsx:72-81` | `restoreTrash(entry.id)` | `restore_from_trash` | 每条 | — |
| TRS-03 | 条目·删除 | 按钮 | `trash.delete` / `hint.trashDelete` | `src/components/TrashView.tsx:82-91` | `deleteTrashEntry(entry.id)` 永久删除，**无二次确认** | `delete_trash_entry` | 每条 | — |
| TRS-04 | 条目右键 | 菜单项×2 | `trash.restore` / `trash.deletePermanently` | `src/components/TrashView.tsx:56-66` | 同上两项 | 同上 | 每条 | — |
| TRS-05 | 空态 | 展示 | `trash.emptyTitle` / `trash.emptyBody` | `src/components/TrashView.tsx:15-28` | 不可点 | — | 无条目 | — |

### 域 N：关于

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| ABT-01 | 关于·应用仓库卡 | 按钮 | `about.appRepo` | `src/components/AboutView.tsx:49-55`、`:77-93` | 打开 GitHub 仓库 | `open_url` | — | 用 `invoke("open_url")`（`:33-35`） |
| ABT-02 | 关于·作者主页卡 | 按钮 | `about.githubProfile` | `src/components/AboutView.tsx:56-64` | 打开作者 GitHub 主页 | `open_url` | — | 上游仓库/作者卡已按用户要求删除（`:39-48`） |
| ABT-03 | 关于·功能一览/技术栈/赞助区 | 展示 | `about.feat*` / `about.stackAria` / `about.stillEarly.*` | `src/components/AboutView.tsx:105-191` | 不可点 | — | — | 二维码 2 张（支付宝/微信）为静态图 |

### 域 O：命令面板（`CommandPalette`）

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| CMD-01 | 触发 | 快捷键 | `palette.palette` / `sc.palette` | `src/App.tsx:858-867` | Ctrl/⌘+K 开合；其他弹层开着时不再叠 | — | — | 允许用同一组合键关掉自己 |
| CMD-02 | 搜索输入 | 输入 | `palette.placeholder` / `palette.searchAria` | `src/components/CommandPalette.tsx:328-335` | 过滤命令 + 族名（≥2 字才出字体结果） | — | — | 空查询只列前 9 条（`:236-237`） |
| CMD-03 | 命令项 | 菜单项×N | 见下 | `src/components/CommandPalette.tsx:341-356` | 执行并关面板 | 见各 run | — | ↑↓ 移动、Enter 执行、Esc 关（`:278-300`） |
| CMD-04 | 命令·导航 9 项 | 菜单项×9 | `palette.goLibrary/goFavorites/goLastImported/goActivated/goSession/goDeactivated/goSystem/goTrash/palette.about` | `src/components/CommandPalette.tsx:80-133` | `setNav(...)` | — | — | — |
| CMD-05 | 命令·打开分组 | 菜单项×N | `palette.openCollection` | `src/components/CommandPalette.tsx:134-143` | `setNav({collection})` | — | 有分组 | 动态生成 |
| CMD-06 | 命令·视图 3 项 | 菜单项×3 | `palette.viewGrid/viewList/viewSpecimen` | `src/components/CommandPalette.tsx:144-161` | `setViewMode` | — | — | — |
| CMD-07 | 命令·主题 3 项 | 菜单项×3 | `palette.theme` | `src/components/CommandPalette.tsx:162-169` | `setThemePref` | `set_prefs` | — | — |
| CMD-08 | 命令·语言 10 项 | 菜单项×10 | `palette.language` | `src/components/CommandPalette.tsx:170-182` | `setLocalePref` | `set_prefs` | — | system + 9 语言 |
| CMD-09 | 命令·在软件中应用 3 项 | 菜单项×3 | `palette.applyInApp` | `src/components/CommandPalette.tsx:183-195` | `applyFamilyInApp` | `apply_font_in_app` | `adobeAvailable` 且有选中族 | CorelDRAW 仅 Windows（`ipc.ts:210-218`） |
| CMD-10 | 命令·全选 | 菜单项 | `palette.selectAll` | `src/components/CommandPalette.tsx:196-205` | `selectAll()` | — | 还有未选项 | — |
| CMD-11 | 命令·对比已选 | 菜单项 | `palette.compareSelected` | `src/components/CommandPalette.tsx:206-215` | `openCompare(selection)` | — | 已选≥2 | — |
| CMD-12 | 命令·重扫 / 设置 / 快捷键 / 关于 | 菜单项×4 | `palette.rescan` / `palette.settings` / `palette.shortcuts` / `palette.about` | `src/components/CommandPalette.tsx:216-233` | `rescan` / `setSettingsOpen` / `setHelpOpen` / `setNav` | `scan_fonts` | — | — |
| CMD-13 | 字体结果项 | 菜单项×≤6 | 族名 + 样式数 | `src/components/CommandPalette.tsx:245-263` | 关面板 → 回库并选中该族 | — | 查询≥2 字 | — |

### 域 P：快捷键面板（`ShortcutsOverlay`）

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| SCP-01 | 触发 | 快捷键 | `sc.thisOverlay` | `src/App.tsx:869-879` | `?` 开合（焦点在输入框内不开） | — | — | `?` 是纯全局键，按钮不消费（不要复用 `spaceTakenByTarget`，`:842-851` 注释） |
| SCP-02 | 面板·关闭 | 按钮（Esc 键帽） | `shortcuts.close` | `src/components/ShortcutsOverlay.tsx:148-155` | `setHelpOpen(false)` | — | — | Esc 仅栈顶生效（`:110-122`）；点遮罩同效 |
| SCP-03 | 面板内容 | 展示（4 组 27 行） | `sc.navigate/select/act/quickview/help` | `src/components/ShortcutsOverlay.tsx:13-70` | 不可点 | — | — | 内容需与 §3 快捷键表逐行一致（QA 应核对） |
| SCP-04 | 页脚说明 | 展示 | `shortcuts.footer` | `src/components/ShortcutsOverlay.tsx:169` | 不可点 | — | — | — |

### 域 Q：导览（`Onboarding`，18 步）

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| TUR-01 | 首次邀请卡·开始 | 按钮 | `tour.take` | `src/components/Onboarding.tsx:479-486` | `startTour()`：`tourStep=0`；若当前在回收站/关于/在线，先切回字体库 | — | `phase=ready` 且库非空且未导览过 | 卡片是完整界面尺寸，速览里不渲染（`:444-446`）；开始**不**落盘（`fontStore.ts:4826-4830`） |
| TUR-02 | 首次邀请卡·跳过 | 按钮 | `tour.skipAria` | `src/components/Onboarding.tsx:487-489` | `endTour()`：清 `tourStep`、置 `onboarded=true`、清选择，并 `persistPrefs` | `set_prefs`（onboarded） | 同上 | 只有结束路径才落盘（`fontStore.ts:4831-4835`） |
| TUR-03 | 导览卡·跳过 | 按钮 | `tour.skip` | `src/components/Onboarding.tsx:559-561` | 结束导览（含退出速览相位） | — | 导览中 | — |
| TUR-04 | 导览卡·上一步 | 按钮 | `tour.back` | `src/components/Onboarding.tsx:562-571` | `setTourStep(step-1)` | — | 非第一步 | — |
| TUR-05 | 导览卡·下一步/完成 | 按钮 | `tour.next` / `tour.finish` | `src/components/Onboarding.tsx:572-580` | 下一步或结束 | — | — | 最后一步显示「完成」 |
| TUR-06 | 导览键盘 | 快捷键 | — | `src/components/Onboarding.tsx:379-427` | →/Enter 下一步、← 上一步、Esc 结束；Tab 锁在卡片内 | — | 导览为栈顶 | 用 `stopImmediatePropagation` 压住速览自己的 Esc 监听 |
| TUR-07 | 导览·速览步切窗口 | 隐式 | `tour.quickbar.*` | `src/components/Onboarding.tsx:331-343`、`src/lib/tourQuickbar.ts` | 走到该步真把窗口切进速览并在速览里讲；失败则退回指入口按钮 | `set_quickbar_mode` | 第 15 步 | 进出窗口由相位机收敛，避免 onEnter 重入 |
| TUR-08 | 导览·步进内容 | 展示×18 | `tour.*.title/body` | `src/components/Onboarding.tsx:30-149` | 不可点 | — | — | 靶子不存在时自动跳步（`:372-377`） |

### 域 R：对话框与浮层（按钮级）

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| DLG-01 | 重复字体报告·遮罩关闭 | 遮罩点击 | — | `src/components/DuplicateDialog.tsx:54-61` | 关闭报告 | — | 导入产生重复 | 6.5s 自动关闭，但焦点进入控件后暂停倒计时（`:23-34`、`:70-76`） |
| DLG-02 | 重复字体报告·Esc | 快捷键 | — | `src/components/DuplicateDialog.tsx:35-44` | 栈顶时关闭 | — | 同上 | — |
| DLG-03 | 批量移入回收站·取消 | 按钮 | `trashConfirm.cancel` | `src/components/TrashConfirmDialog.tsx:103-110` | `cancelTrash()` | — | 触发来源：Delete 超阈值或右键「将 N 个移到回收站」 | — |
| DLG-04 | 批量移入回收站·确认 | 按钮 | `trashConfirm.confirm` / `trashConfirm.working` | `src/components/TrashConfirmDialog.tsx:111-125` | `confirmTrash()`（一次 IPC 批量） | `uninstall_fonts` | 同上 | 点后锁按钮防连点（`:30-31`） |
| DLG-05 | 续做未完成批量·放弃 | 按钮 | `resumeBatch.discard` | `src/components/ResumeBatchDialog.tsx:95-103` | `dismissPendingResume()`（清断点） | `batch_checkpoint` | 启动时存在断点 | — |
| DLG-06 | 续做未完成批量·继续 | 按钮 | `resumeBatch.continue` | `src/components/ResumeBatchDialog.tsx:104-114` | `resumePendingBatch(cp)` 原路跑完剩余清单 | `set_fonts_active` + `batch_checkpoint` | 同上 | 绝不背着用户自动动注册表 |
| DLG-07 | 删除分组/清空快照·取消 | 按钮 | `confirmDestructive.cancel` | `src/components/DestructiveConfirmDialog.tsx:98-106` | `cancelPendingDestructive()` | — | 非空分组删除 / 非空快照清空 | — |
| DLG-08 | 删除分组/清空快照·确认 | 按钮（双态文案） | `confirmDestructive.delete` / `confirmDestructive.clear` | `src/components/DestructiveConfirmDialog.tsx:107-118` | 确认即执行（删分组 / 清空快照） | `delete_collection` / `save_snapshot` | 同上 | 只清元数据，不动字体文件 |
| DLG-09 | 批量打标签·输入 | 输入 | `bulk.placeholder` / `bulk.tagNameAria` | `src/components/BulkTagPrompt.tsx:95-108` | Enter 提交；Esc 关闭 | `set_tags` | 由右键「新建标签」/TagDock「+标签」触发 | — |
| DLG-10 | 批量打标签·候选 | 按钮×≤24 | `bulk.candidatesAria` | `src/components/BulkTagPrompt.tsx:109-123` | 点一下直接套用该标签并关框 | `set_tags` | 库里有手工标签 | 候选只取手工标签（自动标签挂不上去） |
| DLG-11 | 批量打标签·套用 | 按钮 | `bulk.apply` | `src/components/BulkTagPrompt.tsx:124-132` | `applyTagToFamilies(tag, families)` | `set_tags` | 输入非空 | — |
| DLG-12 | 批量打标签·关闭 | 按钮 | `bulk.cancel` | `src/components/BulkTagPrompt.tsx:87-93` | 关闭 | — | — | 点遮罩同效（`:69`） |
| DLG-13 | 目录名重算 | 见 SET-77 / SET-78 | — | `src/components/LabelResyncDialog.tsx:194-217` | — | `resync_library_labels` | — | — |

### 域 S：拖放导入与安装进度

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| DND-01 | 拖入窗口 | 拖放热区 | `drop.sub` | `src/components/DropZone.tsx:62-106` | 拖入即显示左右两块选择面板 | — | **速览界面不接拖放**（`QuickBar` 挂空监听吃掉事件：`QuickBar.tsx:591-598`；`DropZone.tsx:66-69` 再判一次） | 拖放事件是窗口级 |
| DND-02 | 左半区「加入字库」 | 拖放目标（link） | `drop.linkTitle` / `drop.linkSub` | `src/components/DropZone.tsx:142-148` | 落点不在右半区 → `installPaths(paths,"link")`（只登记路径） | `install_fonts` | 拖拽中 | 高亮随指针位置切换（`sideAt`，`:43-56`） |
| DND-03 | 右半区「复制到…」 | 拖放目标（move） | `drop.moveTitle` / `drop.moveTitleDefault` / `drop.moveSub` | `src/components/DropZone.tsx:149-157` | 落点在右半区 → `installPaths(paths,"move")`（删原件；跨盘降级为复制+原件进回收站） | `install_fonts` | 拖拽中 | 目标路径随 `libraryDirEnabled` 变化 |
| DND-04 | zip 落盘 | 隐式 | `toast.pluginZipInstalled` / `toast.pluginZipFailed` | `src/components/DropZone.tsx:78-101` | 先 `pluginProbeZip`：是插件包 → 装插件；不是 → 当字体包安装 | `plugin_probe_zip`/`plugin_install_zip`/`install_fonts` | 拖入 .zip | 一个包里混多个字族会被整包拒绝并提示 |
| DND-05 | 安装进度浮条 | 展示（`install:progress`） | `drop.installing` | `src/components/DropZone.tsx:163-190` | 不可点；每批结束 900ms 后自动消失 | 事件 `install:progress` | 安装中 | 新进度会取消上一批的收尾定时器（`:22-34`） |

### 域 T：底部状态条与系统级进度

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| BAR-01 | 读库进度条 | 展示 | `load.*` / `scan.*` / `hint.loadProgress` | `src/components/LoadProgress.tsx:130-160` | 不可点（悬停解释口径） | 事件 `scan:progress`（`scanFonts` 流式） | 读库中或刚完成 320ms | 闸门避免快扫闪一下（`:104-107`） |
| BAR-02 | 读库降级·重试 | 按钮 | `load.retry` | `src/components/LoadProgress.tsx:151-158` | `rescan()` | `scan_fonts` | `phase=error` 且已有种子 | 不清空列表（ADR-07） |
| BAR-03 | 快照应用进度·取消 | 按钮 | `snap.cancel` / `snap.cancelTip` | `src/components/ApplyProgress.tsx:70-78` | `cancelApply()`（已完成批次保留，未做的跳退原值） | — | 应用/撤销进行中且未取消 | 撤销过程本身不再给取消（`:69`） |
| BAR-04 | 已取消通知·撤销 | 按钮 | `snap.cancelUndo` / `snap.cancelUndoTip` | `src/components/ApplyProgress.tsx:86-92` | `undoLastApply()` | `set_fonts_active` | 出现取消通知 | 常驻条（不用 6s toast），眼睛在列表上也来得及点 |
| BAR-05 | 已取消通知·关闭 | 按钮 | `snap.noticeClose` | `src/components/ApplyProgress.tsx:93-99` | `dismissApplyNotice()` | — | 同上 | — |
| BAR-06 | 整包打包进度·取消 | 按钮 | `pack.cancel` / `pack.cancelHint` | `src/components/PackProgress.tsx:44-52` | `cancelExportPack()`（只置标志，清理在后端循环里做） | `cancel_export_pack` | **仅导出** | 导入不支持中途停止（会铺一半字体） |
| BAR-07 | 插件安装进度 | 展示 | `plugin.*`（组件内） | `src/components/PluginProgress.tsx:59` | 不可点 | 事件 `plugin:*` | 插件装卸中 | — |

### 域 U：托盘菜单（自绘窗口）

| 元素ID | 界面位置 | 类型 | 文案键/标签 | 代码位置 | 触发行为 | IPC/后端 | 条件 | 约束 |
|---|---|---|---|---|---|---|---|---|
| TRAY-01 | 托盘菜单·打开主界面 | 菜单项 | 「Open FontManager」（`src/tray.ts:81`） | `src/tray.ts:418-420` | `invoke("tray_open_main",{target:"main"})` → 原生先 show 主窗再 emit `tray://open` | `tray_open_main` | 每次显示重建菜单 | 顺序固定：打开→插件中心→设置→切库→切语言→检查更新→分隔线→退出（`:412-416`） |
| TRAY-02 | 托盘菜单·插件中心 | 菜单项 | `side.pluginCenter` | `src/tray.ts:421-425` | `tray_open_main` target=`pluginCenter` → 前端 dispatch 开面板 | `tray_open_main`、`workshop_panel_url` | 同上 | 未装面板时前端 toast 报错（`src/App.tsx:769-773`） |
| TRAY-03 | 托盘菜单·设置 | 菜单项 | `settings.title` | `src/tray.ts:426-428` | `tray_open_main` target=`settings` → `setSettingsOpen(true)` | `tray_open_main` | 同上 | 停在速览时先还原完整界面（`src/App.tsx:763-768`） |
| TRAY-04 | 托盘菜单·切换字体库 ▸ | 二级菜单 | 「Switch font library」 | `src/tray.ts:430-432`、`:439-457` | 每个库一行（带 ✓）；点击 `tray_switch_library` → 写盘 + emit `tray://library-changed` → 前端重拉设置并 `rescan` | `tray_switch_library` | **仅多库时渲染**（`:429-432`） | 库清单来自 `tray_menu_data`（`lib.rs:3168`） |
| TRAY-05 | 托盘菜单·切换语言 ▸ | 二级菜单 | 「Switch language」 | `src/tray.ts:433`、`:458-464` | 每个语言一行；点击 `tray_set_locale` → 前端热切语言 | `tray_set_locale` | 恒有 | 语言白名单与前端 `LOCALES` 对齐（`lib.rs:4492` 单测） |
| TRAY-06 | 托盘菜单·检查更新 | 菜单项（原地变文案） | `settings.updateCheck` / `updateChecking` / `updateUpToDate` / `updateFound` / `updateFailed` | `src/tray.ts:364-403`、`:434` | `check_update(force=true)` 只读版本号；结果就地改这一行文字 | `check_update` | — | 绝不触发下载（文件头约束 `:22`） |
| TRAY-07 | 托盘菜单·退出 | 菜单项 | 「Quit」 | `src/tray.ts:435-437` | `tray_quit` | `tray_quit` | — | — |
| TRAY-08 | 托盘菜单·Esc | 快捷键 | — | `src/tray.ts:626-628` | `tray_menu_hide` | `tray_menu_hide` | 菜单显示中 | 点别处由失焦 hide 兜 |

### 域 V：系统级事件（非界面，但影响界面状态）

| 元素ID | 事件 | 触发 | 行为 | 代码位置 | 关联 IPC/后端 |
|---|---|---|---|---|---|
| SYS-01 | 全局快捷键 `Alt+\`` | 系统级热键（任意焦点） | 速览里→展开/收起；完整界面且 `quickbarHotkeyOpens` 开→进速览并展开面板 | `src/App.tsx:700-731`、`src/components/QuickBar.tsx`（`useQuickbarDock`） | `set_quickbar_hotkey`、`focus_quickbar` |
| SYS-02 | 热键注册失败 | 系统 | toast `toast.hotkeyFailed` + 被占用键组合 | `src/App.tsx:735-753` | 事件 `quickbar://hotkey-error` |
| SYS-03 | 单实例唤起 | 再点一次桌面/开始菜单图标 | 还原速览→unminimize→show→focus | `src/App.tsx:611-635` | 事件 `app://activate` |
| SYS-04 | 双击导出文件启动 | 第二实例写请求文件后退出 | 首实例 `importLibraryFile(path)` | `src/App.tsx:673-698`、`:566-578` | 事件 `app://open-file`、`take_pending_open_file` |
| SYS-05 | 启动页交接 | 种子就绪 | `splashDone()`；失败则自己 show 主窗 | `src/App.tsx:590-607` | `splash_done` |
| SYS-06 | 自动检查更新 | 启动 + 每 6 小时一次「是否到 24h」 | 每天最多一次请求；有新版弹带「查看」的 toast；失败静默 | `src/App.tsx:330-374` | `get_prefs`、`check_update`、`open_url` |
| SYS-07 | 插件中心面板自动更新 | 启动 12s 后 | 面板已装且开关开 → 查一次，更新后 toast + 广播 | `src/App.tsx:376-415`、`src/components/PanelHost.tsx:48-51` | `workshop_panel_autoupdate` |
| SYS-08 | 标签到期自动清除 | 每 10 分钟 | `sweepExpiredTags()`，移除并 toast | `src/App.tsx:417-425` | `set_tags`/`set_prefs` |
| SYS-09 | 插件变更广播 | 面板里装/卸插件 | 重拉清单（右键菜单缓存 + 搜索建议 + 设置页） | `src/App.tsx:812-830`、`SettingsOverlay.tsx:500-522` | 事件 `plugins:changed` |
| SYS-10 | 插件常驻提示 | 插件发 `plugin:hint` | 速览元信息行换成该句，到点消失 | `src/components/QuickBar.tsx:552-581` | 事件 `plugin:hint` |
| SYS-11 | 窗口最大化 | 系统 | `data-maximized` 切换（去内缩与圆角） | `src/App.tsx:637-671` | Tauri window `onResized` |
| SYS-12 | 滚动条靠近变粗 | 指针进任意滚动容器右缘 14px | 给该容器挂 `.scroll-hot`（thumb 1px→6px） | `src/App.tsx:498-560` | — |
| SYS-13 | Ctrl+滚轮缩放预览 | 任意位置（弹层打开时让路） | 改 `sizeIndex` / `specimenSizeIndex`；同时吃掉 WebView2 整页缩放 | `src/lib/useCtrlWheelZoom.ts:26-66` | — |

---

## 3. 全局快捷键表

> 依据 `src/App.tsx:832-1033`。生效前提统一：`e.defaultPrevented` 为假、不在速览界面（`st.quickbar` 为真时整段返回）、没有顶层弹层（`topLayerOpen()`，但见各行例外）。

| 键位 | 行为 | 代码行 | 生效条件 / 让路规则 |
|---|---|---|---|
| `Ctrl/⌘ + K` | 开合命令面板 | `App.tsx:858-867` | 自身可用来关；已开着别的顶层弹层时**不再打开** |
| `?`（Shift+/） | 开合快捷键帮助 | `App.tsx:869-879` | 焦点在输入框/文本域/contenteditable/`role=textbox` 内不开；**按钮不消费它**（可用它关掉自己） |
| `Esc` | ① 搜索框内：有内容清空，否则失焦；② 其它：退出挑字模式 + 取消选择 | `App.tsx:886-901` | 有顶层弹层时整段让路（各弹层自己消费 Esc，仅栈顶生效） |
| `/` | 聚焦全局搜索框 | `App.tsx:902-905` | 不在输入框内 |
| `Ctrl/⌘ + A` | 全选当前可见字族 | `App.tsx:907-916` | `phase!=="ready"`（种子阶段）静默忽略；对比/设置/帮助/命令面板开着时忽略 |
| `↑ ↓ ← →` | 移动选中项（←/↑ 上一条，→/↓ 下一条） | `App.tsx:918-933` | 不在输入框内；可见顺序为空时不动；对比/设置/帮助开着时忽略 |
| `Shift + 方向键` | 扩选一个区间 | `App.tsx:932` | 同上（`selectWith(..., "range", order)`） |
| `Home` / `End` | 第一个 / 最后一个字族 | `App.tsx:927-928` | 同上 |
| `Space` | 启用/停用当前选中字族 | `App.tsx:934-943` | 焦点不在输入框；焦点不在 `button/a[href]/select/contenteditable` 上（`spaceTakenByTarget`）；非字族视图不生效；需 `fam.deactivatable` |
| `C` | 打开对比（已选≥2） | `App.tsx:945-950` | 不在输入框；不带 Ctrl/⌘/Alt；已选<2 时不动 |
| `F` | 收藏/取消收藏选中字族 | `App.tsx:952-957` | 不在输入框；不带修饰键；需有选中族 |
| `Delete` / `Del` | 上下文删除：选中字体时=移到回收站（在分组/快照视图里=移出成员）；无选中但焦点在侧栏分组/快照行=删该容器 | `App.tsx:958-1013` | 非字族视图（回收站/关于/在线）**一律不碰字库**；有选中时优先按内容语义（Shift 是「真删/真移入回收站」逃生口） |
| `Shift + Delete` | 无论在哪个视图都「移到回收站」 | `App.tsx:977-991` | 同上；≥阈值走确认框 |
| `Shift + F10` 或 `Menu 键` | 在选中字族上打开右键菜单 | `App.tsx:1015-1029` | 不在输入框；需有选中族；菜单定位到卡片中部 |
| `Alt + \`` | 全局热键：速览开合（**系统级**） | `src/App.tsx:700-731` | 速览内交给速览自己；`quickbarHotkeyOpens` 关时完整界面不响应；组合键可在设置里改 |
| `Ctrl + 滚轮` | 调预览字号 | `src/lib/useCtrlWheelZoom.ts:26-66` | 顶层弹层打开时让路（`App.tsx:258`）；样张视图改样张档 |
| `Tab` | 遍历控件（卡片、行、tab 均可达） | 各组件自身 | 弹层内由焦点陷阱收口（`useFocusTrap`） |
| 速览内 `Esc` | 有关键词先清空，否则退出速览 | `src/components/QuickBar.tsx:855-874` | 速览界面 |
| 右键菜单内 `A–Z/0–9` | 进入菜单内「打字即搜」 | `ContextMenu.tsx:522-531` | 菜单打开且未在搜索态；输入法合成中不劫持 |
| 右键菜单内 `Tab` | 切换搜索范围（已启用 ↔ 全部） | `ContextMenu.tsx:538-546` | 仅在菜单搜索态 |
| 菜单内 `↑↓ Home End` / `→` / `←` | 菜单内移动 / 展开子菜单 / 收起子菜单 | `ContextMenu.tsx:276-292`、`:508-521`、`:229-235` | 菜单打开；焦点在菜单内 |
| 分组/快照行 `F2` | 重命名该容器（分组行） / 打开标签编辑卡（标签行） | `Sidebar.tsx:902-905`、`TagDock.tsx:389-394` | 焦点在该行 |

---

## 4. 右键菜单全表

> 宿主：`src/design/primitives/ContextMenu.tsx`（统一 portal、Esc、滚轮、焦点归还）。所有项均来自 `MenuItem` 联合类型（`item` / `separator` / `heading` / `check` / `submenu`）。

### 4.1 字族菜单（卡片 / 列表行 / 样张格 / 搜索建议）— `src/lib/menus.tsx:515-786`

| # | 菜单项 | 类型 | 文案键 | 代码行 | 触发 |
|---|---|---|---|---|---|
| 1 | 启用 / 停用 | item | `menu.activate`/`menu.deactivate` | `menus.tsx:532-537` | `setFamilyActive`；系统字体禁用 |
| 2 | 启用至关闭 | item | `menu.activateUntilClose` | `menus.tsx:538-546` | `activateFamilySession`；仅「未启用且可停用」时出现 |
| 3 | 加入/移出收藏 | item | `menu.addToFavorites`/`menu.removeFromFavorites` | `menus.tsx:547-551` | `toggleFavorite` |
| 4 | 在 Photoshop / Illustrator / CorelDRAW 中应用 ×3 | item×3 | `menu.applyInApp` | `menus.tsx:552-563` | `applyFamilyInApp`；`adobeAvailable` 时才出现 |
| 5 | 分组 ▸ | submenu | `menu.collections` | `menus.tsx:565-594` | 每分组一个勾选项 `toggleFamilyInCollection`；末尾「新建分组…」→ 打开侧栏新建态（速览里不给新建） |
| 6 | 快照 ▸ | submenu | `menu.snapshots` | `menus.tsx:595-633` | 每快照一个勾选项 `snapshotToggleAction`（整族全在=勾）；末尾「新建快照…」 |
| 7 | 标签 ▸ | submenu | `menu.tags` | `menus.tsx:636-666` | 每标签一个勾选项 `applyTagToFamilies(tag,[family])`（勾=全有）；末尾「新建标签…」→ 批量打标签框 |
| 8 | 导出字族… | item | `menu.exportFamily` | `menus.tsx:668-672` | `exportFamily` → zip |
| 9 | 导出样张… | item | `menu.exportSpecimen` | `menus.tsx:673-677` | `exportSpecimen`（图片） |
| 10 | 复制族名 | item | `menu.copyFamilyName` | `menus.tsx:678-682` | 写剪贴板 |
| 11 | 复制本地化名（每条一个） | item×N | `menu.copyEnglishName`/`menu.copyOtherName` | `menus.tsx:684-697` | 复制该语言名字；有才出现 |
| 12 | 复制文件路径 | item | `menu.copyFilePath` | `menus.tsx:698-702` | 复制首个字面路径 |
| 13 | 在文件管理器中显示 | item | `menu.showInFileManager` | `menus.tsx:703-710` | `reveal_in_folder`，失败 toast |
| 14 | 从「当前分组」移出 | item | `menu.removeFromCollection` | `menus.tsx:713-722` | 仅在分组视图里出现 |
| 15 | 从「当前快照」移出 | item | `menu.removeFromSnapshot` | `menus.tsx:723-732` | 仅在快照视图里出现 |
| 16 | 移到回收站 / 仍然移到回收站 | item（danger） | `menu.moveToTrash`/`menu.moveToTrashAnyway` | `menus.tsx:734-746` | `uninstallFamily`；系统字体不出现 |
| 17 | 插件 ▸ | submenu | `menu.plugins` | `menus.tsx:748-784` | 每插件声明的 `on:"family"` 菜单项；`plugin_invoke(hook="context-menu")`；多插件时加插件名灰标题 |

### 4.2 批量菜单（已选 >1 个族时替换字族菜单）— `src/lib/menus.tsx:190-342`

| # | 菜单项 | 文案键 | 代码行 | 触发 |
|---|---|---|---|---|
| 0 | 灰标题「已选 N 个」 | `menu.selectedCount` | `menus.tsx:204` | — |
| 1 | 对比 N 个（≤4） | `menu.compareCount` | `menus.tsx:205-210` | `openCompare(names)`；<2 禁用 |
| 2 | 启用 N 个 | `menu.activateCount` | `menus.tsx:212-216` | `setFamiliesActiveBulk(names,true)` |
| 3 | 停用 N 个 | `menu.deactivateCount` | `menus.tsx:217-221` | `setFamiliesActiveBulk(names,false)` |
| 4 | 分组 ▸（勾选=全部都在该组） | `menu.collections` | `menus.tsx:223-250` | 批量增删成员，一次 `set_collection` |
| 5 | 快照 ▸ | `menu.snapshots` | `menus.tsx:251-276` | 勾选=所选字族的所有字面都在该快照；末尾「新建快照…」（只带第一个族） |
| 6 | 标签 ▸ | `menu.tags` | `menus.tsx:280-306` | 批量打/摘标签；末尾「新建标签…」→ 批量框 |
| 7 | 导出 N 个字族… | `menu.exportFamiliesCount` | `menus.tsx:308-312` | 选目录 → `export_fonts` |
| 8 | 导出字体清单（元数据）… | `menu.exportFontList` | `menus.tsx:313-317` | 生成 `.md` 清单 |
| 9 | 从当前容器移出 N 个 | `menu.removeCountFromContainer` | `menus.tsx:319-331` | 分组/快照视图里才出现 |
| 10 | 将 N 个移到回收站（危险） | `menu.moveCountToTrash` | `menus.tsx:334-341` | `requestTrash` → 超阈值先确认 |

### 4.3 字重菜单（展开后的字重行 / 详情样式行 ⋯）— `src/lib/menus.tsx:372-513`

| # | 菜单项 | 文案键 | 代码行 | 触发 |
|---|---|---|---|---|
| 0 | 灰标题「字体全名」 | — | `menus.tsx:377` | — |
| 1 | 启用 / 停用该字重 | `menu.activate`/`menu.deactivate` | `menus.tsx:385-393` | `setFaceActive`；不可单独启停时禁用 |
| 2 | 分组 ▸（勾选=整族或该字重任一在组里） | `menu.collections` | `menus.tsx:397-432` | 已整族在组→移除整族；否则 `toggleFaceInCollection`；末尾「新建分组…」（带 `pendingCollectionFace`，速览不给） |
| 3 | 快照 ▸ | `menu.snapshots` | `menus.tsx:435-461` | `toggleFaceInSnapshot`；末尾「新建快照…」（带该字重） |
| 4 | 在软件中应用 ×3 | `menu.applyInApp` | `menus.tsx:463-481` | `applyFaceInApp`（用该字重的 PostScript 名） |
| 5 | 复制字体名 | `menu.copyFaceName` | `menus.tsx:484-488` | 复制「族名 + 样式」 |
| 6 | 复制 PostScript 名 | `menu.copyPostScriptName` | `menus.tsx:489-497` | 有名字才出现 |
| 7 | 复制文件路径 | `menu.copyFilePath` | `menus.tsx:498-502` | — |
| 8 | 在文件管理器中显示 | `menu.showInFileManager` | `menus.tsx:503-510` | `reveal_in_folder` |

> 注：2.5.4 起「应用」项**不再**因缺 PostScript 名而禁用（后端可用族名兜底）；真正失败时后端回 `font-not-found`，前端 toast 解释（`menus.tsx:469-475`）。

### 4.4 分组行右键 — `src/components/Sidebar.tsx:479-538`

| # | 菜单项 | 文案键 | 代码行 | 触发 |
|---|---|---|---|---|
| 1 | 重命名 | `menu.rename` | `Sidebar.tsx:494` | 切换为行内重命名输入 |
| 2 | 切换到此分组 | `coll.applySwitch` | `Sidebar.tsx:496-501` | `applyCollection(name,"switch")`；跑批中禁用 |
| 3 | 合并到当前启用 | `snap.applyMerge` | `Sidebar.tsx:502-506` | `applyCollection(name,"merge")`；跑批中禁用 |
| 4 | 新建快照（来自此分组） | `menu.snapshotFromCollection` | `Sidebar.tsx:508-511` | `createSnapshotFromCollection` |
| 5 | 快照 ▸（勾选=整组成员都在） | `menu.snapshots` | `Sidebar.tsx:512-525` | `snapshotToggleAction`；无快照时显示禁用的「暂无快照」 |
| 6 | 导出字体清单（元数据）… | `menu.exportFontList` | `Sidebar.tsx:526-529` | `exportFontList(成员, 分组名)` |
| 7 | 删除分组（危险） | `menu.deleteCollection` | `Sidebar.tsx:531-536` | `requestDeleteCollection`（非空先确认） |

### 4.5 快照行右键 — `src/components/Sidebar.tsx:727-754`

| # | 菜单项 | 文案键 | 代码行 | 触发 |
|---|---|---|---|---|
| 1 | 切换到此快照 | `menu.applySwitch` | `Sidebar.tsx:729-732` | `applySnapshot(name,"switch")` |
| 2 | 合并到当前启用 | `menu.applyMerge` | `Sidebar.tsx:733-736` | `applySnapshot(name,"merge")` |
| 3 | 重命名 | `menu.rename` | `Sidebar.tsx:737` | 行内重命名 |
| 4 | 导出 | `menu.exportSnapshot` | `Sidebar.tsx:738-741` | 保存 `.S-FontManager` |
| 5 | 清除所有字体 | `menu.clearSnapshot` | `Sidebar.tsx:742-746` | `requestClearSnapshot`（非空先确认） |
| 6 | 删除快照（危险） | `menu.deleteSnapshot` | `Sidebar.tsx:747-752` | `deleteSnapshot`（**无确认**） |

### 4.6 标签行右键 — `src/components/TagDock.tsx:322-349`

| # | 菜单项 | 文案键 | 代码行 | 触发 |
|---|---|---|---|---|
| 1 | 只看该标签 / 清除此筛选 | `tag.menuOnly`/`tag.menuUnfilter` | `TagDock.tsx:325-332` | `setNav({tag})` 或回字体库 |
| 2 | 编辑标签 | `tag.edit` | `TagDock.tsx:333-338` | 打开编辑卡；自动标签不出现该项 |
| 3 | 移除该标签（危险）/ 不再建议 | `menu.removeTagEverywhere`/`tag.deny` | `TagDock.tsx:339-347` | 手工标签→`purgeTag`（从所有字体移除）；自动标签→`removeTagEverywhere` |

### 4.7 标签分组标题右键 — `src/components/TagDock.tsx:351-364`

| # | 菜单项 | 文案键 | 代码行 | 触发 |
|---|---|---|---|---|
| 1 | 编辑分组 | `tag.groupEdit` | `TagDock.tsx:353-356` | 打开分组编辑卡 |
| 2 | 解散分组（危险） | `tag.groupDissolve` | `TagDock.tsx:358-362` | `deleteTagGroup`（标签回到未分组，无确认） |

### 4.8 标签面板空白区右键 — `src/components/TagDock.tsx:305-315`

| # | 菜单项 | 文案键 | 代码行 | 触发 |
|---|---|---|---|---|
| 1 | 新建标签分组… | `tag.newGroup` | `TagDock.tsx:307-313` | 进入「新建分组」输入 |

### 4.9 回收站条目右键 — `src/components/TrashView.tsx:56-66`

| # | 菜单项 | 文案键 | 代码行 | 触发 |
|---|---|---|---|---|
| 1 | 还原 | `trash.restore` | `TrashView.tsx:58` | `restoreTrash(id)` |
| 2 | 永久删除（危险） | `trash.deletePermanently` | `TrashView.tsx:60-64` | `deleteTrashEntry(id)`，无确认 |

### 4.10 插件行 / 搜索建议里的插件项右键 — `src/lib/pluginMenu.tsx`

| # | 菜单项 | 代码行 | 触发 |
|---|---|---|---|
| 1..n | 插件 `plugin.json` 里 `on:"plugin"` 声明的菜单项 | `src/lib/pluginMenu.tsx:1-74` | `plugin_invoke(id,"context-menu",{source:"plugin-row"\|"search", menu:title})` |
| n+1 | 打开插件文件夹 | 同上 | `open_folder(p.dir)` |

### 4.11 菜单本体的全局行为（所有右键菜单通用）

| 行为 | 代码位置 | 说明 |
|---|---|---|
| Esc：有搜索词先清词、再按关菜单 | `ContextMenu.tsx:670-693` | 必须在 capture 阶段压住 App 的全局 Esc |
| 滚轮：**落在菜单外**才关 | `ContextMenu.tsx:702-706` | 菜单内命中列表可滚，滚到底也不关 |
| 窗口 resize 关闭 | `ContextMenu.tsx:707-710` | — |
| 点遮罩/右键遮罩关闭 | `ContextMenu.tsx:725-742` | 遮罩透明但拦截点击 |
| 关闭后焦点归还 | `ContextMenu.tsx:82-95` | 键盘用户不会掉回 body |
| 退出动画期间仍算「开着」 | `ContextMenu.tsx:44-63`、`:99-102` | 防止 120ms 内 Delete 打到背后 |
| 子菜单：hover/点击/→ 展开、← 收起 | `ContextMenu.tsx:148-300` | 窄窗口优先压窄右侧子面板，不翻到左侧盖父菜单（`:186-205`） |

---

## 5. 对话框与浮层清单

| 浮层 | 触发条件 | 按钮/可点项 | Esc | 遮罩点击 | 焦点陷阱 | 代码 |
|---|---|---|---|---|---|---|
| 设置面板 | `settingsOpen` | 见 SET-01…SET-78 | 栈顶才关 | 关闭 | 有 | `SettingsOverlay.tsx:1095-2310` |
| 命令面板 | `paletteOpen`（Ctrl+K） | CMD-02…CMD-13 | 栈顶才关 | 关闭 | 有 | `CommandPalette.tsx:302-365` |
| 快捷键帮助 | `helpOpen`（`?`） | SCP-02 | 栈顶才关 | 关闭 | 有 | `ShortcutsOverlay.tsx:124-173` |
| 对比面板 | `compare` 非空 | CMP-01…CMP-03 | 栈顶才关 | 关闭 | 有 | `CompareOverlay.tsx:91-136` |
| 在线字体详情 | `onlineDetail`/`loading` | ONL-14…ONL-18 | 栈顶且**非下载中**才关 | **下载中不关** | 有 | `OnlineView.tsx:457-603` |
| 批量打标签 | `bulkTagFor` | DLG-09…DLG-12 | 输入框内 Esc 关闭 | 关闭 | 有 | `BulkTagPrompt.tsx:60-137` |
| 重复字体报告 | `duplicateReport` | 仅遮罩/Esc/自动关闭 | 栈顶才关 | 关闭 | 有 | `DuplicateDialog.tsx:51-99` |
| 批量移入回收站确认 | `trashConfirm` | DLG-03/DLG-04 | 栈顶才关 | 取消 | 有 | `TrashConfirmDialog.tsx:61-131` |
| 续做未完成批量 | `pendingResume` | DLG-05/DLG-06 | 栈顶才关 | 取消（busy 时无效） | 有 | `ResumeBatchDialog.tsx:56-120` |
| 破坏性操作确认（删分组/清快照） | `pendingDestructive` | DLG-07/DLG-08 | 栈顶才关 | 取消 | 有 | `DestructiveConfirmDialog.tsx:60-124` |
| 目录名重算 | 设置里点开 | SET-77/SET-78 | 非执行中才关 | 关闭（执行中不关） | 有 | `LabelResyncDialog.tsx:120-221` |
| 插件中心 / 插件设置 | `open-workshop-center` 事件 / `plugin-panel:open` | 关闭按钮 + iframe 内部 | **Esc 关**（焦点在 iframe 内时收不到，已知限制） | 关闭 | 无（iframe 外部） | `PanelHost.tsx:97-155` |
| 标签选择面板 | 详情面板「从已有标签挑」 | DET-36…DET-39 | 关闭 | 点面板外关闭 | 无 | `DetailPanel.tsx:976-1051` |
| 标签编辑卡 | 标签行 ⋯ / 右键「编辑」 | TAG-16…TAG-22 | 关闭（capture 阶段） | 点卡片外关闭 | 无 | `TagDock.tsx:704-884` |
| 标签到期行 / 波及警告 | 日历按钮 | DET-32…DET-34 | 收起 | 点别处收起 | 无 | `DetailPanel.tsx:721-743`、`:874-959` |
| 星级浮层 | 悬停/聚焦星标 110ms | CARD-06/CARD-07 | 关闭（stopPropagation） | 移开 220ms 后关 | 无（portal） | `StarRating.tsx:61-214` |
| 排序下拉 / 筛选下拉 | 顶栏按钮 | TOP-07…TOP-24、QB-12 | 关闭（capture） | 点外面关闭 | 焦点进菜单 | `usePopoverMenu.ts:78-113` |
| 搜索建议下拉 | 搜索框聚焦且有输入 | TOP-03 / QB-04 | 输入框内 Esc 收起 | 失焦 120ms 后关 | 无 | `TopBar.tsx:941-951`、`SearchSuggest.tsx:199-287` |
| 语言下拉 | 设置里点语言 | SET-08 | 关闭 | 有 backdrop 关闭 | 无（组合框键盘） | `LanguageSelect.tsx:145-243` |
| 拖放选择浮层 | 拖入文件 | DND-01…DND-03 | — | 离开即消 | — | `DropZone.tsx:129-161` |
| 右键菜单 | 各处右键 / Shift+F10 | §4 | 见 4.11 | 见 4.11 | 焦点进菜单 | `ContextMenu.tsx:666-748` |
| 导览卡片 | `tourStep` 非空 | TUR-03…TUR-06 | 结束导览 | 无遮罩点击（聚光层不吃点击） | 自实现 Tab 环 | `Onboarding.tsx:494-586` |
| 启动页 | 进程启动 | 无按钮 | — | — | — | `splash.html` + `src/splash.ts` |

---

## 6. 动效清单

### 6.1 动效令牌（`src/design/springs.ts`）

| 令牌 | 参数 | 常见用途 |
|---|---|---|
| `spring` | stiffness 300 / damping 30 / mass 1 | 面板/卡片入场的默认弹簧 |
| `springSnappy` | stiffness 500 / damping 35 | 按钮按下、菜单出现/退出、图标旋转 |
| `springSoft` | stiffness 180 / damping 24 | 大面板（设置/对比/编辑卡）入场 |
| `springBouncy` | stiffness 560 / damping 24 | 少用（强调） |
| `easeTop` | 200ms `cubic-bezier(.32,.72,0,1)` | 窗口形变时的内容淡入、速览外壳 |
| `scrimFade` | 180ms | 全站遮罩统一淡入淡出 |
| `staggerDelay(i)` | 前 14 项×40ms | 列表逐项错峰 |

### 6.2 关键交互的动效与 reduced-motion 分支

| 交互 | 动效 | 令牌 | 减少动效分支 | 代码 |
|---|---|---|---|---|
| 卡片展开字重 | `height: 0→auto` | `spring` | `noMotion` → 直给终态（width/height 类动画 `MotionConfig` 管不到） | `FamilyCard.tsx:83-91`、`:482-501` |
| 卡片按下/悬停 | 仅 `opacity` + `y:-1` | `springSnappy` | `MotionConfig` 压掉 transform | `FamilyCard.tsx:241-259` |
| 卡片预览分支切换 | `popLayout` 并行入场/退场 + 100ms 交叉淡出 | `spring` | 退场时长 0 | `FamilyCard.tsx:369-471` |
| 详情面板展开 | `width 0→panelWidth` | `easeTop` / 固定时长 | **显式接管**：`noMotion` 或拖拽时 `duration:0` | `DetailPanel.tsx:1415-1421` |
| 详情面板内容分段入场 | 12 段 `y:10→0` stagger 0.012 | `spring` | 仅首次挂载播一次（去掉 `key` 后不再每次重播） | `DetailPanel.tsx:1443-1451` |
| 字号滑条（样张） | `scrollTop` 比例补偿（`useLayoutEffect`） | — | 无（布局补偿本身不是动画） | `SpecimenView.tsx:418-445` |
| 侧栏选中块 | `layoutId="nav-pill"` + `layout="position"` | `spring` | `MotionConfig` | `Sidebar.tsx:94-111` |
| 视图切换指示器 | `--i` 绝对定位（**不用 layoutId**） | CSS 过渡 | `MotionConfig` | `TopBar.tsx:1026-1043` |
| 开关滑块 | CSS `translateX` + 按下 `scaleX 1.25` | — | 无 | `PillToggle.tsx:53-81` |
| 星标浮层 | `opacity/y/scale` + 勾选缩放 | `springSnappy` | `MotionConfig` | `StarRating.tsx:152-214` |
| 排序/筛选菜单 | `opacity/y/scale`，退出 130ms | `springSnappy` | `MotionConfig` | `TopBar.tsx:129-133`、`:400-403` |
| 搜索建议下拉 | 同菜单参数（父级 AnimatePresence 兜 exit） | `springSnappy` | `MotionConfig` | `SearchSuggest.tsx:224-227` |
| 右键菜单/子菜单 | 面板 `scale/y`，子菜单 `x:-4→0` | `springSnappy` | `MotionConfig` | `ContextMenu.tsx:574-577`、`:258-260` |
| 遮罩 | 统一 180ms 淡入淡出 | `scrimFade` | `MotionConfig` | 见各浮层 |
| 窗口形变（速览↔完整） | 内容按 `morph` 钉尺寸 + `morph-fade`；形变期间不播放入场动画（`intro` 为假） | `easeTop` / `INTRO_OFF` | 形变期间一律不播 | `App.tsx:1043-1047`、`:1082-1085`、`src/lib/useIntro.ts` |
| 速览收起/展开 | 原生窗口动画 + `--qb-*` CSS；内容淡入门控 `revealed` | `easeTop` | `set_window_transitions(disabled)` | `QuickBar.tsx:505-529`、`:917-926` |
| 导览聚光 | `x/y/width/height` 弹簧 | `spring` | `noMotion` → `duration:0`（**必须整块瞬移**，否则先跳后胀） | `Onboarding.tsx:507-537` |
| 进度条填充 | 宽度动画 | `springSnappy` | — | `DropZone.tsx:182-186` |
| 扫描图标旋转 | 1.2s/圈匀速；减少动效改 CSS 慢转（3s/圈） | — | 见左 | `Titlebar.tsx:118-151` |
| 加载骨架屏 | 卡片 6 片 + 0.08s 错峰 | CSS | CSS `prefers-reduced-motion` | `App.tsx:81-94` |

### 6.3 全局动效开关

| 开关 | 影响范围 | 代码 |
|---|---|---|
| 系统 `prefers-reduced-motion` | `MotionConfig reducedMotion="user"`；各处 `useReducedMotion()` | `App.tsx:1051`、`:1067` |
| 设置「减少动效」`motionPref==="reduced"` | `MotionConfig reducedMotion="always"` + 各处显式接管（width/height/聚光/扫描图标） | `App.tsx:1051`、`:1067`；`FamilyCard.tsx:89-91`；`DetailPanel.tsx:1150-1152`；`QuickBar.tsx:231-233`；`Onboarding.tsx:261-263` |
| 设置「减少透明度」 | 玻璃面板改实心 | `SettingsOverlay.tsx:2195-2205` |

---

## 7. 缺口与疑点（潜在缺陷线索）

> 这一节是给 QA/修复阶段的**线索**，不是结论。每条都给了 `file:line` 与怀疑理由；「待验证」= 需要真机/特定环境确认。

| # | 位置 | 现象/怀疑 | 理由 | 严重度猜测 |
|---|---|---|---|---|
| L-01 | `src/components/SnapshotBar.tsx:105-112` | 快照视图顶部条最后一颗按钮：`data-hint="hint.clearSnapshot"`（「清空快照内所有字体」）+ 文案 `menu.deleteSnapshot`（「删除快照」）+ 动作 `deleteSnapshot(name)`（**直接删除整条快照，无确认**） | 三个信号互相矛盾；右键菜单与 DEF-2 的「清空」走的是 `requestClearSnapshot` + 确认框，这里既不是清空也没有确认 | 高 |
| L-02 | `src/components/TrashView.tsx:36-43`、`:82-91` | 「清空回收站」与单条「删除」均为**永久删除且无二次确认** | 全站其它不可逆操作（删分组/清快照/移入回收站批量）都有确认框（`DestructiveConfirmDialog`/`TrashConfirmDialog`），此处没有 | 高 |
| L-03 | `src/locales/en.json:809`（`tag.emptyHint`），使用点 `src/components/TagDock.tsx:653` | 空态文案告诉用户「选中字体后按 **T** 打标签」，但全局键盘处理（`src/App.tsx:832-1033`）里**没有 T 键分支**，全仓也搜不到其它 T 快捷键 | 用户按提示操作毫无反应；9 份语言包都写了这句话 | 高（文案/功能不一致） |
| L-04 | `src/locales/en.json:1276-1277`（`settings.pluginsMaster` / `pluginsMasterSub`）、`:1284-1285`（`toast.pluginsMasterOn/Off`） | **插件总开关不存在**：四个键全仓 0 引用，设置页「插件」分区（`SettingsOverlay.tsx:1680-1928`）没有总开关 | 而导览文案 `tour.plugins.body`（`en.json:1094`）明确说「Plugins section … a master switch, enable each one separately」→ 导览失实；且「关掉全部插件」目前只能逐个关 | 中高 |
| L-05 | `src/components/SearchSuggest.tsx:158-163` | 标签建议只用**原始 id** 匹配（`tag.toLowerCase().includes(q)`），不用 `tagLabel()` | 中文界面搜「宋体」找不到 `cn:song`（显示名是「宋体」）；顶栏筛选子菜单（`TopBar.tsx:673`）用 `tagLabel` 匹配，两处口径不一致 | 中高 |
| L-06 | `src/state/fontStore.ts:629`（`addActiveToCollection`）、`src/locales/en.json:54`（`hint.collAddActive`）、`:323`（`menu.addAllToCollection`） | 分组「把当前启用的都加进来」动作与文案都在，但**没有任何 UI 入口** | `CollectionBar.tsx:22-25` 注释说明按钮已被用户要求删除，配套 action/文案未清理 | 中（功能缺口/死代码） |
| L-07 | `src/state/fontStore.ts:611`（`allowAutoTag`）、`en.json:778`（`tag.acceptAuto`） | 「认可自动标签成我的标签」动作与文案都在，但**没有 UI 入口** | `DetailPanel.tsx:897-904` 注释说明该按钮已删；待确认是否应彻底删除 action/键 | 低 |
| L-08 | `src/components/RuntimeManager.tsx:98-108`（`window.confirm`）、`:107`/`:119`（`window.alert`） | 删除运行时用浏览器 `confirm`、失败用 `alert` | 其余所有确认都用应用内对话框。**待验证**：若 WebView2/TAO 未实现脚本对话框，`confirm` 可能恒返回 false（删除点了没反应）、`alert` 可能不出现（失败静默） | 中高（待验证） |
| L-09 | `src/components/TrashView.tsx:36-43`（同上 L-02）与 `SnapshotBar.tsx:105`（L-01） | 危险动作缺少「两步确认」的统一口径 | 同类风险在 `TagDock.tsx:869-878`（删除标签/解散分组）也存在：**无确认** | 中 |
| L-10 | `src/components/FontList.tsx:184-190` | 列表行自己消费 `Space` 并 `stopPropagation`，导致**列表视图里 Space 不能启停字体**（卡片视图可以） | 同一个键在不同视图行为不同；`App.tsx:934` 的注释只讨论了「按钮/输入框」让路，没有覆盖「行=role=button」 | 中（行为不一致，可能判 FAIL） |
| L-11 | `src/locales/en.json` 中以下键在当前代码里无引用（已排除动态拼接前缀）：`card.noCjk`、`card.noCjkTitle`、`card.previewUnavailable`、`card.previewing`、`card.structural`、`drop.title`、`filter.classification`、`about.pluginRepo`、`menu.tagAll`、`menu.applySnapshot`、`snap.applyMergeTip`、`snap.applySwitchTip`、`snap.applyDone`、`quickbar.autoHideOff`、`quickbar.autoHideOn`、`hint.collectionsSection`、`hint.newCollection`、`waterfall.emptyTitle`、`waterfall.emptyBody`、`tag.acceptAuto`、`settings.pluginsMaster*`、`toast.pluginsMaster*`、`lang.name` | 废弃/未接线文案 | `drop.title`（「Drop to install」）缺失意味着拖放浮层只有副标题没有主标题（`DropZone.tsx:140` 只渲染 `drop.sub`）；`quickbar.autoHideOff/On` 缺失意味着速览自动收起开关**没有文字状态**，只能看图标 | 低（个别中） |
| L-12 | `src/components/QuickBar.tsx:1056-1064` | 速览「自动收起」按钮只有图标 + `aria-label`，没有可见文字状态 | 对应 `quickbar.autoHideOff/On` 两句文案写好了但没用；新用户不知道「钉子」代表开还是关 | 低 |
| L-13 | `src/components/SettingsOverlay.tsx:1694` | 插件清单头的「右键提示」（`settings.pluginsRowHint`）只在 `plugins.length>0` 时挂；但每一行**始终**可右键（`:1755`） | 空清单时用户无从发现右键菜单；非缺陷但提示与实际能力不对称 | 低 |
| L-14 | `src/components/DetailPanel.tsx:1517-1533` vs `src/components/FamilyCard.tsx:343-349` vs `src/components/FontList.tsx:212-229` | 「部分启用」在详情面板显示「部分启用 · x/y」并给 mixed 开关；列表视图只给 mixed 开关无文字；卡片视图角标显示 `x/y on` | 三处口径都指向同一状态，但文案不同（`detail.partial` / `card.stylesPartial`），QA 判「文案一致性」时需按此表判定 | 低（记录用） |
| L-15 | `src/App.tsx:979-1012` | `Delete` 在「分组/快照视图」里是**移出成员**，但因为先判「有选中」，若用户点过侧栏分组行（焦点在行上）又恰好有残留选中，会移出字体而不是删分组 | 源码注释已说明这是刻意顺序（`:972-976` 解释反向顺序会造成数据灾难），属设计约束，不是缺陷 | 记录用 |
| L-16 | `src/App.tsx:231-247` + `src/components/QuickBar.tsx:942-982` | 速览「收起态」提示条只能靠 Enter/Space 或悬停展开；鼠标**单击**被 `onPointerDown={dragWindow}` 吃掉当拖动 | 若用户不悬停（dock sensor 未生效/被系统拒绝），可能「点了没反应」 | 中（待验证：dock sensor） |
| L-17 | `src/components/Titlebar.tsx:164-184` + `src/lib/useWorkshopPanel.ts` | 插件中心入口在**未装面板时整块不渲染**，也没有「下载面板」的引导 | 设置页里有下载入口（`SettingsOverlay.tsx:1906-1920`），但标题栏静默消失；用户可能以为功能不存在 | 低 |
| L-18 | `src/components/OnlineView.tsx:442-451`、`:453-455` | 在线列表硬上限 400 张 + 「还有 N 个」提示 | 与完整界面「全量虚拟滚动」不同；超大结果集只能靠搜索缩小 | 低（记录用） |
| L-19 | `src/components/PanelHost.tsx:97-107` | 插件中心/插件设置面板的 Esc 在焦点位于 iframe 内时收不到 | 源码注释自称已知限制；点遮罩或 X 可关 | 低（已知） |
| L-20 | `src/components/SettingsOverlay.tsx:1052-1073` | 设置搜索的二级项只扫 `.settings-row` 内的 `.settings-label` | 「导出/导入」按钮在 `.settings-data-actions` 里、标题在 label 里可搜到；但**只存在于按钮文案里的项**（如「去重」的三个按钮文案 `settings.dedupePreview/Run/Restore`）搜不到 | 低 |
| L-21 | `src/components/CommandPalette.tsx:79-234` | 命令面板没有「启用/停用选中字体」「打标签」「导出」等动作命令 | 与快捷键面板宣称的「Act on selection」能力集不对等（只能导航/视图/主题/语言/应用/全选/对比/重扫/设置/帮助） | 低（能力缺口） |
| L-22 | `src/components/UpdateSection.tsx:226-230` | 「跳过此版本」写 `updateSkipped`，但只有下次检查到**同一版本**时后端回报 `skipped` 才生效 | `App.tsx:354-355` 的自动检查依赖 `info.skipped`；若后端字段缺失，跳过无效 | 低（待验证后端） |
| L-23 | `src/components/DetailPanel.tsx:1039-1047` | 标签选择面板「添加」按钮的 `disabled` 只判断 `picked.length===0`，未判断是否已全在本族上 | 已有 `addable` 计数（`:641-644`），但按钮不看它；全选中时按钮仍可点（点了无实际写入） | 低 |
| L-24 | `src/components/FamilyCard.tsx:317-335` | 冲突徽标只有图标 + `aria-label`，无可点详情 | 详情面板才有冲突详情（`DET-19`…`DET-21`）；卡片上看不到是哪个文件冲突 | 低（体验） |
| L-25 | `src/state/fontStore.ts:4980-4999`（`setShowFilter`） | 点任一个「显示」筛选（变量/可停用/不完整）会**清空其它所有筛选条件**（含标签/分组/快照/评分） | 源码注释说明这是 2026-11-25 的刻意决策；但用户刚勾了一堆条件再点「变量字体」会全部丢，属易误判点，QA 需按此判定 | 记录用（设计约束） |
| L-26 | `src/components/DetailPanel.tsx:1725-1733` + `:1319-1352` | 「搜索许可证」只在 `writableDirs.length>0` 时可用；系统字体目录会被排除 | 系统字体永远显示「系统字体目录」而不是「未找到」；QA 不要判成按钮缺失 | 记录用（设计约束） |

---

## 8. 统计

| 域 | 元素数（本文件登记） |
|---|---|
| A 外壳与标题栏 | 10 |
| B 顶栏（含筛选/排序全部菜单项） | 28 |
| C 侧栏导航 + 快照区 + 分组面板 | 25 |
| D 卡片视图（含字重行） | 17 |
| E 列表视图 | 8 |
| F 样张视图 | 8 |
| G 详情面板 | 43 |
| H 标签停靠面板 + 编辑卡 | 22 |
| I 选择条 + 对比 | 7 |
| J 速览界面 | 20 |
| K 设置面板（含子组件） | 78 |
| L 在线字体浏览 | 19 |
| M 回收站 | 5 |
| N 关于 | 3 |
| O 命令面板 | 13 |
| P 快捷键面板 | 4 |
| Q 导览 | 8 |
| R 对话框与浮层（按钮级） | 13 |
| S 拖放导入 | 5 |
| T 底部状态条 | 7 |
| U 托盘菜单 | 8 |
| V 系统级事件 | 13 |
| **界面元素小计** | **364** |
| 右键菜单项（§4，独立计数，含批量/字重/列表容器） | 字族 17 + 批量 10 + 字重 8 + 分组 7 + 快照 6 + 标签 3 + 标签组 2 + 空白 1 + 回收站 2 + 插件菜单 ≥1 = **57** |
| 全局快捷键（§3 表） | 20 条（含组合键变体） |
| **合计可测交互点** | **≈ 441** |

> 说明：364 个界面元素 + 57 个菜单项是**去重后**的登记数（同一组件在不同视图复用只登记一次，菜单项按「菜单项种类」登记，动态生成的 N 份按 1 类计）。
> 子菜单里动态展开的项（每个分组/快照/标签各一项）在实际库里会成倍增加，QA 需按「每个已存在容器各测一次」展开。

---

## 附录 A：关键 i18n 键摘录（便于对照界面文字）

| 键 | en 原文 |
|---|---|
| `top.rescan` | Rescan font directories |
| `top.importFolder` | Import folder (including subfolders) |
| `side.activated` | Activated |
| `side.activatedUntilClose` | Activated until close |
| `side.pluginCenter` | Plugin Center |
| `menu.moveToTrash` | Move to Trash |
| `menu.moveCountToTrash` | Move {count} to Trash |
| `menu.activateUntilClose` | Activate until close |
| `snap.applySwitch` | Switch to snapshot |
| `snap.applyMerge` | Merge into active |
| `snap.addActive` | Add currently activated |
| `coll.applySwitch` | Switch to this collection |
| `hint.clearSnapshot` | Clear every font in this snapshot (the fonts themselves are kept) |
| `menu.deleteSnapshot` | Delete snapshot |
| `menu.clearSnapshot` | Clear all fonts in snapshot |
| `tag.emptyHint` | No tags yet. Select a font and press T to tag it; … |
| `settings.pluginsMaster` | Enable plugins（**当前无 UI**） |
| `settings.pluginsMasterSub` | Master switch. Turning it off stops every plugin …（**当前无 UI**） |
| `drop.title` | Drop to install（**当前无 UI**） |
| `quickbar.autoHideOff` / `On` | Collapse at the screen top: off/on（**当前无 UI**） |
| `sc.trashInContext` | In a collection/snapshot: remove the selected fonts (fonts are kept). On a sidebar collection/snapshot: delete it. Elsewhere: move to Trash |
| `hint.sideLibrary` | Counted by family: multiple weights in one family count as 1. |
| `filter.toggleableOnly` | Hide OS-locked fonts |
| `filter.incompleteOnly` | Can't preview / damaged only |

## 附录 B：IPC 命令索引（前端 → 后端）

| 前端方法（`src/lib/ipc.ts`） | 行 | 后端命令 |
|---|---|---|
| `getSettings`/`setSettings` | 403-404 | `get_settings`/`set_settings` |
| `setQuickbarMode`/`focusQuickbar`/`setQuickbarHotkey`/`setDockSensor`/`setWindowRounded`/`setWindowTransitions` | 406-426 | `set_quickbar_mode`/`focus_quickbar`/`set_quickbar_hotkey`/`set_dock_sensor`/`set_window_rounded`/`set_window_transitions` |
| `openFolder`/`revealInFolder`/`openFile`/`logFilePath` | 433-448 | `open_folder`/`reveal_in_folder`/`open_file`/`log_file_path` |
| `scanFonts` | 478 | `scan_fonts` |
| `setFontActive`/`setFontsActive`/`setFontsActiveSession` | 479-496 | `set_font_active`/`set_fonts_active`/`set_fonts_active_session` |
| `setBatchRunning`/`batchCheckpoint`/`batchCheckpointGet`/`getActivePaths` | 501-512 | 同名 |
| `installFonts`/`installOnline`/`uninstallFont`/`uninstallFonts` | 513-539 | `install_fonts`/`install_online_family`/`uninstall_font`/`uninstall_fonts` |
| `listTrash`/`restoreFromTrash`/`deleteTrashEntry`/`emptyTrash` | 540-543 | 同名 |
| `getTags`/`setTags` + 标签元数据 7 个 | 544-563 | `get_tags`/`set_tags`/`tag_*` |
| `getFavorites`/`setFavorite`/`getNotes`/`setNote`/`seedLicenseNotes` | 564-571 | 同名 |
| `getCharset`/`getFeatures`/`syncFamilyCopyright`/`resyncLibraryLabels` | 572-601 | 同名（`sync_family_copyright`/`resync_library_labels`） |
| `fontCjk`/`fontHanCoverage`/`fontCharset`/`fontCoverage`/`fontPreviewFile`/`listPreviewFont` | 602-641 | 同名 |
| `detectFileKind`/`takePendingOpenFile`/`thumbIndex`/`thumbPut` | 644-650 | 同名 |
| `getCollections`/`setCollection`/`deleteCollection`/`renameCollection` | 653-658 | 同名 |
| `getSnapshots`/`saveSnapshot`/`deleteSnapshot`/`renameSnapshot` | 659-664 | 同名 |
| `exportFont`/`exportFonts`/`exportFontFolder`/`exportLibraryPack`/`cancelExportPack`/`importLibraryPack` | 665-689 | 同名（`export_font*`/`export_library_pack`/…） |
| `dedupeFontLibrary`/`restoreDedupedFonts`/`registryRepair` | 695-704 | 同名 |
| `applyFontInApp`/`appWarmState`/`affinity*` | 710-725 | `apply_font_in_app`/`app_warm_state`/`affinity_*` |
| `setAutostart`/`getAutostart`/`getPrefs`/`setPrefs`/`openUrl`/`fontsWithChar`/`setUiScale` | 726-734 | 同名 |
| 本地 API 6 个 | 738-747 | `api_*` |
| 插件 6 个 | 748-763 | `plugins_list`/`plugin_*` |
| 插件中心 6 个 | 768-789 | `workshop_panel_*`/`workshop_open_panel` |
| 运行时 4 个 | 792-806 | `runtimes_status`/`runtimes_remote_versions`/`runtime_delete`/`runtime_download` |
| 更新 3 个 | 814-828 | `check_update`/`update_download`/`update_install` |
| 启动页 1 个 | 838 | `splash_done` |
| 前端日志 1 个 | 847 | `log_frontend` |

> 完整命令签名见 `src-tauri/src/lib.rs` 的 `#[tauri::command]`（128 处）及 `window_*.rs` / `workshop.rs` / `plugins.rs` / `setup_ui.rs`。
