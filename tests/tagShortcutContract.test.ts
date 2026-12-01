/**
 * L-03 / X-003：全局 T 键 = 聚焦详情面板的标签输入框（2.9.0）。
 *
 * 缺陷：侧栏标签空态从 2.3.0 起就写着「选中字体后按 T 打标签」，而 App 的全局
 * keydown 里从来没有 T 分支 —— 提示在说谎，用户按了没反应。
 *
 * 修法（改实现、不改文案）：详情面板的标签输入框带 `id="detail-tag-input"`，
 * App 的全局分支在「非输入态 + 无修饰键 + 有选中字族 + 无顶层弹层」时聚焦它；
 * 取不到（样张视图不渲染详情面板）就静默放弃。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const APP = "src/App.tsx";
const DP = "src/components/DetailPanel.tsx";
const LOCALES = ["en", "zh-CN", "zh-TW", "ja", "de", "es", "fr", "pt-BR", "ru"];

/** T 分支整段（从 f 键分支之后到 Delete 分支之前） */
function tKeyBlock(): string {
  const src = code(read(APP));
  const at = src.indexOf('if ((e.key === "t" || e.key === "T")');
  assert.ok(at >= 0, "App 的全局 keydown 里没有 T 分支");
  const end = src.indexOf('if ((e.key === "Delete"', at);
  assert.ok(end > at, "T 分支之后应当直接是 Delete 分支");
  return src.slice(at, end);
}

test("App 有 T 分支：非输入态、无修饰键", () => {
  const block = tKeyBlock();
  assert.match(
    block,
    /if \(\(e\.key === "t" \|\| e\.key === "T"\) && !inField && !e\.ctrlKey && !e\.metaKey && !e\.altKey\)/,
    "T / t，且带修饰键时不生效（Ctrl+T 留给浏览器）",
  );
});

test("T 分支的前置条件：有选中字族、没有顶层弹层", () => {
  const block = tKeyBlock();
  assert.match(block, /if \(st\.compare \|\| st\.settingsOpen \|\| st\.helpOpen \|\| !st\.selectedFamily\) return;/, "弹层下与无选中时不抢键");
  assert.match(block, /const tagInput = document\.getElementById\("detail-tag-input"\);/, "按 id 找标签输入框");
  assert.match(block, /if \(!tagInput\) return;/, "取不到（样张视图无详情面板）静默放弃");
  assert.match(block, /e\.preventDefault\(\);\s*tagInput\.focus\(\);/, "命中才吞键并聚焦");
});

test("T 分支独立成段，不寄生在 F 收藏分支里", () => {
  const block = tKeyBlock();
  assert.equal(/toggleFavorite/.test(block), false, "T 段里不该出现收藏逻辑");
  // F 仍在它自己的分支上（回归护栏）
  assert.match(code(read(APP)), /if \(\(e\.key === "f" \|\| e\.key === "F"\) && !inField && !e\.ctrlKey && !e\.metaKey && !e\.altKey\)/, "F 收藏分支原样");
});

test("详情面板的标签输入框带 detail-tag-input 这个 id（且是标签框、不是备注框）", () => {
  const src = code(read(DP));
  const at = src.indexOf('id="detail-tag-input"');
  assert.ok(at >= 0, "DetailPanel 的标签输入框没有 id");
  const input = src.slice(at, at + 400);
  assert.match(input, /fieldClassName="tag-field"/, "确实是标签输入框（tag-field）");
  assert.match(input, /placeholder=\{t\("tag\.addPlaceholder"\)\}/, "确实是「添加标签」那个框");
  assert.equal(/id="detail-tag-input"[\s\S]{0,200}?placeholder=\{t\("note\.placeholder"\)\}/.test(src), false, "不许挂到备注框上");
});

test("提示文案没被改（改的是实现，不是让提示闭嘴）", () => {
  for (const loc of LOCALES) {
    const dict = JSON.parse(read(`src/locales/${loc}.json`)) as Record<string, string>;
    assert.equal(typeof dict["tag.emptyHint"], "string", `${loc} 缺 tag.emptyHint`);
    if (loc === "en" || loc === "zh-CN" || loc === "zh-TW") {
      assert.ok(/[Tt]/.test(dict["tag.emptyHint"]), `${loc} 的标签空态提示应仍提到 T 键`);
    }
  }
  assert.match(read("src/locales/en.json"), /press T to tag it/, "英文提示仍宣称 press T");
  assert.match(read("src/locales/zh-CN.json"), /按 T 打标签/, "中文提示仍宣称按 T");
});

test("侧栏空态用的是这个键（提示与实现同源）", () => {
  assert.match(code(read("src/components/TagDock.tsx")), /\{t\("tag\.emptyHint"\)\}/, "TagDock 空态渲染 tag.emptyHint");
});
