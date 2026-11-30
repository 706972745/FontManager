import { test } from "node:test";
import assert from "node:assert/strict";
import { subscribeAsync, type AsyncUnsubscribe } from "../src/lib/asyncSubscription.ts";

/** 受控 deferred：测试要精确控制「resolve 之前 / 之后卸载」的时序 */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** 让微任务队列跑干净：then 回调排在当前宏任务之后 */
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

test("resolve 之后卸载：off 在卸载时调用一次", async () => {
  const d = deferred<AsyncUnsubscribe>();
  let called = 0;
  const errors: unknown[] = [];
  const dispose = subscribeAsync(() => d.promise, { onError: (e) => errors.push(e) });

  d.resolve(() => {
    called += 1;
  });
  await flush();
  assert.equal(called, 0, "卸载之前不许调用 off");

  dispose();
  assert.equal(called, 1);
  assert.deepEqual(errors, []);
});

test("卸载先于 resolve：晚到的 off 立刻补调用", async () => {
  const d = deferred<AsyncUnsubscribe>();
  let called = 0;
  const errors: unknown[] = [];
  const dispose = subscribeAsync(() => d.promise, { onError: (e) => errors.push(e) });

  dispose();
  await flush();
  assert.equal(called, 0, "此时还没有 off 可调用");

  d.resolve(() => {
    called += 1;
  });
  await flush();
  assert.equal(called, 1, "resolve 之后必须立刻 off，不能泄漏监听");
  assert.deepEqual(errors, []);
});

test("重复卸载幂等：off 最多执行一次", async () => {
  const d = deferred<AsyncUnsubscribe>();
  let called = 0;
  const errors: unknown[] = [];
  const dispose = subscribeAsync(() => d.promise, { onError: (e) => errors.push(e) });

  dispose();
  dispose();
  d.resolve(() => {
    called += 1;
  });
  await flush();
  assert.equal(called, 1);

  dispose();
  assert.equal(called, 1, "resolve 之后再卸载也不许重复调用");
  assert.deepEqual(errors, []);
});

test("start 同步抛错：onError 拿到原错误，卸载不抛", () => {
  const boom = new Error("register failed");
  const seen: unknown[] = [];
  const dispose = subscribeAsync(
    () => {
      throw boom;
    },
    { onError: (e) => seen.push(e) },
  );

  assert.equal(seen.length, 1);
  assert.equal(seen[0], boom);
  assert.doesNotThrow(() => dispose());
});

test("注册 Promise reject：onError 拿到原错误，卸载不抛", async () => {
  const d = deferred<AsyncUnsubscribe>();
  const boom = new Error("listen failed");
  const seen: unknown[] = [];
  const dispose = subscribeAsync(() => d.promise, { onError: (e) => seen.push(e) });

  d.reject(boom);
  await flush();
  assert.equal(seen.length, 1);
  assert.equal(seen[0], boom);
  assert.doesNotThrow(() => dispose());
});

test("off 自己抛错：交给 onError，不裸抛", async () => {
  const d = deferred<AsyncUnsubscribe>();
  const boom = new Error("unlisten failed");
  const seen: unknown[] = [];
  const dispose = subscribeAsync(() => d.promise, { onError: (e) => seen.push(e) });

  d.resolve(() => {
    throw boom;
  });
  await flush();
  assert.doesNotThrow(() => dispose());
  assert.equal(seen.length, 1);
  assert.equal(seen[0], boom);
});

test("晚到 resolve 且 off 抛错：同样交给 onError", async () => {
  const d = deferred<AsyncUnsubscribe>();
  const boom = new Error("late unlisten failed");
  const seen: unknown[] = [];
  const dispose = subscribeAsync(() => d.promise, { onError: (e) => seen.push(e) });

  dispose();
  d.resolve(() => {
    throw boom;
  });
  await flush();
  assert.equal(seen.length, 1);
  assert.equal(seen[0], boom);
  assert.doesNotThrow(() => dispose());
});
