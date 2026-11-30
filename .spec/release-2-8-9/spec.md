## Feature: FontManager v2.8.9 私有仓备份、公开仓同步与 GitHub Release

- Problem: 当前本地 `main` 积累 Round 1–3 的源码、测试与治理证据但尚未进入私有仓；公开仓仍停在 v2.8.8，用户要求先上传私有仓，再按 `docs/agents/rules/github-upload.md` 上传公开仓并发布新版本。
- Success Metrics: 私有 `FontManager-Private/main` 与公开 `FontManager/main` 均包含 v2.8.9 代码；公开仓黑名单检查为空；tag `v2.8.9` 触发 release workflow 成功并产出 NSIS/MSI/runtime zip；公开 release 可下载且版本/正文/SHA 正确。
- Acceptance Criteria: [ ] 版本五处 + CHANGELOG 段 + tag 一致为 2.8.9，README 两处徽章同步；[ ] `cargo check --locked` 通过，G1–G7/M1/M2-M3/M6/M10/M11 全过；[ ] 私有仓 main 含全部治理文件与三张实现卡/QA；[ ] public 分支从 `origin/main` 派生，黑名单 grep 为空，只含公开白名单；[ ] 私有与公开推送、tag 推送成功，旧 tag 不改写；[ ] release workflow 成功，NSIS/MSI/python-runtime/node-runtime 资产齐全；[ ] unhappy path：版本不一致/黑名单命中/流水线失败时停止并保留证据，不改校验迁就。
- Non-Goals: 不改 release.yml 校验逻辑；不新增/升级依赖；不重写历史；不把治理文件推到公开仓；不在本轮继续 A8/A9/V3。
- Constraints: 凭据不回显、不写入仓库；公开仓只能推 `public:main`，绝不 `git push origin main`；tag 不覆盖；发版失败必须可见并停止。
- Evidence: 六处版本 grep + `cargo check --locked` + G1–G7/M1/M2-M3/M6/M10/M11 + release 卡 M15/M1/spec + 两仓 push 输出 + 黑名单空输出 + GitHub Actions run/资产清单 + release URL/SHA-256。
- 受影响文件: `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `CHANGELOG.md`, `README.md`, `.spec/release-2-8-9/spec.md`, `docs/agents/cards/2026-11-30-release-2-8-9.md`, `CHANGELOG-agent.md`, `STATE.md`, `docs/agents/cards/2026-11-30-release-2-8-9-closeout.md`, `docs/qa/2026-11-30-release-2-8-9-qa.md`
- 过期时间：2026-12-31
- 人签：IIEOzo 2026-11-30（用户明确指示「上传 GitHub 私人仓库，完成后按文档上传公开库，并且 release」）
