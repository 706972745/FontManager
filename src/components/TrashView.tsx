import { AnimatePresence, motion } from "motion/react";
import { ArchiveRestore, Trash2 } from "lucide-react";
import { spring, springSnappy, staggerDelay } from "../design/springs";
import { openContextMenu } from "../design/primitives/ContextMenu";
import { useFontStore } from "../state/fontStore";
import { useT } from "../lib/i18n";

export function TrashView() {
  const t = useT();
  const trash = useFontStore((s) => s.trash);
  const restoreTrash = useFontStore((s) => s.restoreTrash);
  // L-02：这里的两个动作都是**真删文件、不可恢复**，2.8.9 之前点一下就执行。
  // 现在一律先过确认框（`request*` → pendingDestructive → DestructiveConfirmDialog），
  // 底层 `emptyTrash` / `deleteTrashEntry` 只由确认分支调用，行为不变。
  const requestDeleteTrashEntry = useFontStore((s) => s.requestDeleteTrashEntry);
  const requestEmptyTrash = useFontStore((s) => s.requestEmptyTrash);

  if (trash.length === 0) {
    return (
      <motion.div
        className="empty-state"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={spring}
      >
        <span className="empty-tile"><Trash2 size={26} strokeWidth={1.5} /></span>
        <h2>{t("trash.emptyTitle")}</h2>
        <p>{t("trash.emptyBody")}</p>
      </motion.div>
    );
  }

  return (
    <div className="trash-view">
      <div className="trash-bar">
        <span className="tabular">
          {t("trash.count", { count: trash.length })}
        </span>
        <motion.button
          className="trash-empty-btn"
          onClick={() => requestEmptyTrash()}
          whileHover={{ y: -1, transition: spring }}
          whileTap={{ scale: 0.97, transition: springSnappy }}
        >
          {t("trash.empty")}
        </motion.button>
      </div>
      <div className="trash-list">
        <AnimatePresence>
          {trash.map((entry, i) => (
            <motion.div
              key={entry.id}
              className="trash-row"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ ...spring, delay: staggerDelay(i) }}
              layout
              onContextMenu={(e) =>
                openContextMenu(e, [
                  { label: t("trash.restore"), action: () => void restoreTrash(entry.id) },
                  { kind: "separator" },
                  {
                    label: t("trash.deletePermanently"),
                    danger: true,
                    action: () => requestDeleteTrashEntry(entry),
                  },
                ])
              }
            >
              <div className="trash-info">
                <span className="trash-family">{entry.family}</span>
                <span className="trash-path detail-mono">{entry.originalPath}</span>
              </div>
              <motion.button
                data-hint="hint.trashRestore"
                className="trash-action"
                onClick={() => void restoreTrash(entry.id)}
                whileHover={{ y: -1, transition: spring }}
                whileTap={{ scale: 0.97, transition: springSnappy }}
              >
                <ArchiveRestore size={14} strokeWidth={1.5} />
                {t("trash.restore")}
              </motion.button>
              <motion.button
                data-hint="hint.trashDelete"
                className="trash-action trash-delete"
                onClick={() => requestDeleteTrashEntry(entry)}
                whileHover={{ y: -1, transition: spring }}
                whileTap={{ scale: 0.97, transition: springSnappy }}
              >
                <Trash2 size={14} strokeWidth={1.5} />
                {t("trash.delete")}
              </motion.button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
