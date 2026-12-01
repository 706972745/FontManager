/**
 * B-027 / F1：速览字号下限 24px（2.9.0）。
 *
 * 缺陷：速览滑条 `min={0}`，档位夹取按**当前 viewMode** —— 从样张（允许 8px）进速览，
 * 速览那行预览字可以拖到 8px，几乎不可读。
 *
 * 修法：速览自己的读数 / 滑条 / 填充比例一律走 `Math.max(MIN_PREVIEW_SIZE_INDEX, sizeIndex)`
 * 这个派生的下界值，不去改 store 的夹取口径（那会把样张的 8px 档一起弄坏）。
 *
 * 这里既断言接线（源码契约），也用从 store 源码里读出来的真值算一遍下限：
 * 「SIZES[3] 必须等于 24」这条如果哪天被人改了阶梯，这里立刻红。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const QB = "src/components/QuickBar.tsx";
const STORE = "src/state/fontStore.ts";

/** 从 store 源码里取档位阶梯与卡片档下限下标（不 import store：它拖着 react / tauri IPC） */
function sizeLadder(): { sizes: number[]; minIndex: number } {
  const src = read(STORE);
  const list = src.match(/export const SIZES = \[([^\]]+)\] as const;/);
  assert.ok(list, "fontStore 里找不到 SIZES 阶梯");
  const min = src.match(/export const MIN_PREVIEW_SIZE_INDEX = (\d+);/);
  assert.ok(min, "fontStore 里找不到 MIN_PREVIEW_SIZE_INDEX");
  return {
    sizes: list[1].split(",").map((s) => Number(s.trim())),
    minIndex: Number(min[1]),
  };
}

test("卡片档下限就是 24px（速览复用的就是这一档）", () => {
  const { sizes, minIndex } = sizeLadder();
  assert.equal(sizes[minIndex], 24, `MIN_PREVIEW_SIZE_INDEX=${minIndex} 应指向 24px`);
});

test("速览把字号夹到下限：从 8px 档进来读到的是 24px", () => {
  const { sizes, minIndex } = sizeLadder();
  // 复刻修复后的派生值：速览里任何地方读到的都必须是这个
  const floor = (sharedIndex: number) => Math.max(minIndex, sharedIndex);
  assert.equal(sizes[floor(0)], 24, "样张的 8px 档进速览后显示 24px");
  assert.equal(sizes[floor(2)], 24, "18px 档也抬到 24px");
  assert.equal(sizes[floor(3)], 24, "24px 档原地不动");
  assert.equal(sizes[floor(6)], 64, "下限只抬低档，不压高档");
});

test("速览行预览用的是夹过的档位", () => {
  const src = code(read(QB));
  assert.match(src, /const sizeIdx = Math\.max\(MIN_PREVIEW_SIZE_INDEX, sizeIndex\);/, "派生值：速览内一律夹到下限");
  assert.match(src, /const size = SIZES\[sizeIdx\];/, "行预览字号走派生值");
  assert.equal(/const size = SIZES\[sizeIndex\];/.test(src), false, "行预览不能再读共享档位原值");
});

test("速览滑条最小档 = 24px，不再允许 8px", () => {
  const src = code(read(QB));
  const slider = src.slice(src.indexOf('className="topbar-size qb-size"'), src.indexOf('className="qb-size-value'));
  assert.ok(slider.length > 0, "找不到速览字号滑条");
  assert.match(slider, /min=\{MIN_PREVIEW_SIZE_INDEX\}/, "min 固定卡片档下限");
  assert.equal(/min=\{0\}/.test(slider), false, "min={0} 就是 8px 档，必须消失");
  assert.match(slider, /value=\{sizeIdx\}/, "滑条位置跟派生值走");
  assert.match(slider, /aria-valuetext=\{`\$\{SIZES\[sizeIdx\]\}px`\}/, "读屏念的是 px");
});

test("填充比例与右侧读数同步夹取（滑条不会顶到最左却说 24px）", () => {
  const src = code(read(QB));
  assert.match(src, /"--fill": `\$\{\(sizeIdx \/ \(SIZES\.length - 1\)\) \* 100\}%`/, "填充比例");
  assert.match(src, /className="qb-size-value tabular">\{SIZES\[sizeIdx\]\}px</, "右侧读数");
  assert.match(src, /SIZES\[MIN_PREVIEW_SIZE_INDEX\]\}–\{SIZES\[SIZES\.length - 1\]\} PX/, "底部范围标注同步成 24–96");
});

test("虚拟行估高也跟派生值（否则 24px 档按 8px 估高，滚动条长度会骗人）", () => {
  const src = code(read(QB));
  assert.match(src, /Math\.max\(112, Math\.round\(SIZES\[sizeIdx\] \* 1\.15\) \+ 8\)/, "估高用派生值");
  assert.match(src, /\[sizeIdx\],/, "依赖项同步（否则夹取后不会重算）");
});

test("完整界面与样张的下限口径没被动过（只在速览内夹取）", () => {
  // 这条是回归护栏：一旦有人图省事去 store 里改 setSizeIndex 的夹取，样张的 8px 档会一起坏
  assert.match(read(STORE), /get\(\)\.viewMode === "specimen" \? 0 : MIN_PREVIEW_SIZE_INDEX/, "store 夹取口径原样");
  assert.match(read("src/components/TopBar.tsx"), /const minSizeIndex = inSpecimen \? 0 : MIN_PREVIEW_SIZE_INDEX;/, "顶栏口径原样");
});
