import { AnimatePresence, motion } from "motion/react";
import {
  CheckCheck,
  Columns2,
  Command,
  FolderOpen,
  History,
  Info,
  Keyboard,
  Languages,
  LayoutGrid,
  Library,
  List,
  Monitor,
  PenTool,
  Power,
  PowerOff,
  Clock,
  RefreshCw,
  Columns3,
  Search,
  Settings,
  Star,
  SunMoon,
  Trash2,
  Type,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { scrimFade, springSnappy } from "../design/springs";
import { BlinkCaretInput } from "../design/primitives/BlinkCaretInput";
import { familiesFor, useFontStore } from "../state/fontStore";
import { useFocusTrap } from "../lib/useFocusTrap";
import { useModalLayer } from "../lib/modalLayer";
import { LOCALES, useLocalePref, useT, type LocalePref } from "../lib/i18n";
import { AVAILABLE_ADOBE_APPS } from "../lib/ipc";

const IS_MAC = navigator.platform.toUpperCase().includes("MAC");

interface Cmd {
  id: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  /**
   * G-047：这一项是否是**当前值**（视图 / 主题 / 语言三类）。
   *
   * 命令面板里「切到列表视图」「切到深色」「切到日本語」都是幂等设置项，
   * 之前完全看不出哪个是已生效的 —— 只能靠点完再去看界面确认。
   * 勾选标记 + `aria-current` 把「当前值」说出来（用 `aria-current` 而不是
   * `aria-checked`：`role="option"` 上挂 `aria-checked` 不合法，而 `aria-selected`
   * 已经被光标占用了）。
   */
  checked?: boolean;
  run: () => void;
}

function score(label: string, q: string): number {
  const l = label.toLowerCase();
  if (l.startsWith(q)) return 2000 - l.length;
  if (l.includes(q)) return 1000 - l.length;
  return -1;
}

export function CommandPalette() {
  const t = useT();
  const localePref = useLocalePref();
  const open = useFontStore((s) => s.paletteOpen);
  const setOpen = useFontStore((s) => s.setPaletteOpen);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const trapRef = useFocusTrap<HTMLDivElement>(open);
  const isTopLayer = useModalLayer(open);

  useEffect(() => {
    if (open) {
      setQuery("");
      setCursor(0);

      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const commands = useMemo<Cmd[]>(() => {
    if (!open) return [];
    const s = useFontStore.getState();
    const close = () => setOpen(false);
    const base: Cmd[] = [
      {
        id: "nav-library",
        label: t("palette.goLibrary"),
        icon: <Library size={14} strokeWidth={1.5} />,
        run: () => s.setNav({ kind: "library" }),
      },
      {
        id: "nav-favorites",
        label: t("palette.goFavorites"),
        icon: <Star size={14} strokeWidth={1.5} />,
        run: () => s.setNav({ kind: "favorites" }),
      },
      {
        id: "nav-last-imported",
        label: t("palette.goLastImported"),
        icon: <History size={14} strokeWidth={1.5} />,
        run: () => s.setNav({ kind: "lastImported" }),
      },
      {
        id: "nav-activated",
        label: t("palette.goActivated"),
        icon: <Power size={14} strokeWidth={1.5} />,
        run: () => s.setNav({ kind: "activated" }),
      },
      {
        id: "nav-session",
        label: t("palette.goSession"),
        icon: <Clock size={14} strokeWidth={1.5} />,
        run: () => s.setNav({ kind: "activatedSession" }),
      },
      {
        id: "nav-deactivated",
        label: t("palette.goDeactivated"),
        icon: <PowerOff size={14} strokeWidth={1.5} />,
        run: () => s.setNav({ kind: "deactivated" }),
      },
      {
        id: "nav-system",
        label: t("palette.goSystem"),
        icon: <Monitor size={14} strokeWidth={1.5} />,
        run: () => s.setNav({ kind: "system" }),
      },
      {
        id: "nav-trash",
        label: t("palette.goTrash"),
        icon: <Trash2 size={14} strokeWidth={1.5} />,
        run: () => s.setNav({ kind: "trash" }),
      },
      {
        id: "nav-about",
        label: t("palette.about"),
        icon: <Info size={14} strokeWidth={1.5} />,
        run: () => s.setNav({ kind: "about" }),
      },
      ...Object.keys(s.collections)
        .sort((a, b) => a.localeCompare(b))
        .map(
          (name): Cmd => ({
            id: `nav-col-${name}`,
            label: t("palette.openCollection", { name }),
            icon: <FolderOpen size={14} strokeWidth={1.5} />,
            run: () => s.setNav({ kind: "collection", name }),
          }),
        ),
      {
        id: "view-grid",
        label: t("palette.viewGrid"),
        icon: <LayoutGrid size={14} strokeWidth={1.5} />,
        checked: s.viewMode === "grid",
        run: () => s.setViewMode("grid"),
      },
      {
        id: "view-list",
        label: t("palette.viewList"),
        icon: <List size={14} strokeWidth={1.5} />,
        checked: s.viewMode === "list",
        run: () => s.setViewMode("list"),
      },
      {
        id: "view-specimen",
        label: t("palette.viewSpecimen"),
        icon: <Columns3 size={14} strokeWidth={1.5} />,
        checked: s.viewMode === "specimen",
        run: () => s.setViewMode("specimen"),
      },
      ...(["dark", "light", "system"] as const).map(
        (mode): Cmd => ({
          id: `theme-${mode}`,
          label: t("palette.theme", { name: t(`theme.${mode}`) }),
          icon: <SunMoon size={14} strokeWidth={1.5} />,
          checked: s.themePref === mode,
          run: () => s.setThemePref(mode),
        }),
      ),
      ...(["system", ...LOCALES.map((l) => l.code)] as LocalePref[]).map(
        (code): Cmd => ({
          id: `lang-${code}`,
          label: t("palette.language", {
            name:
              code === "system"
                ? t("settings.languageSystem")
                : (LOCALES.find((l) => l.code === code)?.name ?? code),
          }),
          icon: <Languages size={14} strokeWidth={1.5} />,
          checked: localePref === code,
          run: () => s.setLocalePref(code),
        }),
      ),
      ...(s.adobeAvailable && s.selectedFamily
        ? AVAILABLE_ADOBE_APPS.map(
            (app): Cmd => ({
              id: `apply-${app}`,
              label: t("palette.applyInApp", {
                family: s.selectedFamily ?? "",
                app: t(`adobe.${app}`),
              }),
              icon: <PenTool size={14} strokeWidth={1.5} />,
              run: () => void s.applyFamilyInApp(s.selectedFamily ?? "", app),
            }),
          )
        : []),
      ...(s.visibleOrder.length > 0 && s.selection.length < s.visibleOrder.length
        ? [
            {
              id: "select-all",
              label: t("palette.selectAll", { count: s.visibleOrder.length }),
              icon: <CheckCheck size={14} strokeWidth={1.5} />,
              run: () => s.selectAll(),
            } satisfies Cmd,
          ]
        : []),
      ...(s.selection.length >= 2
        ? [
            {
              id: "compare-selected",
              label: t("palette.compareSelected", { count: Math.min(s.selection.length, 4) }),
              icon: <Columns2 size={14} strokeWidth={1.5} />,
              run: () => s.openCompare(s.selection),
            } satisfies Cmd,
          ]
        : []),
      {
        id: "rescan",
        label: t("palette.rescan"),
        icon: <RefreshCw size={14} strokeWidth={1.5} />,
        run: () => void s.rescan(),
      },
      {
        id: "settings",
        label: t("palette.settings"),
        icon: <Settings size={14} strokeWidth={1.5} />,
        run: () => s.setSettingsOpen(true),
      },
      {
        id: "shortcuts",
        label: t("palette.shortcuts"),
        icon: <Keyboard size={14} strokeWidth={1.5} />,
        run: () => s.setHelpOpen(true),
      },
    ].map((c) => ({ ...c, run: () => (close(), c.run()) }));

    const q = query.trim().toLowerCase();
    if (!q) return base.slice(0, 9);

    const ranked = base
      .map((c) => ({ c, r: score(c.label, q) }))
      .filter((x) => x.r >= 0)
      .sort((a, b) => b.r - a.r)
      .map((x) => x.c);

    const fonts: Cmd[] =
      q.length >= 2
        ? [...familiesFor(s.fonts, s.tags).values()]
            .map((f) => ({ f, r: score(f.name, q) }))
            .filter((x) => x.r >= 0)
            .sort((a, b) => b.r - a.r)
            .slice(0, 6)
            .map(({ f }) => ({
              id: `font-${f.name}`,
              label: f.name,
              hint: t("detail.stylesCount", { count: f.faces.length }),
              icon: <Type size={14} strokeWidth={1.5} />,
              run: () => {
                close();
                s.setNav({ kind: "library" });
                s.select(f.name);
              },
            }))
        : [];

    return [...ranked, ...fonts].slice(0, 12);
  }, [open, query, setOpen, t, localePref]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector('[data-active="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      // 上面压着别的弹层时，Esc 归那一层（§5 第 8 条）
      if (!isTopLayer()) return;
      e.preventDefault();
      // 必须挡住往 window 冒泡：App 的全局 Esc 分支在面板关掉之后照样会跑，
      // 顺手把主界面的选中也清了（§5 第 8 条残留）。
      e.stopPropagation();
      setOpen(false);
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, commands.length - 1));
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    }
    if (e.key === "Enter") {
      e.preventDefault();
      commands[cursor]?.run();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="palette-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={scrimFade}
          onClick={() => setOpen(false)}
        >
          <motion.div
            ref={trapRef}
            className="palette-panel glass-e3"
            initial={{ y: -14, scale: 0.98, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: -10, scale: 0.985, opacity: 0, transition: { duration: 0.12 } }}
            transition={springSnappy}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label={t("palette.aria")}
            onKeyDown={onKey}
          >
            <div className="palette-input">
              <Search size={15} strokeWidth={1.5} />
              {/* 块状光标：与顶栏搜索、右键筛选、速览同一套（2.2.4 补上，之前漏了这个浮层） */}
              <BlinkCaretInput
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("palette.placeholder")}
                aria-label={t("palette.searchAria")}
                spellCheck={false}
              />
              <span className="palette-hint">
                {IS_MAC ? <Command size={11} strokeWidth={1.5} /> : "Ctrl"}K
              </span>
            </div>
            <ul className="palette-list" ref={listRef} role="listbox">
              {commands.map((c, i) => (
                <li key={c.id}>
                  <button
                    role="option"
                    aria-selected={i === cursor}
                    // G-047：当前生效的视图 / 主题 / 语言带「当前」语义。
                    // 用全局属性 aria-current（option 上挂 aria-checked 不合法）。
                    aria-current={c.checked ? "true" : undefined}
                    data-active={i === cursor}
                    className={`palette-item ${i === cursor ? "palette-active" : ""}`}
                    onMouseEnter={() => setCursor(i)}
                    onClick={() => c.run()}
                  >
                    {c.icon}
                    <span className="palette-label">{c.label}</span>
                    {/* 勾选标记复用右侧灰字的样式槽，不新增 CSS */}
                    {c.checked && (
                      <span className="palette-item-hint" aria-hidden="true">
                        ✓
                      </span>
                    )}
                    {c.hint && <span className="palette-item-hint">{c.hint}</span>}
                  </button>
                </li>
              ))}
              {commands.length === 0 && (
                <li className="palette-empty">{t("palette.empty")}</li>
              )}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
