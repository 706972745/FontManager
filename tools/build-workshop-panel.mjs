/**
 * 打包「插件中心面板」（插件中心 M1，v3）。
 *
 * 输入：vite 构建产出的 `dist/workshop.html` + 它真正用到的那几个 chunk。
 * 输出：`panel-fm.zip`（含 workshop.html 与 assets/），另打印 sha256 / 体积 / 内部结构。
 *
 * **资产名带软件前缀**（`panel-fm.zip` / `panel-fm-meta.json`）：插件库与发布仓是
 * FontManager 和 AssetManager 共用的，面板各自发布、互不覆盖。AssetManager 将来出
 * `panel-am.zip`，主程序读的是自己那一个固定名字（见 docs/多软件共用插件库.md）。
 *
 * 为什么只打包「用到的」那几个 chunk：vite 的多入口构建会把公共依赖（react 等）
 * 拆成共享 chunk，主程序与面板都会引用它们。把整个 dist/ 塞进 zip 会把主程序的
 * 产物也带进去 —— 面板就变成了半个主程序，独立更新的意义就没了。
 *
 * 用法：`node tools/build-workshop-panel.mjs --version 1.4.7 --meta-in <现有 meta 的路径>`
 * （构建前先跑 `npm run build`）
 * 输出目录可用环境变量覆盖：`WORKSHOP_PANEL_OUT`。
 *
 * 2026-11-28 起它同时负责**发布口径**（以前只打印 sha，meta 靠手抄 —— 实测漂了 4 个版本）：
 * - `--version X.Y.Z`：要发布的版本；**缺省则只出 zip、不写 meta**（老调用方不受影响）；
 * - `--meta-in <path>`：线上现有 meta（registry 仓根那份），版本闸门拿它比大小；
 * - 产物里扫到 GitHub 令牌前缀 → `exit 1`（安全红线，判定逻辑在 `tools/panel-meta.mjs`）。
 */
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "fs";
import { deflateRawSync } from "zlib";
import { dirname, join, relative, resolve } from "path";
import { fileURLToPath } from "url";
import { buildMeta, effectiveFloor, REASON_TEXT, scanArtifacts, sha256Hex } from "./panel-meta.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const outDir = process.env.WORKSHOP_PANEL_OUT ?? "E:/Users/87557/文档/wordbuddy/软件迭代/_tmp/workshop-panel-out";
const outZip = join(outDir, "panel-fm.zip");

/** 读到的 LF 版 html（懒加载缓存，见 readWorkshopHtml） */
let cachedHtml = null;

/**
 * 读 dist/workshop.html，并把换行**归一成 LF**。
 *
 * 为什么必须归一：这个文件是原样进 zip 的（JS / CSS 由 vite 生成，本来就是 LF），
 * 而 zip 的 sha256 是 panel-fm-meta.json / 面板自动更新的硬门槛。Windows 上
 * core.autocrlf=true 会让 checkout 出来的源码带 CRLF，跟着一路进产物 —— 同一份源码
 * 打出来的包 sha256 变成 173,629（线上是 173,618），看起来像「包被动过」。
 * 仓库根的 .gitattributes 已把 workshop.html 固定成 LF，这里是给老工作区的兜底。
 */
function readWorkshopHtml() {
  // 只读一次：这个函数被 collectAssets 和打包主流程各调一次，缓存后提示也只打一遍
  if (cachedHtml !== null) return cachedHtml;
  const raw = readFileSync(join(dist, "workshop.html"), "utf8");
  const lf = raw.replace(/\r\n?/g, "\n");
  if (lf !== raw) {
    console.warn("提示：dist/workshop.html 含 CRLF，已按 LF 归一（见仓库根 .gitattributes）");
  }
  cachedHtml = lf;
  return lf;
}

/** 收集 workshop.html 引用到的所有 chunk（含它们 import 的共享 chunk） */
function collectAssets() {
  const html = readWorkshopHtml();
  const queue = [];
  const seen = new Set();
  const push = (rel) => {
    const clean = rel.replace(/^\//, "").replace(/^\.\//, "");
    if (!clean.startsWith("assets/")) return;
    if (seen.has(clean)) return;
    seen.add(clean);
    queue.push(clean);
  };
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) push(m[1]);
  // 顺着 import 关系把共享 chunk 也带上
  while (queue.length > 0) {
    const cur = queue.shift();
    let text;
    try {
      text = readFileSync(join(dist, cur), "utf8");
    } catch {
      continue;
    }
    for (const m of text.matchAll(/["'](?:\.\/|assets\/)([^"']+\.(?:js|css))["']/g)) {
      // chunk 里的相对引用（"./x-xxx.js"）与绝对引用（"assets/x-xxx.js"）
      // 都归一到 dist 下的 assets/ 路径
      push(`assets/${m[1]}`);
    }
  }
  return [...seen].sort();
}

// ── 极简 ZIP 写入器（store + deflate；不引第三方依赖）─────────────────
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function writeZip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const deflated = deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const payload = useDeflate ? deflated : data;
    const method = useDeflate ? 8 : 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 文件名
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10); // time
    local.writeUInt16LE(0x21, 12); // date（固定值：产物要可复现）
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, payload);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0x21, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(payload.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);
    offset += local.length + nameBuf.length + payload.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, centralBuf, end]);
}

// ── 参数 ──────────────────────────────────────────────────────────────
function flag(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : "";
}
const versionArg = flag("--version").trim();
const metaInArg = flag("--meta-in").trim();

// ── 主流程 ────────────────────────────────────────────────────────────
if (!statSync(join(dist, "workshop.html"), { throwIfNoEntry: false })) {
  throw new Error("dist/workshop.html 不存在 —— 先跑 `npm run build`");
}
const assets = collectAssets();
const entries = [
  { name: "workshop.html", data: Buffer.from(readWorkshopHtml(), "utf8") },
  ...assets.map((rel) => ({ name: rel, data: readFileSync(join(dist, rel)) })),
];
const zip = writeZip(entries);

/**
 * 安全红线：面板产物里**不许出现任何令牌**。
 *
 * 面板是公开下载的 release 资产 —— 令牌一旦被打进 chunk，等于全世界都拿到了。
 * 只扫文本产物（html/js/css）：字体、图片里出现 `ghp_` 这种字节序列纯属巧合，
 * 连二进制一起扫会变成随机假红。内置的 `GITHUB_CLIENT_ID`（`Ov23li…`）是**公开
 * client_id**，不在黑名单里 —— 加进去就是每次构建都假红。
 */
const leaked = scanArtifacts(
  entries
    .filter((e) => /\.(?:html|js|css)$/.test(e.name))
    .map((e) => ({ name: e.name, text: e.data.toString("utf8") })),
);
if (leaked) {
  console.error(`安全红线：${leaked.name} 里出现 ${leaked.prefix} 开头的字符串（疑似 GitHub 令牌）`);
  console.error("拒绝产出：这个 zip 会被公开下载，令牌绝不能进产物。");
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(outZip, zip);

const sha = sha256Hex(zip);
console.log(`输出：${outZip}`);
console.log(`体积：${zip.length} 字节`);
console.log(`sha256：${sha}`);
console.log("内部结构：");
for (const e of entries) console.log(`  ${e.name}（${e.data.length} 字节）`);

// ── meta：有 --version 才写，sha256/size 由**刚写出的字节**现算 ──────────
if (!versionArg) {
  console.log("未传 --version：只出 zip，不写 panel-fm-meta.json（正式发布请带上 --version）。");
} else {
  let current = null;
  if (metaInArg) {
    try {
      current = JSON.parse(readFileSync(resolve(metaInArg), "utf8"));
    } catch (err) {
      // 读不到基线 = 无法判定「是否递增」→ fail closed，绝不猜一个版本号发出去
      console.error(`拒绝产出：读不了 --meta-in 指定的现有 meta（${metaInArg}）：${err.message}`);
      process.exit(1);
    }
  }
  const built = buildMeta({ version: versionArg, zipBytes: zip, current });
  if (!built.ok) {
    console.error(`拒绝产出 v${versionArg}：${REASON_TEXT[built.reason] ?? built.reason}`);
    // detail 里带具体数字（基线 / 历史最高 / 本次），拒绝时才知道该改哪一格
    if (built.detail) console.error(`  ${built.detail}`);
    process.exit(1);
  }
  const metaPath = join(outDir, "panel-fm-meta.json");
  writeFileSync(metaPath, JSON.stringify(built.meta, null, 2) + "\n");
  console.log(`meta：${metaPath}`);
  console.log(
    `  version=${built.meta.version}  size=${built.meta.size}  sha256=${built.meta.sha256}`,
  );
  // 打印**有效下限**而不是基线：基线可能是旧的（实测仓根那份比线上落后 4 个版本），
  // 只印 "> 1.4.1" 会让人误以为 1.4.2 也能发 —— 真正拦它的是历史最高 1.4.6。
  const floor = effectiveFloor(current);
  console.log(
    `  版本闸门：> ${floor?.version ?? "?"}（${floor?.side === "current" ? "--meta-in 基线" : "历史最高已发布版本"}）`,
  );
}
