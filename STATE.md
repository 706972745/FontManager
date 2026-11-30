# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-30 23:38（插件中心文案/文档对齐现状，面板 1.4.9 上线）

## 任务

1. ~~插件中心放开随包文件类型~~ ✅（见下「上一轮」）
2. 本轮：按用户截图，把插件中心所有提示文案与上传文档从「不收脚本宿主 / AI 审核 / 等维护者合并」等老口径改为现状（入口五后缀、随包只拒 6 类、自动校验不审计代码、校验通过自动合并），面板发 1.4.9。

## 现状

- 本仓改动完成并过门禁，已推私有仓 `f6b3da8`、公开仓 `7834632`（`public→main`）。
- registry 仓 `Manager-Workshop/main`：`c551db3`（校验脚本）→ `1d1aa3f`（meta 1.4.8）→ `93b24cf`（README 上传链路）→ `1a2cc15`（meta 1.4.9）。
- 面板：release `v1` 的 `panel-fm.zip` = 177,241 B / sha256 `d2289155…`（1.4.9），客户端 meta 已返回 1.4.9，`Sync panel-fm-meta` success。
- 现有 3 个插件在新规则下全部通过（本地 `validate_plugins.py --root .`）。
- 顺带发现：公开仓 `src/workshop/*` 长期停在 `8670ab8`（fork 同步 / 上传闸门等后续提交从未镜像），本次已随公开提交追上 main。

## 已完成

| 项 | 状态 | 证据 |
|---|---|---|
| registry 校验规则改拒绝名单 | ✅ 本地 | `validate_plugins.py` `DENIED_EXT` 6 类；`ALLOWED_EXT` 残留 0 |
| registry 自测 | ✅ | `2 正例 + 19 反例 + 3 归属 + 4 聚合`，EXIT 0 |
| 面板同口径 | ✅ | `DENIED_EXTS` + `uploadRefusedExt`（9 语言 178 键齐） |
| 单测 | ✅ | `tests/workshopUploadLang.test.ts` 5/5 |
| 文档 | ✅ | `docs/PLUGINS.md` 新章 + 共用库口径 + registry README 规则表 |
| 门禁 | ✅ | G1 OK；G2 ✓5.46s；G3 662/661/0/1；G4 2m05s；G5 361/0/16；G6 FAIL0/WARN2；G7 on；M1 8 文件；M2/M3 PASS；M6 PASS；M10 81；M11 92/0；spec 五条全过 |

## 已做决策

1. 随包文件由「白名单」翻成「拒绝名单」，只拒 6 类（快捷方式 / 安装器 / 注册表脚本）；理由是 `.exe` 早已允许，再按后缀拦数据文件只剩误伤。
2. 入口不放宽：仍只认主程序能启动的 `.py` / `.js` / `.mjs` / `.cjs` / `.exe`；`.dll` 只能随包。
3. 面板版本 1.4.8（> 1.4.7，客户端按 version 比较才会更新）。

## 待办

1. ~~registry 推送 + 面板发布~~ ✅ 已完成（上面「现状」）。
2. 真机复验（可选）：打开插件中心 → 刷新面板，确认版本变 1.4.8；拖一个带 `.pyd` 的插件，上传前不该再报「类型不在白名单」。没有权限时用 `E:/Users/87557/文档/wordbuddy/软件迭代/_tmp/workshop-registry-upload-rules.patch` 手工打（`git apply`，含 3 文件）。
2. ~~推送本仓~~ ✅ 私有 `f6b3da8`；公开 `7834632`（`public→main`，黑名单 0 命中）。
3. 机器陷阱：`core.quotepath` 需为 `false`，否则 `check-scope.sh`（M1）把中文路径输出成八进制转义 → 误判越界（已在 `docs/多软件共用插件库.md` 这种中文名下实测踩到）。
