import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle } from "lucide-react";
import { useEffect, useState } from "react";
import { scrimFade, spring, springSnappy, springSoft } from "../design/springs";
import { useFontStore } from "../state/fontStore";
import { useT } from "../lib/i18n";
import { destructiveCopy } from "../lib/destructiveCopy";
import { useFocusTrap } from "../lib/useFocusTrap";
import { useModalLayer } from "../lib/modalLayer";

/**
 * 危险动作的统一确认框。
 *
 * 为什么需要它（2026-11-01 测试报告 DEF-1 / DEF-2）：
 *   - DEF-1：删非空分组原来立即执行，只 toast 一句「已删除分组（含 3 项）」。
 *     分组关系（元数据）的丢失不可撤销，测试文档 §3.7 要求「组内 N 个字体如何
 *     处理」必须有明确提示——字体本身不删，对话框要把这条边界说清楚。
 *   - DEF-2：「清除快照内所有字体」原来也是立即清空，测试文档 §4.8 要求确认框。
 *
 * 2.9.0（L-01 / L-02）又把三种「真删」接了进来：删除整个快照、清空回收站、
 * 回收站单条永久删除 —— 它们以前直接调底层 action，误触即不可逆。
 *
 * 五种后果不同，但结构完全一样，所以仍是同一个组件按 `pendingDestructive.kind`
 * 分叉，不写五个 90% 重复的文件；文案决策抽到 `lib/destructiveCopy.ts`（纯函数，
 * 有单测），这里只负责渲染与键盘行为。
 *
 * 结构照抄 TrashConfirmDialog / ResumeBatchDialog：同样的遮罩、Escape、焦点陷阱、
 * 模态层级与样式类，键盘行为和别的对话框完全一致。
 */
export function DestructiveConfirmDialog() {
  const t = useT();
  const pending = useFontStore((s) => s.pendingDestructive);
  const cancel = () => useFontStore.getState().cancelPendingDestructive();
  const confirm = () => void useFontStore.getState().confirmPendingDestructive();
  const panelRef = useFocusTrap<HTMLDivElement>(!!pending);
  const isTopLayer = useModalLayer(!!pending);
  /** 确认后到状态更新完之间锁一下按钮，避免连点触发两轮 */
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!pending) {
      setBusy(false);
      return;
    }
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (!isTopLayer()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      cancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pending, isTopLayer]);

  const run = () => {
    if (busy || !pending) return;
    setBusy(true);
    confirm();
  };

  // 文案按 kind 查表（见 lib/destructiveCopy.ts）：这里不再写三元链
  const copy = pending ? destructiveCopy(pending) : null;

  return (
    <AnimatePresence>
      {pending && copy && (
        <motion.div
          className="trashconfirm-backdrop"
          onClick={busy ? undefined : cancel}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={scrimFade}
        >
          <motion.div
            ref={panelRef}
            className="trashconfirm-panel glass-e3"
            role="dialog"
            aria-modal="true"
            aria-labelledby="destructiveconfirm-title"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8, transition: { duration: 0.13 } }}
            transition={springSnappy}
          >
            <div className="trashconfirm-head">
              <AlertTriangle size={18} strokeWidth={2} className="trashconfirm-icon" />
              <span className="trashconfirm-title" id="destructiveconfirm-title">
                {t(copy.titleKey, copy.titleVars)}
              </span>
            </div>
            <p className="trashconfirm-note">{t(copy.bodyKey, copy.bodyVars)}</p>
            <div className="trashconfirm-actions">
              <motion.button
                className="trashconfirm-cancel"
                onClick={cancel}
                disabled={busy}
                whileTap={busy ? undefined : { scale: 0.97, transition: springSnappy }}
                transition={springSoft}
              >
                {t("confirmDestructive.cancel")}
              </motion.button>
              <motion.button
                className="trashconfirm-run"
                onClick={run}
                disabled={busy}
                whileHover={busy ? undefined : { y: -1, transition: spring }}
                whileTap={busy ? undefined : { scale: 0.97, transition: springSnappy }}
                transition={springSoft}
              >
                {t(copy.confirmKey)}
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
