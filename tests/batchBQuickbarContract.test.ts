import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dockKeysFor, splitDockHint } from "../src/lib/dockHint.ts";
import { snapDragTop, SNAP_TOP_LOGICAL, OVER_TOP } from "../src/lib/dragSnap.ts";
import { decayVelocity, glideDistance, canScrollFurther } from "../src/lib/momentumScroll.ts";

/**
 * 批次 B（2.9.0 发版测试方案 §2）——速览 QuickBar 的源码契约 + 纯逻辑单测。
 *
 * 只写判为 PASS 的条目；`运行期人工` 项（B-006 / B-010 / B-015 / B-018 / B-025 /
 * B-029 / B-044 / B-045 / B-046）留在报告的真机清单里，不用源码契约凑。
 * 可 import 的纯逻辑（dockHint / dragSnap / momentumScroll）直接喂参数断输出。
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

const QB = "src/components/QuickBar.tsx";
const APP = "src/App.tsx";
const STORE = "src/state/fontStore.ts";
const CSS = "src/app.css";

test("B-001 速览宽度 472 逻辑像素", () => {
  must(STORE, /export const QUICKBAR_WIDTH = 472;/, "常量 472");
  must(STORE, /const targetWidth = Math\.min\(Math\.max\(QUICKBAR_WIDTH, menuMin\.width\), availWidth\);/, "不小于菜单下限、不超出屏幕");
  must(STORE, /width: Math\.round\(QUICKBAR_WIDTH \* s\),/, "兜底落位也按 472×缩放");
});

test("B-002 速览目标高 992 且不超过显示器可用高度", () => {
  must(STORE, /const QUICKBAR_HEIGHT = 992;/, "常量 992");
  must(
    STORE,
    /const targetHeight = Math\.min\(Math\.max\(QUICKBAR_HEIGHT, menuMin\.height\), availHeight\);/,
    "min(max(992, 菜单下限), 可用高度)",
  );
  must(STORE, /monitor\.size\.height \/ scale - QUICKBAR_SCREEN_MARGIN/, "可用高度扣掉屏幕边距");
});

test("B-003 行高 112px（落在 96–120）且不是固定 height", () => {
  const css = read(CSS);
  const block = css.match(/\.qb-item \{[^}]*\}/)![0];
  assert.match(block, /min-height: 112px;/, "min-height 112");
  assert.ok(!/\bheight:/.test(block.replace(/min-height:/g, "")), "不许写死 height（展开会被裁）");
  assert.ok(112 >= 96 && 112 <= 120);
});

test("B-004 两套网格 + 展开列 + faces 裁剪层", () => {
  must(CSS, /grid-template-columns: 32px 44px minmax\(0, 1fr\) 62px 18px 48px;/, "宽档 6 列");
  must(CSS, /@media \(max-width: 400px\) \{\s*\.qb-item \{\s*grid-template-columns: 32px minmax\(0, 1fr\) 62px 18px 48px;/, "窄档 5 列、末列 48");
  must(CSS, /\.qb-item-expand \{[^}]*min-width: 48px;/, "展开列 ≥48");
  must(CSS, /\.qb-faces \{[^}]*overflow: hidden;/, "faces 是裁剪层");
  must(CSS, /\.qb-faces-inner \{[^}]*margin-top: 8px;/, "内层承纵向间距");
});

test("B-005 内边距令牌与明暗两套色板", () => {
  must(CSS, /--qb-pad: 24px;/, "默认 24");
  const css = read(CSS);
  for (const v of ["--qb-bg", "--qb-fg", "--qb-hair", "--qb-accent"]) {
    assert.equal((css.match(new RegExp(`${v}:`, "g")) ?? []).length >= 2, true, `${v} 明暗两套都要有`);
  }
  must(CSS, /\.qb-item \{[^}]*padding: 14px var\(--qb-pad\) 10px;/, "横向吃 --qb-pad");
});

test("B-007 进速览：setQuickbarMode(true) + 只渲染速览那一套", () => {
  must(STORE, /await ipc\.setQuickbarMode\(true\)/, "先切原生速览模式");
  const branch = read(APP).split("if (quickbar) {")[1].split("</MotionConfig>")[0];
  for (const el of ["<QuickBar />", "<Onboarding />", "<ContextMenuHost />", "<Toaster />", "<ResizeGrips />", "<HoverHintHost />"]) {
    assert.ok(branch.includes(el), `速览分支必须挂 ${el}`);
  }
});

test("B-008 速览渲染树不含完整界面浮层", () => {
  // 取速览返回块：从 `if (quickbar) {` 到它自己的 `</MotionConfig>`
  const branch = read(APP).split("if (quickbar) {")[1].split("</MotionConfig>")[0];
  for (const el of ["<DropZone", "<SelectionBar", "<SettingsOverlay", "<CompareOverlay", "<CommandPalette"]) {
    assert.equal(branch.includes(el), false, `速览分支不应挂 ${el}`);
  }
});

test("B-009 热键进速览读 quickbarHotkeyOpens", () => {
  must(APP, /void listen\("quickbar:\/\/hotkey", async \(\) => \{/, "监听系统热键");
  must(APP, /if \(!st\.quickbarHotkeyOpens\) return;/, "设置关掉时无反应");
  must(APP, /await st\.openQuickbarPanel\(\);/, "一次到位展开面板");
  must(APP, /if \(st\.quickbar\) return; \/\/ 已经在速览里/, "速览内交给速览自己");
});

test("B-011 热键注册失败要 toast 且带组合键", () => {
  must(APP, /toast\.error\(t\("toast\.hotkeyFailed"\), String\(e\.payload \?\? ""\)\)/, "文案 + 被占用组合键");
  must(APP, /listen<string>\("quickbar:\/\/hotkey-error"/, "监听失败事件");
});

test("B-012 抓手条走自实现拖动（不用系统标题栏）", () => {
  must(QB, /const dragWindow = useWindowDrag\(\);/, "自实现拖动");
  must(QB, /<div\s+className="qb-grip"\s+onPointerDown=\{dragWindow\}/, "抓手条挂 pointerdown");
  must("src/lib/useWindowDrag.ts", /const DRAG_DEAD_PX = 3;/, "有死区，点击不误判拖动");
  mustNot(QB, /data-tauri-drag-region/, "速览不能用系统拖拽区（会被 Snap 成整屏）");
});

test("B-013 收起态可键盘展开", () => {
  must(QB, /className="qb-dockbar"\s+role="button"\s+tabIndex=\{0\}/, "提示条 role=button 且可聚焦");
  must(QB, /if \(e\.key !== "Enter" && e\.key !== " "\) return;[\s\S]{0,160}?void expandQuickbarPanel\(\);/, "Enter/Space 展开");
});

test("B-014 键帽 ≤2 枚才画，超过退回纯文本", () => {
  assert.deepEqual(dockKeysFor("Alt + `"), { keys: ["Alt", "`"], plain: "" });
  const long = dockKeysFor("Ctrl + Shift + F1");
  assert.deepEqual(long.keys, []);
  assert.equal(long.plain, "Ctrl + Shift + F1");
  must(QB, /dockHotkey\.plain \? \(/, "渲染处按 plain 分流");
});

test("B-016 dockHint 文案拆分（纯逻辑）", () => {
  // 折叠提示的文案拆分与键帽拆分是速览自动隐藏链路里唯一的纯逻辑单元
  const p = splitDockHint("速览已收起 · 靠近或按 {hotkey} 展开");
  assert.equal(p.state, "速览已收起");
  assert.equal(p.lead, "靠近或按");
  assert.equal(p.tail, "展开");
  const noSep = splitDockHint("只有一句话");
  assert.equal(noSep.state, "只有一句话");
  assert.equal(noSep.lead, "");
});

test("B-017 拖拽吸附（纯逻辑）", () => {
  assert.equal(snapDragTop(0, 1), 0);
  assert.equal(snapDragTop(SNAP_TOP_LOGICAL, 1), 0, "阈值含等号");
  assert.equal(snapDragTop(SNAP_TOP_LOGICAL * 2, 1), SNAP_TOP_LOGICAL * 2, "超阈值保持自由位置");
  assert.equal(snapDragTop(-999, 1), 0, "越过顶边仍吸附到 0（不整条飞出屏幕）");
  assert.equal(OVER_TOP >= 0, true, "越顶余量常量存在");
  assert.equal(snapDragTop(100, 1.5), 100, "高 DPI 下阈值按 dpr 换算");
});

test("B-019 速览只搜已启用（onlyActive）", () => {
  must(QB, /<SearchSuggest[\s\S]{0,200}?onlyActive/, "速览传 onlyActive");
  must("src/lib/familyState.ts", /export function isEnabledNow\(/, "与完整界面共用 isEnabledNow 口径");
  must("src/lib/familySearch.ts", /export function familyMatches\(/, "共用 lib/familySearch 的匹配实现");
});

test("B-020 建议 5 类（字体/标签/分组/快照/插件）", () => {
  must(
    "src/components/SearchSuggest.tsx",
    /kind: "family" \| "tag" \| "collection" \| "snapshot" \| "plugin";/,
    "5 类枚举",
  );
  must("src/components/SearchSuggest.tsx", /kind: "plugin",/, "插件项");
  must(QB, /<SearchSuggest[\s\S]{0,300}?onPick=\{/, "点击回填关键词");
});

test("B-021 速览清空按钮", () => {
  must(QB, /className="search-clear"\s+onClick=\{\(\) => setQuery\(""\)\}\s+aria-label=\{t\("top\.searchClear"\)\}/, "清空 + 无障碍名");
});

test("B-022 自动收起开关", () => {
  must(QB, /onClick=\{\(\) => setAutoHide\(!autoHide\)\}/, "取反");
  must(QB, /aria-pressed=\{autoHide\}/, "aria-pressed 同步");
  // 2.9.0 Round 2：原断言把「开启贴顶收起 = Pin」当成正确，实际上 Pin = 钉住不收起，
  // 语义正好相反（README/CHANGELOG 口径都是「点图钉 = 固定」）；一并对齐到「开启 → PinOff」。
  // 可访问名仍固定为 quickbar.autoHide —— APG 要求 toggle 的名字不随状态变。
  must(QB, /\{autoHide \? <PinOff size=\{13\} strokeWidth=\{1\.5\} \/> : <Pin size=\{13\} strokeWidth=\{1\.5\} \/>\}/, "Pin/PinOff 切换（开启收起 = PinOff）");
  must(QB, /aria-label=\{t\("quickbar\.autoHide"\)\}/, "无障碍名固定，状态交给 aria-pressed");
});

test("B-023 回完整界面", () => {
  must(QB, /onClick=\{\(\) => void setQuickbar\(false\)\}/, "setQuickbar(false)");
  must(QB, /aria-label=\{t\("quickbar\.back"\)\}/, "长文案");
  must(QB, /\{t\("quickbar\.backShort"\)\}/, "短文案");
});

test("B-024 速览最小化有兜底且不留 unhandled rejection", () => {
  must(
    QB,
    /void minimizeQuickbar\(\)\s*\.then\(\(handled\) => \{\s*if \(!handled\) void win\.minimize\(\);[\s\S]{0,240}?\.catch\(\(\) => \{\s*void win\.minimize\(\);/,
    "失败退回普通最小化且 catch 兜住",
  );
});

test("B-026 速览与完整界面共用 sampleText", () => {
  must(QB, /const sampleText = useFontStore\(\(s\) => s\.sampleText\);/, "速览读 store");
  must(QB, /onChange=\{\(e\) => setSampleText\(e\.target\.value\)\}/, "写回 store");
  must("src/components/TopBar.tsx", /onChange=\{\(e\) => setSampleText\(e\.target\.value\)\}/, "完整界面同一个 setter");
});

test("B-028 筛选状态共用，收藏范围项只在速览", () => {
  must(QB, /<FilterMenu membership \/>/, "速览传 membership");
  must("src/components/TopBar.tsx", /<FilterMenu \/>/, "完整界面不传");
  must("src/components/TopBar.tsx", /\{membership && \(/, "收藏项条件是 membership");
});

test("B-030 速览双击 = 复制 + 套用", () => {
  must(
    QB,
    /onDoubleClick=\{\(e\) => \{[\s\S]{0,160}?copyName\(\);\s*applyToActiveApp\(family\.name, previewFace\.id\);/,
    "双击调 applyToActiveApp",
  );
});

test("B-031 行根节点是 div + role=button（避免按钮嵌套）", () => {
  must(QB, /const Item = animated \? motion\.div : "div";/, "根节点是 div");
  must(QB, /<Item\s+role="button"\s+tabIndex=\{0\}/, "role=button 且可聚焦");
  must(QB, /e\.key !== "Enter" && e\.key !== " "/, "键盘 Enter/Space 手动接");
});

test("B-032 展开只列已启用字重", () => {
  must(QB, /const enabledFaces = family\.faces\.filter\(\(f\) => f\.active\);/, "过滤 active");
  must(QB, /aria-label=\{expanded \? t\("card\.collapseStyles"\) : t\("card\.expandStyles"\)\}/, "展开/收起文案");
});

test("B-033 字重行双击复制全名并套用", () => {
  must(QB, /onApply=\{\(id\) => applyToActiveApp\(family\.name, id\)\}/, "字重行拿到 onApply");
  must("src/components/FaceLine.tsx", /onApply/, "FaceLine 支持 onApply");
});

test("B-036 空态里的清除按钮", () => {
  must(QB, /className="qb-empty-clear" onClick=\{\(\) => setQuery\(""\)\}/, "清空关键词回列表");
  must(QB, /\{t\("top\.searchClear"\)\}/, "文案同一份");
});

test("B-037 Esc 先清关键词，B-038 空搜索框也能退出", () => {
  must(QB, /if \(inField && query\) \{[\s\S]{0,120}?setQuery\(""\);/, "第一次只清词");
  // 「空搜索框也要能退出」的历史事故由源码注释钉住，按原文断言（不剥注释）
  assert.match(read(QB), /空搜索框也要能退出/, "空搜索框必须能退出（事故注释）");
  must(QB, /if \(e\.key !== "Escape"\) return;/, "只吃 Escape，其它键放行");
  must(QB, /e\.preventDefault\(\);\s*void setQuickbar\(false\);/, "退出速览");
});

test("B-039 插件常驻提示：后到覆盖、单计时器、role=status", () => {
  must(QB, /void listen<\{ plugin: string; text: string; seconds: number \}>\("plugin:hint"/, "监听 plugin:hint");
  must(QB, /window\.clearTimeout\(/, "旧定时器要清");
  must(QB, /className="qb-aim" role="status" aria-live="polite"/, "role=status");
});

test("B-040 滚动期间压掉行背景过渡", () => {
  must(CSS, /\.qb-body\[data-scrolling="true"\] \.qb-item \{\s*transition: none;/, "滚动中关过渡");
  must(QB, /el\.dataset\.scrolling = "true";/, "属性由 QuickBar 直接写 DOM");
});

test("B-041 动量滚动纯逻辑", () => {
  const v1 = decayVelocity(1000, 16);
  const v2 = decayVelocity(v1, 16);
  assert.ok(v1 > 0 && v1 < 1000, "第一帧衰减但仍前进");
  assert.ok(v2 < v1, "增量单调不增");
  assert.ok(glideDistance(1000) > 0 && Number.isFinite(glideDistance(1000)), "总位移有限");
  assert.ok(glideDistance(1000) < glideDistance(2000), "速度越大位移越大");
  assert.equal(canScrollFurther(0, 0, 100), false, "没有可滚区间就不滚");
  assert.equal(canScrollFurther(0, 100, -10), false, "到顶不再向上");
  assert.equal(canScrollFurther(100, 100, 10), false, "到底不再向下");
  assert.equal(canScrollFurther(50, 100, 10), true);
});

test("B-042 速览虚拟列表只挂视口 + overscan，且行不带 contain-intrinsic-size", () => {
  must(QB, /overscan: QB_OVERSCAN,/, "走虚拟列表");
  must("src/lib/experiment.ts", /quickbarOverscan: \(\) => expNumber\("qbOverscan", 4, 0, 20\)/, "overscan 默认 4 → 视口行 + 8");
  // 「已移除」这件事只写在注释里，按原文断言（不剥注释）
  assert.match(read(CSS), /不再用\*\* `content-visibility: auto` \+ `contain-intrinsic-size`/, "行上的裁剪提示已移除");
  mustNot(CSS, /\.qb-item \{[^}]*contain-intrinsic-size/, ".qb-item 不许再报估算尺寸");
});

test("B-043 速览行右键出字族菜单", () => {
  must(QB, /onContextMenu=\{\(e\) => openContextMenu\(e, buildFamilyMenu\(family\)\)\}/, "右键 → 字族菜单");
});
