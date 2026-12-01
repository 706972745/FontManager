import { open, save } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, BookOpen, Cloud, DatabaseBackup, Eye, FileText, FolderOpen, FolderSync, Info, Keyboard, KeyRound, Languages, MessageSquarePlus, Minimize2, PackageOpen, Palette, Plug, Power, Puzzle, RefreshCw, Scaling, Search, Settings, Sparkles, SunMoon, Trash2, Volume2, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { BlinkCaretInput } from "../design/primitives/BlinkCaretInput";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { LoaderCircle } from "lucide-react";
import { ArtIcon } from "./ArtIcon";
import { OPEN_WORKSHOP_EVENT } from "./PanelHost";
import { PillToggle } from "../design/primitives/PillToggle";
import { scrimFade, springSoft } from "../design/springs";
import { subscribeAsync } from "../lib/asyncSubscription";
import { ipc, type PluginInfo, type WorkshopPanelStatus } from "../lib/ipc";
import { openPluginMenu, openPluginSettings } from "../lib/pluginMenu";
import { refreshPluginList } from "../lib/pluginMenuBridge";
import { toast } from "../design/primitives/Toast";
import { familiesFor, useFontStore } from "../state/fontStore";
import { useFocusTrap } from "../lib/useFocusTrap";
import { useModalLayer } from "../lib/modalLayer";
import { useT, type TKey } from "../lib/i18n";
import { LanguageSelect } from "./LanguageSelect";
import { FrameGlowPicker } from "./FrameGlowPicker";
import { LabelResyncDialog } from "./LabelResyncDialog";
import { RuntimeManager } from "./RuntimeManager";
import { PluginCenterAutoUpdate } from "./PluginCenterAutoUpdate";
import { UpdateSection } from "./UpdateSection";
import { APP_LICENSE, displayVersion } from "../lib/version";
import { DEFAULT_HOTKEY, hotkeyFromEvent } from "../lib/hotkey";

const IS_LINUX = navigator.platform.toUpperCase().includes("LINUX");

/**
 * 语言相关的两个入口都指向**本项目自己的**仓库（2026-11-08 用户要求）：
 * 「申请添加语言」直接落到 FontManager 的 issue 新建页 —— 就是「给我的 GitHub 留言」，
 * 用户不用再自己找仓库。别改成任何旧项目的地址：留言会跑到别人那儿去。
 */
const TRANSLATE_GUIDE_URL =
  "https://github.com/706972745/FontManager/blob/main/docs/TRANSLATING.md";

const REQUEST_LANGUAGE_URL = "https://github.com/706972745/FontManager/issues/new";

/**
 * 插件中心的来源仓库（插件中心 M1，v3）：社区插件清单（index.json）与面板发布包
 * 都在这个仓库里。（2026-11-15：官方插件仓的外链常量已随「获取更多插件」一行一起删除，
 * 官方插件同样在插件中心里展示、下载。）
 */
const PLUGIN_CENTER_REPO_URL = "https://github.com/706972745/Manager-Workshop";

/** 「导出时连字体一起打包」的记忆位（本机习惯，不进 state.json） */
const EXPORT_FONTS_KEY = "zfm.exportFonts";
/**
 * 最近一次「连字体文件一起导出」完成的时间（毫秒时间戳，本机记录）。
 * 用户 2026-11-10 要求：勾了「同时导出字体文件」时，在这条设置旁边显示上次导出的年月日，
 * 便于判断「上次搬家是什么时候、这次要不要再导一遍」。
 * 与 EXPORT_FONTS_KEY 一样存 localStorage：这是本机使用痕迹，不属于字体库数据。
 */
const LAST_PACK_AT_KEY = "zfm.lastExportPackAt";

/** 只到「年月日」的本地时间串（2026-11-10）：用户要的粒度就是天 */
function fmtYmd(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 最多保存几个字体库地址（与后端 store::MAX_LIBRARY_DIRS 一致） */
const MAX_LIBRARY_DIRS = 3;

/** 设置面板的六个页（左侧导航）。只决定「哪些卡片显示」，不改变任何设置项的含义 */
type SettingsSection = "general" | "library" | "integrations" | "data" | "appearance" | "update";

const SETTINGS_NAV: {
  key: SettingsSection;
  label: TKey;
  icon: LucideIcon;
  /** 搜索命中用的额外关键词（中文 + 英文，用户会两种都试） */
  kw: string;
}[] = [
  {
    key: "general",
    label: "settings.navGeneral",
    icon: Settings,
    kw: "通用 常用 language 语言 系统 system 托盘 tray 开机 autostart 启动 最小化 速览 quickbar 快捷键 hotkey 恢复",
  },
  {
    key: "library",
    label: "settings.library",
    icon: FolderSync,
    kw: "字体库 library 文件夹 folder 目录 监视 watch 自动启用 auto activate 扫描 去重 dedupe 注册表 registry 重名",
  },
  {
    key: "integrations",
    label: "settings.navIntegrations",
    icon: Puzzle,
    kw: "插件 plugin 接口 api 亲和 affinity canvas 在线 online 字体浏览器 网络",
  },
  {
    key: "data",
    label: "settings.libraryData",
    icon: DatabaseBackup,
    kw: "数据 data 导出 export 导入 import 备份 backup 标签 tags 分组 collections 备注 notes 版权 copyright",
  },
  {
    key: "appearance",
    label: "settings.appearance",
    icon: SunMoon,
    kw: "外观 appearance 主题 theme 动效 motion 透明 transparency 缩放 scale 声音 sound 音效 自动标签 auto tag",
  },
  {
    key: "update",
    label: "settings.navUpdate",
    icon: RefreshCw,
    kw: "更新 update 版本 version 关于 about 引导 tour",
  },
];

/** 保存对话框的默认文件名：ZFonts-2026-11-03.P-FontManager */
function packFileName(now = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `ZFonts-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.P-FontManager`;
}

/**
 * 说明性小字的「悬停版」（2026-11-04 用户要求）。
 *
 * 原来每条设置项下面都压着一行灰色说明，一屏里一半是解释文字，扫读时反而找不到设置项本身。
 * 现在说明收进标题右侧的 ⓘ，悬停 1 秒由全局 <HoverHintHost> 弹出，和项目里其它按钮同一套机制。
 *
 * 边界：**只收「说明」**。连接状态、扫描进度、去重结果这类实时信息必须常驻，
 * 收进悬停里就等于让用户看不见当前状态了。
 */
function SettingHint({ text }: { text: string }) {
  return (
    <span className="settings-hint" data-hint-text={text} role="img" aria-label={text} tabIndex={0}>
      <Info size={12} strokeWidth={1.7} />
    </span>
  );
}

/**
 * 「扫描中」那一行（2026-11-11，用户反馈「设置滚动会卡一下」）。
 *
 * `scanProgress` 每读到一个文件就可能变一次。原来设置面板整体订阅它 ——
 * 扫描进行中打开设置，整个面板（12 个分区、近千行 JSX、16 个 motion 开关）
 * 会跟着每次进度回调重渲染一遍，滚动时的观感就是「一顿一顿」。
 * 抽成独立小组件后，重渲染只发生在这三行文字上。
 */
function ScanProgressLine() {
  const t = useT();
  const scanning = useFontStore((s) => s.phase === "scanning");
  const progress = useFontStore((s) => s.scanProgress);
  if (!scanning) return null;
  return (
    <div className="settings-scanning tabular" role="status" aria-live="polite">
      <LoaderCircle size={13} strokeWidth={1.5} className="settings-scanning-icon" />
      {progress.total > 0
        ? t("scan.reading", { done: progress.done, total: progress.total })
        : t("settings.scanningFolders")}
    </div>
  );
}

/**
 * 「与系统的关联」状态行。同样是高频源：`pollAffinityLink` 每 2 秒把
 * `affinityConnection` 写回 store，面板整体订阅它等于每 2 秒全量重渲染一次 ——
 * 用户滚动时正好撞上，就是那一下卡顿。
 */
function AffinityStatusRow() {
  const t = useT();
  const enabled = useFontStore((s) => s.settings.affinityEnabled);
  const conn = useFontStore((s) => s.affinityConnection);
  const detail = !enabled
    ? t("settings.affinityDisabled")
    : !conn
      ? t("settings.affinityChecking")
      : conn.reachable
        ? `${t("settings.affinityOnline")}${conn.version ? ` · ${conn.version}` : ""} · ${t("settings.affinityDocs", { count: conn.docCount })}`
        : conn.error
          ? `${t("settings.affinityOffline")} · ${conn.error}`
          : t("settings.affinityOffline");
  const dot = !enabled ? "affinity-dot-off" : !conn ? "" : conn.reachable ? "affinity-dot-on" : "affinity-dot-off";
  return (
    <div className="settings-row">
      <div>
        <div className="settings-label">{t("settings.affinityConnection")}</div>
        <div className="settings-sub">{detail}</div>
      </div>
      <span className={`affinity-dot ${dot}`} aria-hidden />
    </div>
  );
}

/**
 * radiogroup 的方向键 + roving tabindex（§5 第 30 条残留）。
 * 全局方向键是「换选中字族」的，不拦住的话在设置里按 ←/→ 动的是背后看不见的列表。
 * 焦点移动即选中（原生 radio 语义），Tab 只在当前选项上停一次。
 */
function radioKeys(e: ReactKeyboardEvent<HTMLDivElement>) {
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
  const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button")].filter(
    (b) => !b.disabled && b.offsetParent !== null,
  );
  if (items.length === 0) return;
  e.preventDefault();
  e.stopPropagation();
  const cur = items.indexOf(document.activeElement as HTMLButtonElement);
  const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
  const next = items[(cur + dir + items.length) % items.length];
  next.focus();
  next.click();
}

/** 端口草稿的显示口径：0 = 自动 → 空串 */
function portText(port: number | undefined): string {
  return port && port > 0 ? String(port) : "";
}

/** 令牌掩码：留头尾各 4 位，中间固定长度（不按真实长度画，免得泄漏位数） */
function maskToken(token: string): string {
  if (token.length <= 10) return "•".repeat(12);
  return `${token.slice(0, 4)}${"•".repeat(16)}${token.slice(-4)}`;
}

/**
 * 自动标签总开关 + 一句实话的统计。
 *
 * 为什么只给一个开关、不给「阈值滑条」：置信度阈值是**校准参数**，不是偏好设置。
 * 用户把它调低换覆盖率，换来的是一批假标签（同事文档 §6.6.4 有真库数字：
 * `form:condensed` 一旦自动生效会一次多出 835 族）。要提覆盖只能改规则，不能放水。
 */
function AutoTagSection() {
  const t = useT();
  const enabled = useFontStore((s) => s.autoTagEnabled);
  const setAutoTagEnabled = useFontStore((s) => s.setAutoTagEnabled);
  const fonts = useFontStore((s) => s.fonts);
  const tags = useFontStore((s) => s.tags);

  // 4000 个族走一遍缓存好的字族表，几十万次字符串比较以内，不值得再上 useMemo
  let families = 0;
  let instances = 0;
  if (enabled) {
    for (const fam of familiesFor(fonts, tags).values()) {
      const list = fam.autoTags;
      if (!list || list.length === 0) continue;
      families += 1;
      instances += list.length;
    }
  }

  return (
    <section className="settings-section">
      <div className="detail-heading">{t("settings.autoTag")}</div>
      <div className="settings-row">
        <div>
          <div className="settings-label">
            <Sparkles size={13} strokeWidth={1.5} /> {t("settings.autoTag")}
            <SettingHint text={t("settings.autoTagSub")} />
          </div>
          <div className="settings-sub tabular">
            {enabled
              ? t("settings.autoTagStats", { count: instances, families })
              : t("settings.autoTagStatsOff")}
          </div>
        </div>
        <PillToggle
          on={enabled}
          onChange={(on) => setAutoTagEnabled(on)}
          label={t("settings.autoTag")}
        />
      </div>
    </section>
  );
}

export function SettingsOverlay() {
  const t = useT();
  const openState = useFontStore((s) => s.settingsOpen);
  // 只有本层在弹层栈顶时才吃 Escape（§5 第 8 条：上层弹窗开着不能把下层关掉）
  const isTopLayer = useModalLayer(openState);
  const setSettingsOpen = useFontStore((s) => s.setSettingsOpen);
  const settings = useFontStore((s) => s.settings);
  const updateSettings = useFontStore((s) => s.updateSettings);
  const motionPref = useFontStore((s) => s.motionPref);
  const setMotionPref = useFontStore((s) => s.setMotionPref);
  const transparencyPref = useFontStore((s) => s.transparencyPref);
  const setTransparencyPref = useFontStore((s) => s.setTransparencyPref);
  const uiScale = useFontStore((s) => s.uiScale);
  const appliedScale = useFontStore((s) => s.appliedScale);
  const setUiScale = useFontStore((s) => s.setUiScale);
  const soundPref = useFontStore((s) => s.soundPref);
  const setSoundPref = useFontStore((s) => s.setSoundPref);
  const themePref = useFontStore((s) => s.themePref);
  const setThemePref = useFontStore((s) => s.setThemePref);
  const scanning = useFontStore((s) => s.phase === "scanning");
  // `scanProgress` 不在这一层订阅：它是每个文件都可能变的，见 <ScanProgressLine />
  const trapRef = useFocusTrap<HTMLDivElement>(openState);
  const [defaultLibDir, setDefaultLibDir] = useState("");
  const closeToTray = useFontStore((s) => s.closeToTray);
  const setCloseToTray = useFontStore((s) => s.setCloseToTray);
  const startMinimized = useFontStore((s) => s.startMinimized);
  const setStartMinimized = useFontStore((s) => s.setStartMinimized);
  const restoreOnLaunch = useFontStore((s) => s.restoreOnLaunch);
  const setRestoreOnLaunch = useFontStore((s) => s.setRestoreOnLaunch);
  const quickbarHotkey = useFontStore((s) => s.quickbarHotkey);
  const setQuickbarHotkey = useFontStore((s) => s.setQuickbarHotkey);
  const quickbarHotkeyOpens = useFontStore((s) => s.quickbarHotkeyOpens);
  const setQuickbarHotkeyOpens = useFontStore((s) => s.setQuickbarHotkeyOpens);
  /** 正在录制新快捷键：这段时间拦截所有按键，别让它们落到页面别处 */
  const [recording, setRecording] = useState(false);
  const [autostart, setAutostart] = useState(false);
  /** 开机自启的读取代次：晚到的旧读取不许覆盖用户刚改的值（§5 第 25 条） */
  const autostartReadGen = useRef(0);
  /** 开机自启的保存代次：只回滚「最后一次」的失败，别把后来成功的值拨回去 */
  const autostartSaveGen = useRef(0);
  /** 保存串行链：连点两下时落盘顺序必须跟点击顺序一致（§5 第 25 条残留） */
  const autostartSaveChain = useRef<Promise<void>>(Promise.resolve());
  const refreshAffinityConnection = useFontStore((s) => s.refreshAffinityConnection);
  const pollAffinityLink = useFontStore((s) => s.pollAffinityLink);
  // `affinityConnection` 不在这一层订阅：每 2 秒轮询一次，见 <AffinityStatusRow />
  /** 目录名重算对话框（版权判定 v7 的迁移入口，默认只预演） */
  const [resyncOpen, setResyncOpen] = useState(false);
  /**
   * 「修复字体注册表重名」的二次确认状态（见下方 onRegistryRepairClick）。
   * `repairArmed` 为 true 时修复按钮的文案变成「确认修复」，再点才真的写注册表；
   * `repairArmTimer` 是自动复位的计时器（面板卸载时必须清掉，否则会对已卸载组件 setState）。
   */
  const [repairArmed, setRepairArmed] = useState(false);
  const repairArmTimer = useRef<number | null>(null);
  /**
   * 「导出时连字体文件一起打包」的选择。
   *
   * 记在本机（localStorage）：这是个使用习惯，不是数据 —— 用户决定搬家一次，
   * 之后每次打开设置都还要重新勾一遍会很烦。默认不勾（导出整包要写几 GB，不能默认干）。
   */
  /**
   * 设置面板左导航（2.3.0 改版，形态照 AssetManager 的偏好设置：左列导航 + 右侧卡片）。
   *
   * 只**换壳**，内容与语义一个字没改：每个分区原来长什么样、写什么文案、改哪些字段，
   * 全部保持原样 —— 用户明确要求「功能还是按 FontManager 来」。
   * 分组是按用途归并的，不是新概念：语言/系统归「常用」，字体库两个分区归「字体库」，
   * 接口/插件/亲和/在线归「插件与集成」，库数据单独一页，外观/声音/自动标签归「外观」，
   * 更新单独一页。
   */
  const [section, setSection] = useState<SettingsSection>("general");
  const [settingQuery, setSettingQuery] = useState("");
  const [exportFonts, setExportFonts] = useState(() => {
    try {
      return localStorage.getItem(EXPORT_FONTS_KEY) === "1";
    } catch {
      return false;
    }
  });
  /** 最近一次「连字体一起导出」的时间；null = 从没导过 */
  const [lastPackAt, setLastPackAt] = useState<number | null>(() => {
    try {
      const raw = Number(localStorage.getItem(LAST_PACK_AT_KEY));
      return Number.isFinite(raw) && raw > 0 ? raw : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    // 设置面板关掉时一并收掉子对话框：不然它会浮在一个已经消失的面板上方
    if (!openState) setResyncOpen(false);
    // 关面板时「修复注册表」的武装状态也一起复位：下次打开设置不该一进来就是
    // 「确认修复」的待确认状态（计时器同样要清，不然它会对已复位/已卸载的组件 setState）
    if (!openState) {
      setRepairArmed(false);
      if (repairArmTimer.current !== null) {
        window.clearTimeout(repairArmTimer.current);
        repairArmTimer.current = null;
      }
    }
  }, [openState]);

  useEffect(
    () => () => {
      // 组件真的卸载时计时器还在跑 → 清掉，避免对已卸载组件 setState
      if (repairArmTimer.current !== null) {
        window.clearTimeout(repairArmTimer.current);
        repairArmTimer.current = null;
      }
    },
    [],
  );

  // ── 1.3.0：本地 API 与插件 ──
  const [api, setApi] = useState<Awaited<ReturnType<typeof ipc.apiStatus>> | null>(null);
  const [plugins, setPlugins] = useState<Awaited<ReturnType<typeof ipc.pluginsList>>>([]);
  const [apiBusy, setApiBusy] = useState(false);
  /** 令牌默认藏起来：设置页常开在边上，明文令牌容易被旁人 / 录屏带走 */
  const [showToken, setShowToken] = useState(false);
  const [portDraft, setPortDraft] = useState("");

  // ── 插件中心面板（v3）：装 / 卸 / 开面板 ──
  const [workshopPanel, setWorkshopPanel] = useState<WorkshopPanelStatus | null>(null);
  const [workshopDownloading, setWorkshopDownloading] = useState(false);
  const [workshopProgress, setWorkshopProgress] = useState({ received: 0, total: 0 });

  /** 面板装好 / 卸掉后：告诉侧栏「入口该显不显」 */
  const announceWorkshopPanel = () => {
    window.dispatchEvent(new CustomEvent("workshop-panel-changed"));
  };

  const downloadWorkshopPanel = async () => {
    setWorkshopDownloading(true);
    setWorkshopProgress({ received: 0, total: 0 });
    try {
      const next = await ipc.workshopPanelDownload();
      setWorkshopPanel(next);
      announceWorkshopPanel();
      toast.success(t("toast.pluginCenterPanelInstalled", { version: next.version ?? "?" }));
    } catch (err) {
      toast.error(t("toast.pluginCenterPanelFailed"), String(err));
    } finally {
      setWorkshopDownloading(false);
    }
  };

  const uninstallWorkshopPanel = async () => {
    setWorkshopDownloading(true);
    try {
      const next = await ipc.workshopPanelUninstall();
      setWorkshopPanel(next);
      announceWorkshopPanel();
      toast.success(t("toast.pluginCenterPanelUninstalled"));
    } catch (err) {
      toast.error(t("toast.pluginCenterPanelFailed"), String(err));
    } finally {
      setWorkshopDownloading(false);
    }
  };

  const openWorkshopPanel = async () => {
    // 2026-11-19：不再新开窗口，改为在主窗口内以遮罩层打开（与设置面板同尺寸同位置）。
    // 遮罩层与单例去重在 `PanelHost`；两个入口（标题栏 / 这里）共用同一个事件。
    window.dispatchEvent(new CustomEvent(OPEN_WORKSHOP_EVENT));
  };

  useEffect(() => {
    if (!openState) return;
    let alive = true;
    void ipc
      .workshopPanelStatus()
      .then((s) => {
        if (alive) setWorkshopPanel(s);
      })
      .catch(() => {});
    // 下载进度：后端在下载 / 解压两个阶段各发一次
    const off = subscribeAsync(
      () =>
        listen<{ phase: string; received: number; total: number }>("workshop:progress", (e) => {
          if (!alive) return;
          if (e.payload.phase === "done") {
            setWorkshopProgress({ received: e.payload.total, total: e.payload.total });
            return;
          }
          setWorkshopProgress({ received: e.payload.received, total: e.payload.total });
        }),
      {
        onError: () => {
          /* 原语失败 = 只是不显示下载进度，不影响面板装/卸本身 */
        },
      },
    );
    return () => {
      alive = false;
      off();
    };
  }, [openState]);

  useEffect(() => {
    if (!openState) return;
    let alive = true;
    void ipc
      .apiStatus()
      .then((s) => {
        if (!alive) return;
        setApi(s);
        setPortDraft(portText(s.port || s.requestedPort || 0));
      })
      .catch(() => {});
    void ipc.pluginsList().then((p) => alive && setPlugins(p)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [openState]);

  /**
   * 插件中心面板里装/卸插件时，主程序会广播 `plugins:changed`。
   *
   * `App.tsx` 已经听了这条事件（喂右键菜单缓存 + 搜索建议 store），但**设置页自己
   * 还留着一份 `plugins` 局部状态**，不跟 store 走 —— 于是「面板里刚下完、设置里
   * 插件清单还是旧的，得关掉设置重开才看得见」（用户 2026-11-16）。这里补一条同样的
   * 订阅，只在本面板打开时挂着，避免常驻监听白刷 IPC。
   */
  useEffect(() => {
    if (!openState) return;
    let alive = true;
    const off = subscribeAsync(
      () =>
        listen("plugins:changed", () => {
          // 走 `refreshPluginList` 而不是直接 `ipc.pluginsList`：一次 IPC 同时更新清单、
          // 右键菜单缓存与搜索建议 store，与设置页自己的刷新路径是同一份实现。
          void refreshPluginList().then((next) => {
            if (alive) setPlugins(next);
          });
        }),
      {
        onError: () => {
          /* 拿不到事件不影响插件页：清单仍可由「重新扫描」按钮刷新 */
        },
      },
    );
    return () => {
      alive = false;
      off();
    };
  }, [openState]);

  /** 请求的端口被占用、实际换了端口 —— 这时候要明说，别让人以为设置没生效 */
  const portFellBack =
    !!api?.running && (api?.requestedPort ?? 0) > 0 && api?.port !== api?.requestedPort;

  /** 0 表示自动，输入框里就留空，让 placeholder 说话 */
  const commitPort = async () => {
    const raw = portDraft.trim();
    const want = raw === "" ? 0 : Number(raw);
    if (raw !== "" && (!Number.isFinite(want) || want < 1024 || want > 65535)) {
      toast.error(t("toast.apiPortInvalid"));
      setPortDraft(portText(api?.port || api?.requestedPort || 0));
      return;
    }
    // 框里显示的就是当前实际端口：没动过就什么都不做（否则「自动」会被误存成固定端口）
    if (want === (api?.port || api?.requestedPort || 0)) return;
    try {
      await ipc.apiSetPort(want);
      const s = await ipc.apiStatus();
      setApi(s);
      setPortDraft(portText(s.port || s.requestedPort || 0));
      toast.success(t("toast.apiPortChanged"));
    } catch (e) {
      toast.error(String(e));
      setPortDraft(portText(api?.port || api?.requestedPort || 0));
    }
  };

  const toggleApi = async (on: boolean) => {
    setApiBusy(true);
    try {
      await ipc.apiSetEnabled(on);
      const s = await ipc.apiStatus();
      setApi(s);
      setPortDraft(portText(s.port || s.requestedPort || 0));
      toast.success(on ? t("toast.apiOn", { port: String(s.port) }) : t("toast.apiOff"));
    } catch (e) {
      toast.error(String(e));
    } finally {
      setApiBusy(false);
    }
  };

  /** 「添加带名字的客户端」输入框（mcp:claude / api:backup 这类） */
  const [allowDraft, setAllowDraft] = useState("");
  const addAllowClient = async () => {
    const id = allowDraft.trim().toLowerCase();
    if (!/^[a-z0-9._-]+:[a-z0-9._-]+$/.test(id)) {
      toast.error(t("settings.apiClientAddBad"));
      return;
    }
    await setDangerousAllow(id, true);
    setAllowDraft("");
  };

  const setDangerousAllow = async (client: string, on: boolean) => {
    try {
      await ipc.apiSetDangerousAllow(client, on);
      setApi(await ipc.apiStatus());
    } catch (e) {
      toast.error(String(e));
    }
  };

  const setDangerous = async (on: boolean) => {
    try {
      await ipc.apiSetDangerous(on);
      setApi(await ipc.apiStatus());
    } catch (e) {
      toast.error(String(e));
    }
  };

  const copyToken = async () => {
    if (!api?.token) return;
    try {
      await navigator.clipboard.writeText(api.token);
      toast.success(t("toast.tokenCopied"));
    } catch {
      toast.error(t("toast.tokenCopied"));
    }
  };

  const resetToken = async () => {
    try {
      await ipc.apiResetToken();
      setApi(await ipc.apiStatus());
      toast.success(t("toast.tokenReset"));
    } catch (e) {
      toast.error(String(e));
    }
  };

  const refreshPlugins = async () => {
    try {
      // 一次 IPC 同时更新：本组件列表 + 搜索建议 store + 右键菜单缓存
      // （与 `plugins:changed` 事件走的是同一个 `refreshPluginList`，别各发一遍）
      const next = await refreshPluginList();
      setPlugins(next);
      return next;
    } catch {
      return [];
    }
  };

  /** 从 zip 安装插件（1.4.4）：文件对话框选包 → 安装 → 刷清单 */
  const installPluginZip = async () => {
    const picked = await open({
      multiple: false,
      filters: [{ name: "FontManager 插件包", extensions: ["zip"] }],
    });
    if (typeof picked !== "string") return;
    try {
      const r = await ipc.pluginInstallZip(picked);
      await refreshPlugins();
      toast.success(t("toast.pluginZipInstalled", { name: r.name, version: r.version }));
    } catch (err) {
      toast.error(t("toast.pluginZipFailed"), String(err));
    }
  };

  /** 「重新扫描」按钮：一定要有反馈，否则列表没变化时看起来就像没反应 */
  const rescanPlugins = async () => {
    const next = await refreshPlugins();
    if (next.length === 0) {
      toast.error(t("toast.pluginsScanEmpty"));
    } else {
      toast.success(t("toast.pluginsScanned", { count: String(next.length) }));
    }
  };

  const togglePlugin = async (id: string, on: boolean) => {
    try {
      await ipc.pluginSetEnabled(id, on);
      toast.success(on ? t("toast.pluginOn") : t("toast.pluginOff"));
    } catch (e) {
      toast.error(String(e));
    } finally {
      await refreshPlugins();
    }
  };

  /**
   * 插件行右键菜单（1.3.7，1.8.1 起与搜索结果共用 `lib/pluginMenu.ts` 的同一套）。
   *
   * 只有插件在 plugin.json 的 `menus` 里写了 `"on": "plugin"` 的项才出现在这里 ——
   * 那是「不用选字体也能跑」的功能（打开报告目录、清缓存、重新扫描…），
   * 以前只能凑到某个字族右键里点，很别扭。菜单项传 `hook: "context-menu"`，
   * payload 带 `source: "plugin-row"`，插件按 menu 标题分派即可。
   */
  const openPluginRowMenu = (e: ReactMouseEvent, p: PluginInfo) => {
    openPluginMenu(e, p, "plugin-row");
  };

  useEffect(() => {
    if (!openState) return;
    // 读取代次：打开设置时的那次读取可能比用户点开关还慢，
    // 晚到的「旧值」会把刚拨过去的状态盖回去（§5 第 25 条）。
    const gen = ++autostartReadGen.current;
    void ipc
      .getAutostart()
      .then((v) => {
        if (gen === autostartReadGen.current) setAutostart(v);
      })
      .catch(() => {});
  }, [openState]);

  useEffect(() => {
    if (openState && !IS_LINUX && settings.affinityEnabled) void refreshAffinityConnection();
  }, [openState, settings.affinityEnabled, refreshAffinityConnection]);

  useEffect(() => {
    if (!openState || IS_LINUX || !settings.affinityEnabled) return;
    const id = window.setInterval(() => void pollAffinityLink(), 2000);
    return () => window.clearInterval(id);
  }, [openState, settings.affinityEnabled, pollAffinityLink]);

  useEffect(() => {
    if (!openState || defaultLibDir) return;
    void ipc.defaultLibraryDir().then(setDefaultLibDir).catch(() => {});
  }, [openState, defaultLibDir]);

  useEffect(() => {
    if (!openState) return;
    // capture + 最上层消费：设置面板是模态的，Escape 只能它来关（§5 第 8 条）。
    // 用 stopImmediatePropagation 压住同一 target 上的其他 window 监听
    // （否则关设置的同时，主界面的 Escape 还会顺手把选择清掉）。
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (!isTopLayer()) return;
      if (recording) return; // 录制中由录制监听器处理（它自己会退出录制）
      if (e.defaultPrevented) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setSettingsOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [openState, setSettingsOpen, recording, isTopLayer]);

  // 设置关掉就一定要退出快捷键录制：录制监听器是 capture 阶段拦全应用按键的，
  // 面板都没了它还在，整个界面会「所有键都打不进去」（§5 第 10 条）。
  useEffect(() => {
    if (!openState) setRecording(false);
  }, [openState]);

  useEffect(() => {
    if (!openState || !recording) return;
    const onKey = (e: KeyboardEvent) => {
      // 录制期间所有按键都归我们：既别触发页面快捷键，也别触发「Esc 关闭设置」
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Escape") {
        setRecording(false);
        return;
      }
      const spec = hotkeyFromEvent(e);
      // 只按了修饰键（Ctrl / Alt / Shift / Win）：等用户接着按主键
      if (!spec) return;
      setRecording(false);
      void setQuickbarHotkey(spec);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording, setQuickbarHotkey]);

  const addFolder = async () => {
    const dir = await open({ directory: true, title: t("settings.addFolderTitle") });
    if (!dir || settings.extraDirs.includes(dir)) return;
    void updateSettings({ ...settings, extraDirs: [...settings.extraDirs, dir] });
  };

  /** 已保存的库地址：后端会把当前库排在第一个；老版本 state 没列表时兜底成单条 */
  const libraryDirs =
    settings.libraryDirs.length > 0
      ? settings.libraryDirs
      : settings.libraryDir
        ? [settings.libraryDir]
        : [];

  /** 点库地址行 = 切到这个库。同一个库不重复触发（换库要重扫，代价不小） */
  const switchLibraryDir = (dir: string) => {
    if (settings.libraryDirEnabled && settings.libraryDir === dir) return;
    void updateSettings({ ...settings, libraryDir: dir, libraryDirEnabled: true });
  };

  /**
   * 点库地址行 = 把这个库重新指到另一个文件夹（用户 2026-11-05 定：这一行是「地址」，
   * 点它就该能改地址）。切换库改走行尾的「切换」按钮，两件事分开，
   * 免得只想换目录的人一不留神把库切走。
   *
   * 选中的目录已经在列表里 → 不重复加，直接切过去；选回自己 → 什么都不做。
   */
  const changeLibraryDir = async (dir: string) => {
    const picked = await open({
      directory: true,
      title: t("settings.libraryChangeTitle"),
      defaultPath: dir,
    });
    if (!picked || picked === dir) return;
    if (libraryDirs.includes(picked)) {
      toast.info(t("settings.libraryAlreadyListed"));
      switchLibraryDir(picked);
      return;
    }
    void updateSettings({
      ...settings,
      libraryDirs: libraryDirs.map((d) => (d === dir ? picked : d)),
      libraryDir: settings.libraryDir === dir ? picked : settings.libraryDir,
    });
  };

  /** 添加库：最多 3 个；已经在列表里就直接切过去，不重复加 */
  const addLibraryDir = async () => {
    if (libraryDirs.length >= MAX_LIBRARY_DIRS) {
      toast.info(t("settings.libraryLimit", { count: MAX_LIBRARY_DIRS }));
      return;
    }
    const dir = await open({ directory: true, title: t("settings.libraryFolderTitle") });
    if (!dir) return;
    if (libraryDirs.includes(dir)) {
      switchLibraryDir(dir);
      return;
    }
    void updateSettings({
      ...settings,
      libraryDir: dir,
      libraryDirs: [...libraryDirs, dir],
      libraryDirEnabled: true,
    });
  };

  /** 从列表里摘掉一个库地址（只动清单，不动硬盘上的字体文件）；摘的是当前库就顺延到第一个 */
  const removeLibraryDir = (dir: string) => {
    const next = libraryDirs.filter((d) => d !== dir);
    if (next.length === 0) {
      void updateSettings({
        ...settings,
        libraryDir: null,
        libraryDirs: [],
        libraryDirEnabled: false,
      });
      return;
    }
    void updateSettings({
      ...settings,
      libraryDirs: next,
      libraryDir: settings.libraryDir === dir ? next[0] : settings.libraryDir,
      libraryDirEnabled: true,
    });
  };

  const setCustomDirEnabled = (on: boolean) => {
    if (on === settings.libraryDirEnabled) return;
    void updateSettings({ ...settings, libraryDirEnabled: on });
  };

  const customDirActive = settings.libraryDirEnabled && settings.libraryDir != null;

  /**
   * 归置「与系统重复」的库内字体：先干跑拿到数量，用户确认后再真移。
   * dryRun 只统计不动文件；真移动后必须重扫一次，把已挪走的条目从库里剔掉。
   */
  const runDedupe = async (dryRun: boolean) => {
    try {
      const r = await ipc.dedupeFontLibrary(dryRun);
      // 归置口径收紧后，会有文件被保留下来，两类原因要分别说清楚：
      // ① 同名不同版本（PS 名对上、字节不同）；② 只是文件名撞车，其实不是同一个字体
      const notes: string[] = [];
      if (r.skippedDifferent > 0) {
        notes.push(t("settings.dedupeSkippedSub", { count: r.skippedDifferent }));
      }
      if (r.skippedPartial > 0) {
        notes.push(t("settings.dedupeSkippedPartial", { count: r.skippedPartial }));
      }
      const skippedNote = notes.length > 0 ? notes.join("；") : undefined;
      if (r.moved === 0 && r.failed === 0) {
        toast.info(t("settings.dedupeNone"), skippedNote);
        return;
      }
      if (dryRun) {
        toast.info(t("settings.dedupePreviewResult", { count: r.moved }), skippedNote);
        return;
      }
      toast.success(t("settings.dedupeDone", { count: r.moved }), r.dest);
      void useFontStore.getState().rescan();
    } catch (e) {
      toast.error(t("settings.dedupeFailed"), String(e));
    }
  };

  /** 按归置清单把搬走的字体退回去（误归置时的后悔药） */
  const restoreDedupe = async () => {
    try {
      const r = await ipc.restoreDedupedFonts();
      if (r.moved === 0) {
        toast.info(t("settings.dedupeRestoreNone"));
        return;
      }
      toast.success(
        t("settings.dedupeRestoreDone", { count: r.moved }),
        r.failed > 0 ? t("settings.dedupeRestorePartial", { count: r.failed }) : undefined,
      );
      void useFontStore.getState().rescan();
    } catch (e) {
      toast.error(t("settings.dedupeFailed"), String(e));
    }
  };

  /**
   * 「修复字体注册表重名」。预演只读；真修前后端先备份注册表。
   * 修完必须重扫一次 —— 注册表里的重名项没了，字体列表也要跟着刷新，
   * 否则用户看到的名字还是旧的（与「归置重复字体」后同一处理）。
   */
  const runRegistryRepair = async (dryRun: boolean) => {
    try {
      const r = await ipc.registryRepair(dryRun);
      // 后端补充说明（「有 N 条路径已不存在」这类），没有就不挂 detail
      const notes = r.notes.join("；");
      const detail = notes.length > 0 ? notes : undefined;
      // 一条都没有 → 无需修复。预演和真修都这么提示，别让用户以为「没生效」
      if (r.orphans === 0) {
        toast.info(t("settings.registryRepairNone"), detail);
        return;
      }
      if (dryRun) {
        toast.info(
          t("settings.registryRepairPreviewResult", { rename: r.renamed, remove: r.removed }),
          detail,
        );
        return;
      }
      const changed = r.renamed + r.removed;
      // 真修完但一条都没动（全是 keep，例如编号本来就连续）：
      // 报「已改名 0、删除 0」会让人以为按钮没生效，改成 info 并说清扫了多少条
      if (changed === 0) {
        if (r.failed > 0) {
          toast.error(t("settings.registryRepairFailed"), detail);
          return;
        }
        toast.info(
          t("settings.registryRepairNothingToDo", { scanned: r.scanned, orphans: r.orphans }),
          detail,
        );
        return;
      }
      // 备份路径有可能为空（后端失败在备份之前）：那种情况用不带 {path} 的那句，
      // 否则会渲染成「备份在 」这种悬挂的半句话
      toast.success(
        r.backupPath
          ? t("settings.registryRepairDone", {
              rename: r.renamed,
              remove: r.removed,
              path: r.backupPath,
            })
          : t("settings.registryRepairDoneNoBackup", { rename: r.renamed, remove: r.removed }),
        r.failed > 0 ? t("settings.registryRepairPartial", { count: r.failed }) : detail,
      );
      void useFontStore.getState().rescan();
    } catch (e) {
      toast.error(t("settings.registryRepairFailed"), String(e));
    }
  };

  /**
   * 「修复」按钮的二次确认。
   *
   * 为什么不复用 `DestructiveConfirmDialog`：那个确认框由 store 的
   * `pendingDestructive` 驱动，语义是「容器 / 回收站里的删除」（2.9.0 起有五种 kind：
   * 删分组、清快照、删快照、清空回收站、永久删除单条）；
   * 这次要确认的不是容器删除，为它扩一套 kind 会牵动那五条确认链路。
   * 这里用「第一次点只武装按钮 + toast 说明后果、第二次点才真跑」的做法，
   * 8 秒内没有第二次点击就自动复位，避免按钮一直停在「确认修复」被顺手误点。
   */
  const armRegistryRepair = () => {
    setRepairArmed(true);
    toast.info(t("settings.registryRepairConfirmAsk"));
    if (repairArmTimer.current !== null) window.clearTimeout(repairArmTimer.current);
    repairArmTimer.current = window.setTimeout(() => {
      repairArmTimer.current = null;
      setRepairArmed(false);
    }, 8000);
  };

  const onRegistryRepairClick = () => {
    if (!repairArmed) {
      armRegistryRepair();
      return;
    }
    if (repairArmTimer.current !== null) window.clearTimeout(repairArmTimer.current);
    repairArmTimer.current = null;
    setRepairArmed(false);
    void runRegistryRepair(false);
  };

  const exportData = async () => {
    // 勾了「连字体一起」就走整包（.P-FontManager，超 2GB 自动分卷），
    // 否则只出整理数据（.D-FontManager）。文件里自带用途说明，见 lib/fileKinds.ts
    const dest = await save({
      title: exportFonts ? t("settings.exportPackTitle") : t("settings.exportDataTitle"),
      defaultPath: exportFonts ? packFileName() : "fontmanager-library.D-FontManager",
      filters: exportFonts
        ? [{ name: "FontManager", extensions: ["P-FontManager"] }]
        : [{ name: "FontManager", extensions: ["D-FontManager"] }],
    });
    if (!dest) return;
    // 整包要写很久，进度条在窗口底部：设置面板留着会把它盖住
    if (exportFonts) setSettingsOpen(false);
    if (exportFonts) await useFontStore.getState().exportLibraryPack(dest);
    else await useFontStore.getState().exportLibraryData(dest);
    // 只有「连字体一起导出」才记时间：纯整理数据（D 包）几秒钟就完，记它没有参考价值
    if (exportFonts) {
      const at = Date.now();
      setLastPackAt(at);
      try {
        localStorage.setItem(LAST_PACK_AT_KEY, String(at));
      } catch {
        // 隐私模式写不进去：只影响「下次还记不记得」，不影响这次导出
      }
    }
  };

  const importData = async () => {
    const src = await open({
      title: t("settings.importDataTitle"),
      multiple: false,
      filters: [
        // 三种导出文件都收：S 快照 / P 整包 / D 整理数据；json 是老备份。
        // 列里还留着旧的 .L-FontManager —— 用户在这一版之前导出的文件就是这个名字，
        // 不放行的话他们在对话框里根本挑不到自己的旧文件（导入端按内容判类型，
        // 后缀只是过滤器，所以放行旧的不会认错）。
        {
          name: "FontManager",
          extensions: ["P-FontManager", "S-FontManager", "D-FontManager", "L-FontManager"],
        },
        { name: "JSON", extensions: ["json"] },
      ],
    });
    if (typeof src !== "string") return;
    // 整包要解很久，同样把面板收起来，让底部进度条露出来。
    // 只是近似判断：真正的类型按内容嗅探（后缀被改过的文件也能正确导入）
    if (/\.(s|p)-fontmanager$/i.test(src)) setSettingsOpen(false);
    await useFontStore.getState().importLibraryFile(src);
  };

  /* 搜索只过滤**左导航**：设置项是近千行内联 JSX（每一行都绑着真实控件与状态），
     给它们建一份可搜索的索引等于把同一份界面再写一遍，改一处忘一处。
     过滤导航同样满足「找不到在哪一页」这个真实需求，而且永远不会和界面不同步。 */
  const needle = settingQuery.trim().toLowerCase();
  const navShown = needle
    ? SETTINGS_NAV.filter(
        (item) => t(item.label).toLowerCase().includes(needle) || item.kw.toLowerCase().includes(needle),
      )
    : SETTINGS_NAV;
  const currentNav = SETTINGS_NAV.find((n) => n.key === section) ?? SETTINGS_NAV[0];
  /* 搜索命中但没点之前，右侧仍然显示当前页；点一下导航才切页（不做「边打字边跳页」，
     那会让面板在用户打字时不停重排、滚动位置乱跳）。 */
  const show = (key: SettingsSection) => section === key;

  /**
   * 二级搜索（2.3.0，用户要求「搜索框可以模糊搜索设置里面二级菜单内容」）。
   *
   * 为什么不建一份索引表：设置项是近千行内联 JSX，索引表等于把界面文案再抄一遍，
   * 改一处忘一处就会「搜得到、点进去没有」。这里直接扫已渲染的 DOM ——
   * `.settings-label` 里就是用户眼睛看到的字，天然同步；`data-section` 把命中的行
   * 归回它所属的那一页（隐藏页的元素仍在 DOM 里，`hidden` 只是 display:none，
   * 所以一次扫描覆盖全部六页）。
   */
  const bodyRef = useRef<HTMLDivElement>(null);
  const [rowHits, setRowHits] = useState<{ section: SettingsSection; label: string }[]>([]);
  useEffect(() => {
    if (!needle || !openState) {
      setRowHits([]);
      return;
    }
    const root = bodyRef.current;
    if (!root) return;
    const out: { section: SettingsSection; label: string }[] = [];
    const seen = new Set<string>();
    for (const group of Array.from(root.querySelectorAll<HTMLElement>(".set-group[data-section]"))) {
      const key = group.dataset.section as SettingsSection;
      for (const row of Array.from(group.querySelectorAll<HTMLElement>(".settings-row"))) {
        const label = (row.querySelector(".settings-label")?.textContent ?? "").trim();
        if (!label) continue;
        /**
         * L-20 / X-020：行内**按钮上的字**也是用户看到的设置项名字。
         * 以前只拿 `.settings-label` 做索引，于是「去重」「清理注册表」这类
         * 只写在按钮上、没有独立 label 的行搜不到 —— 用户照着屏幕上的字打，
         * 结果一条命中都没有。按钮文案一起进索引；跳转仍按 label 定位（下面 jumpToRow）。
         */
        const rowText = [label, ...Array.from(row.querySelectorAll("button")).map((b) => b.textContent ?? "")]
          .join(" ")
          .toLowerCase();
        if (!rowText.includes(needle)) continue;
        const id = `${key}|${label}`;
        if (seen.has(id)) continue;
        seen.add(id);
        out.push({ section: key, label });
      }
    }
    setRowHits(out.slice(0, 24));
  }, [needle, openState, section]);

  const jumpToRow = (key: SettingsSection, label: string) => {
    setSection(key);
    // 切页是 state 更新：等一帧再量位置，否则滚的是上一页的坐标
    window.setTimeout(() => {
      const root = bodyRef.current;
      if (!root) return;
      const rows = Array.from(
        root.querySelectorAll<HTMLElement>(`.set-group[data-section="${key}"] .settings-row`),
      );
      const hit = rows.find((r) =>
        (r.querySelector(".settings-label")?.textContent ?? "").includes(label),
      );
      if (!hit) return;
      hit.scrollIntoView({ block: "center" });
      // 只闪一下，不当成「选中态」常驻（设置项没有选中这回事）
      hit.classList.add("set-row-flash");
      window.setTimeout(() => hit.classList.remove("set-row-flash"), 1100);
    }, 60);
  };

  return (
    <>
    <AnimatePresence>
      {openState && (
        <motion.div
          className="compare-backdrop settings-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={scrimFade}
          onClick={() => setSettingsOpen(false)}
        >
          <motion.div
            ref={trapRef}
            className="settings-panel"
            /* 入场不再做 scale（2026-11-11）：面板展开后近千像素高，0.97→1 的缩放
               会让整块文字每一帧重新光栅化，配合首帧挂载就是用户说的「卡一下」。
               位移 + 透明度已经足够表达「从下方弹起」，观感差异几乎看不出。 */
            initial={{ y: 32, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 20, opacity: 0 }}
            transition={springSoft}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label={t("settings.title")}
          >
            {/* 左导航（常驻，位置不动）+ 右侧卡片区 + 底栏。
                形态照 AssetManager 的偏好设置；FontManager 的设置项**全部即时生效**，
                所以底栏没有「应用」按钮 —— 摆一个点了也不保存的按钮比没有更糟。 */}
            <aside className="set-nav">
              <div className="set-nav-title">{t("settings.title")}</div>
              <div className="set-search">
                <Search size={12} strokeWidth={1.7} className="set-search-icon" aria-hidden />
                <input
                  value={settingQuery}
                  onChange={(e) => setSettingQuery(e.target.value)}
                  placeholder={t("settings.searchPlaceholder")}
                  aria-label={t("settings.searchPlaceholder")}
                  spellCheck={false}
                />
                {settingQuery && (
                  <button
                    className="set-search-clear"
                    aria-label={t("settings.searchClear")}
                    onClick={() => setSettingQuery("")}
                  >
                    <X size={10} strokeWidth={1.8} />
                  </button>
                )}
              </div>
              <div className="set-nav-list">
                {navShown.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      className={`set-nav-row ${section === item.key && !needle ? "sel" : ""}`}
                      /* E-008：当前分区带「当前页」语义。这是页面级导航，
                         所以用 `aria-current` 而不是 `aria-checked`（后者是单选语义）。 */
                      aria-current={section === item.key && !needle ? "page" : undefined}
                      onClick={() => {
                        setSettingQuery("");
                        setSection(item.key);
                      }}
                    >
                      <span className="set-nav-icon">
                        <Icon size={14} strokeWidth={1.5} />
                      </span>
                      <span className="set-nav-label">{t(item.label)}</span>
                    </button>
                  );
                })}
                {needle && rowHits.length > 0 && (
                  <div className="set-nav-sub">
                    <div className="set-nav-subhead">{t("settings.searchItems")}</div>
                    {rowHits.map((h) => (
                      <button
                        key={`${h.section}|${h.label}`}
                        className="set-nav-subrow"
                        onClick={() => jumpToRow(h.section, h.label)}
                      >
                        <span className="set-nav-subpage">
                          {t(SETTINGS_NAV.find((n) => n.key === h.section)?.label ?? "settings.title")}
                        </span>
                        <span className="set-nav-sublabel">{h.label}</span>
                      </button>
                    ))}
                  </div>
                )}
                {navShown.length === 0 && rowHits.length === 0 && (
                  <div className="set-nav-empty">{t("settings.searchEmpty")}</div>
                )}
              </div>
            </aside>

            <section className="set-main">
              <header className="set-head">
                <h2 className="set-head-title">
                  {needle
                    ? t("settings.searchHeading", { query: settingQuery.trim() })
                    : t(currentNav.label)}
                </h2>
                <button
                  className="set-close"
                  aria-label={t("settings.close")}
                  title={t("settings.close")}
                  onClick={() => setSettingsOpen(false)}
                >
                  <X size={15} strokeWidth={1.5} />
                </button>
              </header>

              <div className="set-body scroll-hot" ref={bodyRef}>
            <div className="set-group" data-section="general" hidden={!show("general")}>
            <section className="settings-section">
              <div className="detail-heading">{t("settings.language")}</div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">
                    <Languages size={13} strokeWidth={1.5} /> {t("settings.language")}<SettingHint text={t("settings.languageSub")} /></div>
                </div>
                <LanguageSelect />
              </div>
              <div className="settings-translate">
                <div className="settings-translate-text">
                  <div className="settings-translate-title">
                    {t("settings.translateTitle")}
                    <SettingHint text={t("settings.translateSub")} />
                  </div>
                </div>
                <div className="settings-data-actions">
                  <button
                    className="settings-data-btn"
                    onClick={() => void openUrl(TRANSLATE_GUIDE_URL).catch(() => {})}
                  >
                    <BookOpen size={13} strokeWidth={1.5} />
                    {t("settings.translateGuide")}
                    <ArrowUpRight size={12} strokeWidth={1.5} className="settings-btn-arrow" />
                  </button>
                  <button
                    className="settings-data-btn"
                    onClick={() => void openUrl(REQUEST_LANGUAGE_URL).catch(() => {})}
                  >
                    <MessageSquarePlus size={13} strokeWidth={1.5} />
                    {t("settings.requestLanguage")}
                    <ArrowUpRight size={12} strokeWidth={1.5} className="settings-btn-arrow" />
                  </button>
                </div>
              </div>
              {/* 这里仍然不提供「手动指定解释器路径」的输入框（2026-11-05 口径）：
                  探测由软件自动完成，用户不该被要求填路径。
                  但 1.5.4 起改成「看得见」—— 插件清单每一行都会标出需要什么环境、
                  是否自带、本机是否具备；用户下载插件后不会再因为缺解释器
                  而误以为插件坏了或软件版本不对。 */}
            </section>

            <section className="settings-section">
              <div className="detail-heading">{t("settings.system")}</div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">{t("settings.closeToTray")}<SettingHint text={t("settings.closeToTraySub")} /></div>
                </div>
                <PillToggle
                  on={closeToTray}
                  onChange={(on) => setCloseToTray(on)}
                  label={t("settings.closeToTray")}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label"><Power size={13} strokeWidth={1.5} /> {t("settings.autostart")}<SettingHint text={t("settings.autostartSub")} /></div>
                </div>
                <PillToggle
                  on={autostart}
                  onChange={(on) => {
                    setAutostart(on);
                    // 用户已经表达了新意图：让在飞的旧读取作废
                    autostartReadGen.current++;
                    const gen = ++autostartSaveGen.current;
                    // 串行化：两次开关的落盘顺序必须跟点击顺序一致，否则重启后读到的
                    // 可能是先点的那一次（§5 第 25 条残留）
                    autostartSaveChain.current = autostartSaveChain.current.then(async () => {
                      try {
                        await ipc.setAutostart(on);
                      } catch (e) {
                        // 只回滚最后一次：连点两下时，先失败的那次不该把后来的值改回去
                        if (gen !== autostartSaveGen.current) return;
                        // 回填真实状态，而不是简单取反 —— 前一次写失败时取反是错的
                        try {
                          const real = await ipc.getAutostart();
                          autostartReadGen.current++;
                          setAutostart(real);
                        } catch {
                          setAutostart(!on);
                        }
                        toast.error(t("toast.autostartFailed"), String(e));
                      }
                    });
                  }}
                  label={t("settings.autostart")}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label"><Minimize2 size={13} strokeWidth={1.5} /> {t("settings.startMinimized")}<SettingHint text={t("settings.startMinimizedSub")} /></div>
                </div>
                <PillToggle
                  on={startMinimized}
                  onChange={(on) => setStartMinimized(on)}
                  label={t("settings.startMinimized")}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">{t("settings.restoreOnLaunch")}<SettingHint text={t("settings.restoreOnLaunchSub")} /></div>
                </div>
                <PillToggle
                  on={restoreOnLaunch}
                  onChange={(on) => setRestoreOnLaunch(on)}
                  label={t("settings.restoreOnLaunch")}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label"><Keyboard size={13} strokeWidth={1.5} /> {t("settings.quickbarHotkey")}<SettingHint text={t("settings.quickbarHotkeySub")} /></div>
                </div>
                <div className="hotkey-edit">
                  <button
                    type="button"
                    className={`hotkey-field ${recording ? "hotkey-field-recording" : ""}`}
                    onClick={() => setRecording((v) => !v)}
                    aria-label={t("settings.quickbarHotkey")}
                  >
                    {recording ? t("settings.quickbarHotkeyRecording") : quickbarHotkey.label}
                  </button>
                  {quickbarHotkey.label !== DEFAULT_HOTKEY.label && !recording && (
                    <button
                      type="button"
                      className="hotkey-reset"
                      onClick={() => void setQuickbarHotkey(DEFAULT_HOTKEY)}
                      data-hint-text={t("settings.quickbarHotkeyReset")}
                    >
                      {t("settings.quickbarHotkeyReset")}
                    </button>
                  )}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">{t("settings.quickbarHotkeyOpens")}<SettingHint text={t("settings.quickbarHotkeyOpensSub")} /></div>
                </div>
                <PillToggle
                  on={quickbarHotkeyOpens}
                  onChange={(on) => setQuickbarHotkeyOpens(on)}
                  label={t("settings.quickbarHotkeyOpens")}
                />
              </div>
            </section>

            </div>
            <div className="set-group" data-section="library" hidden={!show("library")}>
            <section className="settings-section">
              <div className="detail-heading">{t("settings.library")}</div>

              <div className="settings-row">
                <div>
                  <div className="settings-label"><FolderSync size={13} strokeWidth={1.5} /> {t("settings.watch")}<SettingHint text={t("settings.watchSub")} /></div>
                </div>
                <PillToggle
                  on={settings.watchEnabled}
                  onChange={(on) =>
                    void updateSettings({ ...settings, watchEnabled: on })
                  }
                  label={t("settings.watch")}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-label">{t("settings.autoActivate")}<SettingHint text={t("settings.autoActivateSub")} /></div>
                </div>
                <PillToggle
                  on={settings.autoActivateImports}
                  onChange={(on) =>
                    void updateSettings({ ...settings, autoActivateImports: on })
                  }
                  label={t("settings.autoActivate")}
                />
              </div>

              <div className="settings-row settings-col">
                <div>
                  <div className="settings-label">{t("settings.watchedFolders")}<SettingHint text={t("settings.watchedFoldersSub")} /></div>
                </div>
                <div className="settings-folders">
                  {settings.extraDirs.map((dir) => (
                    <div key={dir} className="settings-folder">
                      <ArtIcon name="folder" size={14} />
                      <span className="detail-mono settings-folder-path">{dir}</span>
                      <button
                        data-hint="hint.removeFolder"
                        aria-label={t("settings.removeFolder", { dir })}
                        onClick={() =>
                          void updateSettings({
                            ...settings,
                            extraDirs: settings.extraDirs.filter((d) => d !== dir),
                          })
                        }
                      >
                        <X size={12} strokeWidth={1.5} />
                      </button>
                    </div>
                  ))}
                  <button
                    className="settings-add-folder"
                    onClick={() => void addFolder()}
                    disabled={scanning}
                  >
                    <ArtIcon name="folder" size={14} />
                    {t("settings.addFolder")}
                  </button>
                  {/* 进度文案在子组件里订阅，别让整个面板跟着每个文件重渲染 */}
                  <ScanProgressLine />
                </div>
              </div>
            </section>

            <section className="settings-section">
              <div className="detail-heading">{t("settings.libraryFolder")}</div>
              <div className="settings-row settings-col">
                <div>
                  <div className="settings-label"><FolderOpen size={13} strokeWidth={1.5} /> {t("settings.libraryFolder")}<SettingHint text={t("settings.libraryFolderSub")} /></div>
                </div>
                <div className="settings-folders">
                  <div className={`settings-folder ${customDirActive ? "settings-dim" : ""}`}>
                    <span className="settings-folder-tag">{t("settings.libraryDefault")}</span>
                    <button
                      className="path-link detail-mono settings-folder-path"
                      data-hint-text={defaultLibDir}
                      onClick={() =>
                        void ipc
                          .openFolder(defaultLibDir)
                          .catch(() => toast.error(t("toast.couldntOpenFileManager")))
                      }
                    >
                      <ArtIcon name="folder" size={14} />
                      <span className="settings-folder-path">{defaultLibDir}</span>
                    </button>
                  </div>
                  <div className={`settings-row ${customDirActive ? "" : "settings-dim"}`}>
                    <div>
                      <div className="settings-label">
                        <PillToggle
                          on={settings.libraryDirEnabled}
                          onChange={(on) => setCustomDirEnabled(on)}
                          label={t("settings.libraryCustom")}
                        />
                        <span className="settings-folder-path">{t("settings.libraryCustom")}</span><SettingHint text={t("settings.libraryCustomSub")} /></div>
                    </div>
                    <button
                      className="settings-add-folder"
                      onClick={() => void addLibraryDir()}
                      disabled={libraryDirs.length >= MAX_LIBRARY_DIRS}
                      data-hint-text={
                        libraryDirs.length >= MAX_LIBRARY_DIRS
                          ? t("settings.libraryLimit", { count: MAX_LIBRARY_DIRS })
                          : undefined
                      }
                    >
                      <ArtIcon name="folder" size={14} />
                      {t("settings.libraryAddFolder")}
                    </button>
                  </div>
                  {libraryDirs.length > 0 && (
                    <div className="settings-library-list">
                      {libraryDirs.map((dir) => {
                        const active = customDirActive && dir === settings.libraryDir;
                        return (
                          <div
                            key={dir}
                            className={`settings-folder settings-library-row ${
                              active ? "settings-library-active" : ""
                            } ${customDirActive ? "" : "settings-dim"}`}
                          >
                            {/* 整行可点：把这个库的地址改到别的文件夹 */}
                            <button
                              className="path-link detail-mono settings-folder-path"
                              data-hint-text={t("settings.libraryChangeHint")}
                              aria-label={t("settings.libraryChangeHint")}
                              onClick={() => void changeLibraryDir(dir)}
                            >
                              <ArtIcon name="folder" size={14} />
                              <span className="settings-folder-path">{dir}</span>
                            </button>
                            {active ? (
                              <span className="settings-library-current">
                                {t("settings.libraryCurrent")}
                              </span>
                            ) : (
                              <button
                                className="settings-library-switch"
                                data-hint-text={t("settings.librarySwitchHint")}
                                aria-label={t("settings.librarySwitchHint")}
                                onClick={() => switchLibraryDir(dir)}
                              >
                                {t("settings.librarySwitch")}
                              </button>
                            )}
                            <button
                              className="settings-library-open"
                              data-hint-text={t("settings.libraryReveal")}
                              aria-label={t("settings.libraryReveal")}
                              onClick={() =>
                                void ipc.openFolder(dir).catch(() => toast.error(t("toast.couldntOpenFileManager")))
                              }
                            >
                              <FolderOpen size={13} strokeWidth={1.5} />
                            </button>
                            <button
                              className="settings-library-remove"
                              data-hint-text={t("settings.libraryRemove")}
                              aria-label={t("settings.libraryRemove")}
                              onClick={() => removeLibraryDir(dir)}
                            >
                              <X size={12} strokeWidth={1.5} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </section>

            </div>
            <div className="set-group" data-section="integrations" hidden={!show("integrations")}>
            <section className="settings-section">
              <div className="detail-heading">
                {t("settings.api")}
                <SettingHint text={t("settings.apiSub")} />
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">
                    <PillToggle
                      on={!!api?.enabled}
                      onChange={(on) => void toggleApi(on)}
                      label={t("settings.apiOn")}
                    />
                    <span>{t("settings.apiOn")}</span>
                  </div>
                </div>
                {/* 地址挪到右边这块：左边只留开关，地址在右（2026-11-05 用户口径）。
                    端口不重复显示 —— 它在下面的输入框里。 */}
                <span
                  className={`settings-api-addr detail-mono ${api?.running ? "" : "settings-dim"}`}
                  title={api?.running && api.port ? `http://127.0.0.1:${api.port}/api/v1` : ""}
                >
                  {apiBusy ? "…" : api?.running && api.port ? "127.0.0.1" : t("settings.apiOff")}
                </span>
              </div>
              {portFellBack && (
                <div className="settings-sub settings-port-warn">
                  {t("settings.apiPortFallback", { port: String(api?.requestedPort ?? 0) })}
                </div>
              )}
              {/* 端口：留空＝自动；填了就用这个（被占用会自动退回随机，并在上面提示） */}
              <div className="settings-row">
                <div>
                  <div className="settings-label"><Plug size={13} strokeWidth={1.5} /> {t("settings.apiPort")}</div>
                  <div className="settings-sub">{t("settings.apiPortHint")}</div>
                </div>
                <BlinkCaretInput
                  className="settings-port-input tabular"
                  fieldClassName="port-field"
                  type="text"
                  inputMode="numeric"
                  value={portDraft}
                  placeholder={t("settings.apiPortAuto")}
                  aria-label={t("settings.apiPort")}
                  onChange={(e) => setPortDraft(e.target.value.replace(/[^0-9]/g, ""))}
                  onBlur={() => void commitPort()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void commitPort();
                    }
                    if (e.key === "Escape") setPortDraft(portText(api?.port || api?.requestedPort || 0));
                  }}
                />
              </div>
              {api?.enabled && api.token && (
                <>
                  <div className="settings-row settings-col">
                    <div className="settings-label"><KeyRound size={13} strokeWidth={1.5} /> {t("settings.apiToken")}</div>
                    <div className="settings-row">
                      <code className="detail-mono settings-api-token">
                        {showToken ? api.token : maskToken(api.token)}
                      </code>
                      <button
                        className="settings-library-switch"
                        aria-pressed={showToken}
                        onClick={() => setShowToken((v) => !v)}
                      >
                        {showToken ? t("settings.apiHide") : t("settings.apiReveal")}
                      </button>
                      <button className="settings-library-switch" onClick={() => void copyToken()}>
                        {t("settings.apiCopy")}
                      </button>
                      <button className="settings-library-switch" onClick={() => void resetToken()}>
                        {t("settings.apiResetToken")}
                      </button>
                    </div>
                  </div>
                  <div className="settings-row">
                    <div>
                      <div className="settings-label">
                        <PillToggle
                          on={!!api.dangerous}
                          onChange={(on) => void setDangerous(on)}
                          label={t("settings.apiDangerous")}
                        />
                        <span>{t("settings.apiDangerous")}</span>
                        <SettingHint text={t("settings.apiDangerousSub")} />
                      </div>
                    </div>
                  </div>
                  {/* 单独授权（1.9.25）：总开关只是「允许这类操作存在」，
                      真正谁能做还要在这里勾。插件令牌的名字就是插件 id。 */}
                  {api.dangerous && (
                    <div className="settings-row settings-col">
                      <div className="settings-label">{t("settings.apiDangerousAllow")}</div>
                      <div className="settings-allow-list">
                        {(() => {
                          // 通用两类 + 每个插件 + 已经存在的「带名字的客户端」（mcp:claude 这类）
                          // 后端统一以小写落盘，所以这里也先 lowercase 再判断前缀 ——
                          // 将来若 prefs 里存了大写，具名行也不会整行消失。
                          const allow = api.dangerousAllow ?? [];
                          const named = allow.filter((id) => {
                            const low = id.trim().toLowerCase();
                            return low.startsWith("api:") || low.startsWith("mcp:");
                          });
                          return [
                            { id: "api", name: t("settings.apiClientApi") },
                            { id: "mcp", name: t("settings.apiClientMcp") },
                            ...plugins.map((p) => ({ id: p.id, name: p.name })),
                            ...named.map((id) => ({ id, name: id })),
                          ];
                        })().map((c) => {
                          // 勾选态大小写不敏感：插件 id 常是大写（FM-ADOBE-FONT），prefs 里是小写，
                          // 直接 includes 会让勾完立刻变回未勾。显示用的 id/name 不做改写。
                          const on = (api.dangerousAllow ?? []).some(
                            (x) => x.trim().toLowerCase() === c.id.trim().toLowerCase(),
                          );
                          return (
                            <label key={c.id} className="settings-allow-item">
                              <input
                                type="checkbox"
                                checked={on}
                                onChange={(e) => void setDangerousAllow(c.id, e.target.checked)}
                              />
                              <span className="settings-allow-name">{c.name}</span>
                              <code className="settings-allow-id">{c.id}</code>
                            </label>
                          );
                        })}
                      </div>
                      <div className="settings-row settings-allow-add">
                        <BlinkCaretInput
                          className="settings-input"
                          fieldClassName="allow-field"
                          value={allowDraft}
                          placeholder={t("settings.apiClientAddHint")}
                          onChange={(e) => setAllowDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void addAllowClient();
                          }}
                        />
                        <button className="settings-library-switch" onClick={() => void addAllowClient()}>
                          {t("settings.apiClientAdd")}
                        </button>
                      </div>
                      <div className="settings-hint">{t("settings.apiDangerousAllowHint")}</div>
                    </div>
                  )}
                </>
              )}
            </section>

            <section className="settings-section">
              <div className="detail-heading">
                {t("settings.plugins")}
                <SettingHint text={t("settings.pluginsSub")} />
              </div>
              {/* 权限如实告知（1.8.1 审查 S7）：插件是同权限子进程，不是网页小挂件。
                  用户有权在装上第一个插件之前就知道这一点。 */}
              <div className="settings-sub settings-plugins-trust">
                <Info size={12} strokeWidth={1.5} aria-hidden />
                {t("settings.pluginsTrust")}
              </div>
              {/* 清单头 + 每一行插件要贴在一起：间距一大，会被当成两个不同的分区 */}
              <div className="settings-plugin-group">
                <div className="settings-row settings-plugins-head">
                  <div className="settings-sub" data-hint-text={plugins.length > 0 ? t("settings.pluginsRowHint") : undefined}>
                    {plugins.length === 0 ? t("settings.pluginsEmpty") : t("settings.pluginsCount", { count: String(plugins.length) })}
                  </div>
                  <div className="settings-row settings-row-tight">
                    <button className="settings-add-folder" onClick={() => void installPluginZip()}>
                      <PackageOpen size={13} strokeWidth={1.5} />
                      {t("settings.pluginsInstallZip")}
                    </button>
                    <button className="settings-add-folder" onClick={() => void rescanPlugins()}>
                      <RefreshCw size={13} strokeWidth={1.5} />
                      {t("settings.pluginsRefresh")}
                    </button>
                    <button className="settings-add-folder" onClick={() => void ipc.pluginsOpenDir()}>
                      <FolderOpen size={13} strokeWidth={1.5} />
                      {t("settings.pluginsOpenDir")}
                    </button>
                  </div>
                </div>
      {plugins.map((p) => {
        // 依赖徽标（1.5.4）：装之前就知道要什么环境，别把「缺解释器」当成插件坏了。
        // 常驻显示简短标签，完整清单放悬停气泡，不挤掉卡片小字。
        const req = p.requirements;
        const runtimeName =
          req?.runtime?.trim() ||
          (p.interpreter === "python" ? "Python" : p.interpreter === "node" ? "Node.js" : p.interpreter);
        const missing =
          !p.runtimeReady && p.interpreter !== "exe" && p.interpreter !== "unknown";
        const badge =
          p.interpreter === "unknown"
            ? t("settings.plugRtUnknown")
            : p.bundled
              ? t("settings.plugRtBundled", { runtime: runtimeName })
              : p.interpreter === "exe"
                ? t("settings.plugRtSelfContained")
                : t("settings.plugRtNeeds", { runtime: runtimeName });
        const source = p.bundled
          ? t("settings.plugRtSourceBundled")
          : p.interpreter === "exe"
            ? t("settings.plugRtSourceNone")
            : t("settings.plugRtSourceManaged");
        const detail = [
          t("settings.plugRtRuntimeLine", { runtime: runtimeName }),
          t("settings.plugRtSourceLine", { source }),
          req?.libraries?.length
            ? t("settings.plugRtLibs", { libs: req.libraries.join("、") })
            : "",
          req?.system?.length
            ? t("settings.plugRtSystem", { sys: req.system.join("、") })
            : "",
          req?.platforms?.length
            ? t("settings.plugRtPlatforms", { platforms: req.platforms.join("、") })
            : "",
          req?.note?.trim() || "",
          missing ? t("settings.plugRtMissingHint") : "",
        ]
          .filter(Boolean)
          .join("\n");
        return (
        <div
          key={p.id}
          className="settings-row settings-plugin-row"
          onContextMenu={(e) => openPluginRowMenu(e, p)}
        >
                  <div>
                    <div className="settings-label">
                      <PillToggle
                        on={p.enabled}
                        onChange={(on) => void togglePlugin(p.id, on)}
                        label={p.name}
                      />
                      <span>{p.name}</span>
            <span className="settings-plugin-version">v{p.version}</span>
            <span
              className={"settings-plugin-runtime" + (missing ? " is-missing" : "")}
              data-hint-text={detail}
            >
              {badge}
              {missing ? ` · ${t("settings.plugRtMissing")}` : ""}
            </span>
            {p.running && <span className="settings-plugin-running" aria-hidden />}
                    </div>
                    <div
                      className="settings-sub"
                      /* 卡片只放一句话短介绍；完整介绍悬停时用项目统一的气泡展开。
                         老插件没写 summary 时卡片显示的就是全文，再悬停弹一遍是噪音 —— 不挂。 */
                      data-hint-text={
                        p.error || !p.description || p.description === (p.summary ?? p.description)
                          ? undefined
                          : p.description
                      }
                    >
                      {p.error ?? p.summary ?? p.description ?? p.permissions.join(" · ")}
                    </div>
                    {/* 崩溃原因（1.9.x）：真实死因就在 activation.log 里，别让用户自己去翻。
                        一行小字、超长省略，`title` 兜住被截断的部分。
                        **只在真捞到错误行时**才多这一行：`error` 还有「API 级别不兼容」
                        这种非崩溃来源，那种情况 .settings-sub 已经把话说清了，
                        再补一句「日志里没留下线索」是噪音，还会让人以为插件崩了。 */}
                    {p.error && p.lastLog && (
                      <div className="settings-plugin-crash" title={p.lastLog}>
                        {t("settings.plugCrashCause", { line: p.lastLog })}
                      </div>
                    )}
                  </div>
                  <div className="settings-plugin-actions">
                    {/* 日志按钮：只有出错时才出现，正常插件行不该多这个入口 */}
                    {p.error && (
                      <button
                        className="settings-library-open"
                        aria-label={t("settings.pluginsOpenLog")}
                        data-hint-text={t("settings.pluginsOpenLog")}
                        onClick={() =>
                          void ipc
                            .logFilePath()
                            .then((path) => ipc.openFile(path))
                            .catch(() => toast.error(t("toast.couldntOpenFileManager")))
                        }
                      >
                        <FileText size={13} strokeWidth={1.5} />
                      </button>
                    )}
                    {/* 齿轮：插件声明了 settings 才有（点了是让插件自己弹面板） */}
                    {p.settings && (
                      <button
                        className="settings-library-open"
                        aria-label={t("settings.pluginsSettings")}
                        data-hint-text={
                          p.running
                            ? (p.settings.title ?? t("settings.pluginsSettings"))
                            : t("settings.pluginsSettingsOff")
                        }
                        disabled={!p.running}
                        onClick={() => void openPluginSettings(p)}
                      >
                        <Settings size={13} strokeWidth={1.5} />
                      </button>
                    )}
                    {/* 每个插件单独给一个入口：装上几个之后，「打开插件目录」再自己找太麻烦 */}
                    <button
                      className="settings-library-open"
                      aria-label={t("settings.pluginsOpenOne")}
                      data-hint-text={t("settings.pluginsOpenOne")}
                      onClick={() => void ipc.openFolder(p.dir).catch(() => {})}
                    >
                      <FolderOpen size={13} strokeWidth={1.5} />
                    </button>
                  </div>
                  </div>
                );
              })}
                {/* 运行时管理（1.4.11）：安装包不再自带 Python/Node —— 在这看得见、可下载补全、可删除 */}
                <RuntimeManager />
              </div>
              {/* 插件中心（插件中心 M1，v3）：独立面板产物（workshop.html + assets），
                  装在用户数据目录；装好后侧栏才出现「插件中心」入口。
                  图标用 lucide `Puzzle`（拼图块）—— 尺寸与 strokeWidth 照邻居：13 / 1.5。
                  2026-11-15 用户要求：删掉上方「获取更多插件」（官方插件仓外链）这一行，
                  只留插件中心 —— 取插件的唯一入口就是中心，不再教用户手动去 GitHub 下 ZIP。 */}
              <div className="settings-translate settings-plugins-more">
                <div className="settings-translate-text">
                  <div className="settings-translate-title">
                    <Puzzle size={13} strokeWidth={1.5} />
                    {t("side.pluginCenter")}
                    <SettingHint text={t("settings.pluginCenterHint")} />
                  </div>
                  {workshopPanel?.installed ? (
                    <div className="settings-plugins-url">
                      {t("settings.pluginCenterVersion", {
                        version: workshopPanel.version ?? "?",
                      })}
                    </div>
                  ) : (
                    <div className="settings-plugins-url">
                      {PLUGIN_CENTER_REPO_URL.replace(/^https:\/\//, "")}
                    </div>
                  )}
                  {workshopDownloading && workshopProgress.total > 0 && (
                    <div className="settings-plugins-url">
                      {t("settings.pluginCenterDownloading", {
                        // 夹在 0–100：实际下载长度可能与服务端给的 total 有出入
                        percent: Math.min(
                          100,
                          Math.max(
                            0,
                            Math.round(
                              (workshopProgress.received / workshopProgress.total) * 100,
                            ),
                          ),
                        ),
                      })}
                    </div>
                  )}
                </div>
                <div className="settings-data-actions">
                  {workshopPanel?.installed ? (
                    <>
                      <button
                        className="settings-data-btn"
                        onClick={() => void openWorkshopPanel()}
                      >
                        <Puzzle size={13} strokeWidth={1.5} />
                        {t("settings.pluginCenterOpen")}
                      </button>
                      <button
                        className="settings-data-btn"
                        onClick={() => void uninstallWorkshopPanel()}
                        disabled={workshopDownloading}
                      >
                        <Trash2 size={13} strokeWidth={1.5} />
                        {t("settings.pluginCenterUninstall")}
                      </button>
                    </>
                  ) : (
                    <button
                      className="settings-data-btn"
                      onClick={() => void downloadWorkshopPanel()}
                      disabled={workshopDownloading}
                    >
                      {workshopDownloading ? (
                        <LoaderCircle size={13} strokeWidth={1.5} className="spin" />
                      ) : (
                        <Puzzle size={13} strokeWidth={1.5} />
                      )}
                      {workshopDownloading
                        ? t("settings.pluginCenterDownloadingShort")
                        : t("settings.pluginCenterDownload")}
                    </button>
                  )}
                </div>
              </div>
              {/* 面板自动更新（2.2.1）：面板是独立产物、不跟软件发版，
                  不开自动检查的话用户会永远停在装它那天的版本。默认开，
                  关掉后连一次请求都不发（后端同样以此为准）。 */}
              <PluginCenterAutoUpdate />
            </section>

            {!IS_LINUX && (
              <section className="settings-section">
                <div className="detail-heading">
                {t("settings.affinity")}
                <SettingHint text={t("settings.affinityHelp")} />
              </div>
                {/* 状态行自己订阅 affinityConnection（每 2 秒轮询一次） */}
                <AffinityStatusRow />
                <div className="settings-row" data-relation="enable-below">
                  <div>
                    <div className="settings-label">{t("settings.affinityEnable")}<SettingHint text={t("settings.affinityEnableSub")} /></div>
                  </div>
                  <PillToggle
                    on={settings.affinityEnabled}
                    onChange={(on) => {
                      void updateSettings({ ...settings, affinityEnabled: on }).then(() =>
                        refreshAffinityConnection(),
                      );
                    }}
                    label={t("settings.affinityEnable")}
                  />
                </div>
                <div className="settings-row">
                  <div>
                    <div className="settings-label">{t("settings.affinityDeactivate")}<SettingHint text={t("settings.affinityDeactivateSub")} /></div>
                  </div>
                  <PillToggle
                    on={settings.affinityDeactivateOnQuit}
                    onChange={(on) =>
                      void updateSettings({ ...settings, affinityDeactivateOnQuit: on })
                    }
                    label={t("settings.affinityDeactivate")}
                  />
                </div>

              </section>
            )}

            <section className="settings-section">
              <div className="detail-heading">
                {t("settings.online")}
                <SettingHint text={`${t("settings.onlineHelp")}
${t("settings.onlineHosts")}`} />
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-label"><Cloud size={13} strokeWidth={1.5} /> {t("settings.onlineEnable")}<SettingHint text={t("settings.onlineEnableSub")} /></div>
                </div>
                <PillToggle
                  on={settings.onlineFontsEnabled}
                  onChange={(on) => {
                    void updateSettings({ ...settings, onlineFontsEnabled: on });
                    if (!on) useFontStore.setState({ onlineFamilies: null, onlineDetail: null });
                  }}
                  label={t("settings.onlineEnable")}
                />
              </div>

            </section>

            </div>
            <div className="set-group" data-section="data" hidden={!show("data")}>
            <section className="settings-section">
              <div className="detail-heading">{t("settings.libraryData")}</div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">
                    <DatabaseBackup size={13} strokeWidth={1.5} /> {t("settings.curation")}<SettingHint text={t("settings.curationSub")} /></div>
                  <label className="settings-check" data-hint-text={t("settings.exportPackHint")}>
                    <input
                      type="checkbox"
                      checked={exportFonts}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setExportFonts(next);
                        try {
                          localStorage.setItem(EXPORT_FONTS_KEY, next ? "1" : "0");
                        } catch {
                          // 隐私模式下写不进去：只影响「下次还记不记得」，不影响这次导出
                        }
                      }}
                    />
                    <span>{t("settings.exportPackToggle")}</span>
                  </label>
                  {exportFonts && lastPackAt !== null && (
                    <span className="settings-check-note tabular">
                      {t("settings.lastPackAt", { date: fmtYmd(lastPackAt) })}
                    </span>
                  )}
                </div>
                <div className="settings-data-actions">
                  <button
                    className="settings-data-btn"
                    onClick={() => void exportData()}
                    title={exportFonts ? t("settings.exportPackTitle") : t("settings.exportDataTitle")}
                  >
                    {/* 勾了「连字体一起」显示整包图标，否则显示纯整理数据图标 */}
                    <ArtIcon name={exportFonts ? "exportPack" : "exportData"} size={14} />
                    {t("settings.export")}
                  </button>
                  <button className="settings-data-btn" onClick={() => void importData()}>
                    <FolderOpen size={14} strokeWidth={1.5} />
                    {t("settings.import")}
                  </button>
                </div>
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">
                    {t("settings.dedupe")}
                    <SettingHint
                      text={`${t("settings.dedupeSub")}
${t("settings.dedupeWhy")}
${t("settings.dedupeRule")}`}
                    />
                  </div>
                </div>
                <div className="settings-data-actions">
                  <button
                    className="settings-data-btn"
                    data-hint="hint.dedupePreview"
                    onClick={() => void runDedupe(true)}
                  >
                    {t("settings.dedupePreview")}
                  </button>
                  <button
                    className="settings-data-btn"
                    data-hint="hint.dedupeRun"
                    onClick={() => void runDedupe(false)}
                  >
                    {t("settings.dedupeRun")}
                  </button>
                  <button
                    className="settings-data-btn"
                    data-hint="hint.dedupeRestore"
                    onClick={() => void restoreDedupe()}
                  >
                    {t("settings.dedupeRestore")}
                  </button>
                </div>
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">
                    {t("settings.registryRepair")}
                    <SettingHint text={t("settings.registryRepairSub")} />
                  </div>
                </div>
                <div className="settings-data-actions">
                  <button
                    className="settings-data-btn"
                    data-hint="hint.registryRepairPreview"
                    onClick={() => void runRegistryRepair(true)}
                  >
                    {t("settings.registryRepairPreview")}
                  </button>
                  <button
                    className="settings-data-btn"
                    data-hint="hint.registryRepairRun"
                    onClick={onRegistryRepairClick}
                  >
                    {repairArmed
                      ? t("settings.registryRepairRunArmed")
                      : t("settings.registryRepairRun")}
                  </button>
                </div>
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">
                    <FolderSync size={13} strokeWidth={1.5} /> {t("settings.labelResync")}
                  </div>
                  <SettingHint
                    text={`${t("settings.labelResyncSub")}
${t("settings.labelResyncWhy")}`}
                  />
                </div>
                <div className="settings-data-actions">
                  <button
                    className="settings-data-btn"
                    onClick={() => setResyncOpen(true)}
                    disabled={scanning}
                  >
                    {t("settings.labelResyncOpen")}
                  </button>
                </div>
              </div>
            </section>

            </div>
            <div className="set-group" data-section="appearance" hidden={!show("appearance")}>
            <section className="settings-section">
              <div className="detail-heading">{t("settings.appearance")}</div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">
                    <SunMoon size={13} strokeWidth={1.5} /> {t("settings.theme")}<SettingHint text={t("settings.themeSub")} /></div>
                </div>
                <div
                  className="seg"
                  role="radiogroup"
                  aria-label={t("settings.theme")}
                  onKeyDown={radioKeys}
                >
                  {(["light", "dark", "system"] as const).map((mode) => (
                    <button
                      key={mode}
                      role="radio"
                      aria-checked={themePref === mode}
                      tabIndex={themePref === mode ? 0 : -1}
                      className={
                        themePref === mode
                          ? "seg-btn on"
                          : "seg-btn"
                      }
                      onClick={() => setThemePref(mode)}
                    >
                      {t(`theme.${mode}`)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">
                    <Palette size={13} strokeWidth={1.5} /> {t("settings.frameGlowMain")}<SettingHint text={t("settings.frameGlowSub")} /></div>
                </div>
                <FrameGlowPicker pref="main" />
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">
                    <Palette size={13} strokeWidth={1.5} /> {t("settings.frameGlowQuick")}</div>
                </div>
                <FrameGlowPicker pref="quick" />
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">
                    <Eye size={13} strokeWidth={1.5} /> {t("settings.motion")}<SettingHint text={t("settings.reduceMotionSub")} /></div>
                </div>
                <div
                  className="seg"
                  role="radiogroup"
                  aria-label={t("settings.motion")}
                  onKeyDown={radioKeys}
                >
                  {(["system", "reduced"] as const).map((mode) => (
                    <button
                      key={mode}
                      role="radio"
                      aria-checked={motionPref === mode}
                      tabIndex={motionPref === mode ? 0 : -1}
                      className={
                        motionPref === mode
                          ? "seg-btn on"
                          : "seg-btn"
                      }
                      onClick={() => setMotionPref(mode)}
                    >
                      {t(mode === "system" ? "settings.motionSystem" : "settings.motionReduced")}
                    </button>
                  ))}
                </div>
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">
                    <Eye size={13} strokeWidth={1.5} /> {t("settings.reduceTransparency")}<SettingHint text={t("settings.reduceTransparencySub")} /></div>
                </div>
                <PillToggle
                  on={transparencyPref === "reduced"}
                  onChange={(on) => setTransparencyPref(on ? "reduced" : "full")}
                  label={t("settings.reduceTransparency")}
                />
              </div>
              <div className="settings-row settings-col">
                <div>
                  <div className="settings-label">
                    <Scaling size={13} strokeWidth={1.5} /> {t("settings.uiScale")}
                  </div>
                  <div className="settings-sub">
                    {uiScale === "auto"
                      ? t("settings.uiScaleAutoSub", { percent: Math.round(appliedScale * 100) })
                      : t("settings.uiScaleSub")}
                  </div>
                </div>
                <div
                  className="seg seg-fill"
                  role="radiogroup"
                  aria-label={t("settings.uiScale")}
                  onKeyDown={radioKeys}
                >
                  {(["auto", 0.8, 0.9, 1, 1.1, 1.25] as const).map((step) => (
                    <button
                      key={String(step)}
                      role="radio"
                      aria-checked={uiScale === step}
                      tabIndex={uiScale === step ? 0 : -1}
                      className={
                        uiScale === step
                          ? "seg-btn on"
                          : "seg-btn"
                      }
                      onClick={() => setUiScale(step)}
                    >
                      {step === "auto" ? t("settings.uiScaleAuto") : `${Math.round(step * 100)}%`}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="settings-section">
              <div className="detail-heading">{t("settings.sound")}</div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">
                    <Volume2 size={13} strokeWidth={1.5} /> {t("settings.interfaceSounds")}<SettingHint text={t("settings.interfaceSoundsSub")} /></div>
                </div>
                <div
                  className="seg"
                  role="radiogroup"
                  aria-label={t("settings.soundLevelAria")}
                  onKeyDown={radioKeys}
                >
                  {(["off", "subtle", "on"] as const).map((lvl) => (
                    <button
                      key={lvl}
                      role="radio"
                      aria-checked={soundPref === lvl}
                      tabIndex={soundPref === lvl ? 0 : -1}
                      className={
                        soundPref === lvl
                          ? "seg-btn on"
                          : "seg-btn"
                      }
                      onClick={() => setSoundPref(lvl)}
                    >
                      {t(`sound.${lvl}`)}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <AutoTagSection />
            </div>
            <div className="set-group" data-section="update" hidden={!show("update")}>
            <UpdateSection />

            <footer className="settings-footer tabular">
              <img className="settings-footer-icon" src="/favicon.png" alt="" draggable={false} />
              FontManager {displayVersion(t)} · {APP_LICENSE} · {t("settings.footerNote")} ·{" "}
              <button
                className="settings-replay"
                onClick={() => {
                  setSettingsOpen(false);
                  useFontStore.getState().startTour();
                }}
              >
                {t("settings.replayTour")}
              </button>
            </footer>
            </div>

              </div>

              {/* 底栏：FontManager 的设置**全部即时生效**，所以这里不做「应用 / 保存设置」，
                  只如实说明状态 + 一个「完成」出口。摆一个点了也不写盘的按钮比没有更糟。 */}
              <footer className="set-foot">
                <span className="set-foot-note">{t("settings.instantApply")}</span>
                <button className="set-btn set-btn-accent" onClick={() => setSettingsOpen(false)}>
                  {t("settings.done")}
                </button>
              </footer>
            </section>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
    <LabelResyncDialog open={openState && resyncOpen} onClose={() => setResyncOpen(false)} />
    </>
  );
}
