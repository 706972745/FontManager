import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * LB-08（2026-11-30）：收起字重时下一张卡片 / 下一行跳动。
 *
 * 根因：纵向间距（`margin-top` / `padding-top` / `border-top`）和 `height: 0 ↔ auto`
 * 的动画写在**同一个节点**上 —— `height` 只动画内容高度，`padding` + `border` 始终有
 * 最小占位、`margin` 完全不参与高度动画；AnimatePresence 卸载那一帧这些残余间距瞬间
 * 消失，下一张卡 / 下一行就跳。
 *
 * 修法：外层只做 mounting / height / opacity / overflow（裁剪层），内层 wrapper 只负责
 * 纵向 spacing。本文件把「两层职责不许再合回去」钉成源码契约。
 */

const FACES = "src/components/FaceListExpansion.tsx";
const FAMILY_CARD = "src/components/FamilyCard.tsx";
const QUICKBAR = "src/components/QuickBar.tsx";
const APP_CSS = "src/app.css";
const HELPERS = "src/lib/faceListExpansion.ts";

const read = (path: string): string => readFileSync(path, "utf8");
const readLines = (path: string): string[] => read(path).split(/\r?\n/);

/** 去掉注释：注释里会写「height: 0 → auto」这种说明，不能当代码算 */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

/** CSS 规则块（同选择器可能有多条），保留选择器行与结尾 `}` */
function ruleBlocks(css: string[], selector: string, where: string): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < css.length; i++) {
    if (css[i].trim() !== `${selector} {`) continue;
    const body: string[] = [];
    for (let j = i; j < css.length; j++) {
      body.push(css[j].trim());
      if (css[j].trim() === "}") break;
    }
    assert.equal(body[body.length - 1], "}", `${where}：${selector} 规则没有闭合的 }`);
    out.push(body);
  }
  assert.ok(out.length > 0, `${where}：app.css 里找不到 ${selector} 规则块`);
  return out;
}

/** 只留真正的声明行（以 ; 收尾、且不是注释） */
function declarations(body: string[]): string[] {
  return body
    .map((l) => l.trim())
    .filter((l) => l.endsWith(";") && !l.startsWith("/*") && !l.startsWith("*"));
}

function valueOf(body: string[], prop: string): string | undefined {
  const line = declarations(body).find((l) => l.startsWith(`${prop}:`));
  return line?.slice(prop.length + 1).replace(/;$/, "").trim();
}

const SPACING_PROPS = ["margin-top", "padding-top", "border-top"];

test("a. FaceListExpansion：外层 motion.div 内固定渲染 innerClassName wrapper", () => {
  const src = read(FACES);
  const start = src.indexOf("<motion.div");
  assert.notEqual(start, -1, "FaceListExpansion：找不到外层 motion.div");

  const tagEnd = src.indexOf(">", start);
  const wrapper = "<div className={innerClassName}>";
  const innerAt = src.indexOf(wrapper, tagEnd);
  assert.notEqual(
    innerAt,
    -1,
    "FaceListExpansion：外层 motion.div 里没有 <div className={innerClassName}>（纵向间距没有落点）",
  );

  const closeAt = src.indexOf("</motion.div>", tagEnd);
  assert.ok(innerAt < closeAt, "FaceListExpansion：innerClassName wrapper 跑到了 motion.div 外面");

  // 内层必须原样包住 children，且只有这一个 wrapper（多一层会变成另一段可动画的盒子）
  const wrapperHtml = src.slice(innerAt, src.indexOf("</div>", innerAt) + "</div>".length);
  assert.ok(wrapperHtml.includes("{children}"), "FaceListExpansion：innerClassName wrapper 没包住 children");
  assert.equal(
    src.split(wrapper).length - 1,
    1,
    "FaceListExpansion：innerClassName wrapper 出现了不止一次（应固定一层）",
  );
});

test("b. FamilyCard / QuickBar 分别把内层类名传进 FaceListExpansion", () => {
  for (const [file, outer, inner, label] of [
    [FAMILY_CARD, "card-styles", "card-styles-inner", "FamilyCard"],
    [QUICKBAR, "qb-faces", "qb-faces-inner", "QuickBar"],
  ] as const) {
    const ls = readLines(file);
    const at = ls.findIndex((l) => l.includes("<FaceListExpansion"));
    assert.notEqual(at, -1, `${label}：没有使用 <FaceListExpansion`);
    // 开标签按「单独一行 >」收尾 —— 属性表达式里可能自带 >（如 `a && b > 0`）
    const end = ls.findIndex((l, i) => i > at && l.trim() === ">");
    assert.notEqual(end, -1, `${label}：FaceListExpansion 的开标签没有收尾的单独一行 ">"`);
    const block = ls.slice(at, end + 1).join("\n");

    assert.ok(block.includes(`className="${outer}"`), `${label}：外层类名不是 ${outer}`);
    assert.ok(block.includes(`innerClassName="${inner}"`), `${label}：内层类名不是 ${inner}`);
  }
});

test("c. .card-styles 两条规则块都不再有纵向 spacing，间距只在 -inner", () => {
  const css = readLines(APP_CSS);
  const blocks = ruleBlocks(css, ".card-styles", "完整界面字重区");
  assert.equal(blocks.length, 2, `.card-styles 应为 2 条规则块（前段裁剪 + 后段缩进），实际 ${blocks.length}`);

  for (const [i, body] of blocks.entries()) {
    for (const prop of SPACING_PROPS) {
      assert.equal(
        valueOf(body, prop),
        undefined,
        `.card-styles 第 ${i + 1} 条规则块仍有 ${prop}（它会留在 height 动画节点上，收起时下一张卡会跳）`,
      );
    }
  }

  // 外层合并后的职责：裁剪 + 左缩进（跨两条规则块取值）
  const outerText = blocks.flat();
  assert.equal(valueOf(outerText, "overflow"), "hidden", ".card-styles：外层必须有 overflow: hidden");
  assert.equal(valueOf(outerText, "margin-left"), "22px", ".card-styles：外层左缩进应为 22px");

  const inner = ruleBlocks(css, ".card-styles-inner", "完整界面字重区内层")[0];
  assert.equal(valueOf(inner, "margin-top"), "10px", ".card-styles-inner：margin-top 应为 10px");
  assert.equal(
    valueOf(inner, "border-top"),
    "1px solid var(--ui-line)",
    ".card-styles-inner：border-top 应为 1px solid var(--ui-line)",
  );
  assert.equal(valueOf(inner, "padding-top"), "6px", ".card-styles-inner：padding-top 应为 6px");
});

test("d. .qb-faces 只做裁剪层，纵向 spacing 只在 .qb-faces-inner", () => {
  const css = readLines(APP_CSS);
  const blocks = ruleBlocks(css, ".qb-faces", "速览字重区");
  for (const [i, body] of blocks.entries()) {
    for (const prop of SPACING_PROPS) {
      assert.equal(
        valueOf(body, prop),
        undefined,
        `.qb-faces 第 ${i + 1} 条规则块仍有 ${prop}（收起时下一行会跳）`,
      );
    }
    // display/flex/gap 也属于内层排版职责，留在外层会让裁剪层自己变成一个 flex 容器
    for (const prop of ["display", "flex-direction", "gap"]) {
      assert.equal(
        valueOf(body, prop),
        undefined,
        `.qb-faces 第 ${i + 1} 条规则块仍有 ${prop}（应挪到 .qb-faces-inner）`,
      );
    }
  }

  const outerText = blocks.flat();
  assert.equal(valueOf(outerText, "overflow"), "hidden", ".qb-faces：必须保留 overflow: hidden（裁剪）");
  assert.equal(valueOf(outerText, "grid-column"), "3 / -1", ".qb-faces：宽档应仍从第 3 列铺到底");
  assert.equal(valueOf(outerText, "grid-row"), "2", ".qb-faces：应仍在网格第 2 行");
  assert.equal(
    blocks.some((b) => valueOf(b, "grid-column") === "2 / -1"),
    true,
    ".qb-faces：≤400 窄档的 grid-column: 2 / -1 被删了",
  );

  const inner = ruleBlocks(css, ".qb-faces-inner", "速览字重区内层")[0];
  assert.equal(valueOf(inner, "display"), "flex", ".qb-faces-inner：display 应为 flex");
  assert.equal(valueOf(inner, "flex-direction"), "column", ".qb-faces-inner：flex-direction 应为 column");
  assert.equal(valueOf(inner, "gap"), "1px", ".qb-faces-inner：gap 应为 1px");
  assert.equal(valueOf(inner, "margin-top"), "8px", ".qb-faces-inner：margin-top 应为 8px");
  assert.equal(valueOf(inner, "padding-top"), "5px", ".qb-faces-inner：padding-top 应为 5px");
  assert.equal(
    valueOf(inner, "border-top"),
    "1px solid var(--qb-hair)",
    ".qb-faces-inner：border-top 应为 1px solid var(--qb-hair)",
  );
});

test("e. height 0 / auto 只出现在共享常量里，组件不再复制一份", () => {
  const helperCode = stripComments(read(HELPERS));
  assert.ok(helperCode.includes("height: 0"), "faceListExpansion：共享常量里应有 height: 0");
  assert.ok(helperCode.includes('height: "auto"'), 'faceListExpansion：共享常量里应有 height: "auto"');

  for (const file of [FACES, FAMILY_CARD, QUICKBAR]) {
    const code = stripComments(read(file));
    for (const bad of ["height: 0", 'height: "auto"', "height:\"auto\"", "height:0"]) {
      assert.equal(
        code.includes(bad),
        false,
        `${file}：代码里又写了一份 ${bad}（height 动画只能来自 lib/faceListExpansion）`,
      );
    }
  }
});
