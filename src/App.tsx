import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import { ipc } from "./lib/ipc";
import { UPDATE_RECHECK_TICK_MS, dueForUpdateCheck } from "./lib/updateGate";
import { MotionConfig, motion } from "motion/react";
import { Camera, Clock, FilterX, FolderOpen, History, Monitor, Power, PowerOff, SearchX, Star, Tag as TagIcon, Type } from "lucide-react";
import { useEffect, useMemo } from "react";
import { DetailPanel } from "./components/DetailPanel";
import { ResizeGrips } from "./components/ResizeGrips";
import { Titlebar } from "./components/Titlebar";
import { DropZone } from "./components/DropZone";
import { FontGrid } from "./components/FontGrid";
import { FontList } from "./components/FontList";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { TrashView } from "./components/TrashView";
import { OnlineView } from "./components/OnlineView";
import { AboutView } from "./components/AboutView";
import { SpecimenView } from "./components/SpecimenView";
import { SnapshotBar } from "./components/SnapshotBar";
import { CollectionBar } from "./components/CollectionBar";
import { CompareOverlay } from "./components/CompareOverlay";
import { SelectionBar } from "./components/SelectionBar";
import { SettingsOverlay } from "./components/SettingsOverlay";
import { PanelHost, OPEN_WORKSHOP_EVENT } from "./components/PanelHost";
import { ShortcutsOverlay } from "./components/ShortcutsOverlay";
import { CommandPalette } from "./components/CommandPalette";
import { QuickBar } from "./components/QuickBar";
import { WarmFooter } from "./components/WarmFooter";
import { LoadProgress } from "./components/LoadProgress";
import { PluginProgress } from "./components/PluginProgress";
import { PluginToastBridge } from "./components/PluginToastBridge";
import { PackProgress } from "./components/PackProgress";
import { ApplyProgress } from "./components/ApplyProgress";
import { BulkTagPrompt } from "./components/BulkTagPrompt";
import { DuplicateDialog } from "./components/DuplicateDialog";
import { TrashConfirmDialog } from "./components/TrashConfirmDialog";
import { ResumeBatchDialog } from "./components/ResumeBatchDialog";
import { DestructiveConfirmDialog } from "./components/DestructiveConfirmDialog";
import { Onboarding } from "./components/Onboarding";
import { ContextMenuHost, isContextMenuOpen, openContextMenuAt } from "./design/primitives/ContextMenu";
import { HoverHintHost } from "./design/primitives/HoverHint";
import { buildFamilyMenu } from "./lib/menus";
import { overlayOpen } from "./lib/overlayRegistry";
import { useCtrlWheelZoom } from "./lib/useCtrlWheelZoom";
import { Toaster, toast } from "./design/primitives/Toast";
import { easeTop, spring } from "./design/springs";
import { INTRO_OFF, useIntro } from "./lib/useIntro";
import { activeFilterCount, familiesFor, selectVisibleFamilies, useFontStore, type Nav } from "./state/fontStore";
import { useT, t as translate } from "./lib/i18n";
import type { LocalePref } from "./lib/i18n";
import { DiagHud } from "./components/DiagHud";
import { experiment } from "./lib/experiment";
import { ensureThumbIndex } from "./lib/thumb";
import { refreshPluginMenus, refreshPluginList } from "./lib/pluginMenuBridge";

/**
 * 诊断 HUD 开关。只在 `?diag=1` 时挂载：它每 500ms 刷一次文本、常驻一个 rAF 采样循环，
 * 不能默认开着去影响它自己要测的东西。
 */
const DIAG_HUD = experiment.diag();

/**
 * 启动页最短显示时长：**2026-11-14 起移到原生侧**（`lib.rs::SPLASH_MIN_SHOW` = 1500ms）。
 *
 * 原来这里有一个 `SPLASH_MIN_MS` 在本侧 `setTimeout` 补足，问题是时间原点是
 * 主窗口 JS 的开始时刻，而 splash 窗口比它晚建 200~400ms —— 按这个原点补 1.5 秒，
 * 启动页实际只亮 1.1 秒。现在只保留一条判据：原生侧从**启动页 show 那一刻**算，
 * 前端只管把「种子就绪」告诉它（`splash_done`），什么时候淡出由它定。
 *
 * 用户 2026-11-14 的要求是「每一次打开软件都要先看到启动页，字体少也不许一闪就没」，
 * 所以这个值只会往大调，不要为了「启动更快」把它改小。
 */

/**
 * 交接只许发生一次。StrictMode 会把 effect 跑两遍，而 `splash_done` 虽然幂等，
 * 重复调用会让日志里出现两条交接记录（`splash_done` 内部还有一层 finished 判据）。
 */
let splashHandedOff = false;

function ScanSkeleton() {
  const t = useT();
  const { done, total } = useFontStore((s) => s.scanProgress);
  return (
    <div className="scan-skeleton">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="skeleton skeleton-card" style={{ animationDelay: `${i * 0.08}s` }} />
      ))}
      <div className="scan-progress tabular">
        {total > 0 ? t("scan.reading", { done, total }) : t("scan.finding")}
      </div>
    </div>
  );
}

function EmptyLibrary({
  searching,
  filtered,
  nav,
}: {
  searching: boolean;
  /** 搜索词之外的条件（筛选菜单里的那些）。两者要分开说，否则会出现
   *  「筛出来 0 条」却提示「你的字体库还空着」这种自相矛盾的空状态 */
  filtered: boolean;
  nav: Nav;
}) {
  const t = useT();
  const intro = useIntro();

  let icon = <Type size={26} strokeWidth={1.5} />;
  let title = t("empty.library.title");
  let hint = t("empty.library.body");
  if (searching) {
    icon = <SearchX size={26} strokeWidth={1.5} />;
    title = t("empty.search.title");
    hint = t("empty.search.body");
  } else if (filtered) {
    // 库里有字体，只是被筛没了：这时候说「字体库还空着」是错的
    icon = <FilterX size={26} strokeWidth={1.5} />;
    title = t("empty.filtered.title");
    hint = t("empty.filtered.body");
  } else if (nav.kind === "favorites") {
    icon = <Star size={26} strokeWidth={1.5} />;
    title = t("empty.favorites.title");
    hint = t("empty.favorites.body");
  } else if (nav.kind === "lastImported") {
    icon = <History size={26} strokeWidth={1.5} />;
    title = t("empty.lastImported.title");
    hint = t("empty.lastImported.body");
  } else if (nav.kind === "collection") {
    icon = <FolderOpen size={26} strokeWidth={1.5} />;
    title = t("empty.collection.title");
    hint = t("empty.collection.body", { name: nav.name });
  } else if (nav.kind === "snapshot") {
    icon = <Camera size={26} strokeWidth={1.5} />;
    title = t("empty.snapshot.title");
    hint = t("empty.snapshot.body");
  } else if (nav.kind === "tag") {
    icon = <TagIcon size={26} strokeWidth={1.5} />;
    title = t("empty.tag.title");
    hint = t("empty.tag.body");
  } else if (nav.kind === "activated") {
    icon = <Power size={26} strokeWidth={1.5} />;
    title = t("empty.activated.title");
    hint = t("empty.activated.body");
  } else if (nav.kind === "activatedSession") {
    icon = <Clock size={26} strokeWidth={1.5} />;
    title = t("empty.session.title");
    hint = t("empty.session.body");
  } else if (nav.kind === "deactivated") {
    icon = <PowerOff size={26} strokeWidth={1.5} />;
    title = t("empty.deactivated.title");
    hint = t("empty.deactivated.body");
  } else if (nav.kind === "system") {
    icon = <Monitor size={26} strokeWidth={1.5} />;
    title = t("empty.system.title");
    hint = t("empty.system.body");
  }
  /**
   * 空态换「理由」时的 key：库空 / 搜不到 / 筛没了 / 某个分组空了……
   * 原来是一个实例直接换字符串，文字硬跳（审计 P2-3）。
   */
  const emptyKey = searching
    ? "search"
    : filtered
      ? "filtered"
      : `${nav.kind}:${"name" in nav && nav.name ? nav.name : ""}`;
  /**
   * 空态的主行动（2026-11-19，交互细节 2.4.1 的遗留项）。
   *
   * 判据很硬：**按钮只在「按下去真的会结束这个空态」时出现**。
   *
   * 2026-11-25 修正：原来这里手写了一份「筛选条件」子集，漏了评分 / 标签 / 分组 / 快照，
   * 于是顶栏角标明明亮着 3 条、列表也筛空了，空态却不给按钮。现在改成和角标
   * 共用 `activeFilterCount()`，只要有任何一条筛选就算；另外停在标签 / 分组 / 快照
   * 视图里也给它 —— 那三项现在也归「清除筛选」管（清完回字体库，空态就结束了）。
   * 其它「空」是内容状态（收藏夹还空着、已停用里没有字体），没有安全的默认动作，
   * 就只留说明，不硬塞一个点了没用的按钮。
   */
  const anyFilter = useFontStore((s) => activeFilterCount(s) > 0);
  const inScopeView =
    nav.kind === "tag" || nav.kind === "collection" || nav.kind === "snapshot";
  const action = searching
    ? {
        label: t("empty.action.clearSearch"),
        run: () => useFontStore.getState().setSearch(""),
      }
    : anyFilter || inScopeView
      ? {
          label: t("empty.action.clearFilters"),
          run: () => useFontStore.getState().resetFilters(),
        }
      : null;
  return (
    <motion.div
      className="empty-state"
      initial={intro ? { opacity: 0, y: 16 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={intro ? spring : INTRO_OFF}
    >
      {/* 内层带 key：换理由时重挂载、只做 120ms 淡入，不再硬跳 */}
      <motion.div
        key={emptyKey}
        className="empty-inner"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.12 }}
      >
        <span className="empty-tile">{icon}</span>
        <h2>{title}</h2>
        <p>{hint}</p>
        {action && (
          <button className="empty-action" onClick={action.run}>
            {action.label}
          </button>
        )}
      </motion.div>
    </motion.div>
  );
}

/**
 * 是否有「顶层弹层」正在占着键盘：弹窗、浮层、右键菜单、下拉菜单、导览、输入提示。
 *
 * 全局字库快捷键必须在它们打开时整体让路 —— 否则 Escape 会穿透去清选择、
 * Ctrl+K / `?` 会再叠一个弹窗上来、焦点陷阱也会互相打架（§5 第 8 条）。
 *
 * 排序 / 筛选这两个下拉菜单是组件内部的开关，store 里看不到，走 `overlayOpen()`
 * 的登记表（0.9.8 BUG-B）：以前漏了它们，菜单开着按 Delete 会删掉背后看不见的字族。
 */
function topLayerOpen(): boolean {
  const st = useFontStore.getState();
  return (
    st.compare != null ||
    st.settingsOpen ||
    st.helpOpen ||
    st.paletteOpen ||
    st.tourStep != null ||
    st.bulkTagFor != null ||
    st.pendingCollectionFor != null ||
    st.pendingSnapshotFor != null ||
    st.duplicateReport != null ||
    st.onlineDetail != null ||
    isContextMenuOpen() ||
    overlayOpen()
  );
}

/** 当前页面是否在「浏览字族」（回收站 / 关于 / 在线栏目没有字族可操作） */
function familyNav(nav: Nav): boolean {
  return nav.kind !== "trash" && nav.kind !== "about" && nav.kind !== "online";
}

/**
 * Ctrl+滚轮调字号在弹层打开时让路：设置面板 / 对比 / 帮助里滚动的是弹层自己的内容，
 * 顺手把背后的字族放大没有意义。模块级常量是为了让 hook 的依赖保持稳定。
 */
const wheelZoomBlocked = () => topLayerOpen();

function MainContent() {
  const phase = useFontStore((s) => s.phase);
  const nav = useFontStore((s) => s.nav);
  const viewMode = useFontStore((s) => s.viewMode);
  const fonts = useFontStore((s) => s.fonts);
  const tags = useFontStore((s) => s.tags);
  const collections = useFontStore((s) => s.collections);
  const collectionFaces = useFontStore((s) => s.collectionFaces);
  const snapshots = useFontStore((s) => s.snapshots);
  const favorites = useFontStore((s) => s.favorites);
  const sessionActivated = useFontStore((s) => s.sessionActivated);
  const lastImported = useFontStore((s) => s.lastImported);
  const notes = useFontStore((s) => s.notes);
  const search = useFontStore((s) => s.search);
  const scriptFilter = useFontStore((s) => s.scriptFilter);
  const variableOnly = useFontStore((s) => s.variableOnly);
  const toggleableOnly = useFontStore((s) => s.toggleableOnly);
  const incompleteOnly = useFontStore((s) => s.incompleteOnly);
  const formatFilter = useFontStore((s) => s.formatFilter);
  const featureFilter = useFontStore((s) => s.featureFilter);
  const sourceFilter = useFontStore((s) => s.sourceFilter);
  const charFilter = useFontStore((s) => s.charFilter);
  const charMatches = useFontStore((s) => s.charMatches);
  const sort = useFontStore((s) => s.sort);
  const licenseFilter = useFontStore((s) => s.licenseFilter);
  const copyrightStatus = useFontStore((s) => s.copyrightStatus);
  const ratings = useFontStore((s) => s.ratings);
  const ratingFilter = useFontStore((s) => s.ratingFilter);
  const tagFilter = useFontStore((s) => s.tagFilter);
  const collectionFilter = useFontStore((s) => s.collectionFilter);
  const snapshotFilter = useFontStore((s) => s.snapshotFilter);
  const activatedAt = useFontStore((s) => s.activatedAt);

  const families = useMemo(
    () =>
      selectVisibleFamilies({
        fonts, tags, collections, collectionFaces, snapshots, favorites, sessionActivated, lastImported, notes, search,
        scriptFilter, formatFilter, featureFilter, sourceFilter, charFilter, charMatches,
        variableOnly, toggleableOnly, incompleteOnly, licenseFilter, copyrightStatus, nav, sort,
        tagFilter, collectionFilter, snapshotFilter,
        ratings, ratingFilter, activatedAt,
      }),
    [fonts, tags, collections, collectionFaces, snapshots, favorites, sessionActivated, lastImported, notes, search, scriptFilter, formatFilter, featureFilter, sourceFilter, charFilter, charMatches, variableOnly, toggleableOnly, incompleteOnly, licenseFilter, copyrightStatus, nav, sort, ratings, ratingFilter, activatedAt, tagFilter, collectionFilter, snapshotFilter],
  );

  // 非字族浏览页面（回收站 / 关于 / 在线栏目）没有「可见字族顺序」，必须清空：
  // 以前这里照样写入，导致在这些页面按 Delete / 空格仍在操作字库里选中的字族
  // ——删掉的东西根本不在屏幕上（§5 第 7 条）。
  const browsable = familyNav(nav);
  useEffect(() => {
    useFontStore.setState({ visibleOrder: browsable ? families.map((f) => f.name) : [] });
  }, [families, browsable]);

  /**
   * 缩略图索引（§13）：启动时拉一次 key 列表，卡片才能**同步**判断「有没有现成的图」。
   * 不能等卡片自己异步查 —— 那样首帧渲染文字、随后换成图片，用户看到的就是闪烁。
   */
  useEffect(() => {
    if (experiment.thumbnail()) void ensureThumbIndex();
  }, []);

  /**
   * 插件的右键菜单项：启动后拉一次清单缓存起来（菜单是纯函数，拿不到 React 状态）。
   * 没有插件时这一步什么都不改，菜单与之前完全一样。
   */
  useEffect(() => {
    // 一次 IPC 同时喂两处：右键菜单缓存 + 搜索建议的插件清单（1.8.1）
    void refreshPluginMenus();
  }, []);

  /**
   * 检查更新（1.8.1；1.9.2 起常驻期间也复查）。
   *
   * 用户口径：**每天最多查一次，有更新只提醒，装不装由用户决定**。
   * 三层节流一起用，缺一个都会变成骚扰：
   *   ① `updateCheck === false` → 一次请求都不发（内网机器 / 有出网审计的用户）；
   *   ② 24 小时内检查过 → 跳过（GitHub 匿名接口 60 次/小时/IP）；
   *   ③ 用户点过「跳过这个版本」→ 不提示（后端回报 `skipped`）。
   *
   * 全程不下载任何东西，只在**确实有新版本**时弹一条带「查看」按钮的提示。
   * 断网 / 限流 / 仓库没发布都是常态，失败一律静默 —— 一个检查更新不该制造错误弹窗。
   *
   * 为什么不是「启动时跑一次」了事：这是托盘常驻型软件，用户开着好几天不重启，
   * 只在启动查 = 这几天永远不会被提醒。定时器每 6 小时看一眼「到 24 小时了没有」，
   * 判断只是读一次 prefs，不联网。
   */
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const prefs = await ipc.getPrefs();
        if (!alive) return;
        if (prefs?.updateCheck === false) return;
        if (!dueForUpdateCheck(prefs?.updateLastCheck)) return;
        const info = await ipc.checkUpdate(false);
        if (!alive || !info.hasUpdate || info.skipped) return;
        toast.success(
          translate("update.availableTitle", { version: info.latest }),
          translate("update.availableDetail"),
          undefined,
          { label: translate("update.openRelease"), run: () => void ipc.openUrl(info.url) },
        );
      } catch {
        /* 静默：见上面的注释 */
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), UPDATE_RECHECK_TICK_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
    // 只在挂载时起：t 变化（切语言）不该重新发起检查
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * 插件中心面板的**自动更新**（2.2.1）。
   *
   * 为什么不在「点开面板」时做：面板是藏在数据目录里的一堆静态文件，
   * 用户不点它就一直用不上新版本；而设置页在「已安装」状态下只有「打开 / 卸载」，
   * 没有「检查更新」这个动作 —— 不主动查，用户永远不知道有新面板。
   *
   * 口径（与后端 `workshop_panel_autoupdate` 的闸门对齐，这里只做第一道）：
   *   - **面板没装 → 什么都不做**：装不装是用户的选择，不能替他决定；
   *   - 开关 `pluginCenterAutoUpdate === false` → 不查（后端也再判一次）；
   *   - 后端 24 小时内查过就自己跳过，前端不重复判时间；
   *   - 延迟 12 秒再跑：别和首屏加载、字体扫描抢网络与线程；
   *   - 失败静默：断网、限流、仓库改名都是常态，自动更新不该弹错误。
   */
  useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(async () => {
      try {
        const prefs = await ipc.getPrefs();
        if (!alive || prefs?.pluginCenterAutoUpdate === false) return;
        const status = await ipc.workshopPanelStatus();
        // 没装就不查（后端同样有这道闸门，这里先挡住一次 IPC 往返）
        if (!alive || !status.installed) return;
        const out = await ipc.workshopPanelAutoupdate();
        if (!alive || !out.updated) return;
        window.dispatchEvent(new CustomEvent("workshop-panel-changed"));
        toast.success(
          translate("toast.pluginCenterUpdated", { version: out.to ?? "" }),
        );
      } catch {
        /* 静默：见上面的注释 */
      }
    }, 12_000);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // 挂载时起一次；切语言不该重新触发
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 标签到期的自动清除（用户 2026-11-13）：到期粒度是天，10 分钟扫一次足够。
  // 启动那一次在 fontStore.init() 恢复完偏好之后已经扫过，这里只负责后续。
  useEffect(() => {
    const timer = window.setInterval(
      () => void useFontStore.getState().sweepExpiredTags(),
      10 * 60 * 1000,
    );
    return () => window.clearInterval(timer);
  }, []);

  if (nav.kind === "trash") return <TrashView />;
  if (nav.kind === "about") return <AboutView />;
  if (nav.kind === "online") return <OnlineView />;
  // 一个字体都还没读到才显示骨架屏；种子一到（fonts 非空）就直接上列表，
  // 底部进度条继续跟着全量读（ADR-07：全程只允许出现一次骨架屏）。
  if (phase === "scanning" && fonts.length === 0) return <ScanSkeleton />;
  const body =
    families.length === 0 ? (
      <EmptyLibrary
        nav={nav}
        searching={search.trim().length > 0}
        filtered={
          scriptFilter.length > 0 ||
          formatFilter.length > 0 ||
          featureFilter.length > 0 ||
          sourceFilter !== "all" ||
          charFilter.length > 0 ||
          variableOnly ||
          toggleableOnly ||
          /* ← 这三项原来漏了：勾「只看不完整 / 损坏」筛出 0 条时会误报「字体库还空着」 */
          incompleteOnly ||
          licenseFilter.length > 0 ||
          tagFilter.length > 0 ||
          collectionFilter.length > 0 ||
          snapshotFilter.length > 0 ||
          Object.keys(copyrightStatus).length > 0
        }
      />
    ) : viewMode === "specimen" ? (
      <SpecimenView families={families} />
    ) : viewMode === "grid" ? (
      <FontGrid families={families} />
    ) : (
      <FontList families={families} />
    );
  if (nav.kind === "snapshot") {
    return (
      <div className="snapshot-view">
        <SnapshotBar name={nav.name} />
        {body}
      </div>
    );
  }
  // 分组视图也有一条同款操作条（用户 2026-11-10）：快照能切换/合并，分组也要能
  if (nav.kind === "collection") {
    return (
      <div className="snapshot-view">
        <CollectionBar name={nav.name} />
        {body}
      </div>
    );
  }
  return body;
}

export default function App() {
  const t = useT();
  const init = useFontStore((s) => s.init);
  const viewMode = useFontStore((s) => s.viewMode);
  // 在线面板要把主工具栏藏掉，这里得知道当前停在哪一页
  const nav = useFontStore((s) => s.nav);
  const motionPref = useFontStore((s) => s.motionPref);
  const quickbar = useFontStore((s) => s.quickbar);
  const morph = useFontStore((s) => s.morph);
  // 窗口形变期间不要再播放入场动画，否则内容跳动和窗口缩放两套运动会互相打架
  const intro = useIntro();

  // Ctrl + 滚轮调预览字号：完整界面（卡片 / 列表 / 样张）与速览界面同一个手势、
  // 同一个偏好。挂在 App 上而不是各个视图里 —— 光标停在哪都能调，且切视图不用重挂。
  useCtrlWheelZoom(wheelZoomBlocked);

  /**
   * 滚动条「靠近才变粗」（用户 2026-11-10，同日二改：全软件统一）。
   *
   * 平时是 1px 发丝线（R4 的设计口径），可 1px 的条根本抓不住、拖不动。第一版只判
   * **窗口右缘**，于是详情面板、速览列表、设置面板这些不在窗口最右边的滚动条永远不生效 ——
   * 用户直接指出「软件里所有有滑块的地方都要这样」。现在改成**逐个滚动容器**判：
   * 指针落在某个能竖向滚动的容器右缘 14px 内，就给该容器自己挂 `.scroll-hot`，
   * CSS 里把 thumb 的视觉宽度从 1px 放到 6px（槽位不变，不挤压布局）。
   *
   * 指针压在滚动条本身上时拿不到 mousemove，class 会保持上一次的结果 —— 这正好是想要的：
   * 往里挪的那一下已经让它变粗了，手按上去就能拖。用 rAF 节流，避免每次移动都改 class。
   */
  useEffect(() => {
    let raf = 0;
    let hot: HTMLElement | null = null;
    const clearHot = () => {
      hot?.classList.remove("scroll-hot");
      hot = null;
    };
    const onMove = (e: MouseEvent) => {
      if (raf) return;
      const { clientX, clientY, target } = e;
      raf = requestAnimationFrame(() => {
        raf = 0;
        let found: HTMLElement | null = null;
        for (let n = target as HTMLElement | null; n && n !== document.body; n = n.parentElement) {
          // 只有真能滚的容器才算（内容比可视区高），否则整页都会被误判
          if (n.scrollHeight - n.clientHeight <= 2) continue;
          const r = n.getBoundingClientRect();
          // 槽位 10px，再留 4px 余量：14px 内且指针确实在这个容器的上下范围里
          if (
            clientX >= r.right - 14 &&
            clientX <= r.right + 1 &&
            clientY >= r.top &&
            clientY <= r.bottom
          ) {
            found = n;
            break;
          }
        }
        if (found !== hot) {
          clearHot();
          if (found) found.classList.add("scroll-hot");
          hot = found;
        }
      });
    };
    const onLeave = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      clearHot();
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    document.addEventListener("mouseleave", onLeave);
    window.addEventListener("blur", onLeave);
    return () => {
      window.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("blur", onLeave);
      if (raf) cancelAnimationFrame(raf);
      clearHot();
    };
  }, []);


  useEffect(() => {
    // 断点查询已收进 fontStore.init()（rescan 之后）：有未完成的批量时
    // 启动恢复让位、只弹 ResumeBatchDialog——见 init 里的 DEF-4 注释。
    void init().then(() => {
      // 窗口由原生侧打开（`splash_done`）：种子就绪那一刻它才 show，
      // 所以这里**不再** show —— 那条旧路径会让主界面在黑屏上先亮起来，
      // 启动页的存在就没意义了。
      // 双击 .S-/.P-/.D-FontManager 启动时，后端把路径暂存在这里；
      // init 完成再导入，扫描流程不会被插队
      void ipc
        .takePendingOpenFile()
        .then((path) => {
          if (path) void useFontStore.getState().importLibraryFile(path);
        })
        .catch(() => {});
    });
  }, [init]);

  /**
   * 启动页 → 主界面的交接（§5.3）。
   *
   * 分工是硬的：启动页画「种子装载」，主界面接手后画「全量扫描剩余部分」，
   * 两段进度互不重叠。所以这里一旦看到 `seedReady` 就交棒，**绝不等全量结果**。
   *
   * `seedReady` 含 3s 超时兜底与「种子为空」两种终态，也就是说种子失败 / 超时
   * 也走这条路 —— 启动页不写红字、不弹错，直接进主界面由它给可重试提示。
   */
  useEffect(() => {
    const handoff = (seedReady: boolean) => {
      if (!seedReady || splashHandedOff) return;
      splashHandedOff = true;
      // 不再在本侧等最短时长：`splash_done` 会从启动页 show 那一刻补足 1.5 秒，
      // 补够了才置 finished（启动页据此淡出），再关窗、显示主界面。
      void ipc.splashDone().catch(() => {
        // 原生侧没接上（命令缺失 / 用的还是旧 Rust 产物）：自己把主窗口亮出来。
        // 宁可闪一下骨架屏，也不能停在「splash 已淡出、什么都没有」的黑屏上 ——
        // 那等于软件打不开。Rust 的 15s watchdog 是第二道保险，但用户不该为
        // 一次 IPC 失败等 15 秒。
        if (!useFontStore.getState().startMinimized) void getCurrentWindow().show();
      });
    };
    handoff(useFontStore.getState().seedReady);
    // 不能用 selector 版 subscribe：本项目没装 subscribeWithSelector 中间件
    return useFontStore.subscribe((s) => handoff(s.seedReady));
  }, []);

  // 软件已经开着时用户又点了一次桌面 / 开始菜单图标（原生侧拦下第二个进程并发来这个事件）：
  // 不管此刻停在速览细线、最小化还是托盘里，都回到已经在开着的那个「完整界面」。
  useEffect(() => {
    let un: (() => void) | undefined;
    let dead = false;
    void listen("app://activate", async () => {
      const st = useFontStore.getState();
      // 速览 → 完整界面走它自己的还原流程（还原窗口几何、取消置顶、再显示出来）
      if (st.quickbar) await st.setQuickbar(false);
      const win = getCurrentWindow();
      await win.unminimize().catch(() => {});
      await win.show().catch(() => {});
      await win.setFocus().catch(() => {});
    })
      .then((f) => {
        if (dead) {
          void f();
          return;
        }
        un = f;
      })
      .catch((e) => console.warn("[single-instance] 监听唤起事件失败", e));
    return () => {
      dead = true;
      un?.();
    };
  }, []);

  /**
   * 最大化时去掉外壳那 3px 内缩（--frame-inset = 0）与圆角：
   * 系统窗口最大化后是贴满屏幕的直角，这里留着 3px 边距会在屏幕四边透出桌面，
   * 阴影也会跟着消失一半 —— 用户 2026-11-24 报「最大化还有阴影」。
   * 用 DOM 属性而不是 React 状态：命中它的只有 CSS，不需要重渲染。
   */
  useEffect(() => {
    const win = getCurrentWindow();
    let alive = true;
    let un: (() => void) | undefined;
    const sync = () => {
      void win
        .isMaximized()
        .then((v) => {
          if (alive) document.documentElement.dataset.maximized = v ? "true" : "false";
        })
        .catch(() => {
          /* 读不到就保持上一次的值 */
        });
    };
    sync();
    void win
      .onResized(sync)
      .then((f) => {
        if (alive) un = f;
        else f();
      })
      .catch(() => {
        /* 拿不到 resize 事件时只在挂载时同步一次 */
      });
    return () => {
      alive = false;
      un?.();
    };
  }, []);

  // 软件已经开着时双击 .S-/.P-/.D-FontManager：第二个进程把路径写到请求文件后退出，
  // 首实例在这里收到路径，统一走「内容嗅探 → 分发导入」。
  useEffect(() => {
    let un: (() => void) | undefined;
    // StrictMode 双调用 / 热重载时 cleanup 会早于 listen 完成，那时 un 还是 undefined，
    // 监听器就永远解绑不掉。用 dead 记住「已经卸载过」，resolve 后补一次解绑。
    let dead = false;
    void listen<string>("app://open-file", (e) => {
      const path = e.payload;
      if (typeof path === "string" && path) {
        void useFontStore.getState().importLibraryFile(path);
      }
    })
      .then((f) => {
        if (dead) {
          void f();
          return;
        }
        un = f;
      })
      .catch((e) => console.warn("[open-file] 监听文件打开事件失败", e));
    return () => {
      dead = true;
      un?.();
    };
  }, []);

  // 系统级 Alt+`：即使软件在后台、鼠标在别的软件里，也能把速览面板叫出来。
  // 停在完整界面时按它 = 切进速览，并立刻把面板展开（默认进入是收成顶部一条）。
  useEffect(() => {
    let un: (() => void) | undefined;
    let dead = false;
    void listen("quickbar://hotkey", async () => {
      const st = useFontStore.getState();
      if (st.quickbar) return; // 已经在速览里：交给速览自己的监听处理展开 / 收起
      // 设置里关掉「在完整界面按快捷键唤出速览」时就什么都不做——
      // 有些用户把这个键注册给了别的软件，只想在速览里用它来展开/收起
      if (!st.quickbarHotkeyOpens) return;
      // 可能被最小化在任务栏里 / 藏在托盘：先进速览前把窗口捞回来，
      // 否则进速览那一步的改尺寸会被系统吞掉（最小化状态下改几何无效）
      const win = getCurrentWindow();
      await win.unminimize().catch(() => {});
      await win.show().catch(() => {});
      // 一次到位：进速览直接落成细线并展开面板，中途不出现「速览已收起」提示条
      await st.openQuickbarPanel();
    })
      .then((f) => {
        if (dead) {
          void f();
          return;
        }
        un = f;
      })
      .catch((e) => console.warn("[hotkey] 监听全局快捷键失败", e));
    return () => {
      dead = true;
      un?.();
    };
  }, []);

  // 系统级热键注册失败（多半是撞了别的软件 / 输入法）：明确告诉用户，
  // 否则「按了没反应」根本无从排查。payload 是被占用的那组键。
  useEffect(() => {
    let un: (() => void) | undefined;
    let dead = false;
    void listen<string>("quickbar://hotkey-error", (e) => {
      toast.error(t("toast.hotkeyFailed"), String(e.payload ?? ""));
    })
      .then((f) => {
        if (dead) {
          void f();
          return;
        }
        un = f;
      })
      .catch(() => {});
    return () => {
      dead = true;
      un?.();
    };
  }, [t]);

  // 托盘自绘菜单的动作回执（Rust 侧先 show_main 再 emit，见 lib.rs 的三个命令）：
  // - tray://open → 切到设置面板 / 打开插件中心（插件中心真正的取地址与单例去重
  //   都在 PanelHost，这里只转发窗口内部事件，与标题栏按钮同一条路径）；
  // - tray://locale → 热切语言（不重启窗口）：setLocalePref 自带持久化与即时生效；
  // - tray://library-changed → 托盘里切了字体库：重拉设置 + 重扫列表。
  useEffect(() => {
    let dead = false;
    const offs: Array<Promise<() => void>> = [
      listen<{ target: string }>("tray://open", async (e) => {
        const st = useFontStore.getState();
        // 主窗口可能停在速览细线上：先还原完整界面再开面板（与 app://activate 同一套）
        if (st.quickbar) await st.setQuickbar(false);
        if (e.payload?.target === "settings") {
          st.setSettingsOpen(true);
        } else if (e.payload?.target === "pluginCenter") {
          // 没装面板时 PanelHost 会用现成的 pluginCenterOpenFailed 词条报错，
          // 这里不必再包一层（本轮不加主窗口新文案）
          window.dispatchEvent(new CustomEvent(OPEN_WORKSHOP_EVENT));
        }
      }),
      listen<{ code: string }>("tray://locale", (e) => {
        const code = e.payload?.code;
        if (!code) return;
        const st = useFontStore.getState();
        if (st.localePref !== code) st.setLocalePref(code as LocalePref);
      }),
      listen("tray://library-changed", async () => {
        const st = useFontStore.getState();
        try {
          // 设置页的库清单要跟后端对齐（托盘侧已经写盘）
          useFontStore.setState({ settings: await ipc.getSettings() });
        } catch {
        }
        // 托盘切库后列表必须跟着换：rescan 自带 single-flight，重复触发无副作用
        void st.rescan();
      }),
    ];
    void Promise.all(offs)
      .then((fns) => {
        if (dead) {
          for (const off of fns) off();
          return;
        }
        return;
      })
      .catch((e) => console.warn("[tray-menu] 监听托盘菜单事件失败", e));
    return () => {
      dead = true;
      void Promise.all(offs).then((fns) => {
        for (const off of fns) off();
      });
    };
  }, []);

  // 插件中心面板是独立窗口，装/卸插件后主程序广播 `plugins:changed`：
  // 这里重拉一次清单（同时喂右键菜单缓存与搜索建议 store）。
  // 必须写在速览的提前 return 之前 —— 速览里也要能搜到刚装的插件。
  useEffect(() => {
    let un: (() => void) | undefined;
    let dead = false;
    void listen("plugins:changed", () => {
      void refreshPluginList();
    })
      .then((f) => {
        if (dead) {
          void f();
          return;
        }
        un = f;
      })
      .catch(() => {});
    return () => {
      dead = true;
      un?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // 更靠内的一层（弹层自己的 handler、卡片上的键盘处理）已经消费掉这个键
      if (e.defaultPrevented) return;
      const tgt = e.target instanceof Element ? e.target : null;
      const inField =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        !!tgt?.closest("[contenteditable='true'], [contenteditable=''], [role='textbox']");
      /**
       * 焦点在「本身就吃 Space 的控件」上时，**只有 Space** 要让路：
       * 以前只排除 input / textarea，焦点落在按钮上按 Space 会既切字体又点按钮（§5 第 6 条）。
       * 注意不要排除 div[role=button]（字族卡片），那张卡片没有自己的 Space 行为。
       *
       * 名字带 Space 是刻意的：0.9.7 里它被顺手复用到了 `?` 分支上，
       * 导致「点过任意按钮之后 ? 就打不开帮助」——按钮只消费 Space / Enter，
       * 不消费 `?`。以后再加纯全局键，别拿这个变量当通用门禁（0.9.8 BUG-A）。
       */
      const spaceTakenByTarget = !!tgt?.closest("button, a[href], select, [contenteditable='true']");
      // 速览界面有自己的一套快捷键，主界面的快捷键在这里一律不生效
      const st = useFontStore.getState();
      if (st.quickbar) return;

      // Ctrl/⌘+K 与「?」允许用来关掉自己 —— 否则一旦有弹层就再也关不掉了。
      // 打开则互斥：已经开着别的顶层弹层时不给再叠一个（§5 第 8 条）。
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (st.paletteOpen) {
          st.setPaletteOpen(false);
          return;
        }
        if (topLayerOpen()) return;
        st.setPaletteOpen(true);
        return;
      }
      // 「?」是纯全局键，不看焦点落在哪（按钮不消费它）：只要不在输入框里就应该能开
      if (e.key === "?" && !inField) {
        if (st.helpOpen) {
          e.preventDefault();
          st.setHelpOpen(false);
          return;
        }
        if (topLayerOpen()) return;
        e.preventDefault();
        st.setHelpOpen(true);
        return;
      }

      // 任一顶层弹层 / 右键菜单 / 导览开着：其余全局快捷键整体让路。
      // Escape 由最上层自己的 handler 消费（它们都是 window 级监听），
      // 这里再处理就会「关弹窗的同时把选择也清了」。
      if (topLayerOpen()) return;

      if (e.key === "Escape") {
        // 搜索框里的 Esc 以前是死键：`!inField` 把整段跳过，用户想清空搜索或退出
        // 选择都毫无反应（0.9.9-1 实测确认）。分级处理：有内容先清空；空的就把焦点
        // 撤离输入框，再按一次自然落到下面的「取消选择」上。
        const inSearch = (e.target as Element | null)?.id === "global-search";
        if (inSearch) {
          e.preventDefault();
          if (st.search.trim()) st.setSearch("");
          else (e.target as HTMLElement | null)?.blur();
          return;
        }
        if (!inField) {
          st.setComparePicking(false);
          st.select(null);
        }
      }
      if (e.key === "/" && !inField) {
        e.preventDefault();
        document.getElementById("global-search")?.focus();
      }

      if ((e.key === "a" || e.key === "A") && (e.metaKey || e.ctrlKey) && !inField) {
        const st = useFontStore.getState();
        if (st.compare || st.settingsOpen || st.helpOpen || st.paletteOpen) return;
        // 种子阶段静默忽略（PRD R-11）：此刻列表只是全量的一小部分，全选出来的
        // 是「一百多个」而不是「四千多个」，用户随后的批量操作全会落在这个残缺集合上。
        // 不弹提示：用户按 Ctrl+A 时并不指望有一句解释，等到 ready 自然就恢复了。
        if (st.phase !== "ready") return;
        e.preventDefault();
        st.selectAll();
      }

      const arrows = ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"];
      if (arrows.includes(e.key) && !inField) {
        const st = useFontStore.getState();
        if (st.compare || st.settingsOpen || st.helpOpen) return;
        const order = st.visibleOrder;
        if (order.length === 0) return;
        e.preventDefault();
        const cur = st.selectedFamily ? order.indexOf(st.selectedFamily) : -1;
        const next =
          e.key === "Home" ? 0
          : e.key === "End" ? order.length - 1
          : e.key === "ArrowDown" || e.key === "ArrowRight"
            ? Math.min(cur + 1, order.length - 1)
            : Math.max(cur - 1, 0);
        st.selectWith(order[next], e.shiftKey ? "range" : "single", order);
      }
      if (e.key === " " && !inField && !spaceTakenByTarget) {
        const st = useFontStore.getState();
        if (!familyNav(st.nav)) return;
        if (st.compare || st.settingsOpen || st.helpOpen || !st.selectedFamily) return;
        e.preventDefault();
        const fam = familiesFor(st.fonts, st.tags).get(st.selectedFamily);
        if (fam?.deactivatable) {
          void st.setFamilyActive(fam.name, !fam.active);
        }
      }

      if ((e.key === "c" || e.key === "C") && !inField && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const st = useFontStore.getState();
        if (st.compare || st.settingsOpen || st.helpOpen || st.selection.length < 2) return;
        e.preventDefault();
        st.openCompare(st.selection);
      }

      if ((e.key === "f" || e.key === "F") && !inField && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const st = useFontStore.getState();
        if (st.compare || st.settingsOpen || st.helpOpen || !st.selectedFamily) return;
        e.preventDefault();
        void st.toggleFavorite(st.selectedFamily);
      }
      /**
       * L-03 / X-003：T = 跳到详情面板的标签输入框。
       *
       * 侧栏标签空态从 2.3.0 起就写着「选中字体后按 T 打标签」，但全局键盘
       * 从来没有 T 分支 —— 提示在说谎。这里补上实现而不是改文案：标签是高频动作，
       * 一个字母直达输入框比「先去点输入框」省一次鼠标。
       *
       * 取不到输入框（样张视图不渲染详情面板）就静默放弃：那里本来就没有标签可打。
       */
      if ((e.key === "t" || e.key === "T") && !inField && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const st = useFontStore.getState();
        if (st.compare || st.settingsOpen || st.helpOpen || !st.selectedFamily) return;
        const tagInput = document.getElementById("detail-tag-input");
        if (!tagInput) return;
        e.preventDefault();
        tagInput.focus();
      }
      if ((e.key === "Delete" || e.key === "Del") && !inField) {
        const st = useFontStore.getState();
        // 回收站 / 关于 / 在线栏目没有「字族浏览」上下文：这里的 Delete 一律不碰字库，
        // 否则会删掉屏幕上根本不存在的那个选中字族（§5 第 7 条）
        if (!familyNav(st.nav)) return;
        if (st.compare || st.settingsOpen || st.helpOpen) return;

        const doomed =
          st.selection.length > 0
            ? st.selection
            : st.selectedFamily
              ? [st.selectedFamily]
              : [];

        // ① 有选中 → 内容区语义。分组/快照里是「移出成员」（不删字体），
        //    其他视图保持原来的「移到回收站」。Shift 是逃生口：无论在哪都真删。
        //    必须先判「有选中」再判侧栏焦点 —— 侧栏行是原生 button，点完焦点会留在
        //    那一行上；顺序反了就会「点了分组 → 又点了里面一个字体 → 按 Delete
        //    连分组一起删掉」，那是数据灾难（0.9.9-1 设计要点）。
        if (doomed.length > 0) {
          e.preventDefault();
          if (!e.shiftKey && st.nav.kind === "collection") {
            const name = st.nav.name;
            void st.removeFamiliesFromCollection(name, doomed).then(() => st.select(null));
            return;
          }
          if (!e.shiftKey && st.nav.kind === "snapshot") {
            const name = st.nav.name;
            void st.removeFamiliesFromSnapshot(name, doomed).then(() => st.select(null));
            return;
          }
          // C9：走统一入口 —— 少量直接删，超过阈值先弹确认（全选后误按 Delete 的护栏）
          st.requestTrash(doomed);
          return;
        }

        // ② 没选中 → 看焦点是否停在侧栏的分组/快照行上，是就删掉这个容器。
        //    用属性判定而不是 instanceof HTMLButtonElement：NavRow 现在是
        //    motion.button，将来若改成 div+role 也不会坏。
        const row = (document.activeElement as HTMLElement | null)?.closest?.(
          "[data-nav-kind]",
        );
        const kind = row?.getAttribute("data-nav-kind");
        const container = row?.getAttribute("data-nav-name");
        if (!container) return;
        if (kind === "collection") {
          e.preventDefault();
          // DEF-1：与右键菜单同一个入口——非空分组先弹确认
          st.requestDeleteCollection(container);
          return;
        }
        if (kind === "snapshot") {
          e.preventDefault();
          // L-01：与右键菜单 / 操作条同一个入口 —— 真删之前先弹确认
          st.requestDeleteSnapshot(container);
        }
      }

      if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
        const st = useFontStore.getState();
        if (!familyNav(st.nav)) return;
        if (inField || st.compare || st.settingsOpen || st.helpOpen || !st.selectedFamily) return;
        e.preventDefault();
        const fam = familiesFor(st.fonts, st.tags).get(st.selectedFamily);
        if (!fam) return;
        const card = document.querySelector(`[data-family="${CSS.escape(fam.name)}"]`);
        const r = card?.getBoundingClientRect();
        openContextMenuAt(
          r ? r.left + Math.min(r.width / 2, 240) : window.innerWidth / 2,
          r ? Math.min(r.top + 40, window.innerHeight - 80) : window.innerHeight / 2,
          buildFamilyMenu(fam),
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 圆角半径全局常量：完整界面（.app-frame）和速览（.qb-frame）用同一个值——
  // 8 物理像素 / DPR（= Win11 DWM 圆角的固定半径，完整界面原来是系统圆角）。
  // 不做取整：CSS 支持小数，除出来是多少就是多少，任何 DPR 下都精确等于 8 物理像素。
  useEffect(() => {
    const dpr = window.devicePixelRatio || 1;
    document.documentElement.style.setProperty("--qb-radius", `${8 / dpr}px`);
  }, []);

  useEffect(() => {
    const on = morph != null;
    document.body.classList.toggle("is-morphing", on);
    return () => document.body.classList.remove("is-morphing");
  }, [morph]);

  if (quickbar) {
    return (
      <MotionConfig reducedMotion={motionPref === "reduced" ? "always" : "user"}>
        <QuickBar />
        {/* 导览在速览态下也要活着：它自己要讲速览这一步（1.9.3）。只带导览这一层，
            完整界面那些浮层（DropZone / SelectionBar / 设置 / 右键菜单…）在速览里
            没有意义，也不能顺手带出来。 */}
        <Onboarding />
        <ContextMenuHost />
        <Toaster />
        <ResizeGrips />
        <HoverHintHost />
        {DIAG_HUD && <DiagHud />}
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion={motionPref === "reduced" ? "always" : "user"}>
      <motion.div
        // 从速览切回来时把内容钉在主界面尺寸上，窗口只是逐步把它露出来；
        // morph-fade 让内容随窗口一起浮现，节奏与 Windows 的窗口动画一致
        className={morph ? "app-frame morph-fade" : "app-frame"}
        style={
          morph
            ? {
                // 钉住值偏小时外壳不满窗，宝蓝描边外会露 WebView 底；max() 让外壳永远铺到窗口边缘。
                // 进入速览的缩小途中钉住值恒大于视口，max() 仍取钉住值，防重排语义不变。
                width: `max(${morph.width}px, 100%)`,
                height: `max(${morph.height}px, 100%)`,
              }
            : undefined
        }
        initial={intro && !morph ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={intro && !morph ? easeTop : INTRO_OFF}
      >
        <Titlebar />
        <div className={viewMode === "specimen" ? "app-shell shell-specimen" : "app-shell"}>
          <Sidebar />
          <div className="app-main">
            {/* 在线面板自带搜索与筛选：主工具栏（字号 / 排序 / 对比 / 视图切换）在那里
                全是死控件，留着只会让人以为坏了。「关于」页同样没有字库上下文
                （C-043）：排序 / 筛选 / 对比在那一页点了没有任何效果，一并收掉。 */}
            {nav.kind !== "online" && nav.kind !== "about" && <TopBar />}
            <main className="app-content">
              <MainContent />
            </main>
            <PackProgress />
            <LoadProgress />
            <ApplyProgress />
            <PluginProgress />
            {/* 插件 toast（1.5.2）：后端转发 plugin:toast，这里接到应用内提示上 */}
            <PluginToastBridge />
            <WarmFooter />
          </div>
          {/* 样张视图是「挑字」界面：详情面板要收起来，否则中间只剩两列，
              四千多款字体翻起来太窄（用户 2026-11-05 明确要求不显示） */}
          {viewMode !== "specimen" && <DetailPanel />}
        </div>
      </motion.div>
      <DropZone />
      <SelectionBar />
      <CompareOverlay />
      <SettingsOverlay />
      {/* 插件中心 / 插件设置界面：都在这一个遮罩层里（2026-11-19 用户要求）。 */}
      <PanelHost />
      <ShortcutsOverlay />
      <CommandPalette />
      <BulkTagPrompt />
      <Onboarding />
      <ContextMenuHost />
      <DuplicateDialog />
      <TrashConfirmDialog />
      <ResumeBatchDialog />
      <DestructiveConfirmDialog />
      {/* 完整界面的提示条要让开顶栏（2026-11-19）：位置由 --toast-safe-top 决定，
          速览窗口那个不带类，保持原位。 */}
      <Toaster className="toaster-main" />
      <ResizeGrips />
      <HoverHintHost />
      {DIAG_HUD && <DiagHud />}
    </MotionConfig>
  );
}
