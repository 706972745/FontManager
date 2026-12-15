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
 * 1.5.0 这轮修的两条（都是「静默失败」那一类，比报错更难查）：
 *   · `license` 白名单原来是 `["free","paid","timelimited","unknown"]`，而服务端 2.8.7 的
 *     版权分类真值是 `copyrightClass ∈ {free_commercial:957, free_personal:184, paid:38,
 *     unknown:5391}`（另有 325 面 copyrightClass 为空，任何分类都查不到）。于是
 *     `license=free` 恒返回 `total:0`、`timelimited` 也是 0 —— Agent 拿到一个「看起来
 *     正常」的空集合，就会答「你库里没有免费商用字体」。现在白名单对齐真值，`free`
 *     保留成**聚合别名**（= free_commercial + free_personal，旧的调用不会突然报错），
 *     `timelimited` 明确拒绝并指路；`fonts_by_license` 另外报 `coverage`（未分类缺口）。
 *   · `install_plugin` 撞上「插件正在运行 → 二进制被占用（os error 32）」，以前只把
 *     服务端那句 HTTP 400 原样甩出来 —— 而那一刻 **plugin.json 已经被覆盖成新版本、
 *     可执行文件还是旧的**，`list_plugins` 还报 `error:null`，插件的状态就这么坏掉了。
 *     现在是「检测 → 自动停用 → 轮询到 running=false → 重试一次 → 恢复启用」，
 *     仍然失败也把「半更新」风险明确喊出来。
 *
 * 1.6.0 这轮修的是「写完不回读、做没做看不出来」（16 工具全量矩阵暴露的 D1–D8）：
 *   · D4 删 / 应用一个**不存在**的快照时，服务端只说「没有名为 X 的快照」，不说**有哪些** ——
 *     Agent 只能让用户自己去看，或瞎猜一个名字再试。现在失败后先 `GET /snapshots`，
 *     把现有名字（最多 10 个 + `共 N 份`）拼进错误文案。
 *   · D5 `rate_font` 写完立刻**回读** `GET /curation` 校验 `ratings[family]` 是否等于刚写的
 *     星数（`stars:0` 则要求该键消失），不一致就回 `verified:false` + `warning`；
 *     并补上第 17 个工具 `list_curation` —— 16 个工具里此前**没有任何**整理数据的读工具，
 *     而 `GET /api/v1/curation` 本来就是只读的。
 *   · D6 启停前后**点名**被跳过的系统字体（以前只有 `skippedSystem: N` 一个数字，
 *     Agent 只能说「跳过了一些系统字体」）；预检失败只降级，不让主操作失败。
 *   · D7 `take_snapshot` 建之前查同名：命中就回 `overwritten:true` + 旧条目数 / 旧建立时间
 *     （以前同名**静默覆盖**，旧快照连一句招呼都没有）。
 *   · D8 请求的字族**全部已是目标状态**时干脆**不发写请求**，回 `changed:false` +
 *     `alreadyActive` / `alreadyInactive`（以前启一个已启用的字族也回 `{ok,active:true}`，
 *     看不出其实什么都没做）。
 *   D1–D3 是纯文档：`take_snapshot` 的真实返回形状写回描述；`full` / `enabled` 的**宽容布尔**
 *   与 `limit` / `offset` 的**数字字符串**边界写进 schema 与 README（实现本来就有意宽容，
 *   只是从没写在 Agent 能看到的地方）。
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
const SERVER_INFO = { name: "fontmanager", version: "1.6.0" };

/** `GET /fonts` 的默认/上限页大小。 */
export const DEFAULT_LIST_LIMIT = 50;
/** 硬上限：一次 2000 条 = 3.4MB，足够撑爆会话上下文，所以 MCP 层只放到 200。 */
export const MAX_LIST_LIMIT = 200;
/** 服务端 `limit` 的封顶值（`api.rs::list_fonts` 里 `.min(2000)`）。 */
const SERVER_PAGE_MAX = 2000;
/** 拉大分类时的安全页数上限：超过就返回 truncated，不装作拉全了。 */
const LICENSE_MAX_PAGES = 20;
const ERROR_BODY_LIMIT = 800;

/**
 * 服务端 `copyrightClass` 的四个真值（2.8.7 实测：free_commercial 957 面 /
 * free_personal 184 / paid 38 / unknown 5391，另有 325 面 copyrightClass 为空）。
 *
 * 1.4.0 及以前这里是 `["free","paid","timelimited","unknown"]` —— 与服务端完全对不上：
 * `license=free` 恒返回 `total:0`（服务端没有这个分类），`timelimited` 同样是 0。
 * 服务端对不认识的分类不报错、只回空集合，于是「空」看起来和「真的没有」一模一样。
 */
export const LICENSE_CLASSES = ["free_commercial", "free_personal", "paid", "unknown"];

/**
 * `free` **不是**服务端的分类，是 MCP 层的聚合别名。
 *
 * 为什么留：1.4.0 之前所有文档、Prompt、Agent 记忆里都在用 `license:"free"`
 * （「我的字体能免费商用吗」是最常见的问法）。直接删掉会让老调用变成硬错误 ——
 * 「沉默的空」刚修完又换成「突然失败」并不更好。所以它是别名：
 * `free` = `free_commercial` + `free_personal`（实测 957 + 184 = 1141 面）。
 */
export const LICENSE_ALIAS = "free";

/** 工具 schema 里 `license` 的枚举值：别名在前（最常用），随后是服务端四个真值。 */
export const LICENSES = [LICENSE_ALIAS, ...LICENSE_CLASSES];

/**
 * 别名 → 要扫的分类列表；真值 → 它自己。
 * @param {string} license `parseLicense()` 的返回值
 * @returns {string[]} 需要逐个扫描的服务端分类（至少 1 个）
 */
export function licenseClasses(license) {
  if (license === LICENSE_ALIAS) return ["free_commercial", "free_personal"];
  return [license];
}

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
    else if (/^InstallLocation$/i.test(name)) {
      // Windows 卸载项可能把外层双引号一起写入安装路径。
      block.installLocation = value.replace(/^"(.*)"$/, "$1");
    }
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

/**
 * `license`：只认服务端的四个真值 + `free` 这个聚合别名。非法值过去会静默返回空集合。
 *
 * 两条「必须明说」的分支（1.5.0）：
 *   · `timelimited` 是 1.4.0 白名单里的幽灵分类，服务端根本没有 —— 它恒为空。
 *     静默回空正是「Agent 答错话」的源头，所以这里直接拒绝并指路到 `free`；
 *   · 其它非法值（`xyz` / `expired`）也报错，文案里列出全部可取值。
 *
 * @param {unknown} raw 调用方传的 license
 * @param {string} [name] 参数名（错误文案里用）
 * @returns {string} 归一化后的小写取值（可能是别名 `free`）
 */
export function parseLicense(raw, name = "license") {
  const all = LICENSES.join(" / ");
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    throw argError(
      `${name} 不能为空，只能是 ${all}` +
        `（free = free_commercial + free_personal 的聚合别名）`
    );
  }
  const v = String(raw).trim().toLowerCase();
  if (LICENSES.includes(v)) return v;
  if (v === "timelimited") {
    throw argError(
      `${name}「timelimited」在**服务端没有这个分类**，这个取值恒为空（` +
        "服务端 copyrightClass 只有 free_commercial / free_personal / paid / unknown）；" +
        `要找免费字体请用 ${name}:"${LICENSE_ALIAS}"` +
        "（= free_commercial + free_personal 的聚合别名），或按需精确到其中一类"
    );
  }
  throw argError(
    `${name}「${raw}」不认识，只能是 ${all}` +
      `（free = free_commercial + free_personal 的聚合别名）`
  );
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
 * Agent 平时只需要「叫什么、开没开、进程在不在、有没有报错」，所以默认只给这
 * 10 个字段；需要 hooks / 权限 / 描述时显式传 `full: true`（那时返回服务端原始对象）。
 *
 * `running` 是 1.5.0 补的第 10 个字段：服务端 `GET /plugins` 本来就有它（本机
 * `FM-ADOBE-FONT`：`enabled:true, running:true, version:"0.4.0"`），以前投影把它丢了，
 * 于是 Agent 只能看到 `enabled:true` 就说「插件在跑」—— 而 enabled 与进程是否真的活着
 * 是两件事（进程崩了 enabled 还是 true），`install_plugin` 的文件占用问题也只由 running 解释。
 */
export function projectPlugin(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  return {
    id: typeof p.id === "string" ? p.id : "",
    name: typeof p.name === "string" ? p.name : "",
    version: typeof p.version === "string" ? p.version : "",
    enabled: p.enabled === true,
    running: p.running === true,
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
 * 拉完**一个**服务端分类（`free_commercial` / `free_personal` / `paid` / `unknown`）的全部字面。
 *
 * 页大小用服务端封顶值（2000），并留 20 页的安全上限：大分类实测 5391 面（unknown），
 * 3 页就拉完了；撞到上限时返回 `truncated:true`，绝不装作拉全了。
 *
 * 为什么要抽成函数：`fonts_by_license` 与 `list_fonts{license:"free"}`（聚合别名）都要
 * 「逐类拉全量」，两处逻辑必须完全一致，否则同一句问话会得到两个不同的答案。
 *
 * @param {string} licenseClass 服务端分类真值
 * @returns {Promise<{faces: object[], total: number, pages: number, truncated: boolean}>}
 */
async function scanLicenseClass(licenseClass, extras = []) {
  const faces = [];
  let total = 0;
  let pages = 0;
  let truncated = false;
  let offset = 0;
  for (;;) {
    const q = new URLSearchParams({
      license: licenseClass,
      limit: String(SERVER_PAGE_MAX),
      offset: String(offset),
    });
    // 额外的服务端过滤（q / family）：别名聚合时也要带上，否则
    // `list_fonts{license:"free", query:"noto"}` 会静默丢掉 query
    for (const [key, value] of extras) q.set(key, value);
    const data = await call("GET", `/fonts?${q}`);
    const page = Array.isArray(data.faces) ? data.faces : [];
    if (typeof data.total === "number") total = data.total;
    for (const f of page) faces.push(f);
    pages += 1;
    offset += page.length;
    if (page.length === 0 || offset >= total) break;
    if (pages >= LICENSE_MAX_PAGES) {
      truncated = true;
      break;
    }
  }
  return { faces, total, pages, truncated };
}

/**
 * 「全库 / 四个分类」各自的 total —— 每次只取 `limit=1`（只要 total，不搬字面）。
 *
 * 用途是 `fonts_by_license` 的 `coverage`：全库 6895 面里，四个分类合计只覆盖
 * 6570 面，**另有 325 面的 `copyrightClass` 是空**，任何 `license` 都查不到。
 * 不把这个缺口说出来，Agent 会照着「paid 38 面」这类数字去推断全库，结论是错的。
 *
 * 成本：5 个轻量请求（limit=1 的响应只有一个字面 + total），比拉全库便宜两个数量级。
 *
 * @returns {Promise<{faces: number, classified: number, unclassified: number, byClass: Record<string, number>}>}
 */
async function licenseTotals() {
  const readTotal = async (license) => {
    const q = new URLSearchParams({ limit: "1", offset: "0" });
    if (license) q.set("license", license);
    const data = await call("GET", `/fonts?${q}`);
    return typeof data.total === "number" ? data.total : 0;
  };
  const faces = await readTotal("");
  const byClass = {};
  for (const cls of LICENSE_CLASSES) byClass[cls] = await readTotal(cls);
  const classified = LICENSE_CLASSES.reduce((sum, cls) => sum + byClass[cls], 0);
  return { faces, classified, unclassified: Math.max(0, faces - classified), byClass };
}

/**
 * `list_fonts{license:"free"}`：把聚合别名展开成两类，各翻页拉完后在进程内切片。
 *
 * 为什么在进程内拼一次：服务端没有「跨分类」的查询，`license=free` 只会回
 * `total:0`（1.4.0 的静默失败就是这么来的）。而两类实测一共 1141 面
 * （free_commercial 957 + free_personal 184），单个响应体量完全可控，
 * 所以「拉完再切」比「让 Agent 自己去翻两次再人工合并」可靠得多。
 *
 * `total` / `hasMore` / `nextOffset` 与普通分页**同一口径**（total 是两类之和），
 * 这样 Agent 原来那套翻页逻辑不用改。
 *
 * @param {string} license `parseLicense()` 返回的别名值（`free`）
 * @param {{limit: number, offset: number, full: boolean, extras?: Array<[string, string]>}} opts
 *   分页与视图选项；`extras` 是要透传给服务端的额外过滤（`q` / `family`）
 * @returns {Promise<object>} 与 list_fonts 同形状的返回体（多 classes/breakdown/merged）
 */
async function listFontsByAlias(license, { limit, offset, full, extras = [] }) {
  const classes = licenseClasses(license);
  const faces = [];
  const breakdown = {};
  let total = 0;
  let pages = 0;
  let truncated = false;
  for (const cls of classes) {
    const scan = await scanLicenseClass(cls, extras);
    for (const f of scan.faces) faces.push(f);
    total += scan.total;
    breakdown[cls] = scan.total;
    pages += scan.pages;
    truncated = truncated || scan.truncated;
  }
  const page = faces.slice(offset, offset + limit);
  const detail = classes.map((cls) => `${cls} ${breakdown[cls]}`).join(" + ");
  const out = {
    total,
    offset,
    limit,
    license,
    classes,
    breakdown,
    merged: true,
    scannedFaces: faces.length,
    pages,
    truncated,
    faces: full ? page : page.map(projectFace),
    slim: !full,
    note:
      `license:"${license}" 是聚合别名：已把 ${classes.join(" + ")} 两类全部拉下来` +
      `（合计 ${total} 个面 = ${detail}），再按 offset/limit 切片返回 ` +
      `${page.length} 条。要单看某一类请用 license:"${classes[0]}" 或 "${classes[1]}"。` +
      (truncated
        ? `⚠ 有分类撞到 ${LICENSE_MAX_PAGES} 页的安全上限（已拉 ${faces.length}/${total} 面），` +
          "结果不完整，请把 license 精确到某一类重查。"
        : "") +
      (full
        ? "字面字段原样返回（含 copyright/localizedNames/panose 等，单条约 1.7KB）。"
        : "已瘦身：每个字面只给 id/family/style/weight/italic/active/path/postscriptName/" +
          "deactivatable/source。要全部原始字段传 full:true。"),
  };
  if (full) out.full = true;
  if (total > offset + page.length) {
    out.hasMore = true;
    out.nextOffset = offset + page.length;
  }
  return out;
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

// ────────────────────── 插件安装的「运行中」自动修复 ──────────────────────
//
// 2026-11-30 同事实测（140 条报告里最贵的一条）：
//   `install_plugin` 装一个**正在运行**的插件时服务端回
//   `HTTP 400：写 E:\…\plugins\FM-ADOBE-FONT__helloooooseff\adobe-font.exe 失败：
//    另一个程序正在使用此文件，进程无法访问。 (os error 32)`
//   而在这个报错之前，**plugin.json 已经被覆盖成新版本了** —— 也就是磁盘上留着
//   「manifest 是 0.4.1、二进制还是 0.4.0」的半更新，`list_plugins` 还报 `error:null`。
//   用户看到的只有一句 os error 32，既不知道该关掉插件，也不知道自己已经坏了。
//
// 所以这里补一套「检测 → 自动停用 → 轮询 → 重试一次 → 恢复」。
// 三条原则：
//   ① **只重试一次**：再失败就是别的原因（权限、杀软、路径），重试也没用；
//   ② **不盲等固定时长**：停用是异步的（服务端要等子进程退出），必须轮询
//      `running === false` 再动手，等 1 秒就覆盖 exe 等于再撞一次同样的墙；
//   ③ 任何一步失败都要把「半更新」风险说出来，并给可执行的下一步。

/** 「文件被占用」类错误的特征（Windows `os error 32`、中英文系统文案、EBUSY/EPERM）。 */
const FILE_LOCK_SIGNS = [
  /os error 32/i,
  /另一个程序正在使用/,
  /being used by another process/i,
  /\bEBUSY\b/,
  /\bEPERM\b/,
];

/**
 * 这条错误是不是「文件被进程占用」？
 * @param {unknown} message 错误文案
 * @returns {boolean} true = 值得走「停用后重试」的自动修复
 */
export function isFileLockError(message) {
  const text = typeof message === "string" ? message : String(message ?? "");
  if (text === "") return false;
  return FILE_LOCK_SIGNS.some((re) => re.test(text));
}

/**
 * 从服务端错误文案里取出**目标插件目录**（形如 `…\plugins\<一层目录>`）。
 *
 * 报错原文里给的是被占用文件的完整路径（`…\plugins\FM-A\adobe-font.exe`），
 * 而 `GET /plugins` 的 `dir` 是插件目录本身（`…\plugins\FM-A`）—— 所以只取
 * `plugins` 后面的一层，才能跟 `dir` 对上。
 *
 * 取不到时返回 `""`（调用方就不做自动修复，直接给可执行错误文案）。
 *
 * @param {unknown} message 服务端错误文案
 * @returns {string} 插件目录，或空字符串
 */
export function extractPluginDir(message) {
  const text = typeof message === "string" ? message : String(message ?? "");
  if (text === "") return "";
  // 前缀从盘符开始（避免把「写」之类的中文算进路径），止于 plugins 后的一层目录名
  const m = /([A-Za-z]:[\\/][^\r\n"'`：:；;，,。]*?[\\/]plugins[\\/][^\\/\r\n"'`：:；;，,。]+)/i.exec(
    text
  );
  return m ? m[1].trim() : "";
}

/**
 * 路径比较用归一化：Windows 路径大小写不敏感，尾部斜杠也常有出入。
 * @param {unknown} value 路径
 * @returns {string} 归一化后的字符串（空路径返回 ""）
 */
function normalizeWinPath(value) {
  return String(value ?? "")
    .trim()
    .replace(/[\\/]+$/, "")
    .replace(/\\/g, "/")
    .toLowerCase();
}

/**
 * 在 `GET /plugins` 的结果里找出「这一次装的」插件：先按 `id`，再按 `dir`。
 *
 * 为什么两个都要：安装响应里只有 `{ok,id,name,version,restarted}`（见
 * `api.rs::install_plugin_api`），所以按 id 就够；而错误文案里只有路径，只能按 dir。
 *
 * @param {unknown} list `GET /plugins` 的 `plugins` 数组
 * @param {{id?: unknown, dir?: unknown}} hints 已知线索
 * @returns {object|null} 命中的原始插件对象
 */
export function findPluginInList(list, hints = {}) {
  const all = Array.isArray(list) ? list : [];
  const id = typeof hints.id === "string" ? hints.id.trim() : "";
  if (id !== "") {
    const byId = all.find((p) => p && String(p.id ?? "") === id);
    if (byId) return byId;
  }
  const wantDir = normalizeWinPath(hints.dir);
  if (wantDir !== "") {
    const byDir = all.find((p) => p && normalizeWinPath(p.dir) === wantDir);
    if (byDir) return byDir;
  }
  return null;
}

/** 停用后的轮询参数：最多 10 次、每次 300 ms（总上限约 3 秒）。 */
const PLUGIN_POLL_MAX = 10;
const PLUGIN_POLL_INTERVAL_MS = 300;

/**
 * 等一会儿（轮询用）。抽成函数是为了让单测能靠「第一次就停好了」跳过等待。
 * @param {number} ms 毫秒
 * @returns {Promise<void>} 到时 resolve
 */
function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * 轮询到插件**真的**不再运行（`running === false`）或已不在列表里。
 *
 * 三种结果必须分得清（写进文案的是不同的话）：
 *   · `stopped` —— 插件还在列表里，且服务端**明确**报了 `running === false`，可以覆盖文件了；
 *   · `gone`    —— 插件从列表里消失了（目录被删 / 重扫还没回来），也算文件不再被占用；
 *   · `timeout` —— 轮询了 `PLUGIN_POLL_MAX` 次还没拿到「已退出」的答复，这时候**不能**去覆盖，
 *                  否则又是同一次 os error 32，而且会把半更新搞得更乱。
 *
 * **判定必须是严格的 `=== false`**（这条闸门的意义全在这里）：
 *   1.5.0 初版写成 `running !== true`，于是「服务端压根没返回 `running` 字段」也被当成了
 *   「已停」—— QA 用假 API 实测：`GET /plugins` 不报 `running` 时**第 1 次轮询就判 stopped**、
 *   66ms 内立刻重试安装，而那正是进程可能还活着、覆盖 exe 又要撞 os error 32 的场景。
 *   现在缺失 / `null` / 非布尔一律当作**未确认**，继续轮询直到 timeout，并把
 *   `lastRunning` 带回去让文案能区分「没退干净」与「无法确认」。
 *
 * @param {string} id 插件 id
 * @param {string} dir 插件目录（id 变了 / 为空时用于兜底匹配）
 * @returns {Promise<{state: "stopped"|"gone"|"timeout", polls: number, plugin: object|null,
 *   lastRunning?: unknown}>} 最后一次观察到的原始 `running` 值（timeout 时用来分辨文案）
 */
async function pollPluginSettled(id, dir) {
  let polls = 0;
  let last = null;
  let lastRunning;
  while (polls < PLUGIN_POLL_MAX) {
    polls += 1;
    const data = await call("GET", "/plugins");
    const all = Array.isArray(data?.plugins) ? data.plugins : [];
    const target = findPluginInList(all, { id, dir });
    last = target;
    if (!target) return { state: "gone", polls, plugin: null, lastRunning };
    lastRunning = target.running;
    if (lastRunning === false) return { state: "stopped", polls, plugin: target, lastRunning };
    // running === true → 进程还活着，继续等；
    // running 缺失 / null / 字符串 → 服务端没给出可判定的值，同样不能动手，继续等。
    if (polls < PLUGIN_POLL_MAX) await sleep(PLUGIN_POLL_INTERVAL_MS);
  }
  return { state: "timeout", polls, plugin: last, lastRunning };
}

/**
 * 把「为了重装而停用」的插件恢复成启用。
 *
 * 失败**不吞**：插件文件其实已经装好了，所以这里换成一句更有用的错误
 * （「装好了，但没重新启用，下一步 set_plugin_enabled」）再抛出 —— 静默返回
 * `restarted:false` 会让用户以为插件在跑，实际它在歇着。
 *
 * @param {string} id 插件 id
 * @param {boolean} wasEnabled 原来是不是启用的
 * @returns {Promise<{restarted: boolean, note: string}>} 恢复结果
 */
async function reEnableIfNeeded(id, wasEnabled) {
  if (!wasEnabled) return { restarted: false, note: "" };
  try {
    await call("POST", `/plugins/${encodeURIComponent(id)}/enable`, { enabled: true });
  } catch (e) {
    const why = (e && e.message) || String(e);
    throw new Error(
      `插件「${id}」的文件已经装好了，但把它重新启用失败：${why}；` +
        `下一步：set_plugin_enabled{id:"${id}",enabled:true} 手动启用即可（不用再装一次）`
    );
  }
  return {
    restarted: true,
    note: "插件原本是启用的，装完已重新启用（set_plugin_enabled{enabled:true}）。",
  };
}

/**
 * 装完之后的**真实状态复核**（B7）。
 *
 * 1.4.0 的做法是「响应里没有 `enabled` 就当 false」，而服务端 install 响应
 * 只有 `{ok,id,name,version,restarted}` —— 于是每次装完都劝用户「插件未启用」，
 * 哪怕它其实正开着（更糟的是：装的是正在运行的插件时，服务端会
 * `restart_if_running`，装完它是启用的）。所以这里再 `GET /plugins` 一次，
 * 拿真实的 `enabled / running / version` 说话，返回体标 `verified:true`。
 *
 * 复核到的 `version` 与安装响应不一致时加 `warning`：那正是「旧的二进制还在跑」
 * 或「新文件没写进去」的症状，也就是半更新。
 *
 * @param {object} data `POST /plugins/install` 的响应
 * @param {Record<string, unknown>} extra 附加到返回体的字段（如 retried）
 * @returns {Promise<object>} 复核后的返回体
 */
async function verifyInstalledPlugin(data, extra = {}) {
  const out = { ...(data && typeof data === "object" ? data : {}), ...extra };
  const listed = await call("GET", "/plugins");
  const all = Array.isArray(listed?.plugins) ? listed.plugins : [];
  const target = findPluginInList(all, data);
  if (!target) {
    out.verified = false;
    out.hint =
      "安装请求返回成功，但在 list_plugins 的结果里没找到这个插件 —— 用 list_plugins 确认它" +
      "是否真的出现在列表里（插件可能要等一次重扫）；装的是正在运行的插件时，" +
      "running 为 true 才说明它真的起来了。";
    return out;
  }
  out.verified = true;
  if (typeof target.id === "string" && target.id.trim() !== "") out.id = target.id;
  out.enabled = target.enabled === true;
  // 「服务端没报 running」≠「进程没在跑」：缺失 / null 一律如实报 null（`runningKnown:false`），
  // 不替服务端下结论 —— 否则 hint 会断言一个我们并不知道的事实。
  out.runningKnown = typeof target.running === "boolean";
  out.running = out.runningKnown ? target.running : null;
  if (typeof target.version === "string" && target.version.trim() !== "") {
    out.version = target.version;
  }
  const sent = typeof data?.version === "string" ? data.version.trim() : "";
  if (sent !== "" && typeof out.version === "string" && sent !== out.version) {
    out.warning =
      `安装响应说版本是 ${sent}，但 list_plugins 复核到 ${out.version} —— ` +
      "多半是旧的二进制还在跑（running=" +
      `${out.running}）或新文件没写进去。下一步：` +
      "set_plugin_enabled{id,enabled:false} 再置 true 让它重启，仍不一致就核对插件目录里的文件，" +
      "必要时从备份还原（这种情况重装一次通常也解决不了）。";
  }
  if (!out.enabled) {
    out.hint =
      "安装完成，但复核到插件当前**未启用**（enabled:false）。要现在启用请调 " +
      `set_plugin_enabled{id:"${out.id || "<插件 id>"}",enabled:true}。`;
  } else if (!out.runningKnown) {
    out.hint =
      "插件已启用（enabled:true），但服务端这次**没返回 running 字段**，无法确认进程状态 —— " +
      "去插件中心看它的运行状态，或稍后再 list_plugins 看一次；别再重复安装，" +
      "进程状态不明时覆盖文件可能又是 os error 32。";
  } else if (out.running === false) {
    out.hint =
      "插件已启用（enabled:true），但进程当前没在跑（running:false）。" +
      "服务端「再启用一次」不会把它拉起来 —— 要重启请先 set_plugin_enabled{enabled:false} 再置 true。";
  }
  return out;
}

/**
 * 安装撞上「文件被占用」时的自动修复：停用 → 轮询 → 重试一次 → 恢复启用。
 *
 * 失败文案必须同时说清三件事（缺一条用户就只能猜）：
 *   ① 插件当时**正在运行**（这才是 os error 32 的原因）；
 *   ② 下一步：`set_plugin_enabled{id,enabled:false}` 后重装；
 *   ③ ⚠ 上一次安装**可能已经把 plugin.json 覆盖成新版本、而可执行文件仍是旧的**，
 *      要用 list_plugins 核对 version，必要时从备份还原。
 *
 * @param {string} zip 已经过 parseZipPath 校验的 zip 绝对路径
 * @param {string} firstMessage 第一次安装失败的原始文案
 * @returns {Promise<object>} 重试成功后的返回体
 */
async function installAfterStopRetry(zip, firstMessage) {
  const halfUpdated =
    "⚠ 上一次安装**可能已经把 plugin.json 覆盖成新版本、而可执行文件仍是旧的**（半更新），" +
    "请用 list_plugins 核对 version，必要时从备份还原后再装。";
  const nextStep = (id) =>
    `下一步：set_plugin_enabled{id:"${id}",enabled:false}（或关掉插件中心里那个开关）等进程退出，` +
    "再重装一次。";
  const dir = extractPluginDir(firstMessage);
  if (dir === "") {
    // 取不到目录就**不做**自动修复：不知道要停哪个插件，乱停一个比报错糟得多
    throw new Error(
      `安装失败：${firstMessage}\n` +
        "这个报错**多半是插件正在运行**、二进制被占用（Windows 上进程活着就不能覆盖 exe）。" +
        nextStep("<插件 id>") +
        halfUpdated
    );
  }

  const listed = await call("GET", "/plugins");
  const all = Array.isArray(listed?.plugins) ? listed.plugins : [];
  const target = findPluginInList(all, { dir });
  if (!target) {
    throw new Error(
      `安装失败：${firstMessage}\n` +
        `从报错里取到插件目录「${dir}」，但它没出现在 list_plugins 的结果里，` +
        "所以没法自动停用（不知道要停哪个插件，乱停一个比报错更糟）。" +
        nextStep("<插件 id>") +
        halfUpdated
    );
  }

  const id = typeof target.id === "string" ? target.id : "";
  const wasEnabled = target.enabled === true;
  let stopped = false;
  if (wasEnabled) {
    await call("POST", `/plugins/${encodeURIComponent(id)}/enable`, { enabled: false });
    stopped = true;
    const settle = await pollPluginSettled(id, dir);
    if (settle.state === "timeout") {
      // 没退干净（或压根无法确认）就**不要**再覆盖一次：同一堵墙撞两次只会把半更新搞得更乱。
      // 两种超时要分开说 —— 「进程还在」和「服务端没给 running」是完全不同的下一步。
      const waited =
        `已自动停用插件「${id}」，并轮询了 ${settle.polls} 次（每次 ${PLUGIN_POLL_INTERVAL_MS} ms）` +
        "等它的进程退出，但";
      const why =
        settle.lastRunning === true
          ? // 这一个前导空格是必须的：`waited` 以「但」结尾，不隔开就成了「但running」
            " running 仍是 true（进程没退干净），**没有**再重试安装 —— " +
            "此时再覆盖一次只会把半更新弄得更乱。"
          : // 这一支以中文开头，不需要空格（放 `waited` 里会变成「但 服务端」）
            "服务端始终没返回 running（无法确认进程是否已退出），**没有**再重试安装 —— " +
            "在无法确认的情况下覆盖 exe，很可能又是一次 os error 32 和新的半更新。";
      throw new Error(
        `安装失败：${firstMessage}\n` +
          waited +
          why +
          `它现在处于停用状态（enabled:false），要恢复请 set_plugin_enabled{id:"${id}",enabled:true}。\n` +
          nextStep(id) +
          halfUpdated
      );
    }
  }

  // 只重试一次：再失败就是别的原因（权限 / 杀软 / 路径 / 包本身坏了）
  let data;
  try {
    data = await call("POST", "/plugins/install", { path: zip });
  } catch (e2) {
    const second = (e2 && e2.message) || String(e2);
    // 这里**不**去恢复启用：插件现在文件是半更新的，重新启用一个「manifest 新、二进制旧」
    // 的插件只会更难查。文案里说清它当前是停用状态，并给恢复开关的名字。
    throw new Error(
      `安装失败（已为它${stopped ? "自动停用" : "检查"}过并重试了一次，仍然不行）：${second}\n` +
        "① 插件当时正在运行" +
        (stopped ? "，已自动停用" : "（但没能确认 running，可能是别的进程占着文件）") +
        "；\n" +
        `② ${nextStep(id)}` +
        (stopped
          ? `它现在处于停用状态（enabled:false），重装成功后记得 set_plugin_enabled{id:"${id}",enabled:true} 恢复。`
          : "") +
        "\n" +
        halfUpdated
    );
  }

  const restored = await reEnableIfNeeded(id, wasEnabled);
  const out = await verifyInstalledPlugin(data, {
    retried: true,
    stoppedForInstall: stopped,
    restarted: restored.restarted,
  });
  out.note =
    "上一次安装因为插件正在运行、二进制被占用而失败，已按「停用 → 等进程退出（轮询 running）→ " +
    "重试一次 → 恢复启用」处理。" +
    (stopped ? `插件「${id}」曾被临时停用。` : "") +
    (restored.note ? restored.note : "") +
    "仍建议用 list_plugins 核对 version 是否已是新版本。";
  return out;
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
  if (route === "/curation") return "list_curation";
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

// ─────────── 1.6.0：快照 / 整理数据 / 启停 的预检与回读（D4–D8）───────────
//
// 这一组的共同点：**主操作已经成功了，但返回体不告诉你「实际发生了什么」**。
// Agent 拿着一个「看起来正常」的返回体就会照着说错话（「已经删了」「已经打分了」
// 「跳过了一些系统字体」），所以这里补的都是「回读 / 预检 / 点名」，不是新能力。

/** `missingSnapshotMessage()` 最多列几个名字：再多只是把会话拖长。 */
export const SNAPSHOT_NAME_LIMIT = 10;

/**
 * `GET /snapshots` 的数组 → 名字列表（保序、去空、去非字符串）。
 * @param {unknown} list 服务端返回的 `snapshots` 数组
 * @returns {string[]} 快照名
 */
export function snapshotNames(list) {
  const out = [];
  for (const s of Array.isArray(list) ? list : []) {
    if (!s || typeof s !== "object") continue;
    if (typeof s.name !== "string") continue;
    const name = s.name.trim();
    if (name !== "" && !out.includes(name)) out.push(name);
  }
  return out;
}

/**
 * 快照的 `createdAt`（epoch 毫秒）→ 人能读的本地时间（D7 的「建立于 …」用）。
 *
 * 为什么要转：服务端给的是 `1795159878349` 这种毫秒数，Agent 会把它原样念给用户
 * （「建立于 1795159878349」），而用户想知道的是「昨天下午还是上个月」。
 *
 * @param {unknown} ms epoch 毫秒
 * @returns {string} 形如 `2026-11-30 14:05`，取不到时返回「时间未知」
 */
export function formatCreatedAt(ms) {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return "时间未知";
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "时间未知";
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

/**
 * 「快照不存在」的完整文案（D4）：把**现有哪几份**直接给出来，Agent 不用再问一轮。
 *
 * 为什么值得一个纯函数：`delete_snapshot` 与 `apply_snapshot` 两个工具都要这句话，
 * 文案必须逐字一致（否则同一个错误在两条路径上长得不一样，用户会以为情况不同）。
 *
 * @param {string} name 请求的快照名
 * @param {"delete"|"apply"} action 哪个工具在报错（决定「什么都没删 / 什么都没改」）
 * @param {string[]} names 服务端现有的快照名
 * @returns {string} 面向用户的错误文案
 */
export function missingSnapshotMessage(name, action, names) {
  const verb = action === "delete" ? "什么都没删" : "什么都没改";
  const all = Array.isArray(names)
    ? names.filter((n) => typeof n === "string" && n.trim() !== "")
    : [];
  const head = `没有名为「${name}」的快照，${verb}；`;
  if (all.length === 0) {
    return (
      head +
      "当前一份快照都没有；先 take_snapshot（不传 families = 全量快照，可作为退路）建一份，" +
      "再 list_snapshots 看名单"
    );
  }
  const shown = all.slice(0, SNAPSHOT_NAME_LIMIT);
  const more = all.length > shown.length ? " …" : "";
  return (
    head +
    `现有 ${shown.join(" / ")}${more}（共 ${all.length} 份）；` +
    "先 list_snapshots 看名单 —— 名字必须完全一致（别把空格、全角括号、大小写抄错）"
  );
}

/**
 * 快照类写操作失败后的补救：先读现有名单，把「有哪几份」拼进**要抛出的那个错误**。
 *
 * 三条分支都要留（缺一条就会出现「把别的原因说成快照不存在」）：
 *   ① 名字**在**现有名单里 → 失败另有原因（权限 / 占用 / 别的 400），原样返回；
 *   ② 名字不在 → 就是不存在，给出完整名单（`missingSnapshotMessage`）；
 *   ③ 连名单都读不到 → 在原始错误后面补一句「读名单也失败了」，不假装自己知道有哪些。
 *
 * 为什么返回 Error 而不是自己 throw：调用点写 `throw await snapshotFailure(…)` 时，
 * 「catch 里到底抛了什么」一眼可见 —— 而不是 `catch { helper(); }` 这种「catch 之后
 * 靠 helper 内部抛错」的隐式控制流（那种写法最容易变成静默吞错）。
 *
 * @param {string} name 请求的快照名
 * @param {"delete"|"apply"} action 哪个工具在报错
 * @param {unknown} cause 原始错误
 * @returns {Promise<Error>} 调用方直接 throw
 */
async function snapshotFailure(name, action, cause) {
  const original = (cause && cause.message) || String(cause);
  let names = null;
  let readError = "";
  try {
    const data = await call("GET", "/snapshots");
    names = snapshotNames(data && data.snapshots);
  } catch (e) {
    names = null;
    readError = (e && e.message) || String(e);
  }
  if (names && names.includes(name)) {
    // 快照在 → 这次失败不是「不存在」，别把结论带偏
    return cause instanceof Error ? cause : new Error(original);
  }
  if (!names) {
    return new Error(
      `${original}\n（想顺手读一遍快照名单来说明「现有哪几份」，但也失败了：${readError}；` +
        "下一步：先 list_snapshots 看名单，确认名字后再试）"
    );
  }
  return new Error(missingSnapshotMessage(name, action, names));
}

/**
 * 预检一个字族 → 「有哪些字面、几个已启用、几个动得了」。
 *
 * 为什么要多花 n 个请求（n = 字族数）：服务端 `set_family_active` 只回
 * `{faces, skippedSystem}` 两个数字 —— 前者是「动到了几个字面」，后者是「跳过几个
 * 系统字体」，都不说是**哪几个字族**。而 `active` 只说明「当前启没启用」，
 * 所以「启用一个已经启用的字族」和「真的刚启用」返回体一模一样（D8），
 * 「停用系统字体」也只多一个数字（D6）。这两件事都只能靠读一遍字体库才知道。
 *
 * 页大小用 200（MCP 上限）而不是 1：全库 6895 面 / 4215 族 ≈ 1.6 面/族，一个字族
 * 一次请求就取全了；`limit=1` 只能看到**一个**字面，`activeFaces` / `deactivatableFaces`
 * 会变成一个抽样猜测 —— 那就等于用猜的数字去回答用户。
 *
 * @param {string[]} families 字族名（已去重）
 * @returns {Promise<Array<{family: string, exists: boolean, faceCount: number,
 *   activeFaces: number, deactivatableFaces: number, complete: boolean}>>} 逐族预检结果
 */
export async function inspectFamilies(families) {
  const out = [];
  for (const family of Array.isArray(families) ? families : []) {
    const q = new URLSearchParams({
      family,
      limit: String(MAX_LIST_LIMIT),
      offset: "0",
    });
    const data = await call("GET", `/fonts?${q}`);
    const faces = Array.isArray(data && data.faces) ? data.faces : [];
    const faceCount = typeof data.total === "number" ? data.total : faces.length;
    let activeFaces = 0;
    let deactivatableFaces = 0;
    for (const f of faces) {
      if (!f || typeof f !== "object") continue;
      if (f.active === true) activeFaces += 1;
      if (f.deactivatable === true) deactivatableFaces += 1;
    }
    out.push({
      family,
      exists: faceCount > 0,
      faceCount,
      activeFaces,
      deactivatableFaces,
      // total 比这一页多 = 没看全，就不能拿「这一页全启用」去断言「整族全启用」
      complete: faceCount <= faces.length,
    });
  }
  return out;
}

/**
 * 启停一个字族名单：**先预检，再决定要不要真发写请求**（D6 + D8 共用一份实现）。
 *
 * 两个工具必须完全对称（同一个错误在两个工具上长得不一样，用户会以为情况不同），
 * 所以只有 `active` 一个开关，其余全部按它推导。
 *
 * 四条不变量：
 *   ① 预检失败**只降级**：照原样调用服务端，`note` 说明「预检失败，无法点名被跳过的字族」，
 *      绝不让「让回答更准确」的辅助请求把用户真正想做的启停搞失败；
 *   ② 全部已是目标状态时**一个写请求都不发**（`changed:false`）—— 否则「启用一个已启用的
 *      字族」会回一个看起来像成功、实际什么都没做的 200，Agent 会当成「刚做了」；
 *   ③ `changed` 只表示「**真有字面被改动**」，由服务端真值 `data.faces > 0` 决定 ——
 *      纯系统字体那组会回 `faces:0, skippedSystem:N`，那时 `changed:false`（什么都没变），
 *      `note` 里点名原因，别让 Agent 把「发过写请求」念成「已经生效」；
 *   ④ `skippedSystem`（服务端计的字面数）与预检算出来的字面数不一致时要**说出来**，
 *      那个数字就别当真了。
 *
 * @param {string[]} families 字族名（已校验、去重）
 * @param {boolean} active true = 启用，false = 停用
 * @returns {Promise<object>} 面向 Agent 的返回体（`changed` 恒在）
 */
async function setFamiliesActive(families, active) {
  const route = active ? "/fonts/activate" : "/fonts/deactivate";
  const settledKey = active ? "alreadyActive" : "alreadyInactive";
  const verb = active ? "启用" : "停用";

  let probes = null;
  let precheckError = "";
  try {
    probes = await inspectFamilies(families);
  } catch (e) {
    probes = null;
    precheckError = (e && e.message) || String(e);
  }

  const settled = [];
  const skippedFamilies = [];
  let skippedFaces = 0;
  for (const p of probes || []) {
    if (!p.complete || p.faceCount <= 0) continue;
    if (active ? p.activeFaces === p.faceCount : p.activeFaces === 0) {
      settled.push(p.family);
    }
    // 「所有字面的 deactivatable 都不为 true」= 系统字体（deactivatable 就是
    // `source != System`，与当前启没启用无关）
    if (p.deactivatableFaces === 0) {
      skippedFamilies.push(p.family);
      skippedFaces += p.faceCount;
    }
  }

  const notes = [];
  if (precheckError) {
    notes.push(
      `预检失败，无法点名被跳过的字族（${precheckError}）；` +
        "下面只有服务端给的计数，想知道是哪些字族请用 list_fonts{family} 逐个看 deactivatable"
    );
  }

  if (probes && settled.length === families.length) {
    const out = {
      ok: true,
      changed: false,
      [settledKey]: settled,
    };
    if (skippedFamilies.length > 0) {
      // 系统字体本来就是启用状态，所以「启用系统字体」也会走到这一支 —— 顺带说清
      out.skippedFamilies = skippedFamilies;
    }
    out.note =
      `本来就是${verb}状态，没有重复操作（${settled.join(" / ")} 的每个字面都已经是${verb}的）` +
      (skippedFamilies.length > 0
        ? `；其中 ${skippedFamilies.join(" / ")} 是系统字体（deactivatable:false），本来就动不了`
        : "") +
      (active
        ? "；要让它重新加载（比如字体文件改过）请先 deactivate_fonts 再 activate_fonts"
        : "");
    return out;
  }

  const data = await call("POST", route, { families });
  // `changed` 由**服务端真值**决定，不是「发过写请求」就算改过：
  // 传一组纯系统字体时服务端回 `faces:0, skippedSystem:N`（容器里改不动），
  // 如果这时还回 changed:true，Agent 会念成「已经启用了」—— 而那正是一个字体都没启用。
  const faces = typeof data?.faces === "number" ? data.faces : 0;
  const changed = faces > 0;
  const out = {
    ...(data && typeof data === "object" ? data : {}),
    changed,
  };
  if (probes) {
    out[settledKey] = settled;
    out.skippedFamilies = skippedFamilies;
    if (skippedFamilies.length > 0) {
      notes.unshift(
        `跳过了 ${skippedFamilies.length} 个系统字体字族（改不动，deactivatable:false）：` +
          `${skippedFamilies.join(" / ")}，共 ${skippedFaces} 个字面`
      );
    }
    const reported =
      typeof data?.skippedSystem === "number" ? data.skippedSystem : null;
    if (reported !== null && reported !== skippedFaces) {
      notes.push(
        `服务端计数 skippedSystem=${reported}（字面数），MCP 预检判定为系统字体的有 ` +
          `${skippedFaces} 个字面（${skippedFamilies.length} 个字族）—— 两边对不上，` +
          "多半是扫描快照旧了；要准确点名请先在界面里重扫字体库"
      );
    }
  }
  if (!changed) {
    // 走了 POST 却 faces:0 —— 必须说清「什么都没变」，否则 changed:false 会被误读成
    // 「已经处于目标状态」（那属于上面预检短路那一支，文案不同）。
    const skippedSystem =
      typeof data?.skippedSystem === "number" ? data.skippedSystem : null;
    const counted = skippedSystem === null ? "" : `，skippedSystem=${skippedSystem}`;
    notes.unshift(
      `服务端没有改动任何字面（faces:0${counted}）—— 没有任何字面被改动：` +
        (skippedFamilies.length > 0
          ? `这些字族都是系统字体（deactivatable:false），容器里改不动；` +
            `changed:false 就是「什么都没变」，别念成「已经${verb}了」`
          : // 预检缺失（降级路径）时不知道原因，就**不猜**：只说结果 + 给查法
            "想知道是哪几个字族动不了，用 list_fonts{family} 看它们的 deactivatable；" +
            `changed:false 就是「什么都没变」，别念成「已经${verb}了」`)
    );
  }
  out.note = notes.join("；");
  return out;
}

/**
 * 整理数据（`GET /curation`）→ 默认瘦身视图（D5）。
 *
 * 为什么不直接透传：真机实测原始响应 **465,169 B**，主要不是 tags / collections，
 * 而是 `notes`（字族备注，本机 **1992 个键**）。Agent 问「我收藏了哪些 / 哪些打了星」
 * 时只需要 `ratings` / `favorites` 两个小对象 + 五个计数（几百字节）。
 * 明细一律留在 `full:true` 后面 —— 否则一次调用 465KB，比瘦身前的 list_families（88KB）还糟。
 *
 * `counts` 一律用 `Object.keys(x).length` / `array.length` 算，**绝不把明细拷进来**。
 *
 * @param {unknown} raw 服务端返回的整理数据
 * @param {{full?: boolean}} [opts] full = true 时原样返回整个对象
 * @returns {object} 面向 Agent 的返回体（默认 ≤ 1KB）
 */
export function projectCuration(raw, { full = false } = {}) {
  const c = raw && typeof raw === "object" ? raw : {};
  const ratings =
    c.ratings && typeof c.ratings === "object" && !Array.isArray(c.ratings)
      ? c.ratings
      : {};
  const favorites = Array.isArray(c.favorites) ? c.favorites : [];
  const tags = c.tags && typeof c.tags === "object" && !Array.isArray(c.tags) ? c.tags : {};
  const collections =
    c.collections && typeof c.collections === "object" && !Array.isArray(c.collections)
      ? c.collections
      : {};
  const notes =
    c.notes && typeof c.notes === "object" && !Array.isArray(c.notes) ? c.notes : {};
  const counts = {
    ratings: Object.keys(ratings).length,
    favorites: favorites.length,
    tags: Object.keys(tags).length,
    collections: Object.keys(collections).length,
    notes: Object.keys(notes).length,
  };
  if (full) {
    return {
      ...c,
      full: true,
      note:
        "full=true：原样返回 GET /curation 的整个对象 —— 实测**约 465KB，主要是 notes**" +
        `（${counts.notes} 个字族备注，本机就占了绝大部分；另有 tags ${counts.tags} 键、` +
        `collections ${counts.collections} 键）。只看计数与评分收藏请用默认视图（≤ 1KB）。`,
    };
  }
  return {
    counts,
    ratings,
    favorites,
    slim: true,
    note:
      `已瘦身：counts 是五个计数（ratings ${counts.ratings} 个 / favorites ` +
      `${counts.favorites} 个 / tags 涉及 ${counts.tags} 个字族 / collections ` +
      `${counts.collections} 个分组 / notes ${counts.notes} 个字族备注）；` +
      "ratings 是「字族 → 1~5 星」、favorites 是字族名数组，两个都很小所以原样给。" +
      "tags / collections / notes 明细一律不搬（整份约 465KB，主要是 notes），要看传 full:true。" +
      "查某个字族打了几星也可以直接看这里，不必逐族 rate_font 试。",
  };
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
          description:
            "版权分类。free = free_commercial + free_personal 的聚合别名（最常用，" +
            "实测 957+184=1141 个面）；也可精确到 free_commercial / free_personal / paid / unknown。" +
            "注意：服务端没有 timelimited 这个分类（传了会报错），" +
            "另有约 325 个面 copyrightClass 为空、任何分类都查不到",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: MAX_LIST_LIMIT,
          description: `最多返回几条，默认 ${DEFAULT_LIST_LIMIT}，上限 ${MAX_LIST_LIMIT}。也接受数字字符串（"5" 等于 5）；非数字（"abc"）和小数（1.5）会报错，不会静默变成默认值`,
        },
        offset: {
          type: "integer",
          minimum: 0,
          description:
            "跳过前几条，配合 limit 翻页（默认 0）。同样接受数字字符串（\"200\"），非数字与小数报错",
        },
        full: {
          type: "boolean",
          description:
            "true = 返回服务端原始全量字面字段（含 copyright/localizedNames/panose/previewPath 等）；默认 false。" +
            "走宽容布尔：true / 1 / \"true\" / \"yes\" / \"on\" / 启用 / 开启 都算 true，反向同理（全服务只有 uninstall_plugin.confirm 例外，只认严格布尔 true）",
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
          description: `最多返回几条，默认 ${MAX_LIST_LIMIT}，上限 ${MAX_LIST_LIMIT}。也接受数字字符串（"200"）；非数字（"abc"）与小数（1.5）会报错，不会静默变成默认值`,
        },
        offset: {
          type: "integer",
          minimum: 0,
          description:
            "跳过前几条，配合 limit 翻页（默认 0）。同样接受数字字符串，非数字与小数报错",
        },
        full: {
          type: "boolean",
          description:
            "true = 一次返回全部字族名（实测 4215 条 / 约 88KB，占很多上下文）；默认 false。只建议在需要「全表统计」时用。" +
            "走宽容布尔：true / 1 / \"true\" / \"yes\" / \"on\" / 启用 / 开启 都算 true，反向同理",
        },
      },
    },
  },
  {
    name: "activate_fonts",
    description:
      "启用字体族（会写注册表，立刻在其它软件里可用）。只传字族名即可。" +
      "返回体带 changed：**只有真有字面被改动才为 true**；请求的字族全部已启用时 changed:false 且**一个写请求都不发**（alreadyActive 列出它们）；" +
      "全是系统字体（容器里改不动，服务端回 faces:0）时也是 changed:false —— 这时看 skippedFamilies 与 note，别念成「已经启用了」。" +
      "skippedFamilies 点名被跳过的系统字体字族（deactivatable:false）。预检失败只降级（note 说明），不影响启停本身。",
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
    description:
      "停用字体族。系统字体改不动，会被跳过并在 skippedFamilies 里**点名**（以前只有 skippedSystem 一个计数）。" +
      "返回体带 changed：**只有真有字面被改动才为 true**；请求的字族全部已停用时 changed:false 且不发写请求（alreadyInactive 列出它们）；" +
      "全是系统字体（服务端回 faces:0）时也是 changed:false + skippedFamilies 点名 —— 那是「什么都没变」，不是「已经停用了」。" +
      "预检失败只降级（note 说明），不影响停用本身。",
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
      "新建快照。不传 families 就收录**当前已启用的全部字体**（这是「全量快照」，应用它能把库还原到这个状态）；传了就只收这些字族（这种「局部快照」应用时会把快照之外的库内字体停用，小心）。" +
      "返回 {ok, name, entries, slim, note}（entries 是本次新建这份的条目数），**不回整份快照表** —— 要看全部快照用 list_snapshots，要看 entries 明细用 list_snapshots{full:true}。" +
      "同名快照会被**覆盖**：建之前会先查一遍，命中就回 overwritten:true + previousEntries / previousCreatedAt（原条目数、原建立时间），没命中回 overwritten:false；想保留旧的就换个名字。",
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
      "把某个快照应用到当前字体库。⚠ 破坏性：它按「快照即全集」执行 —— **快照之外、当前已启用的库内字体会被全部停用**（实测一份单字族快照能把约 960 个字面一次停掉），系统字体不动。所以：① 想「还原到某个状态」请用全量快照（take_snapshot 不传 families）；② 应用前先 take_snapshot 建一份当前状态的全量快照当退路。⚠ 耗时：大批量（数百字面）实测可达数分钟（停用 730 个字面用了 250 秒），客户端工具超时不要立刻重试 —— 先用 list_snapshots / list_fonts 看当前状态，很可能它已经在跑或已经做完了。返回 report.deactivated > 0 时会有 warning + 恢复指引。快照名不存在时会列出**现有哪几份**（不是只说「没有」）。已知限制：同名重复副本会多启用一份，详见 README。",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string" } },
      required: ["name"],
    },
  },
  {
    name: "delete_snapshot",
    description:
      "删除快照。take_snapshot 的对称操作，测试或试用时用来收尾。名字不存在时会先读一遍快照表，把**现有哪几份**（最多 10 个 + 共 N 份）写进错误，不用再自己猜或让用户去界面上看。",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string" } },
      required: ["name"],
    },
  },
  {
    name: "rate_font",
    description:
      "给字族打 1~5 星（自动收进收藏）；传 0 清除评分。字族必须已存在于库中。" +
      "写完会**回读** GET /curation 校验：一致回 verified:true，不一致回 verified:false + warning（含实际值与期望值）；" +
      "回读失败不算写入失败（回 verified:false + note 说明）。要查评分与收藏请用 list_curation。",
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
    name: "list_curation",
    description:
      "查哪些字族打了星 / 收藏了哪些 / 有哪些标签与分组与备注（整理数据只读）。" +
      "`rate_font` 写完的回读就用它。默认瘦身（≤ 1KB）：{counts:{ratings,favorites,tags,collections,notes}, ratings, favorites} —— " +
      "ratings 是「字族 → 1~5 星」、favorites 是字族名数组，两个都很小所以原样给；" +
      "tags（字族 → 标签）/ collections（分组 → 字体名单）/ notes（字族 → 备注）的**明细默认一律不搬** —— " +
      "整份 GET /curation 实测约 465KB，绝大部分是 notes（本机 1992 个字族备注）。要看明细传 full:true（那时原样返回整个对象）。",
    inputSchema: {
      type: "object",
      properties: {
        full: {
          type: "boolean",
          description:
            "true = 原样返回 GET /curation 的整个对象（含 tags / collections / notes；实测约 465KB，主要是 notes）；" +
            "默认 false 只给五个计数 + ratings + favorites（≤ 1KB）。" +
            "走宽容布尔：true / 1 / \"true\" / \"yes\" / \"on\" / 启用 / 开启 都算 true",
        },
      },
    },
  },
  {
    name: "fonts_by_license",
    description:
      "按版权分类列出字族，例如免费商用筛查、paid 筛查；常与 deactivate_fonts 组合做批量治理。" +
      "取值：free（= free_commercial + free_personal 的聚合别名，两类各扫一遍、families 取并集、" +
      "totalFaces 相加、并给 breakdown）/ free_commercial / free_personal / paid / unknown；" +
      "服务端没有 timelimited 这个分类（传了直接报错）。自动翻页拉全量（结果里 truncated 表示是否因安全上限提前停止）。" +
      "返回体另带 coverage{faces,classified,unclassified}：四个分类只覆盖全库的一部分，" +
      "剩下的字面 copyrightClass 为空、任何分类都查不到 —— 报「未分类」数字时别把它算进任何一类。",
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
      "列出已安装的插件及启停 / 报错状态。默认返回瘦身版（id/name/version/enabled/running/bundled/interpreter/error/dir/menus，menus 按挂点分组只留短标签），避免插件描述把会话撑爆；需要 hooks、权限、完整描述时传 full:true。enabled = 开关状态，running = 进程是否真的活着（两个是两件事：进程崩了 enabled 仍是 true）。要停用/启用插件前先用它确认准确 id。",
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
            "true = 返回服务端原始全量数据（含上千字的 description、hooks、permissions、requirements）；默认 false。" +
            "走宽容布尔：true / 1 / \"true\" / \"yes\" / \"on\" / 启用 / 开启 都算 true，反向同理",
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
          description:
            "true/省略 = 启用；false = 停用。走宽容布尔：true / 1 / \"true\" / \"yes\" / \"on\" / 启用 / 开启 都算 true，反向同理" +
            "（全服务唯一例外是 uninstall_plugin.confirm，那个只认严格布尔 true）",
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
      "从本地 zip 包安装或更新插件（写入插件目录，插件正在运行的话会自动重启）。只接受 .zip 绝对路径。" +
      "如果插件**正在运行**导致二进制被占用（Windows 的 os error 32 /「另一个程序正在使用此文件」），" +
      "会自动「停用 → 等进程退出 → 重试一次 → 恢复启用」，返回体带 retried/stoppedForInstall/restarted；" +
      "自动修复也失败时会明确提示「plugin.json 可能已被覆盖成新版本、可执行文件仍是旧的」，并给出下一步。" +
      "装完会再查一次真实状态（verified:true + enabled/running/version）；插件默认**未启用**，返回体里的 hint 会说怎么开。",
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
      const hasLicense =
        args.license !== undefined &&
        args.license !== null &&
        String(args.license).trim() !== "";
      const license = hasLicense ? parseLicense(args.license) : "";
      // 额外的服务端过滤先攒起来：别名聚合要把它一起透传（否则 query 会被静默丢掉）
      const extras = [];
      if (args.query !== undefined && args.query !== null && String(args.query).trim()) {
        extras.push(["q", String(args.query).trim()]);
      }
      if (args.family !== undefined && args.family !== null && String(args.family).trim()) {
        extras.push(["family", String(args.family).trim()]);
      }
      // `free` 是聚合别名（服务端没有这个分类，直接透传只会拿到 total:0）。
      // 两类各翻页拉完再在进程内按 offset/limit 切片 —— 实测 1141 面，可接受。
      if (license !== "" && licenseClasses(license).length > 1) {
        return await listFontsByAlias(license, { limit, offset, full, extras });
      }
      const q = new URLSearchParams();
      for (const [key, value] of extras) q.set(key, value);
      if (license !== "") q.set("license", license);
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
      // 先 parseStringArray：空名单/非法项要在发任何请求（包括预检）之前就拒掉。
      return await setFamiliesActive(parseStringArray(args.families), true);
    case "deactivate_fonts":
      return await setFamiliesActive(parseStringArray(args.families), false);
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
      // D7：同名快照是**静默覆盖**（服务端 `POST /snapshots` 直接 upsert，createdAt 会被改写）。
      // 用户丢掉一份退路时至少该被告知，所以建之前先查一遍；查不到就退化成「不知道」，
      // 绝不让这次只读探测把建快照搞失败。
      let previous = null;
      let precheckError = "";
      try {
        const listed = await call("GET", "/snapshots");
        const all = Array.isArray(listed && listed.snapshots) ? listed.snapshots : [];
        const hit = all.find((s) => s && String(s.name) === name);
        if (hit) previous = projectSnapshot(hit);
      } catch (e) {
        previous = null;
        precheckError = (e && e.message) || String(e);
      }
      const data = await call("POST", "/snapshots", { name, families: clean });
      // 服务端回的是「整份快照表」（全量快照那次回 336KB），而调用方只想知道
      // 「建成了没、收了多少条」—— 所以只挑本次新建的那份，取条目数。
      const all = Array.isArray(data.snapshots) ? data.snapshots : [];
      const hit = all.find((s) => s && String(s.name) === name);
      const out = {
        ok: data.ok !== false,
        name,
        entries: hit && Array.isArray(hit.entries) ? hit.entries.length : 0,
        slim: true,
        // 恒为布尔（不用 undefined）：Agent 会直接念这个字段
        overwritten: previous !== null,
        note: "",
      };
      if (previous) {
        out.previousEntries = previous.entries;
        out.previousCreatedAt = previous.createdAt;
      }
      const notes = [];
      if (previous) {
        notes.push(
          `已**覆盖同名快照**（原来那份 ${previous.entries} 条，建立于 ` +
            `${formatCreatedAt(previous.createdAt)}）—— 旧的那份没了；` +
            "想保留旧的就换个名字再建（比如带上日期）"
        );
      } else if (precheckError) {
        notes.push(
          `建立前想查一下有没有同名快照，但读快照表失败（${precheckError}）——` +
            "所以 overwritten:false 只是「没查到」，不保证没有覆盖；用 list_snapshots 核对一下"
        );
      }
      notes.push(
        "已瘦身：只回新建这份的条目数，不回整份快照表（全量快照那次原始响应 336KB）。" +
          "要看全部快照用 list_snapshots，要看 entries 明细用 list_snapshots{full:true}。"
      );
      if (clean.length > 0) {
        notes.push(
          "注意这份是「局部快照」：应用它会把快照之外的库内字体停用。" +
            "另外局部快照收录的是这些字族的**全部**字面 —— 包括当前未启用的那些，" +
            "应用时会一并启用（实测 718 个已启用字族 → 1706 条，而当时活跃字面只有 966）。"
        );
      }
      out.note = notes.join("；");
      return out;
    }
    case "apply_snapshot": {
      const name = parseName(args.name, "name");
      let data;
      try {
        data = await call(
          "POST",
          `/snapshots/${encodeURIComponent(name)}/apply`,
          {}
        );
      } catch (e) {
        // D4：名字打错时服务端只说「没有名为 X 的快照」，不说有哪些 —— 补上名单
        throw await snapshotFailure(name, "apply", e);
      }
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
    case "delete_snapshot": {
      const name = parseName(args.name, "name");
      try {
        return await call("DELETE", `/snapshots/${encodeURIComponent(name)}`);
      } catch (e) {
        // D4：服务端只回「HTTP 400：没有名为「X」的快照」。先读一遍名单再抛，
        // 让 Agent 一次就能说「现有 fthth / 852，你要删哪个？」
        throw await snapshotFailure(name, "delete", e);
      }
    }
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
      const written = await call("PUT", "/curation/rating", { family, stars });
      const out = {
        ...(written && typeof written === "object" ? written : {}),
        family,
        stars,
      };
      // D5：写完**回读**校验。服务端 set_rating 的返回体是它自己记下的值
      // （`{ok, family, stars}`），而不是读出来的真值 —— 写与读是不是同一份数据、
      // 有没有被 prefs 里的旧值盖掉，只有 GET /curation 说了算。
      //
      // 成本说明：GET /curation 的原始响应实测 **465,169 B**（主要是 notes，1992 个字族备注）。
      // 这里只从里面取 `ratings[family]` 一个值做比较，**绝不把响应透传给调用方** ——
      // 一次 465KB 的内部开销换来「打星到底写没写进去」的确定答案，值得；但不能让它
      // 变成返回体的一部分（那会把会话上下文一次吃光）。
      let curation = null;
      let readError = "";
      try {
        curation = await call("GET", "/curation");
      } catch (e) {
        curation = null;
        readError = (e && e.message) || String(e);
      }
      if (!curation) {
        // 回读失败 ≠ 写入失败：PUT 已经 200 了，不能因为这次只读请求失败就说没写成。
        out.verified = false;
        out.note =
          `写入请求已成功（服务端回了 ok），但回读 GET /curation 失败（${readError}）—— ` +
          "这不代表写入失败；用 list_curation 复核一下当前评分再决定要不要重写";
        return out;
      }
      const ratings =
        curation.ratings &&
        typeof curation.ratings === "object" &&
        !Array.isArray(curation.ratings)
          ? curation.ratings
          : {};
      const has = Object.prototype.hasOwnProperty.call(ratings, family);
      const actual = has ? ratings[family] : undefined;
      if (stars >= 1) {
        if (actual === stars) {
          out.verified = true;
          out.note =
            `回读一致：GET /curation 的 ratings["${family}"] = ${actual}。` +
            "（打分时会自动收进 favorites，可用 list_curation 看）";
        } else {
          out.verified = false;
          out.warning =
            `回读不一致：刚写了 ${stars} 星，但 GET /curation 里 ratings["${family}"] = ` +
            `${has ? JSON.stringify(actual) : "不存在"}（期望 ${stars}）—— ` +
            "可能是写入没落盘或被别的进程覆盖；用 list_curation 再看一次，仍不一致就重写一遍";
        }
      } else if (!has) {
        out.verified = true;
        out.note =
          `回读一致：GET /curation 里已经没有 ratings["${family}"]（评分已清除）。` +
          "注意「清除评分」不会取消收藏（服务端行为），收藏还在 favorites 里";
      } else {
        out.verified = false;
        out.warning =
          `回读不一致：传的是 stars:0（清除评分），但 GET /curation 里 ` +
          `ratings["${family}"] 还是 ${JSON.stringify(actual)}（期望这个键不存在）—— ` +
          "用 list_curation 再看一次，仍不一致就重传 stars:0";
      }
      return out;
    }
    case "list_curation": {
      // D5：这是第 17 个工具，也是 16 个工具里唯一缺的那类能力 —— 整理数据只读。
      // `rate_font` 以前写完没有任何回读手段，Agent 想确认「打上了吗」只能再打一次。
      const full = parseBool(args.full, "full", false);
      const data = await call("GET", "/curation");
      return projectCuration(data, { full });
    }
    case "fonts_by_license": {
      const license = parseLicense(args.license);
      // 别名（free）→ 展开成两类各扫一遍；真值 → 就扫它自己。
      const classes = licenseClasses(license);
      const families = [];
      let scannedFaces = 0;
      let totalFaces = 0;
      let pages = 0;
      let truncated = false;
      const breakdown = {};
      for (const cls of classes) {
        const scan = await scanLicenseClass(cls);
        collectFamilies(scan.faces, families);
        scannedFaces += scan.faces.length;
        totalFaces += scan.total;
        pages += scan.pages;
        truncated = truncated || scan.truncated;
        if (classes.length > 1) breakdown[cls] = scan.total;
      }
      // coverage：四个分类合起来只覆盖全库的一部分，剩下的 copyrightClass 为空 ——
      // 不报这个缺口，Agent 会把「paid 38 面」当成「全库就这些」。
      const totals = await licenseTotals();
      const out = {
        license,
        classes,
        totalFaces,
        scannedFaces,
        totalFamilies: families.length,
        families,
        pages,
        truncated,
        coverage: {
          faces: totals.faces,
          classified: totals.classified,
          unclassified: totals.unclassified,
        },
      };
      if (classes.length > 1) out.breakdown = breakdown;
      const notes = [];
      if (truncated) {
        notes.push(
          `只拉了 ${pages} 页（${scannedFaces}/${totalFaces} 个字面）就停了；用 list_fonts{license,offset} 继续`
        );
      }
      if (classes.length > 1) {
        notes.push(
          `license:"${license}" 是聚合别名 = ${classes
            .map((cls) => `${cls}（${breakdown[cls]}）`)
            .join(" + ")}，families 取并集、totalFaces 相加；要单看一类请用 license:"${classes[0]}" 或 "${classes[1]}"`
        );
      }
      notes.push(
        `另有 ${totals.unclassified} 个字面未分类（copyrightClass 为空），任何分类都查不到 —— ` +
          "用 list_fonts{query} 或全库清点（coverage.classified + coverage.unclassified = coverage.faces）"
      );
      out.note = notes.join("；");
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
          "已瘦身：只给 id/name/version/enabled/running/bundled/interpreter/error/dir/menus" +
          "（menus 按挂点分组，只留短标签）。enabled = 开关，running = 进程是否真的活着 —— " +
          "两个是两件事（进程崩了 enabled 仍可能是 true）。要看 description/hooks/permissions 等原始字段传 full:true；" +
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
      // Agent 分不清该改什么。
      const zip = parseZipPath(args.path);
      let data;
      try {
        data = await call("POST", "/plugins/install", { path: zip });
      } catch (e) {
        const first = (e && e.message) || String(e);
        // 只有「文件被占用」这一类才值得自动修复：先停用插件、等进程退出、再重试一次。
        // 其它失败（包坏了 / 没权限）原样抛出，别拿停用当万能药。
        if (!isFileLockError(first)) throw e;
        return await installAfterStopRetry(zip, first);
      }
      // B7：装完 `GET /plugins` 复核真实 enabled/running/version —— 服务端 install 响应
      // 只有 {ok,id,name,version,restarted}，靠它推不出「启用没启用」。
      return await verifyInstalledPlugin(data);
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
