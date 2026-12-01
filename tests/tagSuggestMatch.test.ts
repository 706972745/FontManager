/**
 * L-05 / X-005：标签搜索建议同时匹配内部 id 与本地化显示名（2.9.0）。
 *
 * 缺陷：`SearchSuggest` 拿**内部 id**（`cn:song`）做匹配、却用**显示名**（「宋体」）渲染，
 * 中文界面里搜「宋体」一条标签都搜不到，用户看到的字和能搜的字是两套。
 *
 * 修法：抽出 `tagSuggestHit(raw, label, q)`，id 与显示名任一命中即算。
 * 纯逻辑没法在这里 import（SearchSuggest 是 .tsx，`node --test` 不转 JSX），
 * 所以断言它的函数体（两侧都参与、都小写、空格串已在调用侧 lower 过），
 * 并顺手钉住「显示名确实来自 tagLabel」这条依赖。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const SS = "src/components/SearchSuggest.tsx";
const TL = "src/lib/tagLabels.ts";

function hitFn(): string {
  const src = code(read(SS));
  const at = src.indexOf("export function tagSuggestHit(");
  assert.ok(at >= 0, "SearchSuggest 里找不到导出的 tagSuggestHit");
  const end = src.indexOf("}", src.indexOf("return", at));
  return src.slice(at, end + 1);
}

test("匹配函数把内部 id 与显示名都算进「haystack」", () => {
  const fn = hitFn();
  assert.match(fn, /export function tagSuggestHit\(raw: string, label: string, q: string\): boolean/, "签名带三个入参");
  assert.match(fn, /return raw\.toLowerCase\(\)\.includes\(q\) \|\| label\.toLowerCase\(\)\.includes\(q\);/, "id 或显示名 任一命中");
});

test("标签建议的循环走的是这个函数，而不是只比 id", () => {
  const src = code(read(SS));
  assert.match(src, /if \(!tagSuggestHit\(tag, tagLabel\(tag, t\), q\)\) continue;/, "两个口径一起传进去");
  assert.equal(
    /if \(!tag\.toLowerCase\(\)\.includes\(q\)\) continue;/.test(src),
    false,
    "只比内部 id 的老判据必须消失",
  );
});

test("显示名来自 tagLabel（否则「宋体」这一侧拿不到本地化文案）", () => {
  assert.match(code(read(SS)), /import \{ tagLabel \} from "\.\.\/lib\/tagLabels";/, "tagLabel 已导入");
  assert.match(read(TL), /export function tagLabel\(/, "tagLabel 是导出函数");
  // cn:song 的中文名必须是「宋体」—— 这正是缺陷复现时用户会打的字
  const dict = JSON.parse(read("src/locales/zh-CN.json")) as Record<string, string>;
  assert.match(read(TL), /"cn:song": "tagl\.cn\.song"/, "cn:song 映射到 tagl.cn.song");
  assert.equal(dict["tagl.cn.song"], "宋体", "中文显示名");
});

test("建议项的渲染仍用显示名、点击值仍用内部 id（两套值没有混用）", () => {
  const src = code(read(SS));
  assert.match(src, /out\.push\(\{ kind: "tag", key: `tag:\$\{tag\}`, label: tagLabel\(tag, t\), meta: String\(count\) \}\);/, "key 用 id、label 用显示名");
});

test("只改标签这一类：分组 / 快照 / 插件 / 字体的匹配口径未动", () => {
  const src = code(read(SS));
  assert.match(src, /if \(!name\.toLowerCase\(\)\.includes\(q\)\) continue;/, "分组仍按名字（名字就是显示名）");
  assert.match(src, /if \(!snap\.name\.toLowerCase\(\)\.includes\(q\)\) continue;/, "快照同理");
  assert.match(src, /const hay = `\$\{p\.name\}/, "插件 haystack 仍以名字开头");
  assert.match(src, /\$\{p\.id\}/, "插件 id 仍参与匹配");
  assert.match(src, /\$\{p\.summary \?\? ""\}/, "插件简介仍参与匹配");
});
