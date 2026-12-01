/**
 * 本地 API「允许谁做重大操作」——插件单项授权的大小写一致性契约。
 *
 * 用户报的 bug：设置里勾上 `FM-ADOBE-FONT` 那一行，复选框立刻弹回未勾，
 * 插件请求仍然是 403。根因是两层叠加：
 *   1. 写：`api_set_dangerous_allow` 把 client 压成小写**裸 id** 后落盘；
 *   2. 读身份：`client_name` 拿到的是 `plugin:<id>`（plugins.rs 签发令牌时写死），
 *      既不剥前缀、也不小写 —— class 被拆成 `plugin`，allow 里的裸 id 永远匹配不上；
 *   3. 判权：`client_allowed` 用 `contains` 精确比较（区分大小写）；
 *   4. 前端：勾选态用 `includes` 精确比较，而 `api_status` 给的是小写列表。
 *
 * 所以这条契约要同时钉住「剥 `plugin:` 前缀」「统一小写」「判权大小写不敏感」三件事 ——
 * 只钉大小写会漏掉前缀这一层（上一版就是这么漏的）。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const API_RS = "src-tauri/src/api.rs";
const SO = "src/components/SettingsOverlay.tsx";

/**
 * 从源码里截出以 `head` 开头的那段花括号块（含头部）。
 *
 * 比正则可靠：函数体里再嵌 `{}`（`if let` / 闭包 / JSX）也能正确配对到收尾。
 */
function block(src: string, head: string): string {
  const at = src.indexOf(head);
  assert.ok(at >= 0, `源码里找不到 \`${head}\`（函数被改名或删掉了？）`);
  let depth = 0;
  let started = false;
  for (let i = at; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === "{") {
      depth += 1;
      started = true;
    } else if (ch === "}") {
      depth -= 1;
      if (started && depth === 0) return src.slice(at, i + 1);
    }
  }
  assert.fail(`没能截出 \`${head}\` 的完整函数体（花括号不配对？）`);
}

/* ─────────── Rust 用例的前提 ─────────── */

test("Rust 用例照生产形状 `plugin:<id>` 造 Scope，并端到端串起判权", () => {
  const src = code(read(API_RS));
  // 生产里 Scope.name 是 `plugin:<id>`（plugins.rs 签发处）；用例若用裸 id 造 Scope，
  // 就会「测试绿、线上 403」—— 上一版正是这么翻车的。
  assert.match(
    src,
    /Scope \{ name: "plugin:FM-ADOBE-FONT"\.into\(\)/,
    "用例必须用 `plugin:<id>` 造 Scope",
  );
  assert.match(
    src,
    /client_allowed\(&allow,\s*&who\)/,
    "要有 `client_name` → `client_allowed` 串起来的端到端断言",
  );
  // `let who = client_name(&plugin, &headers);` 是那条链的起点
  assert.match(src, /let who = client_name\(&plugin, &headers\);/, "who 取自真实 client_name");
});

/* ─────────── 判权侧：client_allowed ─────────── */

test("client_allowed 用 eq_ignore_ascii_case 比较，不再区分大小写", () => {
  const body = block(code(read(API_RS)), "fn client_allowed(");
  assert.match(body, /eq_ignore_ascii_case/, "判权必须大小写不敏感，否则大写 who 永远匹配不到小写 allow");
  assert.doesNotMatch(
    body,
    /cfg\.allow\.contains\(/,
    "`HashSet::contains` 是区分大小写的，不能再用它做判权",
  );
  // who 自己也要先规整，否则 `" FM-ADOBE-FONT "` 这类带空白的身份还是会漏
  assert.match(body, /let who = who\.trim\(\)\.to_ascii_lowercase\(\);/, "who 先 trim + 小写");
});

test("client_allowed 保留类级别语义：mcp / mcp:* 放行所有 mcp:xxx", () => {
  const body = block(code(read(API_RS)), "fn client_allowed(");
  assert.match(body, /split_once\(':'\)/, "仍按 `类:名字` 拆类别");
  assert.match(body, /\{class\}:\*/, "`mcp:*` 这种通配写法要继续支持");
});

/* ─────────── 身份侧：client_name ─────────── */

test("client_name 对非 app 作用域先剥 `plugin:` 前缀、再转小写（两步都要在）", () => {
  const body = block(code(read(API_RS)), "pub fn client_name(");
  // 插件令牌的 Scope.name 是 `plugin:<id>`（plugins.rs 签发处写死），
  // 而 prefs 里存的是裸 id —— 少了 strip_prefix，class 会拆成 `plugin`，永远匹配不上。
  assert.match(
    body,
    /strip_prefix\("plugin:"\)/,
    "必须剥掉 `plugin:` 前缀，否则 allow 里的裸 id 永远对不上",
  );
  assert.match(
    body,
    /to_ascii_lowercase\(\)/,
    "id 原样大写、prefs 存小写，必须统一小写",
  );
  // 两步都得在非 app 分支里，不能只写在别处
  const branch = body.slice(body.indexOf('if scope.name != "app"'), body.indexOf("let raw = headers"));
  assert.match(branch, /strip_prefix\("plugin:"\)/, "剥前缀要落在非 app 分支");
  assert.match(branch, /to_ascii_lowercase\(\)/, "转小写要落在非 app 分支");
  // 回退守卫：原样返回 Scope.name 就是最初的 bug
  assert.doesNotMatch(body, /return scope\.name\.clone\(\);/, "不能退回原样返回");
  assert.doesNotMatch(
    branch,
    /return scope\.name\.trim\(\)\.to_ascii_lowercase\(\);/,
    "只小写不剥前缀 = 上一版的错，必须同时剥前缀",
  );
});

/* ─────────── 前端：勾选态 ─────────── */

test("设置页插件勾选态用 toLowerCase 比较（大小写不敏感）", () => {
  const src = code(read(SO));
  // 定位「单个客户端勾选态」那一段：它紧跟在清单 map 的渲染里
  const at = src.indexOf("const on =");
  assert.ok(at >= 0, "找不到勾选态计算 `const on = ...`");
  const snippet = src.slice(at, src.indexOf("return (", at));
  assert.match(snippet, /dangerousAllow/, "勾选态仍然读 api.dangerousAllow");
  assert.match(
    snippet,
    /toLowerCase\(\)/,
    "勾选态必须大小写不敏感，否则勾完立刻变回未勾",
  );
  assert.doesNotMatch(
    snippet,
    /\.includes\(c\.id\)/,
    "`includes(c.id)` 区分大小写，正是勾了也显示未勾的直接原因",
  );
});

test("设置页「具名客户端」过滤也按小写判断前缀，且显示名不被改写", () => {
  const src = code(read(SO));
  const at = src.indexOf("const named =");
  assert.ok(at >= 0, "找不到 `const named = ...` 具名客户端过滤");
  const snippet = src.slice(at, src.indexOf("return [", at));
  assert.match(snippet, /\.toLowerCase\(\)/, "前缀判断先 lowercase，将来存大写也不会整行消失");
  assert.match(snippet, /\.startsWith\("api:"\)/, "`api:` 具名客户端仍要列出来");
  assert.match(snippet, /\.startsWith\("mcp:"\)/, "`mcp:` 具名客户端仍要列出来");
  // 显示用的插件原始 id / name 必须原样保留（插件 id 是它跟 manifest 对齐的关键）
  const mapAt = src.indexOf("...plugins.map((p) => ({ id: p.id, name: p.name }))");
  assert.ok(mapAt >= 0, "插件行仍用原始 p.id / p.name 渲染，不做改写");
});

/* ─────────── 写侧：存储口径 ─────────── */

test("api_set_dangerous_allow 仍统一小写落盘（与读取口径对齐）", () => {
  const lib = code(read("src-tauri/src/lib.rs"));
  const body = block(lib, "fn api_set_dangerous_allow(");
  assert.match(body, /client\.trim\(\)\.to_ascii_lowercase\(\)/, "写侧继续压小写");
  assert.match(
    body,
    /\.map\(\|x\| x\.trim\(\)\.to_ascii_lowercase\(\)\)/,
    "老 prefs 里的混合大小写要在重写时一并规整",
  );
});
