import type { Transition } from "motion/react";
import { springSnappy, springSoft } from "../design/springs";

/**
 * 展开字重列表的 motion 参数（完整界面 `.card-styles` 与速览 `.qb-faces` 共用）。
 *
 * 两处原本各写一遍同样的字面量，改一处就会漂一处（速览曾经是硬跳、完整界面
 * 有 0.3s 展开 —— 审计 P0-1）。收进这里之后，「展开字重」这个动作只有一个定义：
 * - 进场 `height: 0 → auto` + 淡入；
 * - 退场用 `springSnappy`（收得比展开利落）；
 * - 速度曲线交给 `faceListExpandTransition(noMotion)`：减少动效下 `duration: 0` 瞬时切换。
 *
 * `height` 不在 `MotionConfig reducedMotion` 的管辖范围里，所以「减少动效」必须由
 * 调用方算好 `noMotion` 传进来（系统偏好 + 软件内偏好，两处口径见各自组件）。
 */
export const faceListExpandInitial = { height: 0, opacity: 0 };
export const faceListExpandAnimate = { height: "auto", opacity: 1 };
export const faceListExpandExit = {
  height: 0,
  opacity: 0,
  transition: { ...springSnappy },
};

export function faceListExpandTransition(noMotion: boolean): Transition {
  return noMotion ? { duration: 0 } : springSoft;
}
