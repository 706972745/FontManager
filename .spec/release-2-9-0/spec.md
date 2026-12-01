## Feature: FontManager v2.9.0 发版（全量测试修复落地 + 私有仓/公开仓上传 + Release）

- Problem: 2.9.0 的测试驱动修复已完成并通过门禁，需要把版本号五处升到 2.9.0、写变更日志、分别推送私有仓与公开仓，并打 tag 触发 Release，交付可下载的安装包。
- Success Metrics: 私有 `FontManager-Private/main` 与公开 `FontManager/main` 均含 v2.9.0；公开仓黑名单检查为空；tag `v2.9.0` 触发 release workflow 成功并产出 NSIS/MSI/runtime 资产；验收报告可追溯到 547 条用例。
- Acceptance Criteria: [ ] 版本五处（package.json / tauri.conf.json / Cargo.toml / Cargo.lock / CHANGELOG 段落）+ tag 一致为 2.9.0；[ ] `cargo check --locked` 通过，G1–G7 + M1/M2-M3/M6/M10/M11 全过；[ ] 私有仓 main 含全部治理文件与本轮卡/报告；[ ] public 分支从 `origin/main` 派生，黑名单 grep 为空；[ ] 两仓推送成功，tag 不改写；[ ] release 流水线成功且资产齐全；[ ] 失败即停并留证，不改校验迁就。
- Non-Goals: 不改 release.yml；不加依赖；不重写历史；不把治理文件推到公开仓；不在本轮继续 F–G 的「能力缺口/死代码清理」项。
- Constraints: 公开仓只推 `public:main`，绝不 `git push origin main`；凭据不回显、不入库；tag 不覆盖；源码与测试必须与私有仓一致。
- Evidence: 五处版本 grep + `cargo check --locked` + G1–G7/M1/M2-M3/M6/M10/M11 原始输出 + 两仓 push 输出 + 黑名单空输出 + Actions run/资产清单 + release URL。
- 受影响文件: `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `CHANGELOG.md`, `CHANGELOG-agent.md`, `STATE.md`, `docs/qa/2.9.0-acceptance.md`, `docs/agents/cards/2026-12-01-release-2-9-0.md`, `.spec/release-2-9-0/spec.md`
- 过期时间: 2026-12-31
- 人签: IIEOzo 2026-11-30（会话明确指令：「上传 GitHub，无需我的确认」；版本升为 2.9.0）
