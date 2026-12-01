import { AnimatePresence, motion } from "motion/react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Download, ExternalLink, Globe, RefreshCw, RotateCcw, Search, Settings2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { spring, springSnappy, staggerDelay } from "../design/springs";
import { PillToggle } from "../design/primitives/PillToggle";
import { SIZES, useFontStore } from "../state/fontStore";
import { useT, type TKey } from "../lib/i18n";
import { usePathFontCss } from "../lib/fontLoader";
import {
  failedFamilyCount,
  subscribeFailedFamilies,
  useOnlineFamilyFont,
} from "../lib/onlineFamilyFont";
import {
  ONLINE_SOURCES,
  matchesQuery,
  sourceById,
  sourceHasFamily,
  subsetCounts,
} from "../lib/onlineSources";
import { useFocusTrap } from "../lib/useFocusTrap";
import { BlinkCaretInput } from "../design/primitives/BlinkCaretInput";
import { useModalLayer } from "../lib/modalLayer";
import { ipc, type FontFace, type OnlineFamily } from "../lib/ipc";
import {
  expectationFromCatalogue,
  expectationFromFiles,
  familyCoverage,
  filesToDownload,
  parentDir,
  type CoverageState,
  type FamilyCoverage,
} from "../lib/onlineCoverage";

const CATEGORIES = ["sans-serif", "serif", "display", "handwriting", "monospace", "icons"] as const;
const LICENSES = ["OFL-1.1", "Apache-2.0", "UFL-1.0"] as const;

function ago(fetchedAt: number, t: ReturnType<typeof useT>): string {
  const secs = Math.max(0, Math.floor(Date.now() / 1000) - fetchedAt);
  if (secs < 3600) return t("online.updatedMinutes", { count: Math.max(1, Math.floor(secs / 60)) });
  if (secs < 86400) return t("online.updatedHours", { count: Math.floor(secs / 3600) });
  return t("online.updatedDays", { count: Math.floor(secs / 86400) });
}

function catKey(c: string): TKey {
  return (CATEGORIES.includes(c as (typeof CATEGORIES)[number]) ? `online.cat.${c}` : "online.cat.other") as TKey;
}

function licenseShort(spdx: string): string {
  if (spdx === "OFL-1.1") return "OFL";
  if (spdx === "Apache-2.0") return "Apache";
  if (spdx === "UFL-1.0") return "UFL";
  return spdx;
}

export function OnlineView() {
  const t = useT();
  const enabled = useFontStore((s) => s.settings.onlineFontsEnabled);
  const families = useFontStore((s) => s.onlineFamilies);
  const fetchedAt = useFontStore((s) => s.onlineFetchedAt);
  const loading = useFontStore((s) => s.onlineLoading);
  const error = useFontStore((s) => s.onlineError);
  const query = useFontStore((s) => s.onlineQuery);
  const category = useFontStore((s) => s.onlineCategory);
  const license = useFontStore((s) => s.onlineLicense);
  const variableOnly = useFontStore((s) => s.onlineVariableOnly);
  const source = useFontStore((s) => s.onlineSource);
  const subset = useFontStore((s) => s.onlineSubset);
  const detail = useFontStore((s) => s.onlineDetail);
  const detailLoading = useFontStore((s) => s.onlineDetailLoading);
  const downloading = useFontStore((s) => s.onlineDownloading);
  const progress = useFontStore((s) => s.onlineProgress);
  const previewPath = useFontStore((s) => s.onlinePreviewPath);
  const sampleText = useFontStore((s) => s.sampleText);
  const sizeIndex = useFontStore((s) => s.sizeIndex);
  const previewFamily = usePathFontCss(detail ? detail.id : null, previewPath);
  const installedFamilies = useFontStore((s) => s.fonts);

  const load = useFontStore((s) => s.loadOnlineCatalogue);
  const setQuery = useFontStore((s) => s.setOnlineQuery);
  const setCategory = useFontStore((s) => s.setOnlineCategory);
  const setLicense = useFontStore((s) => s.setOnlineLicense);
  const setVariableOnly = useFontStore((s) => s.setOnlineVariableOnly);
  const setSource = useFontStore((s) => s.setOnlineSource);
  const setSubset = useFontStore((s) => s.setOnlineSubset);
  const openFamily = useFontStore((s) => s.openOnlineFamily);
  const closeFamily = useFontStore((s) => s.closeOnlineFamily);

  /**
   * 在线详情是个 aria-modal 弹层，但以前只有 aria 没有行为：Escape 关不掉、
   * Tab 会跑到背后被遮住的列表上（§5 第 19 条）。这里补上焦点陷阱 + Escape，
   * 关掉时 useFocusTrap 会自动把焦点还给打开它的那张卡片。
   */
  const detailRef = useFocusTrap<HTMLDivElement>(Boolean(detail || detailLoading));
  const isTopLayer = useModalLayer(Boolean(detail || detailLoading));
  useEffect(() => {
    if (!detail && !detailLoading) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // 上面还压着别的弹层（比如重复字体提示）时让路，别把下层的详情关掉（§5 第 8 条）
      if (!isTopLayer()) return;
      e.preventDefault();
      // 最上层先吃：别让全局快捷键顺手把主界面的选择也清了
      e.stopImmediatePropagation();
      // 下载中不给关，和「点遮罩不关」保持一致
      if (downloading) return;
      closeFamily();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [detail, detailLoading, downloading, closeFamily, isTopLayer]);
  const install = useFontStore((s) => s.installOnlineFamily);
  const setSettingsOpen = useFontStore((s) => s.setSettingsOpen);

  const [draft, setDraft] = useState(query);
  const timer = useRef<number | null>(null);

  /**
   * 族名「用自身字体显示」取不到时的说明行。
   * 取不到就回退界面字体，但**不静默** —— 用户得知道有多少字族没能用自己的字体显示。
   */
  const [selfFontFails, setSelfFontFails] = useState(0);
  useEffect(() => subscribeFailedFamilies(() => setSelfFontFails(failedFamilyCount())), []);
  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setQuery(draft.trim()), 300);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [draft, setQuery]);

  useEffect(() => {
    if (enabled && families === null && !loading) void load(false);
  }, [enabled, families, loading, load]);

  // ── 字库已收录情况（字重是否齐全 + 是否有版权文件）──────────────────
  const [infoFiles, setInfoFiles] = useState<Record<string, string[]>>({});
  // 下载结束时即使没有新增字体面（只补了版权文件），也要重新探测目录
  const [refreshTick, setRefreshTick] = useState(0);
  const prevDownloading = useRef<string | null>(null);
  useEffect(() => {
    if (prevDownloading.current && !downloading) setRefreshTick((n) => n + 1);
    prevDownloading.current = downloading;
  }, [downloading]);

  const dirsSignature = useMemo(() => {
    const dirs = new Set<string>();
    for (const f of installedFamilies) {
      if (f.source === "system") continue;
      const dir = parentDir(f.path);
      if (dir) dirs.add(dir);
    }
    return [...dirs].sort().join("\n");
  }, [installedFamilies]);

  useEffect(() => {
    const dirs = dirsSignature ? dirsSignature.split("\n") : [];
    if (dirs.length === 0) {
      setInfoFiles({});
      return;
    }
    let alive = true;
    ipc
      .infoFiles(dirs)
      .then((map) => {
        if (alive) setInfoFiles(map);
      })
      .catch(() => {
        if (alive) setInfoFiles({});
      });
    return () => {
      alive = false;
    };
  }, [dirsSignature, refreshTick]);

  const libraryIndex = useMemo(() => {
    const map = new Map<string, FontFace[]>();
    for (const f of installedFamilies) {
      const key = f.family.toLowerCase();
      const list = map.get(key);
      if (list) list.push(f);
      else map.set(key, [f]);
    }
    return map;
  }, [installedFamilies]);

  const licenseDirs = useMemo(() => new Set(Object.keys(infoFiles)), [infoFiles]);
  const hasLicense = useCallback(
    (faces: FontFace[]) => faces.some((f) => licenseDirs.has(parentDir(f.path))),
    [licenseDirs],
  );

  const coverageByFamily = useMemo(() => {
    const map = new Map<string, FamilyCoverage>();
    for (const f of families ?? []) {
      const faces = libraryIndex.get(f.family.toLowerCase()) ?? [];
      map.set(
        f.family.toLowerCase(),
        familyCoverage(
          faces,
          expectationFromCatalogue(f.weights, f.styles, { variable: f.variable }),
          hasLicense(faces),
        ),
      );
    }
    return map;
  }, [families, libraryIndex, hasLicense]);

  const libFacesFor = useCallback(
    (familyName: string) => libraryIndex.get(familyName.toLowerCase()) ?? [],
    [libraryIndex],
  );

  const detailCoverage = useMemo<FamilyCoverage | null>(() => {
    if (!detail) return null;
    const faces = libFacesFor(detail.family);
    if (faces.length === 0) return familyCoverage([], [], false);
    return familyCoverage(faces, expectationFromFiles(detail.files), hasLicense(faces));
  }, [detail, libFacesFor, hasLicense]);

  // 按下「补充版权文件 / 补全缺失 / 加入字库」时算出真正要下什么：
  // 已有的字重一个都不重下；只缺版权文件时一个字体文件都不下。
  const onInstall = () => {
    if (!detail || !detailCoverage) return;
    const files =
      detailCoverage.expected === 0
        ? null // 在线信息不足，无法判断缺哪些 → 全套下载
        : filesToDownload(detail.files, libFacesFor(detail.family));
    void install(detail.id, { files, license: !detailCoverage.hasLicense });
  };

  // 「删除字族并重新下载」的二次确认（4 秒内再点一次才执行）
  const reinstall = useFontStore((s) => s.reinstallOnlineFamily);
  const [armReinstall, setArmReinstall] = useState(false);
  const armTimer = useRef<number | null>(null);
  useEffect(() => {
    setArmReinstall(false);
    if (armTimer.current) window.clearTimeout(armTimer.current);
  }, [detail?.id]);
  useEffect(
    () => () => {
      if (armTimer.current) window.clearTimeout(armTimer.current);
    },
    [],
  );
  const onRedownload = () => {
    if (!detail) return;
    if (!armReinstall) {
      setArmReinstall(true);
      if (armTimer.current) window.clearTimeout(armTimer.current);
      armTimer.current = window.setTimeout(() => setArmReinstall(false), 4000);
      return;
    }
    setArmReinstall(false);
    if (armTimer.current) window.clearTimeout(armTimer.current);
    void reinstall(detail.id);
  };

  const coverageNote = (() => {
    const cov = detailCoverage;
    if (!cov || cov.state === "none") return "";
    if (cov.state === "complete") return t("online.completeNote", { count: cov.expected });
    const parts: string[] = [];
    if (cov.missing > 0) parts.push(t("online.missingStyles", { count: cov.missing }));
    if (!cov.hasLicense) parts.push(t("online.missingLicense"));
    if (parts.length === 0) parts.push(t("online.missingUnknown"));
    return parts.join(" · ");
  })();

  const visible = useMemo(() => {
    if (!families) return [];
    const src = sourceById(source);
    return families.filter((f) => {
      if (!matchesQuery(f, query, ONLINE_SOURCES)) return false;
      if (category && f.category !== category) return false;
      if (license && f.license !== license) return false;
      if (variableOnly && !f.variable) return false;
      // 来源筛选：这个地址下有没有东西可取
      if (src && !sourceHasFamily(f, src)) return false;
      // 子集筛选：分片是镜像源独有的维度，选了镜像源才可能有意义
      if (subset && !(f.subsets ?? []).includes(subset)) return false;
      return true;
    });
  }, [families, query, category, license, variableOnly, source, subset]);

  /** 各 unicode-range 子集覆盖多少族（子集 chip 上的计数） */
  const subsetStats = useMemo(() => subsetCounts(families), [families]);
  /** 只列出值得摆出来的子集：覆盖够多的排前面，零星的收在后面 */
  const subsetList = useMemo(
    () =>
      [...subsetStats.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([name, count]) => ({ name, count })),
    [subsetStats],
  );

  if (!enabled) {
    return (
      <motion.div className="empty-state" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
        <span className="empty-tile"><Globe size={26} strokeWidth={1.5} /></span>
        <h2>{t("online.offTitle")}</h2>
        <p>{t("online.offBody")}</p>
        <button className="online-cta" onClick={() => setSettingsOpen(true)}>
          <Settings2 size={14} strokeWidth={1.5} /> {t("online.openSettings")}
        </button>
      </motion.div>
    );
  }

  if (error && !families) {
    return (
      <motion.div className="empty-state" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
        <span className="empty-tile"><Globe size={26} strokeWidth={1.5} /></span>
        <h2>{t("online.errorTitle")}</h2>
        <p className="detail-mono">{error}</p>
        <button className="online-cta" onClick={() => void load(true)}>
          <RefreshCw size={14} strokeWidth={1.5} /> {t("online.retry")}
        </button>
      </motion.div>
    );
  }

  if (loading && !families) {
    return (
      <motion.div className="empty-state" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={spring}>
        <span className="empty-tile"><Globe size={26} strokeWidth={1.5} /></span>
        <h2>{t("online.loadingTitle")}</h2>
        <p>{t("online.loadingBody")}</p>
      </motion.div>
    );
  }

  return (
    <div className="online-view">
      <div className="online-bar">
        <div className="online-search">
          <Search size={14} strokeWidth={1.5} className="online-search-icon" />
          <BlinkCaretInput
            className="online-search-input"
            type="text"
            value={draft}
            placeholder={t("online.searchPlaceholder")}
            onChange={(e) => setDraft(e.target.value)}
            aria-label={t("online.searchPlaceholder")}
          />
          {draft && (
            <button className="search-clear" onClick={() => setDraft("")} aria-label={t("top.searchClear")}>
              <X size={12} strokeWidth={2} />
            </button>
          )}
        </div>
        <div className="online-chips" role="group" aria-label={t("online.categories")}>
          {CATEGORIES.map((c) => (
            <button
              key={c}
              className={`online-chip${category === c ? " online-chip-on" : ""}`}
              // G-005：分类 chip 是**可切换的筛选**，必须和来源 / 子集 chip 同一口径
              // 报出按下态 —— 之前只有 `online-chip-on` 这个视觉类，读屏读不出「筛选中」。
              aria-pressed={category === c}
              onClick={() => setCategory(category === c ? null : c)}
            >
              {t(catKey(c))}
            </button>
          ))}
        </div>
        <div className="online-chips" role="group" aria-label={t("online.licences")}>
          {LICENSES.map((l) => (
            <button
              key={l}
              className={`online-chip${license === l ? " online-chip-on" : ""}`}
              aria-pressed={license === l}
              onClick={() => setLicense(license === l ? null : l)}
              data-hint-text={l}
            >
              {licenseShort(l)}
            </button>
          ))}
        </div>
        <label className="online-variable">
          <PillToggle on={variableOnly} onChange={setVariableOnly} label={t("online.variableOnly")} />
          <span>{t("online.variableOnly")}</span>
        </label>
      </div>

      <div className="online-meta">
        <span className="tabular">{t("online.showing", { shown: visible.length, total: families?.length ?? 0 })}</span>
        {fetchedAt && <span>· {ago(fetchedAt, t)}</span>}
        <button className="online-refresh" onClick={() => void load(true)} disabled={loading} aria-label={t("online.refresh")}>
          <RefreshCw size={13} strokeWidth={1.5} className={loading ? "spin" : undefined} /> {t("online.refresh")}
        </button>
        <span className="online-sources">
          <span className="online-sources-label">{t("online.sourcesLabel")}</span>
          {ONLINE_SOURCES.map((s) => (
            <button
              key={s.id}
              className={`online-host${source === s.id ? " online-host-on" : ""}`}
              onClick={() => setSource(source === s.id ? null : s.id)}
              aria-pressed={source === s.id}
              data-hint-text={t(s.roleKey)}
              title={t(s.roleKey)}
            >
              {s.host}
            </button>
          ))}
          <a
            className="online-sources-open"
            href={(sourceById(source) ?? ONLINE_SOURCES[0]).url}
            onClick={(e) => {
              e.preventDefault();
              void openUrl((sourceById(source) ?? ONLINE_SOURCES[0]).url);
            }}
          >
            {t("online.sourcesOpen")} <ExternalLink size={10} strokeWidth={1.5} />
          </a>
        </span>
      </div>

      {source && sourceById(source)?.providesSubsets && subsetList.length > 0 && (
        <div className="online-chips online-subsets" role="group" aria-label={t("online.subsetsLabel")}>
          {subsetList.map((s) => (
            <button
              key={s.name}
              className="online-chip"
              aria-pressed={subset === s.name}
              onClick={() => setSubset(subset === s.name ? null : s.name)}
              data-hint-text={`${s.count}`}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}

      {selfFontFails > 0 && (
        <p className="online-note">{t("online.selfFontFailed", { count: selfFontFails })}</p>
      )}

      {visible.length === 0 ? (
        <div className="empty-state" style={{ paddingTop: 48 }}>
          <h2>{t("online.noMatchTitle")}</h2>
          <p>{t("online.noMatchBody")}</p>
        </div>
      ) : (
        <div className="online-grid">
          {visible.slice(0, 400).map((f, i) => (
            <OnlineCard
              key={f.id}
              f={f}
              index={i}
              coverage={coverageByFamily.get(f.family.toLowerCase())?.state ?? "none"}
              onOpen={() => void openFamily(f.id)}
            />
          ))}
        </div>
      )}
      {visible.length > 400 && (
        <p className="online-more">{t("online.narrowDown", { count: visible.length - 400 })}</p>
      )}

      <AnimatePresence>
        {(detail || detailLoading) && (
          <motion.div
            className="online-detail-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !downloading && closeFamily()}
          >
            <motion.div
              ref={detailRef}
              className="online-detail"
              role="dialog"
              aria-modal="true"
              aria-label={detail?.family ?? t("online.loadingTitle")}
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={springSnappy}
              onClick={(e) => e.stopPropagation()}
            >
              {detailLoading || !detail ? (
                <div className="online-detail-loading">{t("online.loadingDetail")}</div>
              ) : (
                <>
                  <div className="online-detail-head">
                    <div>
                      <h2 className="online-detail-name">{detail.family}</h2>
                      <div className="online-detail-sub">
                        {detail.designer && <span>{t("online.by", { name: detail.designer })}</span>}
                        <span>· {t(catKey(detail.category))}</span>
                        <span>· {t("online.fileCount", { count: detail.files.length })}</span>
                      </div>
                    </div>
                    <button className="search-clear" onClick={closeFamily} disabled={!!downloading} aria-label={t("online.close")}>
                      <X size={14} strokeWidth={2} />
                    </button>
                  </div>

                  <div className="online-preview" aria-live="polite">
                    {previewFamily ? (
                      <p
                        className="online-preview-text"
                        style={{ fontFamily: `"${previewFamily}"`, fontSize: SIZES[sizeIndex] }}
                      >
                        {sampleText.trim() || detail.family}
                      </p>
                    ) : (
                      <p className="online-preview-text online-preview-pending">
                        {t("online.previewLoading")}
                      </p>
                    )}
                  </div>

                  <div className="online-licence">
                    <div className="online-licence-row">
                      <span className="online-licence-name">{detail.licenseName}</span>
                      <button className="online-link" onClick={() => void openUrl(detail.licenseUrl)}>
                        {t("online.fullText")} <ExternalLink size={11} strokeWidth={1.5} />
                      </button>
                    </div>
                    {detail.reservedFontName && (
                      <div className="online-licence-rfn">
                        {t("online.reservedFontName", { name: detail.reservedFontName })}
                      </div>
                    )}
                    <div className="online-licence-copy detail-mono">{detail.copyright}</div>
                  </div>

                  <ul className="online-files">
                    {detail.files.map((f) => (
                      <li key={f.filename}>
                        <span>{f.fullName || f.postScriptName}</span>
                        <span className="detail-mono online-file-name">{f.filename}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="online-detail-foot">
                    <div className="online-foot-info">
                      <span className="online-source detail-mono">
                        {t("online.sourceLine", { dir: detail.sourceDir, id: detail.id.replace(/-/g, "") })}
                      </span>
                      {coverageNote && (
                        <span
                          className={`online-coverage-note${
                            detailCoverage?.state === "complete" ? " online-coverage-ok" : ""
                          }`}
                        >
                          {coverageNote}
                        </span>
                      )}
                    </div>
                    <div className="online-foot-actions">
                      {detailCoverage?.state !== "complete" && (
                        <button
                          className="online-download"
                          onClick={onInstall}
                          disabled={!!downloading}
                        >
                          {downloading === detail.id ? (
                            <>
                              <RefreshCw size={14} strokeWidth={1.5} className="spin" />
                              {progress && progress.total > 0
                                ? t("online.downloadingProgress", { done: progress.done, total: progress.total })
                                : t("online.downloading")}
                            </>
                          ) : (
                            <>
                              <Download size={14} strokeWidth={1.5} />
                              {detailCoverage?.state === "partial" &&
                              detailCoverage.expected > 0 &&
                              detailCoverage.covered === detailCoverage.expected &&
                              !detailCoverage.hasLicense
                                ? t("online.fillLicense")
                                : detailCoverage?.state === "partial" && (detailCoverage.covered ?? 0) > 0
                                  ? t("online.fillMissing", {
                                      done: detailCoverage.covered,
                                      total: detailCoverage.expected,
                                    })
                                  : t("online.addToLibrary")}
                            </>
                          )}
                        </button>
                      )}
                      {detailCoverage && detailCoverage.state !== "none" && detailCoverage.removable && (
                        <button
                          className={`online-redownload${armReinstall ? " online-redownload-armed" : ""}`}
                          onClick={onRedownload}
                          disabled={!!downloading}
                          data-hint-text={t("online.redownloadHint")}
                        >
                          <RotateCcw size={14} strokeWidth={1.5} />
                          {armReinstall ? t("online.confirmRedownload") : t("online.redownload")}
                        </button>
                      )}
                      {detailCoverage?.state === "complete" && !detailCoverage.removable && (
                        <span className="online-locked-note">{t("online.systemLocked")}</span>
                      )}
                    </div>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function OnlineCard({
  f,
  index,
  coverage,
  onOpen,
}: {
  f: OnlineFamily;
  index: number;
  coverage: CoverageState;
  onOpen: () => void;
}) {
  const t = useT();
  const selfFont = useOnlineFamilyFont(f);
  return (
    <motion.article
      className="family-card online-card"
      tabIndex={0}
      role="button"
      aria-label={f.family}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: staggerDelay(Math.min(index, 24)) }}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          // Space 同时是主界面的「启用/停用选中字族」：卡片自己消费掉，
          // 别让它冒泡到全局快捷键（§5 第 6 条）
          e.preventDefault();
          e.stopPropagation();
          onOpen();
        }
      }}
    >
      <div className="card-head">
        <span
          className={`card-name ${selfFont.fontFamily ? "" : "is-font-pending"}`}
          ref={selfFont.setEl}
          style={selfFont.fontFamily ? { fontFamily: selfFont.fontFamily } : undefined}
        >
          {f.family}
        </span>
        <span className="card-spacer" />
        {f.variable && <span className="badge badge-variable">VAR</span>}
        {coverage === "complete" && (
          <span className="badge online-badge-have" data-hint-text={t("online.inLibraryCompleteHint")}>
            {t("online.inLibraryComplete")}
          </span>
        )}
        {coverage === "partial" && (
          <span className="badge online-badge-partial" data-hint-text={t("online.inLibraryPartialHint")}>
            {t("online.inLibraryPartial")}
          </span>
        )}
      </div>
      <div className="online-card-meta">
        <span>{t(catKey(f.category))}</span>
        <span>· {t("online.styleCount", { count: f.weights.length * f.styles.length })}</span>
        <span>· {licenseShort(f.license)}</span>
      </div>
    </motion.article>
  );
}
