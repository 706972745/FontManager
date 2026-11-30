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
  buildCandidates,
  checkPluginDir,
  collectFamilies,
  humanizeServerError,
  isPidAlive,
  parseInstallLocations,
  parseLicense,
  parseLimit,
  parseName,
  parseOffset,
  parseStars,
  parseStringArray,
  pickApiDoc,
  projectFace,
  projectSnapshot,
  runTool,
  staleSkipMessages,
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

test("tools/list 暴露 16 个工具，含 delete_snapshot / uninstall_plugin", () => {
  const names = toolNames();
  assert.equal(names.length, 16);
  assert.ok(names.includes("delete_snapshot"));
  assert.ok(names.includes("uninstall_plugin"), "卸载插件是第三轮新增的第 16 个工具");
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

// ───────────────────── 第三轮（服务发现 / 瘦身 / 卸载）─────────────────────
//
// 这一组钉的是「同事实测报告里的 F2–F7 + 自定义安装位置」。每条断言都对应一个
// 真实会坑到用户的场景；把实现退回 HEAD 后它们全部变红（见任务卡的 Revert 验证）。

test("buildCandidates: 环境变量 → 注册表 → 常见目录 → 盘根，且大小写不敏感去重", () => {
  const env = {
    ZFM_API_JSON: "D:\\custom\\api.json",
    LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local",
    APPDATA: "C:\\Users\\me\\AppData\\Roaming",
    ProgramFiles: "C:\\Program Files",
    USERPROFILE: "C:\\Users\\me",
  };
  const list = buildCandidates({
    env,
    homedir: "C:\\Users\\me",
    platform: "win32",
    user: "me",
    // 注册表里同一处写了两遍、大小写还不一样：去重必须吃掉一条
    listRegistry: () => ["E:\\Apps\\FontManager", "e:\\apps\\fontmanager"],
    // 只给两个盘：不存在的盘不该被浪费 stat
    statPath: (p) => p === "C:\\" || p === "E:\\",
  });
  const idx = (needle: string) =>
    list.findIndex((p) => p.toLowerCase() === needle.toLowerCase());

  assert.equal(list[0], "D:\\custom\\api.json", "显式指定的永远是第一候选");
  assert.equal(
    list.filter((p) => p.toLowerCase() === "e:\\apps\\fontmanager\\data\\api.json").length,
    1,
    "同一处的大小写变体只留一条"
  );
  const registry = idx("E:\\Apps\\FontManager\\data\\api.json");
  const localApp = idx("C:\\Users\\me\\AppData\\Local\\FontManager\\data\\api.json");
  const desktop = idx("C:\\Users\\me\\Desktop\\FontManager\\data\\api.json");
  const driveRoot = idx("E:\\FontManager\\data\\api.json");
  assert.ok(registry > 0 && registry < localApp, "注册表 InstallLocation 要排在默认目录之前");
  assert.ok(localApp < desktop, "默认安装位置要排在桌面之前");
  assert.ok(desktop < driveRoot, "盘根扫描是最后的兜底");
  assert.ok(
    list.includes("E:\\Users\\me\\Desktop\\FontManager\\data\\api.json"),
    "桌面被搬到别的盘时（本机就是）也要找得到"
  );
  assert.ok(
    !list.some((p) => p.toLowerCase().startsWith("d:\\fontmanager")),
    "不存在的盘不该生成候选"
  );
  // 没有 USERPROFILE/HOME 信息时不该拼出相对路径
  const bare = buildCandidates({ env: {}, homedir: "", platform: "linux" });
  assert.deepEqual(bare, []);
});

test("pickApiDoc: 陈旧 api.json（pid 已退出）跳过，继续下一个候选", () => {
  const files: Record<string, string> = {
    "/a/api.json": JSON.stringify({ port: 1111, token: "old", pid: 4242 }),
    "/b/api.json": JSON.stringify({ port: 2222, token: "new" }),
  };
  const hit = pickApiDoc(["/a/api.json", "/b/api.json"], {
    readFile: (p: string) => {
      const text = files[p];
      if (text === undefined) {
        const e = new Error(`ENOENT: ${p}`) as Error & { code?: string };
        e.code = "ENOENT";
        throw e;
      }
      return text;
    },
    pidAlive: (pid: number) => pid !== 4242,
  });
  assert.equal(hit.path, "/b/api.json", "pid 已退出的那份不能算命中");
  assert.equal(hit.api.port, 2222);

  // 全都没命中时，文案要说清「陈旧」而不是笼统的「不存在」
  assert.throws(
    () =>
      pickApiDoc(["/a/api.json"], {
        readFile: (p: string) => files[p],
        pidAlive: () => false,
      }),
    /pid=4242 已退出/
  );
  // pid 缺失时不做判断（老版本 api.json 没有这个字段）
  assert.equal(
    pickApiDoc(["/b/api.json"], { readFile: (p: string) => files[p], pidAlive: () => false })
      .path,
    "/b/api.json"
  );
  // 真实探测：自己的进程一定活着
  assert.equal(isPidAlive(process.pid), true);
  assert.equal(isPidAlive(0), null);
});

test("humanizeServerError: 服务端 REST 文案换成 MCP 工具名（长路由不被短路由抢走）", () => {
  assert.equal(
    humanizeServerError("字体库里没有「xxx」这个字族；先用 GET /api/v1/fonts?q= 查一下准确名字"),
    "字体库里没有「xxx」这个字族；先用 list_fonts{query:…} 查一下准确名字"
  );
  const fam = humanizeServerError("看 GET /api/v1/fonts/families 拿全部字族");
  assert.ok(fam.includes("list_families"), fam);
  assert.ok(!fam.includes("list_fonts"), "/fonts/families 不能被 /fonts 抢走");
  assert.equal(humanizeServerError("快照不存在；用 GET /api/v1/snapshots 列出现有的"), "快照不存在；用 list_snapshots 列出现有的");
  assert.equal(humanizeServerError("插件表看 GET /api/v1/plugins"), "插件表看 list_plugins");
  assert.ok(!humanizeServerError("健康检查 GET /api/v1/health").includes("/api/v1"));
  // 没有 REST 路由的文案原样返回（别乱动服务端原话）
  assert.equal(humanizeServerError("字体文件被占用，关掉 Photoshop 再试"), "字体文件被占用，关掉 Photoshop 再试");
  assert.equal(humanizeServerError(""), "");
});

test("list_fonts 默认瘦身成 10 个字段，full:true 才回原始对象", async () => {
  const fat = {
    id: "C:\\Fonts\\a.ttf#0",
    family: "Inter",
    style: "Regular",
    weight: 400,
    italic: false,
    active: true,
    path: "C:\\Fonts\\a.ttf",
    postscriptName: "Inter-Regular",
    deactivatable: true,
    source: "user",
    // 下面这些都是默认视图必须丢掉的「脂肪」
    copyright: "Copyright © 2020 Rasmus Andersson. " + "x".repeat(400),
    localisedNames: [{ lang: "en", name: "Inter" }],
    panose: [2, 11, 5, 3, 2, 2, 3, 2, 4, 4],
    previewPath: "C:\\preview\\a.png",
    scripts: ["latin"],
    features: ["kern"],
  };
  const s = stubFetch([
    () => json({ total: 1, offset: 0, limit: 50, faces: [fat] }),
    () => json({ total: 1, offset: 0, limit: 50, faces: [fat] }),
  ]);
  try {
    const slim = await runTool("list_fonts", {});
    assert.equal(slim.slim, true);
    assert.match(slim.note, /full:true/);
    assert.deepEqual(Object.keys(slim.faces[0]).sort(), [
      "active",
      "deactivatable",
      "family",
      "id",
      "italic",
      "path",
      "postscriptName",
      "source",
      "style",
      "weight",
    ]);
    assert.equal(slim.faces[0].copyright, undefined, "copyright 这类大字段不该默认出现");
    assert.ok(
      JSON.stringify(slim).length < JSON.stringify(fat).length,
      "瘦身视图必须比原始对象小"
    );

    const full = await runTool("list_fonts", { full: true });
    assert.equal(full.full, true);
    assert.equal(full.faces[0].copyright, fat.copyright, "full:true 要原样返回");
    assert.equal(full.faces[0].panose.length, 10);
  } finally {
    s.restore();
  }
});

test("list_snapshots / take_snapshot 不再回整份 entries 明细", async () => {
  const entries = Array.from({ length: 300 }, (_, i) => ({
    family: `F${i}`,
    key: `ps:f${i}`,
    style: "Regular",
    system: false,
  }));
  const snap = { name: "全量", createdAt: 1795159878349, entries };
  const s = stubFetch([
    () => json({ snapshots: [snap] }),
    () => json({ ok: true, snapshots: [snap] }),
  ]);
  try {
    const list = await runTool("list_snapshots", {});
    assert.equal(list.slim, true);
    assert.deepEqual(list.snapshots[0], {
      name: "全量",
      createdAt: 1795159878349,
      entries: 300,
    });
    assert.match(list.note, /full:true/);

    const taken = await runTool("take_snapshot", { name: "全量" });
    assert.equal(taken.ok, true);
    assert.equal(taken.name, "全量");
    assert.equal(taken.entries, 300);
    assert.equal(taken.snapshots, undefined, "take_snapshot 不该回整张表");

    const full = await runTool("list_snapshots", { full: true });
    assert.equal(full.full, true);
    assert.equal(full.snapshots[0].entries.length, 300, "full:true 要原样返回明细");
  } finally {
    s.restore();
  }
});

test("projectFace / projectSnapshot / checkPluginDir 的纯函数口径", () => {
  assert.deepEqual(projectFace({}), {
    id: "",
    family: "",
    style: "",
    weight: 0,
    italic: false,
    active: false,
    path: "",
    postscriptName: "",
    deactivatable: false,
    source: "",
  });
  assert.equal(projectSnapshot({ name: "s", entries: [1, 2] }).entries, 2);
  // 守卫：空 / 带 .. / 相对路径 / 盘根 / 父目录不是 plugins 一律拒
  assert.equal(checkPluginDir("").ok, false);
  assert.equal(checkPluginDir("C:\\App\\plugins\\..\\data").ok, false);
  assert.equal(checkPluginDir("plugins\\X").ok, false);
  assert.equal(checkPluginDir("C:\\").ok, false);
  const outside = checkPluginDir("C:\\App\\FontManager\\data\\x");
  assert.equal(outside.ok, false);
  assert.match(String((outside as { reason: string }).reason), /plugins/);
  const legal = checkPluginDir("C:\\App\\FontManager\\plugins\\FM-X", {
    statDir: () => ({ isDirectory: () => true }),
  });
  assert.deepEqual(legal, { ok: true, dir: "C:\\App\\FontManager\\plugins\\FM-X" });
});

test("apply_snapshot: deactivated>0 时带 warning 与恢复指引，=0 时不打扰", async () => {
  const s = stubFetch([
    () => json({ ok: true, report: { snapshot: "单族", activated: 2, deactivated: 960, missing: 0 } }),
    () => json({ ok: true, report: { snapshot: "全量", activated: 2, deactivated: 0, missing: 0 } }),
  ]);
  try {
    const dirty = await runTool("apply_snapshot", { name: "单族" });
    assert.match(dirty.warning, /960/);
    assert.match(dirty.warning, /快照即全集/);
    assert.match(dirty.hint, /take_snapshot/);
    assert.equal(dirty.report.deactivated, 960, "服务端原始 report 要保留");

    const clean = await runTool("apply_snapshot", { name: "全量" });
    assert.equal(clean.warning, undefined, "没停任何东西就不要吓人");
  } finally {
    s.restore();
  }
});

test("uninstall_plugin: 没有 confirm:true 一个请求都不发", async () => {
  const s = stubFetch([() => json({ plugins: [] })]);
  try {
    await assert.rejects(() => runTool("uninstall_plugin", { id: "FM-X" }), /confirm:true/);
    await assert.rejects(
      () => runTool("uninstall_plugin", { id: "FM-X", confirm: false }),
      /confirm:true/
    );
    assert.equal(s.calls.length, 0);
  } finally {
    s.restore();
  }
});

test("uninstall_plugin: 路径不在插件根下一层就拒删（不删不停用）", async () => {
  const s = stubFetch([
    () =>
      json({
        plugins: [
          { id: "FM-X", name: "假插件", enabled: true, dir: "C:\\App\\FontManager\\data\\FM-X" },
        ],
      }),
  ]);
  try {
    await assert.rejects(
      () => runTool("uninstall_plugin", { id: "FM-X", confirm: true }),
      /拒删/
    );
    assert.equal(s.calls.length, 1, "只该有那一次 GET /plugins；不能先去停用");
    assert.ok(!s.calls.some((c) => c.url.includes("/enable")));
  } finally {
    s.restore();
  }
});

test("uninstall_plugin: 合法路径 = 先停用再删目录，返回 removed", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "zfm-uninstall-"));
  const pluginDir = path.join(root, "plugins", "FM-FAKE");
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.writeFileSync(path.join(pluginDir, "manifest.json"), "{}");
  const s = stubFetch([
    () => json({ plugins: [{ id: "FM-FAKE", name: "假插件", enabled: true, dir: pluginDir }] }),
    () => json({ ok: true, enabled: false }),
  ]);
  try {
    const out = await runTool("uninstall_plugin", { id: "FM-FAKE", confirm: true });
    assert.equal(out.ok, true);
    assert.equal(out.id, "FM-FAKE");
    assert.equal(out.removed, pluginDir);
    assert.equal(s.calls.length, 2, "GET /plugins + POST /enable");
    assert.deepEqual(s.calls[1].body, { enabled: false }, "删之前必须先停用");
    assert.equal(fs.existsSync(pluginDir), false, "目录要真的被删掉");
  } finally {
    s.restore();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ─────────────── QA 独立复核（2026-11-30）补的 4 条 ───────────────
//
// 这四条针对「变异实验能骗过 29 条全绿」的缺口：D 与 E 是 QA 点名要求，
// 另外两条钉的是这轮顺手修的两个产品问题（ready 日志撒谎 / fetch 失败没上下文）。

test("D. call(): REST 路由在 runTool 层就被翻译（摘掉 humanizeServerError 会红）", async () => {
  const s = stubFetch([
    () =>
      json(
        {
          error:
            "字体库里没有「x」这个字族；先用 GET /api/v1/fonts?q= 查一下准确名字",
        },
        400
      ),
  ]);
  try {
    await assert.rejects(
      () => runTool("activate_fonts", { families: ["x"] }),
      (e: Error) => {
        assert.ok(
          !e.message.includes("/api/v1"),
          `错误文案里不该再出现 REST 路由：${e.message}`
        );
        assert.ok(
          e.message.includes("list_fonts{query"),
          `应该换成工具名：${e.message}`
        );
        assert.ok(e.message.includes("HTTP 400"));
        return true;
      }
    );
  } finally {
    s.restore();
  }
});

test("E. parseInstallLocations: 真实 reg query 输出里只认带 InstallLocation 的 FontManager 块", () => {
  // 夹具按 `reg query <key> /s /f FontManager /d` 的真实输出形状写：
  // 键标题行顶格、值行缩进 4 空格、值名与 REG_SZ 之间是空白，行尾 CRLF。
  const text = [
    "",
    "HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{A1}",
    "    DisplayName    REG_SZ    FontManager",
    "    InstallLocation    REG_SZ    E:\\Users\\me\\Desktop\\FontManager",
    "    DisplayVersion    REG_SZ    2.8.7",
    "",
    "HKEY_LOCAL_MACHINE\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{B2}",
    "    DisplayName    REG_SZ    FontManager Shell Extension",
    "    DisplayVersion    REG_SZ    1.0.0",
    "",
    "HKEY_LOCAL_MACHINE\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{C3}",
    "    DisplayName    REG_SZ    Other App",
    "    InstallLocation    REG_SZ    D:\\Other",
    "",
    "HKEY_LOCAL_MACHINE\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{D4}",
    "    DisplayName    REG_SZ    FontManager",
    "    InstallLocation    REG_SZ    C:\\Program Files\\FontManager",
    "",
  ].join("\r\n");
  assert.deepEqual(
    parseInstallLocations(text),
    ["E:\\Users\\me\\Desktop\\FontManager", "C:\\Program Files\\FontManager"],
    "只有 DisplayName 没有 InstallLocation 的干扰块不能被当成命中；非 FontManager 的 InstallLocation 也不能要"
  );
  assert.deepEqual(parseInstallLocations(""), []);
  assert.deepEqual(parseInstallLocations("no key header here"), []);
  assert.deepEqual(parseInstallLocations(undefined as unknown as string), []);
});

test("陈旧 api.json 被跳过时要留下可读的 stderr 说明（ready 行不能撒谎）", () => {
  const files: Record<string, string> = {
    "/stale/api.json": JSON.stringify({ port: 1111, token: "old", pid: 999999 }),
    "/real/api.json": JSON.stringify({ port: 2222, token: "new", pid: 4242 }),
  };
  const hit = pickApiDoc(["/stale/api.json", "/real/api.json"], {
    readFile: (p: string) => files[p],
    pidAlive: (pid: number) => pid === 4242,
  });
  assert.equal(hit.path, "/real/api.json", "ready 行要报真正会用的那一份");
  assert.deepEqual(staleSkipMessages(hit.tried), [
    "[fontmanager-mcp] 跳过陈旧 api.json：/stale/api.json（pid=999999 已退出）",
  ]);
  // 没有陈旧项时不该有话（别在正常路径上刷噪音）
  assert.deepEqual(staleSkipMessages([{ path: "/a", reason: "不存在" }]), []);
  assert.deepEqual(staleSkipMessages(undefined), []);
});

test("连不上主程序时错误里带 base 与 api.json 实路径（不再只剩 fetch failed）", async () => {
  // 这里故意不 stub fetch：临时 api.json 指向 127.0.0.1:1（没有任何进程监听），
  // 走的是真实的连接失败路径 —— 就是用户「主程序已退出但 api.json 还在」的场景。
  await assert.rejects(
    () => runTool("api_health"),
    (e: Error & { cause?: unknown }) => {
      assert.match(e.message, /连不上/);
      assert.ok(
        e.message.includes(apiFile),
        `要说清读的是哪份 api.json：${e.message}`
      );
      assert.ok(e.message.includes("127.0.0.1:1"), "要带 base");
      assert.ok(e.cause !== undefined, "原始异常要挂在 cause 上，不许吞");
      return true;
    }
  );
});
