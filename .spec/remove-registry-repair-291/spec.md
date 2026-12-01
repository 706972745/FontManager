## Feature: FontManager v2.9.1 —— 移除「修复字体注册表重名」+ 基础功能回归 + 双仓发布

- Problem: 设置 → 库数据里的「修复字体注册表重名」（预演 / 修复两个按钮）是为一次性清理 2.8.8 之前的历史遗留而加；根因（停用后编号不压实）已在 2.8.8 修掉、存量已清过，入口留着只会多一个会真写注册表的误点按钮。用户 2026-12-01 明确要求「把这个功能去掉，以后都不需要了」。
- Success Metrics: 界面上不再有该行与两个按钮；源码/测试/9 个语言包里零残留键与命令；`registry_repair` 命令不再出现在 `invoke_handler`；基础功能（启动 / 关闭 / 标签 / 分组 / 快照 / API / 插件 / MCP / 版权判定）回归通过；v2.9.1 发布到两仓并产出 Release。
- Acceptance Criteria: [ ] UI 行、`ipc.registryRepair`、`RegistryRepair*` 类型、Rust `registry_repair`/`plan_repair`/`apply_repair`/`RepairItem`/`RepairReport`/备份写入全部删除；[ ] `RegCache` 编号压实（防重名机制）原样保留；[ ] G1–G7 + M1/M2-M3/M6/M10/M11/spec 全绿且原始输出入报告；[ ] 版本五处 = 2.9.1 + `CHANGELOG.md` 有 `[2.9.1]` 段；[ ] 公开仓无治理文件（黑名单 grep 为空）；[ ] tag `v2.9.1` 触发 release 成功。
- Non-Goals: 不动 `registry.rs` 里与激活/停用相关的注册表读写（`add_font_resource` / `remove_font_resource` / `RegCache` / `renumber_plan`）；不改 `release.yml`；不加依赖；不重写历史；保留 README / CHANGELOG 里 2.8.8 的历史叙述（那是一次真实发布）。
- Constraints: 公开仓只推 `public:main`；凭据不回显不入库；tag 不覆盖；文件读写沿用 LF；`src-tauri/src/lib.rs` 属 LB-10 承重墙——本轮只删一个命令与注册项，不碰 `splash_done` / 15 秒兜底 / `migrate_webview_data_dir`。
- Evidence: `grep -rn "registryRepair\|registry_repair"` 空输出；G1–G7 原始输出；`cargo test --lib` 计数（362 → 360，删 2 条随功能废弃的用例）；两仓 push 输出；黑名单 grep 空；release run URL 与资产清单。
- 受影响文件: `src/components/SettingsOverlay.tsx`, `src/lib/ipc.ts`, `src/locales/de.json`, `src/locales/en.json`, `src/locales/es.json`, `src/locales/fr.json`, `src/locales/ja.json`, `src/locales/pt-BR.json`, `src/locales/ru.json`, `src/locales/zh-CN.json`, `src/locales/zh-TW.json`, `src-tauri/src/lib.rs`, `src-tauri/src/registry.rs`, `tests/batchDE_contract.test.ts`, `tests/batchFG_contract.test.ts`, `tests/groupBarMenuAlignment.test.ts`, `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `CHANGELOG.md`, `CHANGELOG-agent.md`, `STATE.md`, `docs/qa/2.9.1-acceptance.md`, `docs/agents/cards/2026-12-01-remove-registry-repair-291.md`, `.spec/remove-registry-repair-291/spec.md`
- 过期时间: 2026-12-31
- 人签: IIEOzo 2026-12-01（会话明确指令：「将这个功能去掉，以后都不需要这个功能了…确认没有后按文档发布上传 GitHub，并且 release，版本号为 2.9.1」）
