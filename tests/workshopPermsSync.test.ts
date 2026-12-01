import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DANGEROUS_PERMS, PERMS } from "../src/workshop/upload.ts";

/**
 * 上传页的权限白名单必须与主程序 `api.rs` 的 `PERMS` 完全一致。
 *
 * 为什么要有这条锁（2026-12-01 用户报障）：「明明有的权限却显示没有，插件传不上去」。
 * 面板的 `PERMS` 停在 1.9.x 的 10 项，而 2.5 起 api.rs 已扩到 25 项 —— 用户在插件的
 * plugin.json 里写了 `open:external`，上传页判成「权限名不认识」，上传按钮直接禁用。
 *
 * 这类漂移靠人记不住：两边都是纯字符串数组，谁都不会在改 api.rs 时想起面板还有一份。
 * 所以把 api.rs 当**唯一权威**，解析原文直接比对（顺序也比，顺序一致才好 diff）。
 */

const API_RS = readFileSync("src-tauri/src/api.rs", "utf8");
const I18N_TS = readFileSync("src/workshop/i18n.ts", "utf8");

function apiPerms(): string[] {
  const start = API_RS.indexOf("pub const PERMS: &[&str] = &[");
  assert.ok(start > 0, "api.rs 里找不到 PERMS 定义（改了写法就同步改这条测试）");
  const end = API_RS.indexOf("];", start);
  assert.ok(end > start, "PERMS 定义没有以 `];` 收尾");
  const body = API_RS.slice(start, end);
  return [...body.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

function apiDangerous(): string[] {
  const start = API_RS.indexOf("pub const DANGEROUS_PERMS: &[&str] = &[");
  assert.ok(start > 0, "api.rs 里找不到 DANGEROUS_PERMS 定义");
  const end = API_RS.indexOf("];", start);
  assert.ok(end > start, "DANGEROUS_PERMS 定义没有以 `];` 收尾");
  return [...API_RS.slice(start, end).matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

test("面板 PERMS 与 api.rs 的 PERMS 一字不差（含顺序）", () => {
  const api = apiPerms();
  assert.ok(api.length >= 25, `api.rs PERMS 只剩 ${api.length} 项？先确认解析没跑偏`);
  assert.deepEqual([...PERMS], api, "面板上传页的权限白名单漂了：按 api.rs 补齐（顺序也要一致）");
});

test("面板的「重大操作」清单与 api.rs 的 DANGEROUS_PERMS 一致", () => {
  assert.deepEqual(
    [...DANGEROUS_PERMS],
    apiDangerous(),
    "上传页提示「哪些权限装好还要单独授权」依赖这份清单，漂了就会误导用户",
  );
});

test("每个权限在 9 份面板字典里都有说明文案", () => {
  for (const p of PERMS) {
    const hits = I18N_TS.match(new RegExp(`"perm\\.${p.replace(/[:.]/g, "\\$&")}"`, "g")) ?? [];
    assert.equal(hits.length, 9, `"perm.${p}" 在面板字典里出现 ${hits.length} 次（应为 9 种语言各一次）`);
  }
});

test("面板字典里没有多余的 perm.* 死键", () => {
  const keys = new Set([...I18N_TS.matchAll(/"perm\.([^"]+)"/g)].map((m) => m[1]));
  const extra = [...keys].filter((k) => !(PERMS as readonly string[]).includes(k));
  assert.deepEqual(extra, [], "字典里有 api.rs 没登记的权限名，插件写它运行时会被丢掉");
});
