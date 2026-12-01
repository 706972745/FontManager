# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-12-01 12:35（2.9.1 删功能 + 门禁 + 真机启停 + 待发版）

## 任务

用户 2026-12-01 指令：去掉设置 → 库数据的「修复字体注册表重名」（以后都不要）；
全面测试最基础功能（启动 / 关闭 / 标签 / 分组 / 快照 / API / 插件 / MCP / 字体版权判定）；
确认无问题后按文档上传两个 GitHub 仓并 release，版本 2.9.1。

## 现状

- 代码已改完：UI 行 + 两个按钮 + 二次确认状态机、`ipc.registryRepair`、Rust `registry_repair` 命令与 `registry.rs` 的
  `plan_repair`/`apply_repair`/`RepairItem`/`RepairReport`/备份写入全部删除；`RegCache` 编号压实保留。
- 9 个语言包各删 15 键；`en.json` 1362 键，计数锁已同步。
- 门禁全绿：G1 `OK`、G2 `✓ built in 7.34s`、G3 `1057/1056/0/1`、G4 `Finished`（13/12 warnings）、
  G5 `360 passed / 16 ignored`、G6 `FAIL 0 · WARN 2`、G7 `on`、M1 通过、M2/M3 `PASS`、M6 `PASS`、M10 81、M11 无失效、
  M15 slow（预期）、spec 9/9 通过。
- 真机：2.9.1 调试版启动 → 启动页 8.2s 正常交接；优雅关闭后无残留进程。
- 版本五处 = 2.9.1；`CHANGELOG.md` 有 `[2.9.1]` 段；验收报告 `docs/qa/2.9.1-acceptance.md` 已写（发布记录待回填）。
- **未提交**：21 个改动文件 + 3 个新增（spec / 任务卡 / 验收报告）。

## 待办

1. 提交私有仓 `main` 并 push（显式文件列表）。
2. `public` 分支同步白名单内容 → 黑名单 grep 必须为空 → push 公开仓。
3. `git tag v2.9.1` → push tag → `release.yml` 构建 NSIS+MSI 并发布 Release。
4. 回填两仓 SHA、Actions run URL、Release 资产到验收报告。

## 已知边界

- 无截屏能力（`Add-Type`/反射被安全策略拦）：设置页「那行已消失」只到构建产物 + 源码 + 契约测试层，无像素级截图。
- 人工项（托盘 / 热键 / 拖放 / 输入法 / 真实套字 / 安装器）本环境无法执行，仍待真机补验。
