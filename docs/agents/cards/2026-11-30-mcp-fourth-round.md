# 任务卡：MCP 第四轮 —— 卸载确认闸门严格化 + `list_families` 瘦身收尾（N1/N2/N3/N4）

> 来源：同事 2026-11-30 第二轮实测报告（`spaces/2026_11_30_12-16-07/deliverables/fontmanager-mcp-r2-test-report.md`，91 条驱动 + 33 条单测全过，剩 3 条 P2 + 1 条代码阅读发现 O4）。
> 用户 2026-11-30 14:18 指示：「查看测试结果 → 自己测试还原 bug → 修复 → 分配给子智能体 → 修完再正常完整测一遍 → 上传公开仓并更新覆盖 README，版本号还是 2.8.7 → 顺便装最新版。」
> spec：`.spec/mcp-fourth-round/spec.md`（`check-spec.sh` 通过，人签 IIEOzo 2026-11-30）。

- 通道：slow（S5 契约 `mcp/index.mjs` + `mcp/README.md` 有增删；S7 规模预期 ≤10 文件；见 §4）
- 写入范围：`mcp/index.mjs`, `mcp/README.md`, `tests/mcpTools.test.ts`, `README.md`, `CHANGELOG.md`, `CHANGELOG-agent.md`, `STATE.md`
- 允许新增：`.spec/mcp-fourth-round/spec.md`, `docs/agents/cards/2026-11-30-mcp-fourth-round.md`
- S8=否
- 验收标准：逐条复制自 `spec.md` 的 Acceptance Criteria（8 条），Non-Goals 同样照抄。
- 证据要求：`node --experimental-strip-types --test tests/mcpTools.test.ts` 原始输出（点名新增 ≥7 条）+ G1/G2/G3/G4/G5/G6/G7 + M1/M2-M3/M6/M10/M11/M15 + `check-spec.sh` + 隔离复现脚本二跑（N1/N1b/N2/N4 全转绿、N3 体积达标）+ 真机 MCP 冒烟原始输出
- 禁止：改 `src-tauri/` 任何文件；加依赖；改 2.8.7 五处版本号；重打 tag / 重跑 release；动 `.zfm-mcp-test/` 证据目录
- 越界后果：任务整体打回（M1 机械检查）

---

## 1. 本机复现留痕（主理人，隔离环境）

复现方式：假 HTTP API（`GET /api/v1/plugins` + `POST /api/v1/plugins/:id/enable`）+ 临时 `plugins/<id>` 目录 + `ZFM_API_JSON` 指过去，**不碰真实字体库与真实插件**；`list_families` 走真机只读。

| # | 用例 | 复现结果（HEAD `d51134e`） | 判定 |
|---|---|---|---|
| N1 | `uninstall_plugin{id, confirm:"yes"}` | `isError:false`，`ok:true`，`removed=…\plugins\fm.repro.n1`，目录 `exists=false` | **bug 复现** |
| N1b | `uninstall_plugin{id, confirm:1}` | 同上，目录真删 | **bug 复现** |
| N2 | 已启用插件 `confirm:true` | 返回键 `["ok","id","removed","note"]`；`/停用\|stopped/` 不命中；服务端确收到 `fm.repro.n2=false` | **bug 复现** |
| N4 | `bundled:true` + `confirm:true` | 真删，无守卫 | **bug 复现** |
| N3 | `list_families{}`（真机） | `87,959 B` / `4215` 条 / `inputSchema.properties = []` / 工具 16 个 | **bug 复现** |

## 2. 判级留痕

`bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-30-mcp-fourth-round.md`
→ `判级：slow（命中 S5 契约 mcp 面 mcp/README.md（共 2 处…）；S7 规模 7 文件/585 行；base=HEAD；rules=S-1.3）`，明细 `S5 mcp/README.md` / `S5 mcp/index.mjs` / `S7 7 文件/585 行`，`S8=否`。
**EXIT 1 是脚本设计**（`scripts/triage.sh:657`：命中 slow 即 exit 1，fast 才 0），不是失败。判 slow → 走 spec（已人签 + `check-spec.sh` 通过）+ 全量门禁。

## 3. 收口记录

### 3.1 修复（工程师，`mcp/index.mjs` 1.3.0 → 1.4.0）

| 编号 | 修法 | 位置 |
|---|---|---|
| N1 | `confirm` 不再复用 `parseBool`，改 `args.confirm !== true` 即拒；文案分「没传」/「传了非布尔」两种并给下一步 | `mcp/index.mjs` `uninstall_plugin` |
| N2 | 局部 `let stopped`，`enabled:true` 分支置 true；返回体 `{ok,id,stopped,removed,note}`，`note` 按 stopped 分岔（删目录失败文案同步分岔） | 同上 |
| N4 | `bundled:true` 一律拒删，**放在路径守卫之前**（这类插件无资格走到「这个路径能不能删」） | 同上 |
| N3 | `list_families` 加 `query`/`limit`/`offset`/`full`（`parseLimit` 默认=上限 200），返回 `{total,families,hasMore,nextOffset,slim,note}`；`full:true` 才回全集 | `filterFamilies()` + `list_families` 分支 |

`mcp/README.md` 同步（工具表、分页与体积约定、瘦身体积表、`confirm` 与路径守卫段、参数校验表）；`tests/mcpTools.test.ts` 33 → **42 条**（N1/N2a/N2b/N4/N3a/N3b/N3c/N3d/N3e）。

### 3.2 门禁原始输出摘要（QA 独立重跑）

- A `node --experimental-strip-types --test tests/mcpTools.test.ts`：`tests 42 / pass 42 / fail 0`
- A `… --test "tests/**/*.test.ts"`：`tests 596 / pass 595 / fail 0 / skipped 1`（skip 是 `workshop.test.ts` 既有，未设 `WORKSHOP_LIVE_INDEX`）
- G1 `OK`（9 个语言包 complete）｜G2 `✓ built in 6.58s`｜G3 596-595-0-1｜G4 `Finished in 9.04s`（13 warnings 既有）｜G5 `348 passed / 0 failed / 16 ignored`｜G6 `FAIL 0 · WARN 2 · PASS`（2 WARN 既有）｜G7 `on`
- M6 `PASS`（无依赖变化）｜M2/M3 `PASS`（未跟踪新文件 0）｜M10 `81`｜M11 `92 条路径引用、0 失效`｜spec `通过（9/9 字段、人签 IIEOzo、触及承重墙 0）`
- 协议层（真 stdio）：`serverInfo 1.4.0`、16 工具、`list_families{}` **3909 B**（`total=4215`、200 条、`nextOffset=200`）、第 2 页与第 1 页 **重叠 0**、`query:"noto"` → 20 条全含、`query:"zzzzzz"` → `total=0` 非错误、四条非法参数全 `isError` 且文案互不相同、`full:true` → 4215 条 / 88,202 B
- 隔离复现二跑：N1/N1b `isError:true` + 目录仍在、N2 `stopped:true` + 仍有一次 `enable=false`、N4 拒删、N3 3909 B；QA 补测「未启用插件 `confirm:true`」→ `stopped:false`、零次 enable、目录真删（正常路径未被严格化改坏）
- 反向验证：回退 N1 与 N3a 两条实现 → 两条测试变红（N1 走到 `GET /plugins` 空列表报错、N3a 200→50），恢复后 sha256 与原备份一致、42/42 绿

### 3.3 范围核对

`bash scripts/check-scope.sh docs/agents/cards/2026-11-30-mcp-fourth-round.md --base HEAD` → 见 `CHANGELOG-agent.md` 同日条目（退出码 0）。

