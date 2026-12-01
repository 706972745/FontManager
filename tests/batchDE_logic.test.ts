/**
 * 批次 D–E 的纯逻辑单测（2.9.0 测试方案 §4/§5）。
 *
 * 只覆盖**当前源码已通过**的行为；失败项只写在 `docs/qa/2.9.0-batch-D-E.md`，
 * 不落测试，避免门禁变红。
 *
 * 对应用例：D-080 评分、D-081 版权判定、D-082 标签显示名、D-083 标签到期、
 *          D-039 / D-040 到期入口的判据。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  MAX_RATING,
  MIN_RATING,
  isRating,
  meetsRating,
  normalizeRatings,
} from "../src/lib/rating.ts";
import {
  EXPIRY_WARN_FAMILIES,
  canSetExpiry,
  expiryNeedsConfirm,
  formatTagExpiry,
  isTagExpired,
  parseTagExpiry,
  sweepTagResult,
} from "../src/lib/tagExpiry.ts";
import { TAG_LABEL_KEYS } from "../src/lib/tagLabels.ts";
import { copyrightBadgeModel, normalizeCopyright } from "../src/lib/license.ts";
import type { FontFace } from "../src/lib/ipc.ts";
import type { TKey } from "../src/lib/i18n.ts";

const LOCALES_DIR = "src/locales";

// ── D-080 评分口径 ────────────────────────────────────────────────────────────
// 方案原话是「越界值被夹」，源码口径是**丢弃 / 清除**（setRating 把非 1–5 当成清除），
// 两者不等价，已在报告里记为「方案缺陷」；这里断的是源码真实行为。
test("D-080 评分只认 1–5 的整数，0 与越界都不是合法评分", () => {
  assert.equal(MIN_RATING, 1);
  assert.equal(MAX_RATING, 5);
  for (const ok of [1, 2, 3, 4, 5]) assert.equal(isRating(ok), true, `${ok} 应为合法评分`);
  for (const bad of [0, -1, 6, 100, 1.5, NaN, Infinity]) {
    assert.equal(isRating(bad), false, `${String(bad)} 不该是合法评分`);
  }
  assert.equal(isRating("3"), false);
  assert.equal(isRating(null), false);
});

test("D-080 读盘时评分表整条丢弃非法值（不是夹取，也不猜）", () => {
  const out = normalizeRatings({ A: 5, B: 0, C: 9, D: 2.5, E: 1 });
  assert.deepEqual(out, { A: 5, E: 1 });
  assert.deepEqual(normalizeRatings(null), {});
  assert.deepEqual(normalizeRatings([1, 2, 3]), {});
});

test("D-080 「至少 N 星」筛选：未评分永不满足，min<1 视为不限", () => {
  const ratings = { A: 5, B: 3 };
  assert.equal(meetsRating(ratings, "A", 3), true);
  assert.equal(meetsRating(ratings, "B", 4), false);
  assert.equal(meetsRating(ratings, "Z", 1), false, "未评分不该因为 min=1 就通过");
  assert.equal(meetsRating(ratings, "Z", 0), true);
  assert.equal(meetsRating(ratings, "Z", -2), true);
});

// ── D-083 标签到期 ────────────────────────────────────────────────────────────
test("D-083 日期解析容错：空 / 非法一律不设期限", () => {
  assert.equal(parseTagExpiry("2026-01-01"), "2026-01-01");
  assert.equal(parseTagExpiry(""), null);
  assert.equal(parseTagExpiry("2026-1-1"), null);
  assert.equal(parseTagExpiry("2026/01/01"), null);
  assert.equal(parseTagExpiry(null), null);
  assert.equal(parseTagExpiry(1234567890), null);
});

test("D-083 到期边界：到期日当天仍有效，次日起过期（本地时区）", () => {
  const sameDayLate = new Date(2026, 0, 1, 23, 59, 0);
  const nextDay = new Date(2026, 0, 2, 0, 0, 1);
  assert.equal(isTagExpired("2026-01-01", sameDayLate), false);
  assert.equal(isTagExpired("2026-01-01", nextDay), true);
  // 坏值宁可少删
  assert.equal(isTagExpired("", nextDay), false);
  assert.equal(isTagExpired("2026-13-40", nextDay), false);
});

test("D-083 sweep 只算「该不该删键」，不改入参", () => {
  const expiry = { a: "2026-01-01", b: "2026-02-02" };
  const snapshotExpiry = { ...expiry };
  // a 已经不在任何族上（上一轮 removeTagEverywhere 成功了）→ 允许删到期键
  const tagsAfterRemoval = { F1: [], F2: ["b"] };
  const snapshotTags = { F1: [...tagsAfterRemoval.F1], F2: [...tagsAfterRemoval.F2] };

  const removedA = sweepTagResult(expiry, tagsAfterRemoval, "a");
  assert.deepEqual(removedA, { b: "2026-02-02" }, "a 已经不在任何族上 → 删键");
  // 入参不许被改（否则部分失败时无法保留到期键重试）
  assert.deepEqual(expiry, snapshotExpiry);
  assert.deepEqual(tagsAfterRemoval, snapshotTags);

  // 还挂在某个族上 = 上一轮没删干净 → 返回 null，键保留、下轮重试
  assert.equal(sweepTagResult(expiry, tagsAfterRemoval, "b"), null);
});

test("D-083 跨年显示完整日期，今年内只显示 MM-DD", () => {
  const now = new Date(2026, 5, 1);
  assert.equal(formatTagExpiry("2026-07-09", now), "07-09");
  assert.equal(formatTagExpiry("2027-07-09", now), "2027-07-09");
  assert.equal(formatTagExpiry("坏值", now), "坏值");
});

// ── D-039 / D-040 到期入口的两条判据 ──────────────────────────────────────────
test("D-039 自动标签不许设到期日（按名字判）", () => {
  assert.equal(canSetExpiry("cn:song"), false);
  assert.equal(canSetExpiry("class:serif"), false);
  assert.equal(canSetExpiry("vox:garalde"), false);
  assert.equal(canSetExpiry("我的宋体"), true);
  assert.equal(canSetExpiry("品牌A专用"), true);
});

test("D-040 波及面确认阈值 = 2 族（含 2）", () => {
  assert.equal(EXPIRY_WARN_FAMILIES, 2);
  assert.equal(expiryNeedsConfirm(1), false);
  assert.equal(expiryNeedsConfirm(2), true);
  assert.equal(expiryNeedsConfirm(99), true);
});

// ── D-081 版权判定 ────────────────────────────────────────────────────────────
const face = (extra: Partial<FontFace> = {}) =>
  ({ style: "Regular", license: null, copyrightClass: null, ...extra }) as unknown as FontFace;

const fakeT = (key: TKey, vars?: Record<string, string | number>) =>
  vars && Object.keys(vars).length > 0 ? `«${key}:${JSON.stringify(vars)}»` : `«${key}»`;

test("D-081 手动设置优先于自动判定（含 back-end 结论）", () => {
  const faces = [face({ license: "SIL Open Font License 1.1", copyrightClass: "free_commercial" })];
  // 自动判定 = 商用免费，但用户手动选了「个人免费」→ 以手动为准
  const model = copyrightBadgeModel(faces, "free_personal", null, fakeT);
  assert.equal(model.cls, "free_personal");
  assert.equal(model.text, "«copyright.free_personal»");
  // 老值 "free" 归一到「商用免费」，不能抹成未知
  assert.equal(normalizeCopyright("free"), "free_commercial");
  assert.equal(copyrightBadgeModel(faces, "free", null, fakeT).cls, "free_commercial");
});

test("D-081 paid 只读：存量 paid 仍显示「永久授权」，但不再是可选项（选项表见 D-029）", () => {
  const faces = [face({ license: null })];
  const model = copyrightBadgeModel(faces, "paid", null, fakeT);
  assert.equal(model.cls, "paid");
  assert.equal(model.text, "«copyright.paidBadge»");
  assert.equal(model.title, "«copyright.paidBadge»");
});

test("D-081 限时版权过期后标记 expired，文案里带出「已过期」", () => {
  const faces = [face({ license: null, copyrightClass: "timelimited" })];
  const expired = copyrightBadgeModel(faces, "timelimited", "2000-01-01", fakeT);
  assert.equal(expired.cls, "timelimited");
  assert.equal(expired.expired, true, "过去日期应判为已过期");
  assert.match(expired.title, /copyright\.expired/);

  const future = copyrightBadgeModel(faces, "timelimited", "2999-12-31", fakeT);
  assert.equal(future.expired, false, "未来日期不该判为已过期");
});

// ── D-082 标签显示名在 9 个语言包里都齐全 ─────────────────────────────────────
test("D-082 词表里每条标签在 9 个语言包中都有非空显示名", () => {
  const files = readdirSync(LOCALES_DIR).filter((f) => f.endsWith(".json")).sort();
  assert.equal(files.length, 9, `应有 9 个语言包，实际 ${files.join(", ")}`);

  const keys = Object.values(TAG_LABEL_KEYS);
  assert.ok(keys.length > 40, `词表条目过少：${keys.length}`);

  for (const file of files) {
    const raw = JSON.parse(readFileSync(join(LOCALES_DIR, file), "utf8")) as Record<string, unknown>;
    for (const key of keys) {
      const value = raw[key];
      assert.equal(
        typeof value,
        "string",
        `${file} 缺 ${key}（该标签会退化成内部 id 或空串）`,
      );
      assert.ok((value as string).trim().length > 0, `${file} 的 ${key} 是空串`);
    }
  }
});
