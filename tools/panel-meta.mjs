/**
 * 面板产物元数据（`panel-fm-meta.json`）的**唯一**生成口径。
 *
 * 为什么要有这个文件（2026-11-28 事故）：`panel-fm-meta.json` 一直是**手工编辑**的
 * release 资产，而客户端把它当硬门槛（`sha256` 对不上就不装）。手工抄写的必然结果是
 * 漂移：取证时客户端实际读的资产是 `{"version":"1.4.5", sha256:7bb5278f…}`，而
 * registry 仓根目录那份是 `{"version":"1.4.1", sha256:b5ffa379…}` —— **差 4 个版本**，
 * 本该拦住它的 `sync-panel-meta.yml` 没拦住。
 *
 * 所以这里只做三件事，且每件都做成**纯函数**（可被单测直接 import，不需要起构建）：
 *   1. `sha256` / `size` 一律由**写出的字节现算**，不接受外部传入 —— 这是「meta 与 zip
 *      对不上」的唯一根治点：签名的人没有机会写错一个数字；
 *   2. 版本号必须 `X.Y.Z` 且**严格大于**当前线上版本。等于也不行 —— 1.4.6 曾被真发布过
 *      又回退，客户端的比较是「远大于本机才装」，用 1.4.6 再发一次会让那批机器
 *      **永远收不到更新**（`workshop.rs` 的 `remote > local`）；
 *   3. 产物里出现 GitHub 令牌前缀就拒绝（安全红线，见 `findToken`）。
 *
 * 注意：内置的 `GITHUB_CLIENT_ID`（`Ov23li…`）是**公开 client_id**，不是凭据，
 * 绝不能加进黑名单 —— 那会造成每次构建都假红。
 */
import { createHash } from "crypto";

/** 版本号只接受 `X.Y.Z`（面板版本不玩 prerelease：客户端按数字比大小） */
const VERSION_RE = /^\d+\.\d+\.\d+$/;

/**
 * 历史**已发布**的最高面板版本 —— 版本闸门的硬下限。
 *
 * 为什么不能只信 `--meta-in` 那份基线：它只是「registry 仓根目录里现在写着什么」，
 * 完全可以是旧的（实测：客户端读的 release 资产是 1.4.5，仓库根那份还写着 1.4.1）。
 * QA 2026-11-28 实测过这个洞 —— 拿 1.4.1 当基线时 `--version 1.4.2` 能过闸；
 * 而客户端只装**严格大于**本机版本的面板（`workshop.rs` 的 `remote > local`），
 * 装过 1.4.6 的机器永远收不到 1.4.2 ⇒ **发了个谁都装不上的死版本**。
 *
 * ⚠️ **每发一版手动抬一次。** 这是整条发布链路里最后一次靠人手记的地方：
 * 想彻底去掉它得让构建脚本去读 release 列表，那要联网，而构建不该依赖网络。
 * 忘了抬的后果不是"发错版本"，而是"下一个版本号被一个不存在的旧版挡住" —— 会当场报错，不会静默。
 */
export const HIGHEST_PUBLISHED = "1.4.9";

/**
 * GitHub 令牌的**特征前缀**（ghp_/gho_/ghu_/ghs_ = 各类 PAT/OAuth/App 令牌，
 * github_pat_ = 细粒度 PAT）。只认前缀不认完整形状：我们要拦的是「有人把令牌
 * 贴进了构建产物」，不是校验令牌格式。
 */
export const TOKEN_PREFIXES = Object.freeze(["ghp_", "github_pat_", "gho_", "ghu_", "ghs_"]);

/** `X.Y.Z` → 可比较的三元组；格式不对返回 null（绝不抛，调用方要能给出人话） */
export function parseVersion(text) {
  const v = typeof text === "string" ? text.trim() : "";
  if (!VERSION_RE.test(v)) return null;
  const [major, minor, patch] = v.split(".").map((n) => Number.parseInt(n, 10));
  return { major, minor, patch };
}

/** a>b → 1 ｜ a<b → -1 ｜ 相等 → 0 ｜ 任一侧格式不对 → null */
export function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return null;
  for (const key of ["major", "minor", "patch"]) {
    if (left[key] > right[key]) return 1;
    if (left[key] < right[key]) return -1;
  }
  return 0;
}

/** 字节 → sha256 十六进制（与 `sha256sum panel-fm.zip` 同一口径） */
export function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * 有效下限 = max(`current.version`, `HIGHEST_PUBLISHED`)。
 *
 * @returns {{version: string, side: "current"|"history"}|null} side 说明是哪一侧更高，
 *   拒绝时要一起报出来 —— 否则用户不知道该更新基线还是该意识到"历史最高"挡着。
 */
export function effectiveFloor(current) {
  const curVersion = typeof current?.version === "string" ? current.version.trim() : "";
  if (!parseVersion(curVersion)) return null;
  const vsHighest = compareVersions(curVersion, HIGHEST_PUBLISHED);
  if (vsHighest === null) return null;
  return vsHighest >= 0
    ? { version: curVersion, side: "current" }
    : { version: HIGHEST_PUBLISHED, side: "history" };
}

/**
 * 造一份 meta。**sha256 / size 只能从 `zipBytes` 现算**，函数签名里没有「传入 sha」的口子。
 *
 * @param {object} args
 * @param {string} args.version   要发布的版本号（`X.Y.Z`）
 * @param {Buffer|Uint8Array} args.zipBytes 已经写出的 zip 字节（调用方先 writeFileSync 再传同一份 buffer）
 * @param {{version?: string}|null} args.current 线上现有 meta（registry 仓根那份 / release 资产）
 * @returns {{ok: true, meta: {version: string, sha256: string, size: number}}
 *          | {ok: false, reason: string, detail?: string}}
 *   reason: `version-format` 版本号不是 X.Y.Z
 *         ｜ `no-bytes`     没给字节（或给了空的）
 *         ｜ `no-current`   没给现有 meta / 它的版本号读不出来（**fail closed**：无法判定「递增」就不发布）
 *         ｜ `not-increasing` 不大于有效下限（`max(基线, 历史最高已发布)`；等于也不行，见文件头）
 */
export function buildMeta({ version, zipBytes, current } = {}) {
  const v = typeof version === "string" ? version.trim() : "";
  if (!VERSION_RE.test(v)) return { ok: false, reason: "version-format" };

  const size = zipBytes && typeof zipBytes.length === "number" ? zipBytes.length : 0;
  if (size <= 0) return { ok: false, reason: "no-bytes" };

  const floor = effectiveFloor(current);
  if (!floor) return { ok: false, reason: "no-current" };

  const order = compareVersions(v, floor.version);
  if (order === null || order <= 0) {
    const who =
      floor.side === "current" ? "拦截方：--meta-in 基线" : "拦截方：历史最高已发布版本";
    return {
      ok: false,
      reason: "not-increasing",
      detail: `本次 ${v} 必须严格大于 ${floor.version}（${who}；基线 ${current.version.trim()}／历史最高 ${HIGHEST_PUBLISHED}）`,
    };
  }

  return { ok: true, meta: { version: v, sha256: sha256Hex(zipBytes), size } };
}

/**
 * 文本里是否出现令牌前缀。
 *
 * **绝不回显疑似令牌本身**（那是二次泄漏）：只回前缀与出现位置，够定位、不够复制。
 *
 * @returns {{prefix: string, at: number}|null}
 */
export function findToken(text) {
  if (typeof text !== "string" || text.length === 0) return null;
  for (const prefix of TOKEN_PREFIXES) {
    const at = text.indexOf(prefix);
    if (at >= 0) return { prefix, at };
  }
  return null;
}

/**
 * 扫一批产物（`{name, text}`），返回第一处命中。
 *
 * 只该喂**文本**产物（html/js/css）：字体、图片里出现 `ghp_` 这种字节序列纯属巧合，
 * 把二进制一起扫会变成随机假红。
 *
 * @returns {{name: string, prefix: string}|null}
 */
export function scanArtifacts(files) {
  if (!Array.isArray(files)) return null;
  for (const file of files) {
    const hit = findToken(file?.text);
    if (hit) return { name: String(file.name ?? ""), prefix: hit.prefix };
  }
  return null;
}

/** 命令行/构建脚本用的人话（key 与 `buildMeta` 的 reason 一一对应） */
export const REASON_TEXT = Object.freeze({
  "version-format": "版本号必须是 X.Y.Z（三段数字）",
  "no-bytes": "没有拿到 zip 字节，无法现算 sha256",
  "no-current": "读不到线上现有版本号（--meta-in），无法判断是否递增 —— 拒绝产出",
  "not-increasing": "版本号必须严格大于有效下限（基线 与 历史最高已发布版本 取较大者）",
});
