import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * 批次 A（2.9.0 发版测试方案 §1）——窗口框架与标题栏的**源码契约**。
 *
 * 只覆盖 `docs/qa/2.9.0-batch-A-C.md` 里判为 PASS 的条目，一条用例对应一个方案 ID。
 * 判定方式与既有 `tests/*Contract.test.ts` 一致：读源码 / 样式做断言，不跑 DOM、不跑 WebView2。
 *
 * 三条纪律（与方案 §0.1 一致）：
 * ① 断言**可观察量**（标识符、键名、CSS 字面值、行号段），不写「显示正常」这类不可判定表述；
 * ② `mustNot` 检查先剥注释 —— 本项目注释里大量引用反例代码，不去注释会自伤；
 * ③ 运行期人工项（A-002 / A-017 / A-020 / A-031 / A-034）**不在这里**凑自动化，
 *    见报告末尾「待组长真机清单」。
 */

const read = (p: string) => readFileSync(p, "utf8");

/** 只看代码：剥掉块注释与整行行注释（方案要求的「不出现某标识符」都按这个口径判）。 */
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

function must(file: string, re: RegExp, note: string): RegExpMatchArray {
  const m = read(file).match(re);
  assert.ok(m, `${file} 未匹配 ${re} —— ${note}`);
  return m;
}

function mustCode(file: string, re: RegExp, note: string): RegExpMatchArray {
  const m = code(read(file)).match(re);
  assert.ok(m, `${file}（剔注释后）未匹配 ${re} —— ${note}`);
  return m;
}

function mustNotCode(file: string, re: RegExp, note: string) {
  assert.equal(code(read(file)).match(re), null, `${file} 不应出现 ${re} —— ${note}`);
}

const TITLEBAR = "src/components/Titlebar.tsx";
const APP = "src/App.tsx";
const CSS = "src/app.css";

test("A-001 品牌区可拖拽且不拦截点击", () => {
  must(TITLEBAR, /<div className="titlebar-brand" data-tauri-drag-region>/, "品牌区根节点带 drag region");
  const src = read(TITLEBAR);
  const brand = src.slice(src.indexOf('className="titlebar-brand"'), src.indexOf('className="titlebar-controls"'));
  assert.equal(brand.match(/onPointerDown/g), null, "品牌区子树内不许有 onPointerDown");
  assert.ok(src.match(/data-tauri-drag-region/g)!.length >= 3, "标题栏 / 品牌区 / 标题文字三处都是拖拽区");
});

test("A-003 未装插件中心时整块不渲染", () => {
  must(TITLEBAR, /if \(!installed\) return null;/, "PluginCenterButton 未装直接返回 null");
  must(TITLEBAR, /const installed = useWorkshopInstalled\(\);/, "判定来源是 useWorkshopInstalled");
});

test("A-004 插件中心按钮只发事件（不自己取址）", () => {
  must(TITLEBAR, /window\.dispatchEvent\(new CustomEvent\(OPEN_WORKSHOP_EVENT\)\)/, "只 dispatch 事件");
  mustNotCode(TITLEBAR, /workshop_panel_url/, "取址只能在 PanelHost，单一入口约束");
});

test("A-005 扫描中重扫按钮禁用且 aria-label 取 top.rescan", () => {
  must(TITLEBAR, /disabled=\{scanning\}/, "扫描中禁用");
  must(TITLEBAR, /aria-label=\{t\("top\.rescan"\)\}/, "无障碍名走 top.rescan");
  must(TITLEBAR, /const scanning = useFontStore\(\(s\) => s\.phase === "scanning"\);/, "禁用判据是 phase");
});

test("A-006 减少动效下重扫图标改 CSS 慢转（3s）", () => {
  // 方案笔误：这里的分支变量叫 `slowSpin`，不是 `noMotion`（见报告「方案缺陷」）
  must(TITLEBAR, /const slowSpin = systemReduce \|\| motionPref === "reduced";/, "系统/设置双通道合成 slowSpin");
  must(TITLEBAR, /rescan-spin-slow/, "减少动效时挂 CSS 类而不是 motion rotate");
  must(TITLEBAR, /animate=\{scanning && !slowSpin \? \{ rotate: 360 \}/, "只在非慢转时用 motion 的 rotate");
  must(CSS, /\.rescan-spin-slow \{\s*animation: online-spin 3s linear infinite;/, "慢转周期 3s");
});

test("A-007 导入文件夹 busy 中禁用，名字取 top.importFolder", () => {
  must(TITLEBAR, /disabled=\{busy\}/, "busy 中禁用");
  must(TITLEBAR, /aria-label=\{t\("top\.importFolder"\)\}/, "无障碍名");
});

test("A-008 导入语义是复制（源目录保留）", () => {
  must(TITLEBAR, /await installPaths\(\[dir\], "copy"\);/, '第 2 实参字面量必须是 "copy"');
});

test("A-009 速览按钮：setQuickbar(true) + 导览靶子", () => {
  must(TITLEBAR, /onClick=\{\(\) => void setQuickbar\(true\)\}/, "调 setQuickbar(true)");
  must(TITLEBAR, /data-tour="quickbar"/, "导览靶子");
});

test("A-010 设置按钮：setSettingsOpen(true) + 导览靶子", () => {
  must(TITLEBAR, /onClick=\{\(\) => setSettingsOpen\(true\)\}/, "调 setSettingsOpen(true)");
  must(TITLEBAR, /data-tour="settings"/, "导览靶子");
});

test("A-011 最小化不看 closeToTray", () => {
  must(TITLEBAR, /onClick=\{\(\) => void win\.minimize\(\)\}/, "直接最小化");
  mustNotCode(TITLEBAR, /closeToTray/, "最小化路径不读该设置");
});

test("A-012 最大化走 toggleMaximize，dataset 由 onResized 同步", () => {
  must(TITLEBAR, /onClick=\{\(\) => void win\.toggleMaximize\(\)\}/, "标题栏调用");
  must(APP, /\.onResized\(sync\)/, "监听 resize");
  must(APP, /document\.documentElement\.dataset\.maximized = v \? "true" : "false";/, "写 data-maximized");
});

test("A-013 最大化去内缩、去圆角、去边框色", () => {
  must(CSS, /:root\[data-maximized="true"\] \{\s*--frame-inset: 0px;\s*\}/, "内缩归零");
  must(CSS, /:root\[data-maximized="true"\] \.app-frame \{\s*border-radius: 0;\s*border-color: transparent;\s*\}/, "圆角与边框色一起收");
});

test("A-014 边框令牌基线（内缩 0 + border-box + 1px 边框）", () => {
  must(CSS, /--frame-inset: 0px;/, ":root 内缩令牌");
  must(CSS, /\.app-frame \{[^}]*box-sizing: border-box;/, "border-box");
  must(
    CSS,
    /border: var\(--frame-border-w-main, 1px\) solid var\(--frame-border-main, var\(--accent-a\)\);/,
    "边框读设置页令牌",
  );
});

test("A-015 圆角同源且无硬编码半径", () => {
  must(CSS, /\.app-frame \{[^}]*border-radius: var\(--qb-radius, 8px\);/, ".app-frame 与速览同源");
  must(CSS, /\.qb-frame[^{]*\{[^}]*border-radius: var\(--qb-radius, 8px\);/, ".qb-frame 同源");
  assert.ok(read(CSS).match(/var\(--qb-radius/g)!.length >= 6, "多处共用同一颗圆角令牌");
  mustNotCode(CSS, /\.app-frame \{[^}]*border-radius: \d+px/, "不许硬编码半径");
});

test("A-016 边框色 5 档，none 走宽度归零，主窗/速览分开", () => {
  must("src/components/FrameGlowPicker.tsx", /const PRESETS[\s\S]{0,600}?FRAME_GLOW_NONE/, "色板含 none 档");
  const picker = read("src/components/FrameGlowPicker.tsx");
  assert.equal((picker.match(/key: "settings\.glow/g) ?? []).length, 5, "正好 5 档");
  must("src/state/fontStore.ts", /s\.setProperty\(widthVar, "0px"\);/, "none 时宽度归零，不是透明色");
  must("src/state/fontStore.ts", /const colorVar = `--frame-border-\$\{which\}`;/, "颜色变量按 which 分主窗/速览");
  must("src/state/fontStore.ts", /applyFrameBorder\("main", v\)/, "主窗写 main");
});

test("A-018 批量中关窗不退出，靠 BATCH_RUNNING 拦开关窗", () => {
  must("src/state/fontStore.ts", /await ipc\.setBatchRunning\(true\);/, "批量开始置位");
  must("src/state/fontStore.ts", /await ipc\.setBatchRunning\(false\);/, "批量结束复位");
  must("src-tauri/src/lib.rs", /static BATCH_RUNNING: std::sync::atomic::AtomicBool/, "原生侧标记");
  must("src-tauri/src/lib.rs", /if tray_ok && \(busy \|\| close_to_tray_enabled\(&handle\)\) \{\s*api\.prevent_close\(\);/, "批量中拦关闭并藏进托盘");
});

test("A-019 渲染 8 个缩放手柄", () => {
  const grips = read("src/components/ResizeGrips.tsx");
  assert.equal((grips.match(/dir: "(North|South|West|East|NorthWest|NorthEast|SouthWest|SouthEast)"/g) ?? []).length, 8, "4 边 + 4 角");
  must(APP, /<ResizeGrips \/>/, "完整界面挂载");
});

test("A-021 形变期间锁 body 并夹住内容尺寸", () => {
  must(APP, /document\.body\.classList\.toggle\("is-morphing", on\)/, "body 加 is-morphing");
  must(APP, /className=\{morph \? "app-frame morph-fade" : "app-frame"\}/, "形变时挂 morph-fade");
  must(CSS, /max-width: calc\(100% - var\(--frame-inset\) \* 2\);/, "内容被 max-* 夹在窗口内");
});

test("A-022 形变期间不播入场动画", () => {
  must(APP, /initial=\{intro && !morph \? \{ opacity: 0 \} : false\}/, "形变时 initial 为假");
  must(APP, /transition=\{intro && !morph \? easeTop : INTRO_OFF\}/, "形变时走 INTRO_OFF");
});

test("A-023 morph-fade 只淡直接子节点", () => {
  must(CSS, /\.morph-fade > \* \{\s*animation: morph-fade 240ms cubic-bezier\(0\.4, 0, 0\.2, 1\) 20ms both;/, "时长/曲线/延迟");
});

test("A-024 动效令牌值", () => {
  const springs = read("src/design/springs.ts");
  const pick = (name: string) => {
    const m = springs.match(new RegExp(`export const ${name}: Transition = \\{([^}]*)\\};`));
    assert.ok(m, `${name} 缺失`);
    return m![1];
  };
  assert.match(pick("spring"), /stiffness: 300, damping: 30, mass: 1/);
  assert.match(pick("springSnappy"), /stiffness: 500, damping: 35/);
  assert.match(pick("springSoft"), /stiffness: 180, damping: 24/);
  assert.match(pick("springBouncy"), /stiffness: 560, damping: 24/);
  assert.match(pick("easeTop"), /duration: 0\.2, ease: \[0\.32, 0\.72, 0, 1\]/);
  assert.match(pick("scrimFade"), /duration: 0\.18/);
  must("src/design/springs.ts", /STAGGER_CAP = 14;/, "错峰上限 14 项");
  must("src/design/springs.ts", /STAGGER_STEP = 0\.04;/, "每项 40ms");
  must("src/design/springs.ts", /Math\.min\(index, STAGGER_CAP\) \* STAGGER_STEP/, "之后钉在 14×40ms");
});

test("A-025 reduced-motion 双通道（系统 + 设置各一条）", () => {
  const app = read(APP);
  const cfg = app.match(/<MotionConfig reducedMotion=\{motionPref === "reduced" \? "always" : "user"\}>/g) ?? [];
  assert.equal(cfg.length, 2, "速览分支与完整界面分支各一条");
  // 系统通道由 motion 的 "user" 走 prefers-reduced-motion；设置通道由 "always" 接管
  assert.match(cfg[0], /"always" : "user"/);
});

test("A-026 减少动效下四处显式直给终态", () => {
  // 行号是「锚点」不是断言本身：2.9.0 的修复给 DetailPanel / QuickBar 加了注释与派生值，
  // 这两个数字随之平移（1152→1154、233→243），断言的内容仍是同一句 noMotion 判据。
  const files = [
    ["src/components/FamilyCard.tsx", 91],
    ["src/components/DetailPanel.tsx", 1154],
    ["src/components/QuickBar.tsx", 244],
    ["src/components/Onboarding.tsx", 263],
  ] as const;
  for (const [file, line] of files) {
    const lines = read(file).split("\n");
    assert.match(
      lines[line - 1],
      /const noMotion = systemReduce \|\| motionPref === "reduced";/,
      `${file}:${line} 应有 noMotion 判据`,
    );
  }
  must("src/components/FaceListExpansion.tsx", /export function faceListExpandTransition|faceListExpandTransition\(noMotion\)/, "字重展开高度动画也接 noMotion");
});

test("A-028 顶层弹层开着时全局快捷键整段让路", () => {
  must(APP, /function topLayerOpen\(\): boolean \{[\s\S]{0,400}?overlayOpen\(\)/, "overlayRegistry 登记项计入判据");
  must(APP, /if \(topLayerOpen\(\)\) return;/, "其余全局键在此整体返回");
  must("src/lib/usePopoverMenu.ts", /overlayRegistry|registerOverlay/, "下拉菜单登记表");
});

test("A-029 弹层互斥：设置开着时 Ctrl+K 不叠命令面板", () => {
  must(APP, /if \(e\.key === "k" && \(e\.metaKey \|\| e\.ctrlKey\)\) \{[\s\S]{0,200}?if \(topLayerOpen\(\)\) return;/, "已有顶层弹层就返回");
  must(APP, /if \(st\.paletteOpen\) \{\s*st\.setPaletteOpen\(false\);/, "允许用来关掉自己");
});

test("A-030 6 个主弹层都装了焦点陷阱", () => {
  const files = [
    "src/components/SettingsOverlay.tsx",
    "src/components/CommandPalette.tsx",
    "src/components/ShortcutsOverlay.tsx",
    "src/components/CompareOverlay.tsx",
    "src/components/BulkTagPrompt.tsx",
    "src/components/DestructiveConfirmDialog.tsx",
  ];
  for (const f of files) must(f, /useFocusTrap/, `${f} 应调用 useFocusTrap`);
});

test("A-032 骨架屏与空态的分界", () => {
  must(APP, /if \(phase === "scanning" && fonts\.length === 0\) return <ScanSkeleton \/>;/, "扫描中且无种子 → 骨架屏");
  must(APP, /families\.length === 0 \? \(\s*<EmptyLibrary/, "否则 0 族 → 空态");
  must(APP, /Array\.from\(\{ length: 6 \}/, "骨架 6 片");
});

test("A-033 启动页交接失败时前端自己 show 主窗", () => {
  must(APP, /void ipc\.splashDone\(\)\.catch\(/, "splash_done 带 catch");
  must(APP, /if \(!useFontStore\.getState\(\)\.startMinimized\) void getCurrentWindow\(\)\.show\(\);/, "catch 里自己显示主窗");
  must(APP, /let splashHandedOff = false;/, "交接只发生一次");
});
