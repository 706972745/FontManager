# 任务卡：插件中心提示文案与上传文档对齐现状

> 来源：用户 2026-11-30 截图指出上传弹窗「4. 上传前请确认」还在写「不收脚本宿主（bat/cmd/ps1/sh/vbs）」—— 那是 2026-11-30 之前的老口径；要求把插件中心相关提示、上传 GitHub 对应文档一并更新到最新。

- 通道：fast（纯文案/文档；无代码逻辑与契约改动）
- 写入范围：`src/workshop/i18n.ts`, `README.md`, `docs/PLUGINS.md`, `docs/agents/cards/2026-11-30-workshop-copy-refresh.md`, `CHANGELOG-agent.md`, `STATE.md`
- 允许新增：无
- S8=否
- 验收标准：
  1. 面板 9 语言里 `uploadRule1` / `uploadRule4` / `banner` / `tour1Body` / `uploadIntro` / `uploadDone` / `fEntryTip` / `uploadSubsHint` / `uploadSuccessInline` / `uploadSuccessBody` / `uploadPendingMerge`（+ zh 两个 `uploadErrExt`）与新规则一致；
  2. 文案里不再出现「不收脚本宿主」「AI 审核」「等维护者合并」这类与现状不符的说法；
  3. 入口口径统一为 `.py / .js / .mjs / .cjs / .exe`，随包端口径统一为「只拒 6 类」；
  4. `tools/check-panel-i18n.mjs` OK（9 份字典键齐全）；
  5. README 中英文四段（审核口径 ×2、上传步骤 ③④、提交后提示）对齐现状；`docs/PLUGINS.md` 的「人工审核」表述改为「files 登记 + 归属校验、不审计代码」；
  6. registry `README.md` 的「上传 = 一个 PR，需要维护者合并」改为「校验通过自动合并」，并写明无代码审计的边界；
  7. 面板重新发布为 1.4.9（zip 先传、meta 后改）。
- 证据要求：`node tools/check-panel-i18n.mjs` 原始输出、`grep` 残留关键词为 0、G1–G3/G6/G7 + M1/M2-M3/M6/M10/M11/M15 原始输出、面板 1.4.9 的 zip/meta sha256 与线上资产核对。
- 禁止：改上传校验逻辑、改体积上限、动 `api.rs`/`release.yml`、新增依赖、顺手改无关文案。
- 越界后果：任务整体打回（M1 机械检查）。
