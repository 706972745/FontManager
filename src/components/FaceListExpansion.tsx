import { AnimatePresence, motion } from "motion/react";
import type { CSSProperties, MouseEvent, ReactNode } from "react";
import {
  faceListExpandAnimate,
  faceListExpandExit,
  faceListExpandInitial,
  faceListExpandTransition,
} from "../lib/faceListExpansion";

/**
 * 「展开字重列表」的唯一实现：完整界面 `.card-styles` 与速览 `.qb-faces` 都挂这一层。
 *
 * **为什么分成两层**（2026-11-30，LB-08 收起时下一张卡跳动）：
 * 以前纵向间距（`margin-top` / `padding-top` / `border-top`）和 `height: 0 ↔ auto`
 * 的动画写在**同一个节点**上。`height` 只动画内容高度，`padding` + `border` 始终有
 * 最小占位、`margin` 完全不参与 `height` 动画 —— 收到 0 时那一节点仍占着一截，
 * AnimatePresence 卸载的那一帧这截残余间距才瞬间消失，于是下一张卡 / 下一行往下跳。
 *
 * 所以职责拆开：
 * - 外层 `motion.div`（`className`）只管 mounting / height / opacity / overflow ——
 *   高度收到 0 时内容与间距一起被裁掉，不再有任何残余占位；
 * - 内层 `innerClassName` 只管纵向 spacing，长度跟着内容走。
 *
 * motion 参数一律来自 `lib/faceListExpansion`：这里不复制任何字面量，
 * 改曲线只改那一处。
 */
export function FaceListExpansion({
  open,
  className,
  innerClassName,
  noMotion,
  onClick,
  style,
  children,
}: {
  /** 展开态：false 时整块卸载（退出动画走 `faceListExpandExit`） */
  open: boolean;
  /** 外层裁剪层 / 动画节点的类名（`card-styles` / `qb-faces`） */
  className: string;
  /** 内层纵向间距的类名（`card-styles-inner` / `qb-faces-inner`） */
  innerClassName: string;
  /** 减少动效：为 true 时展开/收起不逐帧过渡（height 不受 MotionConfig 管辖） */
  noMotion: boolean;
  onClick?: (e: MouseEvent<HTMLDivElement>) => void;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          className={className}
          onClick={onClick}
          style={style}
          initial={faceListExpandInitial}
          animate={faceListExpandAnimate}
          exit={faceListExpandExit}
          transition={faceListExpandTransition(noMotion)}
        >
          <div className={innerClassName}>{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
