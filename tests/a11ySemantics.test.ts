/**
 * 无障碍语义补齐（2.9.0 A–C / D–E 的 6 条 P2）。
 *
 * 覆盖：
 *  - C-002 侧栏导航行 `aria-current="page"`（当前行唯一）
 *  - E-008 设置左导航 `aria-current="page"`
 *  - C-056 字号滑条 `aria-valuetext`（读屏念 px，而不是档位下标）
 *  - C-096 星标浮层 `radiogroup` / `radio` + `aria-checked`
 *  - D-071 标签归组 chip `radiogroup` / `radio` + `aria-checked`
 *  - D-075 标签编辑卡关闭后归还焦点
 *
 * 这些都是「源码里能量到的可观察量」（aria 属性、role、focus 调用），
 * 不依赖 DOM 环境 —— 与本仓其它契约测试同一口径。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const SIDEBAR = "src/components/Sidebar.tsx";
const SO = "src/components/SettingsOverlay.tsx";
const TOPBAR = "src/components/TopBar.tsx";
const STAR = "src/components/StarRating.tsx";
const TD = "src/components/TagDock.tsx";
const ONLINE = "src/components/OnlineView.tsx";
const COLLBAR = "src/components/CollectionBar.tsx";
const PALETTE = "src/components/CommandPalette.tsx";

/* ─────────── C-002 侧栏导航行 ─────────── */

test("C-002 侧栏导航行带 aria-current=page，且只跟随当前行", () => {
  const src = code(read(SIDEBAR));
  assert.match(src, /aria-current=\{active \? "page" : undefined\}/, "当前行才是 page，其它行是 undefined");
  // active 由 navKey 比较得出：这一条保证「只有一行亮」的判据没被写死
  assert.match(src, /const active = navKey\(current\) === navKey\(nav\);/, "active 判据");
});

test("C-002 视觉类 nav-active 仍保留（语义与样式同源）", () => {
  assert.match(code(read(SIDEBAR)), /className=\{`nav-row \$\{active \? "nav-active" : ""\}`\}/, "视觉类没被 aria 替换掉");
});

/* ─────────── E-008 设置左导航 ─────────── */

test("E-008 设置左导航当前分区带 aria-current=page", () => {
  const src = code(read(SO));
  assert.match(
    src,
    /aria-current=\{section === item\.key && !needle \? "page" : undefined\}/,
    "只有在没有搜索词时才算「当前页」（搜出来的命中项不是页面）",
  );
  assert.match(src, /className=\{`set-nav-row \$\{section === item\.key && !needle \? "sel" : ""\}`\}/, "视觉类与语义同判据");
});

/* ─────────── C-056 字号滑条 ─────────── */

test("C-056 字号滑条带 aria-valuetext（px），不再只念档位下标", () => {
  assert.match(read(TOPBAR), /aria-valuetext=\{`\$\{SIZES\[shownSizeIndex\]\}px`\}/, "读到的是 px");
  assert.match(read(TOPBAR), /aria-label=\{t\("top\.sizeAria"\)\}/, "无障碍名仍在");
});

/* ─────────── C-096 浮层星标 ─────────── */

test("C-096 星标浮层是 radiogroup，五颗星是 radio + aria-checked", () => {
  const src = code(read(STAR));
  assert.match(src, /role="radiogroup"\s*aria-label=\{t\("card\.rating"\)\}/, "父容器改成单选组");
  assert.equal(/role="group"/.test(src), false, "旧的普通分组语义必须消失");
  assert.match(src, /role="radio"\s*aria-checked=\{n === rating\}/, "每颗星带选中态");
  assert.match(src, /\{\[1, 2, 3, 4, 5\]\.map\(\(n\) => \(/, "仍是 5 颗");
  assert.match(src, /aria-label=\{t\("card\.ratingStar", \{ count: n, name: family \}\)\}/, "每颗仍有独立无障碍名");
});

/* ─────────── D-071 标签归组 chip ─────────── */

test("D-071 归组 chip 是互斥单选（radiogroup + radio + aria-checked）", () => {
  const src = code(read(TD));
  assert.match(src, /<div className="tag-group-pick" role="radiogroup" aria-label=\{t\("tag\.group"\)\}>/, "容器是单选组");
  assert.match(src, /role="radio"\s*aria-checked=\{!meta\?\.group\}/, "「未分组」的选中态");
  assert.match(src, /role="radio"\s*aria-checked=\{meta\?\.group === g\.name\}/, "各分组的选中态");
  // 互斥行为本身没变：仍然是 setTagGroup(null | name)
  assert.match(src, /void setTagGroup\(current, null\)/, "清空归组");
  assert.match(src, /void setTagGroup\(current, g\.name\)/, "归到某组");
});

test("D-071 「新建分组」仍是动作按钮，不被当成选项", () => {
  const src = code(read(TD));
  assert.match(src, /\{newGroup === null \? \(\s*<button className="tag-group-chip" onClick=\{\(\) => setNewGroup\(""\)\}>/, "新建入口保持普通按钮");
});

/* ─────────── D-075 编辑卡还焦点 ─────────── */

test("D-075 关闭编辑卡把焦点还给来处（含 fallback 到同名行）", () => {
  const src = code(read(TD));
  assert.match(src, /const editReturn = useRef<\{ el: HTMLElement \| null; name: string \} \| null>\(null\);/, "记下打开时的焦点元素");
  assert.match(src, /el: document\.activeElement instanceof HTMLElement \? document\.activeElement : null,/, "打开时抓 activeElement");
  assert.match(src, /data-tag-row=\{name\}/, "行上有回退定位属性");
  const close = src.slice(src.indexOf("const closeEdit = () => {"), src.indexOf("const tagMenu = ("));
  assert.ok(close.length > 0, "找不到 closeEdit");
  assert.match(close, /setEdit\(null\);/, "先关卡片");
  assert.match(close, /back\.el\?\.isConnected === true\s*\? back\.el/, "原元素还在就还给它");
  assert.match(close, /document\.querySelector<HTMLElement>\(`\[data-tag-row="\$\{CSS\.escape\(back\.name\)\}"\]`\)/, "没了就按名字找回同名行");
  assert.match(close, /el\?\.focus\(\{ preventScroll: true \}\);/, "还焦点且不滚动");
});

test("D-075 两条关闭路径都走 closeEdit（Esc / 点外面 / 关闭按钮）", () => {
  const src = code(read(TD));
  // 卡片自己的 Esc 与 mousedown-outside 都调 onClose，父层把 onClose 接成 closeEdit
  assert.match(src, /if \(e\.key === "Escape"\) \{\s*e\.stopPropagation\(\);\s*onClose\(\);/, "Esc 路径");
  assert.match(src, /if \(boxRef\.current && !boxRef\.current\.contains\(e\.target as Node\)\) onClose\(\);/, "点外部路径");
  assert.match(src, /onClose=\{closeEdit\}/, "都收束到 closeEdit");
  assert.equal(/onClose=\{\(\) => setEdit\(null\)\}/.test(src), false, "不许留一条绕过还焦点的关闭");
});

/* ─────────── Round 2：F–G 批的三条 ─────────── */

test("G-005 在线面板的分类 / 许可证 chip 与来源 chip 同口径报出按下态", () => {
  const src = code(read(ONLINE));
  // 四组 chip 都必须有 aria-pressed，且判据与视觉类同源
  assert.match(src, /className=\{`online-chip\$\{category === c \? " online-chip-on" : ""\}`\}/, "分类 chip 的视觉类");
  assert.match(src, /aria-pressed=\{category === c\}/, "分类 chip 的按下态");
  assert.match(src, /aria-pressed=\{license === l\}/, "许可证 chip");
  assert.match(src, /aria-pressed=\{source === s\.id\}/, "来源 chip（2.8.9 已有）");
  assert.match(src, /aria-pressed=\{subset === s\.name\}/, "子集 chip（2.8.9 已有）");
});

test("F-061 空分组时「导出字体清单」锁住并说明原因", () => {
  const src = code(read(COLLBAR));
  assert.match(src, /disabled=\{members\.length === 0\}/, "空分组禁用导出");
  assert.match(src, /data-hint-text=\{members\.length === 0 \? t\("coll\.count", \{ count: 0 \}\) : undefined\}/, "悬停气泡说明为 0 项");
  assert.match(src, /onClick=\{\(\) => void exportFontList\(members, name\)\}/, "导出调用本身没变");
});

test("G-047 命令面板的视图 / 主题 / 语言项标出当前值", () => {
  const src = code(read(PALETTE));
  assert.match(src, /checked: s\.viewMode === "grid"/, "视图项：网格");
  assert.match(src, /checked: s\.viewMode === "list"/, "视图项：列表");
  assert.match(src, /checked: s\.viewMode === "specimen"/, "视图项：样张");
  assert.match(src, /checked: s\.themePref === mode/, "主题项");
  assert.match(src, /checked: localePref === code/, "语言项");
  assert.match(src, /aria-current=\{c\.checked \? "true" : undefined\}/, "当前值带「当前」语义（option 上挂 aria-checked 不合法）");
  assert.match(src, /\{c\.checked && \(/, "勾选标记按 checked 渲染");
  assert.match(src, /✓/, "标记用 ✓，与视图项同一套视觉");
});
