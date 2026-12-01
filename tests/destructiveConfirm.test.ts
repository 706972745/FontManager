/**
 * L-01 / L-02：危险动作确认链路的回归测试（2.9.0）。
 *
 * 覆盖两件事：
 *  1. **纯逻辑**：`destructiveCopy()` 把五种 kind 映射到正确文案键（真跑函数，不是源码断言）；
 *  2. **接线**：快照删除（三个入口）与回收站两个动作确实改走 `request*`，且确认分支
 *     仍复用底层 action —— 一旦有人把某个入口改回「直接删」，这里立刻红。
 *
 * 为什么 `destructiveCopy` 能直接 import：它是无 React / 无 DOM / 无 store 的纯映射
 * （见 src/lib/destructiveCopy.ts 顶部注释），`node --test` 的类型剥离足够跑它。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DESTRUCTIVE_KINDS, destructiveCopy, type DestructiveKind } from "../src/lib/destructiveCopy.ts";

const read = (p: string) => readFileSync(p, "utf8");
/** 去掉注释再断言：注释里出现「deleteSnapshot」不算接线（也防止拿注释蒙混过关） */
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const STORE = "src/state/fontStore.ts";
const DIALOG = "src/components/DestructiveConfirmDialog.tsx";
const SNAPBAR = "src/components/SnapshotBar.tsx";
const SIDEBAR = "src/components/Sidebar.tsx";
const TRASH = "src/components/TrashView.tsx";
const APP = "src/App.tsx";

const LOCALES = ["en", "zh-CN", "zh-TW", "ja", "de", "es", "fr", "pt-BR", "ru"];

/* ───────────────────────── 纯逻辑：文案决策 ───────────────────────── */

test("全部 kind 全覆盖，且各自映射到自己的文案键（不会串）", () => {
  // Round 2 起是七种：删分组 / 清快照 / 删快照 / 清空回收站 / 永久删除单条 / 删标签 / 解散标签分组
  assert.equal(DESTRUCTIVE_KINDS.length, 7, "kind 数量与 lib 里的清单一致");

  const titles = new Set<string>();
  const bodies = new Set<string>();
  for (const kind of DESTRUCTIVE_KINDS) {
    const copy = destructiveCopy({ kind, name: "PingFang SC", count: 7, id: "e1" });
    titles.add(copy.titleKey);
    bodies.add(copy.bodyKey);
  }
  // 每种后果不同，标题与正文必须各不相同（串了就说明 switch 写错了分支）
  assert.equal(titles.size, DESTRUCTIVE_KINDS.length, `标题键应互不相同，实际 ${[...titles].join(" | ")}`);
  assert.equal(bodies.size, DESTRUCTIVE_KINDS.length, `正文键应互不相同，实际 ${[...bodies].join(" | ")}`);
});

test("删快照：标题带 {name}、正文带 {count}，确认键复用「删除」", () => {
  const copy = destructiveCopy({ kind: "snapshotDelete", name: "换机前", count: 326 });
  assert.equal(copy.titleKey, "confirmDestructive.snapshotDeleteTitle");
  assert.deepEqual(copy.titleVars, { name: "换机前" });
  assert.equal(copy.bodyKey, "confirmDestructive.snapshotDeleteBody");
  assert.deepEqual(copy.bodyVars, { count: 326 });
  assert.equal(copy.confirmKey, "confirmDestructive.delete");
});

test("清空回收站：正文里的 {count} 是条数，确认键复用 trash.empty", () => {
  const copy = destructiveCopy({ kind: "trashEmpty", name: "", count: 12 });
  assert.equal(copy.titleKey, "confirmDestructive.trashEmptyTitle");
  // 标题不带名字：清空是整桶动作，没有「哪一个」可言
  assert.deepEqual(copy.titleVars, {});
  assert.equal(copy.bodyKey, "confirmDestructive.trashEmptyBody");
  assert.deepEqual(copy.bodyVars, { count: 12 });
  assert.equal(copy.confirmKey, "trash.empty");
});

test("永久删除单条：标题带族名、正文不带量（不可恢复这句必须出现）", () => {
  const copy = destructiveCopy({ kind: "trashEntry", name: "Noto Sans", count: 0, id: "t9" });
  assert.equal(copy.titleKey, "confirmDestructive.trashEntryTitle");
  assert.deepEqual(copy.titleVars, { name: "Noto Sans" });
  assert.equal(copy.bodyKey, "confirmDestructive.trashEntryBody");
  assert.deepEqual(copy.bodyVars, {});
  assert.equal(copy.confirmKey, "trash.deletePermanently");
});

test("2.8.9 已通过的两条（删分组 / 清快照）文案键原样保留", () => {
  const col = destructiveCopy({ kind: "collection", name: "中文", count: 3 });
  assert.equal(col.titleKey, "confirmDestructive.collectionTitle");
  assert.equal(col.bodyKey, "confirmDestructive.collectionBody");
  assert.equal(col.confirmKey, "confirmDestructive.delete");

  const snap = destructiveCopy({ kind: "snapshot", name: "周一", count: 5 });
  assert.equal(snap.titleKey, "confirmDestructive.snapshotTitle");
  assert.equal(snap.bodyKey, "confirmDestructive.snapshotBody");
  assert.equal(snap.confirmKey, "confirmDestructive.clear");
});

test("9 份语言包都有这 7 个新键，且非空", () => {
  const keys = [
    "hint.deleteSnapshot",
    "confirmDestructive.snapshotDeleteTitle",
    "confirmDestructive.snapshotDeleteBody",
    "confirmDestructive.trashEmptyTitle",
    "confirmDestructive.trashEmptyBody",
    "confirmDestructive.trashEntryTitle",
    "confirmDestructive.trashEntryBody",
  ];
  for (const loc of LOCALES) {
    const dict = JSON.parse(read(`src/locales/${loc}.json`)) as Record<string, string>;
    for (const key of keys) {
      assert.equal(typeof dict[key], "string", `${loc}.json 缺 ${key}`);
      assert.ok(dict[key].trim().length > 0, `${loc}.json 的 ${key} 是空的`);
    }
  }
});

/* ───────────────────────── 接线：store ───────────────────────── */

test("store 的 pendingDestructive 用统一的 DestructivePending（kind 联合由 lib 定义）", () => {
  assert.match(read(STORE), /pendingDestructive: DestructivePending \| null;/, "类型与 lib 同源");
  assert.match(read(STORE), /import type \{ DestructivePending \} from "\.\.\/lib\/destructiveCopy";/, "类型从 lib 导入");
});

test("store 有三个 request* 入口，且五个 kind 都在 confirm 分支里落地", () => {
  const src = code(read(STORE));
  for (const decl of [
    "requestDeleteSnapshot: (name) => {",
    "requestEmptyTrash: () => {",
    "requestDeleteTrashEntry: (entry) => {",
  ]) {
    assert.ok(src.includes(decl), `store 缺入口：${decl}`);
  }
  const confirm = src.slice(
    src.indexOf("confirmPendingDestructive: async () => {"),
    src.indexOf("cancelPendingDestructive: () => set("),
  );
  assert.ok(confirm.length > 0, "找不到 confirmPendingDestructive 的实现");
  for (const branch of ['case "collection":', 'case "snapshot":', 'case "snapshotDelete":', 'case "trashEmpty":', 'case "trashEntry":']) {
    assert.ok(confirm.includes(branch), `confirm 分支缺 ${branch}`);
  }
  // 确认后仍走原来那四个 action —— 底层行为（乐观更新 / 回滚 / toast）一行没改
  for (const call of [
    "await get().deleteCollection(pending.name);",
    "await get().clearSnapshot(pending.name);",
    "await get().deleteSnapshot(pending.name);",
    "await get().emptyTrash();",
    "await get().deleteTrashEntry(pending.id);",
  ]) {
    assert.ok(confirm.includes(call), `确认分支缺 ${call}`);
  }
});

test("requestDeleteSnapshot 对不存在的快照静默返回，且 count 取自条目数", () => {
  const src = code(read(STORE));
  const body = src.slice(
    src.indexOf("requestDeleteSnapshot: (name) => {"),
    src.indexOf("confirmPendingDestructive: async () => {"),
  );
  assert.match(body, /if \(!snap\) return;/, "快照不存在 → 不弹框");
  assert.match(body, /kind: "snapshotDelete", name, count: snap\.entries\.length/, "count = 条目数");
});

test("requestEmptyTrash 对空回收站静默返回", () => {
  const src = code(read(STORE));
  const body = src.slice(src.indexOf("requestEmptyTrash: () => {"), src.indexOf("requestDeleteTrashEntry: (entry) => {"));
  assert.match(body, /if \(count === 0\) return;/, "空桶不弹框");
  assert.match(body, /kind: "trashEmpty", name: "", count/, "整桶动作，name 留空");
});

test("requestDeleteTrashEntry 先确认条目还在，再把 id 交给底层", () => {
  const src = code(read(STORE));
  const body = src.slice(src.indexOf("requestDeleteTrashEntry: (entry) => {"), src.indexOf("setAutoTagEnabled: (enabled) => {"));
  assert.match(body, /if \(!get\(\)\.trash\.some\(\(e\) => e\.id === entry\.id\)\) return;/, "条目已被还原则静默返回");
  assert.match(body, /kind: "trashEntry", name: entry\.family, count: 0, id: entry\.id/, "name 给用户认人，id 给底层");
});

/* ───────────────────────── 接线：四个 UI 入口 ───────────────────────── */

test("快照删除三个入口全部改走 requestDeleteSnapshot", () => {
  assert.match(code(read(SNAPBAR)), /onClick=\{\(\) => requestDeleteSnapshot\(name\)\}/, "操作条末位按钮");
  assert.match(code(read(SIDEBAR)), /action: \(\) => requestDeleteSnapshot\(name\)/, "侧栏右键");
  assert.match(code(read(APP)), /st\.requestDeleteSnapshot\(container\);/, "Delete 键（焦点在侧栏快照行上）");
});

test("快照末位按钮的悬停提示与动作一致（不再是「清空」）", () => {
  const src = code(read(SNAPBAR));
  assert.match(src, /data-hint="hint\.deleteSnapshot"/, "提示键 = 删除这个快照");
  assert.equal(
    /data-hint="hint\.clearSnapshot"/.test(src),
    false,
    "「清空快照内所有字体」的提示挂在「删除快照」按钮上就是三信号矛盾（L-01）",
  );
});

test("回收站清空与永久删除（行内 + 右键）全部改走 request*", () => {
  const src = code(read(TRASH));
  assert.match(src, /onClick=\{\(\) => requestEmptyTrash\(\)\}/, "清空按钮");
  assert.match(src, /onClick=\{\(\) => requestDeleteTrashEntry\(entry\)\}/, "行内永久删除");
  assert.match(src, /action: \(\) => requestDeleteTrashEntry\(entry\)/, "右键永久删除");
  assert.equal(/void emptyTrash\(\)/.test(src), false, "不再直接清空");
  assert.equal(/void deleteTrashEntry\(/.test(src), false, "不再直接永久删除");
});

test("对话框按 kind 查表，不再用三元链硬编码两种 kind", () => {
  const src = code(read(DIALOG));
  assert.match(src, /const copy = pending \? destructiveCopy\(pending\) : null;/, "文案来自 lib 的纯函数");
  assert.match(src, /t\(copy\.titleKey, copy\.titleVars\)/, "标题");
  assert.match(src, /t\(copy\.bodyKey, copy\.bodyVars\)/, "正文");
  assert.match(src, /t\(copy\.confirmKey\)/, "确认按钮");
  assert.equal(src.includes("isCollection"), false, "二分三元链已删除（扩到五种后读不懂）");
});

test("取消路径保持原样：Esc（capture，仅栈顶）+ 点遮罩", () => {
  const src = code(read(DIALOG));
  assert.match(src, /window\.addEventListener\("keydown", onKey, true\);/, "Esc 用 capture 抢在页面快捷键前");
  assert.match(src, /if \(!isTopLayer\(\)\) return;/, "只栈顶吃 Esc");
  assert.match(src, /onClick=\{busy \? undefined : cancel\}/, "点遮罩取消");
  assert.match(src, /cancelPendingDestructive\(\)/, "两条取消都落到同一个 action");
});

test("kind 联合与 store 的五个分支同名（防止 lib / store 各写一套字面量）", () => {
  const kinds: DestructiveKind[] = [...DESTRUCTIVE_KINDS];
  const src = code(read(STORE));
  for (const kind of kinds) {
    assert.ok(src.includes(`kind: "${kind}"`) || src.includes(`case "${kind}":`), `store 里找不到 ${kind}`);
  }
});
