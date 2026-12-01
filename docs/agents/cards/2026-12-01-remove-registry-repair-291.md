# 任务卡：2.9.1 —— 移除「修复字体注册表重名」+ 基础功能回归 + 双仓发布

> 来源：用户 2026-12-01 指令「将这个功能去掉，以后都不需要这个功能了。完成后全面测试最基础的最底层的功能…确认没有后按文档发布上传 GitHub，并且 release，版本号为 2.9.1」。
> spec：`.spec/remove-registry-repair-291/spec.md`（`check-spec.sh` 通过，人签 IIEOzo 2026-12-01 —— 用户本轮明确指令）。

- 通道：slow（S1 承重墙 `src-tauri/src/lib.rs`；S5 契约 `command:registry_repair`；S12 治理文件 `CHANGELOG.md`/`STATE.md`；S7 规模 24 文件）+ 人工上抬（跨仓发布不可回滚）
- 写入范围: `src/components/SettingsOverlay.tsx`, `src/lib/ipc.ts`, `src/locales/*.json`, `src-tauri/src/lib.rs`, `src-tauri/src/registry.rs`, `tests/batchDE_contract.test.ts`, `tests/batchFG_contract.test.ts`, `tests/groupBarMenuAlignment.test.ts`, `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `CHANGELOG.md`, `CHANGELOG-agent.md`, `STATE.md`, `docs/qa/2.9.1-acceptance.md`, `docs/agents/cards/2026-12-01-remove-registry-repair-291.md`, `.spec/remove-registry-repair-291/spec.md`
- 允许新增: `docs/qa/2.9.1-acceptance.md`, `docs/agents/cards/2026-12-01-remove-registry-repair-291.md`, `.spec/remove-registry-repair-291/spec.md`
- S8=否（无新增依赖）
- 验收标准：
  1. UI 不再有「修复字体注册表重名」行与两个按钮；`grep -rn "registryRepair\|registry_repair"` 在 `src/` `tests/` `src-tauri/src/` 为空。
  2. 后端命令 `registry_repair` 及 `plan_repair` / `apply_repair` / `RepairItem` / `RepairReport` / 备份写入全部删除；`RegCache` 编号压实（防重名根因修复）保留。
  3. G1–G7 全绿；M1/M2-M3/M6/M10/M11/spec 全绿，原始输出入 `docs/qa/2.9.1-acceptance.md`。
  4. 版本五处（`package.json` / `tauri.conf.json` / `Cargo.toml` / `Cargo.lock` fontmanager 条目 / `CHANGELOG.md` 的 `## [2.9.1]`）一致；tag `v2.9.1`。
  5. 公开仓 `main` 只含白名单内容（黑名单 grep 为空）；Release 产出 NSIS + MSI。
- 证据要求：`grep` 零残留输出；G1–G7/M1/M2-M3/M6/M10/M11/spec 原始输出；`git log --oneline origin/main..public` 与黑名单 grep；两仓 push 输出；`gh run list` 与资产清单；release URL。
- 禁止：改 `release.yml` 校验；改依赖；重写历史；`git push origin main`；把治理文件推到公开仓；覆盖已有 tag；顺手删 `RegCache`/`renumber_plan`（那是防重名机制本身，不是这个入口）。

## 影响分析（slow lane ② 一页纸）

### 直接影响

- `src/components/SettingsOverlay.tsx`：删该行 UI、两个按钮、`runRegistryRepair` / `armRegistryRepair` / `onRegistryRepairClick`、`repairArmed` + 计时器与两处清理 effect、搜索关键词里的「注册表 registry 重名」。
- `src/lib/ipc.ts`：删 `RegistryRepairItem` / `RegistryRepairReport` 与 `ipc.registryRepair`。
- `src-tauri/src/lib.rs`：删 `registry_repair` 命令（windows 与非 windows 两版）与 `invoke_handler` 注册项。
- `src-tauri/src/registry.rs`：删 `RepairItem` / `RepairReport` / `classify_with` / `build_report` / `plan_repair` / `backup_stamp` / `write_repair_backup` / `apply_repair` 及 2 条对应单测（-344 行实现、-2 测试）。
- 9 个语言包各删 15 个键（`settings.registryRepair*` 13 + `hint.registryRepair*` 2）；`en.json` 叶子键 1377 → 1362，`tests/batchFG_contract.test.ts` 的计数锁同步改。

### 间接影响

- 受波及模块：无。`registry::user_entries` / `user_entries_for` / `set_user_entry` / `delete_user_entry` / `RegCache` / `renumber_plan` 仍被 `activation.rs` / `installer.rs` / `lib.rs` 使用（`grep -rn "registry::" src-tauri/src` 实测 22 处调用，全部保留）。
- 数据与落盘：不再产生 `data/registry-repair-<时间戳>.json`；已存在的旧备份文件不删（用户留证），无迁移。
- 跨项目契约：`registry_repair` 不在本地 API 路由 / MCP 工具表内（`grep -rn "registry_repair" src-tauri/src/api.rs mcp/` 为空），删命令不影响插件与 MCP 契约。

### 公共方法调用方（grep 原始输出）

```
$ grep -rn "registryRepair\|RegistryRepair\|registry_repair\|plan_repair\|apply_repair" src tests src-tauri/src
tests/batchFG_contract.test.ts:332:  // 2.9.1 移除「修复字体注册表重名」：… 1377 → 1362   ← 注释说明，非代码
src-tauri/src/registry.rs:28:// 定义会「从未使用」，属预期（2.9.1 移除 registry_repair …）  ← 注释说明，非代码
# 代码零残留

$ grep -rn "registry::" src-tauri/src --include="*.rs" | wc -l
22   # activation.rs / installer.rs / lib.rs 里对 registry 的调用，全部指向保留下来的 API

$ grep -rn "registry_repair" src-tauri/src/api.rs mcp/ | wc -l
0    # 不在本地 API / MCP 工具表里，删命令不影响插件与 MCP 契约
```

### 权限与数据隔离风险

- 涉及权限点：无新增路由；只删一条本地命令，`PERMS` 表无该条目（已 grep 确认）。
- 运行数据隔离边界：不动 `data_root()`，不触碰字体库真身。
- 数据迁移：无。

### 回归测试项

- [ ] 前端契约测试 → `pnpm test`（1057 条，1056 pass / 1 skipped）
- [ ] 语言包 → `pnpm i18n:check`（9 包 complete）
- [ ] Rust → `cargo check --locked --all-targets` + `cargo test --lib`（360 passed / 16 ignored）
- [ ] 安装器静默路径 → `node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi`
- [ ] 路线 C 开关 → `node tools/route-c.mjs --assert-on`
- [ ] 基础功能人工抽检（启动 / 关闭 / 标签 / 分组 / 快照 / API / 插件 / MCP / 版权判定）→ `docs/qa/2.9.1-acceptance.md`

人审（只勾选清单无误报/漏报）：IIEOzo 2026-12-01（本轮指令即批准；改动仅为删除用户明确不要的入口）
