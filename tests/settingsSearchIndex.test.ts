/**
 * L-20 / X-020：设置二级搜索能命中「只写在按钮上的项」（2.9.0）。
 *
 * 缺陷：二级搜索只索引 `.settings-row` 里的 `.settings-label`。可设置页有一批行
 * 根本没有独立 label —— 名字就写在按钮上（「去重」「清理注册表」「重新扫描」…），
 * 用户照着屏幕上的字打，一条命中都没有。
 *
 * 修法：行的索引文本 = `.settings-label` + 该行**所有 button 的 textContent**；
 * 跳转（`jumpToRow`）仍按 `.settings-label` 定位 —— 只放宽「搜得到」，不改变
 * 「点进去落在哪一行」的口径。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const SO = "src/components/SettingsOverlay.tsx";

/** 索引扫描那段 effect（从 setRowHits 的 useEffect 到 jumpToRow） */
function indexEffect(): string {
  const src = code(read(SO));
  const at = src.indexOf("if (!needle || !openState) {");
  assert.ok(at >= 0, "找不到二级搜索的 effect");
  const end = src.indexOf("const jumpToRow =", at);
  assert.ok(end > at, "找不到 jumpToRow");
  return src.slice(at, end);
}

test("索引文本纳入行内按钮文案", () => {
  const block = indexEffect();
  assert.match(block, /const label = \(row\.querySelector\("\.settings-label"\)\?\.textContent \?\? ""\)\.trim\(\);/, "label 仍取自 .settings-label");
  assert.match(
    block,
    /const rowText = \[label, \.\.\.Array\.from\(row\.querySelectorAll\("button"\)\)\.map\(\(b\) => b\.textContent \?\? ""\)\]/,
    "索引 = label + 该行所有 button 的文案",
  );
  assert.match(block, /\.join\(" "\)\s*\.toLowerCase\(\);/, "拼成一串并小写（与 needle 同口径）");
  assert.match(block, /if \(!rowText\.includes\(needle\)\) continue;/, "命中判据换成整行文本");
  assert.equal(
    /if \(!label \|\| !label\.toLowerCase\(\)\.includes\(needle\)\) continue;/.test(block),
    false,
    "只比 label 的老判据必须消失",
  );
});

test("跳转仍按 .settings-label 定位（搜得到 ≠ 跳得偏）", () => {
  const src = code(read(SO));
  const jump = src.slice(src.indexOf("const jumpToRow ="), src.indexOf("hit.classList.add(\"set-row-flash\")"));
  assert.ok(jump.length > 0, "找不到 jumpToRow");
  assert.match(jump, /\.set-group\[data-section="\$\{key\}"\] \.settings-row/, "按分区取行");
  assert.match(jump, /\(r\.querySelector\("\.settings-label"\)\?\.textContent \?\? ""\)\.includes\(label\)/, "仍按 label 匹配");
  assert.equal(/querySelectorAll\("button"\)/.test(jump), false, "跳转不参与按钮文案匹配");
});

test("命中项的显示文案仍是 label（不是那串拼接文本）", () => {
  const block = indexEffect();
  assert.match(block, /out\.push\(\{ section: key, label \}\);/, "导航子列表拿到的是 label");
  assert.match(block, /const id = `\$\{key\}\|\$\{label\}`;/, "去重键仍按 label");
  assert.match(block, /setRowHits\(out\.slice\(0, 24\)\);/, "最多 24 条，避免整页命中把导航挤爆");
});

test("搜索只过滤导航、不边打字边跳页（原有口径未变）", () => {
  const src = read(SO);
  assert.match(src, /const show = \(key: SettingsSection\) => section === key;/, "主区只按 section 显示");
  assert.match(src, /root\.querySelectorAll<HTMLElement>\("\.set-group\[data-section\]"\)/, "扫已渲染 DOM（隐藏页也在 DOM 里）");
});
