/**
 * 异步订阅助手：把「先 await 注册、再拿 off」的模板收成一条可单测的原语。
 *
 * Tauri 的 `listen()` / `win.onMoved()` 都返回 Promise<unlisten>，而 React effect 的
 * cleanup 是同步的，于是每个订阅点都得手写 `void p.then((off) => off())`。这种模板
 * 有两个坑，之前在 SettingsOverlay 与 useQuickbarDock 里各抄了好几遍：
 *
 * 1. **晚到竞态**：卸载发生在 resolve 之前时，`off` 必须当场调用，否则监听永远挂着；
 * 2. **失败无出口**：注册本身 reject（窗口重建、原生侧没准备好）时只能各写各的
 *    catch，很容易写成空 catch 把错误吞掉。
 *
 * 这里把两种语义固定下来：错误一律交给调用方的 `onError`（本模块不吞错、也不
 * console），卸载幂等且 `off` 最多执行一次。
 */
export type AsyncUnsubscribe = () => void;

export function subscribeAsync(
  start: () => Promise<AsyncUnsubscribe>,
  options: { onError: (err: unknown) => void },
): AsyncUnsubscribe {
  let off: AsyncUnsubscribe | null = null;
  let disposed = false;
  /** off 是否已经执行过：重复卸载与晚到 resolve 都靠它保证最多一次 */
  let offDone = false;

  const runOff = (fn: AsyncUnsubscribe) => {
    if (offDone) return;
    offDone = true;
    try {
      fn();
    } catch (err) {
      // off 是在 cleanup 里调用的，抛出去会打断同一次卸载的后续清理
      options.onError(err);
    }
  };

  let pending: Promise<AsyncUnsubscribe>;
  try {
    pending = start();
  } catch (err) {
    // 同步就失败：这条订阅根本没建起来，没有 off 可存，调用方照常退化
    options.onError(err);
    return () => {};
  }

  void pending.then(
    (fn) => {
      if (disposed) {
        // 晚到竞态：卸载已经发生，这里立刻补一次 off，否则监听泄漏
        runOff(fn);
        return;
      }
      off = fn;
    },
    (err) => {
      options.onError(err);
    },
  );

  return () => {
    if (disposed) return;
    disposed = true;
    if (off) runOff(off);
  };
}
