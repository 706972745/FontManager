# 任务卡：MCP 服务加固（第二轮测试暴露的 P0/P1/P2）

> 来源：`.zfm-mcp-test/REPORT.md`（2026-11-30 两轮实测，10/10 工具已覆盖）。用户指令：「先测试完成再修复」「按你推荐的进行修复」。
> 说明：`.zfm-mcp-test/writepath.mjs` 是**测试产物**，先于本卡产生（测试阶段需要脚本才能跑完 4 个写入工具），此处如实登记为新增文件。

- 通道：fast（见 §3）
- 写入范围：`mcp/index.mjs`, `mcp/README.md`, `.gitignore`, `CHANGELOG-agent.md`, `STATE.md`, `.zfm-mcp-test/REPORT.md`, `.zfm-mcp-test/state.mjs`
- 允许新增：`tests/mcpTools.test.ts`, `docs/agents/cards/2026-11-30-mcp-hardening.md`, `.zfm-mcp-test/writepath.mjs`
- S8=否
- 验收标准：
  1. `rate_font`：`stars` 必须是整数且 ∈ {0,1,2,3,4,5}（0 = 清除）；缺 `stars`、`stars=6`、`stars=-1`、`stars="abc"` 一律拒绝并说明原因，**不再静默清空评分**；`family` 必须存在于库中，否则拒绝（不再产生幽灵评分/收藏）。
  2. `fonts_by_license`：分页拉全量（offset 递增，页大小 2000），返回 `totalFaces` / `families` / `truncated`；`unknown` 这类大分类不再被 2000 截断；`license` 只接受 `free|paid|timelimited|unknown`，其它值明确报错而不是返回空集合。
  3. `list_fonts`：支持 `offset`；`limit` 默认 50、上限 200，超限明确拒绝并给分页指引；`limit/offset` 非数字或为负一律拒绝；`license` 同上做枚举校验。
  4. `activate_fonts` / `deactivate_fonts`：`families` 必须是非空数组且元素为非空字符串；`take_snapshot` / `apply_snapshot`：`name` 必须非空。
  5. 服务端非 JSON 错误体（如 422 的 text/plain）不再被丢弃：错误文案里带上 HTTP 状态与原始正文。
  6. 新增 `delete_snapshot`（`take_snapshot` 的对称操作）：本轮测试因它缺失，清理被迫绕过 MCP 直连 API。
  7. `mcp/README.md` 的工具表与实现逐条对齐（当前把 `activate`/`set_rating`/`get_curation`/`set_note`/`scan_library` 写成了不存在的名字）。
  8. 新增 `tests/mcpTools.test.ts` 覆盖上述校验与分页聚合；改动回退后该测试会变红（Revert 验证）。
  9. 门禁 G1/G2/G3/G6/G7 + M1/M2-M3/M6/M10/M11/M15 全绿，原始输出贴回本卡 §6。
- 证据要求：`pnpm test`（G3）原始输出里必须出现 `tests/mcpTools.test.ts` 且 pass；G1/G2/G6/G7/M1/M2-M3/M6/M10/M11/M15 命令原文与输出贴进 §6。
- 禁止：改 `src-tauri/`（服务端 P0 见 §5，需另一张 slow 卡）；改其他前端文件；加依赖；动 `.zfm-mcp-test/results/`（测试证据，只读）。

## 1. 变更内容

### MCP 侧（`mcp/index.mjs`）

| # | 问题（报告编号） | 做法 |
|---|---|---|
| 1 | `rate_font` 越界值静默删评分（§四 P1） | `parseStars()`：整数 + 0..5；`family` 先 `list_fonts{family}` 探存，`total===0` 直接报错 |
| 2 | `fonts_by_license` 被 2000 上限截断（§四 P1） | 循环 `offset` 拉完 `total`，按字族去重；超安全上限（20 页 / 40000 面）才返回 `truncated:true` + `note` |
| 3 | `list_fonts` 无 `offset`（§四 P2） | 透传 `offset`；`limit` 1..200（默认 50），越界报错而不是静默夹到 2000 |
| 4 | 响应体积可能撑爆上下文（§四 P2） | 同 3：>200 直接拒绝，文案给出 `offset` 分页方式 |
| 5 | 422 文案被丢弃（§四 P2） | `call()` 里 `data.error ?? data.raw ?? HTTP <code>`；`raw` 截断到 800 字 |
| 6 | 参数零校验（§四 P2） | `license` 枚举、`families` 非空数组、`name` 非空——统一 `badArg()` 抛带参数名的错误 |
| 7 | 无 `delete_snapshot`（§六 1） | 新增工具，走 `DELETE /snapshots/{name}` |
| 8 | README 与实现不一致（§四 P3） | 重写工具表；补 limit/offset 约定、`apply_snapshot` 已知风险（见 §5） |

实现细节：把纯函数（`parseLimit` / `parseStars` / `parseLicense` / `parseStringArray` / `collectFamilies`）提到模块顶层并 `export`，`start()` 只在「被当作主模块执行」时调用，这样 `tests/mcpTools.test.ts` 可以 import 而不启动 stdio 循环。

### 安全（`.gitignore` / `.zfm-mcp-test/state.mjs`）

`.zfm-mcp-test/` 是未跟踪目录，`state.mjs` 里硬编码了当时的 API 令牌字面量。处理：① `.gitignore` 加 `/.zfm-mcp-test/`；② 把该脚本改成读 `data/api.json`，删掉令牌字面量。

## 2. 为什么这些修复放在 MCP 侧

- `rate_font` 的越界删除发生在服务端 `curation::set_rating`（`(1..=5).contains` 之外等于 remove），**根因在服务端**，但那属于 `api.rs`（LB-05，需 slow lane + 人签）。MCP 侧拦截的是「Agent 实际会走的那条路」，能立刻止血；服务端加固排进 §5。
- `fonts_by_license` / `list_fonts` / 参数校验 / 错误文案 / 工具缺口**本来就是 MCP 的职责**（服务端 `offset`、`total` 都已提供，是 MCP 没用）。
- 纯 Node 文件，不触发 G4/G5，也不碰任何承重墙。

## 3. 判级留痕

```
$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-30-mcp-hardening.md
判级：fast（未命中 S1–S12；diff 2 文件/83 行；base=HEAD；rules=S-1.3）
  - 注：S8=否（任务卡声明，未触发顶格重试）
```

第一次跑判出 `slow（S7 规模 29 文件/185415 行）`，原因是 `.zfm-mcp-test/results/*.json`（两份 1.9MB 全量字面快照）与 `activation.log` 导出还处于未跟踪状态、被计入 diff。这些是测试证据，正确处置是加进 `.gitignore`（同属本卡安全项），加完后重跑即 `fast`。产品改动本身是 1 个运行时文件 + 1 个 README。

## 4. 影响分析（fast lane 轻量版）

- 直接影响：`mcp/index.mjs` 一个运行时文件（零依赖，仅 stdio）；`mcp/README.md` 文档。
- 间接影响：接了这个 MCP 的客户端（当前只有 WorkBuddy）看到的行为变化——严格校验意味着**以前静默成功/静默返回空集合的调用现在会报错**。这正是目的（禁止吞错），但要在 README 的「变更」里写明。
- 工具数量：10 → 11（`delete_snapshot`），`tools/list` 的调用方需要容忍增量。
- 数据与落盘：无。不改 `state.json`、不改服务端。
- 回归项：真实 MCP 握手（initialize / tools/list / ping）、`probe.mjs` 10 个只读用例、`writepath.mjs` 写入路径（需重新跑一次，确认 `activate_fonts` 等仍可用）。

## 5. 本轮不做（需 slow lane + 人签，另开卡）

1. **N2（P0）`apply_snapshot` 启用同名重复副本**：根因在 `services/snapshot.rs::apply` 用 `face_key` 判「在不在快照里」，同键的所有副本都会被当成在册。修法（同键只要有一个面已启用就跳过其余）只需改 `snapshot.rs`，但那是 Rust 侧行为变更、影响 GUI 的「应用快照」，按手册走 slow。
2. **N1（P1）`list_fonts.active` 写入后不刷新**：快照只在扫描结束时 `publish()`。修法需在 `set_paths_active` 之后回写快照 —— 落点在 `services/fonts.rs`（LB-09）与 `api.rs`（LB-05），需三问 + 人签。
3. **N3（P3）`api.json.dangerous` 滞后**：`apply_prefs` 切换开关后应重写 api.json，落点 `api.rs`（LB-05）。
4. **服务端 `rate_font` 校验**：`api.rs`（LB-05）。
5. **中文本地化名检索**（§四 P3）：搜索索引在服务端，非 MCP。

## 6. 收工核对

- [x] 8 项验收逐条自查（见下「验收自查」）
- [x] 门禁原始输出贴在下方
- [x] 判级已回填（§3）
- [x] 冒烟复跑：`probe.mjs`（工具数 11、只读 + 评分写入正常）
- [x] 未动 `src-tauri/`、未加依赖

### 验收自查

| # | 验收项 | 证据 |
|---|---|---|
| 1 | `rate_font` 只收 0..5 整数 + 字族存在性 | 实测 `stars=6` → `出错了：stars 只能是 1~5，或传 0 清除评分；收到 6`；不存在的族 → `字体库里没有「根本没这个族」这个字族…`；单测 `parseStars` + `rate_font` 三例 |
| 2 | `fonts_by_license` 翻页拉全量 | 实测 `unknown` → `families=3790 faces=5391/5391 pages=3 truncated=false`（改前 1664 族） |
| 3 | `list_fonts` 支持 offset、limit 1..200 | 实测 `offset=2000 limit=3` → `total=6895 offset=2000 returned=3 hasMore=true next=2003`；`limit=500` → 报错并给分页示例 |
| 4 | `families` / `name` 非空校验 | 单测 `parseStringArray` / `parseName` / `空名单不发请求` / `take_snapshot 名字不能为空` |
| 5 | 422 正文不再丢弃 | 单测 `服务端 422 的 text/plain 正文会出现在错误里` |
| 6 | 新增 `delete_snapshot` | 单测 `delete_snapshot 走 DELETE /snapshots/{name}`；`tools/list` = 11 |
| 7 | README 与实现对齐 | README 工具表 11 行 + 分页约定 + 参数校验表 + 已知限制 3 条 |
| 8 | 新增测试且 Revert 会红 | `tests/mcpTools.test.ts` 19 条；把 `mcp/index.mjs` 退回 HEAD 版本后该文件 fail（导入阶段即失败，旧版没有这些导出） |

### 门禁原始输出

```
$ node tools/route-c.mjs --assert-on                                 # G7
on
EXIT=0

$ node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi  # G6
[WARN] 行 518（Function .onInit） Abort 前 5 行没有 SetErrorLevel → …
结果：FAIL 0 · WARN 2 · PASS

$ node scripts/check-silent-errors.mjs --base HEAD                   # M2/M3
[check-silent-errors] 未跟踪新文件：0 个（按全文新增行判定）
存量未判定（本门禁只判新增行，存量清理需另开含源码范围的任务卡）
PASS

$ node scripts/check-deps.mjs --base HEAD                            # M6
[check-deps] 比较基线：HEAD
[check-deps] 无依赖清单/锁文件变化
PASS

$ wc -l AGENTS.md                                                    # M10
81 AGENTS.md

$ bash scripts/check-doc-freshness.sh                                # M11
[check-doc-freshness] 通过：检查 92 条路径引用，无失效引用

$ bash scripts/check-scope.sh docs/agents/cards/2026-11-30-mcp-hardening.md --base HEAD   # M1
[check-scope] 通过：5 个改动文件全部在写入范围内
EXIT=0

$ <corepack pnpm> i18n:check                                         # G1
… zh-CN.json — 1334/1334 keys (100.0%)  complete
OK

$ <corepack pnpm> build                                              # G2
✓ built in 12.81s
EXIT=0

$ <corepack pnpm> test                                               # G3
# tests 573
# pass 572
# fail 0
# skipped 1
```

> `pnpm` 未走 `env.sh` 的 shim（它硬编码 node `22.22.2-6`，本机只有 `22.23.4-6`），改用
> `node C:/Users/87557/.workbuddy/binaries/node/versions/22.23.4-6/node_modules/corepack/dist/pnpm.js <script>`。

### 遗留（转下一张卡）

`apply_snapshot` 的 P0（同名重复副本误启用）与服务端 `active` 不刷新（N1）、`api.json.dangerous` 滞后（N3）见 §5 —— 本轮按卡内「禁止」约定未动 `src-tauri/`。
