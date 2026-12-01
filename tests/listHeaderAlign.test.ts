/**
 * L-08：列表表头与数据列对齐（2.9.0）。
 *
 * 缺陷：`.list-row` 的「格式 / 大小 / 状态」三列都是右对齐，表头却沿用默认左对齐，
 * 实机偏差约 60px（「格式」列明明只有三个字母，却贴着左缘）。
 *
 * 修法：只给表头补对齐方式（列宽本来就一致，不动 grid-template-columns）。
 * 这里同时钉住「行侧仍是右对齐」—— 表头单方面改左就会重新错位。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

const CSS = "src/app.css";

/** 取某条规则的选择器块（从选择器到匹配的右花括号） */
function rule(selector: string): string {
  const css = read(CSS);
  const at = css.indexOf(selector);
  assert.ok(at >= 0, `app.css 里找不到 ${selector}`);
  const open = css.indexOf("{", at);
  const close = css.indexOf("}", open);
  assert.ok(open > 0 && close > open, `${selector} 的规则块不完整`);
  return css.slice(open + 1, close);
}

test("表头三列右对齐（格式 / 大小 / 样式数）", () => {
  assert.match(
    read(CSS),
    /\.list-header \.col-styles,\s*\.list-header \.col-format,\s*\.list-header \.col-size \{\s*text-align: right;\s*\}/,
    "表头这三列必须显式右对齐",
  );
});

test("表头「已启用」列靠右（列里放的是开关，不是文字左对齐）", () => {
  const block = rule(".list-header .col-status");
  assert.match(block, /display: flex;/, "用 flex 排");
  assert.match(block, /justify-content: flex-end;/, "内容靠右，与行内开关同侧");
});

test("行侧仍是右对齐（表头单方面改动就会重新错位）", () => {
  assert.match(
    read(CSS),
    /\.list-row \.col-styles,\s*\.list-row \.col-size,\s*\.list-row \.col-format \{[^}]*text-align: right;/,
    "行侧三列右对齐",
  );
});

test("列宽与内边距没有被动过（只补对齐，不重新排版）", () => {
  const css = read(CSS);
  // 注意：文件里还有一个同名 `.list-header`（网格视图的表头，列宽是 1fr 56px …），
  // 所以要连列宽一起匹配，才能锁定列表视图那一条。
  assert.match(css, /\.list-header \{\s*grid-template-columns: minmax\(0, 1fr\) 64px 96px 120px 64px;/, "表头列宽");
  assert.match(css, /\.list-row \{\s*grid-template-columns: minmax\(0, 1fr\) 64px 96px 120px 64px;/, "行侧列宽必须与表头逐字相同");
  assert.match(css, /\.list-header \{\s*grid-template-columns: minmax\(0, 1fr\) 64px 96px 120px 64px;[\s\S]{0,120}?padding: 12px 24px;/, "表头内边距保持原样");
  assert.match(css, /\.list-row \{\s*grid-template-columns: minmax\(0, 1fr\) 64px 96px 120px 64px;[\s\S]{0,120}?padding: 0 24px;/, "行侧左右内边距与表头一致（24px）");
});

test("本轮 app.css 的改动不碰速览圆角令牌", () => {
  // LB-08 的硬约束：app.css 只加列表表头对齐，diff 里不得出现 qb-radius
  const css = read(CSS);
  const at = css.indexOf("表头与数据列必须同侧对齐");
  assert.ok(at >= 0, "找不到本轮新增的对齐注释");
  const block = css.slice(at, css.indexOf("}", css.indexOf(".list-header .col-status")) + 1);
  assert.equal(/qb-radius/.test(block), false, "新增规则里不得出现 qb-radius");
});
