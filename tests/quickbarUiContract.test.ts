import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * 速览 / 完整界面「展开字重」这一组 UI 契约。
 *
 * 全部走**源码逐行/逐块**读取，不用跨行宽正则：
 * 这里要锁的是「两处用同一份 motion 参数」「最后一列够宽」「固定分组 chip 是中性色」，
 * 一旦有人把某处改回手写字面量，断言必须指出**是哪个字段**漂了。
 */

const QUICKBAR = "src/components/QuickBar.tsx";
const FAMILY_CARD = "src/components/FamilyCard.tsx";
const FACES = "src/components/FaceListExpansion.tsx";
const APP_CSS = "src/app.css";
const HELPER = "../lib/faceListExpansion";

const readLines = (path: string): string[] => readFileSync(path, "utf8").split(/\r?\n/);

/**
 * 取 `marker` 所在行起、到 JSX 开标签收尾（单独一行的 `>`）为止的整块。
 * 用于看一个 motion.div 上实际写了哪些 prop —— 比整文件正则精确得多。
 */
function tagBlock(ls: string[], marker: string, where: string): string[] {
  const at = ls.findIndex((l) => l.includes(marker));
  assert.notEqual(at, -1, `${where}：源码里找不到 ${marker}`);
  for (let i = at; i < ls.length; i++) {
    if (ls[i].trim() === ">") return ls.slice(at, i + 1);
  }
  assert.fail(`${where}：从 ${marker} 往下找不到开标签收尾的单独一行 ">"`);
}

/** 取 `/** 从某模块 import 的整条语句 *\/`（支持跨行） */
function importStatement(ls: string[], modulePath: string, where: string): string {
  const end = ls.findIndex((l) => l.includes(`from "${modulePath}"`));
  assert.notEqual(end, -1, `${where}：没有从 ${modulePath} 导入（展开动画没走共享配置）`);
  let start = end;
  while (start > 0 && !ls[start].trimStart().startsWith("import")) start--;
  assert.ok(
    ls[start].trimStart().startsWith("import"),
    `${where}：${modulePath} 的 import 语句找不到开头`,
  );
  return ls.slice(start, end + 1).join("\n");
}

/** CSS 里第 n 个（从 0 起）`selector {` 规则块，含选择器行与闭合 `}` */
function cssRule(css: string[], selector: string, n: number, where: string): { start: number; body: string[] } {
  const starts: number[] = [];
  for (let i = 0; i < css.length; i++) {
    if (css[i].trim() === `${selector} {`) starts.push(i);
  }
  assert.ok(
    starts.length > n,
    `${where}：${selector} 规则只有 ${starts.length} 个，取不到第 ${n + 1} 个`,
  );
  const start = starts[n];
  const body: string[] = [];
  for (let i = start; i < css.length; i++) {
    body.push(css[i]);
    if (css[i].trim() === "}") break;
  }
  assert.equal(body[body.length - 1].trim(), "}", `${where}：${selector} 规则没有闭合的 }`);
  return { start, body };
}

/** 按顶层空格切 grid-template-columns 的值（`minmax(0, 1fr)` 内的空格不能切） */
function splitColumns(value: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of value) {
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (/\s/.test(ch) && depth === 0) {
      if (cur) out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function gridColumns(ls: string[], ruleBody: string[], where: string): string[] {
  const decl = ruleBody.find((l) => l.trim().startsWith("grid-template-columns:"));
  assert.ok(decl, `${where}：规则里没有 grid-template-columns（测的是列宽契约）`);
  const raw = decl.trim().slice("grid-template-columns:".length).replace(/;$/, "").trim();
  return splitColumns(raw);
}

/**
 * 「展开字重」只有一处实现：`FaceListExpansion`。
 *
 * 2026-11-30（LB-08）起，纵向间距从做 height 动画的外层挪进内层 wrapper，
 * 两个调用点不再各写一份 motion.div —— 所以断言也改成「两处都用组件 +
 * 共享常量只在组件里用」，而不是「两处的 motion.div 上写了哪些 prop」。
 */
test("展开字重两处都走 FaceListExpansion，共享 motion 常量只在那一处使用", () => {
  for (const [file, className, innerClassName, label] of [
    [QUICKBAR, "qb-faces", "qb-faces-inner", "QuickBar 的 .qb-faces"],
    [FAMILY_CARD, "card-styles", "card-styles-inner", "FamilyCard 的 .card-styles"],
  ] as const) {
    const ls = readLines(file);
    assert.ok(
      !ls.some((l) => l.includes(`from "${HELPER}"`)),
      `${label}：仍直接 import 共享 motion 常量（只允许 FaceListExpansion.tsx 使用）`,
    );

    const block = tagBlock(ls, "<FaceListExpansion", label).join("\n");
    assert.ok(
      block.includes(`className="${className}"`),
      `${label}：FaceListExpansion 没拿到外层类名 ${className}（裁剪层丢了 → 展开时字重行会溢出行外）`,
    );
    assert.ok(
      block.includes(`innerClassName="${innerClassName}"`),
      `${label}：FaceListExpansion 没拿到内层类名 ${innerClassName}（纵向间距无处落）`,
    );
    assert.ok(
      block.includes("open={expanded"),
      `${label}：FaceListExpansion 的 open 没接 expanded（展开态不生效）`,
    );
    assert.ok(
      block.includes("noMotion={noMotion}"),
      `${label}：FaceListExpansion 的 noMotion 没接本地判定（减少动效会失效）`,
    );
    // 反证：组件调用处不许再夹带 height / 曲线字面量（那些只属于共享常量）
    for (const bad of ['height: "auto"', "height: 0", "springSoft", "springSnappy"]) {
      assert.ok(
        !block.includes(bad),
        `${label}：FaceListExpansion 调用处又手写了 ${bad}（必须只走共享常量）`,
      );
    }
  }

  // 唯一实现处：四个共享常量全部来自 faceListExpansion，并且真的挂在 motion.div 上
  const impl = readLines(FACES);
  const imported = importStatement(impl, HELPER, "FaceListExpansion");
  for (const name of [
    "faceListExpandInitial",
    "faceListExpandAnimate",
    "faceListExpandExit",
    "faceListExpandTransition",
  ]) {
    assert.ok(imported.includes(name), `FaceListExpansion：import 里缺 ${name}（必须用共享配置）`);
  }
  const motionBlock = tagBlock(impl, "<motion.div", "FaceListExpansion 的外层").join("\n");
  for (const prop of [
    "initial={faceListExpandInitial}",
    "animate={faceListExpandAnimate}",
    "exit={faceListExpandExit}",
    "transition={faceListExpandTransition(noMotion)}",
  ]) {
    assert.ok(motionBlock.includes(prop), `FaceListExpansion 外层：缺 ${prop}`);
  }
});

test("速览 QuickFaceRow 与完整界面 FacePreview 同参：animate + index", () => {
  const qb = readLines(QUICKBAR);
  const faceLine = tagBlock(qb, "<FaceLine", "QuickFaceRow → FaceLine").join("\n");
  assert.ok(
    /^\s*animate\s*$/m.test(faceLine),
    "QuickFaceRow → FaceLine：缺 animate（展开时字重行不做入场 = 与主界面不同参）",
  );
  assert.ok(
    faceLine.includes("index={index}"),
    "QuickFaceRow → FaceLine：缺 index={index}（错峰顺序与主界面不同参）",
  );

  // QuickFaceRow 的 index 由 map 传进来，不能靠默认值 0
  const mapBlock = tagBlock(qb, "visibleFaces.map((face, i) =>", "速览展开字重的 map").join("\n");
  assert.ok(
    mapBlock.includes("index={i}"),
    "速览展开字重的 map：没有把 index={i} 传给 QuickFaceRow（所有行会同时入场）",
  );

  // 参照系：主界面 FacePreview 本身就是 animate + index，两处必须一致
  const card = readLines(FAMILY_CARD);
  const preview = tagBlock(card, "<FaceLine", "FamilyCard → FaceLine").join("\n");
  assert.ok(/^\s*animate\s*$/m.test(preview), "FamilyCard → FaceLine：参照系自己也缺 animate");
  assert.ok(preview.includes("index={index}"), "FamilyCard → FaceLine：参照系自己也缺 index={index}");
});

test(".qb-item 宽/窄两套网格的最后一列都是 48px，展开列至少 48px 宽", () => {
  const css = readLines(APP_CSS);

  const wide = cssRule(css, ".qb-item", 0, "宽屏");
  const wideCols = gridColumns(css, wide.body, "宽屏 .qb-item");
  assert.equal(wideCols.length, 6, `宽屏 .qb-item：应为 6 列，实际 ${wideCols.length} 列`);
  assert.equal(
    wideCols[wideCols.length - 1],
    "48px",
    `宽屏 .qb-item：最后一列（展开计数）为 ${wideCols[wideCols.length - 1]}，应为 48px`,
  );

  const narrow = cssRule(css, ".qb-item", 1, "窄屏");
  // 窄屏那条必须在 ≤400 的媒体查询里，否则量的不是窄档
  const before = css.slice(Math.max(0, narrow.start - 6), narrow.start).join("\n");
  assert.ok(
    before.includes("@media (max-width: 400px)"),
    "窄屏 .qb-item：第 2 条规则不在 @media (max-width: 400px) 里（测错了块）",
  );
  const narrowCols = gridColumns(css, narrow.body, "窄屏 .qb-item");
  assert.equal(narrowCols.length, 5, `窄屏 .qb-item：应为 5 列，实际 ${narrowCols.length} 列`);
  assert.equal(
    narrowCols[narrowCols.length - 1],
    "48px",
    `窄屏 .qb-item：最后一列（展开计数）为 ${narrowCols[narrowCols.length - 1]}，应为 48px`,
  );

  const expand = cssRule(css, ".qb-item-expand", 0, "展开按钮");
  const minWidthLine = expand.body.find((l) => l.trim().startsWith("min-width:"));
  assert.ok(minWidthLine, ".qb-item-expand：缺 min-width（箭头 + 20/20 会挤出列外压住星标）");
  const px = Number(/min-width:\s*([\d.]+)px/.exec(minWidthLine)?.[1]);
  assert.ok(Number.isFinite(px), `.qb-item-expand：min-width 不是 px 值（${minWidthLine.trim()}）`);
  assert.ok(px >= 48, `.qb-item-expand：min-width 为 ${px}px，应 ≥ 48px（放不下箭头 + 20/20）`);
});

test("分组坞固定分组 chip 用中性色，不再借强调色", () => {
  const css = readLines(APP_CSS);
  const rule = cssRule(css, ".tag-dock-filter.coll-filter", 0, "分组坞固定分组 chip");
  const body = rule.body.join("\n");
  assert.ok(
    body.includes("--tc: var(--text-tertiary)"),
    ".tag-dock-filter.coll-filter：--tc 不是 var(--text-tertiary)（应与 .tag-c-none 同中性色）",
  );
  assert.ok(
    !body.includes("var(--ui-accent)"),
    ".tag-dock-filter.coll-filter：仍在使用 var(--ui-accent)（会显示成蓝色）",
  );
});
