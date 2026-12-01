## Feature: FontManager v2.9.2 发版（本地 API 补齐右键菜单动作 + 面板 1.5.2）

- Problem: 用户要求「把软件所有地方的右键菜单的权限都打开」，让插件能做右键菜单能做的全部事：分组的「切换 / 合并」、快照的「切换 / 合并 / 导出 / 清空」、标签的「从所有字体移除」此前都没有接口；同时插件详情弹窗与列表滚不动、上传页不提示「写类权限装好还要单独授权」。功能改动已进 `main`（12b687a），但没有安装包，用户拿不到。
- Success Metrics: 发版后 ① 五个新端点在已安装的 2.9.2 上可用（`GET /snapshots/{name}`、`POST /snapshots/{name}/clear`、`POST /snapshots/{name}/apply?mode=merge`、`POST /collections/{name}/apply?mode=merge`、`DELETE /tags/{name}/fonts`）；② `merge` 只加不减（不停用任何字体）；③ 插件用握手 `apiToken` 时，「允许谁做重大操作」里勾上即可通过，403 文案不再让人反复重勾；④ 面板 1.5.2 在客户端自动升级，列表与详情可滚。
- Acceptance Criteria: [ ] 五处版本号 = 2.9.2；[ ] G1 OK / G2 built / G3 全绿且测试数不低于 1061 / G4 Finished / G5 ≥362 passed / G6 FAIL 0 / G7 on / M1 通过 / M2-M3 PASS / M6 PASS / M10 <150 / M11 无失效 / M15 slow（预期）/ spec 9 字段通过；[ ] 公开仓黑名单 grep 0 命中；[ ] tag `v2.9.2` 触发 `release.yml` 成功且 NSIS + MSI 资产齐；[ ] 验收报告回填两仓 SHA、run URL、资产清单。
- Non-Goals: 不做 `GET /docs/fonts`（用户 17:14 撤回，详见任务卡末节）；不改 `release.yml`；不加依赖；不重写历史；不动面板构建产物里的令牌约束。
- Constraints: 面板产物不得含任何令牌；tag 不覆盖；公开仓只放白名单内容（`docs/`、`.spec/`、`AGENTS.md`、`STATE.md`、`CHANGELOG-agent.md`、`scripts/` 一律不进公开仓）；`cargo check --locked` 必须带 `--locked`。
- Evidence: 五处版本 grep 原始输出；G1–G7 与 M1/M2-M3/M6/M10/M11/M15/spec 原始输出；`git log --oneline origin/main..public`；黑名单 grep 计数；两仓 push 输出；`gh run list --workflow release.yml` 与 release 资产清单。
- 受影响文件: `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `CHANGELOG.md`, `CHANGELOG-agent.md`, `STATE.md`, `docs/qa/2.9.2-acceptance.md`, `docs/agents/cards/2026-12-01-release-2-9-2.md`, `.spec/release-2-9-2/spec.md`
- 过期时间: 2026-12-31
- 人签: IIEOzo 2026-12-01（会话明确指令：「按你的推荐去做」，指发 2.9.2；随后「第四点不需要去做…回退」）
