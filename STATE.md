# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-12-01 16:50（插件中心上传权限 10→25，面板 1.5.0 待发布）

## 任务

用户 2026-12-01 报障：插件中心上传页「明明有的权限却显示没有，害得上传不了插件」，
截图红字「权限名不认识：open:external」；要求补到最新权限，并检查是否还有漏的。

## 现状

- 根因：面板 `src/workshop/upload.ts` 的 `PERMS` 停在 1.9.x 的 10 项，`api.rs` 已是 25 项；
  勾选框直接 `PERMS.map()`，新权限既不显示，申报了还被判「权限名不认识」。
- 已改：`PERMS` → 25 项（与 api.rs 同序）；9 种语言各补 15 条 `perm.*`（135 行）；
  新增 `tests/workshopPermsSync.test.ts`（解析 api.rs 原文比对 + i18n 覆盖 + 无死键）；
  `tools/panel-meta.mjs` 的 `HIGHEST_PUBLISHED` 1.4.7 → 1.4.9（线上真实值），并同步改了
  `tests/workshopPanelMeta.test.ts` 里写死的版本号。
- 门禁：G1 OK · G2 ✓ 7.98s · G3 1060/1059/0/1 · G4 Finished · G6 FAIL 0 · G7 on · M6 PASS ·
  M2/M3 PASS · M1 通过 8 文件 · M10 81 · M11 无失效 · M15 slow（S6/S7，预期）· spec 通过。
- 面板 1.5.0 已打包：`panel-fm.zip` 179371 B，sha `676b3d013619c0fe585b19c23af163e2e442f1f4a4e2f8948454d7b3cd071f60`。

## 阻塞（等用户授权）

本机 PAT 未勾 `Manager-Workshop`：`git push` 报 `Permission … denied`，API 报
`Resource not accessible by personal access token`。所以两步没做：

1. 插件仓 `.github/scripts/validate_plugins.py` 的 `PERMS` 10 → 25（补丁在 `%TEMP%\mw-perm` 的 `perms-25` 分支）；
2. 面板 1.5.0 的 `panel-fm.zip` / `panel-fm-meta.json` 替换到 `Manager-Workshop` release `v1`。

## 待办

1. 拿到写权限 → 推分支 + 建 PR 合并；替换 release 资产；验证客户端 `remote > local` 能收到 1.5.0。
2. 提交本轮改动到 FontManager 两仓（main + public 白名单同步）。
3. 用户真机复验：上传一个申报 `open:external` 的插件，权限能勾上、能提交、CI 绿。
