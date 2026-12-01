/**
 * 2.9.0 Round 2 收口的四条真实缺陷（2026-12-01 复核发现）。
 *
 * 这四条都过了 Round 1 的用例，因为它按「源码契约」只看每个组件自己的行为，
 * 没看**跨层**的交互：
 *   1. 三个确认框打开时，全局快捷键仍穿透到背后的字库（Space 启停 / Delete 再删一次）；
 *   2. 速览收起条写着「可点」、有 hover 反馈，但鼠标点它什么都不会发生；
 *   3. 标签 / 分组的右键危险项绕过确认链（同一动作走卡片有确认、走右键没有）；
 *   4. 速览「贴顶收起」按钮的图标与读屏文案在两种状态下说反了。
 *
 * 判定方式沿用本项目口径：扫源码字符串（不跑 DOM / 不跑 WebView2）。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const APP = "src/App.tsx";
const MODAL = "src/lib/modalLayer.ts";
const QB = "src/components/QuickBar.tsx";
const LOCALES = ["en", "zh-CN", "zh-TW", "ja", "de", "es", "fr", "pt-BR", "ru"];

/* ───────── 1. 弹层占键盘：确认框打开时全局键必须全体让路 ───────── */

test("useModalLayer 同时登记到 overlayRegistry（不只管 Escape）", () => {
  const src = code(read(MODAL));
  assert.match(
    src,
    /import \{ acquireOverlay, releaseOverlay \} from "\.\/overlayRegistry";/,
    "必须导入登记表",
  );
  assert.match(src, /acquireOverlay\("modal-layer"\)/, "打开时登记");
  assert.match(src, /releaseOverlay\("modal-layer"\)/, "关闭时注销（必须成对）");
  // 登记必须在 effect 的 cleanup 里，不能只写在 push 旁边
  const effect = src.slice(src.indexOf("useEffect("), src.indexOf("return useCallback"));
  assert.match(effect, /return \(\) => \{[\s\S]{0,200}?releaseOverlay\("modal-layer"\)/, "cleanup 里注销");
});

test("topLayerOpen 读登记表 → 三个确认框自动受保护", () => {
  const app = code(read(APP));
  const top = app.slice(app.indexOf("function topLayerOpen()"), app.indexOf("/** 当前页面是否在「浏览字族」"));
  assert.match(top, /overlayOpen\(\)/, "topLayerOpen 必须读 overlayOpen()");

  // 三个确认框都走 useModalLayer，才吃得到上面那条保护
  for (const [file, state] of [
    ["src/components/TrashConfirmDialog.tsx", "trashConfirm"],
    ["src/components/DestructiveConfirmDialog.tsx", "pendingDestructive"],
    ["src/components/ResumeBatchDialog.tsx", "pendingResume"],
  ]) {
    const src = code(read(file));
    assert.match(src, /useModalLayer\(!!\w+\)/, `${file} 必须登记为模态层`);
    assert.ok(src.includes(state), `${file} 应订阅 ${state}`);
  }
});

test("全局键在 topLayerOpen 之后整体返回（Space/Delete 不再穿透）", () => {
  const app = code(read(APP));
  // 顺序即防线：弹层判定必须早于 Space / Delete / F / C / T 分支
  const gate = app.indexOf("if (topLayerOpen()) return;");
  for (const branch of ['if (e.key === " " ', 'if ((e.key === "Delete"']) {
    assert.ok(gate > 0, "缺少整体让路");
    assert.ok(gate < app.indexOf(branch), `${branch} 必须在让路之后`);
  }
});

/* ───────── 2. 速览收起条：点击走全局 pointerdown，组件里不要再加一条 ───────── */

test("收起条点击由 useQuickbarDock 的全局 pointerdown 负责展开", () => {
  // 2026-12-01 复核更正：初审以为「鼠标点不开」，实际是漏看了这条全局捕获监听。
  // `docked` 时任意 pointerdown 都会 expand() —— 组件里再挂 onPointerUp 属于重复路径。
  const dock = code(read("src/lib/useQuickbarDock.ts"));
  assert.match(
    dock,
    /if \(dockedRef\.current\) \{\s*hoverArmed = true;\s*void expand\(\);/,
    "贴顶收起时点一下即展开",
  );
  assert.match(
    dock,
    /document\.addEventListener\("pointerdown", onEngage, true\)/,
    "全局捕获阶段监听（不依赖点在哪）",
  );
  const src = code(read(QB));
  const bar = src.slice(src.indexOf('className="qb-dockbar"'), src.indexOf("}) : ("));
  assert.equal(/onPointerUp=/.test(bar), false, "收起条不要再挂第二条展开路径（会与全局监听重复）");
  assert.match(bar, /e\.key !== "Enter" && e\.key !== " "/, "键盘 Enter/Space 仍可展开");
});

/* ───────── 2.5 速览界面：标签筛选必须真的生效 ───────── */

test("速览列表接上 tagFilter（筛选菜单的「标签」子菜单在速览里同样有效）", () => {
  // 2026-12-01 用户报「速览里点分类标签没反应，完整界面正常」。
  // 根因：FilterMenu 两边共用，写的是同一个 tagFilter；完整界面由 selectVisibleFamilies
  // 消费，速览那份手写筛选只接了分组 / 快照，漏了标签。
  const src = code(read(QB));
  assert.match(src, /^\s*familyHasTag,$/m, "导入 familyHasTag");
  assert.match(src, /const tagFilter = useFontStore\(\(s\) => s\.tagFilter\);/, "订阅 tagFilter");
  assert.match(
    src,
    /scoped = scoped\.filter\(\(f\) => tagFilter\.every\(\(tg\) => familyHasTag\(f, tg\)\)\)/,
    "多选取交集，口径与完整界面一致",
  );
  // 依赖数组漏了它 → 切筛选不会重算，等于没修
  const deps = src.slice(src.indexOf("return sortFamilies(hit"), src.indexOf("]);", src.indexOf("return sortFamilies(hit")));
  assert.match(deps, /tagFilter/, "依赖数组必须包含 tagFilter");
});

/* ───────── 3. 右键危险项走确认链 ───────── */

test("标签行 / 分组右键不再直连底层 action", () => {
  const src = code(read("src/components/TagDock.tsx"));
  assert.match(src, /else requestPurgeTag\(name\);/, "标签右键 → requestPurgeTag");
  assert.match(src, /action: \(\) => requestDeleteTagGroup\(name\)/, "分组右键 → requestDeleteTagGroup");
  assert.equal(/void purgeTag\(name\)/.test(src), false, "不得直连 purgeTag");
  assert.equal(/getState\(\)\.deleteTagGroup\(name\)/.test(src), false, "不得直连 deleteTagGroup");
});

test("编辑卡收起时，确认框已接管焦点就不再抢回；取消后要还回标签行", () => {
  // 危险按钮 = request* + onClose；closeEdit 的 rAF 晚于确认框 focus，
  // 不设这道门就会把焦点抢回标签行，读屏读不到 aria-modal。
  const src = code(read("src/components/TagDock.tsx"));
  const close = src.slice(src.indexOf("const closeEdit = () => {"), src.indexOf("const addRef"));
  assert.match(
    close,
    /if \(useFontStore\.getState\(\)\.pendingDestructive\) \{\s*focusAfterConfirm\.current = back;\s*return;/,
    "有确认框时先记账、让出焦点",
  );
  // 只让出不够：确认框卸载后 focusTrap 的 opener 是 body，焦点会掉到根节点。
  // 取消（标签还在）必须由这里回填到原标签行。
  assert.match(src, /const focusAfterConfirm = useRef</, "需要跨渲染保存目标行");
  const restore = src.slice(src.indexOf("if (pendingDestructive) return;"), src.indexOf("const addRef"));
  assert.match(restore, /focusAfterConfirm\.current = null;/, "确认框关掉后消费记账");
  assert.match(restore, /\[data-tag-row="\$\{CSS\.escape\(back\.name\)\}"\]/, "按行回填焦点");
  // 确认删除后行已消失，必须有兜底，否则焦点掉到 body（键盘用户从页首重 Tab）
  assert.match(restore, /document\.querySelector<HTMLElement>\("\[data-tag-row\]"\)/, "退到任意一条标签行");
  assert.match(restore, /document\.querySelector<HTMLElement>\("\.tag-dock-head"\)/, "再退到面板头");
});

/* ───────── 4. 「贴顶收起」按钮语义 ───────── */

test("自动隐藏按钮：只翻图标，可访问名固定（APG toggle 口径）", () => {
  const src = code(read(QB));
  assert.match(
    src,
    /\{autoHide \? <PinOff[^>]*\/> : <Pin[^>]*\/>\}/,
    "开启贴顶收起 = 不钉住 → PinOff",
  );
  // 复核更正：按状态换 label 会与 aria-pressed 叠加成「已开启…已按下」重复播报，
  // 也违反 APG「toggle 的名字不随状态变」。名字固定，状态交给 aria-pressed。
  assert.match(src, /aria-label=\{t\("quickbar\.autoHide"\)\}/, "名字固定");
  assert.equal(/autoHideOn" : "quickbar\.autoHideOff/.test(src), false, "不再按状态换名");
});

test("「贴顶收起」保持内存态，不得混进 setPrefs 载荷（导览依赖这条不变量）", () => {
  // 2026-12-01 复核更正：曾把它当「不落盘 = bug」修过，实际 tourQuickbar.ts 的注释
  // 与实现都依赖「它只在内存里」——导览期间临时置 false，若进入落盘载荷，
  // 任何一次 600ms 防抖写盘都会把这个临时值写死，用户走完导览重启后就被动关掉。
  const src = code(read("src/state/fontStore.ts"));
  const start = src.indexOf("void ipc.setPrefs({");
  const payload = src.slice(start, src.indexOf("collectionFaces: s.collectionFaces,", start));
  assert.ok(payload.length > 200, "载荷切片必须真取到内容");
  assert.equal(/quickbarAutoHide/.test(payload), false, "setPrefs 载荷不得包含它");
  assert.equal(/prefs\.quickbarAutoHide/.test(src), false, "启动也不该从 prefs 读它");
});

/* ───────── 5. 「贴顶收起」偏好要落盘 ───────── */

/* ───────── 6. 动效时长走令牌（禁止裸毫秒） ───────── */
test("版权文件名链接的过渡用 --t-micro，不再写死 120ms", () => {
  const css = read("src/app.css");
  const block = css.slice(css.indexOf(".license-file-link {"), css.indexOf(".license-file-link:hover"));
  assert.match(block, /color var\(--t-micro\) ease/, "颜色过渡走令牌");
  assert.match(block, /border-color var\(--t-micro\) ease/, "边框过渡走令牌");
  assert.equal(/120ms/.test(block), false, "不该再有裸 120ms");
});
