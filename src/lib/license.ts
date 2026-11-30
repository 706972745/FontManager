import type { FontFace } from "./ipc";
import type { TKey } from "./i18n";
export type LicenseClass = "open" | "personal" | "restrictive" | "unknown";

/**
 * 判定口径（与 src-tauri/src/copyright.rs 逐条对齐，别只改一边）：
 * **不能百分百确定就不下结论**。只有「许可证身份」或「明确写了商用／收费」才给结果，
 * 只写「免费」「freely available」「保留所有权利」的一律 unknown。
 *
 * 被删掉的旧规则（误判来源）：「免费」单字判 open、"ofl"/"gpl" 裸子串、只写 free 就算能商用。
 */

/** 许可证身份：这些许可证按条文本身允许商用 */
const OPEN_LICENSE_MARKERS = [
  "sil open font license",
  "open font license",
  "apache license",
  "mit license",
  "bsd license",
  "bsd 2-clause",
  "bsd 3-clause",
  "mozilla public license",
  "isc license",
  "zlib license",
  "wtfpl",
  "public domain",
  "cc0",
  "unlicense",
  "ubuntu font licence",
  "ubuntu font license",
  "gnu general public license",
  "arphic public license",
  "ipa font license",
];

/** 短标记需要词边界，避免 soflow / logo 误命中。[标记, 允许紧跟版本号数字] */
const OPEN_WORD_MARKERS: [string, boolean][] = [
  ["ofl", true],
  ["gpl", true],
  ["cc by", false],
];

/** 英文「明确允许商用」：`free for commercial or non-commercial use` 属于允许商用，
 *  必须先于 non-commercial 判定，否则会把「可以商用」判成「不许商用」。 */
const OPEN_EXPLICIT_EN = [
  "free for commercial",
  "commercial use is free",
  "commercial use: free",
  "free for any commercial",
];

/**
 * 中文「可商用」类声明（2026-10-30 起**严格整词**）：
 * 关键词必须完整连续出现，拆开一律不算（「免费商」不算、「免费」两个字也不算）。
 */
const OPEN_EXPLICIT_MARKERS = ["免费商用", "商用免费", "免费可商用", "可免费商用"];

/** 会被否定词吃掉的「可商用」类整词（「不可商用」不能算免费） */
const OPEN_EXPLICIT_GUARDED = ["可商用", "允许商用", "商用授权免费"];

/** 否定前缀：紧挨在关键词前面时这个词作废 */
const NEG_PREFIX = ["不", "非", "无", "免", "未", "勿", "禁"];

/** 「个人免费」整词（中文按原文匹配，不需要小写） */
const PERSONAL_EXACT = [
  "个人免费",
  "免费供个人",
  "个人版免费",
  "个人使用免费",
  "免费个人使用",
];

/**
 * 「个人使用免费、商用另购授权」的**英文**写法 → personal。
 * 中文的「不可商用 / 禁止商用 / 非商业使用」不在这里：2026-10-30 起归收费。
 */
const PERSONAL_ONLY_MARKERS = [
  "personal use only",
  "for personal use only",
  "personal use: free",
  "personal use is free",
  "non-commercial",
  "noncommercial",
  "not for commercial",
  "仅限个人",
  "仅供个人",
];

/** 收费关键词（严格整词，2026-10-30 用户给定） */
const PAID_EXACT = [
  "非免费字体",
  "非免费",
  "非商业字体",
  "非商业",
  "商用需授权",
  // 「企业授权」系（2026-10-30 用户口径）：出现即说明商用要另买授权
  "企业授权方案",
  "企业需授权",
  "企业授权",
  "商用需要授权",
  "商用需购买授权",
  "不可商用",
  "禁止商用",
  "收费",
  "付费",
];

/** 会被「无需 / 不需 / 免费」否定的收费词 */
const PAID_GUARDED = ["购买授权", "购买商业授权", "需授权", "商用授权"];

/** 英文的收费 / 试用表述 */
const PAID_MARKERS_EN = [
  "purchase a license",
  "purchase license",
  "requires a license",
  "buy the commercial license",
  "commercial license required",
  "evaluation only",
  "evaluation purposes",
  "trial version",
  "demo version",
  "shareware",
  "试用版",
  "演示版",
];

/** 与开源许可证身份直接冲突：同时出现说明这份文本也在讲收费 */
const HARD_CONFLICT = [
  "purchase a license",
  "requires a license",
  "购买授权",
  "需授权",
  "商用需授权",
  "不可商用",
  "禁止商用",
  "非免费",
  "非商业",
  "trial version",
  "demo version",
  "evaluation only",
  "收费",
  "付费",
];

/** 词边界匹配：前面不能是字母；后面按「是否允许版本号」判断（GPL2 / GPLv3 / OFL1.1） */
function containsWord(hay: string, word: string, allowDigit: boolean): boolean {
  let from = 0;
  for (;;) {
    const i = hay.indexOf(word, from);
    if (i < 0) return false;
    const before = i === 0 ? "" : hay[i - 1];
    if (!/[a-z]/i.test(before) && boundaryOk(hay.slice(i + word.length), allowDigit)) {
      return true;
    }
    from = i + 1;
  }
}

function boundaryOk(rest: string, allowDigit: boolean): boolean {
  const c = rest[0];
  if (c === undefined) return true;
  if (/[0-9]/.test(c)) return allowDigit;
  if (/[a-z]/i.test(c)) {
    if (!allowDigit || (c !== "v" && c !== "V")) return false;
    const d = rest[1];
    return d === undefined || !/[a-z]/i.test(d);
  }
  return true; // 标点、空格、中文等一律视为边界
}

function hasAny(hay: string, markers: string[]): boolean {
  return markers.some((m) => hay.includes(m));
}

/**
 * 整词命中 + 否定前缀检查（与 Rust `copyright.rs::guarded_hit` 同义）：
 * 关键词必须完整连续出现，且正前方不能紧挨否定字。
 * 「不可商用」是收费词、「可商用」才是免费声明 —— 只靠 includes 会把前者误判成后者。
 */
function guardedHit(hay: string, keys: string[], deny: string[]): string | null {
  for (const k of keys) {
    let from = 0;
    for (;;) {
      const i = hay.indexOf(k, from);
      if (i < 0) break;
      const prev = i === 0 ? "" : hay[i - 1];
      if (!deny.includes(prev)) return k;
      from = i + 1;
    }
  }
  return null;
}

export function classifyLicense(text: string | null): LicenseClass {
  if (!text) return "unknown";
  const t = text.toLowerCase();

  // ① 许可证身份（同段落里又要收费 → 不猜）
  const identity =
    hasAny(t, OPEN_LICENSE_MARKERS) ||
    OPEN_WORD_MARKERS.some(([w, digit]) => containsWord(t, w, digit));
  if (identity) {
    return hasAny(t, HARD_CONFLICT) ? "unknown" : "open";
  }
  // ①b 英文明确允许商用
  if (hasAny(t, OPEN_EXPLICIT_EN)) return "open";
  // ② 免费商用（严格整词；「可商用」要被否定前缀检查拦住）——最干净的结论，先判
  if (hasAny(t, OPEN_EXPLICIT_MARKERS) || guardedHit(t, OPEN_EXPLICIT_GUARDED, NEG_PREFIX)) {
    return "open";
  }
  // ③ 明确标注「个人免费 / personal use」→ personal（即使同时说「商用需授权 / 不可商用」）
  //    2026-10-30 口径：能不能算个人免费，只看有没有明确标注；没标注的一律收费。
  //    所以这一步必须先于收费关键词。
  if (PERSONAL_EXACT.some((m) => text.includes(m))) return "personal";
  if (hasAny(t, PERSONAL_ONLY_MARKERS)) return "personal";
  // ④ 收费关键词（严格整词）
  if (
    hasAny(t, PAID_EXACT) ||
    guardedHit(t, PAID_GUARDED, NEG_PREFIX) !== null ||
    hasAny(t, PAID_MARKERS_EN)
  ) {
    return "restrictive";
  }
  return "unknown";
}

/**
 * 版权状态：
 *   free_commercial = 商用免费（OFL / 公有领域 / 明确写「可商用」）
 *   free_personal   = 个人免费（免费，但授权只覆盖个人 / 非商业用途）
 *   paid            = 收费
 *   timelimited     = 版权有时间限制
 *   unknown         = 未知
 *
 * 旧版本只有一个 "free"，读老数据时统一按「商用免费」处理（见 normalizeCopyright）。
 */
export type CopyrightClass =
  | "free_commercial"
  | "free_personal"
  | "paid"
  | "timelimited"
  | "unknown";

/**
 * 把历史值（"free"）和别名归一成新的分类键；认不出来返回 null。
 *
 * `"free"` 的归属要分两个方向看，别混：
 *   - **手动覆盖**（用户当年在详情面板亲手点的「免费」）→ 按「商用免费」读。那是人的
 *     声明，不是软件替他猜的；抹成「未知」会让老库里所有手工标注失效，按钮一排都不亮。
 *   - **自动判定结论**（`dirClass`）→ 绝不当证据。「free」是 v7 之前把笼统值放大成
 *     「商用免费」的产物，调用方必须挡在门外（见 `effectiveCopyrightClass`）。
 */
export function normalizeCopyright(value: string | null | undefined): CopyrightClass | null {
  switch ((value ?? "").trim()) {
    case "free":
      return "free_commercial";
    case "commercial":
    case "free_commercial":
    case "freeCommercial":
      return "free_commercial";
    case "personal":
    case "free_personal":
    case "freePersonal":
      return "free_personal";
    case "paid":
      return "paid";
    case "timelimited":
    case "timeLimited":
    case "time_limited":
      return "timelimited";
    case "unknown":
      return "unknown";
    default:
      return null;
  }
}

/**
 * 计算字族的实际版权分类。
 *
 * 权重的唯一来源是**后端**（`copyright.rs`）：它手里才有授权文档、name 表原文、
 * 以及「这份文档能不能归属到这个字族」的判断。前端只负责两件事：
 *   1. 用户手动设置优先（override）；
 *   2. 后端没给结论时兜底猜一次（online 字体、旧缓存没有 copyrightClass 的情况）。
 *
 * v7 之前的顺序是反的（name 表文本 > 目录结论），两边各算一遍、结论却不一样：
 * 卡片上写「未知」、筛选却能筛出来，2026-10-31 用户报过这类对不上的现象。
 * 改成「后端算完、前端只叠加人工覆盖」之后，同一份数据只有一种结论。
 */
export function effectiveCopyrightClass(
  license: string | null,
  override?: string,
  dirClass?: string | null,
): CopyrightClass {
  const fromOverride = normalizeCopyright(override);
  if (fromOverride) return fromOverride;
  // 后端的结论（授权文档 + 字体自带信息都算过了）。
  // 老缓存 / 老后端可能还在回 "free" —— 那是 v7 之前放大出来的，不是证据：
  // 宁可当作「后端没给结论」落到下面的文本兜底，也不能凭空宣称可商用。
  const fromBackend = (dirClass ?? "").trim() === "free" ? null : normalizeCopyright(dirClass);
  if (fromBackend) return fromBackend;
  // 后端没给（非托管字体 / 旧缓存）：按 name 表文本兜底
  const cls = classifyLicense(license);
  if (cls === "open") return "free_commercial";
  if (cls === "personal") return "free_personal";
  if (cls === "restrictive") return "paid";
  return "unknown";
}

/**
 * 判断时间限制版权是否已到期。
 * expiry 为 "YYYY-MM-DD"；到期日当天 23:59:59 前仍视为有效。
 */
export function copyrightExpired(expiry: string | null | undefined): boolean {
  if (!expiry) return false;
  const d = new Date(`${expiry}T23:59:59.999`);
  return !Number.isNaN(d.getTime()) && d.getTime() < Date.now();
}

/**
 * 字族的「代表字面」。
 *
 * 卡片预览、缺字提示、版权徽标都以它为准：优先 `Regular`，没有就取第一个字面。
 * 抽出来是因为筛选（`applyFamilyFilters`）必须和界面**用同一份口径** ——
 * 以前筛选看的是字族聚合出来的 `license` / `dirCopyrightClass`（"第一个非空的字面"），
 * 而卡片看的是这里，两者在「Regular 没有版权信息、别的字面有」时给出不同分类：
 * 结果就是**勾了「商用免费」能筛出这张卡，卡片上却写着「未知」**（用户 2026-10-31 报）。
 */
export function leadFace(faces: readonly FontFace[]): FontFace | undefined {
  return faces.find((f) => f.style === "Regular") ?? faces[0];
}

/**
 * 字族的版权分类，口径与卡片 / 速览 / 详情面板上的徽标完全一致：
 * 手动设置 > 该字面自带的版权信息 > 目录备注 / 版权文件判定的分类。
 */
export function familyCopyrightClass(
  faces: readonly FontFace[],
  override?: string | null,
): CopyrightClass {
  const lead = leadFace(faces);
  return effectiveCopyrightClass(
    lead?.license ?? null,
    override ?? undefined,
    lead?.copyrightClass ?? null,
  );
}

/**
 * 版权徽标的**纯展示模型**（卡片 / 速览 / 样张三处共用）。
 *
 * 三个视图的 DOM 和类名各不相同，但「这个族该显示哪一类徽标、写什么、悬停提示什么」
 * 是同一套规则：手动覆盖优先于自动判定，且自动判定的「限时」语义上不是「已购买」，
 * 不能共用 paid 的文案。以前三处各写一遍，改一处很容易漏掉另外两处 —— 收成单源。
 *
 * 只放规则，不放样式：调用方继续用自己的类名和结构，布局差异不进这里。
 */
export interface CopyrightBadgeModel {
  /** 徽标类别（对应各视图的 `lic-<cls>` 配色） */
  cls: CopyrightClass;
  /** 限时且已过期（对应各视图的过期样式 / 红字） */
  expired: boolean;
  /** 徽标文案 */
  text: string;
  /** 悬停提示（`data-hint-text`） */
  title: string;
}

export function copyrightBadgeModel(
  faces: readonly FontFace[],
  override: string | null | undefined,
  expiry: string | null | undefined,
  translate: (key: TKey, vars?: Record<string, string | number>) => string,
): CopyrightBadgeModel {
  const t = translate;
  // 权重：手动设置 > 字体自带版权信息 > 文件夹备注 / 版权信息文件判定的版权
  // 与筛选同一口径（`familyCopyrightClass`），否则「勾了商用免费却筛出标着未知的卡」
  const cls = familyCopyrightClass(faces, override);
  const expired = cls === "timelimited" && copyrightExpired(expiry);
  // 徽标带日期 + 手动覆盖优先（用户 2026-11-13）
  const manualCls = normalizeCopyright(override ?? null);
  const purchasedText = expiry
    ? t("copyright.purchasedWithDate", { date: expiry })
    : t("copyright.purchasedBadge");
  const text =
    manualCls === "paid"
      ? t("copyright.paidBadge")
      : manualCls === "timelimited"
        ? purchasedText
        : t(`copyright.${cls}` as TKey);
  const title = expired
    ? `${t("copyright.expiryDate")}: ${expiry} — ${t("copyright.expired")}`
    : manualCls === "paid"
      ? t("copyright.paidBadge")
      : manualCls === "timelimited"
        ? purchasedText
        : cls === "timelimited" && expiry
          ? `${t("copyright.expiryDate")}: ${expiry}`
          : t("detail.copyright");
  return { cls, expired, text, title };
}
