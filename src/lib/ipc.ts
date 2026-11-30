import { invoke } from "@tauri-apps/api/core";

export type FontFormat = "otf" | "ttf" | "woff" | "woff2" | "unknown";
export type FontSource = "system" | "user" | "managed";
export type Classification = "serif" | "sans" | "mono" | "display" | "script" | "unknown";

/**
 * E2：批量启停断点（state.json 的 `pending_batch`）。
 * 批量跑到一半进程退出时留下的「还剩哪些没做」，下次启动弹窗问用户要不要续。
 */
export interface PendingBatch {
  /** 还没做启停的字体路径（有序） */
  remaining: string[];
  /** 已完成的字面数（展示用） */
  done: number;
  total: number;
  /** true = 启用，false = 停用 */
  active: boolean;
}

export interface VariationAxis {
  tag: string;
  min: number;
  default: number;
  max: number;
}

/** name 表里的一个本地化字族名 */
export interface LocalizedFontName {
  /** BCP-47 语言标签（en / zh-Hans / ja …），识别不出时为英文语言名 */
  lang: string;
  name: string;
}

export interface FontFace {
  id: string;
  path: string;

  previewPath: string | null;
  faceIndex: number;
  family: string;
  style: string;
  postscriptName: string | null;
  /** name 表里的多语言字族名（en / zh-Hans / ja …），可能为空 */
  localizedNames?: LocalizedFontName[];
  foundry: string | null;
  license: string | null;
  licenseUrl: string | null;
  copyright: string | null;
  /**
   * 按「版权信息文件 > 文件夹备注 > 字体自带信息」判定的版权分类
   * （free / paid / timelimited / unknown）。字体库目录里的字体才有。
   */
  copyrightClass?: string | null;
  /** 从同目录授权文档摘出的「哪些渠道能 / 不能商用」原话（只摘原句，不改写） */
  licenseNote?: string | null;
  format: FontFormat;
  isVariable: boolean;
  axes: VariationAxis[];
  weight: number;
  italic: boolean;
  monospaced: boolean;
  classification: Classification;
  /**
   * OS/2 `panose`（10 字节视觉描述向量）。全 0 / 全 1（Any / No Fit）时后端直接给 null，
   * 表示「这个字体没填」。**只给自动标签当弱证据用，不参与一级分类。**
   */
  panose?: number[] | null;
  /** OS/2 `sFamilyClass` 原始 16 位值（高位 classId、低位 subclassId），0 → null */
  sFamilyClass?: number | null;
  scripts: string[];
  features: string[];
  glyphCount: number;
  /**
   * 损坏 / 不完整的原因（解析失败、缺 name 表、0 字形、缺 cmap、文件读不出来）。
   * null / undefined = 正常。系统字体不标记。
   */
  incomplete?: string | null;
  fileSize: number;
  source: FontSource;
  deactivatable: boolean;
  active: boolean;
  /** 入库时间（Unix 秒），系统字体等无记录时为 null */
  addedAt: number | null;
}

export interface CharsetStats {
  /** cmap 可用码位总数（去掉控制字符、代理区、私用区、重复码位） */
  total: number;
  han: number;
  kana: number;
  hangul: number;
  latin: number;
  symbols: number;
}

export interface TrashEntry {
  id: string;
  originalPath: string;
  trashedPath: string;
  family: string;
  trashedAt: number;
}

/**
 * 快照条目：只记录字体自身的可移植信息，不含目录、不携带字体文件。
 * 换电脑 / 字体库路径不同时，靠 key（postScriptName 等）+ 字族样式重新对上号。
 */
export interface SnapshotEntry {
  /** 跨设备可移植标识（ps:postscriptname 或 fam:字族|样式|字重|斜体|面索引） */
  key: string;
  /** 旧版数据里的绝对路径，仅用于升级/导入时反查，新数据不写入 */
  path?: string;
  family: string;
  /** 字体样式名，key 失效时作为兜底匹配 */
  style: string;
  /** 该条目是否为系统安装的字体（应用快照时系统字体不受影响） */
  system: boolean;
}

export interface Snapshot {
  name: string;
  /** 创建时间（毫秒时间戳） */
  createdAt: number;
  entries: SnapshotEntry[];
}

export interface InstallResult {
  installed: FontFace[];
  errors: string[];
  duplicates: string[];
  /** 本次跳过的 WOFF/WOFF2 个数（同字体已有 ttf/otf，或 woff2 不受支持） */
  webfontsSkipped?: number;
  /** 「移动」导入跨盘降级成「复制 + 源文件进回收站」的源路径（C7） */
  recycledSources?: string[];
  /** 因「一个压缩包里混了多个字族」被整包拒绝的包 */
  rejectedZips?: RejectedZip[];
  /**
   * 族名读不出来、被收进「未识别字体（…）」兜底目录的文件名。
   * name 表编码太偏（GBK / Big5 / Mac Roman）或记录损坏时会发生，字体本身没坏。
   */
  unrecognized?: string[];
}

/** 混装多个字族、被整包拒绝导入的压缩包 */
export interface RejectedZip {
  /** 压缩包文件名 */
  name: string;
  /** 包里识别到的字族名（最多 5 个） */
  families: string[];
  /** 被拒绝的字体文件数 */
  fontCount: number;
}

export interface ScanProgress {
  done: number;
  total: number;
}

export interface InstallProgress {
  file: string;
  done: number;
  total: number;
  ok: boolean;
  error: string | null;
}

export type AdobeApp = "photoshop" | "illustrator" | "coreldraw";

/**
 * 整包（`.FontManager`）导入导出的进度。和 `ScanProgress` 不是一回事：
 * 那个是「读字库」，这个是自己打字/解包，所以要另外给用户看。
 */
export interface PackProgress {
  kind: "export" | "import";
  phase: string;
  done: number;
  total: number;
  /** 当前第几卷 / 共几卷；单卷时都是 1 */
  part: number;
  parts: number;
  bytes: number;
  current: string;
}

/** 打包结果（见 src-tauri/src/library_pack.rs::PackExportReport） */
export interface PackExportReport {
  paths: string[];
  parts: number;
  files: number;
  bytes: number;
  /** 因为是系统字体副本而被排除的数量 */
  skippedSystem: number;
}

/** 解包结果（见 src-tauri/src/library_pack.rs::PackImportReport） */
export interface PackImportReport {
  curation: string | null;
  added: number;
  skipped: number;
  failed: number;
  parts: number;
  /** 用户只拷了一部分卷过来时，这里列出缺的卷号 */
  missingParts: number[];
  libraryDir: string;
}


/** 右键菜单 / 命令面板里「在 … 中应用」的目标软件（新增目标只改这一处） */
export const ADOBE_APPS: readonly AdobeApp[] = ["photoshop", "illustrator", "coreldraw"];

/** CorelDRAW 只有 Windows 版后端（走 COM），其它平台不展示该条目 */
const IS_WINDOWS = !/mac|iphone|ipad|linux|android/i.test(navigator.platform);

/** 当前平台实际可用的目标（菜单 / 命令面板只遍历这个） */
export const AVAILABLE_ADOBE_APPS: readonly AdobeApp[] = ADOBE_APPS.filter(
  (app) => app !== "coreldraw" || IS_WINDOWS,
);

/** 「归置重复字体」的结果（见 src-tauri/src/scanner.rs::DedupeReport） */
export interface DedupeReport {
  moved: number;
  failed: number;
  bytes: number;
  /** 归置目标目录（绝对路径） */
  dest: string;
  dryRun: boolean;
  samples: string[];
  /** 名字对上了但内容和系统那份不一样（多半是另一个版本）→ 保留未动 */
  skippedDifferent: number;
  /** 文件名撞车但其实不是同一个字体（PS 名对不上 / 文件里夹着系统没有的字族）→ 保留未动 */
  skippedPartial: number;
}

/**
 * 「修复字体注册表重名」里的单条处理结果
 * （见 src-tauri 的 `registry_repair` 命令）。
 *
 * 背景：快照 / 批量启用早期版本给同名副本各写了一条 HKCU 字体注册表项，
 * 系统字体列表里于是出现没有基名的 `(2)` 项。后端逐条判定怎么处理，
 * 前端只负责把结果讲清楚。
 */
export interface RegistryRepairItem {
  /** 注册表项里登记的字族名 */
  name: string;
  /** 该项指向的字体文件绝对路径 */
  path: string;
  /** rename = 补上基名、remove = 删掉多余项、keep = 看起来合理，不动 */
  action: "rename" | "remove" | "keep";
  /** action 为 rename 时的新名字（其余情况为 null） */
  newName?: string | null;
  /** 为什么这么处理（给用户看的一句话，后端已本地化前的原始描述） */
  reason: string;
}

/** 「修复字体注册表重名」的结果（dryRun = true 时只统计，不写注册表） */
export interface RegistryRepairReport {
  dryRun: boolean;
  /** 扫过的注册表项数量 */
  scanned: number;
  /** 疑似没有基名的重名项数量（0 = 无需修复） */
  orphans: number;
  renamed: number;
  removed: number;
  kept: number;
  failed: number;
  /** 真修时的注册表备份文件路径（dryRun 时为 null） */
  backupPath?: string | null;
  items: RegistryRepairItem[];
  /** 后端补充的说明行（例如权限不足、已存在同名项） */
  notes: string[];
}

/** 目标软件的预热进度（底部指示条用）：百分比到 100 表示随时可以立刻应用字体 */
export interface AppWarm {
  id: AdobeApp;
  running: boolean;
  percent: number;
  /** managed / idle / probing / ready / failed / not-running */
  state: string;
  /** 接一次测量的耗时（毫秒），0 表示还没测过 */
  ms: number;
}

export interface AppSettings {
  extraDirs: string[];
  watchEnabled: boolean;
  autoActivateImports: boolean;
  libraryDir: string | null;
  /** 保存过的库地址（最多 3 个），设置页可一键切换 */
  libraryDirs: string[];
  libraryDirEnabled: boolean;
  affinityEnabled: boolean;
  affinityDeactivateOnQuit: boolean;
  onlineFontsEnabled: boolean;
}

export interface OnlineFamily {
  id: string;
  family: string;
  category: string;
  weights: number[];
  styles: string[];
  subsets: string[];
  variable: boolean;
  license: string;
  lastModified: string;
}

export interface OnlineCatalogue {
  fetchedAt: number;
  fromCache: boolean;
  families: OnlineFamily[];
}

export interface OnlineFile {
  name: string;
  style: string;
  weight: number;
  filename: string;
  postScriptName: string;
  fullName: string;
  copyright: string;
}

export interface OnlineFamilyDetail {
  id: string;
  family: string;
  designer: string;
  category: string;
  license: string;
  licenseName: string;
  licenseUrl: string;
  reservedFontName: string | null;
  copyright: string;
  files: OnlineFile[];
  licenseText: string;
  sourceDir: string;
}

export interface OnlineDownloadResult {
  family: string;
  paths: string[];
  /** 本次是否落了许可证文件（只补字重时为 null） */
  licensePath: string | null;
  source: string;
}

/** 在线安装的下载范围：只下缺的字重 / 只补版权文件 */
export interface OnlineInstallScope {
  /** null = 全部文件；数组 = 只下这些文件名（空数组 = 一个字体都不下） */
  files: string[] | null;
  /** 是否同时落许可证文件 */
  license: boolean;
}

export interface OnlineProgress {
  id: string;
  file: string;
  done: number;
  total: number;
}

/** 版权文件反查结果（族名 + PostScript 名双严格命中） */
export interface LicenseSaved {
  family: string;
  fileName: string;
  licenseName: string;
  licenseUrl: string;
  /** 匹配依据：命中的 PostScript 名 */
  postscript: string;
  /** 实际写入的目录 */
  written: string[];
}

export interface AffinityConnection {
  reachable: boolean;
  version: string | null;
  docCount: number;
  error: string | null;
}

/** copy = 复制进字体库（源文件夹保留）；move = 搬进字体库；link = 只登记路径 */
export type InstallMode = "link" | "move" | "copy";

/**
 * 字族名为空时补一个可用的名字。
 *
 * 少数字体把 name 表的字族名写成空串（ALLMYHAN、Wartorn、EXCEL、苏新诗古印宋简…）。
 * 后端解析已改成「空名回退文件名」，这里再兜一层：只要 family 是空的，就用
 * PostScript 名 → 文件名兜底，保证前端所有按 family 名的比较（启用/停用、选中、
 * 标签、快照条目）不会因为空串把所有这类字体串成一个族。
 */
export function withFamilyName(f: FontFace): FontFace {
  if ((f.family ?? "").trim()) return f;
  const ps = (f.postscriptName ?? "").trim();
  const base = (f.path.split(/[\\/]/).pop() ?? f.path).replace(/\.[^.]+$/, "");
  return { ...f, family: ps || base || "Unknown" };
}

export const normalizeFaces = (list: FontFace[]): FontFace[] => list.map(withFamilyName);

export const ipc = {  getSettings: () => invoke<AppSettings>("get_settings"),
  setSettings: (settings: AppSettings) => invoke<void>("set_settings", { settings }),
  /** 进入 / 退出速览界面：原生侧借此屏蔽「拖到屏幕顶部就最大化」 */
  setQuickbarMode: (mode: boolean) => invoke<void>("set_quickbar_mode", { mode }),
  /** 把速览窗口强行提到前台并给键盘焦点（热键叫出面板后调用） */
  focusQuickbar: () => invoke<void>("focus_quickbar"),
  /** 重新注册系统级快捷键（设置里改键后调用）；注册失败会 reject */
  setQuickbarHotkey: (hotkey: {
    vk: number;
    ctrl: boolean;
    alt: boolean;
    shift: boolean;
    meta: boolean;
    label?: string;
  }) => invoke<void>("set_quickbar_hotkey", { hotkey }),
  /** 收成细线后开启原生侧的光标靠近感应（细线太窄，光靠鼠标进窗口几乎碰不到） */
  setDockSensor: (active: boolean) => invoke<void>("set_dock_sensor", { active }),
  /**
   * 开关系统窗口圆角。收起态必须关掉：DWM 只给圆角窗口画阴影，
   * 一条 43px 的提示条在浅色桌面上会拖出一大圈阴影；关掉后圆角改由 CSS 画。
   */
  setWindowRounded: (on: boolean) => invoke<void>("set_window_rounded", { on }),
  setWindowTransitions: (disabled: boolean) =>
    invoke<void>("set_window_transitions", { disabled }),
  defaultLibraryDir: () => invoke<string>("default_library_dir"),
  /**
   * 在资源管理器里打开这个文件夹本身（进去看内容）。
   * 目录不要用 plugin-opener 的 revealItemInDir —— 那个是「打开父目录并选中」，
   * 点库地址旁的文件夹按钮会落到桌面上，而不是进到字体库里。
   */
  openFolder: (path: string) => invoke<void>("open_folder", { path }),
  /**
   * 打开文件所在目录并选中它（「位置」「在文件管理器中显示」）。
   * 文件也不要用 plugin-opener 的 revealItemInDir —— 系统字体放在 `C:\Windows\Fonts`，
   * 那是 shell 的虚拟字体文件夹，转 PIDL 会失败，插件直接抛错、界面弹「无法打开文件管理器」。
   * Rust 侧建不出 PIDL 时退化成「打开父目录」，不报错。
   */
  revealInFolder: (path: string) => invoke<void>("reveal_in_folder", { path }),
  /**
   * 用系统默认程序打开**一个文件**（不走资源管理器，直接交给关联程序）。
   * 目前只有 activation.log 用：插件崩了、界面上那行小字说不清时，用户能自己点开看全文。
   * 路径不存在时 Rust 侧返回 `Err("not a file: …")`。
   */
  openFile: (path: string) => invoke<void>("open_file", { path }),
  /** `activation.log` 的完整路径（`%APPDATA%\FontManager\activation.log`），给「查看日志」按钮用 */
  logFilePath: () => invoke<string>("log_file_path"),
  /** 给字体库文件夹挂上软件专属图标（灰底文件夹 + 抽出的纸 + 黑 F） */
  applyLibraryFolderIcon: (dir: string) =>
    invoke<void>("apply_library_folder_icon", { dir }),
  affinityConnection: () => invoke<AffinityConnection>("affinity_connection"),
  affinitySessionActivate: (paths: string[]) =>
    invoke<string[]>("affinity_session_activate", { paths }),
  onlineCatalogue: (force: boolean) => invoke<OnlineCatalogue>("online_catalogue", { force }),
  onlineFamily: (id: string) => invoke<OnlineFamilyDetail>("online_family", { id }),
  /** 下载字族文件。files 给 null = 全下；给数组 = 只下这些文件名；license 控制是否落许可证 */
  onlineDownload: (id: string, files: string[] | null = null, license = true) =>
    invoke<OnlineDownloadResult>("online_download", { id, files, license }),
  onlinePreview: (id: string) => invoke<string>("online_preview", { id }),
  onlineClearStaging: (id: string) => invoke<void>("online_clear_staging", { id }),
  onlineHosts: () => invoke<string[]>("online_hosts"),
  /** 列出各目录下的版权信息类文件（用于判断字族是否带版权文件） */
  infoFiles: (dirs: string[]) => invoke<Record<string, string[]>>("info_files", { dirs }),
  /** 用系统默认程序打开字库里的一个文件（详情面板「版权文件」点一下就开） */
  openLocalFile: (path: string) => invoke<void>("open_local_file", { path }),
  /**
   * 记录/撤销「软件里预览不出来」的字面（后端只写名单，不搬文件）。
   * 两档修复都失败时由 fontLoader 上报，能显示时摘掉。
   */
  setUnpreviewable: (ids: string[], on: boolean) => invoke<void>("set_unpreviewable", { ids, on }),
  /**
   * 按「族名 + PostScript 名」双严格匹配到上游反查许可证并写进字体目录。
   * 匹配不上返回 null（绝不猜）。
   */
  fontLicenseFetch: (family: string, postscripts: string[], dirs: string[]) =>
    invoke<LicenseSaved | null>("font_license_fetch", { family, postscripts, dirs }),
  scanFonts: () => invoke<FontFace[]>("scan_fonts").then(normalizeFaces),
  setFontActive: (path: string, active: boolean) =>
    invoke<void>("set_font_active", { path, active }),
  /**
   * 批量启停。
   *
   * `record`（2.1.4）：这次算不算「用户的持久意图」—— 后端据此维护激活台账。
   * 默认 `true`（界面上所有批量启停都是持久操作）；**启动时恢复上次启用**必须传 `false`，
   * 否则每次启动都在给自己的台账续命，用户再也停不掉那批字体（PRD §6）。
   */
  setFontsActive: (paths: string[], active: boolean, noSave?: boolean, record?: boolean) =>
    invoke<void>("set_fonts_active", {
      paths,
      active,
      noSave: noSave ?? false,
      record: record ?? true,
    }),
  setFontsActiveSession: (paths: string[]) =>
    invoke<void>("set_fonts_active_session", { paths }),
  /**
   * E2：批量启停「进行中」标志。置位期间关主窗口 = 藏进托盘后台继续跑，
   * 不退出进程；批量结束（含取消/失败）必须复位。
   */
  setBatchRunning: (on: boolean) => invoke<void>("set_batch_running", { on }),
  /** E2：写/清批量启停断点（`null` = 清除。一次落盘 2.4MB，调用方自行节流） */
  batchCheckpoint: (cp: PendingBatch | null) =>
    invoke<void>("batch_checkpoint", { cp }),
  /** E2：启动时查有没有没做完的批量（有 → 弹「继续吗」） */
  batchCheckpointGet: () => invoke<PendingBatch | null>("batch_checkpoint_get"),
  /**
   * 2.1.4：持久激活台账（用户意图的快照，已排序）。
   * 启动时用它补启用上次那批字体，取代原来的 `prefs.lastActivePaths`
   * （后者是扫描结果的派生值，扫描没完成时会被写成空数组）。
   */
  getActivePaths: () => invoke<string[]>("get_active_paths"),
  installFonts: (paths: string[], existing: string[], mode: InstallMode) =>
    invoke<InstallResult>("install_fonts", { paths, existing, mode }),
  installOnline: (
    paths: string[],
    existing: string[],
    family: string,
    licensePath: string | null,
    source: string,
    licenseDirs: string[] = [],
  ) =>
    invoke<InstallResult>("install_online_family", {
      paths,
      existing,
      family,
      licensePath,
      source,
      licenseDirs,
    }),
  uninstallFont: (path: string, family: string) =>
    invoke<TrashEntry>("uninstall_font", { path, family }),
  /**
   * 批量移到回收站（C8）。
   * 后端一次加锁、一次落盘、一次 WM_FONTCHANGE 广播 —— 单个文件走 `uninstallFont`
   * 会让 N 个文件产生 N 次整份 state 落盘（2.27 MB × N）。
   */
  uninstallFonts: (items: { path: string; family: string }[]) =>
    invoke<{ entries: TrashEntry[]; errors: string[] }>("uninstall_fonts", { items }),
  listTrash: () => invoke<TrashEntry[]>("list_trash"),
  restoreFromTrash: (entryId: string) => invoke<void>("restore_from_trash", { entryId }),
  deleteTrashEntry: (entryId: string) => invoke<void>("delete_trash_entry", { entryId }),
  emptyTrash: () => invoke<void>("empty_trash"),
  getTags: () => invoke<Record<string, string[]>>("get_tags"),
  setTags: (family: string, tags: string[]) => invoke<void>("set_tags", { family, tags }),
  /* ---- 标签元数据 / 标签分组（2.3.0，与 AssetManager 同一套语义） ---- */
  getTagMeta: () => invoke<Record<string, { color?: string; group?: string }>>("get_tag_meta"),
  getTagGroups: () => invoke<{ name: string; color?: string }[]>("get_tag_groups"),
  setTagColor: (tag: string, color: string | null) =>
    invoke<void>("tag_set_color", { tag, color }),
  setTagGroup: (tag: string, group: string | null) =>
    invoke<void>("tag_set_group", { tag, group }),
  /** 改名；撞到已有名字就是合并。返回被合并的关联条数 */
  renameTag: (old: string, next: string) => invoke<number>("tag_rename", { old, new: next }),
  /** 从所有字体上删掉一条标签。返回摘掉的关联条数 */
  deleteTag: (tag: string) => invoke<number>("tag_delete", { tag }),
  newTagGroup: (name: string) => invoke<void>("tag_group_new", { name }),
  renameTagGroup: (old: string, next: string) =>
    invoke<void>("tag_group_rename", { old, new: next }),
  setTagGroupColor: (name: string, color: string | null) =>
    invoke<void>("tag_group_set_color", { name, color }),
  /** 解散分组（标签回到未分组）。返回被解散出来的标签数 */
  deleteTagGroup: (name: string) => invoke<number>("tag_group_delete", { name }),
  getFavorites: () => invoke<string[]>("get_favorites"),
  getNotes: () => invoke<Record<string, string>>("get_notes"),
  setNote: (family: string, note: string) => invoke<void>("set_note", { family, note }),
  /** 把「授权原文」写进备注：只在该字族没有备注、且从没自动写过时生效，返回真正写了的字族 */
  seedLicenseNotes: (items: { family: string; note: string }[]) =>
    invoke<string[]>("seed_license_notes", { items }),
  setFavorite: (family: string, favorite: boolean) =>
    invoke<void>("set_favorite", { family, favorite }),
  getCharset: (path: string, faceIndex: number) =>
    invoke<number[]>("get_charset", { path, faceIndex }),
  getFeatures: (path: string, faceIndex: number) =>
    invoke<string[]>("get_features", { path, faceIndex }),
  /**
   * 把界面上改过的版权状态同步回字体库里的字族目录（目录名后缀跟着改）。
   * status 传 "auto" 时按「版权信息文件 > 文件夹备注 > 字体自带信息」重新判定。
   * 返回实际改名的目录数（系统字体等不在字体库里时为 0）。
   */
  /** 改版权并同步库目录名；失败原因会放在 errors 里带回来（不再只写日志） */
  syncFamilyCopyright: (family: string, status: string) =>
    invoke<{
      renamed: number;
      errors: string[];
      reactivateFailed: string[];
    }>("sync_family_copyright", { family, status }),
  /**
   * 按证据重算全库字族目录名（v7 迁移用）。默认只预演，`dryRun: false` 才真改。
   * 只有证据给出明确分类才会改名，判不出来的目录原样保留。
   */
  resyncLibraryLabels: (dryRun = true) =>
    invoke<{
      dry_run: boolean;
      checked: number;
      changed: number;
      unchanged: number;
      no_evidence: number;
      errors: string[];
      items: { from: string; to: string; class: string }[];
    }>("resync_library_labels", { dryRun }),
  /** 批量问「这些字面有没有中文字形」，返回同序布尔数组 */
  fontCjk: (probes: [string, number][]) =>
    invoke<boolean[]>("font_cjk", { probes }),
  /**
   * 批量问汉字覆盖档位："none" 一个汉字都没有 / "sparse" 有但明显不全 / "full" 正常中文字体。
   *
   * 比 fontCjk 多一档：「只有几百个字」的字体拿它排标题可以、排正文会缺字，
   * 卡片上要能和「一个汉字都没有」区分开。
   */
  fontHanCoverage: (probes: [string, number][]) =>
    invoke<("none" | "sparse" | "full")[]>("font_han_coverage", { probes }),
  /**
   * 精确统计字符集构成（详情面板用）：cmap 总码位数 + 汉字 / 假名 / 谚文 / 拉丁各多少。
   * 要枚举全部码位，只对当前打开的那个字面调用。
   */
  fontCharset: (probes: [string, number][]) =>
    invoke<CharsetStats[]>("font_charset", { probes }),
  /**
   * 问「这些字面里有没有 chars 里每个字符的字形」，返回同序的布尔矩阵
   * （外层对应 probes，内层对应 chars 的码位顺序）。用来按示例文字的语言标注缺字。
   */
  fontCoverage: (probes: [string, number][], chars: string) =>
    invoke<boolean[][]>("font_coverage", { probes, chars }),
  /**
   * 浏览器打不开这个字面时，要一份「能预览」的副本。
   *
   * 两类字体 WebView2 必定加载失败：`.ttc` 字体集合（只认单面 sfnt），
   * 以及 cmap 只有 Big5 / GBK / ShiftJIS 等旧编码子表的老字体。
   * 后端会把字面抽出来、把旧编码翻成 Unicode 重建 cmap，返回缓存文件路径；
   * 浏览器本来就能打开、或修不出来时返回 null。
   */
  fontPreviewFile: (path: string, faceIndex: number, level = 0) =>
    invoke<string | null>("font_preview_file", { path, faceIndex, level }),
  /** 列表预览专用子集：只含 `chars` 的字体副本。null = 这份字体不适合子集（CFF/TTC/可变/太小/0 命中） */
  listPreviewFont: (path: string, faceIndex: number, chars: string) =>
    invoke<{ path: string; bytes: number } | null>("list_preview_font", {
      path,
      faceIndex,
      chars,
    }),
  readTextFile: (path: string) => invoke<string>("read_text_file", { path }),
  /** 按文件内容判断导出物（不看后缀）："library-pack" | "curation" | "snapshots" | "unknown" */
  detectFileKind: (path: string) => invoke<string>("detect_file_kind", { path }),
  /** 取出「双击导出文件启动」时暂存的待导入路径，只返回一次，取完即清空 */
  takePendingOpenFile: () => invoke<string | null>("take_pending_open_file"),
  /** 缩略图索引：目录 + 已有 key（§13）。启动时拉一次，卡片才能同步判断有没有图 */
  thumbIndex: () => invoke<{ dir: string; keys: string[] }>("thumb_index"),
  thumbPut: (key: string, data: number[]) =>
    invoke<string | null>("thumb_put", { key, data }),
  writeBinaryFile: (path: string, data: number[]) =>
    invoke<void>("write_binary_file", { path, data }),
  getCollections: () => invoke<Record<string, string[]>>("get_collections"),
  setCollection: (name: string, families: string[]) =>
    invoke<void>("set_collection", { name, families }),
  deleteCollection: (name: string) => invoke<void>("delete_collection", { name }),
  renameCollection: (from: string, to: string) =>
    invoke<void>("rename_collection", { from, to }),
  getSnapshots: () => invoke<Snapshot[]>("get_snapshots"),
  saveSnapshot: (snapshot: Snapshot) =>
    invoke<Snapshot[]>("save_snapshot", { snapshot }),
  deleteSnapshot: (name: string) => invoke<void>("delete_snapshot", { name }),
  renameSnapshot: (from: string, to: string) =>
    invoke<void>("rename_snapshot", { from, to }),
  exportFont: (src: string, dest: string) => invoke<void>("export_font", { src, dest }),
  writeTextFile: (path: string, content: string) =>
    invoke<void>("write_text_file", { path, content }),
  exportFonts: (paths: string[], destDir: string) =>
    invoke<number>("export_fonts", { paths, destDir }),
  /**
   * 「全部导出」：把字体所在文件夹整体压成 zip（含同目录的授权书 / 版权说明）。
   * `scope === "family"` 表示字体就在字体库根目录、只打包了本字族。
   */
  exportFontFolder: (fontPath: string, dest: string, familyPaths: string[]) =>
    invoke<FolderExportReport>("export_font_folder", { fontPath, dest, familyPaths }),
  /**
   * 打包「整理数据 + 字体文件」成 `.FontManager`（超 2GB 自动分卷）。
   * `curation` 是整理数据的 json 原文，原样塞进包里，导入时再原样交回来合并。
   */
  exportLibraryPack: (dest: string, curation: string, createdAt: string) =>
    invoke<PackExportReport>("export_library_pack", { dest, curation, createdAt }),
  /**
   * 取消正在跑的整包导出（2026-11-10）。只置标志，磁盘清理在后端循环里做：
   * 写了一半的 `.writing` 与本次已生成的卷会被删掉，不给用户留半套包。
   */
  cancelExportPack: () => invoke<void>("cancel_export_pack"),
  /** 解包：字体铺回字库（重复跳过），整理数据以字符串交回前端合并 */
  importLibraryPack: (src: string) =>
    invoke<PackImportReport>("import_library_pack", { src }),
  adobeAvailable: () => invoke<boolean>("adobe_available"),
  /**
   * 把字体库里与系统已安装字体重复的文件归置到 `<库>/_重复字体/`。
   * dryRun = true 只统计不移动（先给用户看「会动多少个」）。
   */
  dedupeFontLibrary: (dryRun: boolean) =>
    invoke<DedupeReport>("dedupe_font_library", { dryRun }),
  /** 按归置清单把搬走的字体原路退回（原位被占用则跳过，不覆盖） */
  restoreDedupedFonts: () => invoke<DedupeReport>("restore_deduped_fonts"),
  /**
   * 修复 HKCU 字体注册表里的重名项（快照 / 批量启用的历史遗留）。
   * dryRun = true 只读扫描，不动任何注册表项；真修前后端会先备份。
   */
  registryRepair: (dryRun: boolean) =>
    invoke<RegistryRepairReport>("registry_repair", { dryRun }),
  /**
   * 把字体应用到目标软件。
   * aliases 是「本地化族名」的候选串（如「思源宋体 CN」「思源宋体 CN Bold」）：
   * CorelDRAW 对中文字体一律用中文名登记，只给英文名会成片地找不到。
   */
  applyFontInApp: (
    app: AdobeApp,
    postscriptName: string,
    label: string,
    familyName: string,
    aliases?: string[],
  ) =>
    invoke<string>("apply_font_in_app", {
      app,
      postscriptName,
      label,
      familyName,
      aliases: aliases ?? [],
    }),
  appWarmState: () => invoke<AppWarm[]>("app_warm_state"),
  affinityLink: () => invoke<AffinityConnection | null>("affinity_link"),
  setAutostart: (enabled: boolean) => invoke<void>("set_autostart", { enabled }),
  getAutostart: () => invoke<boolean>("get_autostart"),
  getPrefs: () => invoke<Record<string, unknown> | null>("get_prefs"),
  setPrefs: (prefs: Record<string, unknown>) => invoke<void>("set_prefs", { prefs }),
  /** 用系统浏览器打开网页（后端只放行 http/https，且不经过 shell） */
  openUrl: (url: string) => invoke<void>("open_url", { url }),
  fontsWithChar: (paths: string[], codepoint: number) =>
    invoke<string[]>("fonts_with_char", { paths, codepoint }),
  setUiScale: (scale: number | null) => invoke<number>("set_ui_scale", { scale }),

  // ── 1.3.0：本地 API 与插件 ──
  /** 本地 API 状态：是否开启 / 实际端口 / 访问令牌 / 是否允许危险写 */
  apiStatus: () => invoke<ApiStatus>("api_status"),
  apiSetEnabled: (enabled: boolean) => invoke<void>("api_set_enabled", { enabled }),
  /** 指定监听端口；0 = 自动。返回改完之后实际在用的端口 */
  apiSetPort: (port: number) => invoke<number>("api_set_port", { port }),
  apiSetDangerous: (on: boolean) => invoke<void>("api_set_dangerous", { on }),
  /** 单独授权某个客户端做「重大操作」；总开关关着时无效（两道闸是「与」） */
  apiSetDangerousAllow: (client: string, on: boolean) =>
    invoke<void>("api_set_dangerous_allow", { client, on }),
  /** 重置令牌（旧令牌立即失效），返回新令牌 */
  apiResetToken: () => invoke<string>("api_reset_token"),
  pluginsList: () => invoke<PluginInfo[]>("plugins_list"),
  pluginSetEnabled: (id: string, enabled: boolean) =>
    invoke<void>("plugin_set_enabled", { id, enabled }),
  /** 调插件钩子（右键菜单项用 context-menu） */
  pluginInvoke: (id: string, hook: string, payload: Record<string, unknown>) =>
    invoke<void>("plugin_invoke", { id, hook, payload }),
  pluginsOpenDir: () => invoke<void>("plugins_open_dir"),
  /** 拖入的 zip 是不是插件包（1.4.4）：有 plugin.json 就是 */
  pluginProbeZip: (path: string) =>
    invoke<{ isPlugin: boolean; root: string; id: string; name: string; version: string }>(
      "plugin_probe_zip",
      { path },
    ),
  /** 从 zip 安装/更新插件：更新只覆盖代码，config/secret/state 原样保留 */
  pluginInstallZip: (path: string) =>
    invoke<{ id: string; name: string; version: string }>("plugin_install_zip", { path }),

  // ── 插件中心（M1，v3）：插件中心是**独立面板产物**（workshop.html + assets），
  //    主程序只负责下载/安装面板、开面板窗口、安装请求的落地 ──
  /** 面板是否已安装（决定侧栏入口显不显示） */
  workshopPanelStatus: () => invoke<WorkshopPanelStatus>("workshop_panel_status"),
  /** 下载并安装插件中心面板（进度走 `workshop:progress` 事件） */
  workshopPanelDownload: () => invoke<WorkshopPanelStatus>("workshop_panel_download"),
  /** 卸载插件中心面板（删目录 + 清 prefs） */
  workshopPanelUninstall: () => invoke<WorkshopPanelStatus>("workshop_panel_uninstall"),
  /**
   * 面板自动更新：查一次 `panel-meta.json`，有新版本就**静默装**。
   *
   * 后端自己把闸门走完（开关关掉 / 面板没装 / 24 小时内查过 → `checked: false` 直接返回），
   * 所以前端只管「有更新就提示一句」，不用判条件。**面板没装时它连查都不查**。
   */
  workshopPanelAutoupdate: () => invoke<PanelUpdateOutcome>("workshop_panel_autoupdate"),
  /** 打开插件中心面板窗口（主程序起回环服务 + 一次性 key） */
  workshopOpenPanel: (lang: string) => invoke<void>("workshop_open_panel", { lang }),
  /**
   * 取插件中心面板地址（**不建窗口**）。
   *
   * 主窗口用 `<iframe src=…>` 在设置同款遮罩层里内嵌它 —— 面板里的请求全是
   * `/api/*` 相对路径，在 iframe 里同源，不需要任何桥接。每次打开都重新取：
   * key 是进程级的，服务重启后端口和 key 都会变。
   */
  workshopPanelUrl: (lang: string) => invoke<string>("workshop_panel_url", { lang }),

  /** 插件运行时状态（1.4.11）：内置/系统版本、占用、被哪些插件使用 */
  runtimesStatus: () =>
    invoke<RuntimeStatus[]>("runtimes_status"),
  /**
   * 最新 release 里的运行时版本（`{ python: "3.13.20", node: "24.11.0" }`）。
   *
   * **只用于提示「有新版」**，不自动下载：换解释器版本会牵动插件依赖
   * （Pillow / fontTools 的 ABI），装不装由用户自己卸载后重下。
   * 断网或老 release 没有这个文件时返回空对象（不是错误）。
   */
  runtimesRemoteVersions: () =>
    invoke<Record<string, string>>("runtimes_remote_versions"),
  /** 删除内置运行时：正在运行的插件占用 exe 会被后端拦下 */
  runtimeDelete: (kind: string) => invoke<void>("runtime_delete", { kind }),
  /** 从 GitHub release 下载运行时补全；进度监听 `runtime:progress` 事件 */
  runtimeDownload: (kind: string) => invoke<void>("runtime_download", { kind }),

  // ── 1.8.1：检查更新 ──
  /**
   * 问 GitHub 要最新版本号。
   * `force = false`（启动时的静默检查）命中后端 10 分钟缓存；
   * 用户在设置里手点传 true。只读版本号与发布说明，不下载任何文件。
   */
  checkUpdate: (force = false) => invoke<UpdateCheck>("check_update", { force }),
  /**
   * 下载新版本安装包（1.8.4；1.9.1 起后端多通道接力：直连 → 镜像 → asset API）。
   * 下完核对 SHA-256，对不上后端会自己删掉并抛错。
   * `sha256` 必须是发布页给的那个值，别在别处拼；
   * `assetId` 给 api.github.com 兜底通道用（0 = 没有）。
   */
  updateDownload: (url: string, name: string, sha256: string, assetId: number) =>
    invoke<string>("update_download", { url, name, sha256, assetId }),
  /**
   * 静默安装：再校验一次 → 起等待脚本 → 本进程约 1.2 秒后退出并重启新版。
   * `version` 只是给脚本装完核对用的（写进 apply-update.log），不参与任何安全判定。
   */
  updateInstall: (path: string, sha256: string, version?: string) =>
    invoke<void>("update_install", { path, sha256, version }),

  // ── 启动页（§5.3）：种子就绪即开主界面，不等全量扫描 ──
  /**
   * 「种子就绪了」→ 原生侧打开主界面、关闭启动页。
   * 幂等：StrictMode 双调用、种子到达与 3s 超时同时触发都只会生效一次。
   *
   * 这里**不**再包 `splash_state`：启动页自己声明了同名接口并直接 invoke，
   * 它不该为了一个类型去 import 整个 ipc 模块 —— 两份定义留着早晚漂移。
   */
  splashDone: () => invoke<void>("splash_done"),

  /**
   * 把前端异常写进 `activation.log`（2026-11-19 加）。
   *
   * 用途只有排障：渲染异常 / 未捕获 rejection 都在这里留一行，出问题时
   * 不用再靠「启动页 15 秒超时」这种间接信号猜。**失败可以接受**（日志写不进去
   * 不该反过来把界面搞崩），所以调用方一律 `.catch(() => {})`。
   */
  logFrontend: (level: "error", msg: string) => invoke<void>("log_frontend", { level, msg }),
};

/** `check_update` 的结果 */
export interface UpdateCheck {
  current: string;
  latest: string;
  hasUpdate: boolean;
  /** 发布页地址（用系统浏览器打开） */
  url: string;
  /** 发布说明原文（Markdown，界面按纯文本展示） */
  notes: string;
  publishedAt: string;
  /** github = Releases API；raw / cdn = 只读到版本号的兜底 */
  source: "github" | "raw" | "cdn";
  /** 用户点过「跳过这个版本」 */
  skipped: boolean;
  /** NSIS 安装包直链（空 = 这一版没有可直接安装的包） */
  setupUrl: string;
  /** 安装包文件名 */
  setupName: string;
  /** 安装包 SHA-256（小写十六进制；空 = 没有校验值，不允许一键安装） */
  sha256: string;
  /** 安装包 Asset 的数字 id（api.github.com 兜底下载通道用；0 = 没有） */
  setupAssetId: number;
  /**
   * 能不能一键下载安装。
   * 1.9.5 起判据改成「注册表记录的安装目录 == 当前 exe 目录」——
   * 安装时把目录改到 D 盘也算「按用户安装」，不再因为不在 `%LOCALAPPDATA%` 而被拒。
   * 装在 Program Files 的 MSI 版、以及从文件夹直接跑的副本仍为 false（静默装会装出第二份）。
   */
  canAutoInstall: boolean;
  /** 当前这份的安装形态：user = NSIS 按用户装；system = MSI 按系统装；portable = 目录副本 */
  installKind: "user" | "system" | "portable";
  /** 装不了时卡在哪一条：no-asset = 发布里没有 setup.exe；no-digest = 没校验值；
   *  system / portable = 这台机器的安装形态不支持；空串 = 没有阻塞 */
  autoInstallBlocked: "" | "no-asset" | "no-digest" | "system" | "portable";
}

/** `update:progress` 事件（下载安装包） */
export interface UpdateProgress {
  phase: "download" | "verify" | "ready" | "error";
  received: number;
  total: number;
  percent: number;
  error?: string | null;
}

/** 一个插件运行时（Python / Node）的状态（`runtimes_status`） */
export interface RuntimeStatus {
  kind: "python" | "node";
  label: string;
  /** 内置运行时目录；null = 本机没装（可下载补全） */
  bundledDir: string | null;
  /** 内置运行时真实版本（探活），如 "Python 3.13.14" */
  bundledVersion: string | null;
  /** 占用 MB */
  bundledSizeMb: number | null;
  /** 系统里另外探测到的解释器版本，null = 没有 */
  systemVersion: string | null;
  /** 会用到这个运行时的插件名 */
  pluginsUsing: string[];
  /** 其中正在运行的数量（删除前会被后端拦） */
  pluginsRunning: number;
}

/** `runtime:progress` 事件载荷 */
export interface RuntimeProgress {
  kind: string;
  phase: "download" | "extract" | "done" | "error";
  received?: number;
  total?: number;
  percent?: number;
  error?: string;
}

/** 本地 API 状态（`api_status`） */
export interface ApiStatus {
  enabled: boolean;
  running: boolean;
  port: number;
  /** 用户指定的端口（0 = 自动）；与 port 不同说明指定端口被占用、已回退 */
  requestedPort?: number;
  token: string;
  dangerous: boolean;
  /** 被单独授权做「重大操作」的客户端：`api` / `mcp` / 插件 id（1.9.25） */
  dangerousAllow?: string[];
  base: string;
  version?: string;
}

/**
 * 插件中心面板的安装状态（`workshop_panel_status`）。
 *
 * 插件中心是**独立产物**（workshop.html + assets），装在用户数据目录里；
 * 侧栏的「插件中心」入口**只在 installed 为真时**出现。
 */
export interface WorkshopPanelStatus {
  installed: boolean;
  /** 面板版本（来自 panel-meta.json） */
  version: string | null;
  /** 面板目录（本机路径，出问题时给用户看） */
  dir: string;
}

/**
 * 面板自动更新的结果（`workshop_panel_autoupdate`）。
 *
 * `checked: false` 有四种可能：自动更新关掉了、面板没装、24 小时内查过、
 * 或者刚查过但远端没有更新 —— 前端不需要区分，只要看 `updated`。
 */
export interface PanelUpdateOutcome {
  checked: boolean;
  updated: boolean;
  from: string | null;
  to: string | null;
  version: string | null;
  /** 失败原因（只用于日志，不弹窗） */
  error: string | null;
}

/** 插件清单里的一项（`plugins_list`） */
export interface PluginInfo {
  id: string;
  name: string;
  version: string;
  /** 一句话短介绍（卡片小字用）；没有就回落到 description */
  summary: string | null;
  /** 完整介绍（悬停气泡用） */
  description: string | null;
  permissions: string[];
  hooks: string[];
  menus: { title: string; on: string }[];
  /** 插件自己声明了设置面板（`plugin.json` 的 `settings`）；没有就是 null */
  settings: PluginSettings | null;
  dir: string;
  enabled: boolean;
  running: boolean;
  error: string | null;
  /** 解析后的解释器类型："python" / "node" / "exe" / "unknown" */
  interpreter: string;
  /** 插件自带解释器（plugin.json 写了 interpreterPath） */
  bundled: boolean;
  /** 这台机器上现在有没有能跑它的解释器 */
  runtimeReady: boolean;
  /** 插件自述的运行环境；老插件没写就是 null */
  requirements: PluginRequirements | null;
  /**
   * 崩溃/启动失败时，activation.log 里这个插件的最后一条错误（已剥掉时间戳与前缀）。
   * 只在 `error` 非空时才有值，且可能仍是 null（日志里没线索）。
   * 界面上**只有它有值时才多渲染那一行原因**；null 时安静地不显示 ——
   * `error` 的来源不止崩溃（还有「API 级别不兼容」这类），那种情况说「日志里没线索」是噪音。
   */
  lastLog?: string | null;
}

/** 插件在 plugin.json 里自述的运行环境（技术名词，不翻译） */export interface PluginRequirements {
  /** 运行时及版本，如 "Python 3.10+" */
  runtime: string | null;
  /** 第三方库，如 ["Pillow 13"] */
  libraries: string[];
  /** 系统组件，如 ["Windows PowerShell"] */
  system: string[];
  /** 适用平台，如 ["Windows"] */
  platforms: string[];
  /** 补充说明 */
  note: string | null;
}

/** 插件的设置面板声明：主程序点齿轮时会把 `settings.hook` 钩子发给插件，由插件自己弹面板 */
export interface PluginSettings {
  /** 面板标题（齿轮按钮的 tooltip；留空用插件名） */
  title: string | null;
  /** 主程序要调的钩子名，默认 "settings" */
  hook: string;
}

/** `export_font_folder` 的结果 */
export interface FolderExportReport {
  dest: string;
  root: string;
  /** folder=整个文件夹 / family=字族文件（字体在库根）/ single=系统字体只打包这一份 */
  scope: "folder" | "family" | "single";
  files: number;
  bytes: number;
  zipBytes: number;
  skipped: number;
}
