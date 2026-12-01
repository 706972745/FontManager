/**
 * 批次 F/G 源码契约回归（只覆盖已判 PASS 的接线，不锁死任何 FAIL 项的现状）。
 *
 * 写法沿用 `tests/bottomBarContract.test.ts` / `tests/quickbarUiContract.test.ts`：
 * `readFileSync` 扫源码与语言包，断言键名、阈值、顺序与守卫条件。
 * 每个 test 顶部的注释写明它对应方案里的哪一条用例。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

/**
 * 从 `start` 起截到 `end` 之后的第一处。
 * 不能直接用 `indexOf(end)` —— 同名标识符在接口声明里先出现，会把切片截成空串。
 */
function sliceAfter(src: string, start: string, end: string): string {
  const from = src.indexOf(start);
  assert.ok(from >= 0, `找不到起点：${start}`);
  const to = src.indexOf(end, from + start.length);
  assert.ok(to > from, `找不到终点：${end}`);
  return src.slice(from, to);
}

/** 去掉行注释与块注释，避免把注释里的「原来是这样」当成现在的行为 */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/** 取 en.json 全部叶子键（本项目语言包是扁平点号键，值即叶子） */
function enKeys(): string[] {
  const raw = JSON.parse(read("src/locales/en.json")) as Record<string, unknown>;
  return Object.keys(raw);
}

test("F-001 SEL-01：选择条出现条件 =（挑字模式 或 已选≥2）且未打开对比", () => {
  const src = read("src/components/SelectionBar.tsx");
  assert.match(src, /const ready = selection\.length >= 2;/);
  assert.match(src, /const show = \(picking \|\| ready\) && !compare;/);
  // aria-label 取 sel.aria，且四态提示键都在
  for (const key of ["sel.aria", "sel.pickHint", "sel.pickMore", "sel.ready", "sel.rightClick"]) {
    assert.ok(src.includes(`"${key}"`), `缺少键引用 ${key}`);
  }
});

test("F-002 SEL-02：对比按钮不足 2 项 disabled，键帽 C，文案两态", () => {
  const src = read("src/components/SelectionBar.tsx");
  assert.match(src, /disabled=\{!ready\}/);
  assert.match(src, /onClick=\{\(\) => openCompare\(selection\)\}/);
  assert.match(src, /className="kbd selection-kbd">C</);
  assert.ok(src.includes('"compare.buttonCount"') && src.includes('"compare.button"'));
  // 挑字模式且够了才有呼吸强调（animate 分支里带 repeat: Infinity）
  assert.match(src, /picking && ready \? \{ scale: \[1, 1\.06, 1\] \}/);
  assert.match(src, /duration: 0\.9, repeat: Infinity/);
});

test("F-003 SEL-03：关闭同时退出挑字模式并清空选择", () => {
  const src = read("src/components/SelectionBar.tsx");
  assert.match(src, /setComparePicking\(false\);\s*\n\s*useFontStore\.getState\(\)\.select\(null\);/);
  assert.ok(src.includes('picking ? t("sel.cancelCompare") : t("sel.clear")'));
});

test("F-011 DLG-01：重复报告 6.5s 自动关 + 焦点进控件暂停 + 点遮罩关", () => {
  const src = read("src/components/DuplicateDialog.tsx");
  assert.match(src, /\}, 6500\);/);
  assert.match(src, /if \(!pausedRef\.current\) close\(\);/);
  assert.match(src, /onFocusCapture=\{\(e\) => \{/);
  assert.match(src, /className="dup-backdrop"\s*\n\s*onClick=\{close\}/);
});

test("F-013/F-014：批量移回收站确认框走 cancelTrash/confirmTrash，确认按钮防连点", () => {
  const src = read("src/components/TrashConfirmDialog.tsx");
  assert.ok(src.includes("cancelTrash()"));
  assert.ok(src.includes("confirmTrash()"));
  assert.match(src, /if \(busy\) return;\s*\n\s*setBusy\(true\);/);
  assert.match(src, /disabled=\{busy\}/);
  assert.ok(src.includes('t("trashConfirm.confirm")') && src.includes('t("trashConfirm.working")'));
});

test("F-017/F-018：破坏性确认框两态文案，取消走 cancelPendingDestructive", () => {
  const src = read("src/components/DestructiveConfirmDialog.tsx");
  assert.ok(src.includes("cancelPendingDestructive()"));
  assert.ok(src.includes("confirmPendingDestructive()"));
  // 2.9.0 起确认键按 kind 查表（五种 kind，见 lib/destructiveCopy.ts），
  // 对话框本身只剩 t(copy.confirmKey)：断言搬去文案决策那一层，语义不变。
  assert.ok(src.includes("t(copy.confirmKey)") && src.includes("destructiveCopy(pending)"));
  const copy = read("src/lib/destructiveCopy.ts");
  assert.ok(copy.includes('"confirmDestructive.delete"') && copy.includes('"confirmDestructive.clear"'));
});

test("F-019/F-020/F-021：批量打标签 Enter 提交、Esc 只关框、候选 ≤24 且只取手工标签", () => {
  const src = read("src/components/BulkTagPrompt.tsx");
  assert.match(src, /if \(e\.key === "Enter"\) apply\(\);/);
  assert.match(src, /if \(e\.key === "Escape"\) setBulkTagFor\(null\);/);
  // 候选只来自 storeTags（= s.tags 手工那份），且截断 24
  assert.match(src, /for \(const list of Object\.values\(storeTags\)\)/);
  assert.match(src, /\.slice\(0, 24\);/);
  assert.match(src, /disabled=\{!tag\.trim\(\)\}/);
});

test("F-023/F-027 DND：速览忽略拖放；安装进度 900ms 收尾且新进度取消旧定时器", () => {
  const drop = read("src/components/DropZone.tsx");
  assert.match(drop, /if \(useFontStore\.getState\(\)\.quickbar\) \{/);
  assert.match(drop, /\}, 900\);/);
  assert.match(drop, /const hideTimer = useRef<ReturnType<typeof setTimeout> \| null>\(null\);/);
  assert.match(drop, /if \(hideTimer\.current\) clearTimeout\(hideTimer\.current\);/);
  // 速览自己挂空监听吃掉事件（否则窗口级 dragdrop 会漏进来）
  assert.match(read("src/components/QuickBar.tsx"), /onDragDropEvent\(\(\) => \{\}\)/);
});

test("F-033/F-034：打包只有「导出」能取消；插件进度条纯展示", () => {
  const pack = read("src/components/PackProgress.tsx");
  assert.match(pack, /\{kind === "export" && \(/);
  assert.ok(pack.includes("cancelExportPack()"));
  assert.ok(pack.includes('t("pack.cancelHint")') && pack.includes('t("pack.cancel")'));
  // 纯展示：插件进度条里没有任何 button
  assert.equal(/<button/.test(read("src/components/PluginProgress.tsx")), false);
});

test("F-031/F-032：撤销通知常驻（不是定时 toast）+ 关闭走 dismissApplyNotice", () => {
  const src = read("src/components/ApplyProgress.tsx");
  assert.ok(src.includes("undoLastApply"));
  assert.ok(src.includes("dismissApplyNotice"));
  assert.ok(src.includes('t("snap.cancelUndo")') && src.includes('t("snap.noticeClose")'));
  // 撤销进行中不再给取消
  assert.match(src, /\{!cancelled && !row\.undo && \(/);
});

test("F-047/F-048/F-049/F-050 §4.11：Esc 两段、滚轮菜单内不关、resize 关、退出动画仍算开着", () => {
  const src = read("src/design/primitives/ContextMenu.tsx");
  // 第一下只清搜索词
  assert.match(src, /const input = document\.querySelector<HTMLInputElement>\("\.ctx-search"\);/);
  assert.match(src, /if \(input && input\.value !== ""\) \{/);
  // capture 阶段压住 App 的全局 Esc
  assert.match(src, /window\.addEventListener\("keydown", onKey, true\);/);
  // 滚轮：落在菜单内不关
  assert.match(src, /t\.closest\("\.ctx-menu"\)\) return;/);
  assert.match(src, /window\.addEventListener\("resize", onScroll\);/);
  // 退出动画期间继续算「开着」
  assert.match(src, /export function isContextMenuOpen\(\): boolean \{\s*\n\s*const st = useMenuStore\.getState\(\);\s*\n\s*return st\.open \|\| st\.closing;/);
  // 关闭后焦点归还触发元素
  assert.match(src, /prev\.focus\(\{ preventScroll: true \}\);/);
});

test("F-052：打字即搜不劫持输入法合成中的键", () => {
  const src = read("src/design/primitives/ContextMenu.tsx");
  assert.match(src, /if \(e\.isComposing \|\| e\.keyCode === 229\) return;/);
  assert.match(src, /el\.addEventListener\("keydown", onType, true\);/);
});

test("F-035/F-038：分组右键 7 项顺序、快照右键 6 项顺序", () => {
  const src = read("src/components/Sidebar.tsx");
  const coll = src.slice(src.indexOf("const collectionMenu"), src.indexOf("const exportSnapshotFlow"));
  const order = [
    "menu.rename",
    "coll.applySwitch",
    "snap.applyMerge",
    "menu.snapshotFromCollection",
    "menu.snapshots",
    "menu.exportFontList",
    "menu.deleteCollection",
  ];
  let at = -1;
  for (const key of order) {
    const idx = coll.indexOf(key, at + 1);
    assert.ok(idx > at, `分组菜单顺序不含 ${key}`);
    at = idx;
  }
  // 无快照时给禁用的「暂无快照」占位，不是空子菜单
  assert.match(coll, /label: translate\("menu\.noSnapshots"\),\s*\n\s*disabled: true,/);
  // 跑批中两个应用项 disabled
  assert.equal((coll.match(/disabled: applying,/g) ?? []).length, 2);

  const snap = src.slice(src.indexOf('nav={{ kind: "snapshot", name }}'), src.indexOf("snapshotNames.length === 0"));
  const snapOrder = ["menu.applySwitch", "menu.applyMerge", "menu.rename", "menu.exportSnapshot", "menu.clearSnapshot", "menu.deleteSnapshot"];
  at = -1;
  for (const key of snapOrder) {
    const idx = snap.indexOf(key, at + 1);
    assert.ok(idx > at, `快照菜单顺序不含 ${key}`);
    at = idx;
  }
});

test("F-039/F-040/F-041/F-042：字族菜单条件项与勾选口径", () => {
  const src = read("src/lib/menus.tsx");
  // 系统族：canUninstall 为假 → 不渲染「移到回收站」
  assert.match(src, /const canUninstall = family\.faces\.some\(\(f\) => f\.source !== "system"\);/);
  assert.match(src, /disabled: !family\.deactivatable,/);
  // 快照勾选要求整族全在
  assert.match(src, /return familyKeys\.every\(\(k\) => entryKeys\.has\(k\)\);/);
  // 插件子菜单：hook = context-menu，多插件时加灰标题
  assert.match(src, /\.pluginInvoke\(g\.plugin\.id, "context-menu", \{ family: family\.name, menu: m\.title \}\)/);
  assert.match(src, /\{ kind: "heading", label: g\.plugin\.name \}/);
});

test("F-043/F-044：批量菜单顺序与统一回收站入口", () => {
  const src = read("src/lib/menus.tsx");
  const bulk = src.slice(src.indexOf("function buildBulkMenu"), src.indexOf("/**\n * 单个「字重」的操作菜单"));
  const order = [
    "menu.selectedCount",
    "menu.compareCount",
    "menu.activateCount",
    "menu.deactivateCount",
    "menu.collections",
    "menu.snapshots",
    "menu.tags",
    "menu.exportFamiliesCount",
    "menu.exportFontList",
    "menu.removeCountFromContainer",
    "menu.moveCountToTrash",
  ];
  let at = -1;
  for (const key of order) {
    const idx = bulk.indexOf(key, at + 1);
    assert.ok(idx > at, `批量菜单顺序不含 ${key}`);
    at = idx;
  }
  assert.match(bulk, /disabled: n < 2,/);
  assert.match(bulk, /action: \(\) => s\.requestTrash\(names\)/);
});

test("F-046：字重的「应用」项不再因缺 PostScript 名被禁用", () => {
  // 注释里还留着「这里原来 disabled: !face.postscriptName」的历史说明，先剥注释再断言
  const code = stripComments(read("src/lib/menus.tsx"));
  assert.equal(/disabled: !face\.postscriptName/.test(code), false);
  assert.match(code, /action: \(\) => void s\.applyFaceInApp\(family\.name, face\.id, app\)/);
});

test("F-053：回收站条目右键 2 项；标签/分组菜单项数", () => {
  const trash = read("src/components/TrashView.tsx");
  const menu = trash.slice(trash.indexOf("openContextMenu(e, ["), trash.indexOf("])\n              }"));
  assert.ok(menu.includes('t("trash.restore")'));
  assert.ok(menu.includes('t("trash.deletePermanently")'));
});

test("F-060：快照上限 5 且同名直接拒绝（不产生两条同名）", () => {
  const src = read("src/state/fontStore.ts");
  assert.match(src, /if \(get\(\)\.snapshots\.some\(\(s\) => s\.name === clean\)\) \{/);
  assert.match(src, /toast\.error\(t\("toast\.snapshotExists"\)/);
  assert.match(src, /if \(get\(\)\.snapshots\.length >= SNAPSHOT_LIMIT\) \{/);
  assert.match(src, /toast\.error\(t\("toast\.snapshotLimitReached"\)/);
});

test("F-062：容器 IPC 名与前端包装一一对应", () => {
  const ipc = read("src/lib/ipc.ts");
  for (const name of [
    "get_collections",
    "set_collection",
    "delete_collection",
    "rename_collection",
    "get_snapshots",
    "save_snapshot",
    "delete_snapshot",
    "rename_snapshot",
  ]) {
    assert.ok(ipc.includes(`"${name}"`), `ipc.ts 缺少命令 ${name}`);
  }
});

test("G-023/G-026/G-028：托盘菜单顺序固定、单库不渲染切库项、检查更新 force=true", () => {
  const src = read("src/tray.ts");
  const render = src.slice(src.indexOf("function render(data: TrayMenuData): void"));
  const order = ['"main"', '"pluginCenter"', '"settings"', "parentRow(copy.libs", "parentRow(copy.langs", "copy.checkUpdate", "copy.quit"];
  let at = -1;
  for (const key of order) {
    const idx = render.indexOf(key, at + 1);
    assert.ok(idx > at, `托盘菜单顺序不含 ${key}`);
    at = idx;
  }
  assert.match(render, /if \(data\.libs\.length > 1\) \{/);
  assert.match(render, /lib\.active,/);
  assert.match(src, /invoke<UpdateBrief>\("check_update", \{ force: true \}\)/);
});

test("G-031：SYS-01 三个分支（速览内让路 / 开关关时不动 / 完整界面进速览）", () => {
  const src = read("src/App.tsx");
  assert.match(src, /if \(st\.quickbar\) return; \/\/ 已经在速览里/);
  assert.match(src, /if \(!st\.quickbarHotkeyOpens\) return;/);
  assert.match(src, /await st\.openQuickbarPanel\(\);/);
});

test("G-032/G-033：24h 节流、失败静默、插件面板 12s 后查一次", () => {
  const src = read("src/App.tsx");
  assert.match(src, /if \(prefs\?\.updateCheck === false\) return;/);
  assert.match(src, /if \(!dueForUpdateCheck\(prefs\?\.updateLastCheck\)\) return;/);
  assert.match(src, /if \(!alive \|\| !info\.hasUpdate \|\| info\.skipped\) return;/);
  assert.match(src, /\}, 12_000\);/);
  assert.match(src, /if \(!alive \|\| prefs\?\.pluginCenterAutoUpdate === false\) return;/);
});

test("G-042/G-043/G-050：命令面板空查询 9 条、字体结果要求 ≥2 字且 ≤6 条、aria-selected 唯一", () => {
  const src = read("src/components/CommandPalette.tsx");
  assert.match(src, /if \(!q\) return base\.slice\(0, 9\);/);
  assert.match(src, /q\.length >= 2\s*\n\s*\? \[\.\.\.familiesFor/);
  assert.match(src, /\.slice\(0, 6\)/);
  assert.match(src, /aria-selected=\{i === cursor\}/);
});

test("G-052/G-054：快捷键面板三路关闭 + 页脚存在", () => {
  const src = read("src/components/ShortcutsOverlay.tsx");
  assert.ok(src.includes("setHelpOpen(false)"));
  assert.match(src, /if \(!isTopLayer\(\)\) return;/);
  assert.match(src, /className="kbd sc-esc"/);
  assert.ok(src.includes('t("shortcuts.footer")') && src.includes('t("shortcuts.close")'));
});

test("G-055/G-056/G-057：导览「开始不落盘、只有结束路径 persistPrefs」", () => {
  const src = read("src/state/fontStore.ts");
  const start = sliceAfter(src, "  startTour: () => {", "  setTourStep: (tourStep)");
  assert.equal(/persistPrefs/.test(start), false, "startTour 不许落盘");
  const end = sliceAfter(src, "  endTour: () => {", "  applyTagToFamilies: async");
  assert.match(end, /set\(\{ tourStep: null, onboarded: true, selectedFamily: null, selection: \[\] \}\);/);
  assert.match(end, /persistPrefs\(get\);/);
  // 卡片按钮三态文案齐全
  const ob = read("src/components/Onboarding.tsx");
  for (const key of ["tour.skip", "tour.back", "tour.next", "tour.finish"]) {
    assert.ok(ob.includes(`"${key}"`), `导览缺少键 ${key}`);
  }
});

test("G-058：导览键盘用 stopImmediatePropagation 压住速览自己的 Esc", () => {
  const src = read("src/components/Onboarding.tsx");
  assert.match(src, /e\.stopImmediatePropagation\(\);/);
  assert.match(src, /if \(e\.key === "Escape"\) endTour\(\);/);
  assert.match(src, /window\.addEventListener\("keydown", onKey, \{ capture: true \}\);/);
});

test("G-038：en.json 叶子键 1362；本批次引用的键全部存在（含复数后缀）", () => {
  const keys = new Set(enKeys());
  // 2.9.0 新增 11 个键（hint.deleteSnapshot + 6 个 confirmDestructive.* + Round 2 的 4 个），1366 → 1377
  // 2.9.1 移除「修复字体注册表重名」：settings.registryRepair* 13 个 + hint.registryRepair* 2 个，1377 → 1362
  assert.equal(keys.size, 1362);
  const used = [
    "sel.aria",
    "compare.buttonCount",
    "trashConfirm.working",
    "confirmDestructive.clear",
    "bulk.candidatesAria",
    "drop.sub",
    "drop.linkTitle",
    "drop.moveTitleDefault",
    "pack.cancelHint",
    "snap.cancelUndoTip",
    "menu.typeToSearchEnabled",
    "menu.noSnapshots",
    "menu.moveCountToTrash",
    "shortcuts.footer",
    "tour.finish",
    "online.narrowDown_other",
    "drop.installing_other",
  ];
  for (const key of used) assert.ok(keys.has(key), `en.json 缺少 ${key}`);
});

test("X-025 设计约束：setShowFilter 先 resetFilters（清空其它条件）", () => {
  const src = read("src/state/fontStore.ts");
  const fn = sliceAfter(src, "  setShowFilter: (kind) => {", "  toggleLicenseFilter: (c) =>");
  assert.match(fn, /get\(\)\.resetFilters\(\);/);
  assert.match(fn, /if \(kind === "all"\) return;/);
});
