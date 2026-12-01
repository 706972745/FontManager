/**
 * X-009：删标签 / 解散标签分组的确认（2.9.0 Round 2，P1）。
 *
 * 缺陷：标签编辑卡底部的危险按钮点一下就 `purgeTag(current)` / `deleteTagGroup(current)`，
 * 标签从全库所有字体上消失、分组连同着色一起没了 —— 不可撤销、没有确认。
 *
 * 修法：kind 扩到 `tag` / `tagGroup`；`fontStore` 加 `requestPurgeTag` / `requestDeleteTagGroup`
 * （count 分别是「挂了多少字族」与「组里多少标签」），确认分支仍调原来的
 * `purgeTag` / `deleteTagGroup`；编辑卡改走 `request*` 后照旧收起。
 *
 * 注意（Round 2 已收口）：标签行右键「从所有字体移除」与分组右键「解散分组」这两个
 * **上下文菜单**入口在 Round 1 未改（被 QA 基线 D-060 / D-063 的断言钉住）。
 * 2026-12-01 Round 2 复核判定「同一危险动作不应因入口不同而少一道确认」，
 * 两处一并改成 `requestPurgeTag` / `requestDeleteTagGroup`，D-060 / D-063 断言同步翻新。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DESTRUCTIVE_KINDS, destructiveCopy } from "../src/lib/destructiveCopy.ts";

const read = (p: string) => readFileSync(p, "utf8");
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const STORE = "src/state/fontStore.ts";
const TD = "src/components/TagDock.tsx";
const LOCALES = ["en", "zh-CN", "zh-TW", "ja", "de", "es", "fr", "pt-BR", "ru"];

/* ───────────── 纯逻辑：两种新 kind 的文案 ───────────── */

test("kind 集合增到 7 个，含 tag / tagGroup", () => {
  assert.equal(DESTRUCTIVE_KINDS.length, 7);
  assert.ok(DESTRUCTIVE_KINDS.includes("tag"));
  assert.ok(DESTRUCTIVE_KINDS.includes("tagGroup"));
});

test("删标签：标题带 {name}、正文带 {count}，确认键就是编辑卡上那句「删除标签」", () => {
  const copy = destructiveCopy({ kind: "tag", name: "cn:song", count: 42 });
  assert.equal(copy.titleKey, "confirmDestructive.tagTitle");
  assert.deepEqual(copy.titleVars, { name: "cn:song" });
  assert.equal(copy.bodyKey, "confirmDestructive.tagBody");
  assert.deepEqual(copy.bodyVars, { count: 42 });
  assert.equal(copy.confirmKey, "tag.delete");
});

test("解散分组：正文说清「只删组、标签还在」，确认键是「解散分组」", () => {
  const copy = destructiveCopy({ kind: "tagGroup", name: "版式", count: 3 });
  assert.equal(copy.titleKey, "confirmDestructive.tagGroupTitle");
  assert.deepEqual(copy.titleVars, { name: "版式" });
  assert.equal(copy.bodyKey, "confirmDestructive.tagGroupBody");
  assert.deepEqual(copy.bodyVars, { count: 3 });
  assert.equal(copy.confirmKey, "tag.groupDissolve");
});

test("新增的两种不与已有五种串键", () => {
  const all = DESTRUCTIVE_KINDS.map((kind) => destructiveCopy({ kind, name: "x", count: 1 }));
  assert.equal(new Set(all.map((c) => c.titleKey)).size, DESTRUCTIVE_KINDS.length, "标题键互不相同");
  assert.equal(new Set(all.map((c) => c.bodyKey)).size, DESTRUCTIVE_KINDS.length, "正文键互不相同");
});

test("9 份语言包都有 4 个新键且非空", () => {
  const keys = [
    "confirmDestructive.tagTitle",
    "confirmDestructive.tagBody",
    "confirmDestructive.tagGroupTitle",
    "confirmDestructive.tagGroupBody",
  ];
  for (const loc of LOCALES) {
    const dict = JSON.parse(read(`src/locales/${loc}.json`)) as Record<string, string>;
    for (const key of keys) {
      assert.equal(typeof dict[key], "string", `${loc}.json 缺 ${key}`);
      assert.ok(dict[key].trim().length > 0, `${loc}.json 的 ${key} 是空的`);
    }
  }
});

test("占位符与 en 对齐（{name} / {count} 一个都不能少）", () => {
  const en = JSON.parse(read("src/locales/en.json")) as Record<string, string>;
  const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");
  for (const loc of LOCALES) {
    const dict = JSON.parse(read(`src/locales/${loc}.json`)) as Record<string, string>;
    for (const key of [
      "confirmDestructive.tagTitle",
      "confirmDestructive.tagBody",
      "confirmDestructive.tagGroupTitle",
      "confirmDestructive.tagGroupBody",
    ]) {
      assert.equal(ph(dict[key]), ph(en[key]), `${loc} 的 ${key} 占位符不一致`);
    }
  }
});

/* ───────────── store 接线 ───────────── */

test("store 有两个 request* 入口，count 口径分别是「多少字族」「组里多少标签」", () => {
  const src = code(read(STORE));
  const tagBody = src.slice(src.indexOf("requestPurgeTag: (tag) => {"), src.indexOf("requestDeleteTagGroup: (group) => {"));
  assert.match(tagBody, /const count = Object\.values\(get\(\)\.tags\)\.filter\(\(list\) => list\.includes\(tag\)\)\.length;/, "count = 挂该标签的字族数");
  assert.match(tagBody, /kind: "tag", name: tag, count/, "置待确认状态");

  const groupBody = src.slice(src.indexOf("requestDeleteTagGroup: (group) => {"), src.indexOf("deleteTagGroup: async (name) => {"));
  assert.match(groupBody, /const count = Object\.values\(get\(\)\.tagMeta\)\.filter\(\(m\) => m\.group === group\)\.length;/, "count = 组内标签数");
  assert.match(groupBody, /kind: "tagGroup", name: group, count/, "置待确认状态");
});

test("确认分支把两种新 kind 落回原来的 action", () => {
  const src = code(read(STORE));
  const confirm = src.slice(
    src.indexOf("confirmPendingDestructive: async () => {"),
    src.indexOf("cancelPendingDestructive: () => set("),
  );
  assert.match(confirm, /case "tag":\s*await get\(\)\.purgeTag\(pending\.name\);\s*return;/, "删标签 → purgeTag");
  assert.match(confirm, /case "tagGroup":\s*await get\(\)\.deleteTagGroup\(pending\.name\);\s*return;/, "解散 → deleteTagGroup");
});

/* ───────────── 编辑卡接线 ───────────── */

test("编辑卡底部的危险按钮改走 request*，并照旧收起卡片", () => {
  const src = code(read(TD));
  const foot = src.slice(src.indexOf('className="tag-edit-danger"'), src.indexOf('className="tag-edit-done"'));
  assert.match(foot, /if \(isTag\) requestPurgeTag\(current\);/, "删标签先请确认");
  assert.match(foot, /else requestDeleteTagGroup\(current\);/, "解散分组先请确认");
  assert.match(foot, /onClose\(\);/, "卡片照旧收起（不留一个盖住确认框的浮层）");
  assert.equal(/void purgeTag\(current\)/.test(src), false, "编辑卡里不再直接删标签");
  assert.equal(/void deleteTagGroup\(current\)/.test(src), false, "编辑卡里不再直接解散分组");
});

test("编辑卡用的是 request 版本，底层 purgeTag / deleteTagGroup 只由确认分支调用", () => {
  const src = code(read(TD));
  assert.match(src, /const requestPurgeTag = useFontStore\(\(s\) => s\.requestPurgeTag\);/, "取 request 版本");
  assert.match(src, /const requestDeleteTagGroup = useFontStore\(\(s\) => s\.requestDeleteTagGroup\);/, "取 request 版本");
});

test("上下文菜单的两处也走确认链（Round 2 收口 X-009）", () => {
  // 2026-12-01：同一动作不该因入口不同而少一道确认。Round 1 只改了编辑卡按钮，
  // 右键入口仍直连底层 action；这里断言两处都已改成 request*。
  const src = code(read(TD));
  assert.match(src, /else requestPurgeTag\(name\);/, "标签行右键：从全库移除先请确认");
  assert.match(src, /action: \(\) => requestDeleteTagGroup\(name\)/, "分组右键：解散先请确认");
  assert.equal(/void purgeTag\(name\)/.test(src), false, "上下文菜单不再直接删标签");
  assert.equal(/getState\(\)\.deleteTagGroup\(name\)/.test(src), false, "上下文菜单不再直接解散分组");
});
