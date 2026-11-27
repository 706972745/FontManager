## Feature: AGENTS.md 门禁表 G3 行实测数字对齐（测试文件数与用例数）

- Problem: `AGENTS.md` 门禁表 G3 行的命令描述写「`65 个文件`」，末格「最后实测」写 `tests 517 / pass 516`；本机实测为 **67 个测试文件**、`tests 529 / pass 528 / fail 0 / skipped 1`。上一张治理卡（`2026-11-27-agents-md-metrics`）只修了 M10 / M11，按该卡 Non-Goals「不得顺手修正其他过期数字」把 G3 行记为待办（卡 §7.3）。现状后果：G3 的「测试数不得较上次下降（手册 M7 单调性）」是全仓唯一防止「删测试换绿灯」的机械约束，基线数字失真会让单调性判断失去参照。
- Success Metrics: G3 行「文件数」== `find tests -name "*.test.ts" | wc -l` 的真实输出；「最后实测」的 `tests` / `pass` / `skipped` 三个数 == 当次 `pnpm test` 输出的对应行，逐字相等（67 文件、529 / 528 / 1）。
- Acceptance Criteria: [ ] G3 行命令描述里的 `65 个文件` 改为 `67 个文件`，与 `find tests -name "*.test.ts" | wc -l` 一致；[ ] G3 行末格 `tests 517 / pass 516` 改为 `tests 529 / pass 528`，`skipped 1` / `fail 0` 保持（当次输出核对）；[ ] 同格末尾耗时按当次实测更新，不保留过期秒数；[ ] **unhappy path**：若复核当次 `pnpm test` 的用例总数与写入值不符（期间又有人加/删测试），以当次真实输出为准重写，**不允许为了让数字对上而去改测试或改预期「不得下降」的口径**；[ ] 除 G3 行外 `AGENTS.md` 其他字节不动（M7 单调性要求、CI 时机列、其他门禁行一字不改）
- Non-Goals: 不改任何门禁脚本或阈值、不改判级规则、不新增/删除测试、不动 G1 / G2 / G4–G7 / M 系列其他行、不动 `docs/agents/load-bearing.md`、不整理 `AGENTS.md` 其他段落、不加依赖、不改版本号
- Constraints: 只允许改 G3 行的文件数与三个计数；G2 行的 `built in …s` 属每次构建都会变的时长记录，不在本卡范围；改动前后各跑一次 `pnpm test` 与文件计数留证；不得为凑数字而改动测试文件
- Evidence: `find tests -name "*.test.ts" | wc -l` 原始输出（期望 67）+ `pnpm test` 原始输出（期望 `tests 529 / pass 528 / fail 0 / skipped 1`）+ `bash scripts/check-scope.sh docs/agents/cards/2026-11-27-agents-md-g3-metrics.md --base HEAD` 退出码 0 + `bash scripts/triage.sh --base HEAD --card <本卡>` 的 `S12` 判级留痕 + `bash scripts/check-spec.sh --spec .spec/agents-md-g3-metrics/spec.md` EXIT 0
- 受影响文件：`AGENTS.md`, `CHANGELOG-agent.md`, `STATE.md`
- 过期时间：2026-12-27
- 人签：IIEOzo 2026-11-27
