/**
 * L-10 / X-010：列表视图的 Space 必须和卡片视图一致（2.9.0）。
 *
 * 缺陷：`ListRow` 的 onKeyDown 里把 Space 吃成「选中该行」并 `stopPropagation`，
 * 于是同一个键在两种视图里干两件事 —— 卡片视图按 Space 启停字体，列表里按 Space
 * 只换选中，字体纹丝不动（用户以为开关坏了）。
 *
 * 修法：行内只在**挑字模式**（对比选列）下消费 Space，其余放行给 App 的全局分支
 * （那里 `spaceTakenByTarget` 排除了按钮 / 链接 / 表单控件，`div[role=button]` 的行
 * 不在排除之列 —— 所以行可以让位，这条约束是修复成立的前提，在这里一并钉住）。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const LIST = "src/components/FontList.tsx";
const APP = "src/App.tsx";

/** 取 ListRow 的 onKeyDown 整段（到 onContextMenu 为止），断言只在这个范围内量 */
function listRowKeyBlock(): string {
  const src = code(read(LIST));
  const at = src.indexOf("onKeyDown={(e) => {");
  assert.ok(at >= 0, "ListRow 找不到 onKeyDown");
  const end = src.indexOf("onContextMenu=", at);
  assert.ok(end > at, "ListRow 的 onKeyDown 之后应有 onContextMenu");
  return src.slice(at, end);
}

test("行内 Space 只在挑字模式消费，其它情况放行给全局", () => {
  const block = listRowKeyBlock();
  assert.match(block, /if \(e\.key !== " "\) return;/, "Space 分支仍在（只改了里面的语义）");
  assert.match(block, /if \(!st\.comparePicking\) return;/, "非挑字模式直接放行 —— 不再吃掉这个键");
  assert.match(block, /st\.togglePick\(fam\.name\);/, "挑字模式仍是加入对比");
});

test("行内不再把 Space 当「选中」用（也不截断冒泡）", () => {
  const block = listRowKeyBlock();
  assert.equal(
    /onSelect\(fam\.name, e\.shiftKey \? "range" : "single"/.test(block),
    false,
    "Space → onSelect 就是「同一个键两种语义」的根源",
  );
  // 放行路径（挑字判定之前）不许有拦截，否则全局 Space 收不到
  const spaceBlock = block.slice(block.indexOf('if (e.key !== " ") return;'));
  const passThrough = spaceBlock.slice(0, spaceBlock.indexOf("if (!st.comparePicking) return;"));
  assert.ok(passThrough.length > 0, "找不到挑字模式判定");
  assert.equal(/preventDefault/.test(passThrough), false, "放行路径不能 preventDefault");
  assert.equal(/stopPropagation/.test(passThrough), false, "放行路径不能 stopPropagation");
  // 拦截只发生在挑字模式确认之后
  assert.match(
    spaceBlock,
    /if \(!st\.comparePicking\) return;\s*e\.preventDefault\(\);\s*e\.stopPropagation\(\);\s*st\.togglePick\(fam\.name\);/,
    "先判挑字模式，确认后才拦截并加入对比",
  );
});

test("Enter 仍是「点一下」（不受本次改动影响）", () => {
  const block = listRowKeyBlock();
  assert.match(block, /if \(e\.key === "Enter"\) \{[\s\S]{0,220}?else handlePick\("single"\);/, "Enter → single");
  assert.match(block, /if \(e\.target !== e\.currentTarget\) return;/, "焦点在内层开关上时按键属于开关");
});

test("全局 Space 分支存在且会翻转启用态（列表行放行后落到这里）", () => {
  const src = code(read(APP));
  assert.match(src, /if \(e\.key === " " && !inField && !spaceTakenByTarget\) \{/, "全局判据");
  assert.match(src, /const spaceTakenByTarget = !!tgt\?\.closest\("button, a\[href\], select, \[contenteditable='true'\]"\);/, "控件让路清单");
  assert.match(src, /void st\.setFamilyActive\(fam\.name, !fam\.active\);/, "翻转启用态");
});

test("列表行是 div[role=button]，不会被 spaceTakenByTarget 判成控件", () => {
  const src = code(read(LIST));
  const row = src.slice(src.indexOf("data-family={fam.name}"), src.indexOf("onClick={(e) => {"));
  assert.ok(row.length > 0, "找不到列表行的根元素属性");
  assert.match(row, /role="button"/, "语义仍是按钮");
  assert.equal(/^<button/m.test(row), false, "但**不是** <button> 元素（是就收不到全局 Space）");
  // 全局那份清单只匹配真正的 button / a[href] / select / contenteditable
  assert.equal(/"button, a\[href\], select/.test(row), false, "行不该给自己挂控件选择器");
});
