# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-28（插件中心缺陷卡 · **T02 已交付等主理人裁定** · T03/T04/T05 未开工）

## 目标（本会话）

按任务卡 `docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md` §4.1 / §5 做 **T02（P0，上传链路）**：作者在 fork 落后/分叉时再次上传同名插件，**不再生成必冲突的 PR**；要么 fork 同步成功正常开 PR，要么在上传阶段给出可执行的一步提示并在用户同步后**自动续跑**。

**本次只做 T02**（T03 面板新鲜度 / T04 发布工具链 需 spec 人签；T05 是跨仓运维），未碰 `src-tauri/**`、`src/App.tsx`、`package.json`、`Cargo.toml`、`.github/workflows/*`。

## 现状（一句话）

T02 代码与测试全部就绪、门禁全绿（537 用例 / fail 0）、Revert 验证已做；**卡在流程判定上**：`triage.sh` 判 **slow（S7 规模）**，与卡片 §7 的 fast 预判不符 —— 需要主理人裁定是补 spec 前置走 slow，还是认可「fast 工作量、slow 账面」后放行。

| 项 | 状态 | 证据 |
|---|---|---|
| 去掉「同步失败回落旧树继续造 PR」 | ✅ | `grep -n "PR 可能冲突" src/workshop/upload.ts` 空（EXIT 1） |
| `forkBase` 拆分 + 结构化返回 | ✅ | `ensureFork()` / `syncFork(): ForkSync` / 组合入口 `forkBase()`（保留单一入口，既有 `tests/workshopDelete.test.ts:93` 的锚点仍成立） |
| 落后即停手 | ✅ | `ForkBehindError`（带 `reason`/`forkSha`/`upstreamSha`/`syncUrl`），不建 blob / 分支 / PR |
| 无变更前置预判 | ✅ | tree sha == 上游 tree sha → `UploadMessage("uploadErrNoChange")`，在 `POST /git/refs` 之前 |
| PR 后置冲突自查 | ✅ | `mergeable_state === "dirty"` → `UploadConflictError(prUrl)`；`null`/`unknown` 不报；PR 不自动关 |
| UI 一步引导 + 自动续跑 | ✅ | 引导条 + `panelApi.openUrl` + 3s×40 轮询 fork head，追平即自动重跑 `uploadPlugins` |
| i18n 5 键 ×9 语言 | ✅ | `pnpm i18n:check` → `OK` |
| 新增测试八态 | ✅ | `tests/workshopUploadFork.test.ts` 8/8 绿 |
| Revert 验证 | ✅ | 还原「静默回退 + 删无变更预判」→ behind/diverged/no-change 三例变红（`Missing expected rejection`），其余 5 绿；还原后 8/8 绿 |
| G1 `pnpm i18n:check` | ✅ | `OK` |
| G2 `pnpm build` | ✅ | `✓ built in 7.25s` |
| G3 `pnpm test` | ✅ | `tests 537 / pass 536 / fail 0 / skipped 1`（上次 529，+8 = 新测试文件） |
| G6 `check-silent-paths` | ✅ | `FAIL 0 · WARN 2 · PASS`（WARN 均为 installer.nsi 存量） |
| G7 `route-c --assert-on` | ✅ | `on` |
| M2 `check-deps` | ✅ | `PASS`（无依赖清单/锁文件变化） |
| M3 `check-silent-errors` | ✅ | `PASS` |
| M1 `check-scope` | ✅（仅代码改动时） | `通过：5 个改动文件全部在写入范围内` |
| M15 `triage` | ⚠️ **slow** | `判级：slow（命中 S7 规模 5 文件/1279 行）` |
| G4/G5 `cargo check` / `cargo test` | — 不适用 | 本次未改 Rust，未跑 |
| T03 / T04 / T05 | ⛔ 未开工 | 不在本次范围（slow lane 需 spec 人签；T05 跨仓） |

## 已做决策

1. **落后就停手，不编 base**：`syncFork` 只认「复读确认过的成功」（`current` / `merge-upstream` / `force`），403/404/409/422 统一 `{ok:false}`。1.4.6 的两次失败都是「同步没成也继续造 PR」，那条路被物理删除，而不是加个开关。
2. **保留一个组合入口 `forkBase()`**：`ensureFork()` + `syncFork()` 两个步骤各自独立可测，但上传路径只保留一个「fork 准备好了吗」的答案源 —— 既符合「拆开」的设计意图，也不破坏既有测试把它当锚点的用法（`tests/workshopDelete.test.ts:91-100` 断言 `async function forkBase` 存在、`await forkBase(` 只有 1 处）。
3. **`reason` 用启发式判 `behind` / `diverged`**：取 `merge-upstream` 的状态码（409 = 分叉），失败路径不再多发一次 compare 请求 —— 两个值只影响措辞，出口（去浏览器点一次 Sync fork）完全一样。
4. **冲突 PR 不自动关闭，也不删分支**：`dirty` 时保留 PR 作证据，出口是「再传一次」（以最新 main 为基重建 tree）。删除分支只发生在「PR 没开出来」的失败路径。
5. **`ForkBehindError` / `UploadConflictError` 的 `message` 只放 i18n 键**：面板九套语言，中文句子不能硬编码在异常里。

## 下一步（离开本会话前的交接）

1. **主理人裁定判级**：`triage.sh` = `slow（S7 规模 5 文件/1279 行）`。口径拆解：代码 diff 492 行（`upload.ts` +257/-82、`UploadDialog.tsx` +190/-4、`i18n.ts` +45）＋ 未跟踪的任务卡 412 行 ＋ 新增测试 289 行。卡 §7 的 fast 预判（<500 行）低估了「5 键 ×9 语言 + 290 行测试 + Dialog 接线」。选一条：① 补 `.spec/workshop-upload-fork/spec.md` 走 slow（需人签）；② 认可「fast 工作量、slow 账面」放行；③ 拆卡（拆了也降不到 500 行以下：测试 289 + `upload.ts` 339 已超）。
2. **`check-scope` 的三个留痕文件（已闭合）**：`CHANGELOG-agent.md` / `STATE.md` / `docs/agents/rules/github-upload.md` 已由主理人裁定补进卡片 §0「写入范围」，重跑 `check-scope` 已 `通过` + EXIT 0（原始输出见卡片 §7.1，修订前那次 EXIT 1 保留为「修订前的测量」）。
3. T03（面板 `generatedAt` 上屏 / 6h TTL / in-flight 互斥）、T04（`tools/panel-meta.mjs` + 构建自检）、T05（跨仓 `AGGREGATE_PAT` / ruleset / 发 1.4.7）照卡片顺序继续。

## 约束（本卡）

- 不碰 `src-tauri/**`、`src/App.tsx`（LB-08）、`package.json`、`Cargo.toml`、`.github/workflows/*`
- 新增行与注释里不得出现 `PERMS` / `perm_for` / `data_root(` / `migrate_` / `state.corrupt`（S6 陷阱，描述该常量时写「权限白名单常量」）
- 禁止新增/升级依赖；禁止空 catch 吞错；不许为了让测试变绿改既有断言
- `tests/workshopFreshness.test.ts` 本次不动

## 上下文健康度

T02 已完成且全绿，未完成事务只有**判级裁定**与**卡片写入范围补列**两件流程事项。接手顺序：`AGENTS.md` → `STATE.md`（本文件）→ `docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md` §7（判级留痕原始输出）。
