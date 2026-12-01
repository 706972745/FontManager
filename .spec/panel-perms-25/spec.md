## Feature: 插件中心上传页权限白名单对齐主程序（10 → 25 项）+ 面板 1.5.0

- Problem: 上传弹窗的权限勾选框只列 10 项，插件的 `plugin.json` 申报了 `open:external` / `read:library` 等 2.5 起就支持的权限，被判「权限名不认识」，上传按钮不可用 —— 用户看到的是「明明有的权限显示没有」。
- Success Metrics: 面板 `PERMS` 与 `api.rs` 完全一致（25 项）；9 种语言都有 `perm.*` 说明；面板 1.5.0 发布后，声明这 25 个权限中任意一个的插件能一路走完「上传 → PR → CI 校验通过」。
- Acceptance Criteria: [ ] `tests/workshopPermsSync.test.ts` 3/3（含顺序比对、i18n 覆盖、无死键）；[ ] `node tools/check-panel-i18n.mjs` OK；[ ] 面板构建产出 zip + meta，sha 由字节现算且版本严格大于线上 1.4.9；[ ] 插件仓 `validate_plugins.py` 的 PERMS 同步到 25 项；[ ] 面板资产替换后 `remote > local` 判定成立（客户端能收到 1.5.0）。
- Non-Goals: 不改 `api.rs` 的 PERMS（本轮以它为准）；不把 `*` 当权限；不改上传的其他校验规则（体积 / 后缀 / id 正则）；不发主程序版本。
- Constraints: 面板产物里不能出现任何令牌（构建脚本自带红线扫描）；meta 的 sha256 必须与 zip 字节一致；面板版本号必须严格递增。
- Evidence: 新增测试输出、i18n 自检输出、面板构建的 sha/体积/内部结构、`grep "open:external"` 在产物里的命中数、两仓推送结果、release 资产大小与 sha。
- 受影响文件: `src/workshop/upload.ts`, `src/workshop/i18n.ts`, `tests/workshopPermsSync.test.ts`, `tests/workshopPanelMeta.test.ts`, `tools/panel-meta.mjs`, `src-tauri/src/api.rs`, `src-tauri/src/services/snapshot.rs`, `src-tauri/src/services/fonts.rs`, `src/workshop/App.tsx`, `src/workshop/UploadDialog.tsx`, `src/workshop/panel.css`, `README.md`, `docs/PLUGINS.md`, `CHANGELOG.md`, `docs/qa/2.9.2-menu-api.md`, `docs/qa/2.9.2-panel-perms.md`, `docs/agents/cards/2026-12-01-panel-perms-25.md`, `.spec/panel-perms-25/spec.md`
- 过期时间: 2026-12-31
- 人签: IIEOzo 2026-12-01（会话明确指令：「插件中心上传的权限，增加到最新权限…并且你检查一下是否还有其他权限没有加进去」）
