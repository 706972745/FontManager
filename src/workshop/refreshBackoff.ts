/**
 * 兜底刷新的「失败退避」判定 —— 纯函数、零依赖（面板 App 与单测共用）。
 *
 * 为什么单独成一个文件：`App.tsx` 是 `.tsx`，`node --test` 里 import 不了（JSX 不剥类型），
 * 而这段判定恰恰是「一次断网会不会把自动刷新永久打死」的唯一开关，必须有机械断言。
 * 把那段 if 抽成 4 行纯函数，比在 `.tsx` 里写正则断言可靠得多。
 *
 * 它要修的是什么（2026-11-28 QA 第二轮）：兜底 tick 原本写的是「有 error 就跳过这一拍」，
 * 而 `error` 只有 `load` 开头的 `setError(null)` 能清 —— 于是失败一次之后，
 * 这个 tick 永远进不去 `load`，也就永远清不掉错误：**一次断网 → 面板再也不自动更新**。
 * 与用户原话「面板不会自动更新最新插件信息」直接冲突，比不做还糟。
 *
 * 口径：失败后退避一段时间，超时**允许再试一次**（`load` 开头会清错误，成功即自愈）；
 * 成功一次就把失败时间清掉，立刻回到正常节拍。
 */

/** 失败后多久允许兜底重试一次（15 分钟：够躲过短断网，又不至于等到用户自己发现） */
export const REFRESH_BACKOFF_MS = 15 * 60_000;

/**
 * 这一拍该不该发起兜底刷新。
 *
 * @param now        当前时间（ms，`Date.now()`）
 * @param lastFailAt 上次失败的时间（ms）；`0` = 没失败过，或已经成功过（成功会清零）
 * @param hasError   界面上此刻是否挂着错误条
 * @param backoffMs  失败后要等多久才允许重试
 * @returns  `false` = 跳过这一拍（别把红条刷成噪音）；`true` = 照常拉
 */
export function shouldAutoRefresh(
  now: number,
  lastFailAt: number,
  hasError: boolean,
  backoffMs: number = REFRESH_BACKOFF_MS,
): boolean {
  // 没错误：正常节拍，一拍不落
  if (!hasError) return true;
  // 有错误但没记到时间（理论上不该出现）：保守跳过这一拍，不猜
  if (lastFailAt <= 0) return false;
  // 退避期过了就必须允许重试 —— 这是「不被一次断网永久打死」的那一小步
  return now - lastFailAt >= backoffMs;
}
