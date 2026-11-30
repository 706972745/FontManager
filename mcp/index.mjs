#!/usr/bin/env node
/**
 * FontManager MCP server（stdio）
 *
 * 作用：把 FontManager 的本地 API 包装成 MCP 工具，让 Agent（WorkBuddy / Claude / Cursor…）
 * 在对话里就能查字体、启停、建快照、评分、管插件。**它自己不做业务逻辑**，只是
 * 「校验参数 → 拼 HTTP 请求 → 透传结果」，所以主程序不用背 MCP 依赖，升级也不影响它。
 *
 * 插件相关的四个工具（list_plugins / set_plugin_enabled / install_plugin / list_runtimes）
 * 有一条额外原则：**默认输出必须瘦**。插件 manifest 里的 description 单个就上千字，
 * 直接把 `GET /plugins` 原样丢给 Agent 会瞬间吃掉一大段会话上下文，所以默认走
 * projectPlugin() 投影，需要原始字段时用 `full: true` 显式要。
 *
 * 用法：先在 FontManager 设置 → 本地 API 打开开关，再在 MCP 客户端里登记本脚本：
 *   { "mcpServers": { "fontmanager": { "command": "node", "args": ["<此文件绝对路径>"] } } }
 *
 * 服务发现：读「数据根」下的 api.json（端口 + 令牌 + base）。
 *   2.1.5 起默认在 `<安装目录>\data\api.json`，所以「装在哪」决定了它在哪：
 *   环境变量 → 注册表 InstallLocation → LOCALAPPDATA / Program Files / 桌面·文档·
 *   下载·用户目录 → 逐盘符扫 X:\FontManager 与 X:\Users\<自己>\Desktop\FontManager。
 *   顺序与理由见 buildCandidates()；2.8.7 实测「装在 E:\…\Desktop\FontManager 时只能
 *   手设 ZFM_API_JSON」就是这么修掉的。
 *
 * 一条贯穿全文件的约定：**默认输出要瘦，全量要显式要**。字体字面（list_fonts）、
 * 字族表（list_families）、快照表（list_snapshots）、插件 manifest（list_plugins）
 * 原始响应都是几十到几百 KB，一次调用就能吃掉一大段会话上下文。所以四个都默认走
 * 投影 / 分页，`full: true` 才回原始对象。
 *
 * 1.4.0 这轮补的三条（都是「Agent 会照着说错话」那一类）：
 *   · `list_families` 原来直接透传服务端整表 —— 整表 4215 条 / 约 88KB（`full:true`
 *     实测 88,202 B：服务端原始响应 87,959 B + MCP 外层 total/full/note），Agent 只是想要
 *     某个字族的准确名字，却先吃掉小半个上下文窗口。现在与
 *     list_fonts 同口径：`query` / `limit` / `offset` / `full`，默认只回 200 条。
 *   · `uninstall_plugin` 的 `confirm` 原来复用 parseBool()，于是 `"yes"` / `1` /
 *     `"true"` 都被当成「同意」并**真的把插件目录删掉**。这是全服务唯一不可撤销的操作，
 *     不能有任何宽容转换：现在只认严格布尔 `true`。
 *   · 同工具对 `bundled:true` 的内置插件也照删 —— 内置插件随程序安装，删了升级也补不
 *     回来。现在一律拒删，只允许停用；另外返回体补了 `stopped`，说明「当时在跑，先停了」。
 *
 * 为什么这里要写参数校验（2026-11-30 实测教训）：
 *   服务端对参数是宽容的 —— `stars=6` 会被当成 0（等于**删掉**刚打的分），
 *   `limit="abc"` 静默变 100，`license=abc` 静默返回空集合。Agent 拿到「看起来正常」
 *   的结果就会照着说错话。MCP 是 Agent 唯一的入口，校验放在这里才拦得住。
 */

import { execFileSync } from "node:child_process";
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
const SERVER_INFO = { name: "fontmanager", version: "1.4.0" };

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

// ───────────────────────────── 服务发现 ─────────────────────────────
//
// 2026-11-30 实测：同事把 FontManager 装在 `E:\Users\87557\Desktop\FontManager`，
// 原来的两个候选（%LOCALAPPDATA%\FontManager\data、%APPDATA%\FontManager）全不命中，
// 于是必须手设 ZFM_API_JSON 才能用 —— 一个「装上就能用」的 MCP 不该有这道门槛。
// 所以候选表按「越确定越先」重排，并把构造过程做成可注入依赖的纯函数：
// 注册表 / 盘符探测这些碰系统的东西全部作为参数传入，单测里喂假数据即可。
//
// 为什么探测失败一律不抛：本机 `reg.exe` 就被安全策略禁用了（执行直接 Permission denied）。
// 让一个辅助探测把整个 MCP 卡死在启动阶段，比「找不到 api.json」糟糕得多。

/** Windows 注册表里「程序和功能」的三个位置（32 位视图单列，64 位进程看不到 32 位安装）。 */
const REG_UNINSTALL_KEYS = [
  "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
  "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
  "HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
];

/** `reg.exe` 的硬超时：卡住的外壳命令不该把 MCP 的第一次调用拖成几十秒。 */
const REG_TIMEOUT_MS = 4000;

/**
 * 从 `reg query … /s /f FontManager /d` 的输出里挑出 InstallLocation。
 *
 * 输出形状是「一条 HKEY_… 标题行 + 若干缩进的 `值名  REG_SZ  值`」的块；
 * 一个块可能只是 DisplayName 命中，所以要先认出块、再取同块的 InstallLocation。
 * 抽成纯函数是为了能用一段真实输出钉住解析（注册表调用本身在单测里跑不了）。
 *
 * @param {string} text reg.exe 的 stdout
 * @returns {string[]} InstallLocation 列表（保序，可能有重复，由调用方去重）
 */
export function parseInstallLocations(text) {
  const out = [];
  if (typeof text !== "string" || text === "") return out;
  let block = null;
  const flush = () => {
    if (block && block.displayName && block.installLocation) {
      if (/fontmanager/i.test(block.displayName)) out.push(block.installLocation);
    }
    block = null;
  };
  for (const rawLine of text.split(/\r?\n/)) {
    if (rawLine.trim() === "") continue;
    if (/^HKEY_/i.test(rawLine.trim())) {
      flush();
      block = { displayName: "", installLocation: "" };
      continue;
    }
    if (!block) continue;
    const m = /^\s+(.+?)\s+REG_[A-Z_]+\s+(.+?)\s*$/.exec(rawLine);
    if (!m) continue;
    const name = m[1].trim();
    const value = m[2].trim();
    if (/^DisplayName$/i.test(name)) block.displayName = value;
    else if (/^InstallLocation$/i.test(name)) block.installLocation = value;
  }
  flush();
  return out;
}

/**
 * 注册表里的安装目录：「程序和功能」的 Uninstall 键。
 *
 * 三个键各查一次：HKCU（per-user 安装）、HKLM（machine 安装）、HKLM 的 WOW6432Node
 * （32 位安装程序写的键，64 位进程直接查 HKLM 是看不到的）。
 *
 * **失败一律不抛**：本机 `reg.exe` 就被安全策略禁用了（执行直接 Permission denied）。
 * 一个辅助探测把 MCP 卡死在启动阶段，比「找不到 api.json」糟糕得多 —— 所以只往
 * stderr 记一条，然后继续用目录候选。
 *
 * @param {{execFileSync?: Function}} deps 注入 execFileSync 以便单测
 * @returns {string[]} 安装目录列表
 */
export function listRegistryInstallDirs({ execFileSync: run = execFileSync } = {}) {
  if (process.platform !== "win32") return [];
  const out = [];
  for (const key of REG_UNINSTALL_KEYS) {
    let text = "";
    try {
      text =
        run("reg", ["query", key, "/s", "/f", "FontManager", "/d"], {
          encoding: "utf8",
          timeout: REG_TIMEOUT_MS,
          windowsHide: true,
        }) || "";
    } catch (e) {
      process.stderr.write(
        `[fontmanager-mcp] 注册表探测跳过（${key}）：${
          (e && e.code) || (e && e.message) || String(e)
        }\n`
      );
      continue;
    }
    for (const loc of parseInstallLocations(text)) out.push(loc);
  }
  return out;
}

/**
 * 枚举「存在的」盘符根（C..Z）。
 *
 * A/B 不试：那是软驱的历史槽位，`A:\` 在某些机器上会真的去唤醒设备，代价远超收益。
 * 每个盘只做一次 stat —— 不存在的盘符立刻返回，24 个盘实测 < 1ms。
 *
 * @param {(p: string) => boolean} statPath 存在性判断（可注入）
 * @returns {string[]} 形如 ["C:\\", "E:\\"]
 */
function windowsDriveRoots(statPath) {
  const out = [];
  for (let code = 67; code <= 90; code += 1) {
    const root = `${String.fromCharCode(code)}:\\`;
    let exists = false;
    try {
      exists = Boolean(statPath(root));
    } catch (e) {
      // 空盘 / 光驱 / 网络盘没权限：都算「这个盘不可用」，不该影响其它盘
      exists = false;
      void e;
    }
    if (exists) out.push(root);
  }
  return out;
}

/**
 * 候选 api.json 路径，**按「越确定越先」排序**的纯函数。
 *
 * 为什么要有这一版（2026-11-30 实测）：原来只有四个候选（环境变量 + LOCALAPPDATA +
 * APPDATA），同事把程序装在 `E:\Users\87557\Desktop\FontManager` 时两个默认候选都不
 * 存在，非手设 `ZFM_API_JSON` 不可用。可「用户会装到哪儿」并不由我们决定：绿色版放
 * 桌面、装在 D:\Apps、整个用户目录搬到 E: …… 全都很常见。
 *
 * 所有碰系统的能力（环境变量 / 家目录 / 注册表 / 盘符 stat）都从 deps 进来，
 * 于是「顺序对不对、去重了没」可以直接在单测里钉住，不必依赖测试机长什么样。
 *
 * @param {object} deps 依赖注入
 * @param {Record<string, string|undefined>} [deps.env] 环境变量
 * @param {string} [deps.homedir] 家目录
 * @param {string} [deps.platform] process.platform
 * @param {() => string[]} [deps.listRegistry] 注册表安装目录探测
 * @param {(p: string) => boolean} [deps.statPath] 存在性判断（用于枚举盘符）
 * @param {string} [deps.user] 用户名（拼 X:\Users\<自己>\… 用）
 * @returns {string[]} 去重后的候选路径
 */
export function buildCandidates({
  env = {},
  homedir = "",
  platform = process.platform,
  listRegistry = () => [],
  statPath = (p) => fs.existsSync(p),
  user = "",
} = {}) {
  const raw = [];
  const add = (p) => {
    if (typeof p === "string" && p.trim() !== "") raw.push(p);
  };

  // ① 显式指定永远第一：用户已经告诉我们答案了，别再猜
  add(env.ZFM_API_JSON);
  if (env.ZFM_DATA_DIR) add(path.join(env.ZFM_DATA_DIR, "api.json"));

  // ② 注册表：安装程序自己写下的安装位置，比任何猜测都准
  for (const loc of listRegistry() || []) {
    if (typeof loc === "string" && loc.trim() !== "") {
      add(path.join(loc.trim(), "data", "api.json"));
    }
  }

  const localAppData =
    env.LOCALAPPDATA || (homedir ? path.join(homedir, "AppData", "Local") : "");
  const appData =
    env.APPDATA || (homedir ? path.join(homedir, "AppData", "Roaming") : "");
  const home = env.USERPROFILE || homedir || "";

  // ③ 默认安装与 Program Files：NSIS 的两种落点
  if (localAppData) {
    add(path.join(localAppData, "FontManager", "data", "api.json"));
    // 新版 NSIS 的 per-user 安装喜欢放 %LOCALAPPDATA%\Programs
    add(path.join(localAppData, "Programs", "FontManager", "data", "api.json"));
  }
  for (const key of ["ProgramFiles", "ProgramFiles(x86)"]) {
    if (env[key]) add(path.join(env[key], "FontManager", "data", "api.json"));
  }
  // ④ 老版本的兜底位置（2.1.5 之前 api.json 在 Roaming 下）
  if (appData) add(path.join(appData, "FontManager", "api.json"));

  // ⑤ 绿色版 / 手动解压：最常见的是「下载完解压到桌面」
  if (home) {
    for (const sub of ["Desktop", "Documents", "Downloads"]) {
      add(path.join(home, sub, "FontManager", "data", "api.json"));
    }
    add(path.join(home, "FontManager", "data", "api.json"));
  }

  // ⑥ 逐盘符交叉扫描：用户把程序或整个用户目录搬到别的盘时（本机就是把桌面放在 E: 的，
  //    %USERPROFILE% 却还指着 C:），上面五步全落空。三个落点各试一次，成本是每盘一次 stat。
  if (platform === "win32") {
    const name = user || (home ? path.basename(home) : "");
    for (const root of windowsDriveRoots(statPath)) {
      add(path.join(root, "FontManager", "data", "api.json"));
      if (name) {
        add(
          path.join(root, "Users", name, "Desktop", "FontManager", "data", "api.json")
        );
        add(path.join(root, "Users", name, "FontManager", "data", "api.json"));
      }
    }
  }

  return dedupePaths(raw, platform);
}

/**
 * 大小写不敏感地去重（Windows 路径大小写不敏感，重复尝试同一文件只是白花时间）。
 * @param {string[]} list 原列表
 * @param {string} platform process.platform
 * @returns {string[]} 去重后列表（保序）
 */
function dedupePaths(list, platform) {
  const seen = new Set();
  const out = [];
  for (const p of list) {
    const key = platform === "win32" ? p.toLowerCase() : p;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/**
 * pid 还活着吗？
 *
 * 用途：api.json 是**上次运行**留下的文件时会指向一个已经关闭的端口，连上去只会
 * ECONNREFUSED，用户看到的却是「API 坏了」。`process.kill(pid, 0)` 只发信号 0（探测），
 * Windows 上目标进程属于别人时抛 `EPERM` —— 那也是**活着**，只有 `ESRCH` 才是真没了。
 *
 * @param {number} pid 进程号
 * @returns {boolean|null} true/false；null = 判断不了（pid 不是正整数）
 */
export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    if (e && e.code === "ESRCH") return false;
    // EPERM / EACCES：进程存在但轮不到我们碰 → 保守判活着，别因权限跳过可用候选
    return true;
  }
}

/**
 * 从候选列表里挑出第一份**可用**的 api.json（纯函数，便于单测）。
 *
 * 「可用」= 能读、能解析、有 port/token、且里面的 pid 没死。读失败 / 陈旧都不算命中，
 * 继续下一个 —— 最后把每个候选的失败原因拼进错误文案，用户看一眼就知道是
 * 「没开开关」还是「装在别处」还是「上次的残留文件」。
 *
 * @param {string[]} candidates 候选路径（有序）
 * @param {{readFile?: (p: string) => string, pidAlive?: (pid: number) => boolean|null}} deps
 * @returns {{path: string, api: {base: string, token: string, port: number}, tried: Array<object>}}
 */
export function pickApiDoc(
  candidates,
  { readFile = (p) => fs.readFileSync(p, "utf8"), pidAlive = isPidAlive } = {}
) {
  const tried = [];
  for (const p of candidates || []) {
    let doc = null;
    try {
      doc = JSON.parse(readFile(p));
    } catch (e) {
      tried.push({
        path: p,
        reason: e && e.code === "ENOENT" ? "不存在" : (e && e.message) || String(e),
      });
      continue;
    }
    if (!doc || !doc.port || !doc.token) {
      tried.push({ path: p, reason: "缺 port/token（文件被改坏了？）" });
      continue;
    }
    if (typeof doc.pid === "number" && pidAlive(doc.pid) === false) {
      // stalePid 单独留一个字段：排障日志要说「跳过了哪份、为什么」，而错误文案要
      // 说人话（reason）。两个用途硬塞进一个字符串就会有一边将就。
      tried.push({
        path: p,
        stalePid: doc.pid,
        reason: `里面的 pid=${doc.pid} 已退出，是上次运行留下的陈旧文件`,
      });
      continue;
    }
    return {
      path: p,
      api: {
        base: doc.base || `http://127.0.0.1:${doc.port}/api/v1`,
        token: doc.token,
        port: doc.port,
      },
      tried,
    };
  }
  const err = new Error(describeNoApi(tried));
  // 失败也要把「每条为什么不行」带出去：调用方（启动日志）需要知道有没有陈旧项被跳过。
  err.tried = tried;
  throw err;
}

/**
 * 把「陈旧 api.json 被跳过」翻译成 stderr 行。
 *
 * 为什么要单独打一行：`ZFM_API_JSON` 指着一份上次运行留下的文件是很常见的状态
 * （用户设完变量、重启过主程序），此时真正连上的是后面某个候选。只在失败时说话
 * 不够 —— 成功了才更需要说清「你指的那份没被采用，我用的是另一份」，否则排障时
 * 会照着 ready 行里的路径去找一个根本没被使用的文件。
 *
 * @param {Array<{path: string, stalePid?: number}>} tried pickApiDoc 留下的判定记录
 * @returns {string[]} 要写进 stderr 的行（无陈旧项时为空数组）
 */
export function staleSkipMessages(tried) {
  const out = [];
  for (const t of Array.isArray(tried) ? tried : []) {
    if (typeof t.stalePid === "number") {
      out.push(
        `[fontmanager-mcp] 跳过陈旧 api.json：${t.path}（pid=${t.stalePid} 已退出）`
      );
    }
  }
  return out;
}

/**
 * 「一个都没命中」时的错误文案。
 *
 * 候选可能有近百条（逐盘扫描），全列出来 Agent 会整段念给用户 —— 所以「不存在」
 * 只列前 5 条、其余折成一行计数；而**每一种其它失败原因都要露面**（陈旧 pid、
 * 缺字段），那才是真正值得人看的。
 *
 * @param {Array<{path: string, reason: string}>} tried 每条候选的失败原因
 * @returns {string} 面向用户的错误文案
 */
function describeNoApi(tried) {
  const missing = tried.filter((t) => t.reason === "不存在");
  const other = tried.filter((t) => t.reason !== "不存在");
  const lines = [...other, ...missing.slice(0, 5)].map(
    (t) => `${t.path}（${t.reason}）`
  );
  if (missing.length > 5) lines.push(`…另有 ${missing.length - 5} 个位置不存在`);
  return (
    `读不到 api.json，一共找过 ${tried.length} 个位置：\n  ${lines.join("\n  ")}\n` +
    "下一步：① 打开 FontManager → 设置 → 本地 API 的开关（关着就不会有 api.json）；" +
    "② 装在别处时把设置页显示的实际 api.json 路径塞进环境变量 ZFM_API_JSON；" +
    "③ 也可以设 ZFM_DATA_DIR 指向数据目录。"
  );
}

// 候选表与命中的路径都缓存：每次工具调用都要走一遍服务发现，而「逐盘扫描 + 注册表探测」
// 每个请求做一次纯属浪费（reg.exe 一次就可能卡几百毫秒）。
let cachedRegistryDirs = null;
let cachedCandidates = null;
let cachedHitPath = null;

/** 清掉服务发现缓存（测试换环境变量、或程序换了安装位置要重试用）。 */
export function resetDiscoveryCache() {
  cachedRegistryDirs = null;
  cachedCandidates = null;
  cachedHitPath = null;
}

/** 运行时用的候选表（无参包装：注入真实依赖，并缓存）。 */
function runtimeCandidates() {
  if (cachedCandidates) return cachedCandidates;
  if (cachedRegistryDirs === null) cachedRegistryDirs = listRegistryInstallDirs();
  cachedCandidates = buildCandidates({
    env: process.env,
    homedir: os.homedir(),
    platform: process.platform,
    listRegistry: () => cachedRegistryDirs,
    statPath: (p) => fs.existsSync(p),
    user: process.env.USERNAME || process.env.USER || "",
  });
  return cachedCandidates;
}

/** 上次命中的路径排最前：令牌会变但路径不变，正常调用只需一次 readFile。 */
function orderedCandidates() {
  const list = runtimeCandidates();
  if (!cachedHitPath) return list;
  return [cachedHitPath, ...list.filter((p) => p !== cachedHitPath)];
}

/** 把「命中/跳过」的判定结论写进 stderr（陈旧项逐条说明，见 staleSkipMessages）。 */
function logDiscovery(tried) {
  for (const line of staleSkipMessages(tried)) process.stderr.write(`${line}\n`);
}

/**
 * 启动日志里那句 `ready, api.json = …` 要报的路径。
 *
 * 2026-11-30 QA 复核抓到的坑：这里原来只用 `fs.existsSync` 判「存在」，于是
 * `ZFM_API_JSON` 指着一份 **pid 已退出** 的陈旧文件时，日志会报那份陈旧文件的路径，
 * 而真正发请求的那份（见 resolveApi）是后面某个候选 —— 排障的人照着日志去查一个
 * 根本没被使用的文件，方向从一开始就错的。所以改成复用 `pickApiDoc()` 的**最终结果**：
 * 报的就是真正会用的那一份；被跳过的陈旧项另起一行说清楚。
 *
 * @returns {string} 实际使用的 api.json 路径（都不命中时退化成第一个存在的候选）
 */
function apiJsonPath() {
  const list = orderedCandidates();
  try {
    const hit = pickApiDoc(list);
    logDiscovery(hit.tried);
    return hit.path;
  } catch (e) {
    logDiscovery(e && e.tried);
    for (const p of list) {
      try {
        if (fs.existsSync(p)) return p;
      } catch (e2) {
        // 权限问题就当它不存在，继续试下一个（不能因为一个目录读不了就整列放弃）
        void e2;
      }
    }
    return list[0] || "";
  }
}

/**
 * 真正拿来发请求的那份 api.json（含路径 —— 出错文案要报「读的是哪份」）。
 * @returns {{path: string, api: {base: string, token: string, port: number}}}
 */
function resolveApi() {
  const hit = pickApiDoc(orderedCandidates());
  if (cachedHitPath !== hit.path) cachedHitPath = hit.path;
  return hit;
}

// ───────────────────────────── 参数校验 ─────────────────────────────
//
// 统一原则：**能判断错的就当场报错，绝不替调用方猜**。
// 每条文案都要让 Agent 读完就知道下一步该传什么（它会把这句转给用户）。

function argError(message) {
  return new Error(message);
}

/**
 * 整数解析：`limit` / `offset` / `stars` 共用。
 *
 * `hint` 是「该怎么办」那半句 —— 必填的下一跳。错误文案只说「错在哪」时，
 * Agent 只能把「limit 必须是整数」原样念给用户，用户还得自己猜该传什么；
 * 所以每个调用点都要交代一个可照抄的正确写法。
 */
function asInt(raw, name, hint = "") {
  if (typeof raw === "number" && Number.isInteger(raw)) return raw;
  if (typeof raw === "string" && /^[+-]?\d+$/.test(raw.trim())) {
    return Number(raw.trim());
  }
  throw argError(
    `${name} 必须是整数，收到的是 ${JSON.stringify(raw)}` +
      (hint ? `：${hint}` : "")
  );
}

/** `limit`：默认 50，允许 1..200；>200 直接拒绝并给分页指引（不静默夹断）。 */
export function parseLimit(raw, { def = DEFAULT_LIST_LIMIT, max = MAX_LIST_LIMIT } = {}) {
  if (raw === undefined || raw === null || raw === "") return def;
  const n = asInt(
    raw,
    "limit",
    `要传数字（${def === max ? `默认就是 ${def}` : `默认 ${def}，上限 ${max}`}），` +
      "例如 limit=50；想看全部请用 offset 分页"
  );
  if (n < 1) {
    throw argError(
      `limit 必须 ≥ 1，收到 ${n}：一次至少要取 1 条，例如 limit=50；` +
        "想看全部请用 offset 分页（limit=200&offset=200）"
    );
  }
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
  const n = asInt(
    raw,
    "offset",
    "要传数字（跳过多少条），例如 offset=0 表示第 1 页、offset=200 表示第 2 页"
  );
  if (n < 0) {
    throw argError(
      `offset 必须 ≥ 0，收到 ${n}：offset 从 0 开始（0 = 第 1 条，不传就是 0），` +
        "要看第 2 页请传 offset=200 配合 limit=200"
    );
  }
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
  const n = asInt(raw, "stars", "要传 1~5 的整数打星，或传 0 清除评分");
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

/**
 * 布尔参数（`enabled` / `full` 这类）。
 *
 * 为什么要接受字符串：MCP 客户端经常把 `"false"` 当字符串塞进来，而服务端
 * `EnablePluginBody { enabled: Option<bool> }` 是强类型 serde —— 收到 `"false"`
 * 会直接被 axum 反序列化层拒成 **HTTP 422（text/plain，没有 error 字段）**，
 * Agent 最后只看到「HTTP 422」，根本不知道是 `enabled` 传错了类型。
 *
 * 约定：缺省用 `def`（不传 = 默认值），显式 `false` 才是 false。
 */
export function parseBool(raw, name = "enabled", def = true) {
  if (raw === undefined || raw === null || raw === "") return def;
  if (typeof raw === "boolean") return raw;
  const v = String(raw).trim().toLowerCase();
  if (["true", "1", "yes", "on", "启用", "开启"].includes(v)) return true;
  if (["false", "0", "no", "off", "停用", "禁用", "关闭"].includes(v)) return false;
  throw argError(`${name} 必须是布尔值 true / false，收到 ${JSON.stringify(raw)}`);
}

/**
 * `install_plugin.path`：插件 zip 包的本地路径。
 *
 * 服务端会校验（非空 / `.zip` 结尾 / 是存在的文件），但它把三种情况混在
 * HTTP 400 里，而 Agent 需要知道「到底该改什么」。所以这里提前分三路校验，
 * 文案各自给出下一步。另外两处宽容处理：
 *   ① 从资源管理器「复制路径」会带首尾引号 —— 先剥掉再判断，别误报「不是 zip」；
 *   ② 相对路径直接拒绝 —— MCP 是独立进程，工作目录由客户端决定，不可靠。
 */
export function parseZipPath(raw) {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw argError(
      "path 不能为空：要传插件 zip 包的绝对路径，例如 " +
        "C:\\Users\\me\\Downloads\\FM-ADOBE-FONT.zip"
    );
  }
  let p = raw.trim();
  const quoted =
    (p.startsWith('"') && p.endsWith('"')) || (p.startsWith("'") && p.endsWith("'"));
  if (quoted) p = p.slice(1, -1).trim();
  if (p === "") {
    throw argError("path 不能为空：剥掉引号后是空字符串，请给 zip 包的绝对路径");
  }
  if (!p.toLowerCase().endsWith(".zip")) {
    throw argError(
      `path 必须以 .zip 结尾（只接受插件 zip 包），收到「${p}」；` +
        "解压后的目录请放进插件目录后在插件中心重扫，不走这个接口"
    );
  }
  if (!path.isAbsolute(p)) {
    throw argError(
      `path 必须是绝对路径（MCP 是独立进程，工作目录不可靠），收到「${p}」；` +
        "例如 C:\\Users\\me\\Downloads\\FM-ADOBE-FONT.zip"
    );
  }
  let st = null;
  try {
    st = fs.statSync(p);
  } catch {
    st = null;
  }
  if (!st) {
    throw argError(
      `文件不存在：「${p}」；先确认 zip 已下载到本机（` +
        "浏览器下载后可能还在 .crdownload 临时文件名下），再把绝对路径传进来"
    );
  }
  if (!st.isFile()) {
    throw argError(`path 指向的不是文件（看起来是目录）：「${p}」`);
  }
  return p;
}

/**
 * 菜单项投影：**按挂点分组，只留短标签**。
 *
 * 一开始是把 `{on, title, label, path}` 逐项保留，实测 15 个菜单项光 JSON 就 1050 字节
 * （每个对象被 pretty-print 成 4 行）。菜单项里真正有用的只有「挂在哪儿 + 叫什么」，
 * 分组后 531 字节，省掉一半，而且形状对 Agent 更直观：
 *   { "family": ["应用到 Photoshop", …], "plugin": ["自检 Adobe 通道", …] }
 * 想拿原始 `menus`（带 id/描述等全部字段）就传 `full: true`。
 */
export function projectMenus(menus) {
  const out = {};
  for (const m of Array.isArray(menus) ? menus : []) {
    if (!m || typeof m !== "object") continue;
    const on = typeof m.on === "string" && m.on ? m.on : "?";
    const short = m.title ?? m.label ?? m.path ?? "";
    const label = typeof short === "string" ? short : String(short);
    if (!Array.isArray(out[on])) out[on] = [];
    out[on].push(label);
  }
  return out;
}

/**
 * `GET /plugins` 的单个插件 → 瘦身投影。
 *
 * 为什么要投影：实测单条插件的 `description` 就有 1000+ 字（Adobe 套字器那条
 * 描述整个工作流），`requirements` / `settings` / `permissions` 也不短。整份
 * 响应 2.9KB，装十几个插件就是几十 KB —— 一次调用就能把会话上下文吃掉一大截。
 * Agent 平时只需要「叫什么、开没开、有没有报错」，所以默认只给这 9 个字段；
 * 需要 hooks / 权限 / 描述时显式传 `full: true`（那时返回服务端原始对象）。
 */
export function projectPlugin(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  return {
    id: typeof p.id === "string" ? p.id : "",
    name: typeof p.name === "string" ? p.name : "",
    version: typeof p.version === "string" ? p.version : "",
    enabled: p.enabled === true,
    bundled: p.bundled === true,
    interpreter: typeof p.interpreter === "string" ? p.interpreter : "",
    error: p.error === undefined ? null : p.error,
    dir: typeof p.dir === "string" ? p.dir : "",
    menus: projectMenus(p.menus),
  };
}

/** 按 id / name 做大小写无关的模糊过滤（服务端没有 query 参数，只能在 MCP 层做）。 */
export function filterPlugins(list, query) {
  const q = typeof query === "string" ? query.trim().toLowerCase() : "";
  if (!q) return Array.isArray(list) ? list : [];
  return (Array.isArray(list) ? list : []).filter((p) => {
    const id = String(p?.id ?? "").toLowerCase();
    const name = String(p?.name ?? "").toLowerCase();
    return id.includes(q) || name.includes(q);
  });
}

/**
 * 字族名列表按关键词过滤（大小写无关的子串匹配）。
 *
 * 为什么要有：服务端 `GET /fonts/families` 只接受「给我全部」这一种问法，整表
 * 4215 条 / 约 88KB（`full:true` 实测 88,202 B）。而 Agent 99% 的场景是「这个字族的
 * 准确名字是什么」—— 直接透传整表，等于为了找一个名字先读半屏。过滤放在 MCP 层，
 * 服务端不用改。
 *
 * @param {unknown} list 服务端返回的字族名数组
 * @param {unknown} query 关键词（非字符串 / 空 = 不过滤）
 * @returns {string[]} 命中项（保持服务端顺序）
 */
export function filterFamilies(list, query) {
  const all = Array.isArray(list) ? list : [];
  const q = typeof query === "string" ? query.trim().toLowerCase() : "";
  if (!q) return all;
  return all.filter((name) => String(name ?? "").toLowerCase().includes(q));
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

/**
 * 字面（face）→ 瘦身投影。
 *
 * 为什么投影：服务端把整个 `Face` 结构原样吐出来，单条 1.7KB（copyright 全文、
 * localizedNames 多语言数组、panose 十元组、scripts/features 列表、previewPath…）。
 * `list_fonts{limit:50}` 因此是 86.6KB，`limit=200` 是 388.8KB —— Agent 只是想
 * 「看看库里有什么」，一次调用却先吃掉几十 KB 上下文。
 *
 * 留下的 10 个字段覆盖了实际会用到的全部判断：是谁（family/style/weight/italic）、
 * 在不在（active）、能不能动（deactivatable/source）、去哪找（path/id/postscriptName）。
 * 想要全量就显式 `full: true`。
 *
 * @param {object} raw 服务端返回的字面对象
 * @returns {object} 10 字段投影
 */
export function projectFace(raw) {
  const f = raw && typeof raw === "object" ? raw : {};
  return {
    id: typeof f.id === "string" ? f.id : "",
    family: typeof f.family === "string" ? f.family : "",
    style: typeof f.style === "string" ? f.style : "",
    weight: typeof f.weight === "number" ? f.weight : Number(f.weight) || 0,
    italic: f.italic === true,
    active: f.active === true,
    path: typeof f.path === "string" ? f.path : "",
    postscriptName: typeof f.postscriptName === "string" ? f.postscriptName : "",
    deactivatable: f.deactivatable === true,
    source: typeof f.source === "string" ? f.source : "",
  };
}

/**
 * 快照 → 瘦身投影：`entries` 从明细数组降级成**条目数**。
 *
 * 实测 `GET /snapshots` 是 188KB（一份全量快照就有 960+ 条 entry，每条带
 * family/key/style/system）。`list_snapshots` 的用途只是「我有哪些快照」，
 * 条目明细是 `apply_snapshot` 才需要的，所以默认不搬。
 *
 * @param {object} raw 服务端返回的快照对象
 * @returns {{name: string, createdAt: number|null, entries: number}}
 */
export function projectSnapshot(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  return {
    name: typeof s.name === "string" ? s.name : "",
    createdAt: typeof s.createdAt === "number" ? s.createdAt : null,
    entries: Array.isArray(s.entries) ? s.entries.length : 0,
  };
}

/**
 * `uninstall_plugin` 的路径守卫：**只有「插件根目录下一层」才允许删**。
 *
 * 这是整个 MCP 里唯一会 `rm -rf` 的地方，所以守卫写得比需要的更死：
 *   · 空 → 服务端没给 dir，删什么都不知道；
 *   · 含 `..` → 不解析，绕不过去的简单；
 *   · 父目录的 basename 必须是 `plugins` → 服务端 `dir` 形如
 *     `…\FontManager\plugins\FM-ADOBE-FONT__helloooooseff`，插件根 = `dirname(dir)`；
 *   · 父目录必须真实存在且是目录 → 防止拿一个拼错的路径当根。
 * 任何一条不满足都拒删并说明原因（Agent 会把这句话转给用户）。
 *
 * @param {string} rawDir 服务端返回的插件目录
 * @param {{statDir?: (p: string) => {isDirectory(): boolean}}} deps 注入 statSync 以便单测
 * @returns {{ok: true, dir: string} | {ok: false, reason: string}}
 */
export function checkPluginDir(rawDir, { statDir = (p) => fs.statSync(p) } = {}) {
  const dir = typeof rawDir === "string" ? rawDir.trim() : "";
  if (dir === "") {
    return { ok: false, reason: "是空的（服务端没回 dir 字段，可能插件没装好）" };
  }
  if (dir.includes("..")) {
    return { ok: false, reason: "路径里带 `..`，不做任何解析以免删到别处" };
  }
  if (!path.isAbsolute(dir)) {
    return { ok: false, reason: "不是绝对路径，MCP 的工作目录不可靠，不敢删" };
  }
  const parent = path.dirname(dir);
  if (parent === dir) {
    return { ok: false, reason: "是盘根而不是插件目录" };
  }
  if (path.basename(parent).toLowerCase() !== "plugins") {
    return {
      ok: false,
      reason: `不在插件根目录（…\\FontManager\\plugins）的下一层，它的父目录是「${path.basename(
        parent
      )}」`,
    };
  }
  let st = null;
  try {
    st = statDir(parent);
  } catch (e) {
    return {
      ok: false,
      reason: `父目录不存在或读不了（${(e && e.code) || (e && e.message) || String(e)}）`,
    };
  }
  if (!st || typeof st.isDirectory !== "function" || !st.isDirectory()) {
    return { ok: false, reason: "父目录不是一个真实目录" };
  }
  return { ok: true, dir };
}

// ───────────────────────────── HTTP ─────────────────────────────

/**
 * 服务端路由 → MCP 工具名（`null` = 这条路由不对外暴露）。
 *
 * @param {string} rest `/api/v1` 之后的部分，可能带 `?query`
 * @returns {string|null} 工具名，或 null
 */
function toolForRoute(rest) {
  const rawRoute = typeof rest === "string" ? rest : "";
  if (rawRoute === "") return null;
  const cut = rawRoute.search(/[?#]/);
  const route = (cut === -1 ? rawRoute : rawRoute.slice(0, cut)).replace(/\/+$/, "");
  const query = cut === -1 ? "" : rawRoute.slice(cut);
  if (route === "/fonts/families") return "list_families";
  if (route === "/fonts/activate") return "activate_fonts";
  if (route === "/fonts/deactivate") return "deactivate_fonts";
  if (route === "/fonts") {
    return /[?&]q=/.test(query) ? "list_fonts{query:…}" : "list_fonts";
  }
  if (route === "/snapshots") return "list_snapshots";
  if (/^\/snapshots\/[^/]+\/apply$/.test(route)) return "apply_snapshot{name}";
  if (/^\/snapshots\/[^/]+$/.test(route)) return "delete_snapshot{name}";
  if (route === "/plugins") return "list_plugins";
  if (route === "/plugins/install") return "install_plugin";
  if (/^\/plugins\/[^/]+\/enable$/.test(route)) return "set_plugin_enabled";
  if (route === "/runtimes") return "list_runtimes";
  if (route === "/health") return "api_health";
  if (route === "/curation/rating") return "rate_font";
  return null;
}

/**
 * 服务端错误文案 → MCP 术语。
 *
 * 服务端不知道自己被谁调用，报错里教的是 REST 语法：「先用 GET /api/v1/fonts?q= 查一下
 * 准确名字」。Agent 会把这句话**原样**转给用户，而用户手里只有 MCP 工具名 —— 照着
 * REST 路径去试什么也做不成。所以在这里翻译一次：路由 → 工具名，并抹掉行首残留的
 * HTTP 动词（「先用 GET list_fonts{query:…}」读着别扭）。
 *
 * 长路由先匹配：「/fonts/families」不能被「/fonts」抢走，所以走的是「整段取出来再查表」，
 * 不是一串 replace。
 *
 * @param {string} text 服务端原话
 * @returns {string} 换过术语的文案（没有 REST 路由时原样返回）
 */
export function humanizeServerError(text) {
  const src = typeof text === "string" ? text : "";
  if (src === "" || !src.includes("/api/v1")) return src;
  const mapped = src.replace(
    /\/api\/v1(\/[^\s，。；、）)\]}"'」]*)?/gi,
    (whole, rest) => toolForRoute(rest || "") || whole
  );
  return mapped.replace(
    /\b(?:GET|POST|PUT|DELETE|PATCH)\s+(?=(?:list_|activate_|deactivate_|apply_|delete_|set_|install_|uninstall_|api_health|rate_|fonts_by_))/g,
    ""
  );
}

async function call(method, route, body) {
  const { api, path: apiPath } = resolveApi();
  const { base, token } = api;
  let res;
  try {
    res = await fetch(base + route, {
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
  } catch (e) {
    // 2026-11-30 QA 复核：这里原来直接放行 fetch 的原始异常，用户只看到
    // 「出错了：fetch failed」—— 不知道连的是哪个端口、读的是哪份 api.json，
    // 也就没法判断是「主程序关了」还是「环境变量指着一份残留文件」。
    // 所以补上 base + api.json 实路径 + 下一步，并把原始异常挂到 cause 上（不吞）。
    const cause = e && e.cause ? e.cause : e;
    const why =
      (cause && (cause.code || cause.message)) || (e && e.message) || String(e);
    throw new Error(
      `连不上 ${base}（api.json = ${apiPath}，底层错误：${why}）；` +
        "主程序可能已退出，或这份 api.json 是上次运行留下的残留 —— " +
        "打开 FontManager 后重试，或删掉该文件让 MCP 重新发现",
      { cause: e }
    );
  }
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
    // 服务端教的是 REST 语法，用户手里只有工具名 —— 翻译一次再抛（见 humanizeServerError）。
    const humanized = humanizeServerError(detail);
    const clipped =
      humanized.length > ERROR_BODY_LIMIT
        ? `${humanized.slice(0, ERROR_BODY_LIMIT)}…（已截断）`
        : humanized;
    throw new Error(`HTTP ${res.status}${clipped ? `：${clipped}` : ""}`);
  }
  return data;
}

// ───────────────────────────── 工具定义 ─────────────────────────────

const TOOLS = [
  {
    name: "list_fonts",
    description:
      "查字体库里的字体。可按关键词（字族/样式/文件名/PostScript 名）、字族名、版权分类筛选。默认返回瘦身版（每个字面只给 id/family/style/weight/italic/active/path/postscriptName/deactivatable/source）—— 全量原始字段单条约 1.7KB，50 条就是 86KB，会吃掉一大段会话上下文；要 copyright/localizedNames/panose 等全部字段时传 full:true。分页用 limit + offset。",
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
        full: {
          type: "boolean",
          description:
            "true = 返回服务端原始全量字面字段（含 copyright/localizedNames/panose/previewPath 等）；默认 false",
        },
      },
    },
  },
  {
    name: "list_families",
    description:
      "列出字族名（去重）。想知道某个字族的准确名字时先用它。⚠ 默认只回前 200 条并分页 —— 整表实测 4215 条 / 88KB，全量透传会吃掉一大段会话上下文。要找某个字族请传 query（大小写无关的子串匹配），要翻页用 limit + offset，确实要看全表才传 full:true。",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "关键词，大小写无关的子串匹配（例：query:\"思源\" 或 query:\"noto\"）。找单个字族优先用它，比翻页快得多",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: MAX_LIST_LIMIT,
          description: `最多返回几条，默认 ${MAX_LIST_LIMIT}，上限 ${MAX_LIST_LIMIT}`,
        },
        offset: {
          type: "integer",
          minimum: 0,
          description: "跳过前几条，配合 limit 翻页（默认 0）",
        },
        full: {
          type: "boolean",
          description:
            "true = 一次返回全部字族名（实测 4215 条 / 约 88KB，占很多上下文）；默认 false。只建议在需要「全表统计」时用",
        },
      },
    },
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
    description:
      "列出快照。默认只回 name / createdAt / entries（条目数）—— 服务端原始响应带整份 entries 明细（一份全量快照就 960+ 条，整表 188KB）；要看明细传 full:true。",
    inputSchema: {
      type: "object",
      properties: {
        full: {
          type: "boolean",
          description:
            "true = 返回服务端原始快照对象（含每条的 family/key/style/system 明细）；默认 false",
        },
      },
    },
  },
  {
    name: "take_snapshot",
    description:
      "新建快照。不传 families 就收录**当前已启用的全部字体**（这是「全量快照」，应用它能把库还原到这个状态）；传了就只收这些字族（这种「局部快照」应用时会把快照之外的库内字体停用，小心）。返回只给 {ok,name,entries} 条目数，不回整份快照表。",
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
      "把某个快照应用到当前字体库。⚠ 破坏性：它按「快照即全集」执行 —— **快照之外、当前已启用的库内字体会被全部停用**（实测一份单字族快照能把约 960 个字面一次停掉），系统字体不动。所以：① 想「还原到某个状态」请用全量快照（take_snapshot 不传 families）；② 应用前先 take_snapshot 建一份当前状态的全量快照当退路。返回 report.deactivated > 0 时会有 warning + 恢复指引。已知限制：同名重复副本会多启用一份，详见 README。",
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
  {
    name: "list_plugins",
    description:
      "列出已安装的插件及启停 / 报错状态。默认返回瘦身版（id/name/version/enabled/bundled/interpreter/error/dir/menus，menus 按挂点分组只留短标签），避免插件描述把会话撑爆；需要 hooks、权限、完整描述时传 full:true。要停用/启用插件前先用它确认准确 id。",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "按插件 id 或名字模糊过滤（大小写无关）",
        },
        full: {
          type: "boolean",
          description:
            "true = 返回服务端原始全量数据（含上千字的 description、hooks、permissions、requirements）；默认 false",
        },
      },
    },
  },
  {
    name: "set_plugin_enabled",
    description:
      "启用或停用插件（对应插件中心的开关）。enabled 省略 = 启用，显式 false = 停用。注意：这是「停用」，插件仍留在磁盘上。",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "插件 id（用 list_plugins 查准确值）" },
        enabled: {
          type: "boolean",
          description: "true/省略 = 启用；false = 停用",
        },
      },
      required: ["id"],
    },
  },
  {
    name: "uninstall_plugin",
    description:
      "彻底卸载插件：先停用，再删掉插件目录（磁盘上的文件一起消失）。⚠ 不可撤销，且本地 API 没有 uninstall 路由，这是 MCP 层直接删目录 —— 所以必须传 confirm:true 才动手，调用前请把插件名念给用户确认。confirm 只认 JSON 布尔 true：\"true\" / \"yes\" / 1 这类一律拒，而且一个请求都不会发。内置插件（bundled:true）一律拒删，只能停用。只允许删「插件根目录（…\\FontManager\\plugins）的下一层」，路径为空 / 带 .. / 不在插件根下 / 是根目录本身一律拒删。返回体里的 stopped 说明「当时它是否在运行、已被先停用」。想留着以后再用请改用 set_plugin_enabled{enabled:false}（只是停用）。",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "插件 id（用 list_plugins 查准确值）" },
        confirm: {
          type: "boolean",
          description:
            "必须显式传 JSON 布尔 true 才会真的删；不传 / false / 字符串 \"true\" / \"yes\" / 数字 1 都只报错不动手",
        },
      },
      required: ["id", "confirm"],
    },
  },
  {
    name: "install_plugin",
    description:
      "从本地 zip 包安装或更新插件（写入插件目录，插件正在运行的话会自动重启）。只接受 .zip 绝对路径。装完默认**未启用**，返回体里的 hint 会说怎么开。",
    inputSchema: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "插件 zip 包的绝对路径，例如 C:\\\\Users\\\\me\\\\Downloads\\\\FM-ADOBE-FONT.zip",
        },
      },
      required: ["path"],
    },
  },
  {
    name: "list_runtimes",
    description:
      "列出插件运行时（Python / Node.js）：内置版本与体积（bundledVersion 为 null = 还没下载）、系统里能找到的版本（systemVersion）、以及被哪些插件占用（pluginsUsing / pluginsRunning）。插件跑不起来时先看它：缺运行时通常就体现在这里。",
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
      const full = parseBool(args.full, "full", false);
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
      const out = full
        ? {
            ...data,
            full: true,
            note:
              "full=true：字面字段原样返回（含 copyright/localizedNames/panose/scripts 等，" +
              "单条约 1.7KB）。只看「有什么、在不在」时用默认瘦身视图更省上下文。",
          }
        : {
            ...data,
            faces: page.map(projectFace),
            slim: true,
            note:
              "已瘦身：每个字面只给 id/family/style/weight/italic/active/path/postscriptName/" +
              "deactivatable/source。要全部原始字段传 full:true。",
          };
      if (typeof total === "number" && total > offset + page.length) {
        out.hasMore = true;
        out.nextOffset = offset + page.length;
      }
      return out;
    }
    case "list_families": {
      // 服务端 `GET /fonts/families` 回的是 `{families:[…], total}`，整表 4215 条 /
      // 约 88KB（`full:true` 实测 88,202 B，即服务端 87,959 B + 本层 pretty-print 与
      // total/full/note）—— 而 Agent 通常只想知道「某个字族的
      // 准确名字」。所以这一条和 list_fonts 同口径：query 定位 + limit/offset 分页，
      // 默认只回 200 条；确实要全表才传 full:true（那时也把体积代价写在 note 里）。
      const limit = parseLimit(args.limit, { def: MAX_LIST_LIMIT });
      const offset = parseOffset(args.offset);
      const full = parseBool(args.full, "full", false);
      const data = await call("GET", "/fonts/families");
      const all = Array.isArray(data.families) ? data.families : [];
      const hit = filterFamilies(all, args.query);
      const filteredBy = typeof args.query === "string" ? args.query.trim() : "";
      if (full) {
        return {
          total: hit.length,
          full: true,
          families: hit,
          note:
            `full=true：字族名全集原样返回（服务端整表 ${all.length} 条 / 约 88KB，` +
            "会吃掉一大段会话上下文）。" +
            (filteredBy
              ? `已按「${filteredBy}」过滤，total 是过滤后的条数；`
              : "") +
            "只是想知道某个字族的准确名字，用 query 定位比这个省几十倍上下文。",
        };
      }
      const page = hit.slice(offset, offset + limit);
      const out = {
        total: hit.length,
        families: page,
        hasMore: false,
        slim: true,
        note:
          `已瘦身：分页返回 ${page.length} 条（limit=${limit}，offset=${offset}，` +
          `默认 limit=${MAX_LIST_LIMIT}），整表${
            filteredBy ? `匹配「${filteredBy}」的` : ""
          }共 ${hit.length} 条。按名字找字族请用 query；确实要全表才传 full:true（约 88KB）。`,
      };
      if (hit.length > offset + page.length) {
        out.hasMore = true;
        out.nextOffset = offset + page.length;
        out.note += `要下一页请传 offset=${offset + page.length}。`;
      }
      return out;
    }
    case "activate_fonts":
      return call("POST", "/fonts/activate", {
        families: parseStringArray(args.families),
      });
    case "deactivate_fonts":
      return call("POST", "/fonts/deactivate", {
        families: parseStringArray(args.families),
      });
    case "list_snapshots": {
      // 整表 188KB 里 99% 是 entries 明细，而「我有哪些快照」只需要名字 / 时间 / 条目数。
      const data = await call("GET", "/snapshots");
      const all = Array.isArray(data.snapshots) ? data.snapshots : [];
      const full = parseBool(args.full, "full", false);
      if (full) {
        return {
          total: all.length,
          full: true,
          snapshots: all,
          note:
            "full=true：entries 明细原样返回（一份全量快照就 960+ 条，整表可达上百 KB）。",
        };
      }
      return {
        total: all.length,
        full: false,
        slim: true,
        snapshots: all.map(projectSnapshot),
        note:
          "已瘦身：只给 name / createdAt / entries（条目数），不回 entries 明细。" +
          "要看明细传 full:true；想「还原到某个状态」请应用全量快照（take_snapshot 不传 families 建的那种）。",
      };
    }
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
      const data = await call("POST", "/snapshots", { name, families: clean });
      // 服务端回的是「整份快照表」（全量快照那次回 336KB），而调用方只想知道
      // 「建成了没、收了多少条」—— 所以只挑本次新建的那份，取条目数。
      const all = Array.isArray(data.snapshots) ? data.snapshots : [];
      const hit = all.find((s) => s && String(s.name) === name);
      return {
        ok: data.ok !== false,
        name,
        entries: hit && Array.isArray(hit.entries) ? hit.entries.length : 0,
        slim: true,
        note:
          "已瘦身：只回新建这份的条目数，不回整份快照表（全量快照那次原始响应 336KB）。" +
          "要看全部快照用 list_snapshots，要看 entries 明细用 list_snapshots{full:true}。" +
          (clean.length === 0
            ? ""
            : "注意这份是「局部快照」：应用它会把快照之外的库内字体停用。"),
      };
    }
    case "apply_snapshot": {
      const name = parseName(args.name, "name");
      const data = await call(
        "POST",
        `/snapshots/${encodeURIComponent(name)}/apply`,
        {}
      );
      // 「快照即全集」这条语义对调用方是隐形的：report 里只有一个数字，用户看不到
      // 「我刚刚停掉了 960 个字面」。所以 deactivated > 0 时必须显式喊出来 + 给退路。
      const report =
        data && typeof data.report === "object" && data.report !== null
          ? data.report
          : {};
      const deactivated =
        typeof report.deactivated === "number" ? report.deactivated : 0;
      if (deactivated > 0) {
        return {
          ...data,
          warning:
            `这次应用停用了 ${deactivated} 个「不在快照里、原本已启用」的字体 ——` +
            "apply_snapshot 的语义是「快照即全集」，不是增量合并。",
          hint:
            "要恢复：① 立刻 take_snapshot（不要传 families）建一份当前状态的全量快照，" +
            "再 apply_snapshot 应用回去；② 如果之前已有全量快照，直接应用那一份。" +
            "下次应用前建议先建全量快照当退路。",
        };
      }
      return data;
    }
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
    case "list_plugins": {
      // 服务端没有 query 参数，也没有「瘦身」开关 —— 两件事都在 MCP 层做。
      const data = await call("GET", "/plugins");
      const all = Array.isArray(data.plugins) ? data.plugins : [];
      const total = typeof data.total === "number" ? data.total : all.length;
      const hit = filterPlugins(all, args.query);
      const full = parseBool(args.full, "full", false);
      const filteredBy = typeof args.query === "string" ? args.query.trim() : "";
      if (full) {
        return {
          total,
          matched: hit.length,
          full: true,
          plugins: hit,
          note:
            "full=true：这里是服务端原始全量数据（description 可能上千字，还带 hooks/permissions/requirements）。" +
            (filteredBy ? `已按「${filteredBy}」过滤，total 是过滤前总数。` : ""),
        };
      }
      return {
        total,
        matched: hit.length,
        full: false,
        plugins: hit.map(projectPlugin),
        note:
          "已瘦身：只给 id/name/version/enabled/bundled/interpreter/error/dir/menus" +
          "（menus 按挂点分组，只留短标签）。要看 description/hooks/permissions 等原始字段传 full:true；" +
          "error 非 null = 插件报错，配 list_runtimes 看是否缺运行时。" +
          (filteredBy ? `已按「${filteredBy}」过滤，total 是过滤前总数。` : ""),
      };
    }
    case "set_plugin_enabled": {
      const id = parseName(args.id, "id");
      const enabled = parseBool(args.enabled, "enabled", true);
      // 先查一遍插件表，原因有二：
      //   ① 服务端 enable 对未知 id 报的是「没找到插件「x」；目录：…」，把内部目录糊到用户脸上；
      //   ② 服务端 disable 走的是 `let _ = disable(id)`（故意吞错），**未知 id 也会回 ok:true** ——
      //      「停用了一个不存在的插件」会被当成成功。这是 MCP 层唯一能拦住的地方。
      const data = await call("GET", "/plugins");
      const all = Array.isArray(data.plugins) ? data.plugins : [];
      const target = all.find((p) => p && String(p.id) === id);
      if (!target) {
        const known = all
          .map((p) => String(p?.id ?? ""))
          .filter(Boolean)
          .slice(0, 10);
        throw new Error(
          `没有 id 为「${id}」的插件，什么都没改；先用 list_plugins 查准确 id` +
            (known.length
              ? `（现有 ${all.length} 个：${known.join(" / ")}${
                  all.length > known.length ? " …" : ""
                }）`
              : "（当前一个插件都没装）")
        );
      }
      const wasEnabled = target.enabled === true;
      if (wasEnabled === enabled) {
        // 状态已经是目标值：不要空跑一次。enabled 时服务端会回「这个插件已经在运行」，
        // 听起来像失败；实际用户的目的已达成，所以直接确认 + 说明。
        return {
          ok: true,
          id,
          enabled,
          changed: false,
          name: typeof target.name === "string" ? target.name : "",
          note:
            `插件「${target.name ?? id}」本来就是${enabled ? "启用" : "停用"}状态，没有重复操作。` +
            (enabled && target.running === false
              ? "注意：它的进程当前没在跑（running=false），要重启请先 set_plugin_enabled{enabled:false} 再置 true。"
              : ""),
        };
      }
      return call("POST", `/plugins/${encodeURIComponent(id)}/enable`, { enabled });
    }
    case "uninstall_plugin": {
      const id = parseName(args.id, "id");
      // N1：这是整个 MCP 唯一不可撤销的操作，所以 confirm **只认严格布尔 true**。
      // 以前这里复用 parseBool()，于是 confirm:"yes" / confirm:1 / "true" 全被当成
      // 「同意」，Agent 顺手补一个字符串就真把插件目录删了（实测 ok:true、目录消失）。
      // 「说句话确认一下」不能变成「删库」，所以这里不做任何宽容转换 —— 也不用
      // parseBool（它给 enabled/full 用的宽容语义保持不变）。
      if (args.confirm !== true) {
        const why =
          args.confirm === undefined || args.confirm === null
            ? "没传 confirm"
            : `confirm 只接受布尔 true，收到的是 ${JSON.stringify(args.confirm)}`;
        throw argError(
          `uninstall_plugin 会删除插件目录（不可撤销，删了要重新装），${why}，什么都没删。` +
            `确认要删「${id}」请显式传 confirm:true（JSON 布尔值，不是 "true" 字符串）；` +
            `只是想去掉这个插件请用 set_plugin_enabled{id,enabled:false} —— 那只是停用，目录留着`
        );
      }
      const data = await call("GET", "/plugins");
      const all = Array.isArray(data.plugins) ? data.plugins : [];
      const target = all.find((p) => p && String(p.id) === id);
      if (!target) {
        const known = all
          .map((p) => String(p?.id ?? ""))
          .filter(Boolean)
          .slice(0, 10);
        throw new Error(
          `没有 id 为「${id}」的插件，什么都没删；先用 list_plugins 查准确 id` +
            (known.length
              ? `（现有 ${all.length} 个：${known.join(" / ")}${
                  all.length > known.length ? " …" : ""
                }）`
              : "（当前一个插件都没装）")
        );
      }
      // N4：内置插件（bundled:true）随程序安装、由程序自己维护，删了升级也补不回来，
      // 而且它的目录本来就不归用户管 —— 一律拒删，只允许停用。放在路径守卫之前：
      // 这类插件根本不该走到「能不能删这个路径」那一步。
      if (target.bundled === true) {
        throw new Error(
          `拒删：「${id}」（${target.name ?? id}）是**内置插件**（bundled:true），` +
            "随程序安装、由程序自己维护，删掉后升级也补不回来。什么都没动；" +
            "不想用它请 set_plugin_enabled{id,enabled:false} 停用（目录留着，随时能再开）"
        );
      }
      // 先校验路径再停用：路径不合法时不该把一个好好的插件停掉却删不掉。
      const guard = checkPluginDir(target.dir);
      if (!guard.ok) {
        throw new Error(
          `拒删：「${id}」（${target.name ?? id}）的插件目录` +
            `${target.dir ? `「${target.dir}」` : ""}${guard.reason}。什么都没改；` +
            "要清掉它请去插件中心手动卸载，或先 set_plugin_enabled{enabled:false} 停用"
        );
      }
      // N2：插件当时在跑的话要先停用再删（Windows 上文件被占用会整片删失败）。
      // 这一步以前是「静默发生」的 —— 返回体里只有 {ok,id,removed,note}，Agent 不知道
      // 自己刚把一个正在运行的插件停了，用户问「它怎么没反应了」也答不上来。
      let stopped = false;
      if (target.enabled === true) {
        await call("POST", `/plugins/${encodeURIComponent(id)}/enable`, {
          enabled: false,
        });
        stopped = true;
      }
      try {
        fs.rmSync(guard.dir, { recursive: true, force: false });
      } catch (e) {
        const code = (e && e.code) || "";
        const why =
          code === "EBUSY" || code === "EPERM" || code === "EACCES"
            ? "文件被占用或没有权限（插件进程可能还没退干净，或目录在别的程序里打开着），" +
              "关掉相关程序后重试，或去插件中心手动卸载"
            : (e && e.message) || String(e);
        throw new Error(
          `插件「${id}」${stopped ? "已停用" : "未在运行"}，但删目录失败：` +
            `${why}（目录：${guard.dir}）`
        );
      }
      return {
        ok: true,
        id,
        stopped,
        removed: guard.dir,
        note:
          (stopped
            ? "该插件当时在运行，已先停用（enabled:false）再删除目录，进程随之退出。"
            : "该插件当时未启用，没有额外停用动作，直接删了目录。") +
          "插件中心可能仍显示它，重扫后消失；要重新装就再用 install_plugin。",
      };
    }
    case "install_plugin": {
      // 路径校验全在 MCP 层做完再发请求：服务端也会校验，但三种错都回 HTTP 400，
      // Agent 分不清该改什么。返回值原样透传（含 restarted —— 装的是在跑的插件时会自动重启）。
      const zip = parseZipPath(args.path);
      const data = await call("POST", "/plugins/install", { path: zip });
      // F7：装完默认是**未启用**的，但返回体里没这句话 —— Agent 装完就报「好了」，
      // 用户回到 PS 里发现字体套不上。服务端若明确回了 enabled:true 就不劝了。
      const enabled = data && typeof data.enabled === "boolean" ? data.enabled : false;
      if (enabled) return data;
      return {
        ...data,
        hint:
          "安装完成，但插件默认**未启用**（enabled:false）。要现在启用请调 " +
          "set_plugin_enabled{id:<插件 id>,enabled:true}；准确 id 用 list_plugins 查。",
      };
    }
    case "list_runtimes": {
      // 运行时列表本身不大（两个条目约 0.6KB），直接透传，只补一个明确的 total。
      const data = await call("GET", "/runtimes");
      const list = Array.isArray(data.runtimes) ? data.runtimes : [];
      return {
        total: typeof data.total === "number" ? data.total : list.length,
        runtimes: list,
      };
    }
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
