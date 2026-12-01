import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  HIGHEST_PUBLISHED,
  TOKEN_PREFIXES,
  buildMeta,
  compareVersions,
  effectiveFloor,
  findToken,
  scanArtifacts,
  sha256Hex,
} from "../tools/panel-meta.mjs";

/**
 * 面板发布口径（T04）。三条断言对应三起真实事故：
 *
 * 1. **meta 与 zip 对不上**：`panel-fm-meta.json` 一直是手工编辑的 release 资产，
 *    取证时客户端读的是 `1.4.5 / 7bb5278f…`，registry 仓根那份是 `1.4.1 / b5ffa379…`
 *    —— 差 4 个版本。根治办法不是「记得改」，而是**sha256 / size 由写出的字节现算**，
 *    函数签名里根本没有「传一个 sha 进来」的口子。
 * 2. **版本不递增**：1.4.6 曾真发布过又回退，客户端只装「严格大于本机」的面板
 *    （`workshop.rs` 的 `remote > local`）—— 再发一次 1.4.6，那批机器永远收不到更新。
 * 3. **产物含令牌**：面板是公开下载的 release 资产，`ghp_…` 进 chunk 等于公开泄漏。
 *    但内置的 `GITHUB_CLIENT_ID`（`Ov23li…`）是公开 client_id，**不能**进黑名单，
 *    否则每次构建都假红。
 */

const root = new URL("../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");

/** 一小段「像 zip」的字节：内容不重要，重要的是数字对得上 */
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x11, 0x22, 0x33]);
const CURRENT = { version: "1.5.0", sha256: "old", size: 1 };

test("sha256 与 size 由字节现算，传进来的 sha 一律无效", () => {
  const out = buildMeta({ version: "1.5.1", zipBytes: ZIP, current: CURRENT });
  assert.equal(out.ok, true);
  assert.equal(out.meta.version, "1.5.1");
  assert.equal(out.meta.size, ZIP.length, "size 必须是真实字节数");
  assert.equal(out.meta.sha256, sha256Hex(ZIP), "sha256 必须与 sha256sum 同口径");

  // 同一份字节算两次必须一样（发布要可复现）
  const again = buildMeta({ version: "1.5.1", zipBytes: ZIP, current: CURRENT });
  assert.deepEqual(again.meta, out.meta);

  // 换一个字节就变
  const tweaked = Buffer.from([...ZIP.slice(0, -1), 0x34]);
  assert.notEqual(sha256Hex(tweaked), out.meta.sha256);

  // 关键：函数签名里没有「外部传 sha」的口子，塞进来也不生效
  const injected = buildMeta({
    version: "1.5.1",
    zipBytes: ZIP,
    current: CURRENT,
    sha256: "deadbeef",
    size: 999_999,
  });
  assert.equal(injected.meta.sha256, out.meta.sha256, "外部传 sha 必须被忽略");
  assert.equal(injected.meta.size, ZIP.length, "外部传 size 必须被忽略");

  assert.equal(buildMeta({ version: "1.5.1", zipBytes: Buffer.alloc(0), current: CURRENT }).reason, "no-bytes");
});

test("版本号必须严格递增：等于历史最大值也拒", () => {
  const at = (version: string, current: { version: string } = CURRENT) =>
    buildMeta({ version, zipBytes: ZIP, current });

  // 1.5.0 = 线上实际已发布的最大值（1.4.6 发过又被回退；1.5.0 是刚发布的权限修复版），
  // 再发一次等于的那版，装过它的机器永远收不到更新
  for (const bad of ["1.5.0", "1.4.9", "1.4.6", "1.0.0", "0.9.9"]) {
    assert.equal(at(bad).reason, "not-increasing", `${bad} 不大于 1.5.0，必须拒`);
    assert.equal(at(bad).ok, false);
  }
  assert.equal(at("1.5.1").ok, true);
  assert.equal(at("2.0.0").ok, true);

  // 格式闸门与「读不到基线」都 fail closed
  assert.equal(at("1.4").reason, "version-format");
  assert.equal(at("v1.5.1").reason, "version-format");
  assert.equal(at("1.5.1-beta").reason, "version-format");
  assert.equal(buildMeta({ version: "1.5.1", zipBytes: ZIP, current: null }).reason, "no-current");
  assert.equal(buildMeta({ version: "1.5.1", zipBytes: ZIP, current: { version: "" } }).reason, "no-current");

  // 比较函数本身（补零口径：1.10.0 > 1.9.9，不能按字符串比）
  assert.equal(compareVersions("1.10.0", "1.9.9"), 1);
  assert.equal(compareVersions("1.4.6", "1.4.6"), 0);
  assert.equal(compareVersions("1.4.5", "1.4.6"), -1);
  assert.equal(compareVersions("x", "1.0.0"), null);
});

test("产物命中令牌前缀被拒，且不回显疑似令牌本身", () => {
  // 五种前缀都要认
  for (const prefix of TOKEN_PREFIXES) {
    assert.equal(findToken(`前缀 ${prefix}AAAAAAAA`).prefix, prefix);
  }
  assert.equal(findToken("这里没有任何凭据"), null);
  assert.equal(findToken(""), null);
  assert.equal(findToken(undefined), null);

  const hit = findToken("const t = 'ghp_0123456789abcdefghij';");
  assert.equal(hit.prefix, "ghp_");
  assert.equal(JSON.stringify(hit).includes("0123456789"), false, "只回前缀与位置，绝不回显令牌");

  const leaked = scanArtifacts([
    { name: "assets/workshop-x.js", text: "const a = 1;" },
    { name: "assets/workshop-y.js", text: "const token = 'github_pat_AAA';" },
  ]);
  assert.equal(leaked.name, "assets/workshop-y.js");
  assert.equal(leaked.prefix, "github_pat_");
  assert.equal(scanArtifacts([{ name: "a.js", text: "ok" }]), null);
  assert.equal(scanArtifacts([]), null);
});

test("基线比历史最高还旧时，历史最高仍是硬下限（否则会发出死版本）", () => {
  // registry 仓根那份写的是 1.4.1（真发生过：客户端读 1.4.5，仓根还停在 1.4.1）
  const stale = { version: "1.4.1", sha256: "old", size: 1 };

  const out = buildMeta({ version: "1.4.2", zipBytes: ZIP, current: stale });
  assert.equal(out.ok, false, "1.4.2 必须被拒：装过 1.4.9 的机器永远收不到它");
  assert.equal(out.reason, "not-increasing");
  assert.match(out.detail, /1\.5\.0/, "拒绝理由要点明是「历史最高 1.5.0」拦下的");
  assert.match(out.detail, /1\.4\.1/, "同时给出基线，别让人误以为基线才是拦它的那一侧");
  assert.match(out.detail, /历史最高已发布版本/, "要说清拦截方");

  // 同一份旧基线下，1.5.1 仍可正常发布
  assert.equal(buildMeta({ version: "1.5.1", zipBytes: ZIP, current: stale }).ok, true);

  // 基线比历史最高新时以基线为准（不能倒退）
  const ahead = { version: "2.0.0", sha256: "old", size: 1 };
  assert.equal(buildMeta({ version: "1.9.0", zipBytes: ZIP, current: ahead }).ok, false);
  assert.equal(buildMeta({ version: "2.0.1", zipBytes: ZIP, current: ahead }).ok, true);
  assert.equal(effectiveFloor(ahead)?.side, "current");
  assert.equal(effectiveFloor(stale)?.version, HIGHEST_PUBLISHED);
  assert.equal(effectiveFloor(null), null);
});

test("黑名单不含公开 client_id（否则每次构建假红）", () => {
  // 只判**名单本身**，不 grep 全文：文件头注释里正好在解释「别把 Ov23li… 加进来」，
  // 全文 grep 会把这段说明自身判成命中（假红的另一种形态）。
  assert.deepEqual(
    [...TOKEN_PREFIXES],
    ["ghp_", "github_pat_", "gho_", "ghu_", "ghs_"],
    "只认这五个 GitHub 令牌前缀",
  );
  assert.equal(
    TOKEN_PREFIXES.some((p) => p.startsWith("Ov")),
    false,
    "内置 GITHUB_CLIENT_ID 是公开 client_id，不能进黑名单",
  );

  // 构建脚本要真的把这三件事接上（--version / --meta-in / 令牌自检 exit 1）
  const build = read("tools/build-workshop-panel.mjs");
  assert.match(build, /flag\("--version"\)/);
  assert.match(build, /flag\("--meta-in"\)/);
  assert.match(build, /scanArtifacts\(/);
  assert.match(build, /buildMeta\(\{ version: versionArg, zipBytes: zip, current \}\)/);
  assert.match(build, /panel-fm-meta\.json/);
  assert.match(build, /process\.exit\(1\)/);
});
