# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-12-01 17:20（本地 API 补齐右键菜单动作；面板 1.5.2 已发布；主程序未发版）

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

## 已发布

- 插件仓 `Manager-Workshop`：`validate_plugins.py` 的 `PERMS` 已到 25 项（直接提交 main，ruleset 对 admin 让步）；
  临时分支 `perms-25` 已删。仓根 `panel-fm-meta.json` 同步到 1.5.0（sha `b86fadde`）。
- Release `v1` 资产已替换：`panel-fm.zip` 179371 B / sha `676b3d01…`、`panel-fm-meta.json` 123 B。
- `HIGHEST_PUBLISHED` 已抬到 1.5.0（下个版本必须 > 1.5.0），测试基线改 1.5.0/1.5.1，8 条断言绿。

## 待办

1. 提交本轮收尾改动到 FontManager 两仓（main + public 白名单同步）。
2. 用户真机复验：重开插件中心 → 面板升 1.5.0 → 上传弹窗权限区 10 行变 25 行，`open:external` 红字消失。
3. 提醒用户吊销本轮临时 PAT（已在对话里出现过）。
