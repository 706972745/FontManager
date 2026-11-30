/**
 * 同一 variant 的列表子集请求去重 + 命中/回退统计（A5）。
 *
 * 为什么单独抽出来：`fontLoader.useListFontCss` 里两个 effect 都会请求子集，
 * 「只发一次」原来靠 `ensureListSubsetInner` 自己查表、删表来保证，而计数却包在
 * 每个调用点上 —— 一屏十几张卡同时请求同一 variant 时，命中/回退会被重复累加，
 * A9 的命中率就失去意义。这里把「一个 variant 只发一次、只有 owner 计数」
 * 收在一个可单测的小对象里，纯逻辑、不依赖 DOM。
 *
 * **不缓存结果**：在途结束立刻删除记录，下一次调用重新 `start`。
 * 产物记忆仍然在 fontLoader 的 `subsetArtifacts`，这里只管在途合并。
 */

export type SubsetRequestSnapshot = {
  /** 真正用上子集产物的次数（owner 维度：同一个 variant 的并发等待者只记一次） */
  hits: number;
  /** 回退完整字体的次数（含异常） */
  misses: number;
  /** 空分母记 0，不产生 NaN */
  hitRate: number;
};

export class SubsetRequestTracker {
  private readonly inflight = new Map<string, Promise<boolean>>();
  private hits = 0;
  private misses = 0;

  /**
   * 同一个 variant 在途时，后来者直接拿到同一个 Promise（`===`），`start` 只调用一次。
   *
   * 故意不用 async 包装：async 函数每次调用都返回新 Promise，第二条并发调用就
   * `!==` 第一条了，调用方再去 `await` 就会以为拿到了两份不同的结果。
   */
  run(variant: string, start: () => Promise<boolean>): Promise<boolean> {
    const running = this.inflight.get(variant);
    if (running) return running;

    let task: Promise<boolean>;
    try {
      task = start().then(
        (ok) => {
          if (ok) this.hits += 1;
          else this.misses += 1;
          this.inflight.delete(variant);
          return ok;
        },
        (err: unknown) => {
          // 异常同样算一次回退，但错误必须原样抛回给等待者（不吞）
          this.misses += 1;
          this.inflight.delete(variant);
          throw err;
        },
      );
    } catch (err) {
      // `start` 同步抛错：没有在途任务可清，记一次回退后照样 reject
      this.misses += 1;
      return Promise.reject(err);
    }

    this.inflight.set(variant, task);
    return task;
  }

  snapshot(): SubsetRequestSnapshot {
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      hitRate: total > 0 ? this.hits / total : 0,
    };
  }

  /** 测试用：只清计数，不动在途任务，避免打断真实加载 */
  reset(): void {
    this.hits = 0;
    this.misses = 0;
  }
}
