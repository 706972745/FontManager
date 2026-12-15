import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Issue #2：导览卡片底部按钮被挤成一字一行。
 *
 * 根因：导览涨到 19 步后，19 颗圆点（19×5 + 18×4 = 167px）+ 按钮组（约 161px）
 * 放不进卡片 302px 的内宽。`.tour-dots` / `.tour-nav` / 按钮都是默认 `flex-shrink: 1`，
 * 浏览器优先压缩按钮 —— 中文按钮的 min-content 只有 1 个字宽，于是「跳过」「下一步」
 * 变成竖排、箭头错位。
 *
 * 修法（钉成源码契约）：
 * - 圆点组独占剩余宽度、允许折行、缩到 4px + 3px 间距（19 颗 = 130px，单行放得下）；
 * - 按钮组与按钮文字不准收缩、不准换行；按钮内容居中。
 */

const CSS = readFileSync("src/app.css", "utf8");

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** 同名选择器可能有多条规则（后面的覆盖块），返回全部声明体 */
function ruleBodies(selector: string): string[] {
  const css = stripComments(CSS);
  const out: string[] = [];
  const re = new RegExp(`(?:^|\\n)${selector.replaceAll(".", "\\.")}\\s*\\{([^}]*)\\}`, "g");
  for (const m of css.matchAll(re)) out.push(m[1]);
  return out;
}

function hasDecl(selector: string, decl: RegExp, where: string): void {
  const bodies = ruleBodies(selector);
  assert.ok(bodies.length > 0, `${where}：app.css 里找不到 ${selector} 规则`);
  assert.ok(
    bodies.some((b) => decl.test(b)),
    `${where}：${selector} 缺少 ${decl}（Issue #2 回归：导览底部按钮会被挤成一字一行）`,
  );
}

test("导览底部：圆点组可压缩可折行，按钮组与文字不缩不换行（Issue #2）", () => {
  hasDecl(".tour-dots", /flex-wrap\s*:\s*wrap\s*;/, "圆点放不下时必须折行而不是挤压按钮");
  hasDecl(".tour-dots", /min-width\s*:\s*0\s*;/, "圆点组要能缩到剩余宽度");
  hasDecl(".tour-dots", /flex\s*:\s*1\s+1\s+0\s*;/, "圆点组占剩余宽度、可收缩");
  hasDecl(".tour-dot", /width\s*:\s*4px\s*;/, "圆点缩到 4px，19 颗单行放得下");
  hasDecl(".tour-dot", /height\s*:\s*4px\s*;/, "圆点缩到 4px，19 颗单行放得下");
  hasDecl(".tour-nav", /flex-shrink\s*:\s*0\s*;/, "按钮组整体不收缩");
  hasDecl(".tour-skip", /white-space\s*:\s*nowrap\s*;/, "「跳过」不许换行");
  hasDecl(".tour-skip", /flex-shrink\s*:\s*0\s*;/, "「跳过」不收缩");
  hasDecl(".tour-btn", /white-space\s*:\s*nowrap\s*;/, "「上一步/下一步」不许换行");
  hasDecl(".tour-btn", /flex-shrink\s*:\s*0\s*;/, "按钮不收缩");
  hasDecl(".tour-btn", /justify-content\s*:\s*center\s*;/, "按钮图标与文字居中");
});
