/**
 * MCP 服务的参数校验与分页聚合（2026-11-30 实测暴露的问题，逐条钉住）
 *
 * 被测对象是 `mcp/index.mjs` —— 它是纯 ESM，被 import 时**不会**启动 stdio 循环，
 * 所以这里可以直接调 `runTool`，用 stub 掉的 `fetch` 断言「到底发了什么请求」。
 *
 * 为什么这些断言值得存在：
 *   · 服务端对参数很宽容（`stars=6` 等于删评分、`license=abc` 返回空集合），
 *     宽容的结果是 Agent 拿着「看起来正常」的答案说错话 —— 只有 MCP 层拦住才有效；
 *   · 每个用例在改动回退后都会变红（校验不在 → 请求照发 / 值被静默改掉）。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  DEFAULT_LIST_LIMIT,
  MAX_LIST_LIMIT,
  collectFamilies,
  parseLicense,
  parseLimit,
  parseName,
  parseOffset,
  parseStars,
  parseStringArray,
  runTool,
  toolNames,
} from "../mcp/index.mjs";

// ── 让 readApi() 读得到东西：造一份临时 api.json，指向一个不会真的被连接的地址 ──
const apiFile = path.join(os.tmpdir(), `zfm-mcp-test-${process.pid}.json`);
fs.writeFileSync(
  apiFile,
  JSON.stringify({
    port: 1,
    token: "test-token",
    base: "http://127.0.0.1:1/api/v1",
  })
);
process.env.ZFM_API_JSON = apiFile;
process.env.ZFM_CLIENT_NAME = "workbuddy";

type Call = { url: string; method: string; body: unknown };

/** 装一个假的 fetch：按 handlers 顺序返回，同时记下每次请求。 */
function stubFetch(handlers: Array<(url: string) => { status?: number; body: string }>) {
  const calls: Call[] = [];
  let i = 0;
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const handler = handlers[Math.min(i, handlers.length - 1)];
    i += 1;
    calls.push({
      url,
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const r = handler(url);
    return new Response(r.body, {
      status: r.status ?? 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  return {
    calls,
    restore: () => {
      globalThis.fetch = original;
    },
  };
}

const json = (v: unknown, status = 200) => ({
  status,
  body: JSON.stringify(v),
});

// ───────────────────────────── 单元：校验函数 ─────────────────────────────

test("parseStars 只收整数 0~5：6 / -1 / 缺省 / 非数字一律拒绝", () => {
  for (const v of [1, 2, 3, 4, 5, 0]) assert.equal(parseStars(v), v);
  for (const bad of [6, -1, 1.5, "abc", "", undefined, null, NaN]) {
    assert.throws(() => parseStars(bad), /stars/, String(bad));
  }
  // 缺省绝不能被当成 0 处理 —— 那等于静默清空评分
  assert.throws(() => parseStars(undefined), /不能为空/);
});

test("parseLimit 默认 50、上限 200：超限报错而不是静默夹断", () => {
  assert.equal(parseLimit(undefined), DEFAULT_LIST_LIMIT);
  assert.equal(parseLimit(200), MAX_LIST_LIMIT);
  assert.equal(parseLimit("30"), 30);
  assert.throws(() => parseLimit(201), /offset/); // 文案里要教怎么翻页
  assert.throws(() => parseLimit(0), />= 1|≥ 1/);
  assert.throws(() => parseLimit("abc"), /整数/);
  assert.throws(() => parseLimit(-5), />= 1|≥ 1/);
});

test("parseOffset 默认 0，负数拒绝", () => {
  assert.equal(parseOffset(undefined), 0);
  assert.equal(parseOffset(0), 0);
  assert.equal(parseOffset("4000"), 4000);
  assert.throws(() => parseOffset(-1), /offset/);
  assert.throws(() => parseOffset("x"), /整数/);
});

test("parseLicense 只认四个分类：非法值不再静默返回空集合", () => {
  for (const v of ["free", "paid", "timelimited", "unknown", "PAID"]) {
    assert.equal(parseLicense(v), v.toLowerCase());
  }
  for (const bad of ["abc", "", undefined, null, "expired"]) {
    assert.throws(() => parseLicense(bad), /license/, String(bad));
  }
});

test("parseStringArray 要求非空数组 + 非空字符串，并去重保序", () => {
  assert.deepEqual(parseStringArray(["Inter", "Inter", " Lora "]), ["Inter", "Lora"]);
  assert.throws(() => parseStringArray([]), /空数组/);
  assert.throws(() => parseStringArray([""]), /非空字符串/);
  assert.throws(() => parseStringArray(["ok", 3]), /非空字符串/);
  assert.throws(() => parseStringArray("Inter"), /数组/);
});

test("parseName 拒绝空串与空白", () => {
  assert.equal(parseName(" 快照A "), "快照A");
  assert.throws(() => parseName(""), /非空字符串/);
  assert.throws(() => parseName("   "), /非空字符串/);
  assert.throws(() => parseName(undefined), /非空字符串/);
});

test("collectFamilies 跨页按字族去重", () => {
  const acc: string[] = ["A"];
  collectFamilies([{ family: "A" }, { family: "B" }, { family: "B" }], acc);
  collectFamilies([{ family: "C" }, {}], acc);
  assert.deepEqual(acc, ["A", "B", "C"]);
});

test("tools/list 暴露 11 个工具，含 delete_snapshot（测试收尾必需）", () => {
  const names = toolNames();
  assert.equal(names.length, 11);
  assert.ok(names.includes("delete_snapshot"));
  for (const n of ["list_fonts", "activate_fonts", "deactivate_fonts", "rate_font"]) {
    assert.ok(names.includes(n), n);
  }
});

// ───────────────────────────── 集成：runTool 到底发了什么 ─────────────────────────────

test("rate_font: stars=6 在发请求之前就被拒绝（不再静默删评分）", async () => {
  const s = stubFetch([() => json({ total: 1, faces: [{ family: "Inter" }] })]);
  try {
    await assert.rejects(() => runTool("rate_font", { family: "Inter", stars: 6 }), /stars/);
    assert.equal(s.calls.length, 0, "不该发出任何请求");
  } finally {
    s.restore();
  }
});

test("rate_font: 字族不存在时报错，且不写评分", async () => {
  const s = stubFetch([() => json({ total: 0, faces: [] })]);
  try {
    await assert.rejects(
      () => runTool("rate_font", { family: "根本没这个族", stars: 4 }),
      /没有「根本没这个族」/
    );
    assert.equal(s.calls.length, 1, "只应该有那次存在性探询");
    assert.equal(s.calls[0].method, "GET");
    assert.ok(s.calls[0].url.includes("/fonts?family="));
  } finally {
    s.restore();
  }
});

test("rate_font: 正常路径 = 先探存在再 PUT 评分", async () => {
  const s = stubFetch([
    () => json({ total: 2, faces: [{ family: "Inter" }] }),
    () => json({ ok: true, family: "Inter", stars: 5 }),
  ]);
  try {
    const out = await runTool("rate_font", { family: "Inter", stars: 5 });
    assert.deepEqual(out, { ok: true, family: "Inter", stars: 5 });
    assert.equal(s.calls.length, 2);
    assert.equal(s.calls[1].method, "PUT");
    assert.ok(s.calls[1].url.endsWith("/curation/rating"));
    assert.deepEqual(s.calls[1].body, { family: "Inter", stars: 5 });
  } finally {
    s.restore();
  }
});

test("list_fonts: offset 会真的透传，越界 limit 不发请求", async () => {
  const s = stubFetch([() => json({ total: 6895, offset: 200, limit: 200, faces: [] })]);
  try {
    await runTool("list_fonts", { offset: 200, limit: 200 });
    assert.equal(s.calls.length, 1);
    assert.ok(s.calls[0].url.includes("offset=200"));
    assert.ok(s.calls[0].url.includes("limit=200"));

    await assert.rejects(() => runTool("list_fonts", { limit: 2000 }), /limit/);
    assert.equal(s.calls.length, 1, "越界请求不该发出去");
  } finally {
    s.restore();
  }
});

test("list_fonts: 还有下一页时标 hasMore/nextOffset", async () => {
  const s = stubFetch([
    () => json({ total: 500, offset: 0, limit: 50, faces: new Array(50).fill({ family: "A" }) }),
  ]);
  try {
    const out = await runTool("list_fonts", {});
    assert.equal(out.hasMore, true);
    assert.equal(out.nextOffset, 50);
  } finally {
    s.restore();
  }
});

test("fonts_by_license: 大分类自动翻页拉全量，不再被 2000 截断", async () => {
  // total=2500：第一页 2000 面（1000 个族），第二页 500 面（其中 100 个与第一页重名）
  const page1 = Array.from({ length: 2000 }, (_, i) => ({ family: `F${i % 1000}` }));
  const page2 = Array.from({ length: 500 }, (_, i) => ({ family: `F${i % 500}` }));
  const s = stubFetch([
    () => json({ total: 2500, faces: page1 }),
    () => json({ total: 2500, faces: page2 }),
  ]);
  try {
    const out = await runTool("fonts_by_license", { license: "unknown" });
    assert.equal(out.truncated, false);
    assert.equal(out.pages, 2);
    assert.equal(out.totalFaces, 2500);
    assert.equal(out.scannedFaces, 2500);
    assert.equal(out.totalFamilies, 1000, "两页的字族要合并去重");
    assert.deepEqual(out.families.slice(0, 2), ["F0", "F1"]);
    assert.ok(s.calls[1].url.includes("offset=2000"));
  } finally {
    s.restore();
  }
});

test("fonts_by_license: 非法分类在发请求前就报错", async () => {
  const s = stubFetch([() => json({ total: 0, faces: [] })]);
  try {
    await assert.rejects(() => runTool("fonts_by_license", { license: "expired" }), /license/);
    assert.equal(s.calls.length, 0);
  } finally {
    s.restore();
  }
});

test("服务端 422 的 text/plain 正文会出现在错误里（不再只剩 HTTP 422）", async () => {
  const s = stubFetch([
    () => ({ status: 422, body: "Failed to deserialize query string: invalid digit found in string" }),
  ]);
  try {
    await assert.rejects(
      () => runTool("list_fonts", {}),
      (e: Error) =>
        e.message.includes("HTTP 422") &&
        e.message.includes("Failed to deserialize query string"),
      "错误文案要带上服务端原话"
    );
  } finally {
    s.restore();
  }
});

test("deactivate_fonts: 空名单不发请求", async () => {
  const s = stubFetch([() => json({ ok: true })]);
  try {
    await assert.rejects(() => runTool("activate_fonts", { families: [] }), /空数组/);
    await assert.rejects(() => runTool("deactivate_fonts", { families: ["  "] }), /非空字符串/);
    assert.equal(s.calls.length, 0);
  } finally {
    s.restore();
  }
});

test("delete_snapshot 走 DELETE /snapshots/{name}", async () => {
  const s = stubFetch([() => json({ ok: true })]);
  try {
    await runTool("delete_snapshot", { name: "mcp-试用" });
    assert.equal(s.calls.length, 1);
    assert.equal(s.calls[0].method, "DELETE");
    assert.ok(s.calls[0].url.includes(`/snapshots/${encodeURIComponent("mcp-试用")}`));
  } finally {
    s.restore();
  }
});

test("take_snapshot / apply_snapshot 的名字不能为空", async () => {
  const s = stubFetch([() => json({ ok: true })]);
  try {
    await assert.rejects(() => runTool("take_snapshot", { name: " " }), /非空字符串/);
    await assert.rejects(() => runTool("apply_snapshot", {}), /非空字符串/);
    assert.equal(s.calls.length, 0);
  } finally {
    s.restore();
  }
});
