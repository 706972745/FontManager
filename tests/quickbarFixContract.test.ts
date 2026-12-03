import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * 2.9.3 速览的**源码契约**（用户 2026-12-03 报的问题）。
 *
 * 和 `tests/batchAWindowContract.test.ts` 同一套写法：只读源码 / 样式做断言，
 * 不跑 DOM、不跑 WebView2（这几条现象都只在真机窗口里才看得见，自动化的
 * 落点只能是「修法还在不在」）。
 *
 * 范围（用户 2026-12-03 二次定稿：**拉伸锁定整套退回**，不在这里钉）：
 * - Bug 1：热键进速览时滑下一条白胶囊 → 细线阶段 #root 让开形变垫底；
 * - 入场形变期间不显示抓手线；
 * - 速览关闭按钮 hover 与主界面同一口径（不是红色）；
 * - 兜底：收起态外壳有高度上限，窗口万一被拉长也不会变成一整块白底。
 *
 * 纪律（同 batch A §0.1）：
 * ① 断言**可观察量**（类名、选择器、声明字面值），不写「看着正常」这类不可判定表述；
 * ② 「不出现某字面量」一律先剥注释再判 —— 这个仓库的注释里大量引用反例代码；
 * ③ 真机观感项不在这里凑自动化，见任务卡的「证据要求」。
 */

const read = (p: string) => readFileSync(p, "utf8");

/** 剥掉块注释与整行行注释：只判「代码里还有没有这个字面量」 */
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const QB = "src/components/QuickBar.tsx";
const DOCK = "src/lib/useQuickbarDock.ts";
const CSS = "src/app.css";

function must(file: string, re: RegExp, note: string): RegExpMatchArray {
  const m = code(read(file)).match(re);
  assert.ok(m, `${file}（剔注释后）未匹配 ${re} —— ${note}`);
  return m;
}

function mustNot(file: string, re: RegExp, note: string) {
  assert.equal(code(read(file)).match(re), null, `${file}（剔注释后）不应出现 ${re} —— ${note}`);
}

/** 取某条 CSS 规则的声明块（选择器必须逐字出现一次） */
function cssBlock(css: string, selector: string): string {
  const at = css.indexOf(`${selector} {`);
  assert.notEqual(at, -1, `app.css 里找不到规则 \`${selector} {\``);
  const open = css.indexOf("{", at);
  const close = css.indexOf("}", open);
  assert.notEqual(close, -1, `app.css 的 \`${selector}\` 规则没有闭合的 }`);
  return css.slice(open + 1, close);
}

/** 把声明块压成「一行、去空白」的可比形式 */
const squeeze = (block: string) => block.replace(/\s+/g, " ").trim();

// ── Bug 1：热键进速览时滑下一条白胶囊 ────────────────────────────────────────

test("Bug1 细线阶段给 body 挂 qb-line-mode，卸载时摘掉", () => {
  must(
    QB,
    /document\.body\.classList\.toggle\(\s*"qb-line-mode",\s*docked && phase === "bar",?\s*\)/,
    "细线（docked && phase==='bar'）必须挂 qb-line-mode，否则 #root 会被形变垫底刷成 --qb-bg",
  );
  must(
    QB,
    /return \(\) => document\.body\.classList\.remove\("qb-line-mode"\);/,
    "卸载 / 相位变化后必须摘掉类名（否则回到完整界面时 #root 一直是透明垫底）",
  );
});

test("Bug1 接管细线时同步挂类，不等 React 的 passive effect", () => {
  const src = read(DOCK);
  const at = src.indexOf("if (asLine) {");
  assert.notEqual(at, -1, "adoptDock 里应有 `if (asLine) {` 分支");
  const end = src.indexOf("scheduleShrink();", at);
  assert.notEqual(end, -1, "adoptDock 的 asLine 分支后面应有 scheduleShrink()");
  const branch = code(src.slice(at, end));
  assert.match(
    branch,
    /document\.body\.classList\.add\("qb-line-mode"\)/,
    "热键入场落到细线的那一刻必须同步加 qb-line-mode（不能只靠 QuickBar 的 effect，会晚一个提交）",
  );
});

test("Bug1 细线阶段 #root 彻底透明，且规则在形变垫底之后、特异性更高", () => {
  const css = read(CSS);
  const block = squeeze(cssBlock(css, "body.qb-mode.qb-line-mode #root"));
  assert.equal(block, "background: transparent;", "细线阶段 #root 必须让成透明");

  // 特异性：新规则要压过 `body.qb-mode.is-morphing #root { background: var(--qb-bg) }`
  assert.match(
    css,
    /body\.qb-mode\.qb-line-mode\.is-morphing #root,\s*body\.qb-mode\.qb-line-mode #root \{/,
    "带 .is-morphing 的选择器（3 个类 + id）必须存在，才能压过 2 个类的形变垫底",
  );
  const base = css.indexOf("body.qb-mode.is-morphing #root");
  const line = css.indexOf("body.qb-mode.qb-line-mode.is-morphing #root");
  assert.ok(base !== -1 && line > base, "这条规则必须排在形变垫底之后（位置也是承重的）");
  assert.match(
    css,
    /body\.qb-mode\.is-morphing #root,[\s\S]{0,120}?\{[\s\S]{0,40}?background: var\(--qb-bg\);/,
    "形变垫底本身不许被删：完整界面 ↔ 速览的形变帧仍依赖它",
  );
});

// ── 入场形变期间不显示抓手线 ────────────────────────────────────────────────

test("入场形变期间不显示抓手线（只隐藏线，不动那一格的布局）", () => {
  const css = read(CSS);
  const block = squeeze(cssBlock(css, "body.qb-mode.is-morphing .qb-grip-bar"));
  assert.equal(block, "opacity: 0;", "形变期间抓手线必须隐藏（用户要求：动画里不该看到它）");
  const grip = squeeze(cssBlock(css, ".qb-grip"));
  assert.match(grip, /height: 12px;/, "只隐藏线、不动 .qb-grip 的 12px 布局格，否则落位时文字会跳");
});

// ── 兜底视觉：收起态外壳不许被窗口拉长 ──────────────────────────────────────

test("收起态外壳有高度上限，且与 hook 里的常量一致", () => {
  const css = read(CSS);
  const dock = read(DOCK);
  const hint = /export const DOCK_HEIGHT_HINT = (\d+);/.exec(dock);
  const bar = /export const DOCK_HEIGHT_BAR = (\d+);/.exec(dock);
  assert.ok(hint && bar, "useQuickbarDock.ts 里应有 DOCK_HEIGHT_HINT / DOCK_HEIGHT_BAR");

  const hintBlock = squeeze(cssBlock(css, '.qb-frame[data-dock-phase="hint"]:not([data-anim="true"])'));
  const barBlock = squeeze(cssBlock(css, '.qb-frame[data-dock-phase="bar"]:not([data-anim="true"])'));
  assert.equal(hintBlock, `max-height: ${hint![1]}px;`, "提示条外壳的高度上限要与 DOCK_HEIGHT_HINT 一致");
  assert.equal(barBlock, `max-height: ${bar![1]}px;`, "细线外壳的高度上限要与 DOCK_HEIGHT_BAR 一致");
  // 动画帧不能夹：animateHeight 逐帧写高度，夹一刀会把内容从底部裁掉
  assert.match(
    css,
    /:not\(\[data-anim="true"\]\)/,
    '两条 max-height 都必须挂 :not([data-anim="true"])',
  );
});

// ── Bug 3：关闭按钮不再是红色 ────────────────────────────────────────────────

test("Bug3 速览关闭按钮 hover 与主界面关闭同口径（var(--error)）", () => {
  const css = read(CSS);
  const qb = squeeze(cssBlock(css, ".qb-btn-close:hover"));
  const main = squeeze(cssBlock(css, ".titlebar-controls .tc-close:hover"));
  assert.equal(qb, main, "速览关闭按钮的 hover 必须与主界面逐字一致（用户：应该和主页面的关闭一样）");
  assert.match(qb, /var\(--error\)/, "配色走 --error 令牌，不要硬编码");
  mustNot(CSS, /#ef4444/i, "app.css 里不该再出现硬编码的红色关闭按钮");
});
