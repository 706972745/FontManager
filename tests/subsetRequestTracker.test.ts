import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SubsetRequestTracker } from "../src/lib/subsetRequestTracker.ts";

/** 手动放行：用来制造「两个调用者都在等同一个在途请求」 */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("同 variant 并发：start 只调用 1 次、两次拿到同一个 Promise、命中只 +1", async () => {
  const tracker = new SubsetRequestTracker();
  const gate = deferred<boolean>();
  let calls = 0;
  const start = () => {
    calls += 1;
    return gate.promise;
  };

  const first = tracker.run("face1#abc", start);
  const second = tracker.run("face1#abc", start);

  // async 包装会让第二条拿到新 Promise，这里必须 ===
  assert.equal(second, first);
  assert.equal(calls, 1);

  gate.resolve(true);
  assert.deepEqual(await Promise.all([first, second]), [true, true]);

  const snap = tracker.snapshot();
  assert.equal(snap.hits, 1, "两个等待者同属一个 owner，只记一次命中");
  assert.equal(snap.misses, 0);
  assert.equal(calls, 1);
});

test("不同 variant 各自 start，命中/回退分开计数；完成后再请求会重新 start（无全局缓存）", async () => {
  const tracker = new SubsetRequestTracker();
  let aCalls = 0;
  let bCalls = 0;

  const [a, b] = await Promise.all([
    tracker.run("A#x", () => {
      aCalls += 1;
      return Promise.resolve(true);
    }),
    tracker.run("B#x", () => {
      bCalls += 1;
      return Promise.resolve(false);
    }),
  ]);

  assert.equal(a, true);
  assert.equal(b, false);
  assert.equal(aCalls, 1);
  assert.equal(bCalls, 1);
  assert.deepEqual(tracker.snapshot(), { hits: 1, misses: 1, hitRate: 0.5 });

  // 只合并在途请求，不缓存结果：同一个 variant 完成后再来一次要重新 start
  assert.equal(
    await tracker.run("A#x", () => {
      aCalls += 1;
      return Promise.resolve(true);
    }),
    true,
  );
  assert.equal(aCalls, 2);
  assert.equal(tracker.snapshot().hits, 2);
});

test("失败：两个等待者都 reject、回退只 +1、在途清掉后可重试", async () => {
  const tracker = new SubsetRequestTracker();
  const boom = new Error("ipc listPreviewFont failed");
  let calls = 0;
  const start = () => {
    calls += 1;
    return Promise.reject(boom);
  };

  const first = tracker.run("V#x", start);
  const second = tracker.run("V#x", start);
  assert.equal(second, first);

  const settled = await Promise.allSettled([first, second]);
  assert.equal(settled[0].status, "rejected");
  assert.equal(settled[1].status, "rejected");
  if (settled[0].status === "rejected") {
    // 原样 reject：不吞、不换成新错误
    assert.equal(settled[0].reason, boom);
  }

  assert.equal(tracker.snapshot().misses, 1, "同一个 owner 只记一次回退");
  assert.equal(tracker.snapshot().hits, 0);

  // 在途记录已删除 → 下一次调用重新 start
  assert.equal(
    await tracker.run("V#x", () => {
      calls += 1;
      return Promise.resolve(true);
    }),
    true,
  );
  assert.equal(calls, 2);
  assert.equal(tracker.snapshot().hits, 1);
});

test("hitRate：空分母为 0，混合后是 hits / (hits + misses)", async () => {
  const tracker = new SubsetRequestTracker();
  assert.deepEqual(tracker.snapshot(), { hits: 0, misses: 0, hitRate: 0 });

  await tracker.run("a", () => Promise.resolve(true));
  await tracker.run("b", () => Promise.resolve(true));
  await tracker.run("c", () => Promise.resolve(false));

  const snap = tracker.snapshot();
  assert.equal(snap.hits, 2);
  assert.equal(snap.misses, 1);
  assert.equal(snap.hitRate, 2 / 3);

  tracker.reset();
  assert.deepEqual(tracker.snapshot(), { hits: 0, misses: 0, hitRate: 0 });
});

const FONT_LOADER = readFileSync(new URL("../src/lib/fontLoader.ts", import.meta.url), "utf8");

test("fontLoader：裸 inflight 表与裸计数已删除，统计改读 tracker", () => {
  assert.equal(FONT_LOADER.includes("subsetInflight"), false, "不再有独立的 subsetInflight 表");
  assert.equal(FONT_LOADER.includes("subsetHits++"), false);
  assert.equal(FONT_LOADER.includes("subsetMisses++"), false);
  assert.match(FONT_LOADER, /subsetTracker\.snapshot\(\)/);
});

test("useListFontCss：内部只有一个子集请求调用点", () => {
  const start = FONT_LOADER.indexOf("export function useListFontCss");
  assert.ok(start >= 0, "useListFontCss 还在");
  const next = FONT_LOADER.indexOf("\nexport function", start + 1);
  const body = FONT_LOADER.slice(start, next === -1 ? undefined : next);
  const calls = body.match(/ensureListSubset\(/g) ?? [];
  assert.equal(calls.length, 1, `期望 1 个调用点，实际 ${calls.length}`);
});
