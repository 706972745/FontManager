/**
 * 批次 D–E 的源码契约断言（2.9.0 测试方案 §4/§5）。
 *
 * 只覆盖**当前源码已通过**的行为；失败项只写在 `docs/qa/2.9.0-batch-D-E.md`，
 * 不落测试，避免门禁变红。
 *
 * 断言口径：只认可在源码里量到的可观察量（i18n 键、aria/role、IPC 命令名、
 * store 字段、CSS 变量与字面值）。行号不写进断言 —— 行号会随改动漂移，
 * 报告里才给 file:line。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const DP = "src/components/DetailPanel.tsx";
const TD = "src/components/TagDock.tsx";
const CO = "src/components/CompareOverlay.tsx";
const SO = "src/components/SettingsOverlay.tsx";
const US = "src/components/UpdateSection.tsx";
const PC = "src/components/PluginCenterAutoUpdate.tsx";
const FG = "src/components/FrameGlowPicker.tsx";
const LS = "src/components/LanguageSelect.tsx";
const LR = "src/components/LabelResyncDialog.tsx";
const RM = "src/components/RuntimeManager.tsx";
const ST = "src/state/fontStore.ts";
const MENUS = "src/lib/menus.tsx";
const APP = "src/App.tsx";
const CSS = "src/app.css";
const IPC = "src/lib/ipc.ts";
const PMENU = "src/lib/pluginMenu.tsx";

const cache = new Map<string, string>();
const src = (file: string): string => {
  const hit = cache.get(file);
  if (hit !== undefined) return hit;
  const text = readFileSync(file, "utf8");
  cache.set(file, text);
  return text;
};

const has = (file: string, needle: string, why: string) =>
  assert.ok(src(file).includes(needle), `${file} 找不到 ${JSON.stringify(needle)} —— ${why}`);

const hasNot = (file: string, needle: string, why: string) =>
  assert.ok(!src(file).includes(needle), `${file} 不该出现 ${JSON.stringify(needle)} —— ${why}`);

/** 取两个锚点之间的片段（左闭右开，锚点本身不算） */
const slice = (file: string, from: string, to: string): string => {
  const text = src(file);
  const a = text.indexOf(from);
  assert.ok(a >= 0, `${file} 缺少起点锚点 ${JSON.stringify(from)}`);
  const b = text.indexOf(to, a + from.length);
  assert.ok(b > a, `${file} 缺少终点锚点 ${JSON.stringify(to)}`);
  return text.slice(a + from.length, b);
};

// ═══════════════════════════ 批次 D ═══════════════════════════

test("D-001 详情面板拖宽：宽度跟手 + 拖动时宽度不过渡 + 分隔条有 aria-label", () => {
  has(DP, 'aria-label={t("detail.resize")}', "分隔条的无障碍名");
  has(DP, "if (dragging.current) setPanelWidth(window.innerWidth - ev.clientX);", "拖动跟手");
  has(DP, "transition={resizing || noMotion ? { duration: 0 }", "拖动 / 减弱动效时宽度不过渡");
});

test("D-002 双击分隔条复位到 348", () => {
  has(DP, "onDoubleClick={() => setPanelWidth(348)}", "双击复位常量");
});

test("D-003 拖宽监听的四个出口都收", () => {
  const block = slice(DP, "function end() {", "if (dragCleanup.current === end) dragCleanup.current = null;");
  for (const needle of [
    'window.removeEventListener("pointermove", onMove);',
    'window.removeEventListener("pointerup", end);',
    'window.removeEventListener("pointercancel", end);',
    'target.removeEventListener("lostpointercapture", end);',
  ]) {
    assert.ok(block.includes(needle), `end() 少了 ${needle}`);
  }
  has(DP, 'window.addEventListener("pointercancel", end);', "pointercancel 要挂上（否则收不到）");
  has(DP, 'target.addEventListener("lostpointercapture", end);', "指针捕获丢失也要收");
});

test("D-006 关闭面板：select(null) + detail.close + hint.closeDetail", () => {
  has(DP, 'aria-label={t("detail.close")}', "关闭按钮 aria-label");
  has(DP, 'className="detail-close" aria-label={t("detail.close")} onClick={() => select(null)}', "点 × 收面板");
  has(DP, 'data-hint="hint.closeDetail"', "悬停提示");
});

test("D-007 启用开关三态文案 + 系统族禁用", () => {
  has(DP, 't("detail.partial", { active: family.activeCount, total: family.faces.length })', "部分启用带 x/y");
  has(DP, 't(family.active ? "detail.active" : "detail.inactive")', "全启用 / 全停用两态");
  has(DP, "disabled={!family.deactivatable}", "系统族开关禁用");
  has(DP, 't(family.deactivatable ? "detail.visibleElsewhere" : "detail.systemFont")', "系统族保护说明");
});

test("D-008 快照开关：整族所有字面都在快照里才算「开」+ 三态文案", () => {
  has(DP, 't("detail.snapshotToggle")', "段落标题");
  has(DP, "family.faces.every((f) => {", "勾选口径 = 整族所有字面");
  has(DP, 't(sn.on ? "detail.snapRemove" : "detail.snapAdd"', "加 / 移两态文案");
  has(DP, "void toggleFamilyInSnapshot(sn.name, family.name);", "走 toggleFamilyInSnapshot");
});

test("D-009 / D-052 变量轴：实时改预览、不落盘、换族复位", () => {
  has(DP, 'aria-label={t("detail.axisAria", { name: axisName(a.tag) })}', "轴滑杆 aria-label");
  has(DP, "onChange={(tag, v) => setAxisValues((prev) => ({ ...prev, [tag]: v }))}", "轴值只进本地 state");
  has(DP, "fontVariationSettings: variation,", "预览吃 fontVariationSettings");
  const reset = slice(DP, "useLayoutEffect(() => {", "}, [selectedFamily]);");
  for (const needle of ["setStyleId(null);", "setAxisValues({});", "setFeatureOverrides({});"]) {
    assert.ok(reset.includes(needle), `换族复位少了 ${needle}`);
  }
});

test("D-010 / D-012 轴与特性的重置按钮只在有改动时渲染", () => {
  has(DP, 'data-hint="hint.axisReset"', "轴重置的悬停键");
  has(DP, 'data-hint="hint.featReset"', "特性重置的悬停键");
  const axis = slice(DP, "const dirty = axes.some", 'data-hint="hint.axisReset"');
  assert.ok(axis.includes("{dirty && ("), "轴重置要有 dirty 门");
  const feat = slice(DP, "const dirty = Object.keys(overrides).length > 0;", 'data-hint="hint.featReset"');
  assert.ok(feat.includes("{dirty && ("), "特性重置要有 dirty 门");
});

test("D-011 特性芯片：liga / calt 默认开，覆盖写进 fontFeatureSettings", () => {
  has(DP, 'const DEFAULT_ON = new Set(["liga", "calt"]);', "两个默认开启的特性");
  has(DP, "const on = overrides[tag] ?? DEFAULT_ON.has(tag);", "默认值参与判定");
  has(DP, "fontFeatureSettings: featureSettings,", "预览吃 fontFeatureSettings");
  has(DP, "if (next === DEFAULT_ON.has(tag)) delete copy[tag];", "回到默认值时删掉覆盖（不写垃圾键）");
  // 只渲染字体自己报告的特性（特征是后端 get_features 的结果，且要能翻出名字）
  has(DP, "setFeatures(tags.filter((t) => featureLabel(t) !== null));", "只渲染能命名的特性");
});

test("D-013 PostScript 名：没有该名时整行不渲染", () => {
  has(DP, "{lead.postscriptName && (", "整行门控");
  has(DP, 'copyName(lead.postscriptName as string, t("copy.postscriptName"))', "复制 PostScript 名");
  has(DP, 'data-hint-text={t("detail.copyNameHint")}', "复用复制提示键");
});

test("D-015 搜索许可证：三态文案 + 走 font_license_fetch", () => {
  has(DP, "const hit = await ipc.fontLicenseFetch(forFamily, postscripts, writableDirs);", "IPC 入口");
  has(DP, 't("detail.licenseSearch")', "空闲态文案");
  has(DP, 't("detail.licenseSearching")', "搜索中文案");
  has(DP, 't("detail.licenseSearchHint")', "说明文案");
  has(IPC, 'invoke<LicenseSaved | null>("font_license_fetch", { family, postscripts, dirs })', "后端命令名");
});

test("D-016 在途搜索按代次作废，切族即复位「搜索中」", () => {
  has(DP, "const licenseReqGen = useRef(0);", "请求代次");
  has(DP, "if (gen !== licenseReqGen.current) return;", "旧结果不写回");
  has(DP, "setLicenseSearching(false);", "切族复位搜索中，避免永久禁用");
});

test("D-019 全部导出的退化路径：scope=single/family 时只打包本字族并说明", () => {
  has(MENUS, "const r = await ipc.exportFontFolder(first, dest, paths);", "走 export_font_folder");
  has(MENUS, 'if (r.scope === "single" || r.scope === "family") {', "退化分支");
  has(MENUS, 't(r.scope === "single" ? "toast.exportedSingleFont" : "toast.exportedFolderFamily"', "退化文案");
});

test("D-020 样式行：aria-pressed 跟随 + 三处预览共用同一个 lead", () => {
  has(DP, "aria-pressed={selected}", "行选中态");
  has(DP, "onSelect={() => setStyleId(face.id)}", "点行切 styleId");
  has(DP, "const lead =", "lead 由 styleId 决定");
  has(DP, 'family?.faces.find((f) => f.id === styleId)', "lead 取所选字面");
  has(DP, "selected={lead?.id === face.id}", "行选中态与 lead 同源（大预览 / 字形图 / 特性芯片一起改）");
});

test("D-021 / D-022 字重行导出与字重菜单", () => {
  has(DP, "void exportFace(face.path, pathBasename(face.path));", "导出一个字面");
  has(DP, 'aria-label={t("detail.exportFace", { family, style: face.style })}', "导出 aria-label");
  has(MENUS, "toast.success(t(\"toast.fontExported\"), dest);", "导出成功 toast");
  has(DP, 'aria-label={t("menu.faceActions", { name: face.style })}', "字重菜单 aria-label");
  const menuBtn = slice(DP, 'aria-label={t("menu.faceActions", { name: face.style })}', "whileTap={{ scale: 0.94");
  assert.ok(menuBtn.includes('if (e.key === "Enter" || e.key === " ") {'), "键盘 Enter / Space 同效");
});

test("D-023 / D-024 冲突文件：点路径 reveal_in_folder、开关是文件级", () => {
  has(DP, "void ipc.revealInFolder(path).catch(", "点路径定位文件");
  has(DP, "{pathBasename(path)}", "文案是文件基名");
  has(DP, "void setFontFileActive(path, on)", "文件级启停");
  has(DP, 't(isActive ? "detail.active" : "detail.inactive")', "文件级启用文案");
  has(DP, 't("detail.conflictSystemProtected")', "系统文件保护说明（且不渲染开关）");
});

test("D-026 / D-027 字形格：首屏 512 上限、缓存 100 条、>512 才有「显示全部」", () => {
  has(DP, "const GLYPH_LIMIT = 512;", "首屏上限");
  has(DP, "createBoundedMap<string, number[]>(100)", "字符集缓存条数上限");
  has(DP, "const visible = showAll ? cps : cps.slice(0, GLYPH_LIMIT);", "截断口径");
  has(DP, "{cps.length > GLYPH_LIMIT && !showAll && (", "按钮渲染门");
  has(DP, 't("glyph.showAll", { count: cps.length })', "按钮文案");
  has(DP, 'data-hint="hint.glyphMore"', "悬停提示");
  has(DP, 'aria-label={t("glyph.copyAria", { cp: `U+${hex}` })}', "字形格 aria-label");
  has(DP, 't("glyph.copied", { ch })', "复制反馈文案");
});

test("D-028 / D-034 版权原文与许可证全文展开", () => {
  has(DP, "{lead.copyright && (", "无版权字段则整段不渲染");
  has(DP, 't("detail.copyright")', "段落标题键");
  has(DP, "license.length > 180", "180 字阈值");
  has(DP, 't(expanded ? "license.less" : "license.more")', "展开 / 收起文案切换");
  has(DP, 'aria-label={t("license.openPage")}', "许可证外链 aria-label（无 URL 时不渲染）");
});

test("D-029 版权 4 选项：paid 不可新选，timelimited 用独立 chip 键", () => {
  has(
    DP,
    'const COPYRIGHT_STATUS_OPTIONS = ["auto", "free_commercial", "free_personal", "timelimited"] as const;',
    "四个可选项，paid 已移除",
  );
  has(DP, 'role="radiogroup"', "分组语义");
  has(DP, 'role="radio"', "单选项语义");
  has(DP, 'aria-checked={status === opt}', "选中态");
  has(DP, 't("copyright.timelimitedChip")', "限时 chip 用独立键（不与徽标共用）");
  has(DP, "setCopyrightStatus(family, opts[next]);", "方向键切换即写入");
});

test("D-031 / D-032 到期日：过期提示、日期控件、清除按钮只在有日期时渲染", () => {
  has(DP, 't("copyright.expiryDate")', "日期控件文案");
  has(DP, 't("copyright.expiryForever")', "「永久」文案");
  has(DP, 't("copyright.expired")', "过期提示");
  has(DP, "{expiry && (", "清除按钮门控");
  has(DP, 'aria-label={t("copyright.clearExpiry")}', "清除按钮 aria-label");
});

test("D-035 / D-036 加标签：trim + 小写落库、空输入禁用", () => {
  has(DP, "const next = draft.trim().toLowerCase();", "落库前 trim + 小写");
  has(DP, "void setFamilyTags(family, [...tags, next]);", "走 set_tags 那条链路");
  has(DP, "disabled={!draft.trim()}", "空输入禁用 ✓");
  has(ST, "await ipc.setTags(family, tags);", "setFamilyTags → set_tags");
});

test("D-037 移除 chip 只动本族（另一族仍保留）", () => {
  has(DP, "void setFamilyTags(family, tags.filter((x) => x !== tag));", "只写本族的标签数组");
  has(DP, 'aria-label={t("tag.removeAria", { tag })}', "移除按钮 aria-label");
});

test("D-038 chip 不加 layout 属性（会和 scale 入场互相干扰）", () => {
  has(DP, "exit={{ opacity: 0, scale: 0.85 }}", "入场 / 出场用 scale");
  hasNot(DP, "layout=", "chip 上不许挂 motion 的 layout 投影");
});

test("D-039 / D-040 到期入口：自动标签不给日期、波及 ≥2 族每次点都问", () => {
  has(DP, "const expirable = canSetExpiry(tag);", "到期入口按名字判定");
  has(DP, "if (expiryNeedsConfirm(n) && !tagExpiry[tag]) {", "≥2 族且未定过日期 → 先问");
  has(DP, 't("tag.expiryWarnOk")', "继续");
  has(DP, 't("tag.expiryWarnCancel")', "取消");
  hasNot(DP, "expiryWarnAsked", "没有「问过就记住」的机制");
});

test("D-042 / D-043 / D-044 挑标签面板：角标、搜索回车提交、关闭清勾选", () => {
  has(DP, 'aria-label={t("tag.pickAria")}', "入口 aria-label");
  has(DP, 't("tag.pickOpen")', "入口文案");
  has(DP, "{addable > 0 && <span className=\"tag-pick-badge tabular\">{addable}</span>}", "角标 = 还能加几个");
  has(DP, 'placeholder={t("tag.pickSearch")}', "搜索框");
  has(DP, "if (e.key === \"Enter\" && picked.length > 0) commitPicked();", "Enter 提交已勾项");
  has(DP, "fitPicker();", "打开时把面板滚到完整可见");
  const close = slice(DP, "const closePicker = useCallback(() => {", "}, []);");
  assert.ok(close.includes("setPicked([]);"), "关闭要清勾选");
  has(DP, 'aria-label={t("tag.pickClose")}', "关闭按钮 aria-label");
});

test("D-045 / D-046 已应用项显示勾 + 禁用；空态两态不混用", () => {
  has(DP, "disabled={applied}", "已在本族上的项不可点");
  has(DP, 'title={applied ? t("tag.pickApplied") : undefined}', "已应用说明");
  has(DP, 'available.length === 0 ? t("tag.pickEmpty") : t("tag.pickNoMatch")', "两种空态分开");
});

test("D-047 添加按钮的 disabled 判据 = 勾选数 0", () => {
  has(DP, 'className="tag-picker-add" disabled={picked.length === 0}', "判据");
  has(DP, "void setFamilyTags(family, next);", "批量写入同一条链路");
});

test("D-048 / D-049 自动标签否决与恢复", () => {
  has(DP, "onClick={() => denyAutoTag(family, d.tag)}", "× = 不再建议");
  has(DP, 't("tag.rejectAuto", { tag: d.tag })', "否决按钮文案");
  has(DP, "onClick={() => clearAutoTagDenials(family)}", "恢复入口");
  has(DP, 't("tag.restoreAuto", { count: autoDenied!.length })', "恢复文案");
  has(ST, "denyAutoTag: (family, tag) => {", "写否决名单");
  has(ST, "persistPrefs(() => useFontStore.getState());", "否决名单落盘");
});

test("D-050 备注无变化不写盘", () => {
  has(DP, "onBlur={() => draft !== saved && void setFamilyNote(family, draft)}", "有变化才写");
  has(DP, 'placeholder={t("note.placeholder")}', "占位文案");
  has(DP, 'aria-label={t("note.aria")}', "aria-label");
});

test("D-051 移到回收站：整族、系统族不渲染按钮", () => {
  has(DP, 'const canUninstall = family?.faces.some((f) => f.source !== "system") ?? false;', "全是系统字面则不渲染");
  has(DP, "onClick={() => void uninstallFamily(family.name)}", "整族进回收站");
  has(DP, 't("detail.moveToTrash")', "按钮文案");
  has(DP, 'data-hint="hint.uninstall"', "悬停提示");
});

test("D-053 ~ D-056 标签栏：只认手点图钉、清除筛选、>8 才有过滤框、localStorage 落盘", () => {
  has(TD, "const showingPinned = pinned;", "「已固定」只认用户亲手点的图钉");
  has(TD, 't("tag.pinHint")', "未固定提示");
  has(TD, 't("tag.pinnedHint")', "已固定提示");
  has(TD, 'aria-label={t("tag.filterClear")}', "清除筛选 aria-label");
  const filterX = slice(TD, 'aria-label={t("tag.filterClear")}', "</span>");
  assert.ok(
    filterX.includes('setNav({ kind: "library" });'),
    "× = 回字体库（setNav library）",
  );
  has(TD, "{total > 8 && (", "过滤框渲染门");
  has(TD, "onFocus={() => setFocusHold(true)}", "聚焦期间临时钉住（输入法候选窗）");
  has(TD, 'const PIN_KEY = "zfm.tags.pinned";', "固定状态键名");
  has(TD, 'const CLOSED_KEY = "zfm.tags.groups.closed";', "分组折叠键名");
});

test("D-057 「+ 标签」：没有选中就只提示，有选中对集合批量开局", () => {
  has(TD, 'toast.info(t("toast.tagNeedFonts"), t("toast.tagNeedFontsSub"));', "无选中 → toast");
  has(TD, "setBulkTagFor(targets);", "有选中 → 批量打标签");
  has(TD, 'aria-label={t("tag.addAria")}', "按钮 aria-label");
});

test("D-058 / D-059 标签行：role=option + aria-selected、F2 只对手工标签", () => {
  has(TD, 'role="option"', "行语义");
  has(TD, "aria-selected={activeTag === name}", "选中态");
  has(TD, 'setNav(activeTag === name ? { kind: "library" } : { kind: "tag", tag: name })', "再点一次取消筛选");
  has(TD, '} else if (e.key === "F2" && !isAuto) {', "F2 只对非自动行");
});

test("D-060 / D-061 标签行 ⋯ 与右键菜单：手工 3 项、自动 2 项且危险项换文案", () => {
  has(TD, 'aria-label={t("tag.moreAria", { tag: name })}', "⋯ 的 aria-label");
  has(TD, 'title={t("tag.edit")}', "⋯ 的提示");
  const menu = slice(TD, "const tagMenu = (name: string, x: number, y: number) => {", "openContextMenuAt(x, y, items);");
  assert.ok(menu.includes('t("tag.menuUnfilter")'), "当前正筛选时提供「清除筛选」");
  assert.ok(menu.includes('t("tag.menuOnly", { tag: tagLabel(name, t) })'), "提供「只看该标签」");
  assert.ok(menu.includes("if (!isAuto) {"), "自动标签没有「编辑」项");
  assert.ok(menu.includes('t("tag.deny")'), "自动标签的危险项文案是 tag.deny");
  assert.ok(menu.includes('t("menu.removeTagEverywhere", { tag: name })'), "手工标签的危险项是从全库移除");
  // 2.9.0 Round 2：右键入口与编辑卡统一走确认链（原断言钉的是直连 purgeTag）
  assert.ok(menu.includes("requestPurgeTag(name);"), "手工标签走 requestPurgeTag（先确认）");
});

test("D-062 右键按下即钉住（不是等 contextmenu）", () => {
  has(TD, "if (e.button === 2) setMenuHold(true);", "mousedown 就钉住");
  has(TD, "if (!menuOpen) setMenuHold(false);", "菜单关掉才解除");
});

test("D-063 ~ D-066 分组：折叠持久化、⋯/右键两项、空白右键一项、新建分组", () => {
  has(TD, "saveClosed(next);", "折叠状态落盘");
  has(TD, "const isClosed = !needle && closed.has(g.name);", "有搜索词时全部展开");
  has(TD, "{g.items.reduce((n, m) => n + m.count, 0)}", "分组计数不受折叠影响");
  has(TD, 'aria-label={t("tag.groupEdit")}', "分组 ⋯ 的 aria-label");
  has(TD, 't("tag.groupDissolve")', "解散分组文案");
  // 2.9.0 Round 2：解散分组同样先确认（原断言钉的是直连 deleteTagGroup）
  has(TD, "requestDeleteTagGroup(name)", "解散先请确认");
  const dockMenu = slice(TD, "const dockMenu = (x: number, y: number) => {", "const pickTag");
  assert.equal(
    dockMenu.split("label:").length - 1,
    1,
    "空白处右键只该有 1 项（新建标签分组）",
  );
  assert.ok(dockMenu.includes('t("tag.newGroup")'), "那 1 项是「新建标签分组」");
  has(TD, "void useFontStore.getState().newTagGroup(value);", "Enter 建组");
  has(TD, 'placeholder={t("tag.newGroupPlaceholder")}', "输入框占位");
  const addBox = slice(TD, "const commitGroup = () => {", "const startAddTag");
  assert.ok(addBox.includes("setAdding(false);"), "提交后收起输入框");
});

test("D-067 / D-068 自动标签区：按命名空间分节、点行筛选、不落库", () => {
  has(TD, 't("tag.autoSection")', "自动区标题");
  has(TD, 't("tag.autoSectionHint")', "自动区提示");
  has(TD, "const autoSections = useMemo(() => {", "按命名空间分节");
  has(TD, "namespaceOf(item.name)", "节名来自 tagVocabulary");
  has(
    TD,
    ".filter(([name]) => autoOnly.has(name) && !storedNames.has(name))",
    "自动标签只活在这一帧（不在 state.json 里）",
  );
  has(TD, 'removeTagEverywhere(name)', "自动标签的「不再建议」走同一入口（内部记否决）");
});

test("D-069 改名撞名 = 合并，卡片后续操作按 current", () => {
  has(TD, "const [current, setCurrent] = useState(target.name);", "卡片内部当前名字");
  has(TD, "setCurrent(next);", "改名后同步 current");
  has(TD, "if (isTag) void renameTag(current, next);", "改名走 tag_rename（后端合并）");
});

test("D-070 颜色：10 个语义色键、再点同色 = 清除", () => {
  const palette = slice(TD, "export const TAG_COLORS = [", "] as const;");
  const colors = palette.match(/"[a-z]+"/g) ?? [];
  assert.equal(colors.length, 10, `应有 10 个色键，实际 ${colors.length}`);
  has(TD, "const next = color === c ? null : c;", "同色再点 = 清除");
  has(TD, "if (isTag) void setTagColor(current, next);", "走 tag_set_color");
  has(TD, "export function tagColorClass(color: string | undefined | null): string {", "只存语义键，色值由 class 映射");
});

test("D-072 / D-074 编辑卡新建分组与「完成」：改动即时生效、无保存语义", () => {
  has(TD, "void setTagGroup(current, newGroup.trim());", "新建分组并归组");
  has(TD, 't("tag.done")', "完成按钮");
  assert.ok(
    !/保存/.test(slice(TD, '<div className="tag-edit-foot">', "</motion.div>")),
    "编辑卡里不该出现「保存」",
  );
});

test("D-076 / D-077 对比面板：三路关闭、Esc 只栈顶吃、剩 1 列自动关", () => {
  has(CO, "if (!isTopLayer()) return;", "只栈顶吃 Esc");
  has(CO, "e.stopImmediatePropagation();", "压住下层的 Esc");
  has(CO, "onClick={closeCompare}", "点遮罩关闭");
  has(CO, 'aria-label={t("compare.close")}', "× 关闭");
  has(CO, "if (next.length < 2) closeCompare();", "剩 1 列直接关面板");
  has(CO, 'aria-label={t("compare.remove", { name: family.name })}', "每列一个移除按钮");
});

test("D-078 对比上限 4 列、三档字号 14/24/40 + Aa", () => {
  has(ST, "openCompare: (families) => set({ compare: families.slice(0, 4), comparePicking: false }),", "上限 4");
  has(CO, "const COMPARE_SIZES = [14, 24, 40];", "三档字号");
  has(CO, 't("detail.stylesCount", { count: family.faces.length })', "列内含字面数");
  has(CO, "Aa", "大字预览 Aa");
});

// ═══════════════════════════ 批次 E ═══════════════════════════

test("E-001 / E-002 遮罩关闭、面板内不冒泡、Esc 用 stopImmediatePropagation", () => {
  has(SO, "onClick={() => setSettingsOpen(false)}", "点遮罩关闭");
  has(SO, "onClick={(e) => e.stopPropagation()}", "面板内点击不冒泡");
  has(SO, "e.stopImmediatePropagation();", "Esc 压住同一 target 上的其它监听");
  has(SO, 'window.addEventListener("keydown", onKey, true);', "capture 阶段最上层消费");
});

test("E-003 录制快捷键期间 Esc 不关设置", () => {
  has(SO, "if (recording) return;", "设置自己的 Esc 监听让路给录制监听");
  const rec = slice(SO, "useEffect(() => {\n    if (!openState || !recording) return;", "}, [recording, setQuickbarHotkey]);");
  assert.ok(rec.includes('if (e.key === "Escape") {'), "录制监听自己处理 Esc");
  assert.ok(rec.includes("setRecording(false);"), "Esc = 取消录制");
});

test("E-004 ~ E-007 设置搜索：中英双搜、只过滤导航、不做边打字边跳页、可清空", () => {
  has(SO, 'placeholder={t("settings.searchPlaceholder")}', "搜索框占位");
  has(SO, 'root.querySelectorAll<HTMLElement>(".set-group[data-section]")', "二级命中扫已渲染 DOM");
  has(SO, "row.querySelector(\".settings-label\")", "截图命中行取 .settings-label");
  has(SO, "const show = (key: SettingsSection) => section === key;", "主区只按 section 显示，不随搜索跳页");
  has(SO, 'kw: "通用 常用 language 语言', "通用页中英关键词");
  has(SO, 'kw: "字体库 library', "字体库页中英关键词");
  has(SO, 't("settings.searchClear")', "清空按钮");
});

test("E-008 六个分区齐全，切页同时清空搜索", () => {
  for (const key of [
    "settings.navGeneral",
    "settings.library",
    "settings.navIntegrations",
    "settings.libraryData",
    "settings.appearance",
    "settings.navUpdate",
  ]) {
    has(SO, `label: "${key}"`, `左导航缺 ${key}`);
  }
  has(SO, 'setSettingQuery("");\n                        setSection(item.key);', "切分区顺带清搜索");
});

test("E-009 二级命中点击后滚动到位并闪 1.1s", () => {
  has(SO, 'hit.classList.add("set-row-flash");', "高亮类");
  has(SO, 'window.setTimeout(() => hit.classList.remove("set-row-flash"), 1100);', "1.1s 后摘掉");
  has(SO, "hit.scrollIntoView({ block: \"center\" });", "滚到该行");
});

test("E-010 右上 × 关闭，文案 settings.close", () => {
  has(SO, 'aria-label={t("settings.close")}', "× 的 aria-label");
  has(SO, "onClick={() => setSettingsOpen(false)}", "关闭动作");
});

test("E-011 语言下拉：combobox 语义 + 五个键 + 按空间翻转", () => {
  has(LS, 'role="combobox"', "组合框语义");
  has(LS, "aria-expanded={open}", "展开态");
  has(LS, "aria-activedescendant={open ? `language-option-${active}` : undefined}", "活动项");
  for (const key of ["ArrowDown", "ArrowUp", "Home", "End", 'if (e.key === "Enter" || e.key === " ") {']) {
    assert.ok(src(LS).includes(key), `键盘处理缺 ${key}`);
  }
  has(LS, "const above = below + height + MARGIN > window.innerHeight", "按下方空间决定是否向上翻转");
  has(LS, "createPortal(", "菜单 portal 到 body");
  const esc = slice(LS, "const onKeyDown = (e:", "const moves: Record<string, number>");
  assert.ok(esc.includes('if (e.key === "Escape") {'), "Esc 关菜单");
});

test("E-012 切语言即时生效并落盘", () => {
  has(ST, "setLocalePref: (localePref) => {", "store 入口");
  has(ST, "applyLocalePref(localePref);", "立刻切界面文案");
  has(ST, "persistPrefs(get);", "落盘到 set_prefs");
  has(ST, "localePref: s.localePref,", "localePref 在 persistPrefs 的写入清单里");
});

test("E-013 / E-014 翻译指南与申请语言都指向本项目仓库", () => {
  has(SO, "docs/TRANSLATING.md", "翻译指南链接");
  has(SO, "github.com/706972745/FontManager/issues/new", "issue 新建页");
  has(SO, 't("settings.translateGuide")', "翻译指南按钮");
  has(SO, 't("settings.requestLanguage")', "申请语言按钮");
});

test("E-015 关闭到托盘：开关即写偏好", () => {
  has(SO, "onChange={(on) => setCloseToTray(on)}", "开关 → setCloseToTray");
  has(ST, "setCloseToTray: (closeToTray) => {", "store 入口（内部 persistPrefs）");
});

test("E-018 / E-019 启动最小化不 show、启动恢复不续台账", () => {
  has(APP, "if (!useFontStore.getState().startMinimized) void getCurrentWindow().show();", "启动最小化时不亮窗");
  has(ST, "await ipc.setFontsActive(missing, true, false, false);", "恢复启用传 noSave=false、record=false");
  has(IPC, "record: record ?? true,", "record 参数默认 true，恢复必须显式关");
});

test("E-020 / E-021 / E-022 快捷键录制：capture 拦截、Esc 取消、关面板退出录制", () => {
  has(SO, 't("settings.quickbarHotkeyRecording")', "录制中文案");
  has(SO, "setRecording((v) => !v)", "点一下开始 / 结束录制");
  has(SO, "void setQuickbarHotkey(spec);", "松手即落盘 set_quickbar_hotkey");
  has(SO, "if (!openState) setRecording(false);", "关设置退出录制");
});

test("E-023 快捷键复位：只在「非默认且未录制」时渲染", () => {
  has(SO, "quickbarHotkey.label !== DEFAULT_HOTKEY.label && !recording", "渲染条件");
  has(SO, "onClick={() => void setQuickbarHotkey(DEFAULT_HOTKEY)}", "复位到默认");
  has(SO, 'data-hint-text={t("settings.quickbarHotkeyReset")}', "复位说明");
});

test("E-024 关掉开关后完整界面不响应热键", () => {
  has(APP, "if (!st.quickbarHotkeyOpens) return;", "完整界面侧直接返回");
  has(SO, 'label={t("settings.quickbarHotkeyOpens")}', "开关文案键");
});

test("E-025 / E-026 监视文件夹与导入后自动启用", () => {
  has(SO, "watchEnabled: on", "写 watchEnabled");
  has(IPC, '"set_settings"', "落盘命令");
  has(SO, "autoActivateImports: on", "写 autoActivateImports");
  // 边界在 Rust：len < 64 才自动启用（64 个及以上不自动启用）
  has("src-tauri/src/lib.rs", "state.auto_activate_imports && result.installed.len() < 64", "后端阈值");
});

test("E-028 / E-029 添加监视目录：扫描中禁用、重复静默忽略；默认库走 open_folder", () => {
  has(SO, "disabled={scanning}", "扫描中禁用");
  has(SO, "if (!dir || settings.extraDirs.includes(dir)) return;", "重复目录静默忽略");
  has(SO, ".openFolder(defaultLibDir)", "默认库走 open_folder（不是 reveal_in_folder）");
  hasNot(SO, "revealInFolder", "设置页里不该出现 reveal_in_folder（会落到桌面）");
});

test("E-030 / E-031 自定义库开关视觉降级、库上限 3 两侧一致", () => {
  has(SO, "setCustomDirEnabled(on)", "开关 → setCustomDirEnabled");
  has(SO, 'settings-dim', "关掉时整段降级（不清数据）");
  has(SO, "const MAX_LIBRARY_DIRS = 3;", "前端上限");
  has(SO, "disabled={libraryDirs.length >= MAX_LIBRARY_DIRS}", "满 3 个按钮禁用");
  has("src-tauri/src/store.rs", "pub const MAX_LIBRARY_DIRS: usize = 3;", "后端上限");
});

test("E-032 / E-033 / E-034 / E-035 库列表四项操作", () => {
  has(SO, 'toast.info(t("settings.libraryAlreadyListed"));', "选到已有目录 → 直接切过去并提示");
  has(SO, 't("settings.libraryChangeHint")', "行改指说明");
  has(SO, 't("settings.librarySwitch")', "切换按钮");
  has(SO, 't("settings.librarySwitchHint")', "切换说明");
  has(SO, 't("settings.libraryCurrent")', "当前库显示为标签（不是可点按钮）");
  has(SO, ".openFolder(dir)", "打开库文件夹走 open_folder");
  has(SO, 't("settings.libraryReveal")', "打开库文件夹文案");
  has(SO, "libraryDir: settings.libraryDir === dir ? next[0] : settings.libraryDir,", "移除当前库顺延第一个");
});

test("E-036 ~ E-039 本地 API：回读状态、空值=自动、端口回退、令牌掩码", () => {
  has(SO, "await ipc.apiSetEnabled(on);", "开关命令");
  has(SO, "const s = await ipc.apiStatus();", "写完回读 api_status");
  has(SO, 't("toast.apiOn", { port: String(s.port) })', "成功 toast 带端口");
  has(SO, 'const want = raw === "" ? 0 : Number(raw);', "空值 = 自动（0）");
  has(SO, 'placeholder={t("settings.apiPortAuto")}', "自动端口占位");
  has(SO, 'toast.error(t("toast.apiPortInvalid"));', "非法值 toast");
  has(SO, "setPortDraft(portText(api?.port || api?.requestedPort || 0));", "非法值回填原值");
  has(SO, "const portFellBack =", "端口被占用 → 回退判定");
  has(SO, 't("settings.apiPortFallback"', "回退提示带实际端口");
  has(SO, "function maskToken(token: string): string {", "令牌掩码函数");
  has(SO, "showToken ? api.token : maskToken(api.token)", "默认掩码");
  has(SO, 't("settings.apiReveal")', "显示令牌");
  has(SO, 't("settings.apiHide")', "回掩码");
});

test("E-042 危险操作是两道闸（与关系）", () => {
  has(SO, "await ipc.apiSetDangerous(on);", "总闸命令");
  has(SO, 't("settings.apiDangerous")', "总闸文案");
  has("src-tauri/src/api.rs", "if !cfg.dangerous {", "总闸关着直接拒");
  has("src-tauri/src/api.rs", "if client_allowed(&cfg, &who) {", "还必须在允许清单里");
});

test("E-043 / E-044 危险客户端清单与具名客户端格式校验", () => {
  has(SO, 't("settings.apiDangerousAllow")', "清单标题");
  has(SO, '{ id: "api", name: t("settings.apiClientApi") },', "内置 api 客户端");
  has(SO, '{ id: "mcp", name: t("settings.apiClientMcp") },', "内置 mcp 客户端");
  has(SO, "...plugins.map((p) => ({ id: p.id, name: p.name })),", "每个插件一项");
  has(SO, "...named.map((id) => ({ id, name: id })),", "已存在的具名客户端");
  has(SO, "await ipc.apiSetDangerousAllow(client, on);", "勾选命令");
  has(SO, "/^[a-z0-9._-]+:[a-z0-9._-]+$/.test(id)", "命名格式校验");
  has(SO, 'toast.error(t("settings.apiClientAddBad"));', "不合格 → toast");
});

test("E-045 本地 API 只监听 127.0.0.1", () => {
  has("src-tauri/src/api.rs", "Ipv4Addr::LOCALHOST", "绑回环地址");
  has("src-tauri/src/api.rs", "只监听 127.0.0.1", "文件头声明");
});

test("E-048 重新扫描必须有反馈", () => {
  has(SO, 'toast.error(t("toast.pluginsScanEmpty"));', "没有插件也要说话");
  has(SO, 'toast.success(t("toast.pluginsScanned", { count: String(next.length) }));', "有插件时报数量");
});

test("E-051 ~ E-053 插件行：右键走 plugin_invoke(context-menu)、日志仅出错时、齿轮仅运行时", () => {
  has(SO, 'openPluginMenu(e, p, "plugin-row")', "行右键入口");
  has(PMENU, 'pluginInvoke(p.id, "context-menu", { menu: m.title, source })', "hook 与 payload.source");
  has(SO, 't("settings.pluginsRowHint")', "行提示");
  has(SO, ".logFilePath()", "日志路径");
  has(SO, "ipc.openFile(path)", "用系统程序打开日志");
  has(SO, 't("settings.pluginsOpenLog")', "日志按钮文案");
  has(SO, "disabled={!p.running}", "未运行 → 齿轮禁用");
  has(SO, 't("settings.pluginsSettingsOff")', "禁用说明");
  has(SO, 't("settings.pluginsOpenOne")', "每行的打开插件文件夹");
});

test("E-055 ~ E-057 插件中心面板：进度夹在 0–100、打开只发事件、下载中禁用卸/装", () => {
  has(SO, "Math.min(", "上夹");
  has(SO, "Math.max(", "下夹");
  has(SO, 't("settings.pluginCenterDownloadingShort")', "下载中文案");
  has(SO, "disabled={workshopDownloading}", "下载中禁用");
  has(SO, "window.dispatchEvent(new CustomEvent(OPEN_WORKSHOP_EVENT));", "打开面板与标题栏同一入口");
  has(SO, 't("settings.pluginCenterOpen")', "打开按钮");
  has(SO, "const next = await ipc.workshopPanelUninstall();", "卸载命令");
  has(SO, 't("settings.pluginCenterUninstall")', "卸载文案");
});

test("E-058 面板自动更新：默认开、写 prefs、失败回滚", () => {
  has(PC, "setOn(p?.pluginCenterAutoUpdate !== false);", "缺键 = 默认开");
  has(PC, "ipc.setPrefs({ pluginCenterAutoUpdate: next })", "写 prefs");
  has(PC, ".catch(() => setOn(!next))", "失败回滚");
  has(PC, 't("settings.pluginCenterAutoUpdate")', "开关文案");
});

test("E-059 / E-060 亲和：Linux 不渲染、状态行 2s 轮询且独立订阅", () => {
  has(SO, "{!IS_LINUX && (", "Linux 上这两项不渲染");
  has(SO, "affinityEnabled: on", "开启用后刷新连接状态");
  has(SO, "affinityDeactivateOnQuit: on", "退出停用");
  has(SO, "function AffinityStatusRow() {", "状态行独立组件");
  has(SO, "window.setInterval(() => void pollAffinityLink(), 2000);", "每 2 秒轮询 affinity_link");
  has(SO, 't("settings.affinityConnection")', "状态行文案");
});

test("E-062 / E-064 导出勾选与时间戳：只记整包、本地存储", () => {
  has(SO, 'const EXPORT_FONTS_KEY = "zfm.exportFonts";', "勾选键名");
  has(SO, "localStorage.setItem(EXPORT_FONTS_KEY, next ? \"1\" : \"0\");", "勾选只进 localStorage");
  has(SO, "// 只有「连字体一起导出」才记时间", "纯数据包不记时间");
  has(SO, "localStorage.setItem(LAST_PACK_AT_KEY, String(at));", "整包记录时间戳");
  has(SO, 't("settings.lastPackAt"', "上次打包日期文案");
  has("src-tauri/src/library_pack.rs", "pub const PART_LIMIT: u64 = 2 * 1024 * 1024 * 1024;", "超 2 GiB 自动分卷");
});

test("E-066 / E-069 去重与注册表预览：dry run + 0 个也要有反馈", () => {
  has(SO, 'data-hint="hint.dedupePreview"', "去重预览的悬停键");
  has(SO, 't("settings.dedupePreview")', "去重预览文案");
  has(SO, 'toast.info(t("settings.dedupeNone"), skippedNote);', "0 个时 info（附两类跳过原因）");
  has(SO, "void runDedupe(true)", "预览 = dry run");
  has(SO, 'data-hint="hint.registryRepairPreview"', "注册表预览悬停键");
  has(SO, "void runRegistryRepair(true)", "注册表预览 = dry run");
  has(SO, 't("settings.registryRepairNone")', "0 个时「无需修复」");
});

test("E-071 / E-086 目录名重算：扫描中禁用、执行中不能关、有失败项留在面板", () => {
  has(SO, "onClick={() => setResyncOpen(true)}", "打开对话框（默认只预演）");
  has(SO, 't("settings.labelResyncOpen")', "入口文案");
  has(LR, "disabled={applying}", "执行中禁用关闭");
  has(LR, 't("labelResync.close")', "关闭按钮");
  has(LR, 't("labelResync.apply", { count: report.changed })', "重命名按钮");
  has(LR, "const r = await ipc.resyncLibraryLabels(false);", "真跑 resync_library_labels(false)");
  has(LR, 't("labelResync.partial", { count: r.changed, failed: r.errors.length })', "部分成功 toast");
  has(LR, "setReport(r);", "有失败项就把结果留在面板上（不关窗）");
});

test("E-072 / E-075 / E-076 / E-077 / E-079 外观四组控件", () => {
  has(SO, "function radioKeys(e: ReactKeyboardEvent<HTMLDivElement>) {", "方向键 + roving");
  has(SO, "onClick={() => setThemePref(mode)}", "主题单选");
  has(SO, "aria-checked={themePref === mode}", "主题 aria-checked");
  has(APP, "<MotionConfig reducedMotion={motionPref === \"reduced\" ? \"always\" : \"user\"}>", "减弱动效落到 MotionConfig");
  has(SO, 'setTransparencyPref(on ? "reduced" : "full")', "减弱透明度开关");
  has(CSS, ':root[data-transparency="reduced"] .sidebar,', "减弱透明度的样式规则");
  has(CSS, "backdrop-filter: none;", "毛玻璃真的关掉");
  has(SO, '(["auto", 0.8, 0.9, 1, 1.1, 1.25] as const)', "界面缩放 6 档");
  has(SO, 't("settings.uiScaleAutoSub", { percent: Math.round(appliedScale * 100) })', "自动档显示实际百分比");
  has(IPC, '"set_ui_scale"', "缩放命令名");
  has(SO, '(["off", "subtle", "on"] as const)', "音效 3 档");
});

test("E-073 / E-074 边框：5 档互斥、无边框 = 宽度 0px、主窗与速览分开", () => {
  const presets = slice(FG, "const PRESETS:", "];");
  assert.equal(
    (presets.match(/key: "settings\.glow/g) ?? []).length,
    5,
    "应有 5 档（4 色 + 无边框）",
  );
  for (const key of [
    "settings.glowAccent",
    "settings.glowInk",
    "settings.glowPaper",
    "settings.glowGray",
    "settings.glowNone",
  ]) {
    assert.ok(presets.includes(key), `色板缺 ${key}`);
  }
  has(FG, "aria-checked={on}", "5 档互斥的 aria 表达");
  has(ST, 's.setProperty(widthVar, "0px");', "无边框 = 宽度归零（不是透明色）");
  has(FG, 'pref === "main" ? s.frameGlowMain : s.frameGlowQuick', "主窗与速览分开记");
  has(CSS, "--frame-border-w-quick", "速览边框走独立变量");
});

test("E-080 / E-081 自动标签统计与更新自动检查", () => {
  has(SO, 't("settings.autoTagStats", { count: instances, families })', "「N 个自动标签覆盖 M 族」");
  has(SO, "setAutoTagEnabled(on)", "开关写入");
  has(DP, "autoTagEnabled && (autoTags?.length ?? 0) > 0", "关掉后详情页自动标签区消失");
  has(US, "ipc.setPrefs({ updateCheck: on })", "更新自动检查写 prefs");
  has(APP, "if (prefs?.updateCheck === false) return;", "关掉后连版本号都不查");
});

test("E-082 / E-083 / E-084 更新：手点失败要可见、双态安装、一次性锁、跳过此版本", () => {
  has(US, "await ipc.checkUpdate(force);", "check_update(force)");
  has(US, 'busy ? t("settings.updateChecking") : t("settings.updateCheck")', "检查中文案 + 按钮禁用");
  has(US, "if (force && !silent) toast.error(t(\"settings.updateFailed\"), String(e));", "手点失败必须可见");
  has(US, "const installLock = useRef(false);", "一次性锁");
  has(US, "if (progress || installLock.current) return;", "连点直接挡掉");
  has(US, "await ipc.updateDownload(", "下载命令");
  has(US, "await ipc.updateInstall(path, cur.sha256, cur.latest);", "静默安装命令");
  has(US, 't("settings.updateInstallNow")', "可自动装文案");
  has(US, 't("settings.updateDownload")', "装不了 → 打开发布页文案");
  has(US, "{!downloading && (", "下载中整块隐藏");
  has(US, "setPrefs({ updateSkipped: info.latest })", "跳过此版本落 prefs");
  has(US, "{info?.hasUpdate && !info.skipped && !downloading && (", "跳过按钮门控");
});

test("E-085 底栏：版本行纯展示、重播导览、完成；全面板没有保存/应用按钮", () => {
  has(US, 't("settings.updateCurrent")', "版本行文案");
  has(SO, "useFontStore.getState().startTour();", "重播导览 = 关设置 + startTour");
  has(SO, 't("settings.replayTour")', "重播导览按钮");
  has(SO, 't("settings.done")', "完成按钮");
  has(SO, 't("settings.instantApply")', "底栏说明「即时生效」");
  hasNot(SO, "settings.save", "不该有保存按钮的键");
  hasNot(SO, "settings.apply", "不该有应用按钮的键");
});

test("E-087 运行时管理：确认/告警走 window.confirm/alert，IPC 命令名正确", () => {
  has(RM, "window.confirm(", "删除前确认（现状）");
  has(RM, "window.alert(String(e))", "失败提示（现状）");
  has(IPC, '"runtime_delete"', "删除命令名");
  has(IPC, '"runtime_download"', "下载命令名");
  has(IPC, '"runtimes_status"', "状态命令名");
});
