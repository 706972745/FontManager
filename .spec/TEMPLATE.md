# spec 模板（= 手册附录 E 原文 + 本项目两个机械化扩展字段）

> **用法**：把本文件复制到 `.spec/<feature-kebab>/spec.md` 再逐行填写；**不要直接改本模板**。
> **字段来源**：《大型项目AI-Agent可控开发操作手册（交付版）》附录 E，字段名一字不改；本模板只做**新增**：
> `受影响文件`（供 `scripts/check-spec.sh` 与 M1 越界检查对账）与 `人签`（slow lane 唯一常规人批准点）。
> **判定**：`bash scripts/check-spec.sh --spec .spec/<feature>/spec.md` → 退出码 0 才放行。玩法见 `.spec/README.md`。
> **占位符警告**：下面的 `____`、`...`、`YYYY-MM-DD`、`src/xxx/a.ts` 全是占位符；原样照抄 = check-spec 判红（`____` 与纯 `...` 视为空）。

```markdown
## Feature: [名]

- Problem: ...（用可观察的语言描述现象，不写"优化一下"这类不可验收的措辞）
- Success Metrics: ...（至少一条可被脚本或人眼一次性判定的数字/阈值）
- Acceptance Criteria: [ ] ...（逐条可勾选；**unhappy path 必写**：失败/超时/权限不足/并发下会发生什么）
- Non-Goals: 不改 schema、不动 DTO、不加新依赖、不整理旧代码
- Constraints: 日志不得记录密钥/Token；权限点走统一鉴权；不新增全局状态；失败必须可见（不许吞错）
- Evidence: 验收需提供的测试/日志/截图（点名到门禁编号：G1–G7 / M1 / M10 / M11 + 新增测试名）
- 受影响文件：`src/xxx/a.ts`, `src-tauri/src/yyy.rs`
- 过期时间：YYYY-MM-DD（到期必须复审或删除；默认今天 + 30 天）
- 人签：____（业务意图真伪；slow lane 唯一常规人批准点，写成 `姓名 YYYY-MM-DD`）
```

## 两个扩展字段为什么要机械化

- **`受影响文件`**：spec 是唯一能提前声明"这个需求会碰哪些承重墙"的载体。`scripts/check-spec.sh` 拿 `CODEOWNERS`（去掉 owner 列）作为承重墙路径清单，与 `--base`（默认 `HEAD`）起算的真实 diff 对账：**diff 碰了承重墙却没写进 `受影响文件：` → 判红**。没有这一行，spec 就只是一段散文。
- **`人签`**：手册第四部分 ① 与 ⑧.1 要求 slow lane 有且仅有一个人工批准点——**只签业务意图真伪，不审实现**。`____` 视为未签，`check-spec.sh` 判红；留痕格式 `姓名 YYYY-MM-DD`，机器可解析，便于 `docs/agents/metrics.md` 统计。

## 与任务卡的关系（手册第四部分 ③）

任务卡的 `验收标准` 直接从本文件 `Acceptance Criteria` 复制，`禁止` 从 `Non-Goals` 复制。两处文本必须一致——不一致说明 spec 被改过而任务卡没跟上，属门禁漏洞。
