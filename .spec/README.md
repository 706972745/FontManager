# .spec/ —— 一功能一份 spec

> 手册第四部分 ① 的落盘位置（手册 1.1 记忆骨架的 `.spec/`）。模板 `.spec/TEMPLATE.md`（= 附录 E）。
> 校验：`bash scripts/check-spec.sh --spec .spec/<feature-kebab>/spec.md`，退出码 0 才允许进 slow lane ②。

## 命名与布局

- 路径：`.spec/<feature-kebab>/spec.md`，**一个 feature 一目录**（kebab：全小写、单词用 `-`）。
- 目录里只放该 feature 的 spec 及必要证据文件；**不许**放源码、不许放临时脚本。过期即删、不归档（手册 2.1 收口规则）。

## 何时必须写

- **slow lane 任务必须写**（手册第四部分 ①，七步门禁第一步）。
- **fast lane 可选**：一句话改错别字/改阈值不需要；但**凡是"要不要做/做成什么样"需要解释的任务，一律先写 spec**。
- 判级由 `scripts/triage.sh`（期 2 已上线，规则见 `../docs/agents/triage-rules.md`）按 S1–S12 机器判定，**不许口头裁量**。

## 过期

- 默认 **30 天**（写了 `过期时间：YYYY-MM-DD` 的那一刻起算）。
- 到期**未复审 = 无效 spec**：`check-spec.sh` 判红（过期时间 < 今天）。复审 = 改日期并重签人签；不做就删掉。

## 人签

- **谁签**：仓库 owner（当前 `CODEOWNERS` 里 `@706972745` 兜底全部路径，后续按模块替换）。
- **签什么**：只签**业务意图真伪**——"这个问题真的存在吗""这个成功指标是我们要的吗"。**不审实现**，实现由独立审查（手册第四部分 ⑥）兜。
- **怎么留痕**：把 `____` 替换为 `姓名 YYYY-MM-DD`；`____` 原样保留 = 未签 = `check-spec.sh` 判红。人签同时是 slow lane 唯一常规人批准点。

## 与任务卡的关系（手册第四部分 ③）

任务卡的 `验收标准` 从本文件 `Acceptance Criteria` **复制**，`禁止` 从 `Non-Goals` **复制**。改 spec 必须同步改任务卡，反之亦然。

## 机械判定（`scripts/check-spec.sh` 五条，全过才 exit 0）

1. spec 文件存在且可读（否则 exit 2，绝不静默放行）。
2. 9 个必填字段齐全且非空：Problem / Success Metrics / Acceptance Criteria / Non-Goals / Constraints / Evidence / 受影响文件 / 过期时间 / 人签。
3. `过期时间` 可解析为合法日期且 **≥ 今天**。
4. `人签` 非 `____` 且含 `YYYY-MM-DD` 日期。
5. **承重墙对账**：从 `CODEOWNERS` 解析承重墙路径（去掉 owner 列），与 `--base`（默认 `HEAD`）起算的 diff 文件清单比对；diff 碰了承重墙但该路径未出现在 `受影响文件：` 行内 → 逐条打印并判红。
