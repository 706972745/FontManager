## Feature: AGENTS.md 门禁表 M10 / M11 实测数字对齐

- Problem: `AGENTS.md` 门禁表里 M10 的「最后实测」写 `74 行`、M11 写 `85 条路径引用`，但本机实测为 `81 行` 与 `87 条`。期 3 收口之后 `AGENTS.md` 又追加过工具链新路径一节，行数与引用数都涨了，表内数字没有回头同步。现状后果：任何人读这张表都会以 74 / 85 为准，与真实状态差一轮；而 M11 的口径本身是「规则/文档不得引用已删文件」，数字失真会掩盖引用增删。
- Success Metrics: 表内 M10 数值 == `wc -l AGENTS.md` 的真实输出；M11 数值 == `bash scripts/check-doc-freshness.sh` 输出的引用条数，两者在本次收工复核中逐字相等（81 / 87）。
- Acceptance Criteria: [ ] `AGENTS.md` M10 行「最后实测」为 `81 行`，与 `wc -l AGENTS.md` 输出一致；[ ] M11 行「最后实测」为 `87 条路径引用、0 失效`，与 `check-doc-freshness.sh` 输出一致；[ ] 该表列头「最后实测（2026-11-26 本机）」按本次实测日期改为 `2026-11-27`，避免列头与被测数据日期不一致；[ ] **unhappy path**：复核时若 `wc -l` 或 `check-doc-freshness.sh` 的输出与写入值不符（起草期间又有人改过 `AGENTS.md`），以复核当次真实输出为准重写，**不允许为让数字对上而改校验命令**；[ ] 除三处数字/日期外 `AGENTS.md` 其他字节不动（门禁命令、阈值、红线条款一字不改）
- Non-Goals: 不改任何门禁脚本或其阈值、不改判级规则 S1–S12、不新增门禁项、不动 `docs/agents/load-bearing.md`、不整理 `AGENTS.md` 其他段落、不引入新依赖
- Constraints: 只允许改数字与日期，任何口径变化（例如 M10 阈值）都属越界；改动前后必须各跑一次 `wc -l` 与 `check-doc-freshness.sh` 留证；不得顺手修正其他过期数字（发现即另开卡，避免本卡范围外溢）
- Evidence: `wc -l AGENTS.md` 原始输出（期望 81）+ `bash scripts/check-doc-freshness.sh` 原始输出（期望 `检查 87 条路径引用，无失效引用`）+ `bash scripts/check-scope.sh docs/agents/cards/2026-11-27-agents-md-metrics.md --base HEAD` 退出码 0 + `bash scripts/triage.sh --base HEAD --card <本卡>` 的 slow 判级留痕 + `bash scripts/check-spec.sh --spec .spec/agents-md-metrics/spec.md` EXIT 0
- 受影响文件：`AGENTS.md`, `CHANGELOG-agent.md`, `STATE.md`
- 过期时间：2026-12-27
- 人签：IIEOzo 2026-11-27
