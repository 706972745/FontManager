# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-12-01 09:20（2.9.0 全量测试收口，准备发版）

## 任务

用户 2026-11-30 指令：完整测试 FontManager 的功能、按钮、动效、交互、边框、速览界面 → 出测试文档 →
分批测完 → 修完所有 bug → 版本升 2.9.0 → 上传两个 GitHub 仓库（无需确认）。
2026-12-01 追加：复核结论是否真是 bug；不要只单测；报「速览界面里分类标签点了没反应」。

## 现状

- 547 条用例已全量复核（A–B / C / D–E / F–G / X 五份报告在 `docs/qa/round2/`）。
- 真实产品缺陷 5 条，全部修复；误报 2 条已撤回（收起条点击、`quickbarAutoHide` 落盘）。
- 前端测试 1051 条 / 1050 pass / 0 fail / 1 skipped；`npm run build` 通过；
  `cargo check --locked --all-targets` 与 `cargo test --lib`（361/0/16）通过；G1 OK。
- 版本四处 = 2.9.0，`CHANGELOG.md` 有 `[2.9.0]` 段；验收报告 `docs/qa/2.9.0-acceptance.md` 已写。
- **未提交**：全部改动仍在工作区（62 个改动/新增条目）。

## 已完成

| 项 | 状态 | 证据 |
|---|---|---|
| 功能清单 / 测试方案 | ✅ | `docs/qa/feature-inventory-2.9.0.md`（441 交互点）、`test-plan-2.9.0.md`（547 条） |
| 五批复核 | ✅ | `docs/qa/round2/batch-*.md` |
| 证伪复核 | ✅ | `docs/qa/round2/verify-qa.md` / `verify-eng.md` / `lead-summary.md` |
| 缺陷修复 | ✅ | 确认框穿透、右键确认链、速览标签筛选、图钉语义、编辑卡焦点 |
| 回归 | ✅ | 1051/1050/0/1；Rust 361/0/16 |
| 真机观察 | 部分 | 主窗渲染、边框圆角、速览收起/展开、完整界面标签筛选 |

## 已做决策

1. 第 2 条（收起条点不开）判误报并撤回：`useQuickbarDock` 的全局 pointerdown 已负责展开。
2. 第 5 条（贴顶收起落盘）判非缺陷并撤回：导览依赖「只在内存」这条不变量。
3. 图钉只翻图标、可访问名固定：按状态换 `aria-label` 违反 APG 且与 `aria-pressed` 重复播报。
4. 速览标签筛选按 `familyHasTag` 交集修，与完整界面同口径。
5. 自动化项 463/463 全绿；84 条人工项本环境只能执行 5 条，**不宣称 99%**。

## 待办

1. 提交私有仓 `main`（显式文件列表）并 push。
2. `public` 分支同步白名单内容 → 黑名单 grep 必须为空 → push 公开仓。
3. `git tag v2.9.0` → push tag → `release.yml` 构建 NSIS+MSI 并发布 Release。
4. 记录两仓 SHA、Actions run URL、Release 资产。
5. 用户真机补验 79 条人工项（托盘 / 热键 / 单实例 / 拖放 / 输入法 / DWM）。
