import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifyLicense,
  copyrightBadgeModel,
  copyrightExpired,
  effectiveCopyrightClass,
} from "../src/lib/license.ts";
import type { CopyrightClass } from "../src/lib/license.ts";
import type { TKey } from "../src/lib/i18n.ts";
import type { FontFace } from "../src/lib/ipc.ts";

test("classifyLicense recognizes open, restrictive and unknown licenses", () => {
  assert.equal(classifyLicense("Licensed under the SIL Open Font License 1.1"), "open");
  assert.equal(classifyLicense("Personal use only, may not be redistributed"), "personal");
  assert.equal(classifyLicense("Some custom wording"), "unknown");
  // 2026-10-30 口径：写明 personal use → 个人免费
  assert.equal(
    classifyLicense("Personal use: FREE. Commercial use: buy the commercial license."),
    "personal",
  );
  assert.equal(classifyLicense(null), "unknown");
});

test("weak evidence stays unknown (口径：宁可不说，也不能说错)", () => {
  // 只写「免费」，没说能不能商用
  assert.equal(classifyLicense("免费下载，欢迎分享"), "unknown");
  assert.equal(classifyLicense("This font is free."), "unknown");
  assert.equal(classifyLicense("Freely available from our site"), "unknown");
  // 「保留所有权利 / 不许转发」讲的是分发，不等于收费
  assert.equal(classifyLicense("All rights reserved. May not be redistributed."), "unknown");
  // 明确了才能下结论
  assert.equal(classifyLicense("完全免费，可商用"), "open");
  // 「禁止商用」是收费关键词（2026-10-30）
  assert.equal(classifyLicense("本字体免费，禁止商用"), "restrictive");
});

test("explicit commercial grant beats the word non-commercial", () => {
  assert.equal(
    classifyLicense("This font is freeware. Free for commercial or non-commercial use."),
    "open",
  );
  assert.equal(classifyLicense("不可商用"), "restrictive");
});

test("keywords must match the whole phrase (严格整词，拆开不算)", () => {
  // 免费商用：四个字必须连着
  assert.equal(classifyLicense("免费商用"), "open");
  assert.equal(classifyLicense("免费商"), "unknown");
  assert.equal(classifyLicense("免费"), "unknown");
  assert.equal(classifyLicense("商用"), "unknown");
  assert.equal(classifyLicense("免费 商用"), "unknown");
  // 个人免费
  assert.equal(classifyLicense("个人免费"), "personal");
  // 收费关键词
  assert.equal(classifyLicense("非免费字体"), "restrictive");
  assert.equal(classifyLicense("非商业字体"), "restrictive");
  assert.equal(classifyLicense("商用需授权"), "restrictive");
  assert.equal(classifyLicense("不可商用"), "restrictive");
  // 「可商用」本身仍是免费；「无需授权」不是收费
  assert.equal(classifyLicense("可商用"), "open");
  assert.equal(classifyLicense("个人使用无需授权"), "unknown");
});

test("个人免费只看有没有明确标注（2026-10-30 口径）", () => {
  // 明确标注了「个人免费 / personal use」→ personal，即使同时要求商用授权
  for (const text of [
    "个人免费，商用需授权",
    "本字体个人免费，但不可商用",
    "个人免费下载，禁止商用",
    "仅供个人使用，商用请购买授权",
    "Personal use: FREE. Commercial use: buy the commercial license.",
  ]) {
    assert.equal(classifyLicense(text), "personal", `should be personal: ${text}`);
  }
  // 没标注 → 一律收费
  for (const text of [
    "不可商用",
    "禁止商用",
    "商用需授权",
    "该字体为非商业字体",
    "非免费字体",
  ]) {
    assert.equal(classifyLicense(text), "restrictive", `should be paid: ${text}`);
  }
});

test("short markers need word boundaries", () => {
  assert.equal(classifyLicense("Soflow Sans Display"), "unknown");
  assert.equal(classifyLicense("License: OFL"), "open");
  assert.equal(classifyLicense("GPL2 with font embedding exception"), "open");
  assert.equal(classifyLicense("License: GPLv3"), "open");
});

test("contradictory license text is not guessed", () => {
  assert.equal(
    classifyLicense("Licensed under the SIL Open Font License. Purchase a license for commercial use."),
    "unknown",
  );
});

test("effectiveCopyrightClass maps license text to a copyright class", () => {
  assert.equal(effectiveCopyrightClass("SIL Open Font License"), "free_commercial");
  assert.equal(effectiveCopyrightClass("Trial version, evaluation only"), "paid");
  assert.equal(effectiveCopyrightClass(null), "unknown");
});

test("manual copyright status overrides the auto-detected class", () => {
  assert.equal(effectiveCopyrightClass("SIL Open Font License", "paid"), "paid");
  assert.equal(effectiveCopyrightClass("Trial version", "timelimited"), "timelimited");
  assert.equal(effectiveCopyrightClass(null, "free"), "free_commercial");
});

test('"auto" and unknown override values fall back to auto detection', () => {
  assert.equal(effectiveCopyrightClass("SIL Open Font License", "auto"), "free_commercial");
  assert.equal(effectiveCopyrightClass("SIL Open Font License", undefined), "free_commercial");
  assert.equal(effectiveCopyrightClass(null, "bogus"), "unknown");
});

test('后端回 "free" 不是证据，手动覆盖 "free" 才是用户的意思（v7 分界）', () => {
  // 老缓存 / 老后端可能还在回 "free"：那是 v7 之前放大出来的，不能据它宣称可商用
  assert.equal(effectiveCopyrightClass(null, undefined, "free"), "unknown");
  // 但字体自带的 OFL 原文仍能兜底
  assert.equal(effectiveCopyrightClass("SIL Open Font License", undefined, "free"), "free_commercial");
  // 手动覆盖里的 "free" 是用户当年亲手点的，按商用免费读，且优先于后端结论
  assert.equal(effectiveCopyrightClass(null, "free", "paid"), "free_commercial");
});

test("copyrightExpired judges the YYYY-MM-DD expiry date", () => {
  assert.equal(copyrightExpired(null), false);
  assert.equal(copyrightExpired(undefined), false);
  assert.equal(copyrightExpired(""), false);
  assert.equal(copyrightExpired("not-a-date"), false);
  // 过去的日期 → 已到期
  assert.equal(copyrightExpired("2000-01-01"), true);
  // 很远的未来 → 未到期
  assert.equal(copyrightExpired("9999-12-31"), false);
});

test("「企业授权」系是收费关键词（2026-10-30 口径）", () => {
  for (const text of [
    "字魂字库-企业授权方案",
    "企业授权请联系客服",
    "企业需授权后使用",
  ]) {
    assert.equal(classifyLicense(text), "restrictive", `should be restrictive: ${text}`);
  }
  // 明确写了免费商用的，不被「企业授权」字样拖累
  assert.equal(classifyLicense("本字体免费商用，企业授权请咨询"), "open");
});

// A3 版权徽标展示模型：翻译桩让断言直接看出「哪个键 / 带什么变量」。
const tr = (key: TKey, vars?: Record<string, string | number>) =>
  vars ? `${key}(${Object.values(vars).join("|")})` : `<${key}>`;
const face = (extra: Partial<FontFace> = {}) =>
  ({ style: "Regular", license: null, copyrightClass: null, ...extra }) as unknown as FontFace;

type BadgeCase = {
  name: string;
  face?: Partial<FontFace>;
  override?: string;
  expiry?: string;
  cls: CopyrightClass;
  expired?: boolean;
  text: string;
  title?: string;
};

test("copyrightBadgeModel: 自动分类 / 手动覆盖 / 限时 / 过期", () => {
  const cases: BadgeCase[] = [
    // 自动判定：title 退回详情面板那句，只显示「未知」不空着
    { name: "自动 OFL → 商用免费", face: { license: "SIL Open Font License 1.1" }, cls: "free_commercial", text: "<copyright.free_commercial>" },
    { name: "自动目录分类 paid → 收费", face: { copyrightClass: "paid" }, cls: "paid", text: "<copyright.paid>" },
    { name: "自动无证据 → 未知", cls: "unknown", text: "<copyright.unknown>" },
    // 手动 paid：即使有到期日也不算过期、不附日期，text/title 都是 paidBadge
    { name: "手动 paid 带日期", face: { license: "SIL Open Font License 1.1" }, override: "paid", expiry: "2000-01-01", cls: "paid", text: "<copyright.paidBadge>", title: "<copyright.paidBadge>" },
    // 手动 timelimited：text/title 都是「已购买（日期）」，无日期退回 purchasedBadge
    { name: "手动 timelimited 有日期", override: "timelimited", expiry: "9999-12-31", cls: "timelimited", text: "copyright.purchasedWithDate(9999-12-31)", title: "copyright.purchasedWithDate(9999-12-31)" },
    { name: "手动 timelimited 无日期", override: "timelimited", cls: "timelimited", text: "<copyright.purchasedBadge>", title: "<copyright.purchasedBadge>" },
    // 自动 timelimited：限时 ≠ 已购买，text 仍是 timelimited，title 只带日期；过期时 title 先说过期
    { name: "自动 timelimited 有日期", face: { copyrightClass: "timelimited" }, expiry: "9999-12-31", cls: "timelimited", text: "<copyright.timelimited>", title: "<copyright.expiryDate>: 9999-12-31" },
    { name: "自动 timelimited 已过期", face: { copyrightClass: "timelimited" }, expiry: "2000-01-01", cls: "timelimited", expired: true, text: "<copyright.timelimited>", title: "<copyright.expiryDate>: 2000-01-01 — <copyright.expired>" },
    // 日期只属于限时：自动非限时即使填了到期日也不进 title
    { name: "自动非限时带日期", face: { license: "SIL Open Font License 1.1" }, expiry: "2000-01-01", cls: "free_commercial", text: "<copyright.free_commercial>" },
  ];
  for (const c of cases) {
    assert.deepEqual(
      copyrightBadgeModel([face(c.face)], c.override ?? null, c.expiry ?? null, tr),
      { cls: c.cls, expired: c.expired ?? false, text: c.text, title: c.title ?? "<detail.copyright>" },
      c.name,
    );
  }
});
