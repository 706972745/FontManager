import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 「已复制」亮多久（毫秒）。与样张视图 / 速览 / 字重行三处本来各自写死的值一致，
 * 收进来只是让时长只有一个来源，观感不变。
 */
const COPIED_MS = 1500;

/**
 * 复制后就地给一个「已复制」，到点自动消退（设计 R2 状态 4）。
 *
 * 三处（速览整行、样张格、展开后的字重行）以前各写一遍 `copied` 状态 + `setTimeout`
 * 模板：连点同一处要**重置**旧计时器（不是叠加一堆），卸载时还要清掉手上那个。
 * 这三件事只要漏一处就是「卸载后 setState」或「计时器越堆越多」，所以收成一个 hook。
 *
 * `markCopied` 身份恒定（空依赖的 `useCallback`），组件可以把它直接放进自己的
 * `useCallback` 依赖里，不会因为每次渲染换函数而失效。
 *
 * 只负责反馈状态与计时器；复制什么、toast 文案、aria/class 都留在调用方 ——
 * 复用不该顺手改掉那些行为。
 */
export function useCopyFeedback() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  // 卸载时清掉未到点的计时器：否则回调会打到已卸载组件的 setState 上
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const markCopied = useCallback(() => {
    setCopied(true);
    // 连点：先取消上一次，再重新计 1500ms（重置而不是叠加）
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), COPIED_MS);
  }, []);

  return { copied, markCopied };
}
