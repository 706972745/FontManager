# 插件单项授权（大小写修复）独立验证 —— 2.9.0 Round 2

> 复核人：QA 工程师（software-qa-engineer-2）｜时间：2026-12-01 10:35
> 基线：工作区未提交改动，`.gitattributes` / `src-tauri/src/api.rs` / `src/components/SettingsOverlay.tsx` / 新增 `tests/apiAllowCaseInsensitive.test.ts`
> 任务性质：**独立验证，不采信工程师结论**。只读产品代码，未改任何产品源码。
> 未启动 GUI（Tauri 沙箱内启动会假死），凡「用户可见后果」均由源码路径 + 生产真实输入推导，标 P 级并注明推导链。
> **`cargo test` 在本机跑不起来**（环境缺 MSVC，见 §7.3），已用「逐字移植 + 生产真实输入」的方式替代，并说明替代的边界。

---

## 0. 一句话判定

> **修好了一半，用户真正想做的事仍然没做成**：设置页的复选框现在会保持勾上（前端症状消失），但插件拿着自己的令牌发写请求**依然 403** —— 因为判权身份串是 `plugin:fm-adobe-font`，而 prefs 里存的是 `fm-adobe-font`，差的不是大小写，是 `plugin:` 前缀。**这个缺陷与大小写无关，任何插件 id（含全小写的）都命中不了。**

---

## 1. 结论表：逐条链路

判权链路：`require_perm` → `is_dangerous(need)` → `dangerous_gate` → `client_name()` 取身份 → `client_allowed()` 比对 `cfg.allow`。
本次所有用例均由附录 A 的等价移植脚本跑出（16 条，后端判权 **FAIL 2 条**）。

| # | 链路 | 输入（生产真实形状） | 期望 | 实测 | 结论 |
|---|---|---|---|---|---|
| A1 | **插件令牌 + prefs allow=["fm-adobe-font"]** | `scope.name = "plugin:FM-ADOBE-FONT"`（`plugins.rs:2440`） | 放行 | **拒绝** | **FAIL（P0）** |
| A2 | 同上，但假设 `scope.name = "FM-ADOBE-FONT"`（裸 id） | 工程师单测的假设 | 放行 | 放行 | PASS（**但生产不存在这种 scope**） |
| A3 | 老 prefs 存大写 `FM-ADOBE-FONT` + 生产 scope 名 | — | 放行 | **拒绝** | **FAIL（P0 的同一根因）** |
| A4 | 未勾选的另一个插件不能被带过 | `plugin:FM-OTHER-FONT` | 拒绝 | 拒绝 | PASS |
| B1 | MCP 头 `x-zfm-client: mcp:claude` + allow=["mcp"] | — | 放行 | 放行 | PASS |
| B2 | 头 `mcp:other` + allow=["mcp:claude"] | — | 拒绝 | 拒绝 | PASS |
| B3 | 头 `MCP:Claude`（大写） + allow=["mcp:claude"] | — | 放行 | 放行 | PASS |
| B4 | allow=["mcp:*"] 通配 | — | 放行 | 放行 | PASS |
| C1 | allow 为空 + MCP 请求 | — | 拒绝 | 拒绝 | PASS |
| C2 | 只勾 `api`，请求来自 MCP | — | 拒绝 | 拒绝 | PASS |
| C3 | 只勾 `mcp`，请求来自本地脚本（无头 → `api`） | — | 拒绝 | 拒绝 | PASS |
| C4 | 头里塞空格 `mcp: bad name` → `normalize_client` 拒 → 降级 `api` | — | 拒绝 | 拒绝 | PASS |
| D1 | allow 同时有 `mcp` 与 `mcp:claude`，请求 `mcp:anyone` | — | 放行 | 放行 | PASS |
| D2 | allow=["mcp"] 不能串到 `api:backup` | — | 拒绝 | 拒绝 | PASS |
| E1 | 前端勾选态：allow=["fm-adobe-font"] vs 插件行 `c.id="FM-ADOBE-FONT"` | — | 勾上 | **勾上** | PASS（前端确实修好了） |

**仍然会 403 的组合（穷举）**
1. 任何插件令牌 + 设置里勾它自己 → **403**（A1/A3，产品主路径）；
2. 同一根因：勾了插件后 `plugin:*` 类也无效（allow 里放 `plugin` / `plugin:*` 才管用，但 UI 无法构造该值，见 §8-P3）。

**不 403 的组合**：MCP 全链路、本地 API 脚本、allow 为空/未授权的拒绝链路 —— 这些本次改动没有破坏，`mcp` / `mcp:*` / `api` 的类级别语义与大小写不敏感都正常。

---

## 2. 证据链：生产身份串到底长什么样

这是本次结论的支点，我按「写 → 读 → 判」三段逐段核对代码，没有一处经过大小写以外的规整。

### 2.1 令牌签发处（唯一）—— 身份带 `plugin:` 前缀

```
plugins.rs:2435   let token = format!("plugin-{}", crate::api::new_plugin_token());
plugins.rs:2439   crate::api::Scope {
plugins.rs:2440       name: format!("plugin:{}", m.id),      ← 身份串 = "plugin:FM-ADOBE-FONT"
plugins.rs:2441       perms: perms.clone(),
plugins.rs:2442   }
```

- 全仓 `tokens.lock()` 只有 4 处（`api.rs:283` 主令牌 `Scope::full("app")`；`plugins.rs:2436/2846/2894` 分别是签发、回收、停用），**插件令牌的 `Scope.name` 只有 `plugins.rs:2440` 这一个构造点**。
- `plugins::enable()` 的三个调用方（`lib.rs:3694` 命令、`api.rs:3107` API、`workshop.rs:1220` 装完自动启用）都走这里，所以「每个插件令牌都带前缀」没有例外。
- 该行 `git log -L` 显示是 **2026-11-11 就有的老代码**（commit `2e86f75`），不是本轮引入的。

### 2.2 身份读取处

```
api.rs:599   if scope.name != "app" {
api.rs:602       return scope.name.trim().to_ascii_lowercase();   ← 只做了小写，前缀原样保留
api.rs:603   }
```
→ 产出 `"plugin:fm-adobe-font"`。

### 2.3 判权处

```
api.rs:642   let who = who.trim().to_ascii_lowercase();           // "plugin:fm-adobe-font"
api.rs:643   let has = |want| cfg.allow.iter().any(|x| x.eq_ignore_ascii_case(want));
api.rs:644   if has(&who) { return true; }                        // "plugin:fm-adobe-font" ≠ "fm-adobe-font" ✗
api.rs:647   if let Some((class, _)) = who.split_once(':') {       // class = "plugin"
api.rs:648       return has(class) || has(&format!("{class}:*")); // "plugin" ✗ / "plugin:*" ✗
api.rs:650   false                                                ← 403
```

### 2.4 写侧（说明前缀从未被写过）

```
lib.rs:3541  let who = client.trim().to_ascii_lowercase();                       ← 只有小写，没有前缀
lib.rs:3554  .map(|x| x.trim().to_ascii_lowercase())                            ← 老 prefs 重写时一并规整
lib.rs:3566  p.insert("apiDangerousAllow", json!(list));                         ← 存的是 "fm-adobe-font"
```

前端传的是 `p.id`（`SettingsOverlay.tsx:1658` / `:1672`），即 manifest 原始 id `FM-ADOBE-FONT`，**没有** `plugin:`。

### 2.5 旁证：`/health` 自己就把前缀吐出来了

```
api.rs:1022   "tokenName": scope.name,        → 插件拿到的是 "plugin:FM-ADOBE-FONT"
api.rs:2824   "tokenName": scope.name,        → 同上（设置只读接口）
api.rs:688    令牌「{}」没有「{need}」权限       → 用 scope.name，同样带前缀
```

**插件作者按 `/health` 或 403 文案里的名字去设置页勾选，会发现列表里根本没有 `plugin:FM-ADOBE-FONT` 这一行** —— 这本身就是本次报障「勾了没用」的第二重证据。

### 2.6 关于「大小写」这个诊断本身是否成立

成立，但只是**症状的一半**：

| 环节 | 修复前 | 修复后 | 是否影响最终放行 |
|---|---|---|---|
| 写侧 | 小写 | 小写 | 否 |
| 身份侧 | `plugin:FM-ADOBE-FONT` | `plugin:fm-adobe-font` | **否**（前缀仍在） |
| 判权侧 | `contains`（区分大小写） | `eq_ignore_ascii_case` | **否**（前缀仍在） |
| 前端勾选态 | `includes` 失效 → 勾完弹回 | `toLowerCase` → 保持勾上 | 是（**唯一真正修好的部分**） |

即：改完之后，**用户看到的现象从「勾了立刻弹回」变成「勾住了，但插件还是 403」**。从可诊断性看，这比原来更差 —— 原来至少界面明示了失败，现在界面撒谎。

---

## 3. 类级别语义有没有被改坏

**没有。`mcp` 放行所有 `mcp:*` 的语义完好，`mcp:*` 通配仍生效，大小写混合的老 prefs 也能用。**

| 关注点 | 代码 | 结论 |
|---|---|---|
| `mcp` 放行所有 `mcp:*` | `api.rs:647-648`：`split_once(':')` 取 `class` 再 `has(class)` | 保持（D1/B1 PASS） |
| `mcp:*` 通配 | `api.rs:648` `has(&format!("{class}:*"))`，且 `has` 用 `eq_ignore_ascii_case`，`API:*` 也能命中 `api:backup` | 保持（B4 PASS，`api.rs:3805-3808` 用例覆盖） |
| 混合大小写老 prefs | 双保险：① `apply_prefs`（`api.rs:213-223`）加载时逐项 `trim + to_ascii_lowercase`；② `api_set_dangerous_allow`（`lib.rs:3547-3558`）每次重写都把整张表规整一遍 | 能用（A3 的失败也不是大小写造成的） |
| 精确命中优先 | `api.rs:644` 先 `has(&who)` 再走类级别 | 保持：勾 `mcp:claude` 不放行 `mcp:other`（B2 PASS） |
| 反向不越权 | 勾 `mcp:claude` 不等于勾 `mcp`；`client_allowed(cfg,"mcp")` 为 false | 保持（`api.rs:3803`） |
| 类级别不串类 | `mcp` 不放到 `api:backup` | 保持（D2 PASS） |

一个**语义上原本就存在**的缺口（非本次引入，但既然要审就说清）：
`allow=["mcp:*"]` **不放行裸 `mcp`** —— `who="mcp"` 没有 `:`，`split_once` 返回 `None`，直接 `false`。而 `mcp/index.mjs:96-100` 在不设 `ZFM_CLIENT_NAME` 时发的就是裸 `mcp`。也就是说「只勾了 `mcp:*` 的用户，MCP 反而全挂」。当前 UI 无从构造 `mcp:*`（见 P3），所以线上不会撞上，但这条通配应当顺手补成「`class:*` 也认裸 `class`」。

---

## 4. 前端勾选态是否真的会保持勾上

**会。这部分修复是正确的、完整的。**

| 检查项 | 事实 | 结论 |
|---|---|---|
| `apiStatus()` 返回列表的大小写 | `lib.rs:3454-3463`：`cfg.allow` 已是小写（加载时规整），再 `sort()` 后原样序列化 → 全是小写 | 小写 |
| 勾选态比较方式 | `SettingsOverlay.tsx:1664-1666`：`some((x) => x.trim().toLowerCase() === c.id.trim().toLowerCase())` | 与后端口径一致 ✓ |
| 插件行的 `id` 是否被改写 | `SettingsOverlay.tsx:1658`：`...plugins.map((p) => ({ id: p.id, name: p.name }))` —— **原始大小写**，渲染处 `{c.id}`（`:1675`）与 `key={c.id}`（`:1668`）都用原始值 | 未改写 ✓ |
| 写回路径 | `:1672` `setDangerousAllow(c.id, ...)` 传原始大写 → `lib.rs:3541` 压小写落盘 → `:581` 重新 `apiStatus()` → 小写回来 → 比较命中 | 闭环成立 ✓ |
| 「具名客户端」行会不会重复两条 | `named` 只收 `api:` / `mcp:` 前缀（`:1651-1654`）；插件 id 的字符集是 `alnum . - _`（`plugins.rs:1097-1103`），**不含 `:`**，所以插件行永远不会命中 `named` 过滤 → 不会重复 | 不会重复 ✓ |
| 手动「添加带名字的客户端」 | `:569-570` 先 `toLowerCase`，正则 `^[a-z0-9._-]+:[a-z0-9._-]+$` | 与后端一致 ✓ |

**但 `on` 为 `true` 不等于「真的被授权」**（§2.6）。当前状态是：勾上 → 界面显示已授权 → 插件请求 403，且 403 文案里的名字（`plugin:fm-adobe-font`）在列表里找不到。这是**误导性 UI**，比原来的弹回更难排查。

另有一个前端可推导的副作用（P2）：若用户按 `/health` 提示手动把 `plugin:fm-adobe-font` 加进去（正则能过），**授权真的会生效**（`has(&who)` 命中），但 `plugin:` 不在 `named` 的前缀白名单里，**列表里不会渲染任何一行** —— 用户既看不到也取消不了这条授权，只能手改 prefs。这反过来又一次证明：缺的正是 `plugin:` 前缀的对应关系。

---

## 5. 有没有漏掉的入口

全仓 grep（`dangerousAllow` / `client_allowed` / `x-zfm-client` / `apiDangerousAllow` / `dangerous_gate` / `cfg.allow`，排 `node_modules`、`dist`）：

| 关注点 | 命中 | 是否第二处判定/写入 |
|---|---|---|
| 判权函数 | `client_allowed` 仅 `api.rs:641` 定义、`api.rs:665` 一处调用 | 唯一 |
| 闸门 | `dangerous_gate` 仅 `api.rs:653` 定义，唯一调用点 `api.rs:694`（`require_perm` 内，`is_dangerous(need)` 之后） | 唯一 |
| 总开关 | `is_dangerous` 只做「是不是重大操作」分类（`:589`），真正的放行判断只在 `dangerous_gate` | 无旁路 |
| prefs 写入 | `apiDangerousAllow` 写入点只有 `lib.rs:3566` / `:3568`（同一个命令 `api_set_dangerous_allow`） | 唯一 |
| prefs 读取 | `api.rs:214`（`apply_prefs`，压小写）与 `lib.rs:3549`（重写前读旧表，压小写） | 两处口径一致 |
| 前端写入 | `src/lib/ipc.ts:745` 一个封装，仅 `SettingsOverlay.tsx:580` 调用 | 唯一 |
| 请求头 | `x-zfm-client` 只在 `api.rs:605`（`client_name`）与 `mcp/index.mjs:1571` 出现 | 唯一 |
| 插件令牌签发 | `plugins.rs:2440`（见 §2.1） | 唯一 |

**结论：没有第二套并行判定，也没有第二个区分大小写的写入点。**现有实现的问题是「唯一那条链路自己算错了身份」，不是「漏了一条链路」。

**但缺一条链路**：`SettingsOverlay` 的插件行 id 与 `client_allowed` 的身份口径之间**没有任何共享常量**。三处（写侧小写、身份侧 `plugin:` 前缀、前端裸 id）各自拼字符串，这才是这次缺陷能同时存在于两个方向的结构性原因。

---

## 6. 回归

### 6.1 `node --test tests/apiAllowCaseInsensitive.test.ts` —— 6/6 pass

```
ok 1 - client_allowed 用 eq_ignore_ascii_case 比较，不再区分大小写
ok 2 - client_allowed 保留类级别语义：mcp / mcp:* 放行所有 mcp:xxx
ok 3 - client_name 对非 app 作用域做 to_ascii_lowercase
ok 4 - 设置页插件勾选态用 toLowerCase 比较（大小写不敏感）
ok 5 - 设置页「具名客户端」过滤也按小写判断前缀，且显示名不被改写
ok 6 - api_set_dangerous_allow 仍统一小写落盘（与读取口径对齐）
1..6
# tests 6
# pass 6
# fail 0
```

**这 6 条绿了，但它证明不了本次缺陷被修好**，理由必须写清：

1. 它是**源码文本契约测试**（对源码做正则/字符串断言），不是行为测试 —— 断言的是「`client_allowed` 里有 `eq_ignore_ascii_case`」「`client_name` 里有 `to_ascii_lowercase`」，**没有任何一条断言跑过真实身份串**。
2. 它的前提就写错了：文件头注释第 7 行「`client_name` 对插件令牌原样返回 `scope.name`（大写）」，把 `scope.name` 当成了裸 id。生产是 `plugin:FM-ADOBE-FONT`。
3. 因此它**恰好锁死了错误的方向**：断言 `doesNotMatch(/return scope\.name\.clone\(\)/)`（第 79 行）会让「改成 `to_ascii_lowercase`」这条唯一被允许的写法无法再演进为「剥前缀」—— 想修 P0 就得先改这条测试。

> 建议：这类「勾选后能否真的被授权」的核心契约，至少要有 1 条**跨语言行为等价**用例（例如把 `client_allowed` 的输入输出表落到一个 `tests/fixtures/allow-cases.json`，Rust 侧 `include_str!` + TS 侧各跑一遍，两边同一份数据）。当前 Rust 侧 `client_allowed_is_case_insensitive`（`api.rs:3769`）和 TS 侧各写一份，两边都用了错的 `scope.name` 形状，所以**两边一起绿、线上一起错**。

### 6.2 `node --test tests/batchDE_contract.test.ts` —— 78/78 pass

```
1..78
# tests 78
# pass 78
# fail 0
```

行尾 CRLF 假红已消失，`.gitattributes` 锁 LF 生效（`*.ts/*.tsx/*.css/*.json/*.rs/*.mjs text eol=lf`）。确认 `batchDE_contract.test.ts:574` 那条 `client_allowed(&cfg, &who)` 锚点仍在，摘要字段没被改写。

### 6.3 全量 `node --test "tests/**/*.test.ts"` —— 1057 tests / 1056 pass / 0 fail / 1 skip

```
1..1057
# tests 1057
# pass 1056
# fail 0
# cancelled 0
# skipped 1
# todo 0
# duration_ms 7917.5827
```

无回归。注：进程退出码非 0，但**不是测试失败** —— 沙箱把某条用例派生的 `reg.exe` 拦在程序黑名单里（stderr 明确写了 `PROGRAM BLOCKED BY SECURITY POLICY`）。CI 上不会有这个拦截。

### 6.4 `cargo test --lib client_allowed` —— **本机无法执行（环境阻塞，非代码问题）**

```
error: linking with `link.exe` failed: exit code: 1
  = note: "link.exe" "/NOLOGO" ... "/OUT:...target\debug\build\getrandom\...\build_script_build.exe" ...
  = note: link: extra operand '...build_script_build.bbdfc91026e8424-cgu.0.rcgu.o'
          Try 'link --help' for more information.
error: could not compile `getrandom` (build script) due to 1 previous error
error: could not compile `proc-macro2` (build script) due to 1 previous error
error: could not compile `serde_core` (build script) due to 1 previous error
error: could not compile `icu_properties_data` (build script) due to 1 previous error
error: could not compile `icu_normalizer_data` (build script) due to 1 previous error
```

**根因（已核实，不是代码问题）**：
- `link.exe` 解析到的是 **PortableGit 的 GNU coreutils `link`**（`/usr/bin/link.exe`），它把 `/NOLOGO` 当普通参数 → `extra operand`；
- 本机**没有安装 MSVC 构建工具**：`HKLM\SOFTWARE\Microsoft\VisualStudio\SxS\VS7` 与 `WOW6432Node` 均无记录（查询返回 `NO_VS_REGISTRY`），`C:\Program Files\Microsoft Visual Studio`、`Windows Kits\10\Lib` 都不存在，`vswhere.exe` 也没有；
- rustup 只有 `stable-x86_64-pc-windows-msvc`，没有 gnu target 可切。

> **这条要单独提醒主理人**：本机 `cargo test` / `cargo check` 完全不可用（`src-tauri/target` 里那个 20 GB 的旧产物是别的环境留下的）。CI 的 `ci.yml:92` 只跑 `cargo check --locked --all-targets`，`cargo test` 只在 `release.yml:121` 跑。也就是说 **Rust 单测在本机从未真正跑过** —— 工程师本轮新增的 `client_allowed_is_case_insensitive` 应当视为「未验证」，它是否编译得过、断言是否成立都没有证据。

**替代验证**：把 `client_allowed` / `client_name` 逐字移植到 JS，喂生产真实输入跑（附录 A）。这是**逻辑等价证明，不是二进制执行证明** —— 它能证明「给定这两段源码 + 生产身份串，判定结果为 false」，但证明不了 Rust 代码能编译。二者边界在此声明清楚。

### 6.5 复核过的其余假设

| 假设 | 验证方式 | 结果 |
|---|---|---|
| `plugin:` 前缀不是本轮引入 | `git log -L 2440,2442:plugins.rs` | 老代码（`2e86f75`，2026-11-11） |
| 插件 id 确实是大写 | 全仓扫 `"id":"FM-*"` | `FM-ADOBE-FONT` / `FM-FONT-SYNC` / `FM-FONT-APPLY` 等一批官方 id 都是大写 |
| 插件 id 可能全小写吗 | `plugins.rs:1097-1103` | 是，id 大小写自由 → 说明 P0 与大小写无关 |
| `scope.name` 是否在别处被剥过前缀 | `grep scope.name`（`api.rs:599/602/688/1022/2824`） | 没有任何 `strip_prefix` |

---

## 7. 边界

| 边界 | 事实 | 结论 |
|---|---|---|
| allow 同时有 `mcp` 和 `mcp:claude` | `has(&who)` 先命中 `mcp:claude` 或走类级别命中 `mcp`，`HashSet` 无重复项；`named` 会渲染两行（`mcp` 走通用行、`mcp:claude` 走具名行），key 不同 | 正常（D1 PASS） |
| 客户端名含空格 | `normalize_client`（`api.rs:619-631`）`trim` 后只允许 `[a-z0-9._:-]`，含空格 → `None` → `client_name` 的 `_ => "api"` 降级。`mcp/index.mjs:98` 也有 `^[a-z0-9._-]{1,40}$` 前置校验 | 不被拒到报错，而是**静默降级成 `api`**（C4 PASS）。注意：这意味「头写错 = 变成本地脚本身份」，勾了 `api` 的用户会连带放行头写错的 MCP —— 既有行为，本轮未变 |
| 客户端名含大写 | `normalize_client` 与 `client_name` 都 `to_ascii_lowercase`，`MCP:Claude` → `mcp:claude` | 正常（B3 PASS） |
| 48 字符上限是否影响插件 id | `normalize_client` 的 48 上限**只作用于 `x-zfm-client` 头**（app 分支，`api.rs:608`）。插件身份走 `api.rs:602` 的早退分支，**根本不经过 `normalize_client`**；插件 id 自己的上限是 `sanitize_plugin_id` 的 **64**（`plugins.rs:1099`），且实测 `plugin:` + 64 = 71 字符也不会被拒 | **当前不影响**。但存在两处不对称隐患：① 49–64 字符的插件 id 在设置页能列出来，而同类长度的 `x-zfm-client` 会被静默降级；② 若将来把插件身份也送进 `normalize_client`（很自然的重构），49–64 字符的插件会突然判权失效。建议在修 P0 时顺手加注释或统一到同一个校验函数 |
| 插件 id 能否含 `:` | `sanitize_plugin_id` 只允许 `alnum . - _` | 不能。因此 `plugin:<id>` 的 `split_once(':')` 永远拆出 `class="plugin"`，插件身份**不可能**误命中 `mcp`/`api` 类级别（A4 PASS），反过来说 `plugin` / `plugin:*` 一旦进了 allow 就是**全体插件放行**的暗门（UI 构造不出来，见 P3） |

---

## 8. 残余问题（按 P 级）

| P | 问题 | 位置 | 影响 | 修法方向（不越权，仅供参考） |
|---|---|---|---|---|
| **P0** | **插件单项授权仍然 403**：判权身份 `plugin:<id>` 与 prefs 存的 `<id>` 永远不相等 | 身份 `api.rs:602`（保留前缀）× 写入 `lib.rs:3541`（无前缀）× 判权 `api.rs:641-651`（无前缀感知） | 用户报障**未被修复**；界面显示已授权但插件仍被拒，误导性更强 | 二选一，**别两处都改**：① `api.rs:602` 剥掉 `plugin:` 前缀（推荐 —— 与「插件令牌的名字就是插件 id」的既有注释、与设置页列表口径一致）；② `client_allowed` 里对裸 `who` 额外试 `plugin:{who}`。修完必须**同时**补一条用真实 `plugin:FM-ADOBE-FONT` 形状的 Rust 用例，并把 `tests/apiAllowCaseInsensitive.test.ts:70-82` 的前提改对 |
| **P1** | 新增的 Rust 单测 `client_allowed_is_case_insensitive`（`api.rs:3769`）用 `Scope { name: "FM-ADOBE-FONT" }`，**生产不存在这种 scope** | `api.rs:3773-3776` | 测试绿但生产红 —— 正是「两边一起绿、线上一起错」的来源；本机 `cargo test` 不可用（§6.4），这条用例**从未被执行过** | 改用 `format!("plugin:{}", "FM-ADOBE-FONT")` 构造；若采纳 P0 的方案①则断言改为 `== "fm-adobe-font"` |
| **P2** | 手动加入 `plugin:<id>` 的授权会在设置页**隐身且无法取消** | `SettingsOverlay.tsx:1651-1654` 的 `named` 前缀白名单只有 `api:` / `mcp:` | 用户按 `/health` 的 `tokenName` 自救时会掉进「加了看不见、也删不掉」的坑 | `named` 白名单加上 `plugin:`（或改成「凡不在插件列表里的条目一律列出」） |
| **P2** | 403 文案与设置页列表**名字对不上** | `api.rs:668-673` 用带前缀的 `who`；列表用裸 id | 排障时用户按 403 文案去列表里找，找不到 | 与 P0 同源，修 P0 时一并解决 |
| **P3** | `class:*` 通配不放行裸 `class`（`allow=["mcp:*"]` + 身份 `mcp` → 拒） | `api.rs:647` 只在 `who` 含 `:` 时才做类级别匹配 | 当前 UI 构造不出 `mcp:*`（`SettingsOverlay.tsx:570` 正则要 `名字`），线上撞不到；但 `mcp/index.mjs` 不设 `ZFM_CLIENT_NAME` 时发的就是裸 `mcp` | `api.rs:646` 前补一句：`if has(&format!("{who}:*")) { return true; }` |
| **P3** | 插件 id 恰好叫 `api` / `mcp` 时会与通用行**重复 key** | `SettingsOverlay.tsx:1656-1659`（通用行 + 插件行都用 `p.id` 当 key） | React 重复 key 警告；且勾这一行会放行**整个 api 类**，用户以为只授权了一个插件 | 插件的 allow 键加 `plugin:` 前缀存储（与 P0 方案①互为表里），或渲染时对 `id==="api"\|"mcp"` 的插件行做去重/置灰 |
| **P3** | `.gitattributes` 新增 6 行 `text eol=lf` 让全仓 300+ 文件显示为 modified | `.gitattributes` | 本轮 diff 极难 review，容易掩盖真实改动（我这次也必须用 `git diff --ignore-cr-at-eol` 才能看清 3 个文件） | 单独一个 commit 提交行尾归一，别和功能修复混在一起 |

---

## 9. 给主理人的处置建议

1. **本轮不能算修好**。P0 必须再改一次，且要改在**身份侧**（`api.rs:602` 剥 `plugin:`），否则 `plugin:*` 暗门 + 重复 key 一起留下。
2. **改之前先把测试的前提改对**（P1），否则新测试会挡住正确的修法。测试要喂真实形状 `plugin:FM-ADOBE-FONT`。
3. **`cargo test` 在本机不可用**（§6.4）—— 后续任何「Rust 单测已通过」的说法在交付前都需要在 CI / 有 MSVC 的机器上复核一次。
4. `.gitattributes` 建议单独提交（P3），否则下次 review 还是得靠 `--ignore-cr-at-eol`。

---

## 附录 A：判权等价验证脚本（可复跑）

> 复跑：`node <本文件另存为>.mjs`。逻辑与 `api.rs:598-651`、`lib.rs:3541-3564`、`SettingsOverlay.tsx:1664-1666` 逐字对应，唯一差别是语言。

```js
const clientAllowed = (allow, who) => {                       // api.rs:641-651
  who = who.trim().toLowerCase();
  const has = (want) => allow.some((x) => x.trim().toLowerCase() === want.toLowerCase());
  if (has(who)) return true;
  const i = who.indexOf(":");
  if (i >= 0) {
    const cls = who.slice(0, i);
    return has(cls) || has(`${cls}:*`);
  }
  return false;
};

const clientName = (scopeName, header) => {                    // api.rs:598-614
  if (scopeName !== "app") return scopeName.trim().toLowerCase();
  const raw = (header || "").trim().toLowerCase();
  if (!raw) return "api";
  if (!/^[a-z0-9._:-]{1,48}$/.test(raw)) return "api";         // normalize_client
  if (raw === "mcp" || raw.startsWith("mcp:")) return raw;
  if (raw === "api" || raw.startsWith("api:")) return raw;
  return "api";
};

const writeAllow = (current, client, on) => {                  // lib.rs:3541-3564
  const who = client.trim().toLowerCase();
  const list = current.map((x) => x.trim().toLowerCase()).filter(Boolean).filter((x) => x !== who);
  if (on) list.push(who);
  return [...new Set(list)].sort();
};

const checkboxOn = (allow, cid) =>                             // SettingsOverlay.tsx:1664-1666
  allow.some((x) => x.trim().toLowerCase() === cid.trim().toLowerCase());
```

**实测输出（16 条）**：

```
FAIL [A 插件] 勾选 FM-ADOBE-FONT 后插件请求（生产真实 scope 名）   allow=fm-adobe-font   who=plugin:fm-adobe-font   got=false
PASS [A 插件] 同上，但假设 scope.name 是裸 id（工程师单测的假设）   allow=fm-adobe-font   who=fm-adobe-font         got=true
FAIL [A 插件] 老 prefs 存大写 FM-ADOBE-FONT + 生产 scope 名      allow=FM-ADOBE-FONT   who=plugin:fm-adobe-font   got=false
PASS [A 插件] 未勾选的另一个插件不能被带过（生产 scope 名）        allow=fm-adobe-font   who=plugin:fm-other-font   got=false
PASS [B MCP] 头 mcp:claude + allow=[mcp]                       allow=mcp             who=mcp:claude             got=true
PASS [B MCP] 头 mcp:other + allow=[mcp:claude]                 allow=mcp:claude      who=mcp:other              got=false
PASS [B MCP] 头 MCP:Claude（大写）+ allow=[mcp:claude]          allow=mcp:claude      who=mcp:claude             got=true
PASS [B MCP] allow=[mcp:*] 通配                                 allow=mcp:*           who=mcp:claude             got=true
PASS [C 拒绝] allow 为空 + MCP 请求                              allow=(空)            who=mcp:claude             got=false
PASS [C 拒绝] 只勾 api，请求来自 MCP                              allow=api             who=mcp:claude             got=false
PASS [C 拒绝] 只勾 mcp，请求来自本地脚本(默认 api)                  allow=mcp             who=api                    got=false
PASS [C 拒绝] 头里塞空格 mcp: bad name → 降级成 api                allow=mcp             who=api                    got=false
PASS [D 边界] allow 同时有 mcp 与 mcp:claude → mcp:anyone         allow=mcp,mcp:claude  who=mcp:anyone             got=true
PASS [D 边界] allow=[mcp] 不能串到 api:backup                     allow=mcp             who=api:backup             got=false
PASS [D 边界] 写侧把老 prefs 的混合大小写规整掉                     allow=fm-adobe-font,mcp who=fm-adobe-font         got=true
PASS [E 前端] 勾选态：allow=[fm-adobe-font] vs c.id=FM-ADOBE-FONT allow=fm-adobe-font who=FM-ADOBE-FONT         got=true  UI勾选态=true

合计 16 条，后端判权失败 2 条
写侧结果 apiDangerousAllow = ["fm-adobe-font"]
前端勾选态 = true（true = 复选框会保持勾上）
```

**边界声明**：这是逻辑等价移植，不是 Rust 二进制执行（原因见 §6.4）。它证明「这两段源码 + 这个生产输入 → 拒绝」，不证明「Rust 能编译」。
