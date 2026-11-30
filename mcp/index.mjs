#!/usr/bin/env node
/**
 * FontManager MCP server（stdio）
 *
 * 作用：把 FontManager 的本地 API 包装成 MCP 工具，让 Agent（WorkBuddy / Claude / Cursor…）
 * 在对话里就能查字体、启停、建快照、评分。**它自己不做业务逻辑**，只是
 * 「校验参数 → 拼 HTTP 请求 → 透传结果」，所以主程序不用背 MCP 依赖，升级也不影响它。
 *
 * 用法：先在 FontManager 设置 → 本地 API 打开开关，再在 MCP 客户端里登记本脚本：
 *   { "mcpServers": { "fontmanager": { "command": "node", "args": ["<此文件绝对路径>"] } } }
 *
 * 服务发现：读「数据根」下的 api.json（端口 + 令牌 + base）。
 *   2.1.5 起默认在 `<安装目录>\data\api.json`，NSIS 默认装到
 *   %LOCALAPPDATA%\FontManager，所以常见位置是 %LOCALAPPDATA%\FontManager\data；
 *   老版本与兜底位置是 %APPDATA%\FontManager\api.json。候选顺序见 apiJsonCandidates()。
 *
 * 为什么这里要写参数校验（2026-11-30 实测教训）：
 *   服务端对参数是宽容的 —— `stars=6` 会被当成 0（等于**删掉**刚打的分），
 *   `limit="abc"` 静默变 100，`license=abc` 静默返回空集合。Agent 拿到「看起来正常」
 *   的结果就会照着说错话。MCP 是 Agent 唯一的入口，校验放在这里才拦得住。
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { pathToFileURL } from "node:url";

const PROTOCOL_VERSION = "2024-11-05";

/**
 * 这个 MCP 实例叫什么。
 *
 * 主程序 1.9.26 起允许「按客户端单独授权」：同时接了 Claude / Cursor / WorkBuddy 时，
 * 可以在各自的 MCP 配置里加 `"env": { "ZFM_CLIENT_NAME": "claude" }`，
 * 请求头就变成 `x-zfm-client: mcp:claude`，能分别授权 / 收回。
 * 不设这个变量 = 通用 `mcp`（勾了 `mcp` 就等于允许所有 MCP）。
 */
const CLIENT_NAME = (() => {
  const raw = String(process.env.ZFM_CLIENT_NAME || "").trim().toLowerCase();
  if (!raw) return "mcp";
  return /^[a-z0-9._-]{1,40}$/.test(raw) ? `mcp:${raw}` : "mcp";
})();
const SERVER_INFO = { name: "fontmanager", version: "1.1.0" };

/** `GET /fonts` 的默认/上限页大小。 */
export const DEFAULT_LIST_LIMIT = 50;
/** 硬上限：一次 2000 条 = 3.4MB，足够撑爆会话上下文，所以 MCP 层只放到 200。 */
export const MAX_LIST_LIMIT = 200;
/** 服务端 `limit` 的封顶值（`api.rs::list_fonts` 里 `.min(2000)`）。 */
const SERVER_PAGE_MAX = 2000;
/** 拉大分类时的安全页数上限：超过就返回 truncated，不装作拉全了。 */
const LICENSE_MAX_PAGES = 20;
const ERROR_BODY_LIMIT = 800;

export const LICENSES = ["free", "paid", "timelimited", "unknown"];

function apiJsonCandidates() {
  const appData =
    process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  const localAppData =
    process.env.LOCALAPPDATA ||
    path.join(os.homedir(), "AppData", "Local");
  const out = [];
  // 2.1.5 起 api.json 跟着「数据根」走，默认在 <安装目录>\data 下，而 NSIS 版默认就装在
  // %LOCALAPPDATA%\FontManager —— 所以 %LOCALAPPDATA%\FontManager\data 同时覆盖了
  // 「默认安装」与「装到 Program Files 后的回退位置」两种最常见情况。
  //
  // 装到 D:\Apps\FontManager 这类自定义目录时，MCP 这边无从推断（它只是个独立进程）。
  // 两种出口：① 设置 → 本地 API 的报错文案里会显示 api.json 的**实际绝对路径**，
  // 把这个路径塞进 ZFM_API_JSON 环境变量即可；② 也可以直接设 ZFM_DATA_DIR。
  if (process.env.ZFM_API_JSON) out.push(process.env.ZFM_API_JSON);
  if (process.env.ZFM_DATA_DIR)
    out.push(path.join(process.env.ZFM_DATA_DIR, "api.json"));
  out.push(path.join(localAppData, "FontManager", "data", "api.json"));
  out.push(path.join(appData, "FontManager", "api.json"));
  return out;
}

function apiJsonPath() {
  // 报错文案里要给出「我们找过哪儿」，所以返回候选列表里的第一个存在的，
  // 都不存在时返回第一个候选（= 最常见的位置），提示语才有意义。
  const list = apiJsonCandidates();
  for (const p of list) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {
      /* 权限问题就当它不存在，继续试下一个 */
    }
  }
  return list[0];
}

function readApi() {
  const tried = [];
  for (const p of apiJsonCandidates()) {
    try {
      const doc = JSON.parse(fs.readFileSync(p, "utf8"));
      if (!doc.port || !doc.token) throw new Error("api.json 缺 port/token");
      return {
        base: doc.base || `http://127.0.0.1:${doc.port}/api/v1`,
        token: doc.token,
        port: doc.port,
      };
    } catch (e) {
      tried.push(`${p}（${e.code === "ENOENT" ? "不存在" : e.message}）`);
    }
  }
  throw new Error(
    `读不到 api.json，找过这些位置：\n  ${tried.join(
      "\n  "
    )}\n请打开 FontManager → 设置 → 本地 API，把开关打开后再试；` +
      `装到自定义目录时可以用 ZFM_API_JSON 指向实际的 api.json。`
  );
}

// ───────────────────────────── 参数校验 ─────────────────────────────
//
// 统一原则：**能判断错的就当场报错，绝不替调用方猜**。
// 每条文案都要让 Agent 读完就知道下一步该传什么（它会把这句转给用户）。

function argError(message) {
  return new Error(message);
}

function asInt(raw, name) {
  if (typeof raw === "number" && Number.isInteger(raw)) return raw;
  if (typeof raw === "string" && /^[+-]?\d+$/.test(raw.trim())) {
    return Number(raw.trim());
  }
  throw argError(`${name} 必须是整数，收到的是 ${JSON.stringify(raw)}`);
}

/** `limit`：默认 50，允许 1..200；>200 直接拒绝并给分页指引（不静默夹断）。 */
export function parseLimit(raw, { def = DEFAULT_LIST_LIMIT, max = MAX_LIST_LIMIT } = {}) {
  if (raw === undefined || raw === null || raw === "") return def;
  const n = asInt(raw, "limit");
  if (n < 1) throw argError(`limit 必须 ≥ 1，收到 ${n}`);
  if (n > max) {
    throw argError(
      `limit 最多 ${max}（收到 ${n}）：一次返回太多会把会话上下文撑爆。` +
        `要取更多请用 offset 分页，例如 limit=${max}&offset=${max}。`
    );
  }
  return n;
}

/** `offset`：默认 0，必须 ≥ 0。服务端本来就支持，此前 MCP 没透传。 */
export function parseOffset(raw) {
  if (raw === undefined || raw === null || raw === "") return 0;
  const n = asInt(raw, "offset");
  if (n < 0) throw argError(`offset 必须 ≥ 0，收到 ${n}`);
  return n;
}

/**
 * `stars`：1..5 打星，**0 = 清除评分**。
 *
 * 为什么要在这里拦：服务端 `curation::set_rating` 对 (1..=5) 之外的值走的是
 * `map.remove(family)`，也就是**删掉已有评分**，还回 200。实测 `stars=6`
 * 把刚写入的 5 星评分删得干干净净、`isError:false`。缺 stars 时默认 0 同样是删除。
 */
export function parseStars(raw) {
  if (raw === undefined || raw === null || raw === "") {
    throw argError(
      "stars 不能为空：1~5 打星，传 0 表示清除评分（不会默认按 0 处理，避免误删）"
    );
  }
  const n = asInt(raw, "stars");
  if (n < 0 || n > 5) {
    throw argError(`stars 只能是 1~5，或传 0 清除评分；收到 ${n}`);
  }
  return n;
}

/** `license`：只认服务端的四个分类。非法值过去会静默返回空集合。 */
export function parseLicense(raw, name = "license") {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    throw argError(`${name} 不能为空，只能是 ${LICENSES.join(" / ")}`);
  }
  const v = String(raw).trim().toLowerCase();
  if (!LICENSES.includes(v)) {
    throw argError(
      `${name}「${raw}」不认识，只能是 ${LICENSES.join(" / ")}`
    );
  }
  return v;
}

/** 字族名 / 快照名这类「必须是非空字符串」的参数。 */
export function parseName(raw, name = "name") {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw argError(`${name} 必须是非空字符串，收到 ${JSON.stringify(raw)}`);
  }
  return raw.trim();
}

/** 字族名单：非空数组、元素为非空字符串，去重（保序）。 */
export function parseStringArray(raw, name = "families") {
  if (!Array.isArray(raw)) {
    throw argError(`${name} 必须是字符串数组，收到 ${JSON.stringify(raw)}`);
  }
  const out = [];
  for (const item of raw) {
    if (typeof item !== "string" || item.trim() === "") {
      throw argError(
        `${name} 里每一项都必须是非空字符串，收到 ${JSON.stringify(item)}`
      );
    }
    const v = item.trim();
    if (!out.includes(v)) out.push(v);
  }
  if (out.length === 0) {
    throw argError(`${name} 不能是空数组：至少给一个名字，或改用 list_families 先查`);
  }
  return out;
}

/** 把一页 faces 里的字族名合并进去（去重）。 */
export function collectFamilies(faces, into = []) {
  const seen = new Set(into);
  for (const f of Array.isArray(faces) ? faces : []) {
    const fam = f && typeof f.family === "string" ? f.family : "";
    if (fam && !seen.has(fam)) {
      seen.add(fam);
      into.push(fam);
    }
  }
  return into;
}

// ───────────────────────────── HTTP ─────────────────────────────

async function call(method, route, body) {
  const { base, token } = readApi();
  const res = await fetch(base + route, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      // 主程序 1.9.25 起：危险操作要「总开关 + 单独授权」两道闸，
      // MCP 靠这个头把自己和「本地 API 脚本」区分开。
      "x-zfm-client": CLIENT_NAME,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    // 422 这类由 axum 反序列化层直接拒绝的响应是 text/plain，body 里没有 `error` 字段。
    // 以前只读 `data.error`，用户最后看到的是「出错了：HTTP 422」，不知道哪个参数错了。
    const detail =
      (data && typeof data.error === "string" && data.error.trim()) ||
      (typeof data.raw === "string" && data.raw.trim()) ||
      "";
    const clipped =
      detail.length > ERROR_BODY_LIMIT
        ? `${detail.slice(0, ERROR_BODY_LIMIT)}…（已截断）`
        : detail;
    throw new Error(`HTTP ${res.status}${clipped ? `：${clipped}` : ""}`);
  }
  return data;
}

// ───────────────────────────── 工具定义 ─────────────────────────────

const TOOLS = [
  {
    name: "list_fonts",
    description:
      "查字体库里的字体。可按关键词（字族/样式/文件名/PostScript 名）、字族名、版权分类筛选。返回字族、样式、是否启用、路径。分页用 limit + offset。",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "关键词，模糊匹配字族/样式/文件名" },
        family: { type: "string", description: "字族名，精确匹配" },
        license: {
          type: "string",
          enum: LICENSES,
          description: "版权分类：free / paid / timelimited / unknown",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: MAX_LIST_LIMIT,
          description: `最多返回几条，默认 ${DEFAULT_LIST_LIMIT}，上限 ${MAX_LIST_LIMIT}`,
        },
        offset: {
          type: "integer",
          minimum: 0,
          description: "跳过前几条，配合 limit 翻页（默认 0）",
        },
      },
    },
  },
  {
    name: "list_families",
    description: "列出所有字族名（去重）。想知道准确名字时先用它。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "activate_fonts",
    description: "启用字体族（会写注册表，立刻在其它软件里可用）。只传字族名即可。",
    inputSchema: {
      type: "object",
      properties: {
        families: {
          type: "array",
          items: { type: "string" },
          description: "字族名列表",
        },
      },
      required: ["families"],
    },
  },
  {
    name: "deactivate_fonts",
    description: "停用字体族。系统字体改不动，会被跳过并在结果里说明。",
    inputSchema: {
      type: "object",
      properties: {
        families: { type: "array", items: { type: "string" } },
      },
      required: ["families"],
    },
  },
  {
    name: "list_snapshots",
    description: "列出快照（名字、创建时间、条目数）。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "take_snapshot",
    description:
      "新建快照。不传 families 就收录当前已启用的字体；传了就只收这些字族。",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        families: { type: "array", items: { type: "string" } },
      },
      required: ["name"],
    },
  },
  {
    name: "apply_snapshot",
    description:
      "把某个快照应用到当前字体库（该启的启、该停的停）。注意：当前版本对「同名重复副本」会多启用一份，详见 README「已知限制」。",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string" } },
      required: ["name"],
    },
  },
  {
    name: "delete_snapshot",
    description: "删除快照。take_snapshot 的对称操作，测试或试用时用来收尾。",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string" } },
      required: ["name"],
    },
  },
  {
    name: "rate_font",
    description:
      "给字族打 1~5 星（自动收进收藏）；传 0 清除评分。字族必须已存在于库中。",
    inputSchema: {
      type: "object",
      properties: {
        family: { type: "string" },
        stars: {
          type: "integer",
          minimum: 0,
          maximum: 5,
          description: "1~5 打星，0 = 清除评分",
        },
      },
      required: ["family", "stars"],
    },
  },
  {
    name: "fonts_by_license",
    description:
      "按版权分类列出字族，例如 expired/paid 筛查；常与 deactivate_fonts 组合做批量治理。自动翻页拉全量（结果里 truncated 表示是否因安全上限提前停止）。",
    inputSchema: {
      type: "object",
      properties: {
        license: { type: "string", enum: LICENSES },
      },
      required: ["license"],
    },
  },
  {
    name: "api_health",
    description: "看 API 是否在线、版本、已加载多少字面。出问题时先调它。",
    inputSchema: { type: "object", properties: {} },
  },
];

export function toolNames() {
  return TOOLS.map((t) => t.name);
}

async function runTool(name, args = {}) {
  switch (name) {
    case "list_fonts": {
      const limit = parseLimit(args.limit);
      const offset = parseOffset(args.offset);
      const q = new URLSearchParams();
      if (args.query !== undefined && args.query !== null && String(args.query).trim()) {
        q.set("q", String(args.query).trim());
      }
      if (args.family !== undefined && args.family !== null && String(args.family).trim()) {
        q.set("family", String(args.family).trim());
      }
      if (args.license !== undefined && args.license !== null && String(args.license).trim()) {
        q.set("license", parseLicense(args.license));
      }
      q.set("limit", String(limit));
      q.set("offset", String(offset));
      const data = await call("GET", `/fonts?${q}`);
      // 服务端会把「命中总数」一起给回来：顺手标明还有没有下一页，
      // 免得 Agent 以为这就是全部（以前 limit 被封顶 2000 时也毫无提示）。
      const total = typeof data.total === "number" ? data.total : undefined;
      const page = Array.isArray(data.faces) ? data.faces : [];
      if (typeof total === "number" && total > offset + page.length) {
        return { ...data, hasMore: true, nextOffset: offset + page.length };
      }
      return data;
    }
    case "list_families":
      return call("GET", "/fonts/families");
    case "activate_fonts":
      return call("POST", "/fonts/activate", {
        families: parseStringArray(args.families),
      });
    case "deactivate_fonts":
      return call("POST", "/fonts/deactivate", {
        families: parseStringArray(args.families),
      });
    case "list_snapshots":
      return call("GET", "/snapshots");
    case "take_snapshot": {
      const name = parseName(args.name, "name");
      const families = args.families === undefined ? [] : args.families;
      if (!Array.isArray(families)) {
        throw argError("families 必须是字符串数组（不传 = 收录当前已启用的字体）");
      }
      const clean = families.map((f) => {
        if (typeof f !== "string" || f.trim() === "") {
          throw argError(
            `families 里每一项都必须是非空字符串，收到 ${JSON.stringify(f)}`
          );
        }
        return f.trim();
      });
      return call("POST", "/snapshots", { name, families: clean });
    }
    case "apply_snapshot":
      return call(
        "POST",
        `/snapshots/${encodeURIComponent(parseName(args.name, "name"))}/apply`,
        {}
      );
    case "delete_snapshot":
      return call(
        "DELETE",
        `/snapshots/${encodeURIComponent(parseName(args.name, "name"))}`
      );
    case "rate_font": {
      const family = parseName(args.family, "family");
      const stars = parseStars(args.stars);
      // 字族存在性：服务端 set_rating 不查库，给一个不存在的名字也会回 ok:true，
      // 凭空产生幽灵评分 + 收藏。先用只读接口探一下（total=0 即不存在）。
      const probe = await call(
        "GET",
        `/fonts?family=${encodeURIComponent(family)}&limit=1`
      );
      if (!probe || probe.total === 0) {
        throw new Error(
          `字体库里没有「${family}」这个字族；先用 list_families 或 list_fonts{query} 查准确名字`
        );
      }
      return call("PUT", "/curation/rating", { family, stars });
    }
    case "fonts_by_license": {
      const license = parseLicense(args.license);
      const families = [];
      let faces = 0;
      let offset = 0;
      let total = 0;
      let pages = 0;
      let truncated = false;
      for (;;) {
        const q = new URLSearchParams({
          license,
          limit: String(SERVER_PAGE_MAX),
          offset: String(offset),
        });
        const data = await call("GET", `/fonts?${q}`);
        const page = Array.isArray(data.faces) ? data.faces : [];
        total = typeof data.total === "number" ? data.total : total;
        faces += page.length;
        collectFamilies(page, families);
        pages += 1;
        offset += page.length;
        if (page.length === 0 || offset >= total) break;
        if (pages >= LICENSE_MAX_PAGES) {
          truncated = true;
          break;
        }
      }
      const out = {
        license,
        totalFaces: total,
        scannedFaces: faces,
        totalFamilies: families.length,
        families,
        pages,
        truncated,
      };
      if (truncated) {
        out.note = `只拉了 ${pages} 页（${faces}/${total} 个字面）就停了；用 list_fonts{license,offset} 继续`;
      }
      return out;
    }
    case "api_health":
      return call("GET", "/health");
    default:
      throw new Error(`未知工具：${name}`);
  }
}

// ───────────────────────────── JSON-RPC ─────────────────────────────

function reply(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
}

function replyError(id, code, message) {
  process.stdout.write(
    JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }) + "\n"
  );
}

/** 起 stdio 循环。只有被当作主模块执行时才调（测试 import 本文件不会启动它）。 */
function start() {
  const rl = readline.createInterface({ input: process.stdin });

  rl.on("line", async (line) => {
    const text = line.trim();
    if (!text) return;
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    const { id, method, params } = msg;

    try {
      switch (method) {
        case "initialize":
          reply(id, {
            protocolVersion: PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: SERVER_INFO,
          });
          return;
        case "notifications/initialized":
        case "initialized":
          return; // 通知不需要回应
        case "ping":
          reply(id, {});
          return;
        case "tools/list":
          reply(id, { tools: TOOLS });
          return;
        case "tools/call": {
          const name = params?.name;
          const args = params?.arguments ?? {};
          try {
            const data = await runTool(name, args);
            reply(id, {
              content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
              isError: false,
            });
          } catch (e) {
            // 工具内部错误（含参数校验失败）按 MCP 约定放在 content 里，
            // 让 Agent 能读给用户听 —— 不吞成 isError:false。
            reply(id, {
              content: [{ type: "text", text: `出错了：${e.message}` }],
              isError: true,
            });
          }
          return;
        }
        default:
          if (id !== undefined) replyError(id, -32601, `不支持的方法：${method}`);
      }
    } catch (e) {
      if (id !== undefined) replyError(id, -32603, e.message);
    }
  });

  process.stderr.write(`[fontmanager-mcp] ready, api.json = ${apiJsonPath()}\n`);
}

// ── 只有「直接执行」才起服务：`node tests/xxx.test.ts` import 本文件时保持安静 ──
const invokedDirectly =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) start();

export { TOOLS, runTool, call };
