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
  TOOLS,
  buildCandidates,
  checkPluginDir,
  collectFamilies,
  extractPluginDir,
  filterFamilies,
  findPluginInList,
  humanizeServerError,
  isFileLockError,
  isPidAlive,
  licenseClasses,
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

/**
 * 按 URL 路由的假 fetch。
 *
 * 为什么还要第二个桩：`stubFetch` 是**按调用顺序**发响应的，而 1.5.0 起
 * `fonts_by_license` 一次调用里会先扫分类、再打 5 个 `limit=1` 的轻量请求，
 * `install_plugin` 的自动修复更是 5~7 个请求混着 GET/POST —— 顺序桩一改实现就全错位，
 * 断言会变成「在测桩」而不是「在测实现」。所以这里按 url 决定回什么。
 */
function stubFetchByUrl(
  route: (url: string, call: Call) => { status?: number; body: string }
) {
  const calls: Call[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const c: Call = {
      url,
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(c);
    const r = route(url, c);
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

test("parseLicense 1.5.0：认服务端四类真值 + free 聚合别名，timelimited 明确拒绝（不再静默回空）", () => {
  // 服务端 copyrightClass 的真值（大小写无关）
  for (const v of ["free_commercial", "free_personal", "paid", "unknown", "FREE_COMMERCIAL", " paid "]) {
    assert.equal(parseLicense(v), v.trim().toLowerCase());
  }
  // free 保留为聚合别名：老的 list_fonts{license:"free"} 不能突然报错
  assert.equal(parseLicense("free"), "free");
  assert.equal(parseLicense(" Free "), "free");
  assert.deepEqual(licenseClasses("free"), ["free_commercial", "free_personal"]);
  assert.deepEqual(licenseClasses("paid"), ["paid"], "真值不展开");
  // timelimited 是服务端根本不存在的分类（1.4.0 白名单里的幽灵）—— 必须明说并指路
  assert.throws(
    () => parseLicense("timelimited"),
    (e: Error) => {
      assert.match(e.message, /服务端没有这个分类/);
      assert.match(e.message, /license:"free"/, "要指路到聚合别名");
      return true;
    }
  );
  for (const bad of ["xyz", "expired", "", undefined, null]) {
    assert.throws(() => parseLicense(bad as string), /license/, String(bad));
  }
  // schema 的枚举值也要跟着服务端真值走：否则 Agent 从 schema 里学到的还是旧分类
  const lf = TOOLS.find((t) => t.name === "list_fonts");
  assert.ok(lf);
  assert.deepEqual(lf.inputSchema.properties.license.enum, [
    "free",
    "free_commercial",
    "free_personal",
    "paid",
    "unknown",
  ]);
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

test("tools/list 暴露 17 个工具，含 delete_snapshot / uninstall_plugin / list_curation", () => {
  const names = toolNames();
  assert.equal(names.length, 17);
  assert.ok(names.includes("delete_snapshot"));
  assert.ok(names.includes("uninstall_plugin"), "卸载插件是第三轮新增的第 16 个工具");
  assert.ok(
    names.indexOf("list_curation") === names.indexOf("rate_font") + 1,
    "list_curation 是 1.6.0 新增的第 17 个工具，紧跟在 rate_font 之后"
  );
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

test("rate_font: 正常路径 = 先探存在 → PUT 评分 → 回读 GET /curation 校验一致", async () => {
  const s = stubFetchByUrl((url, call) => {
    if (call.method === "GET" && url.includes("/fonts?family=")) {
      return json({ total: 2, faces: [{ family: "Inter" }] });
    }
    if (call.method === "PUT") return json({ ok: true, family: "Inter", stars: 5 });
    if (url.endsWith("/curation")) {
      return json({ ratings: { Inter: 5 }, favorites: ["Inter"], tags: {}, collections: {}, notes: {} });
    }
    return json({});
  });
  try {
    const out = await runTool("rate_font", { family: "Inter", stars: 5 });
    assert.equal(out.verified, true, "回读一致 → verified:true");
    assert.equal(out.ok, true);
    assert.equal(out.family, "Inter");
    assert.equal(out.stars, 5);
    assert.equal(out.warning, undefined, "一致时不该有 warning");
    assert.equal(s.calls.length, 3, "探存在 → 写评分 → 回读，共 3 个请求");
    assert.equal(s.calls[1].method, "PUT");
    assert.ok(s.calls[1].url.endsWith("/curation/rating"));
    assert.deepEqual(s.calls[1].body, { family: "Inter", stars: 5 });
    assert.equal(s.calls[2].method, "GET");
    assert.ok(s.calls[2].url.endsWith("/curation"), "写完必须回读 /curation");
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
  // 1.5.0 起同一次调用里还有 5 个 limit=1 的 coverage 请求，顺序桩会错位 → 按 url 路由
  const s = stubFetchByUrl((url) => {
    const u = new URL(url);
    const limit = Number(u.searchParams.get("limit"));
    const offset = Number(u.searchParams.get("offset") ?? "0");
    if (limit === 1) return json({ total: 2500, faces: [] });
    return json({ total: 2500, faces: offset === 0 ? page1 : page2 });
  });
  try {
    const out = await runTool("fonts_by_license", { license: "unknown" });
    assert.equal(out.truncated, false);
    assert.equal(out.pages, 2);
    assert.equal(out.totalFaces, 2500);
    assert.equal(out.scannedFaces, 2500);
    assert.equal(out.totalFamilies, 1000, "两页的字族要合并去重");
    assert.deepEqual(out.families.slice(0, 2), ["F0", "F1"]);
    const scanned = s.calls.filter((c) => c.url.includes("limit=2000"));
    assert.equal(scanned.length, 2);
    assert.ok(scanned[1].url.includes("offset=2000"));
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
    '    InstallLocation    REG_SZ    "C:\\Program Files\\FontManager"',
    "",
    "HKEY_LOCAL_MACHINE\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{E5}",
    "    DisplayName    REG_SZ    FontManager",
    "    InstallLocation    REG_SZ    D:\\Tools\\FontManager",
    "",
  ].join("\r\n");
  assert.deepEqual(
    parseInstallLocations(text),
    [
      "E:\\Users\\me\\Desktop\\FontManager",
      "C:\\Program Files\\FontManager",
      "D:\\Tools\\FontManager",
    ],
    "带引号与不带引号的 InstallLocation 都要去掉外层引号；只有 DisplayName 的干扰块和非 FontManager 的 InstallLocation 都不能要"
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

// ═══════════════════ 1.4.0：MCP 四条缺陷的回归（N1 / N2 / N3 / N4）═══════════════════
//
// 这四条都是「回退实现就变红」的钉法：
//   N1 严格布尔 confirm —— 回退成 parseBool 后 "true"/"yes"/1 会真的删目录，断言直接失败；
//   N2 stopped 标记 —— 回退到旧返回体后 out.stopped 变 undefined，且 note 不含「已先停用」；
//   N3 list_families 分页 —— 回退成透传后 families 是 4215 条、体积远超 12KB；
//   N4 bundled 守卫 —— 回退后内置插件的目录会被真删掉，existsSync 断言失败。

/** 造一棵「插件根/plugins/<id>」的临时目录，用来验证「到底删没删」。 */
function makePluginTree(id: string): { root: string; dir: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "zfm-uninstall-"));
  const dir = path.join(root, "plugins", id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "manifest.json"), "{}");
  return { root, dir };
}

/** 造一份「字族表」响应：形状与服务端 `GET /fonts/families` 一致（{families,total}）。 */
function familiesBody(names: string[]) {
  return { families: names, total: names.length };
}

test("N1. uninstall_plugin: confirm 只认严格布尔 true —— \"true\"/\"yes\"/1 一律拒且不发任何请求", async () => {
  const s = stubFetch([() => json({ plugins: [] })]);
  try {
    // 这五种过去都会被 parseBool 当成「同意」
    for (const bad of ["true", "yes", "1", "on", 1] as unknown[]) {
      await assert.rejects(
        () => runTool("uninstall_plugin", { id: "FM-X", confirm: bad as boolean }),
        (e: Error) => {
          assert.match(e.message, /confirm 只接受布尔 true/);
          assert.match(e.message, /什么都没删/);
          // 文案必须给下一步，而且要说清「只是想去掉插件」该怎么办
          assert.match(e.message, /set_plugin_enabled\{id,enabled:false\}/);
          return true;
        },
        `confirm=${JSON.stringify(bad)} 必须被拒`
      );
    }
    // 没传 / null / false 走的是另一句文案（要区分「没传」和「传了非布尔」）
    for (const empty of [undefined, null, false] as unknown[]) {
      await assert.rejects(
        () => runTool("uninstall_plugin", { id: "FM-X", confirm: empty as boolean }),
        (e: Error) => {
          assert.match(e.message, /confirm:true/);
          assert.match(e.message, /set_plugin_enabled\{id,enabled:false\}/);
          return true;
        }
      );
    }
    await assert.rejects(
      () => runTool("uninstall_plugin", { id: "FM-X" }),
      /没传 confirm/,
      "缺省要明说「没传」，不能和「传错了类型」混成一句"
    );
    assert.equal(s.calls.length, 0, "一个字都没删的路径上不该有 HTTP 请求");
  } finally {
    s.restore();
  }
});

test("N2a. uninstall_plugin: 插件当时在运行 → stopped:true、note 写明「已先停用再删除」", async () => {
  const { root, dir } = makePluginTree("FM-FAKE");
  const s = stubFetch([
    () => json({ plugins: [{ id: "FM-FAKE", name: "假插件", enabled: true, dir }] }),
    () => json({ ok: true, enabled: false }),
  ]);
  try {
    const out = await runTool("uninstall_plugin", { id: "FM-FAKE", confirm: true });
    assert.equal(out.ok, true);
    assert.equal(out.stopped, true, "stopped 必须出现在返回体里");
    assert.match(out.note, /已先停用/);
    assert.match(out.note, /停用/, "note 里要能被「/停用|stopped/」这类正则命中");
    assert.equal(s.calls.length, 2, "GET /plugins + POST /enable");
    assert.ok(
      s.calls[1].url.includes("/plugins/FM-FAKE/enable"),
      "删之前先停用（Windows 上文件被占用会整片删失败）"
    );
    assert.deepEqual(s.calls[1].body, { enabled: false });
    assert.equal(fs.existsSync(dir), false, "目录要真的被删掉");
  } finally {
    s.restore();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("N2b. uninstall_plugin: 插件本来没启用 → stopped:false、不多发一次 enable", async () => {
  const { root, dir } = makePluginTree("FM-IDLE");
  const s = stubFetch([
    () => json({ plugins: [{ id: "FM-IDLE", name: "闲插件", enabled: false, dir }] }),
  ]);
  try {
    const out = await runTool("uninstall_plugin", { id: "FM-IDLE", confirm: true });
    assert.equal(out.stopped, false, "没停用就别撒谎说停了");
    assert.match(out.note, /未启用/);
    assert.ok(!out.note.includes("已先停用"), "没停用时不该出现「已先停用」");
    assert.equal(s.calls.length, 1, "未启用就不该有 POST /enable");
    assert.ok(!s.calls.some((c) => c.url.includes("/enable")));
    assert.equal(fs.existsSync(dir), false);
  } finally {
    s.restore();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("N4. uninstall_plugin: bundled:true 的内置插件一律拒删（路径合法也不行、目录不动）", async () => {
  // 故意给一个**完全合法**的插件路径：证明拦住它的是 bundled 守卫，不是路径守卫
  const { root, dir } = makePluginTree("FM-BUILTIN");
  const s = stubFetch([
    () =>
      json({
        plugins: [{ id: "FM-BUILTIN", name: "内置插件", enabled: true, bundled: true, dir }],
      }),
  ]);
  try {
    await assert.rejects(
      () => runTool("uninstall_plugin", { id: "FM-BUILTIN", confirm: true }),
      (e: Error) => {
        assert.match(e.message, /拒删/);
        assert.match(e.message, /内置插件/);
        assert.match(e.message, /bundled/);
        // 文案必须可执行：内置插件只能停用
        assert.match(e.message, /set_plugin_enabled\{id,enabled:false\}/);
        return true;
      }
    );
    assert.equal(s.calls.length, 1, "只该有那一次 GET /plugins");
    assert.ok(
      !s.calls.some((c) => c.url.includes("/enable")),
      "拒删的内置插件不该被顺手停掉"
    );
    assert.equal(fs.existsSync(dir), true, "目录必须原封不动");
  } finally {
    s.restore();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("N3a. list_families: 默认只回 200 条并分页（整表 4215 条 / 88KB → 默认 ≤ 12KB）", async () => {
  // 按真机规模造：4215 个名字（真机整表约 88KB —— 服务端原始响应 87,959 字节，
  // MCP full:true 加上 total/full/note 与 pretty-print 后实测 88,202 B）
  const names = Array.from({ length: 4215 }, (_, i) => `FontFamily ${String(i).padStart(4, "0")}`);
  const raw = JSON.stringify(familiesBody(names), null, 2);
  assert.ok(Buffer.byteLength(raw) > 12 * 1024, "夹具本身要够大，否则这条断言没意义");

  const s = stubFetch([() => json(familiesBody(names))]);
  try {
    const out = await runTool("list_families", {});
    assert.ok(s.calls[0].url.includes("/fonts/families"));
    assert.equal(out.slim, true);
    assert.equal(out.total, 4215, "total 是命中总数，不是本页条数");
    assert.equal(out.families.length, MAX_LIST_LIMIT, "默认只回 200 条");
    assert.equal(out.hasMore, true);
    assert.equal(out.nextOffset, MAX_LIST_LIMIT);
    assert.match(out.note, /offset/, "note 要教怎么翻页");
    assert.match(out.note, /full:true/);
    assert.deepEqual(Object.keys(out).sort(), [
      "families",
      "hasMore",
      "nextOffset",
      "note",
      "slim",
      "total",
    ]);
    const bytes = Buffer.byteLength(JSON.stringify(out, null, 2));
    assert.ok(bytes <= 12 * 1024, `默认视图必须 ≤ 12KB，实际 ${bytes} 字节`);

    // 翻到最后一页：hasMore 归 false、nextOffset 不再出现、不会再教一次分页
    const tail = await runTool("list_families", { offset: 4200 });
    assert.equal(tail.families.length, 15);
    assert.equal(tail.hasMore, false);
    assert.equal(tail.nextOffset, undefined);
    assert.ok(!/要下一页/.test(tail.note));
  } finally {
    s.restore();
  }
});

test("N3b. list_families: query 大小写无关子串过滤，无命中 total=0 且不是错误", async () => {
  const names = ["Noto Sans SC", "思源黑体", "NOTO Serif", "Roboto", "Source Han Sans"];
  const s = stubFetch([() => json(familiesBody(names))]);
  try {
    const hit = await runTool("list_families", { query: "noto" });
    assert.equal(hit.total, 2, "「noto」要同时命中 Noto Sans SC / NOTO Serif");
    assert.deepEqual(hit.families, ["Noto Sans SC", "NOTO Serif"]);
    assert.match(hit.note, /noto/, "note 要说清是按什么过滤的");

    const zh = await runTool("list_families", { query: "思源" });
    assert.deepEqual(zh.families, ["思源黑体"], "中文子串也要能命中");

    // 无命中：空数组 + total=0，**不是**错误（runTool 不抛 = isError:false 那条路径）
    const none = await runTool("list_families", { query: "这个字族不存在" });
    assert.equal(none.total, 0);
    assert.deepEqual(none.families, []);
    assert.equal(none.hasMore, false);

    // 纯函数口径：非数组 / 空关键词都要稳
    assert.deepEqual(filterFamilies(undefined, "x"), []);
    assert.deepEqual(filterFamilies(names, "   "), names);
    assert.deepEqual(filterFamilies(names, "ROBOTO"), ["Roboto"]);
  } finally {
    s.restore();
  }
});

test("N3c. list_families: limit/offset 非法值在 MCP 层就拦下（服务端不会被问到）", async () => {
  const s = stubFetch([() => json(familiesBody(["A"]))]);
  try {
    // 三条文案都必须带「该怎么办」—— 只说「错在哪」时 Agent 只能把错念给用户听。
    await assert.rejects(
      () => runTool("list_families", { limit: "abc" }),
      (e: Error) => {
        assert.match(e.message, /整数/);
        assert.match(e.message, /例如 limit=50/, "非整数要教一个能照抄的写法");
        return true;
      }
    );
    await assert.rejects(
      () => runTool("list_families", { limit: 0 }),
      (e: Error) => {
        assert.match(e.message, />= 1|≥ 1/);
        assert.match(e.message, /offset 分页/, "limit 太小要教怎么翻页");
        return true;
      }
    );
    await assert.rejects(
      () => runTool("list_families", { limit: 201 }),
      /offset/,
      "超上限要顺手教分页"
    );
    await assert.rejects(
      () => runTool("list_families", { offset: -1 }),
      (e: Error) => {
        assert.match(e.message, /offset 必须 ≥ 0/);
        assert.match(e.message, /offset=200/, "负数要教「第 2 页怎么传」");
        return true;
      }
    );
    await assert.rejects(
      () => runTool("list_families", { query: "a", limit: 1.5 }),
      /整数/
    );
    // parseLimit / parseOffset 是 list_fonts 与 list_families 共用的：两边的下一步文案要一致
    await assert.rejects(() => runTool("list_fonts", { limit: 0 }), /offset 分页/);
    await assert.rejects(() => runTool("list_fonts", { limit: "abc" }), /例如 limit=50/);
    await assert.rejects(() => runTool("list_fonts", { offset: -1 }), /offset=200/);
    assert.equal(s.calls.length, 0, "参数没通过校验就不该发请求");
    assert.equal(MAX_LIST_LIMIT, 200);
  } finally {
    s.restore();
  }
});

test("N3d. list_families: full:true 回全集，并在 note 里说明体积代价", async () => {
  const names = Array.from({ length: 900 }, (_, i) => `F${i}`);
  const s = stubFetch([() => json(familiesBody(names))]);
  try {
    const out = await runTool("list_families", { full: true });
    assert.equal(out.full, true);
    assert.equal(out.total, 900);
    assert.equal(out.families.length, 900, "full:true 要跳过 200 条的分页限制");
    assert.match(out.note, /88KB|上下文/, "要提前告诉调用方体积代价");

    // full + query 同时用：先过滤再全量返回
    const filtered = await runTool("list_families", { full: true, query: "f89" });
    assert.equal(filtered.total, 11, "f89 / f890…f899 共 11 个");
    assert.equal(filtered.families.length, 11);
  } finally {
    s.restore();
  }
});

test("N3e. list_families 的 inputSchema 与工具数：四个新参数都在，工具数 17（1.6.0 加了 list_curation）", () => {
  assert.equal(toolNames().length, 17, "1.6.0 补了 list_curation（第 17 个）");
  const tool = TOOLS.find((t) => t.name === "list_families");
  assert.ok(tool, "list_families 必须还在");
  const props = Object.keys(tool.inputSchema.properties ?? {}).sort();
  assert.deepEqual(props, ["full", "limit", "offset", "query"]);
  // 描述里必须让 Agent 知道「默认不是全量」
  assert.match(tool.description, /200/);
  assert.match(tool.description, /query/);
  // uninstall_plugin 的 schema 也要把边界写清（否则 Agent 会传 "true" 字符串）
  const un = TOOLS.find((t) => t.name === "uninstall_plugin");
  assert.ok(un);
  assert.match(String(un.inputSchema.properties.confirm.description), /布尔 true/);
  assert.match(un.description, /bundled/);
});

// ═══════════ 1.5.0：license 白名单对齐服务端真值 + 插件「运行中安装」自动修复 ═══════════
//
// 这一组的共同点仍是「回退实现就变红」：
//   · license 白名单回退成 ["free","paid","timelimited","unknown"] → free 恒空、timelimited 不再报错；
//   · coverage 回退 → 返回体里整个字段消失；
//   · 合并分页回退 → list_fonts{license:"free"} 只发一次请求、total=0；
//   · 瘦身视图回退 → 只剩 9 个字段、没有 running；
//   · install 自动修复回退 → 第一次 os error 32 就把原始错误甩出来，请求序列对不上。

/**
 * 「服务端分类 → 字面」的桩：`limit=1` 的 coverage 请求与 `limit=2000` 的扫描分开答。
 * 夹具都是小数字，不依赖真机规模。
 */
function licenseRouter(
  totals: { faces: number; byClass: Record<string, number> },
  facesByClass: Record<string, Array<{ id: string; family: string }>>
) {
  return (url: string) => {
    const u = new URL(url);
    const license = u.searchParams.get("license") ?? "";
    const limit = Number(u.searchParams.get("limit") ?? "0");
    const offset = Number(u.searchParams.get("offset") ?? "0");
    if (limit === 1) {
      const total =
        license === "" ? totals.faces : (totals.byClass[license] ?? 0);
      return json({ total, faces: [] });
    }
    const all = facesByClass[license] ?? [];
    return json({
      total: totals.byClass[license] ?? all.length,
      offset,
      limit,
      faces: all.slice(offset, offset + limit),
    });
  };
}

test("P1-1a. fonts_by_license{license:'free'}：两类各扫一遍，totalFaces 相加、families 并集、breakdown 正确", async () => {
  const facesByClass = {
    free_commercial: [
      { id: "fc1", family: "A" },
      { id: "fc2", family: "A" },
      { id: "fc3", family: "B" },
    ],
    free_personal: [
      { id: "fp1", family: "B" },
      { id: "fp2", family: "C" },
    ],
  };
  const totals = {
    faces: 20,
    byClass: { free_commercial: 3, free_personal: 2, paid: 0, unknown: 15 },
  };
  const s = stubFetchByUrl(licenseRouter(totals, facesByClass));
  try {
    const out = await runTool("fonts_by_license", { license: "free" });
    assert.equal(out.totalFaces, 5, "两类的 total 相加");
    assert.equal(out.totalFamilies, 3);
    assert.deepEqual(out.families, ["A", "B", "C"], "families 是两类并集（B 重复只算一次）");
    assert.deepEqual(out.breakdown, { free_commercial: 3, free_personal: 2 });
    assert.equal(out.pages, 2, "每个分类各翻 1 页");
    assert.match(out.note, /聚合别名/);
    const scanned = s.calls.filter((c) => c.url.includes("limit=2000"));
    assert.equal(scanned.length, 2, "两个分类各扫一次");
    assert.ok(scanned.some((c) => c.url.includes("license=free_commercial")));
    assert.ok(scanned.some((c) => c.url.includes("license=free_personal")));
    assert.ok(
      !s.calls.some((c) => /license=free(&|$)/.test(c.url)),
      "free 是别名，绝不能直接透传给服务端（服务端没有这个分类，只会回 0）"
    );
  } finally {
    s.restore();
  }
});

test("P1-1b. timelimited 在发请求前就被拒绝，并指路 free（不再静默回 0）", async () => {
  const s = stubFetchByUrl(() => json({ total: 0, faces: [] }));
  try {
    await assert.rejects(
      () => runTool("fonts_by_license", { license: "timelimited" }),
      (e: Error) => {
        assert.match(e.message, /服务端没有这个分类/);
        assert.match(e.message, /license:"free"/);
        return true;
      }
    );
    await assert.rejects(
      () => runTool("list_fonts", { license: "timelimited" }),
      /服务端没有这个分类/
    );
    assert.equal(s.calls.length, 0, "白名单没通过就不该发任何请求");
  } finally {
    s.restore();
  }
});

test("P1-1c. fonts_by_license 的 coverage：classified + unclassified === faces，缺口要写进 note", async () => {
  const totals = {
    faces: 25,
    byClass: { free_commercial: 4, free_personal: 3, paid: 2, unknown: 11 },
  };
  const s = stubFetchByUrl(
    licenseRouter(totals, { unknown: [{ id: "u1", family: "U" }] })
  );
  try {
    const out = await runTool("fonts_by_license", { license: "unknown" });
    assert.deepEqual(out.coverage, { faces: 25, classified: 20, unclassified: 5 });
    assert.equal(out.coverage.classified + out.coverage.unclassified, out.coverage.faces);
    assert.match(out.note, /5 个字面未分类/);
    assert.match(out.note, /copyrightClass/);
    assert.match(out.note, /list_fonts\{query\}/, "要给出「怎么查到未分类的那些」的路子");
    const light = s.calls.filter((c) => c.url.includes("limit=1"));
    assert.equal(light.length, 5, "全库 + 四类，一共 5 个轻量请求（不拉全量）");
  } finally {
    s.restore();
  }
});

test("P1-1d. coverage 在 free 别名下照样给（两类的总数 + 未分类缺口）", async () => {
  // 夹具照真机比例缩一点：真值是 957/184/38/5391，另有 325 面未分类。
  // 这里只保证 faces = classified + unclassified（缺口不许算成负数）。
  const totals = {
    faces: 1295,
    byClass: { free_commercial: 957, free_personal: 184, paid: 38, unknown: 91 },
  };
  const classified = 957 + 184 + 38 + 91;
  const s = stubFetchByUrl(
    licenseRouter(totals, {
      free_commercial: [{ id: "fc1", family: "Inter" }],
      free_personal: [{ id: "fp1", family: "Lora" }],
    })
  );
  try {
    const out = await runTool("fonts_by_license", { license: "free" });
    assert.equal(out.totalFaces, 1141, "957 + 184");
    assert.deepEqual(out.coverage, {
      faces: 1295,
      classified,
      unclassified: 1295 - classified,
    });
    assert.equal(out.coverage.classified + out.coverage.unclassified, out.coverage.faces);
    assert.match(out.note, /未分类/);
  } finally {
    s.restore();
  }
});

test("P1-1e. list_fonts{license:'free'} 合并分页：第 2 页接着第 1 页、无重复、total 是两类之和", async () => {
  const facesByClass = {
    free_commercial: [
      { id: "fc1", family: "A", style: "Regular", active: true },
      { id: "fc2", family: "B", style: "Regular", active: false },
      { id: "fc3", family: "C", style: "Regular", active: false },
    ],
    free_personal: [
      { id: "fp1", family: "C", style: "Italic", active: false },
      { id: "fp2", family: "D", style: "Regular", active: false },
      { id: "fp3", family: "E", style: "Regular", active: false },
    ],
  };
  const totals = {
    faces: 6,
    byClass: { free_commercial: 3, free_personal: 3, paid: 0, unknown: 0 },
  };
  const s = stubFetchByUrl(licenseRouter(totals, facesByClass));
  try {
    const p1 = await runTool("list_fonts", { license: "free", limit: 4 });
    assert.equal(p1.total, 6, "total 是两类之和（不是单类）");
    assert.deepEqual(
      p1.faces.map((f: { id: string }) => f.id),
      ["fc1", "fc2", "fc3", "fp1"],
      "第 1 页 = 先 free_commercial 再 free_personal"
    );
    assert.equal(p1.hasMore, true);
    assert.equal(p1.nextOffset, 4);
    assert.equal(p1.merged, true);
    assert.equal(p1.slim, true, "默认仍然是瘦身视图");
    assert.deepEqual(p1.breakdown, { free_commercial: 3, free_personal: 3 });
    assert.match(p1.note, /聚合别名/);

    const p2 = await runTool("list_fonts", { license: "free", limit: 4, offset: 4 });
    assert.deepEqual(
      p2.faces.map((f: { id: string }) => f.id),
      ["fp2", "fp3"],
      "第 2 页接着第 1 页，不重头开始"
    );
    assert.equal(p2.hasMore, undefined, "到底了就不标 hasMore（与 list_fonts 同口径）");
    assert.equal(p2.nextOffset, undefined);
    const ids = [...p1.faces, ...p2.faces].map((f: { id: string }) => f.id);
    assert.equal(new Set(ids).size, ids.length, "两页之间不能有重复字面");

    // query / family 也要透传到两次分类扫描（否则 license:"free" + query 会静默丢过滤）
    s.calls.length = 0;
    await runTool("list_fonts", { license: "free", query: "Noto", limit: 2 });
    assert.equal(s.calls.length, 2);
    assert.ok(
      s.calls.every((c) => c.url.includes("q=Noto")),
      `两次分类扫描都要带上 query：${s.calls.map((c) => c.url).join(" | ")}`
    );
  } finally {
    s.restore();
  }
});

test("B3. list_plugins 瘦身视图变 10 个字段（含 running）：enabled 与进程是否活着是两件事", async () => {
  const s = stubFetchByUrl(() =>
    json({
      total: 1,
      plugins: [
        {
          id: "FM-ADOBE-FONT",
          name: "Adobe 套字器",
          version: "0.4.0",
          enabled: true,
          running: true,
          bundled: false,
          interpreter: "node",
          error: null,
          dir: "E:\\App\\FontManager\\plugins\\FM-ADOBE-FONT__helloooooseff",
          menus: [{ on: "family", title: "应用到 Photoshop" }],
          description: "上千字的描述",
        },
      ],
    })
  );
  try {
    const out = await runTool("list_plugins", {});
    assert.deepEqual(Object.keys(out.plugins[0]).sort(), [
      "bundled",
      "dir",
      "enabled",
      "error",
      "id",
      "interpreter",
      "menus",
      "name",
      "running",
      "version",
    ]);
    assert.equal(out.plugins[0].running, true, "running 必须在瘦身视图里");
    assert.equal(out.plugins[0].description, undefined, "描述仍然不该默认出现");
    assert.match(out.note, /running/);
    assert.match(out.note, /两个是两件事/);
  } finally {
    s.restore();
  }
});

/** 造一个真的存在的 zip（parseZipPath 会 statSync，路径不存在就报错）。 */
function makeTempZip(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zfm-plugin-zip-"));
  const file = path.join(dir, "FM-FAKE.zip");
  fs.writeFileSync(file, "PK\u0005\u0006");
  return file;
}

/** 实测那条报错的原话形状：路径 + 文件 + 占用 + os error 32。 */
const FAKE_PLUGIN_DIR = "E:\\App\\FontManager\\plugins\\FM-FAKE";
const lockMessage = (file = "adobe-font.exe") =>
  `写 ${FAKE_PLUGIN_DIR}\\${file} 失败：另一个程序正在使用此文件，进程无法访问。 (os error 32)`;
const fakePlugin = (over: Record<string, unknown> = {}) => ({
  id: "FM-FAKE",
  name: "假插件",
  version: "0.4.0",
  enabled: true,
  running: true,
  dir: FAKE_PLUGIN_DIR,
  ...over,
});

test("P1-2a. install_plugin：插件在跑 → 自动停用 → 轮询 running=false → 重试一次 → 恢复启用", async () => {
  const zip = makeTempZip();
  const s = stubFetch([
    () => json({ error: lockMessage() }, 400), // ① 首次安装失败（os error 32）
    () => json({ plugins: [fakePlugin()] }), // ② GET /plugins 找到它
    () => json({ ok: true, enabled: false }), // ③ 停用
    () => json({ plugins: [fakePlugin({ enabled: false, running: false })] }), // ④ 轮询：退了
    () => json({ ok: true, id: "FM-FAKE", name: "假插件", version: "0.4.1", restarted: false }), // ⑤ 重试
    () => json({ ok: true, enabled: true }), // ⑥ 恢复启用
    () => json({ plugins: [fakePlugin({ version: "0.4.1" })] }), // ⑦ 复核
  ]);
  try {
    const out = await runTool("install_plugin", { path: zip });
    assert.equal(out.retried, true);
    assert.equal(out.stoppedForInstall, true);
    assert.equal(out.restarted, true);
    assert.equal(out.verified, true);
    assert.equal(out.enabled, true);
    assert.equal(out.running, true);
    assert.equal(out.version, "0.4.1");
    assert.equal(out.warning, undefined, "版本对得上就不该吓人");
    assert.match(out.note, /停用/);
    assert.deepEqual(
      s.calls.map((c) => `${c.method} ${new URL(c.url).pathname}`),
      [
        "POST /api/v1/plugins/install",
        "GET /api/v1/plugins",
        "POST /api/v1/plugins/FM-FAKE/enable",
        "GET /api/v1/plugins",
        "POST /api/v1/plugins/install",
        "POST /api/v1/plugins/FM-FAKE/enable",
        "GET /api/v1/plugins",
      ],
      "顺序：装 → 查 → 停 → 轮询 → 重装 → 恢复 → 复核"
    );
    assert.deepEqual(s.calls[2].body, { enabled: false });
    assert.deepEqual(s.calls[5].body, { enabled: true });
    assert.equal(
      s.calls.filter((c) => c.url.includes("/plugins/install")).length,
      2,
      "安装只重试一次"
    );
  } finally {
    s.restore();
  }
});

test("P1-2b. install_plugin：取不到插件目录 → 不做自动修复，但文案要点明「多半是插件正在运行」", async () => {
  const zip = makeTempZip();
  const s = stubFetch([
    () => json({ error: "写 adobe-font.exe 失败：另一个程序正在使用此文件 (os error 32)" }, 400),
  ]);
  try {
    await assert.rejects(
      () => runTool("install_plugin", { path: zip }),
      (e: Error) => {
        assert.match(e.message, /多半是插件正在运行/, "不能只把 os error 32 甩出去");
        assert.match(e.message, /set_plugin_enabled\{id:/, "要给下一步");
        assert.match(e.message, /plugin\.json/, "要说清半更新风险");
        assert.match(e.message, /备份还原/);
        return true;
      }
    );
    assert.equal(s.calls.length, 1, "取不到目录就不该去停别的插件");
  } finally {
    s.restore();
  }
});

test("P1-2c. install_plugin：停用后重试仍失败 → 错误含三件事，且只重试一次", async () => {
  const zip = makeTempZip();
  const s = stubFetch([
    () => json({ error: lockMessage() }, 400),
    () => json({ plugins: [fakePlugin()] }),
    () => json({ ok: true, enabled: false }),
    () => json({ plugins: [fakePlugin({ enabled: false, running: false })] }),
    () => json({ error: lockMessage("adobe-font.exe") }, 400),
  ]);
  try {
    await assert.rejects(
      () => runTool("install_plugin", { path: zip }),
      (e: Error) => {
        assert.match(e.message, /插件当时正在运行/, "① 说清原因");
        assert.match(e.message, /set_plugin_enabled\{id:"FM-FAKE",enabled:false\}/, "② 给下一步");
        assert.match(e.message, /plugin\.json/, "③ 警告半更新");
        assert.match(e.message, /覆盖成新版本/);
        assert.match(e.message, /从备份还原/);
        assert.match(e.message, /停用状态/, "要交代它现在是停用的");
        return true;
      }
    );
    assert.equal(
      s.calls.filter((c) => c.url.includes("/plugins/install")).length,
      2,
      "安装总共只发两次（首发 + 重试一次）"
    );
  } finally {
    s.restore();
  }
});

test("B7a. install_plugin：装完按 GET /plugins 的**真值**给 hint（复核到 enabled:true 就不再劝「未启用」）", async () => {
  const zip = makeTempZip();
  const s = stubFetch([
    () => json({ ok: true, id: "FM-FAKE", name: "假插件", version: "0.4.1", restarted: true }),
    () => json({ plugins: [fakePlugin({ version: "0.4.1" })] }),
  ]);
  try {
    const out = await runTool("install_plugin", { path: zip });
    assert.equal(out.verified, true);
    assert.equal(out.enabled, true);
    assert.equal(out.running, true);
    assert.equal(out.version, "0.4.1");
    assert.ok(
      !String(out.hint ?? "").includes("未启用"),
      `插件其实是启用的，不能再劝「未启用」：${out.hint}`
    );
    assert.equal(s.calls.length, 2, "install + 复核用的 GET /plugins");
    assert.ok(s.calls[1].url.endsWith("/plugins"));
  } finally {
    s.restore();
  }
});

test("B7b. install_plugin：复核到 enabled:false → hint 教怎么启用；版本不一致 → warning 指半更新", async () => {
  const zip = makeTempZip();
  const s = stubFetch([
    () => json({ ok: true, id: "FM-FAKE", name: "假插件", version: "0.4.1", restarted: false }),
    // 复核到的仍是旧版本、且没启用：典型的「manifest 新、二进制旧」
    () => json({ plugins: [fakePlugin({ version: "0.4.0", enabled: false, running: false })] }),
  ]);
  try {
    const out = await runTool("install_plugin", { path: zip });
    assert.equal(out.verified, true);
    assert.equal(out.enabled, false);
    assert.match(out.hint, /未启用/);
    assert.match(out.hint, /set_plugin_enabled\{id:"FM-FAKE",enabled:true\}/);
    assert.match(out.warning, /0\.4\.1/);
    assert.match(out.warning, /0\.4\.0/);
    assert.match(out.warning, /旧的二进制|新文件没写进去/);
    assert.equal(out.version, "0.4.0", "version 要取复核到的真值");
  } finally {
    s.restore();
  }
});

test("P1-2d. 纯函数口径：isFileLockError / extractPluginDir / findPluginInList", () => {
  // 实测四条占用特征都要认
  for (const msg of [
    lockMessage(),
    "另一种写法：另一个程序正在使用此文件",
    "The process cannot access the file because it is being used by another process.",
    "EBUSY: resource busy",
    "EPERM: operation not permitted",
  ]) {
    assert.equal(isFileLockError(msg), true, msg);
  }
  for (const msg of ["签名校验失败", "插件包不存在", ""]) {
    assert.equal(isFileLockError(msg), false, msg);
  }
  assert.equal(isFileLockError(undefined), false);

  // 只取 plugins 后的一层（服务端报错给的是文件全路径，dir 给的是插件目录）
  assert.equal(extractPluginDir(lockMessage()), FAKE_PLUGIN_DIR);
  assert.equal(extractPluginDir("插件包不存在：D:\\x\\FM.zip"), "", "没有 plugins 段就取不到");
  assert.equal(extractPluginDir(""), "");

  // dir 匹配大小写/尾斜杠不敏感（Windows）
  const list = [{ id: "FM-FAKE", dir: FAKE_PLUGIN_DIR + "\\" }];
  assert.deepEqual(findPluginInList(list, { dir: "e:/app/fontmanager/plugins/fm-fake" }), list[0]);
  assert.deepEqual(findPluginInList(list, { id: "FM-FAKE" }), list[0]);
  assert.equal(findPluginInList(list, { id: "FM-OTHER", dir: "E:\\nope" }), null);
  assert.equal(findPluginInList(undefined, { id: "FM-FAKE" }), null);
});

test("P1-2e. install_plugin：停用后进程一直不退（running 恒 true）→ 约 3 秒后给超时文案，且**不再重试安装**", async () => {
  // 为什么这条之前没人写：它要真等 9×300ms ≈ 2.7s，工程师当时嫌慢跳过了。
  // 于是「停用后永远不退」这条分支从上线起**从没红过** —— 而它恰恰是「再覆盖一次
  // 只会把半更新搞得更乱」的闸门：一旦这里判断错了（比如把 timeout 当 stopped），
  // 就会在进程还活着的时候重试安装，回到原始 os error 32 + 半更新。
  const zip = makeTempZip();
  const s = stubFetch([
    () => json({ error: lockMessage() }, 400), // ① 首次安装失败（os error 32）
    () => json({ plugins: [fakePlugin()] }), // ② GET /plugins 找到它
    () => json({ ok: true, enabled: false }), // ③ 停用
    // ④～⑬ 轮询 10 次：running 一直是 true（stubFetch 耗尽后重复最后一个 handler）
    () => json({ plugins: [fakePlugin({ enabled: false, running: true })] }),
  ]);
  const startedAt = Date.now();
  try {
    await assert.rejects(
      () => runTool("install_plugin", { path: zip }),
      (e: Error) => {
        assert.match(e.message, /running 仍是 true/, "要说清「它就是没退」");
        assert.match(e.message, /10 次/, "要报轮询了多少次，否则用户无从判断等了多久");
        assert.match(e.message, /没有\*{0,2}再重试安装/, "要明确「没有撞第二次」");
        assert.match(
          e.message,
          /set_plugin_enabled\{id:"FM-FAKE",enabled:true\}/,
          "它现在停在 enabled:false，必须给恢复开关"
        );
        assert.match(e.message, /plugin\.json/, "半更新警告不能因为超时就丢");
        return true;
      }
    );
    const elapsed = Date.now() - startedAt;
    assert.ok(elapsed >= 2500, `轮询得等够（9×300ms≈2.7s），实测只用了 ${elapsed}ms`);
    assert.equal(
      s.calls.filter((c) => c.url.includes("/plugins/install")).length,
      1,
      "超时后**不能**重试安装"
    );
    assert.equal(
      s.calls.filter((c) => c.url.endsWith("/plugins")).length,
      11,
      "GET /plugins 应 1 次定位 + 10 次轮询"
    );
  } finally {
    s.restore();
  }
});

// ───────────── 主理人追加要求（2026-11-30，QA P3-1）：漏报 running 不许当「已停」─────────────
//
// 这一组钉的是「代码没照自己的注释写」：`pollPluginSettled` 的注释写 `running === false`，
// 实现却是 `running !== true` —— 于是服务端**没返回 running 字段**时第 1 次轮询就判「已停」，
// 立刻重试安装。那正是这道闸门要防的场景：进程可能还活着 → 覆盖 exe → 又是一次
// os error 32 + 半更新。现网 2.8.7 的 GET /plugins 必带 running，所以不发作，但判定不能靠这个巧合。

test("P3-1. install_plugin：GET /plugins 漏报 running → 不许判「已停」、不重试安装，最终给「无法确认」文案", async () => {
  const zip = makeTempZip();
  const s = stubFetch([
    () => json({ error: lockMessage() }, 400), // ① 首次安装失败（os error 32）
    () => json({ plugins: [fakePlugin()] }), // ② 定位：当时 running 是 true
    () => json({ ok: true, enabled: false }), // ③ 停用
    // ④～⑬ 轮询 10 次：服务端**不返回 running 字段**（JSON 里没有这个键）
    () => json({ plugins: [fakePlugin({ enabled: false, running: undefined })] }),
  ]);
  const startedAt = Date.now();
  try {
    await assert.rejects(
      () => runTool("install_plugin", { path: zip }),
      (e: Error) => {
        assert.match(e.message, /没返回 running/, "要说清「服务端没给 running」，而不是「还在跑」");
        assert.match(e.message, /无法确认/, "要说清这是无法确认，不是确认在跑");
        assert.ok(
          !/running 仍是 true/.test(e.message),
          `漏报 running 不能套用「仍在跑」的文案：${e.message}`
        );
        assert.match(e.message, /没有\*{0,2}再重试安装/, "无法确认时更不能撞第二次");
        assert.match(
          e.message,
          /set_plugin_enabled\{id:"FM-FAKE",enabled:true\}/,
          "它现在停在 enabled:false，必须给恢复开关"
        );
        assert.match(e.message, /plugin\.json/, "半更新警告不能因为超时就丢");
        return true;
      }
    );
    const elapsed = Date.now() - startedAt;
    assert.ok(elapsed >= 2500, `漏报时要继续轮询到 timeout（9×300ms≈2.7s），实测 ${elapsed}ms`);
    assert.equal(
      s.calls.filter((c) => c.url.includes("/plugins/install")).length,
      1,
      "`running` 缺失＝未确认，绝不能当「已停」去重试安装"
    );
    assert.equal(
      s.calls.filter((c) => c.url.endsWith("/plugins")).length,
      11,
      "GET /plugins 应 1 次定位 + 10 次轮询（不许第 1 次就收工）"
    );
    assert.ok(
      !s.calls.some((c) => c.body && (c.body as { enabled?: unknown }).enabled === true),
      "超时路径不去恢复启用（进程状态不明时重启用只会更乱）"
    );
  } finally {
    s.restore();
  }
});

test("P3-2. install_plugin 复核：服务端没给 running → running:null + 「无法确认」hint（不许断言「进程没在跑」）", async () => {
  const zip = makeTempZip();
  const s = stubFetch([
    () => json({ ok: true, id: "FM-FAKE", name: "假插件", version: "0.4.1", restarted: false }),
    // 复核：插件已启用，但服务端这次没返回 running 字段
    () => json({ plugins: [fakePlugin({ version: "0.4.1", running: undefined })] }),
  ]);
  try {
    const out = await runTool("install_plugin", { path: zip });
    assert.equal(out.verified, true);
    assert.equal(out.enabled, true);
    assert.equal(out.running, null, "没报就是 null —— 不能替服务端说成 false");
    assert.equal(out.runningKnown, false);
    assert.match(out.hint, /没返回 running|无法确认/, `hint 要说清无法确认：${out.hint}`);
    assert.ok(
      !/没在跑|running:false/.test(String(out.hint)),
      `「没给」不能说成「没在跑」：${out.hint}`
    );
    assert.equal(out.warning, undefined, "版本对得上就不该吓人");
    assert.equal(s.calls.length, 2, "install + 复核用的 GET /plugins");
  } finally {
    s.restore();
  }
});

// ═══════════ 1.6.0：16 工具全量矩阵暴露的 D1–D8（回读 / 预检 / 点名）═══════════
//
// 这一组的共同点：**主操作成功、返回体却看不出实际发生了什么**。
// 每条都在「把实现退回 1.5.0」时变红：
//   · D4 回退 → 错误里只有服务端那句「没有名为 X 的快照」，没有现有哪些；
//   · D5 回退 → 没有 list_curation、rate_font 写完不回读（calls 只有 2 个）；
//   · D6 回退 → 只有 skippedSystem 计数，没有 skippedFamilies；
//   · D7 回退 → 没有 overwritten 字段（同名覆盖完全静默）；
//   · D8 回退 → 启一个已启用的字族也发 POST，且返回体没有 changed；
//   · D1/D2/D3 回退 → 描述里是旧形状 / 没写宽容布尔与数字字符串。

/** `/fonts?family=X` 的预检响应（字面只有 id/family/active/deactivatable 这几个关键字段）。 */
function fontProbe(
  faces: Array<{ family: string; active?: boolean; deactivatable?: boolean }>
) {
  return json({ total: faces.length, offset: 0, limit: 200, faces });
}

/** 两个真实快照名（本机实测：fthth 1220 条 / 852 4 条），D4 的断言要看到它们。 */
function snapshotsBody() {
  return json({
    snapshots: [
      { name: "fthth", createdAt: 1795159878349, entries: new Array(1220).fill({ family: "F" }) },
      { name: "852", createdAt: 1796022210849, entries: new Array(4).fill({ family: "G" }) },
    ],
  });
}

test("D4a. delete_snapshot{不存在}：错误里列出 fthth / 852 与「共 2 份」，并指路 list_snapshots", async () => {
  const s = stubFetchByUrl((_url, call) =>
    call.method === "DELETE"
      ? {
          status: 400,
          body: JSON.stringify({ error: "没有名为「qa-no-such-snapshot-xyz」的快照" }),
        }
      : snapshotsBody()
  );
  try {
    await assert.rejects(
      () => runTool("delete_snapshot", { name: "qa-no-such-snapshot-xyz" }),
      (e: Error) => {
        assert.match(e.message, /没有名为「qa-no-such-snapshot-xyz」的快照/);
        assert.match(e.message, /什么都没删/, "要说清什么都没发生");
        assert.match(e.message, /fthth/, "现有快照要**点名**");
        assert.match(e.message, /852/);
        assert.match(e.message, /共 2 份/, "要给出总数");
        assert.match(e.message, /list_snapshots/, "要给下一步");
        return true;
      }
    );
    assert.equal(s.calls.length, 2, "DELETE 失败后要再读一遍名单");
    assert.equal(s.calls[1].method, "GET");
    assert.ok(s.calls[1].url.endsWith("/snapshots"));
  } finally {
    s.restore();
  }
});

test("D4b. apply_snapshot{不存在}：同样列出名单，且直说「什么都没改」", async () => {
  const s = stubFetchByUrl((_url, call) =>
    call.method === "POST"
      ? {
          status: 400,
          body: JSON.stringify({ error: "没有名为「写错的名字」的快照" }),
        }
      : snapshotsBody()
  );
  try {
    await assert.rejects(
      () => runTool("apply_snapshot", { name: "写错的名字" }),
      (e: Error) => {
        assert.match(e.message, /没有名为「写错的名字」的快照/);
        assert.match(e.message, /什么都没改/);
        assert.match(e.message, /fthth/);
        assert.match(e.message, /共 2 份/);
        return true;
      }
    );
    assert.equal(s.calls.length, 2, "apply 失败后要再读一遍名单");
  } finally {
    s.restore();
  }
});

test("D4c. 快照存在但写入因别的原因失败 → 原样抛出（不许把原因说成「不存在」）", async () => {
  const s = stubFetchByUrl((_url, call) =>
    call.method === "DELETE"
      ? { status: 500, body: JSON.stringify({ error: "磁盘忙" }) }
      : snapshotsBody()
  );
  try {
    await assert.rejects(
      () => runTool("delete_snapshot", { name: "852" }),
      (e: Error) => {
        assert.match(e.message, /磁盘忙/, "原始原因要保留");
        assert.ok(!/没有名为/.test(e.message), "名字在名单里，不能说它不存在");
        return true;
      }
    );
  } finally {
    s.restore();
  }
});

test("D5a. list_curation 默认瘦身：五个计数 + ratings + favorites，**不含 tags/collections/notes 明细**", async () => {
  const s = stubFetchByUrl(() =>
    json({
      tags: { Inter: ["无衬线"], Lora: ["衬线"] },
      collections: { 常用: ["Inter", "Lora"], 待审: ["852"] },
      favorites: ["Inter", "Lora", "Source Han Sans"],
      ratings: { Inter: 5, Lora: 3 },
      // notes 是原始响应里最大的一块（真机 1992 个键 / 整份 465KB），默认绝不能搬
      notes: { Inter: "主标题用" },
    })
  );
  try {
    const out = await runTool("list_curation", {});
    assert.equal(out.slim, true);
    assert.deepEqual(out.counts, {
      ratings: 2,
      favorites: 3,
      tags: 2,
      collections: 2,
      notes: 1,
    }, "counts 五个键都要有（notes 是体积大头，必须计数但不搬明细）");
    assert.deepEqual(out.ratings, { Inter: 5, Lora: 3 }, "ratings 原样给（很小）");
    assert.deepEqual(out.favorites, ["Inter", "Lora", "Source Han Sans"]);
    assert.equal(out.tags, undefined, "默认不搬 tags");
    assert.equal(out.collections, undefined, "默认不搬 collections");
    assert.equal(out.notes, undefined, "默认**绝不能**搬 notes（真机 1992 键 / 465KB）");
    assert.match(out.note, /full:true/);
    assert.match(out.note, /465KB/, "要告诉调用方整份有多大");
    // 默认视图必须真的小：本夹具比真机小得多，但结构体积应该是个位数 KB
    assert.ok(
      Buffer.byteLength(JSON.stringify(out), "utf8") < 2048,
      `默认视图要 ≤ 2KB，实测 ${Buffer.byteLength(JSON.stringify(out), "utf8")} B`
    );
    assert.equal(s.calls.length, 1);
    assert.ok(s.calls[0].url.endsWith("/curation"), "只读 GET /curation");
  } finally {
    s.restore();
  }
});

test("D5b. list_curation full:true 原样返回整个对象，并写明「约 465KB、主要是 notes」", async () => {
  const body = {
    tags: { Inter: ["无衬线"] },
    collections: { 常用: ["Inter"] },
    favorites: ["Inter"],
    ratings: { Inter: 4 },
    notes: { Inter: "备注", Lora: "另一条" },
  };
  const s = stubFetchByUrl(() => json(body));
  try {
    const out = await runTool("list_curation", { full: true });
    assert.equal(out.full, true);
    assert.deepEqual(out.tags, body.tags, "full:true 要原样给 tags");
    assert.deepEqual(out.collections, body.collections);
    assert.deepEqual(out.notes, body.notes, "full:true 才给 notes 明细");
    assert.deepEqual(out.ratings, body.ratings);
    assert.match(out.note, /465KB/, "要把体积代价写进 note");
    assert.match(out.note, /notes/, "要点明体积主要是 notes");
    assert.equal(out.slim, undefined, "full 视图不是瘦身视图");
  } finally {
    s.restore();
  }
});

test("D5c. rate_font 回读不一致 → verified:false + warning 同时给出实际值与期望值", async () => {
  const s = stubFetchByUrl((url, call) => {
    if (call.method === "GET" && url.includes("/fonts?family=")) {
      return json({ total: 1, faces: [{ family: "Inter" }] });
    }
    if (call.method === "PUT") return json({ ok: true, family: "Inter", stars: 5 });
    return json({ ratings: { Inter: 3 }, favorites: [], tags: {}, collections: {}, notes: {} });
  });
  try {
    const out = await runTool("rate_font", { family: "Inter", stars: 5 });
    assert.equal(out.verified, false);
    assert.match(String(out.warning), /3/, "实际值 3 要露出来");
    assert.match(String(out.warning), /5/, "期望值 5 要露出来");
    assert.match(String(out.warning), /不一致/);
    assert.match(String(out.warning), /list_curation|再看一次/, "要给下一步");
  } finally {
    s.restore();
  }
});

test("D5d. rate_font stars:0 且回读里那个键已消失 → verified:true（清干净了）", async () => {
  const s = stubFetchByUrl((url, call) => {
    if (call.method === "GET" && url.includes("/fonts?family=")) {
      return json({ total: 1, faces: [{ family: "Inter" }] });
    }
    if (call.method === "PUT") return json({ ok: true, family: "Inter", stars: 0 });
    return json({ ratings: {}, favorites: ["Inter"], tags: {}, collections: {}, notes: {} });
  });
  try {
    const out = await runTool("rate_font", { family: "Inter", stars: 0 });
    assert.equal(out.verified, true);
    assert.match(String(out.note), /收藏/, "要提醒「清评分不撤收藏」");
    assert.equal(out.warning, undefined);
  } finally {
    s.restore();
  }
});

test("D5e. rate_font 回读失败只降级：不报写入失败，verified:false + note 说清", async () => {
  const s = stubFetchByUrl((url, call) => {
    if (call.method === "GET" && url.includes("/fonts?family=")) {
      return json({ total: 1, faces: [{ family: "Inter" }] });
    }
    if (call.method === "PUT") return json({ ok: true, family: "Inter", stars: 4 });
    return { status: 500, body: JSON.stringify({ error: "整理数据坏了" }) };
  });
  try {
    const out = await runTool("rate_font", { family: "Inter", stars: 4 });
    assert.equal(out.ok, true, "PUT 已经 200 了，不能因为回读失败说没写成");
    assert.equal(out.verified, false);
    assert.match(String(out.note), /写入请求已成功/, "要说清写入是成功的");
    assert.match(String(out.note), /回读/, "要说清失败的是回读");
    assert.equal(out.warning, undefined, "回读失败不等于不一致，别用 warning 吓人");
  } finally {
    s.restore();
  }
});

test("D6a. deactivate_fonts 点名被跳过的系统字体（不再只有一个 skippedSystem 计数）", async () => {
  // 一个系统字体 + 一个库内字体：库内那个真的停了（faces:1），系统那个被跳过
  const s = stubFetchByUrl((url, call) => {
    if (call.method === "POST") {
      return json({ ok: true, active: false, faces: 1, skippedSystem: 1 });
    }
    const family = new URL(url).searchParams.get("family") ?? "";
    return family === "Bradley Hand ITC"
      ? fontProbe([{ family, active: true, deactivatable: false }])
      : fontProbe([{ family, active: true, deactivatable: true }]);
  });
  try {
    const out = await runTool("deactivate_fonts", {
      families: ["Bradley Hand ITC", "_evol"],
    });
    assert.deepEqual(out.skippedFamilies, ["Bradley Hand ITC"], "要**点名**，不是只给计数");
    assert.equal(out.changed, true, "库内那个真的有字面被改动 → changed:true");
    assert.equal(out.skippedSystem, 1, "原字段要保留");
    assert.match(String(out.note), /系统字体/);
    assert.match(String(out.note), /Bradley Hand ITC/);
    assert.ok(!/对不上/.test(String(out.note)), "预检 1 面 vs 服务端 1 面自洽，不该报警");
    assert.equal(s.calls.filter((c) => c.method === "POST").length, 1, "没全部停用 → 要真发请求");
  } finally {
    s.restore();
  }
});

test("D6b. 预检失败只降级：照样发停用请求，note 说清「无法点名」", async () => {
  const s = stubFetchByUrl((_url, call) =>
    call.method === "POST"
      ? json({ ok: true, active: false, faces: 3, skippedSystem: 0 })
      : { status: 500, body: JSON.stringify({ error: "字体库忙" }) }
  );
  try {
    const out = await runTool("deactivate_fonts", { families: ["Inter"] });
    assert.equal(out.ok, true, "预检失败不能连累主操作");
    assert.equal(out.changed, true);
    assert.match(String(out.note), /预检失败，无法点名被跳过的字族/);
    assert.ok(!("skippedFamilies" in out), "预检没跑成就不该编一个空名单");
    assert.equal(s.calls.filter((c) => c.method === "POST").length, 1);
  } finally {
    s.restore();
  }
});

test("D7a. take_snapshot 覆盖同名 → overwritten:true + 旧条目数 / 旧建立时间 + 提醒换名字", async () => {
  const old = { name: "全量", createdAt: 1795159878349, entries: new Array(3).fill({ family: "F" }) };
  const made = { name: "全量", createdAt: 1796022210849, entries: new Array(4).fill({ family: "F" }) };
  const s = stubFetchByUrl((_url, call) =>
    call.method === "POST"
      ? json({ ok: true, snapshots: [made] })
      : json({ snapshots: [old] })
  );
  try {
    const out = await runTool("take_snapshot", { name: "全量" });
    assert.equal(out.overwritten, true);
    assert.equal(out.previousEntries, 3, "原快照的条目数");
    assert.equal(out.previousCreatedAt, 1795159878349, "原快照的建立时间");
    assert.equal(out.entries, 4, "这次新建的条目数仍照旧给");
    assert.match(out.note, /覆盖/, "要说清覆盖了同名快照");
    assert.match(out.note, /换个名字/, "要给下一步");
    assert.equal(s.calls.length, 2, "建之前先查一次同名");
    assert.equal(s.calls[0].method, "GET");
  } finally {
    s.restore();
  }
});

test("D7b. take_snapshot 没有同名 → overwritten:false（字段恒在），不提覆盖", async () => {
  const made = { name: "新的", createdAt: 1796022210849, entries: [{ family: "F" }] };
  const s = stubFetchByUrl((_url, call) =>
    call.method === "POST" ? json({ ok: true, snapshots: [made] }) : json({ snapshots: [] })
  );
  try {
    const out = await runTool("take_snapshot", { name: "新的" });
    assert.equal(out.overwritten, false, "恒为布尔，不能用 undefined");
    assert.equal(out.previousEntries, undefined);
    assert.equal(out.previousCreatedAt, undefined);
    assert.ok(!/覆盖/.test(String(out.note)), "没覆盖就别提");
    assert.equal(out.slim, true);
  } finally {
    s.restore();
  }
});

test("D8a. activate_fonts 全部已启用 → changed:false + alreadyActive，且**一个写请求都不发**", async () => {
  const s = stubFetchByUrl(() =>
    fontProbe([{ family: "_evol", active: true, deactivatable: true }])
  );
  try {
    const out = await runTool("activate_fonts", { families: ["_evol"] });
    assert.equal(out.changed, false);
    assert.equal(out.ok, true);
    assert.deepEqual(out.alreadyActive, ["_evol"]);
    assert.match(String(out.note), /本来就是启用状态，没有重复操作/);
    assert.equal(
      s.calls.filter((c) => c.method === "POST").length,
      0,
      "changed:false 分支必须真的不发写请求（会往注册表写）"
    );
    assert.equal(s.calls.length, 1, "只允许那一次预检 GET");
  } finally {
    s.restore();
  }
});

test("D8b. deactivate_fonts 全部已停用 → changed:false + alreadyInactive，且一个写请求都不发", async () => {
  const s = stubFetchByUrl(() =>
    fontProbe([{ family: "Inter", active: false, deactivatable: true }])
  );
  try {
    const out = await runTool("deactivate_fonts", { families: ["Inter"] });
    assert.equal(out.changed, false);
    assert.deepEqual(out.alreadyInactive, ["Inter"]);
    assert.match(String(out.note), /本来就是停用状态，没有重复操作/);
    assert.equal(s.calls.filter((c) => c.method === "POST").length, 0);
    assert.equal(s.calls.length, 1);
  } finally {
    s.restore();
  }
});

test("D8c. 只有部分已启用 → changed:true + alreadyActive 名单，且照常发一次 POST", async () => {
  const s = stubFetchByUrl((url, call) => {
    if (call.method === "POST") {
      return json({ ok: true, active: true, faces: 2, skippedSystem: 0 });
    }
    const family = new URL(url).searchParams.get("family") ?? "";
    return fontProbe([
      {
        family,
        active: family === "A",
        deactivatable: true,
      },
    ]);
  });
  try {
    const out = await runTool("activate_fonts", { families: ["A", "B"] });
    assert.equal(out.changed, true);
    assert.equal(out.ok, true);
    assert.deepEqual(out.alreadyActive, ["A"], "已启用的只列 A");
    const posts = s.calls.filter((c) => c.method === "POST");
    assert.equal(posts.length, 1, "有一个没启用 → 要真发请求");
    assert.deepEqual(posts[0].body, { families: ["A", "B"] });
  } finally {
    s.restore();
  }
});

test("D8d. POST 回 faces:0（纯系统字体）→ changed:false + skippedFamilies 点名 + note「没有任何字面」", async () => {
  // 真机实测：deactivate_fonts{families:["Bradley Hand ITC"]} → {ok, active:false, faces:0, skippedSystem:1}
  // 一个字体都没被停用，所以 changed 必须是 false —— 否则 Agent 会念成「已经停用了」。
  // 注意这条**走**了 POST（系统字体本来就 active，预检不会短路「已经停用」），
  // 所以它验的正是「发过写请求但什么都没变」这一支。
  const s = stubFetchByUrl((_url, call) =>
    call.method === "POST"
      ? json({ ok: true, active: false, faces: 0, skippedSystem: 1 })
      : fontProbe([{ family: "Bradley Hand ITC", active: true, deactivatable: false }])
  );
  try {
    const out = await runTool("deactivate_fonts", { families: ["Bradley Hand ITC"] });
    assert.equal(out.changed, false, "faces:0 = 没有任何字面被改动 → changed:false");
    assert.equal(out.ok, true, "服务端说 ok，但这不等于「改动了」");
    assert.deepEqual(out.skippedFamilies, ["Bradley Hand ITC"], "要点名为什么动不了");
    assert.match(String(out.note), /没有任何字面/, "要把「什么都没变」说透");
    assert.match(String(out.note), /faces:0/);
    assert.match(String(out.note), /skippedSystem=1/);
    assert.ok(
      !/本来就是停用状态/.test(String(out.note)),
      "这一支不是「本来就已停用」的预检短路，文案不能混"
    );
    assert.equal(
      s.calls.filter((c) => c.method === "POST").length,
      1,
      "这一支确实发过 POST（不同于预检短路那一支）"
    );

    // 降级路径：预检挂了、服务端仍回 faces:0 —— 不能猜原因，只说结果
    const s2 = stubFetchByUrl((_url, call) =>
      call.method === "POST"
        ? json({ ok: true, active: false, faces: 0, skippedSystem: 1 })
        : { status: 500, body: JSON.stringify({ error: "字体库忙" }) }
    );
    try {
      const out2 = await runTool("deactivate_fonts", { families: ["Bradley Hand ITC"] });
      assert.equal(out2.changed, false, "没有预检也照样按 faces:0 给 changed:false");
      assert.match(String(out2.note), /没有任何字面/);
      assert.ok(
        !/都是系统字体/.test(String(out2.note)),
        "预检缺失时不许断言原因（可能是别的原因导致 faces:0）"
      );
      assert.match(String(out2.note), /list_fonts/, "要给查法");
    } finally {
      s2.restore();
    }
  } finally {
    s.restore();
  }
});

test("D1. take_snapshot 的描述写的是**真实**返回形状 {ok,name,entries,slim,note}", () => {
  const tool = TOOLS.find((t) => t.name === "take_snapshot");
  assert.ok(tool);
  const d = String(tool.description);
  for (const field of ["ok", "name", "entries", "slim", "note"]) {
    assert.ok(d.includes(field), `描述里要写 ${field}`);
  }
  assert.match(d, /不回整份快照表/, "「不回整份快照表」这条要保留");
  assert.ok(
    !/\{ok,\s*name,\s*entries\}/.test(d),
    "旧的错形状 {ok,name,entries} 必须消失（实际还有 slim/note）"
  );
});

test("D2/D3. 宽容布尔与数字字符串写进 schema 描述，且行为与文档一致", async () => {
  const prop = (tool: string, key: string) => {
    const t = TOOLS.find((x) => x.name === tool);
    assert.ok(t, tool);
    const p = (t.inputSchema.properties as Record<string, { description?: string }>)[key];
    assert.ok(p, `${tool}.${key}`);
    return String(p.description);
  };
  for (const tool of ["list_fonts", "list_families", "list_plugins"]) {
    assert.match(prop(tool, "full"), /宽容布尔/, `${tool}.full 要写清宽容布尔`);
  }
  assert.match(prop("set_plugin_enabled", "enabled"), /宽容布尔/);
  assert.match(
    prop("set_plugin_enabled", "enabled"),
    /uninstall_plugin\.confirm/,
    "要指出唯一例外是 uninstall_plugin.confirm"
  );
  assert.match(prop("list_fonts", "limit"), /数字字符串/);
  assert.match(prop("list_fonts", "limit"), /小数|非数字/);

  // 行为对齐文档：数字字符串与宽容布尔照收
  const s = stubFetch([() => json({ total: 33, offset: 0, limit: 5, faces: [{ id: "a", family: "A" }] })]);
  try {
    const out = await runTool("list_fonts", { limit: "5", full: "yes" });
    assert.ok(s.calls[0].url.includes("limit=5"), "limit:\"5\" 要当成 5 发出去");
    assert.equal(out.full, true, "full:\"yes\" 走宽容布尔");
    assert.equal(out.slim, undefined);
    await assert.rejects(() => runTool("list_fonts", { limit: "abc" }), /整数/);
    await assert.rejects(() => runTool("list_fonts", { limit: 1.5 }), /整数/);
  } finally {
    s.restore();
  }

  // 唯一例外：uninstall_plugin.confirm 不走宽容（一个请求都不发）
  const s2 = stubFetch([() => json({ plugins: [] })]);
  try {
    await assert.rejects(
      () => runTool("uninstall_plugin", { id: "FM-X", confirm: "yes" as unknown as boolean }),
      /布尔 true/
    );
    assert.equal(s2.calls.length, 0);
  } finally {
    s2.restore();
  }
});
