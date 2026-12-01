import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { navCountText } from "../src/lib/seedOverrides.ts";

/**
 * 批次 C（2.9.0 发版测试方案 §3）——侧栏 + 顶栏 + 主区的源码契约。
 *
 * 只写判为 PASS 的条目；FAIL 的断言先落在 `docs/qa/2.9.0-batch-A-C.md` 的 FAIL 小节里，
 * 修完（或改判）再搬进来 —— 否则 G3 会一直红着，门禁失去意义。
 * 运行期人工项（C-019 / C-032 / C-038 / C-042 / C-103 / C-105 / C-118）见报告的真机清单。
 */

const read = (p: string) => readFileSync(p, "utf8");
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

function must(file: string, re: RegExp, note: string): RegExpMatchArray {
  const m = code(read(file)).match(re);
  assert.ok(m, `${file} 未匹配 ${re} —— ${note}`);
  return m;
}

function mustNot(file: string, re: RegExp, note: string) {
  assert.equal(code(read(file)).match(re), null, `${file} 不应出现 ${re} —— ${note}`);
}

const SIDEBAR = "src/components/Sidebar.tsx";
const TOPBAR = "src/components/TopBar.tsx";
const CARD = "src/components/FamilyCard.tsx";
const FACE = "src/components/FaceLine.tsx";
const LIST = "src/components/FontList.tsx";
const SPEC = "src/components/SpecimenView.tsx";
const APP = "src/App.tsx";
const STORE = "src/state/fontStore.ts";
const CSS = "src/app.css";

/* ───────────────────────── 侧栏：浏览 8 行（NAV） ───────────────────────── */

test("C-001 浏览区可折叠且 aria-expanded 同步", () => {
  must(SIDEBAR, /onClick=\{\(\) => toggleSection\("browse"\)\}/, "点标题折叠");
  must(SIDEBAR, /aria-expanded=\{!collapsed\.includes\("browse"\)\}/, "aria-expanded 跟着变");
  must(SIDEBAR, /const collapsed = useFontStore\(\(s\) => s\.collapsedSections\);/, "状态来自 store（持久化在 prefs）");
});

test("C-003 计数三态：… / 数字 / 0", () => {
  assert.equal(navCountText(undefined), null, "undefined → 不显示计数");
  assert.equal(navCountText(null), "…", "未知 → 省略号");
  assert.equal(navCountText(0), "0", "确定为空 → 0");
  must(SIDEBAR, /countText !== null &&/, "null 才不渲染计数节点");
  must(SIDEBAR, /nav-count-unknown/, "未知态有独立类名");
});

test("C-004 收藏行", () => {
  must(SIDEBAR, /nav=\{\{ kind: "favorites" \}\}/, "导航目标 favorites");
});

test("C-005 最近导入行", () => {
  must(SIDEBAR, /nav=\{\{ kind: "lastImported" \}\}/, "导航目标 lastImported");
});

test("C-006 已启用行（含部分启用）", () => {
  must(SIDEBAR, /nav=\{\{ kind: "activated" \}\}/, "导航目标 activated");
  must(STORE, /kind === "activated"/, "筛选口径在 store");
});

test("C-007 启用至关闭行", () => {
  must(SIDEBAR, /nav=\{\{ kind: "activatedSession" \}\}/, "导航目标 activatedSession（会话级）");
});

test("C-008 已停用行", () => {
  must(SIDEBAR, /nav=\{\{ kind: "deactivated" \}\}/, "导航目标 deactivated");
});

test("C-009 系统字体行", () => {
  must(SIDEBAR, /nav=\{\{ kind: "system" \}\}/, "导航目标 system");
  must(CARD, /family\.deactivatable \? \(/, "系统族不渲染开关");
  must(CARD, /t\("card\.osManaged"\)/, "改显示系统管理说明");
});

test("C-010 导航行悬停提示取 hint.*", () => {
  must(SIDEBAR, /data-hint=\{hint\}/, "行上写 data-hint");
  must(SIDEBAR, /data-hint-text=\{compact \? label : undefined\}/, "收成图标条时补文字");
  must(SIDEBAR, /hint="hint\.sideLibrary"/, "如 hint.sideLibrary");
  must(SIDEBAR, /hint="hint\.sideActivated"/, "如 hint.sideActivated");
});

test("C-011 侧栏选中块 layoutId=nav-pill + layout=position", () => {
  must(SIDEBAR, /<motion\.span\s+className="nav-pill"\s+layoutId="nav-pill"\s+layout="position"/, "共享元素只投影位置");
  must(SIDEBAR, /transition=\{spring\}/, "走统一弹簧令牌");
});

test("C-012 样张视图侧栏收图标条、详情面板不渲染", () => {
  must(APP, /viewMode === "specimen" \? "app-shell shell-specimen" : "app-shell"/, "外壳带样张类名");
  must(SIDEBAR, /const compact = useFontStore\(\(s\) => s\.viewMode === "specimen"\);/, "侧栏走 compact");
  must(APP, /\{viewMode !== "specimen" && <DetailPanel \/>\}/, "样张视图不渲染详情面板");
});

/* ───────────────────────── 侧栏：快照区（SNAP） ───────────────────────── */

test("C-013 快照区可折叠", () => {
  must(SIDEBAR, /onClick=\{\(\) => toggleSection\("snapshots"\)\}/, "点标题折叠");
  must(SIDEBAR, /aria-expanded=\{!collapsed\.includes\("snapshots"\)\}/, "aria-expanded 同步");
});

test("C-014 快照导入 3 项菜单", () => {
  must(
    SIDEBAR,
    /translate\("side\.importOnly"\)[\s\S]{0,400}?translate\("side\.importSwitch"\)[\s\S]{0,400}?translate\("side\.importMerge"\)/,
    "仅导入 / 导入并切换 / 导入并合并",
  );
});

test("C-015/016/017 三种导入模式落到 importSnapshots(src, mode)", () => {
  for (const mode of ["none", "switch", "merge"]) {
    must(SIDEBAR, new RegExp(`void importSnapshotsFlow\\("${mode}"\\)`), `入口 ${mode}`);
  }
  must(SIDEBAR, /void importSnapshots\(src as string, mode\)/, "统一落到 store 的 importSnapshots");
});

test("C-018 新建快照就地展开输入并自动聚焦", () => {
  must(SIDEBAR, /onClick=\{\(\) => setCreatingSnapshot\(true\)\}/, "进新建态");
  must(SIDEBAR, /placeholder=\{t\("side\.snapshotPlaceholder"\)\}/, "占位文案");
  must(SIDEBAR, /useEffect\(\(\) => ref\.current\?\.focus\(\), \[\]\);/, "焦点自动进输入框");
});

test("C-020 新建快照 Esc 取消不落盘", () => {
  must(
    SIDEBAR,
    /if \(e\.key === "Enter"\) commit\(\);\s*if \(e\.key === "Escape"\) onDone\(\);/,
    "Enter 提交 / Esc 直接收",
  );
});

test("C-022 快照行带 data-nav-kind/name 供全局 Delete 定位", () => {
  must(SIDEBAR, /data-nav-kind=\{nav\.kind\}/, "写 kind");
  must(SIDEBAR, /data-nav-name=\{\s*nav\.kind === "collection" \|\| nav\.kind === "snapshot" \? nav\.name : undefined,?\s*\}/, "写 name");
  must(APP, /const row = \(document\.activeElement as HTMLElement \| null\)\?\.closest\?\.\(\s*"\[data-nav-kind\]",/, "App 侧按属性定位");
});

test("C-023 快照右键 6 项且顺序固定", () => {
  must(
    SIDEBAR,
    /translate\("menu\.applySwitch"\)[\s\S]{0,200}?translate\("menu\.applyMerge"\)[\s\S]{0,200}?translate\("menu\.rename"\)[\s\S]{0,260}?translate\("menu\.exportSnapshot"\)[\s\S]{0,260}?translate\("menu\.clearSnapshot"\)[\s\S]{0,300}?translate\("menu\.deleteSnapshot"\)/,
    "切换/合并/重命名/导出/清除/删除",
  );
});

test("C-024 清除所有字体走确认入口", () => {
  must(SIDEBAR, /action: \(\) => requestClearSnapshot\(name\)/, "走 requestClearSnapshot（不是直接清）");
});

test("C-025 删除快照走确认入口（2.9.0 修复 L-01：不再是「按现状无确认」）", () => {
  must(SIDEBAR, /action: \(\) => requestDeleteSnapshot\(name\)/, "走 requestDeleteSnapshot（弹确认框）");
  mustNot(SIDEBAR, /void deleteSnapshot\(name\)/, "侧栏右键不再直接删");
});

test("C-026 快照空态是可点按钮", () => {
  must(SIDEBAR, /<button className="sidebar-hint" onClick=\{\(\) => setCreatingSnapshot\(true\)\}>/, "点了进新建态");
  must(SIDEBAR, /\{t\("side\.firstSnapshot"\)\}/, "文案");
});

/* ───────────────────────── 侧栏：分组面板（COLL） ───────────────────────── */

test("C-027 分组头部点击 / Enter / Space 同效", () => {
  must(
    SIDEBAR,
    /onClick=\{toggleCollPin\}\s*onKeyDown=\{\(e\) => \{\s*if \(e\.key === "Enter" \|\| e\.key === " "\) \{\s*e\.preventDefault\(\);\s*toggleCollPin\(\);/,
    "三路都切换固定",
  );
});

test("C-028 当前筛选项的 × 回字体库且不冒泡", () => {
  must(SIDEBAR, /onClick=\{\(e\) => \{\s*e\.stopPropagation\(\);\s*setNav\(\{ kind: "library" \}\);/, "stopPropagation + 回库");
  must(SIDEBAR, /aria-label=\{translate\("tag\.filterClear"\)\}/, "无障碍名");
});

test("C-029 分组过滤框", () => {
  must(SIDEBAR, /aria-label=\{translate\("side\.collectionSearch"\)\}/, "无障碍名");
  must(SIDEBAR, /onFocus=\{\(\) => setCollFocusHold\(true\)\}/, "聚焦期间钉住面板");
  must(SIDEBAR, /shownCollections\.map/, "按过滤后的清单渲染");
});

test("C-030 固定按钮写 localStorage 并同步 aria-pressed", () => {
  must(SIDEBAR, /const COLL_PIN_KEY = "zfm\.collections\.pinned";/, "键名");
  must(SIDEBAR, /aria-pressed=\{collShowingPinned\}/, "aria-pressed");
  must(SIDEBAR, /collShowingPinned \? translate\("tag\.pinned"\) : translate\("tag\.pin"\)/, "文案切换");
});

test("C-031 新建分组会清空过滤词", () => {
  must(SIDEBAR, /onClick=\{\(\) => \{\s*setCreating\(true\);\s*setCollQ\(""\);/, "进新建态并清过滤词");
  must(SIDEBAR, /aria-label=\{t\("side\.newCollection"\)\}/, "无障碍名");
});

test("C-033 新建分组 Esc 取消", () => {
  must(SIDEBAR, /if \(e\.key === "Enter"\) onCommit\(name\);\s*if \(e\.key === "Escape"\) onCancel\(\);/, "Esc 走 onCancel");
});

test("C-034 分组行点击 / Enter / Space 三路同效", () => {
  must(
    SIDEBAR,
    /onClick=\{\(\) => setNav\(\{ kind: "collection", name \}\)\}\s*onKeyDown=\{\(e\) => \{\s*if \(e\.key === "Enter" \|\| e\.key === " "\) \{\s*e\.preventDefault\(\);\s*setNav\(\{ kind: "collection", name \}\);/,
    "三路都 setNav",
  );
  must(SIDEBAR, /whileTap=\{\{ scale: 0\.985, transition: springSnappy \}\}/, "按压动效与标签行逐字一致");
});

test("C-035 分组行 F2 进重命名", () => {
  must(SIDEBAR, /\} else if \(e\.key === "F2"\) \{\s*e\.preventDefault\(\);\s*setRenaming\(name\);/, "F2 → 行内重命名");
});

test("C-036 分组右键 7 项且跑批中切换/合并禁用", () => {
  must(
    SIDEBAR,
    /translate\("menu\.rename"\)[\s\S]{0,400}?translate\("coll\.applySwitch"\)[\s\S]{0,200}?disabled: applying[\s\S]{0,300}?translate\("snap\.applyMerge"\)[\s\S]{0,200}?disabled: applying[\s\S]{0,400}?translate\("menu\.snapshotFromCollection"\)[\s\S]{0,400}?translate\("menu\.snapshots"\)[\s\S]{0,500}?translate\("menu\.exportFontList"\)[\s\S]{0,400}?translate\("menu\.deleteCollection"\)/,
    "7 项 + 顺序",
  );
});

test("C-037 分组行右键按下即钉住面板", () => {
  must(SIDEBAR, /onMouseDown=\{\(e\) => \{\s*if \(e\.button === 2\) setCollMenuHold\(true\);/, "右键按下就 hold");
});

test("C-039 重命名 Esc 退出不改名", () => {
  const src = code(read(SIDEBAR));
  const rename = src.slice(src.indexOf("function RenameInput"), src.indexOf("export function Sidebar"));
  assert.match(rename, /if \(e\.key === "Escape"\) onCancel\(\);/, "Esc 走 onCancel");
  assert.match(rename, /aria-label=\{t\("side\.renameAria"\)\}/, "无障碍名");
});

test("C-040 分组空态两种文案都是纯文本", () => {
  must(SIDEBAR, /t\("side\.firstCollection"\)/, "无分组");
  must(SIDEBAR, /translate\("side\.noCollectionMatch", \{ q: collQ\.trim\(\) \}\)/, "过滤无匹配");
});

test("C-041 在线入口按开关整行渲染", () => {
  must(SIDEBAR, /\{onlineEnabled && \(/, "开关为假整行不渲染");
  must(SIDEBAR, /nav=\{\{ kind: "online" \}\}/, "导航目标 online");
});

test("C-043 关于行渲染 AboutView", () => {
  must(SIDEBAR, /nav=\{\{ kind: "about" \}\}/, "导航目标 about");
  must(APP, /if \(nav\.kind === "about"\) return <AboutView \/>;/, "主区换 AboutView");
});

test("C-044 快捷键按钮开帮助面板且带 ? 键帽", () => {
  must(SIDEBAR, /useFontStore\.getState\(\)\.setHelpOpen\(true\)/, "开面板");
  must(SIDEBAR, /<kbd className="kbd nav-kbd">\?<\/kbd>/, "? 键帽");
});

/* ───────────────────────── 顶栏（TOP） ───────────────────────── */

test("C-045 搜索输入跟手、筛选 125ms 防抖", () => {
  must(TOPBAR, /setSearchText\(e\.target\.value\)/, "显示值即时更新");
  must(TOPBAR, /const id = window\.setTimeout\(\(\) => setSearch\(searchText\), 125\);/, "125ms 后才写 store");
});

test("C-046 外部改 search 会回填显示值", () => {
  must(TOPBAR, /setSearchText\(search\);/, "同步回填");
});

test("C-047 建议只在聚焦 + 有输入时出现，失焦 120ms 关", () => {
  must(TOPBAR, /\{searchFocus && searchText\.trim\(\)\.length > 0 && \(/, "两个前置条件");
  must(TOPBAR, /setTimeout\(\(\) => \{[\s\S]{0,200}?\}, 120\)/, "失焦 120ms");
});

test("C-048 清空按钮只在有词时渲染", () => {
  must(TOPBAR, /\{searchText\.length > 0 && \(\s*<button\s+className="search-clear"/, "条件渲染");
  must(TOPBAR, /pickedRef\.current = null;\s*setSearchText\(""\);\s*setSearch\(""\);/, "清显示值 + 清条件");
});

test("C-049 5 类建议都落到具体动作", () => {
  must(TOPBAR, /if \(sg\.kind === "plugin"\) \{/, "插件");
  must(TOPBAR, /if \(sg\.kind === "family"\) st\.jumpToFamily\(sg\.value \?\? sg\.label\);/, "字体 → jumpToFamily");
  must(TOPBAR, /else if \(sg\.kind === "tag"\) st\.setNav\(\{ kind: "tag", tag: sg\.label \}\);/, "标签 → setNav");
});

test("C-050 建议用 onMouseDown 抢在 blur 之前", () => {
  must("src/components/SearchSuggest.tsx", /onMouseDown=\{\(e\) => \{[\s\S]{0,200}?e\.preventDefault\(\);\s*onPick\(it\);/, "mousedown 直接选中");
});

test("C-051 键盘 Enter 走 click(detail===0) 兜底", () => {
  must("src/components/SearchSuggest.tsx", /onClick=\{\(e\) => \{\s*if \(e\.detail === 0\) onPick\(it\);/, "只吃键盘合成 click");
});

test("C-052 示例文字走同一份 sampleText 偏好", () => {
  must(TOPBAR, /value=\{sampleText\}/, "显示 store 值");
  must(TOPBAR, /onChange=\{\(e\) => setSampleText\(e\.target\.value\)\}/, "写回 store（持久化在 setSampleText 里）");
  must(STORE, /setSampleText: \(sampleText\) => \{\s*set\(\{ sampleText \}\);\s*persistPrefs\(get\);/, "落盘");
});

test("C-053 示例文字用当前选中字体的真字体渲染", () => {
  must(TOPBAR, /const \{ fontFamily: sampleFont \} = useFontCss\(sampleFace\);/, "取选中字族的 fontFamily");
  must(TOPBAR, /style=\{sampleFont \? \{ fontFamily: sampleFont \} : undefined\}/, "注入到输入框");
});

test("C-054 列表视图隐藏字号滑条", () => {
  must(TOPBAR, /\{viewMode !== "list" && \(/, "列表视图不渲染");
});

test("C-055 档位下限：网格 24px、样张 8px", () => {
  must(TOPBAR, /const minSizeIndex = inSpecimen \? 0 : MIN_PREVIEW_SIZE_INDEX;/, "下限按视图分");
  must(TOPBAR, /min=\{minSizeIndex\}/, "滑条下限跟着走");
  must(STORE, /export const SIZES = \[8, 14, 18, 24, 32, 48, 64, 96\] as const;/, "阶梯 8 档");
  must(STORE, /export const MIN_PREVIEW_SIZE_INDEX = 3;/, "卡片档下限下标 3 = 24px");
});

test("C-057 筛选按钮角标 = 生效条件数，0 不显示", () => {
  must(TOPBAR, /const activeCount = useFontStore\(\(s\) => activeFilterCount\(s, membership\)\);/, "角标与空态共用口径");
  must(TOPBAR, /\{activeCount > 0 && <span className="filter-count tabular">\{activeCount\}<\/span>\}/, "0 时不出角标");
  must(TOPBAR, /aria-label=\{t\("filter\.aria"\)\}/, "无障碍名");
});

test("C-058 筛选菜单打开期间登记 overlay 让路", () => {
  must("src/lib/usePopoverMenu.ts", /acquireOverlay\(id\);/, "打开即登记");
  must("src/lib/usePopoverMenu.ts", /return \(\) => releaseOverlay\(id\);/, "关闭即注销");
  must(APP, /overlayOpen\(\)/, "全局快捷键读这张表");
});

test("C-059 评分「任意」清零", () => {
  must(TOPBAR, /onClick=\{\(\) => setRatingFilter\(0\)\}/, "setRatingFilter(0)");
});

test("C-060 星标 1–5 再点同值归零", () => {
  must(TOPBAR, /onClick=\{\(\) => setRatingFilter\(ratingFilter === n \? 0 : n\)\}/, "同值归零");
  must(TOPBAR, /\{\[1, 2, 3, 4, 5\]\.map\(\(n\) => \(/, "5 颗");
});

test("C-061 收藏范围项只在速览出现", () => {
  must(TOPBAR, /\{membership && \(/, "条件是 membership");
  must(TOPBAR, /<FilterMenu \/>/, "完整界面不传 membership");
});

test("C-062 标签二级面板挂菜单外且到点复查 hover", () => {
  must(TOPBAR, /className="filter-submenu"\s+role="menu"\s+style=\{\{ top: sub\.top, left: sub\.left \}\}/, "菜单外的 fixed 面板");
  must(TOPBAR, /subTimer\.current = window\.setTimeout\(tick, 240\);/, "移开 240ms");
  must(TOPBAR, /subTriggerRef\.current\?\.matches\(":hover"\) \|\| subPanelRef\.current\?\.matches\(":hover"\)/, "到点复查");
  must(CSS, /\.filter-submenu \{[^}]*position: fixed;/, "fixed 定位");
});

test("C-063 子面板多选累加", () => {
  must(TOPBAR, /onClick=\{\(\) => toggleTagFilter\(tagName\)\}/, "每项 toggle");
});

test("C-064 分组入口按有无分组条件渲染", () => {
  must(TOPBAR, /\{collectionNames\.length > 0 && \(/, "无分组不渲染入口");
  must(TOPBAR, /onClick=\{\(\) => toggleCollectionFilter\(name\)\}/, "每项 toggle");
});

test("C-065 快照入口按有无快照条件渲染", () => {
  must(TOPBAR, /\{snapshots\.length > 0 && \(/, "无快照不渲染入口");
  must(TOPBAR, /onClick=\{\(\) => toggleSnapshotFilter\(snap\.name\)\}/, "每项 toggle");
});

test("C-066 来源 3 项互斥并清空其它条件", () => {
  must(TOPBAR, /const SOURCE_FILTERS = \["all", "system", "user"\] as const;/, "3 项");
  must(
    STORE,
    /setShowFilter: \(kind\) => \{[\s\S]{0,900}?get\(\)\.resetFilters\(\);/,
    "点任一「显示」项先清空其余条件",
  );
  must(TOPBAR, /src === "all" \? setShowFilter\("all"\) : setSourceFilter\(src\)/, "全部 → setShowFilter(\"all\")");
});

test("C-067 版权 5 项多选", () => {
  must(
    TOPBAR,
    /const COPYRIGHT_FILTERS = \["free_commercial", "free_personal", "paid", "timelimited", "unknown"\] as const;/,
    "5 项齐全（paid 仅存量兼容）",
  );
  must(TOPBAR, /onClick=\{\(\) => toggleLicenseFilter\(c\)\}/, "多选");
});

test("C-068 语言支持 11 项", () => {
  const top = read(TOPBAR);
  const block = top.slice(top.indexOf("const SCRIPT_FILTERS = ["), top.indexOf("] as const;", top.indexOf("const SCRIPT_FILTERS = [")));
  const items = block.match(/"[a-z]+"/g) ?? [];
  assert.equal(items.length, 11, `11 项语言，实际 ${items.length}`);
  for (const s of ["han", "kana"]) assert.ok(block.includes(`"${s}"`), `中文/日文分开筛：${s}`);
});

test("C-069 格式 4 项", () => {
  must(TOPBAR, /const FORMAT_FILTERS = \["otf", "ttf", "woff", "woff2"\] as const;/, "4 项");
});

test("C-070 排版特性 6 项", () => {
  must(TOPBAR, /const FEATURE_FILTERS = \["swsh", "salt", "dlig", "smcp", "onum", "frac"\] as const;/, "6 项");
});

test("C-071 包含字符异步筛选 + U+XXXX", () => {
  must(TOPBAR, /onChange=\{\(e\) => setCharFilter\(e\.target\.value\)\}/, "写入触发异步检索");
  must(TOPBAR, /`U\+\$\{charFilter\.codePointAt\(0\)!\.toString\(16\)\.toUpperCase\(\)\.padStart\(4, "0"\)\}`/, "右侧 U+XXXX");
});

test("C-072 字符筛选进行中有占位文案", () => {
  must(TOPBAR, /charSearching\s*\?\s*t\("filter\.containsCharSearching"\)/, "搜索中… 占位");
  must(STORE, /charSearching/, "状态在 store");
});

test("C-073 清除字符筛选按钮", () => {
  must(TOPBAR, /\{charFilter && \(\s*<button\s+className="search-clear"\s+onClick=\{\(\) => setCharFilter\(""\)\}/, "仅在有字符时渲染并清空");
  must(TOPBAR, /aria-label=\{t\("filter\.containsCharClear"\)\}/, "无障碍名");
});

test("C-074/075/076 三个互斥「显示」项", () => {
  must(TOPBAR, /onClick=\{\(\) => setShowFilter\("variable"\)\}/, "变量字体");
  must(TOPBAR, /onClick=\{\(\) => setShowFilter\("toggleable"\)\}/, "隐藏系统锁");
  must(TOPBAR, /onClick=\{\(\) => setShowFilter\("incomplete"\)\}/, "仅损坏");
});

test("C-078 排序按钮文案 = 当前 sort.* 值", () => {
  must(
    TOPBAR,
    /name: "sort\.name"[\s\S]{0,200}?styles: "sort\.styles"[\s\S]{0,200}?size: "sort\.size"[\s\S]{0,200}?glyphs: "sort\.glyphs"[\s\S]{0,200}?added: "sort\.added"[\s\S]{0,200}?activated: "sort\.activated"/,
    "6 个文案键且在 store 里按当前 sort 取值",
  );
  must(TOPBAR, /aria-expanded=\{open\}/, "开合状态");
});

test("C-079 排序 6 项，点后立即关闭", () => {
  must(
    TOPBAR,
    /name: "sort\.name"[\s\S]{0,200}?styles: "sort\.styles"[\s\S]{0,120}?size: "sort\.size"[\s\S]{0,120}?glyphs: "sort\.glyphs"[\s\S]{0,120}?added: "sort\.added"[\s\S]{0,120}?activated: "sort\.activated"/,
    "6 项且顺序固定",
  );
  must(TOPBAR, /setSort\(mode\);/, "点后设排序");
});

test("C-080 排序菜单键盘：焦点落在当前项、↑↓/Home/End", () => {
  must(TOPBAR, /function listboxKeys\(e: ReactKeyboardEvent<HTMLElement>\)/, "listboxKeys");
  must(TOPBAR, /"Home"/, "Home 支持");
  must(TOPBAR, /"End"/, "End 支持");
});

test("C-081 对比按钮三态文案", () => {
  must(TOPBAR, /t\("compare\.buttonCount", \{ count: Math\.min\(selection\.length, 4\) \}\)/, "已选 N");
  must(TOPBAR, /t\("compare\.picking", \{ count: selection\.length \}\)/, "挑字中");
  must(TOPBAR, /: t\("compare\.button"\)/, "默认态");
});

test("C-082 三个视图 tab 同 tablist + roving tabindex + 左右键", () => {
  must(TOPBAR, /role="tablist"/, "tablist");
  must(TOPBAR, /role="tab"\s+aria-selected=\{viewMode === mode\}/, "每个 tab 带 aria-selected");
  must(TOPBAR, /tabIndex=\{viewMode === mode \? 0 : -1\}/, "roving tabindex");
  must(TOPBAR, /if \(e\.key !== "ArrowLeft" && e\.key !== "ArrowRight"\) return;/, "左右键切换");
  must(TOPBAR, /onClick=\{\(\) => setViewMode\(mode\)\}/, "点击设视图");
});

test("C-083 视图指示器用 --i，不用 layoutId", () => {
  must(TOPBAR, /className="view-pill"\s+aria-hidden="true"\s+style=\{\{ "--i": VIEW_MODES\.indexOf\(viewMode\) \}/, "序号绝对定位");
  mustNot(TOPBAR, /layoutId="view-pill"/, "不再用共享元素投影");
});

test("C-084 样张视图的连带副作用", () => {
  must(APP, /\{viewMode !== "specimen" && <DetailPanel \/>\}/, "详情面板不渲染");
  must(APP, /viewMode === "specimen" \? "app-shell shell-specimen"/, "侧栏收条");
  must(TOPBAR, /const minSizeIndex = inSpecimen \? 0 : MIN_PREVIEW_SIZE_INDEX;/, "字号下限 8px");
  must(APP, /\{nav\.kind !== "online" && nav\.kind !== "about" && <TopBar \/>\}/, "样张既不是 online 也不是 about，顶栏仍在（C-043 起 about 页不渲染顶栏）");
});

/* ───────────────────────── 卡片 / 字重 / 列表 / 样张 ───────────────────────── */

test("C-085 卡片语义与停用态只用透明度", () => {
  must(CARD, /role="button"\s+aria-label=\{family\.name\}\s+aria-pressed=\{selected\}/, "role + aria-label + aria-pressed");
  must(CARD, /animate=\{\{ opacity: family\.active \? 1 : 0\.94 \}\}/, "停用态 opacity 0.94");
  mustNot(CARD, /animate=\{\{[^}]*scale/, "停用态不许带 scale");
});

test("C-086 单击 = 单选", () => {
  must(CARD, /const mode = e\.ctrlKey \|\| e\.metaKey \? "toggle" : e\.shiftKey \? "range" : "single";/, "默认 single");
});

test("C-087 Ctrl = toggle / Shift = range", () => {
  must(CARD, /selectWith\(family\.name, mode, st\.visibleOrder\);/, "统一走 selectWith");
  mustNot(CARD, /writeText|copyText\(/, "修饰键点击不写剪贴板（卡片单击本就不复制）");
});

test("C-088 挑字模式走 togglePick", () => {
  must(CARD, /if \(st\.comparePicking\) \{\s*st\.togglePick\(family\.name\);\s*return;/, "comparePicking 优先");
});

test("C-089 展开按钮按字面数与角标", () => {
  must(CARD, /\{scope\.total > 1 && \(/, "多字面才渲染");
  must(CARD, /data-hint=\{partial \? "hint\.partialStyles" : "hint\.expandStyles"\}/, "部分启用/收窄角标");
  must(CARD, /aria-label=\{t\(expanded \? "card\.collapseStyles" : "card\.expandStyles"\)\}/, "文案切换");
});

test("C-090 展开按钮事件卫生", () => {
  must(CARD, /onPointerDown=\{\(e\) => e\.stopPropagation\(\)\}/, "按下就截断");
  must(CARD, /e\.stopPropagation\(\);/, "click 也截断");
});

test("C-091 减少动效下展开直给终态", () => {
  must(CARD, /const noMotion = systemReduce \|\| motionPref === "reduced";/, "判据");
  must(CARD, /noMotion=\{noMotion\}/, "传给字重展开层");
  must("src/components/FaceListExpansion.tsx", /faceListExpandTransition\(noMotion\)/, "展开层按 noMotion 选过渡");
});

test("C-092 版权徽标不可点且带判定依据", () => {
  must(CARD, /const \{[\s\S]{0,120}?title: licTitle,[\s\S]{0,80}?\} = copyrightBadgeModel\(/, "徽标模型同源");
  must(CARD, /data-hint-text=\{licTitle\}/, "悬停说明判定依据");
  mustNot(CARD, /<button[^>]*licCls/, "徽标不是按钮");
});

test("C-093 冲突徽标活跃/休眠两态", () => {
  must(CARD, /className="conflict-badge"/, "活跃实心");
  must(CARD, /className="conflict-badge conflict-badge-dormant"/, "休眠淡色");
  must(CARD, /aria-label=\{t\("card\.conflict"\)\}/, "活跃文案");
  must(CARD, /aria-label=\{t\("card\.conflictResolved"\)\}/, "休眠文案");
});

test("C-094/095 星标单击 = 收藏 + 1 星；已收藏有评分 = 取消并清分", () => {
  must("src/components/StarRating.tsx", /const undo = favorite && rating > 0;/, "判据");
  must("src/components/StarRating.tsx", /void toggleFavorite\(family\);\s*setRating\(family, undo \? 0 : 1\);/, "一步到位");
});

test("C-096 浮层打分 5 星 + 未收藏先收藏", () => {
  must("src/components/StarRating.tsx", /if \(!favorite\) \{[\s\S]{0,120}?void toggleFavorite\(family\);/, "先收藏再打分");
  must("src/components/StarRating.tsx", /\{\[1, 2, 3, 4, 5\]\.map\(\(n\) => \(/, "5 项");
  must("src/components/StarRating.tsx", /aria-label=\{t\("card\.ratingStar", \{ count: n, name: family \}\)\}/, "每项无障碍名");
});

test("C-097 清除评分保留收藏", () => {
  must("src/components/StarRating.tsx", /setRating\(family, 0\);/, "清评分");
  must("src/components/StarRating.tsx", /\{rating > 0 && \(\s*<button\s+className="rating-pop-clear"/, "仅在有评分时渲染");
  mustNot("src/components/StarRating.tsx", /rating-pop-clear[\s\S]{0,200}?toggleFavorite/, "清除不动收藏");
});

test("C-098 浮层时机 110ms / 220ms 且 portal 到 body", () => {
  must("src/components/StarRating.tsx", /const OPEN_DELAY = 110;/, "110ms 才出现");
  must("src/components/StarRating.tsx", /const CLOSE_DELAY = 220;/, "220ms 关闭");
  must("src/components/StarRating.tsx", /document\.body,\s*\)/, "portal 到 body");
});

test("C-099 启停开关语义（switch + mixed + 系统族不渲染）", () => {
  must(CARD, /family\.deactivatable \? \(\s*<PillToggle/, "可停用族出开关");
  const pill = read("src/design/primitives/PillToggle.tsx");
  assert.match(pill, /role="switch"/, "role=switch");
  assert.match(pill, /aria-checked=\{isMixed \? "mixed" : on\}/, "mixed 用 aria-checked=mixed");
});

test("C-100 按下只缩放滑块，不缩放开关本体", () => {
  must("src/design/primitives/PillToggle.tsx", /"--pill-sx": pressed \? 1\.25 : 1,/, "滑块 scaleX 1.25");
  must(CSS, /transform: translateX\(var\(--pill-tx, 0\)\) scaleX\(var\(--pill-sx, 1\)\);/, "只作用在滑块");
  mustNot("src/design/primitives/PillToggle.tsx", /whileTap=\{\{ scale/, "本体不缩放（防热区漂移）");
});

test("C-101 成员胶囊不可点且全名走悬停气泡", () => {
  must(CARD, /<div className="card-members" onClick=\{\(e\) => e\.stopPropagation\(\)\}>/, "父级截断点击");
  must(CARD, /<MemberChip key=\{`snap-\$\{b\.name\}`\}/, "快照胶囊写短名");
});

test("C-102 预览五分支 + popLayout 切换", () => {
  must(CARD, /<AnimatePresence mode="popLayout">/, "分支切换用 popLayout");
  must(CARD, /\{t\("card\.noPreview"\)\}/, "加载失败分支");
  must(CARD, /family\.brokenFaces > 0/, "损坏/缺字分支");
  must("src/components/ScriptChip.tsx", /card\.(noScript|partialScript)/, "缺字三态文案");
});

test("C-104 字重名键盘：只吞 Enter/Space，其它键放行", () => {
  must(FACE, /if \(e\.key === "Enter" \|\| e\.key === " "\) e\.stopPropagation\(\);/, "只在这两个键上截断");
  const src = code(read(FACE));
  const keyBlock = src.slice(src.indexOf('className="face-line-name"'), src.indexOf('onPointerDown', src.indexOf('className="face-line-name"')));
  assert.equal(/stopPropagation\(\);?\s*\}/.test(keyBlock.replace(/if \(e\.key === "Enter" \|\| e\.key === " "\) e\.stopPropagation\(\);\s*\}/, "")), false, "不许无差别 stopPropagation（其它键要放行给全局 handler）");
});

test("C-106 眼睛按钮单独启停字重", () => {
  must(FACE, /void setFaceActive\(face\.id, !face\.active\);/, "调 setFaceActive");
  must(FACE, /const toggleable = canToggleFace\(face\);/, "不可单独启停时禁用");
  must(FACE, /data-hint=\{face\.active \? "hint\.faceToggleOn" : "hint\.faceToggleOff"\}/, "两种文案");
});

test("C-107 字重右键出 8 项菜单", () => {
  must(FACE, /openContextMenu\(e, buildFaceMenu\(family, face\)\)/, "右键 → 字重菜单");
  must("src/lib/menus.tsx", /export function buildFaceMenu/, "菜单在 lib 里成纯函数");
});

test("C-108 缺字 / 部分缺字 / 损坏三态标注", () => {
  must(FACE, /\{t\("card\.brokenFace"\)\}/, "损坏");
  must("src/components/ScriptChip.tsx", /card\.noScript/, "缺字");
  must("src/components/ScriptChip.tsx", /card\.partialScript/, "部分缺字");
});

test("C-109 归属胶囊序号与侧栏同源", () => {
  must("src/lib/faceContainers.ts", /export function sortContainers\(names: readonly string\[\]\): string\[\]/, "统一排序函数");
  must("src/lib/faceContainers.ts", /sortContainers\(snapshots\.map\(\(s\) => s\.name\)\)/, "快照序号同源");
  must("src/lib/faceContainers.ts", /sortContainers\(\[\.\.\.collNames\]\)/, "分组序号同源");
});

test("C-110 列表表头 5 列且不可点排序", () => {
  for (const k of ["list.family", "list.styles", "list.format", "list.size", "list.active"]) {
    must(LIST, new RegExp(`t\\("${k.replace(".", "\\.")}"\\)`), `表头 ${k}`);
  }
  const src = code(read(LIST));
  const head = src.slice(src.indexOf('className="list-head"'), src.indexOf("</div>", src.indexOf('className="list-head"')));
  assert.equal(/onClick|<button/.test(head), false, "表头不带点击/按钮");
});

test("C-111 行语义：aria-pressed + 行高 40 + 虚拟滚动", () => {
  must(LIST, /aria-pressed=\{selected\}/, "aria-pressed");
  must(LIST, /height: 40,/, "行高 40");
  must(LIST, /estimateSize: \(\) => 40,/, "虚拟滚动只挂视口行");
});

test("C-112 列表单击语义与卡片一致", () => {
  must(LIST, /handlePick\(e\.ctrlKey \|\| e\.metaKey \? "toggle" : e\.shiftKey \? "range" : "single"\);/, "单选/toggle/range");
  must(LIST, /if \(st\.comparePicking\) \{\s*st\.togglePick\(fam\.name\);/, "挑字模式");
});

test("C-113 行上 Enter 等同点一下", () => {
  must(LIST, /if \(e\.key === "Enter"\) \{[\s\S]{0,200}?else handlePick\("single"\);/, "Enter → single");
});

test("C-114 行上 Space 与卡片视图一致（2.9.0 修复 L-10：不再被行内吃掉）", () => {
  must(LIST, /if \(e\.key !== " "\) return;[\s\S]{0,240}?if \(!st\.comparePicking\) return;/, "非挑字模式一律放行给全局 Space（启停字体）");
  must(LIST, /if \(!st\.comparePicking\) return;[\s\S]{0,120}?st\.togglePick\(fam\.name\);/, "挑字模式仍在行内加入对比");
  mustNot(LIST, /else onSelect\(fam\.name, e\.shiftKey \? "range" : "single"/, "不再把 Space 当「选中」");
});

test("C-115 行内开关", () => {
  must(LIST, /onChange=\{\(on\) => void useFontStore\.getState\(\)\.setFamilyActive\(fam\.name, on\)\}/, "setFamilyActive");
  must(LIST, /fam\.deactivatable \? \(/, "系统族不渲染开关");
  must(LIST, /data-hint-text=\{t\("card\.osManaged"\)\}/, "改显示系统说明");
});

test("C-116 列表行右键出字族菜单", () => {
  must(LIST, /onContextMenu=\{\(e\) => openContextMenu\(e, buildFamilyMenu\(fam\)\)\}/, "右键 → 字族菜单");
});

test("C-117 列表成员胶囊", () => {
  must(LIST, /<MemberChip key=\{`snap-\$\{b\.name\}`\}/, "快照胶囊");
  must(LIST, /<MemberChip key=\{`coll-\$\{b\.name\}`\}/, "分组胶囊");
});

test("C-119 样张修饰键只选择不复制", () => {
  must(SPEC, /const mode = e\.ctrlKey \|\| e\.metaKey \? "toggle" : e\.shiftKey \? "range" : "single";/, "三态选择");
  must(SPEC, /copyText\(family\.name, t\("copy\.familyName"\)\);/, "复制是单选路径上的动作");
});

test("C-120 单字重族用 aria-disabled 不出菜单", () => {
  must(SPEC, /aria-disabled=\{singleWeight \|\| undefined\}/, "aria-disabled 而非 disabled");
  const src = read(SPEC);
  assert.match(src, /`disabled` 的按钮收不到 pointer 事件/, "源码注释说明为什么不用 disabled");
});

test("C-121 字重选择持久化到 zfm.specimen.faces", () => {
  must(SPEC, /const FACE_STORE_KEY = "zfm\.specimen\.faces";/, "键名");
});

test("C-122 样张星标 / 开关 / 系统标记 / 右键", () => {
  must(SPEC, /\{family\.deactivatable \? \(/, "可停用族出开关");
  must(SPEC, /onChange=\{\(on\) => void setFamilyActive\(family\.name, on\)\}/, "setFamilyActive");
  must(SPEC, /aria-label=\{t\("card\.osManagedShort"\)\}/, "系统标记短文案");
  must(SPEC, /onContextMenu=\{\(e\) => openContextMenu\(e, buildFamilyMenu\(family\)\)\}/, "右键字族菜单");
});

test("C-123 行高与字号解耦，scrollTop 按比例补偿", () => {
  must(SPEC, /const rowHeight =/, "行高由视口算");
  must(SPEC, /if \(prev !== rowHeight && prev > 0 && el\.scrollTop > 14\)/, "字号变更时补偿");
  must(SPEC, /Math\.round\(\(\(el\.scrollTop - 14\) \* rowHeight\) \/ prev \+ 14\)/, "等比映射");
});

test("C-126 Space 启停（卡片视图，焦点在控件上让路）", () => {
  must(APP, /const spaceTakenByTarget = !!tgt\?\.closest\("button, a\[href\], select, \[contenteditable='true'\]"\);/, "控件让路");
  must(APP, /if \(e\.key === " " && !inField && !spaceTakenByTarget\) \{/, "Space 判据");
  must(APP, /if \(!familyNav\(st\.nav\)\) return;/, "非字族视图不生效");
  must(APP, /void st\.setFamilyActive\(fam\.name, !fam\.active\);/, "翻转启用态");
});

test("C-127 Ctrl+A 全选当前可见族（种子阶段与弹层下忽略）", () => {
  must(APP, /if \(st\.compare \|\| st\.settingsOpen \|\| st\.helpOpen \|\| st\.paletteOpen\) return;/, "弹层下忽略");
  must(APP, /if \(st\.phase !== "ready"\) return;/, "种子阶段静默忽略");
  must(APP, /st\.selectAll\(\);/, "全选");
});

test("C-128 方向键 / Home / End / Shift 扩选", () => {
  must(APP, /const arrows = \["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"\];/, "6 个键");
  must(APP, /e\.key === "Home" \? 0\s*: e\.key === "End" \? order\.length - 1/, "Home/End 边界");
  must(APP, /st\.selectWith\(order\[next\], e\.shiftKey \? "range" : "single", order\);/, "Shift 扩选");
  must(APP, /if \(order\.length === 0\) return;/, "可见顺序为空不动");
});

test("C-129 C 开对比 / F 收藏，带修饰键不生效", () => {
  must(APP, /if \(\(e\.key === "c" \|\| e\.key === "C"\) && !inField && !e\.ctrlKey && !e\.metaKey && !e\.altKey\)/, "C 排除修饰键");
  must(APP, /st\.selection\.length < 2\) return;[\s\S]{0,120}?st\.openCompare\(st\.selection\);/, "≥2 才开对比");
  must(APP, /if \(\(e\.key === "f" \|\| e\.key === "F"\) && !inField && !e\.ctrlKey && !e\.metaKey && !e\.altKey\)/, "F 排除修饰键");
  must(APP, /void st\.toggleFavorite\(st\.selectedFamily\);/, "收藏/取消");
});

test("C-130 Delete 的视图上下文语义", () => {
  must(APP, /if \(!familyNav\(st\.nav\)\) return;/, "回收站/关于/在线一律不碰字库");
  must(APP, /void st\.removeFamiliesFromCollection\(name, doomed\)\.then\(\(\) => st\.select\(null\)\);/, "分组视图 = 移出成员");
  must(APP, /void st\.removeFamiliesFromSnapshot\(name, doomed\)\.then\(\(\) => st\.select\(null\)\);/, "快照视图 = 移出成员");
  must(APP, /st\.requestTrash\(doomed\);/, "其它视图 = 移入回收站");
});

test("C-131 Shift+Delete 是真删逃生口", () => {
  must(APP, /if \(!e\.shiftKey && st\.nav\.kind === "collection"\)/, "分组语义只在无 Shift 时生效");
  must(APP, /if \(!e\.shiftKey && st\.nav\.kind === "snapshot"\)/, "快照语义只在无 Shift 时生效");
});

test("C-132 Shift+F10 / Menu 键在选中族上开菜单", () => {
  must(APP, /if \(e\.key === "ContextMenu" \|\| \(e\.key === "F10" && e\.shiftKey\)\)/, "两个入口");
  must(APP, /if \(inField \|\| st\.compare \|\| st\.settingsOpen \|\| st\.helpOpen \|\| !st\.selectedFamily\) return;/, "输入框内不生效");
  must(APP, /buildFamilyMenu\(fam\),\s*\);/, "开的是字族菜单");
});

test("C-133 Ctrl+滚轮改档位，弹层打开时让路", () => {
  must(APP, /useCtrlWheelZoom\(wheelZoomBlocked\)/, "挂在 App 上");
  must(APP, /const wheelZoomBlocked = \(\) => topLayerOpen\(\);/, "顶层弹层让路");
  must("src/lib/useCtrlWheelZoom.ts", /const min = inSpecimen \? 0 : MIN_PREVIEW_SIZE_INDEX;/, "样张与卡片各自下限");
});

test("C-134 / 聚焦搜索、Esc 分级、? 开帮助", () => {
  must(APP, /if \(e\.key === "\/" && !inField\) \{\s*e\.preventDefault\(\);\s*document\.getElementById\("global-search"\)\?\.focus\(\);/, "/ 聚焦搜索");
  must(APP, /if \(e\.key === "\?" && !inField\) \{/, "? 只看是否输入框");
  must(APP, /if \(st\.search\.trim\(\)\) st\.setSearch\(""\);\s*else \(e\.target as HTMLElement \| null\)\?\.blur\(\);/, "Esc 在搜索框内分级");
  must(APP, /st\.setComparePicking\(false\);\s*st\.select\(null\);/, "其它位置退出挑字并取消选择");
});

test("C-135 滚动条靠近才变粗（右缘 14px）", () => {
  must(APP, /clientX >= r\.right - 14/, "14px 热区");
  must(APP, /classList\.add\("scroll-hot"\)/, "给容器自己挂类");
  must(CSS, /\.scroll-hot::-webkit-scrollbar-thumb,[\s\S]{0,80}?border-width: 2px;/, "变粗到 6px 视觉宽");
});
