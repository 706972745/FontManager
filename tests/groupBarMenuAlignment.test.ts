import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * 2026-11-30 的四条界面修正，逐条守住：
 *
 *   1. 分组操作条删掉「+ 加入当前启用的字体」，但**快照条**那条必须还在
 *      （用户截图的红框都在分组条上；两条条长得一样，很容易顺手删错成两条都删）。
 *   2. `.snapshot-bar` 不许再写死 `height: 44px` —— 写死高度 + `flex-wrap: wrap`
 *      会让换行后的第二行溢出到条外、压住下面的字体列表（用户截图「按钮换行有问题」）。
 *   3. 左侧「分组」右键菜单要和分组操作条对齐：切换 / 合并 / 导出字体清单都要在，
 *      顺序也要照约定的来（切换和合并必须在分隔线之后、快照那组之前）。
 *   4. `coll.applySwitch` 的文案从「只启用这些」改成「切换到此分组」，9 个语言包全覆盖。
 *
 * 只扫源码文本，不渲染（单测环境没有 DOM）。
 */

const read = (p: string) => readFileSync(p, "utf8");
/** 去掉注释再断言：注释里写到这些字眼不该被当成实现 */
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const LOCALES = [
  "en",
  "de",
  "es",
  "fr",
  "pt-BR",
  "ru",
  "ja",
  "zh-CN",
  "zh-TW",
] as const;

test("分组操作条不再有「加入当前启用的字体」，快照条那条保留", () => {
  const coll = code(read("src/components/CollectionBar.tsx"));
  assert.doesNotMatch(
    coll,
    /snap\.addActive|addActiveToCollection/,
    "分组操作条又把「+ 加入当前启用的字体」加回来了（用户 2026-11-30 要求删掉）",
  );

  const snap = code(read("src/components/SnapshotBar.tsx"));
  assert.match(
    snap,
    /addActiveToSnapshot\(name\)/,
    "快照条的「加入当前启用的」被误删了 —— 快照是存档，补进当前启用是它的正常操作",
  );
  assert.match(
    snap,
    /t\("snap\.addActive"\)/,
    "快照条少了 snap.addActive 的文案（按钮还在但标签空了？）",
  );
});

test(".snapshot-bar 用 min-height 而不是写死的 height", () => {
  const css = read("src/app.css");
  // 规则体里不能出现 `height: 44px`（`min-height: 44px` 不算），
  // 也不能出现任何写死的 height —— 写死多少都会在换行时溢出
  const blocks: string[] = [];
  const re = /\.snapshot-bar\s*\{([^}]*)\}/g;
  let m: RegExpExecArray | null = re.exec(css);
  while (m !== null) {
    blocks.push(m[1]);
    m = re.exec(css);
  }
  assert.ok(blocks.length >= 2, "没找到 .snapshot-bar 的规则块（选择器被改了？）");

  for (const body of blocks) {
    assert.doesNotMatch(
      body,
      /^[ \t]*height\s*:/m,
      `\.snapshot-bar 又写了固定高度：换行后第二行会溢出条外压住字体列表。\n${body}`,
    );
  }

  const bar = blocks.find((b) => /min-height\s*:\s*44px/.test(b));
  assert.ok(bar, "44px 的单行高度丢了 —— 单行时条会变矮，观感与快照条不一致");
  assert.match(bar!, /row-gap\s*:\s*6px/, "换行后两行按钮之间没有间距");
  assert.match(bar!, /align-content\s*:\s*center/, "多行内容没有在条内垂直居中");

  // 基础规则里的内边距 / 换行必须保持原样，别在修高度时顺手动掉
  const base = blocks.find((b) => /padding\s*:\s*10px 24px/.test(b));
  assert.ok(base, ".snapshot-bar 的 padding 被改了（应为 10px 24px）");
  assert.match(base!, /flex-wrap\s*:\s*wrap/, "换行能力被关掉了（窄窗口会横向溢出）");
});

test("分组右键菜单补齐切换 / 合并 / 导出，且顺序照约定", () => {
  const src = code(read("src/components/Sidebar.tsx"));
  const start = src.indexOf("const collectionMenu =");
  assert.ok(start > 0, "Sidebar 里找不到 collectionMenu");
  const menu = src.slice(start, src.indexOf("const exportSnapshotFlow"));

  assert.match(menu, /translate\("coll\.applySwitch"\)/, "右键菜单缺「切换到此分组」");
  assert.match(menu, /applyCollection\(name, "switch"\)/, "切换没有走操作条那一个 applyCollection");
  assert.match(menu, /applyCollection\(name, "merge"\)/, "「合并到当前启用」没走 applyCollection");
  assert.match(menu, /translate\("snap\.applyMerge"\)/, "右键菜单缺「合并到当前启用」");
  assert.match(menu, /translate\("menu\.exportFontList"\)/, "右键菜单缺「导出字体清单」");
  assert.match(menu, /exportFontList\(collectionFamilies\(name\), name\)/, "导出没用分组成员，会把整库导出去");

  const order = [
    "menu.rename",
    "coll.applySwitch",
    "snap.applyMerge",
    "menu.snapshotFromCollection",
    "menu.snapshots",
    "menu.exportFontList",
    "menu.deleteCollection",
  ].map((k) => {
    const at = menu.indexOf(`translate("${k}")`);
    assert.ok(at >= 0, `右键菜单缺 ${k}`);
    return at;
  });
  for (let i = 1; i < order.length; i += 1) {
    assert.ok(
      order[i] > order[i - 1],
      "右键菜单顺序乱了：应为 重命名 → 切换 → 合并 → 新建快照 → 快照 ▸ → 导出清单 → 删除",
    );
  }
});

test("修复注册表的两条收尾文案：0/0 与空备份路径都不留半句话", () => {
  const src = code(read("src/components/SettingsOverlay.tsx"));
  const start = src.indexOf("const runRegistryRepair");
  assert.ok(start > 0, "SettingsOverlay 里找不到 runRegistryRepair");
  const fn = src.slice(start, src.indexOf("const armRegistryRepair"));

  assert.match(
    fn,
    /registryRepairNothingToDo/,
    "真修完但一条都没动又报「已改名 0、删除 0」了 —— 用户会以为按钮坏了",
  );
  assert.match(
    fn,
    /registryRepairDoneNoBackup/,
    "备份路径为空时会渲染成「备份在 」这种半句话",
  );
  assert.doesNotMatch(fn, /backupPath\s*\?\?\s*""/, "又用空串兜底 {path}（「备份在 」的来源）");
});

test("coll.applySwitch 在 9 个语言包里都换成了「切换到此分组」的说法", () => {
  const expected: Record<(typeof LOCALES)[number], string> = {
    en: "Switch to this collection",
    de: "Zu dieser Sammlung wechseln",
    es: "Cambiar a esta colección",
    fr: "Basculer vers cette collection",
    "pt-BR": "Mudar para esta coleção",
    ru: "Переключиться на эту коллекцию",
    ja: "このコレクションに切り替え",
    "zh-CN": "切换到此分组",
    "zh-TW": "切換到此分組",
  };
  const oldValues = ["只启用这些", "只啟用這些", "Activate only these"];
  for (const locale of LOCALES) {
    const dict = JSON.parse(read(`src/locales/${locale}.json`)) as Record<string, string>;
    const value = dict["coll.applySwitch"];
    assert.equal(typeof value, "string", `${locale} 缺 coll.applySwitch`);
    assert.ok(!oldValues.includes(value), `${locale} 还是旧文案「${value}」`);
    assert.equal(value, expected[locale], `${locale} 的文案不是约定的「切换到此分组」说法`);
    if (!["zh-CN", "zh-TW", "ja"].includes(locale)) {
      // 「切换到此分组」是语义，不该以中文残留在别的语言包里
      assert.doesNotMatch(value, /[\u4e00-\u9fff]/, `${locale} 里还留着中文`);
    }
  }
});
