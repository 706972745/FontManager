# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-12-01 17:35（2.9.2 发版：本地 API 补齐右键菜单动作 + 面板 1.5.2 + 真机测出的权限 P1）

## 任务

发 2.9.2：让 `12b687a` 的本地 API 改动真正到用户手上（没有安装包插件就用不了这些端点）。
用户 17:14 撤回了 `GET /docs/fonts`（设计稿字体反查），已整体回退。

## 本轮内容

- 新端点 5 个：`POST /collections/{name}/apply`（switch|merge）、`GET /snapshots/{name}`、
  `POST /snapshots/{name}/clear`、`POST /snapshots/{name}/apply` 支持 `mode`、
  `DELETE /tags/{name}/fonts`（只摘关联）。
- **真机测出并修掉 P1**：`GET /snapshots/{name}` 落进 `/snapshots` 前缀兜底 → 被判
  `write:snapshot` + `dangerous=true`，读个快照也要「重大操作」授权。补 perm 规则 +
  新增横切测试 `get_routes_never_require_write_perms`（GET 路由不许要 write 权限）。
- 清理：删 `snapshot::apply` 死代码（2.9.2 改 `apply_with` 后无人调），fonts.rs 注释同步。
- 面板 1.5.2（滚动修复）已单独发布，不随安装包。

## 门禁（本轮实测）

G1 `OK` · G2 `✓ built 6.14s` · G3 `1061/1060/0/1` · G4 `Finished`（13/12，基线同数）·
G5 `363 passed / 16 ignored` · G6 `FAIL 0 · WARN 2` · G7 `on` · M1 通过（功能卡 5 文件 / 发版卡 7 文件）·
M2/M3 `PASS` · M6 `PASS` · M10 `81` · M11 `92 引用无失效` · M15 `slow`（S1/S4/S5/S6/S7，预期）· spec 通过

## 真机验证（用户要求「不要只单测」）

debug 版启动 → API `127.0.0.1:49233` → `/health` 回 `2.9.2`、70 条路由；
5 个新端点权限映射逐个核对；建快照→读→clear→apply merge（0/0）→建分组→apply→
建标签→`DELETE /tags/{name}/fonts`（removed=1，tagMeta 的 color 保留）→ 全删还原。
临时改的 `prefs.json` 已从备份还原（API 回到关闭）。

## 发布

（推送后回填两仓 SHA、tag、release run 与资产）

## 待办

1. 用户真机复验：装 2.9.2 后，插件用握手 `apiToken` 应在勾选后通过「重大操作」闸。
2. 那个临时 PAT 仍在有效期（本轮发布又用了），提醒吊销。
