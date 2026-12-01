import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createUploadGate,
  ForkBehindError,
  UploadConflictError,
  UploadMessage,
  uploadPlugins,
  type PluginForm,
  type UploadItem,
} from "../src/workshop/upload.ts";

/**
 * 上传链路的 fork 同步（T02）—— 六态覆盖 + "落后时什么都不做"的硬断言。
 *
 * 背景（2026-11-28 实测）：上传分支的合并基线永远是 **fork 的 main**。fork 一落后，
 * 上游改过的 `plugin.json` 与我们每次重写的那份就 both-modified → PR 必然
 * `mergeable_state: "dirty"`，永远合不了。而 fork 无法被程序同步：上游改过
 * `.github/workflows`，令牌只有 `public_repo` 时 `merge-upstream` 与 `PATCH ref`
 * 一律 422。
 *
 * 所以本轮改的是**行为**，不是"再试一次"：
 * 1. `syncFork()` 结构化返回 `{ok:true, how}` / `{ok:false, reason}`；
 * 2. 拿到 `{ok:false}` 就抛 `ForkBehindError`，**不建 blob、不建分支、不开 PR**
 *    —— 这条断言是整张卡的关键：1.4.6 两次失败都是"同步失败后回落旧树继续造 PR"；
 * 3. 内容与线上逐字节相同时，在 `POST /git/refs` **之前**就判「无需更新」；
 * 4. 开完 PR 自查 `mergeable_state`：`dirty` 才报冲突，`null` 一律不报（防误报）。
 *
 * 用可注入的 fake fetch（uvicorn 那套真 API 在单测里跑不了）：所有请求都进 `calls`，
 * 于是"没发过什么请求"也能被断言 —— 这比断言返回值更能钉住行为。
 */

const LOGIN = "helloooooseff";
const UP_SHA = "up-main-sha";
const UP_TREE = "up-tree-sha";
const FORK_SHA = "fork-main-sha";
const FORK = `/repos/${LOGIN}/Manager-Workshop`;
const UP = "/repos/706972745/Manager-Workshop";

/** 读仓库里的源文件（用于「组件真的把闸门接上了」这种结构性断言） */
const root = new URL("../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");

interface Call {
  method: string;
  path: string;
}

/** 一次场景里 GitHub 会怎么回话（缺省 = 一切顺利） */
interface Scenario {
  /** 同步尝试**之前** fork main 的 sha */
  forkSha: string;
  /** `merge-upstream` 的状态码（200 = 成功，409 = 分叉，422 = 缺 workflow scope） */
  mergeUpstream?: number;
  /** `PATCH git/refs/heads/main` 的状态码（403/404/409/422 = GitHub 拒绝） */
  patchRef?: number;
  /** 新 tree 的 sha（等于 UP_TREE 即"内容与线上完全一致"） */
  treeSha?: string;
  /** `GET /pulls/{n}` 回的 mergeable_state（null = 异步还没算完） */
  mergeableState?: string | null;
}

interface Fake {
  calls: Call[];
  restore: () => void;
}

function install(sc: Scenario): Fake {
  const calls: Call[] = [];
  const real = globalThis.fetch;
  // fork main 会被同步动作改写：读一次就复读，才叫"确认成功"而不是"发了就当成了"
  let forkSha = sc.forkSha;
  let blobs = 0;

  const reply = (status: number, body: unknown = {}) => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
    json: async () => body,
  });

  const fake = async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const path = url.replace("https://api.github.com", "");
    const method = (init?.method ?? "GET").toUpperCase();
    calls.push({ method, path });

    // fork 本体（ensureFork 的存在性探测）
    if (method === "GET" && path === FORK) return reply(200, { name: "Manager-Workshop" });
    if (method === "POST" && path === `${UP}/forks`) return reply(202, { full_name: `${LOGIN}/Manager-Workshop` });

    // fork 的 main
    if (method === "GET" && path === `${FORK}/git/ref/heads/main`) {
      return reply(200, { object: { sha: forkSha } });
    }

    // 官方同步：200 就等于 fast-forward 到上游（复读才看得见）
    if (method === "POST" && path === `${FORK}/merge-upstream`) {
      const status = sc.mergeUpstream ?? 200;
      if (status === 200) forkSha = UP_SHA;
      return reply(status, status === 200 ? { merge_type: "fast-forward" } : { message: "blocked" });
    }

    // 强制对齐：成功即 fork main == 上游
    if (method === "PATCH" && path === `${FORK}/git/refs/heads/main`) {
      const status = sc.patchRef ?? 200;
      if (status === 200) forkSha = UP_SHA;
      return reply(status, status === 200 ? { object: { sha: UP_SHA } } : { message: "blocked" });
    }

    // 上游 main 与它的树
    if (method === "GET" && path === `${UP}/git/ref/heads/main`) {
      return reply(200, { object: { sha: UP_SHA } });
    }
    if (method === "GET" && path === `${UP}/git/commits/${UP_SHA}`) {
      return reply(200, { tree: { sha: UP_TREE } });
    }

    // 旧目录探测（新插件 → 404 = 目录不存在，不走"先删子树"那条）
    if (method === "GET" && path.startsWith(`${FORK}/contents/`)) {
      return reply(404, { message: "Not Found" });
    }

    if (method === "POST" && path === `${FORK}/git/blobs`) {
      blobs += 1;
      return reply(201, { sha: `blob-${blobs}` });
    }
    if (method === "POST" && path === `${FORK}/git/trees`) {
      return reply(201, { sha: sc.treeSha ?? "new-tree-sha" });
    }
    if (method === "POST" && path === `${FORK}/git/commits`) {
      return reply(201, { sha: "new-commit-sha" });
    }
    if (method === "POST" && path === `${FORK}/git/refs`) {
      return reply(201, { ref: "refs/heads/upload/x", object: { sha: "new-commit-sha" } });
    }
    if (method === "DELETE" && path.startsWith(`${FORK}/git/refs/heads/`)) {
      return reply(204, {});
    }

    // PR
    if (method === "POST" && path === `${UP}/pulls`) {
      return reply(201, { html_url: "https://github.com/706972745/Manager-Workshop/pull/7", number: 7 });
    }
    if (method === "GET" && path === `${UP}/pulls/7`) {
      // `undefined` = 场景没指定（正常 PR）；`null` = GitHub 还没算完（要真的回 null）
      const state = sc.mergeableState === undefined ? "clean" : sc.mergeableState;
      return reply(200, { mergeable: state === "dirty" ? false : true, mergeable_state: state });
    }

    throw new Error(`unexpected GitHub call: ${method} ${path}`);
  };

  globalThis.fetch = fake as unknown as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = real; } };
}

const form: PluginForm = {
  id: "FM-ACME-RENAME",
  name: "字体重命名",
  entry: "main.js",
  version: "1.0.0",
  apiLevel: 1,
  permissions: ["read:fonts"],
  brief: "一句话简介",
  detail: "详情",
  runtime: "node",
  lang: "zh-CN",
  minAppVersion: "",
};

const item = (): UploadItem => ({
  author: LOGIN,
  form,
  files: [{ path: "main.js", size: 4, bytes: new Uint8Array([1, 2, 3, 4]) }],
});

const upload = () =>
  uploadPlugins({ token: "t0ken", login: LOGIN, items: [item()], onPhase: () => {} });

/** 跑一个场景并保证一定还原全局 fetch（并发跑测试时不会串台） */
async function withGh(sc: Scenario, fn: (calls: Call[]) => Promise<void>) {
  const fake = install(sc);
  try {
    await fn(fake.calls);
  } finally {
    fake.restore();
  }
}

const count = (calls: Call[], method: string, path: string) =>
  calls.filter((c) => c.method === method && c.path === path).length;

/** "什么都没发出去"的三个写请求：落后时一个都不许有 */
const writesAfterFork = (calls: Call[]) => ({
  blobs: count(calls, "POST", `${FORK}/git/blobs`),
  refs: count(calls, "POST", `${FORK}/git/refs`),
  pulls: count(calls, "POST", `${UP}/pulls`),
});

test("current：fork 已对齐 → 一个同步写请求都不发，正常开 PR", async () => {
  await withGh({ forkSha: UP_SHA }, async (calls) => {
    const out = await upload();
    assert.equal(out.prNumber, 7);
    assert.equal(out.branch.startsWith("upload/FM-ACME-RENAME-"), true);
    assert.equal(count(calls, "POST", `${FORK}/merge-upstream`), 0, "已对齐不该发 merge-upstream");
    assert.equal(count(calls, "PATCH", `${FORK}/git/refs/heads/main`), 0, "已对齐不该 PATCH ref");
  });
});

test("merge-upstream：官方同步成功 → how=merge-upstream，不再 PATCH", async () => {
  await withGh({ forkSha: FORK_SHA, mergeUpstream: 200 }, async (calls) => {
    const out = await upload();
    assert.equal(out.prNumber, 7);
    assert.equal(count(calls, "POST", `${FORK}/merge-upstream`), 1);
    assert.equal(count(calls, "PATCH", `${FORK}/git/refs/heads/main`), 0, "官方同步成了就不该 force");
  });
});

test("force：官方同步被拒（422）→ PATCH ref 成功即 force，照常开 PR", async () => {
  await withGh({ forkSha: FORK_SHA, mergeUpstream: 422, patchRef: 200 }, async (calls) => {
    const out = await upload();
    assert.equal(out.prNumber, 7);
    assert.equal(count(calls, "POST", `${FORK}/merge-upstream`), 1);
    assert.equal(count(calls, "PATCH", `${FORK}/git/refs/heads/main`), 1);
  });
});

test("behind：同步被 GitHub 拒绝 → ForkBehindError，且不建 blob / 分支 / PR", async () => {
  await withGh({ forkSha: FORK_SHA, mergeUpstream: 422, patchRef: 422 }, async (calls) => {
    await assert.rejects(upload, (e: unknown) => {
      assert.ok(e instanceof ForkBehindError, "必须是 ForkBehindError（界面靠它渲染一步引导）");
      assert.equal(e.reason, "behind");
      assert.equal(e.message, "uploadForkBehind", "message 只能是 i18n 键，不能是中文句子");
      assert.equal(e.forkSha, FORK_SHA);
      assert.equal(e.upstreamSha, UP_SHA);
      assert.equal(e.syncUrl, `https://github.com/${LOGIN}/Manager-Workshop`);
      return true;
    });

    const w = writesAfterFork(calls);
    assert.equal(w.blobs, 0, "落后时不许建 blob");
    assert.equal(w.refs, 0, "落后时不许建分支");
    assert.equal(w.pulls, 0, "落后时不许开 PR");
    assert.equal(count(calls, "DELETE", `${FORK}/git/refs/heads/main`), 0, "别去动用户的 main");
  });
});

test("diverged：fork 有独有提交（409）且 force 也被拒 → reason=diverged", async () => {
  await withGh({ forkSha: FORK_SHA, mergeUpstream: 409, patchRef: 404 }, async (calls) => {
    await assert.rejects(upload, (e: unknown) => {
      assert.ok(e instanceof ForkBehindError);
      assert.equal(e.reason, "diverged", "409 = fork 上有上游没有的提交");
      return true;
    });
    const w = writesAfterFork(calls);
    assert.equal(w.blobs + w.refs + w.pulls, 0);
  });
});

test("no-change：新 tree 与上游树相同 → 建分支之前就报 uploadErrNoChange", async () => {
  await withGh({ forkSha: UP_SHA, treeSha: UP_TREE }, async (calls) => {
    await assert.rejects(upload, (e: unknown) => {
      assert.ok(e instanceof UploadMessage);
      assert.equal(e.key, "uploadErrNoChange");
      return true;
    });
    // blob 已经建了（tree 要先拼出来才知道一样），但**分支与 PR 都没有**
    assert.equal(count(calls, "POST", `${FORK}/git/refs`), 0, "不许留孤儿 upload/* 分支");
    assert.equal(count(calls, "POST", `${UP}/pulls`), 0);
  });
});

test("conflict：PR 开了但 mergeable_state=dirty → UploadConflictError，且不删分支", async () => {
  await withGh({ forkSha: UP_SHA, mergeableState: "dirty" }, async (calls) => {
    await assert.rejects(upload, (e: unknown) => {
      assert.ok(e instanceof UploadConflictError);
      assert.equal(e.prNumber, 7);
      assert.equal(e.prUrl, "https://github.com/706972745/Manager-Workshop/pull/7");
      assert.equal(e.message, "uploadConflict");
      return true;
    });
    assert.equal(count(calls, "POST", `${UP}/pulls`), 1, "PR 必须已经开出来（用户要能点开看）");
    assert.equal(calls.filter((c) => c.method === "DELETE").length, 0, "删 head 分支 = 把 PR 关掉，绝不允许");
  });
});

test("mergeable_state 一直是 null（异步没算完）→ 不报错、不误报冲突", async () => {
  await withGh({ forkSha: UP_SHA, mergeableState: null }, async (calls) => {
    const out = await upload();
    assert.equal(out.prNumber, 7, "算不出 mergeable_state 不该让上传失败");
    assert.equal(count(calls, "GET", `${UP}/pulls/7`), 3, "最多问 3 次就收工");
  });
});

/**
 * 连点双发（2026-11-28 QA 对抗回归实测：两个并发 `uploadPlugins` → `POST /pulls` 两次）。
 *
 * 触发窗口很窄但不是理论值：用户从浏览器点了「Sync fork」切回来点「上传」，
 * 与 fork 对齐后的**自动续跑**落在同一帧里。后果正是缺陷 1 的复形：两个同内容 PR，
 * 合掉一个、另一个立刻变 dirty。
 *
 * 下层（`uploadPlugins`）不设防是有意的 —— 它是「一次上传」的纯流程，防连点是上层
 * 交互的职责。所以这里同时钉两件事：**没有闸门时确实会双发**（证明闸门不是装饰），
 * **有闸门时只发一次**（证明闸门有效）。
 */
test("并发连点：闸门在，只开一个 PR；去掉闸门确实会双发", async () => {
  // ① 有闸门：两个并发提交只有一个能进
  const gate = createUploadGate();
  await withGh({ forkSha: UP_SHA }, async (calls) => {
    const once = async () => {
      if (!gate.enter()) return null;
      try {
        return await upload();
      } finally {
        gate.leave();
      }
    };
    const results = await Promise.all([once(), once()]);
    assert.equal(count(calls, "POST", `${UP}/pulls`), 1, "并发两次只能开一个 PR");
    assert.equal(count(calls, "POST", `${FORK}/git/refs`), 1, "只能建一条上传分支");
    assert.equal(results.filter((r) => r === null).length, 1, "第二个必须被闸门挡掉（拿到 null）");
    assert.equal(results.filter((r) => r !== null).length, 1);
  });

  // ② 没有闸门：下层确实会双发 —— 这才是"必须在上层设防"的理由
  await withGh({ forkSha: UP_SHA }, async (calls) => {
    await Promise.all([upload(), upload()]);
    assert.equal(count(calls, "POST", `${UP}/pulls`), 2, "无闸门时下层会各开一个 PR（缺陷复形）");
  });

  // ③ 门要能反复开关：一次失败（异常路径）不能把上传永久挡住
  assert.equal(gate.enter(), true);
  gate.leave();
  assert.equal(gate.enter(), true, "放门之后必须能再次进入");
  gate.leave();
  assert.equal(gate.enter(), true);
  assert.equal(gate.enter(), false, "进门未放门时第二次必须被挡");
  gate.leave();
});

test("上传弹窗把闸门接在 submit 入口（不是只靠按钮 disabled）", () => {
  const dlg = read("src/workshop/UploadDialog.tsx");
  assert.match(dlg, /const gateRef = useRef<UploadGate \| null>\(null\)/);
  assert.match(dlg, /if \(!gate\.enter\(\)\) return;/, "进入即抢门，抢不到直接放弃");
  assert.match(dlg, /gate\.leave\(\)/, "finally 里必须放门（异常也要放）");
  // 自动续跑走的是同一个 submit，所以同一道门管着它
  assert.match(dlg, /resumedAt\.current = resumeAt;[\s\S]{0,80}void submit\(\);/);
});
