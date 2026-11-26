## Feature: 期 3 机械防线（M6 依赖白名单 + M2/M3 吞错门禁 + CI 接线）

- Problem: 期 2 收口时 `gates-map.md` 仍有三处「红线没有执行者」：① **M6 新增依赖**——`package.json` / `src-tauri/Cargo.toml` / `pnpm-lock.yaml` 改了什么没有任何机械校验，幻觉包名或偷偷升级只能靠人眼；② **M2/M3 吞错**——仓库无 eslint / clippy，`AGENTS.md` 红线「禁止吞错」是空头承诺，而源码已积累 **189 处存量吞错（TS：空 catch 66 / 只 return 10 / `.catch` 静默 111；Rust 空 arm 2；门禁同口径全量探针，见 `docs/agents/gates-map.md` §5）**（本次实测），历史债不能靠改源码清（源码不在治理任务范围）；③ **门禁自身不在 CI**——`triage-selftest.sh` 与 `check-spec.sh` 只在本地跑，公库 PR 上判级引擎回归失败、spec 未签都无人拦。可观察现象：往 `package.json` 加一个包、或在 `catch` 里只写 `return null`，CI 依旧全绿。
- Success Metrics: ① 两个新门禁的 selftest 各自输出 `PASS n / FAIL 0`（n 以脚本实测为准，不在文档写死）；② 在临时 git 仓库注入「新增依赖」「空 catch」两类坏 diff，`check-deps.mjs` 与 `check-silent-errors.mjs` 分别 **exit 1** 且证据行点名文件；③ 对当前仓库空跑两门禁均 **exit 0**（189 处存量不判红，只判新增行）；④ `agent-gates.yml` 新增 CI job 后结构自检通过（无 tab、缩进一致、job 数 3→7），既有 3 个 job 原样保留；真正 Actions 解析留待首次推送后 `workflow_dispatch` 实测。
- Acceptance Criteria: [ ] `check-deps.mjs` 对新增依赖 / 版本升级 exit 1 并逐条打印；白名单命中 exit 0；删除依赖只 WARN 不红；仅 `pnpm-lock.yaml` 或 `Cargo.lock` 变化 exit 1；`--base` 无效 exit 2；[ ] `check-silent-errors.mjs` 对新增空 catch、catch 只 `return null/undefined/;`、新增 `Err(_) => {}` exit 1 并打印 `file:line`；存量不红；`--base` 无效 exit 2；[ ] 两个 selftest 均 `PASS n / FAIL 0`，任一失败 exit 1；[ ] `agent-gates.yml` 接入 `triage-selftest`、`spec-gate`、`m6-deps`、`m2-silent-errors` 四个 job，`spec-gate` 只判本次 diff 触及的 spec（未签被触及时判红 = 设计意图）；[ ] `AGENTS.md` 补 M6 与 M2/M3 两行后仍 <150 行，M10/M11 绿；[ ] M1 `check-scope.sh` exit 0
- Non-Goals: 不碰 `src/` `src-tauri/` `tests/` `tools/` `ci.yml` `release.yml`；不新增/升级任何依赖（含 eslint、clippy、yaml 库）；不改 `docs/agents/triage-rules.md` 的 S1–S12 编号与阈值；不改任务卡 / spec 字段结构；不批量修存量吞错；不做 M1 真实 PR 接线（「任务卡从哪来」需先由人定策略）；不做 M12 金丝雀扩面（另案）
- Constraints: 吞错门禁**只判新增行**（存量冻结，避免一上线就假红逼人绕过）；依赖白名单条目必须含 `理由 + 日期`，新增条目属人批准动作；**禁止行内注释豁免 / 行级标记豁免**（可被滥用为后门）；脚本只用 bash + Node 内置模块，不装依赖；临时文件只落 `${TMPDIR:-/tmp}` 且用后即删；证据与日志不得记录 Token
- Evidence: `node --check scripts/check-deps.mjs scripts/check-silent-errors.mjs && bash -n scripts/check-deps-selftest.sh scripts/check-silent-errors-selftest.sh` 原始输出；两个 selftest 的 `PASS/FAIL` 明细与总数；临时仓库注入坏 diff 的退出码与证据行；`agent-gates.yml` 结构自检原始输出（无 tab / 缩进一致 / 7 个 job 清单）；`bash scripts/check-scope.sh docs/agents/cards/2026-11-26-phase3.md --base HEAD` EXIT 0；`wc -l AGENTS.md` <150；`bash scripts/check-doc-freshness.sh` 无失效引用；`bash scripts/triage-selftest.sh` 与 `bash scripts/check-spec.sh --spec .spec/governance-phase3/spec.md` 原始输出（后者预期唯一红灯 = 人签）；G1 `pnpm i18n:check` 与 G3 `pnpm test` 作回归基线
- 受影响文件：`AGENTS.md`, `docs/agents/INDEX.md`, `docs/agents/gates-map.md`, `CHANGELOG-agent.md`, `STATE.md`, `.github/workflows/agent-gates.yml`, `docs/agents/HANDOFF.md`, `scripts/check-deps.mjs`, `scripts/check-deps-selftest.sh`, `scripts/deps-allowlist.txt`, `scripts/check-silent-errors.mjs`, `scripts/check-silent-errors-selftest.sh`, `.spec/governance-phase3/spec.md`, `docs/agents/cards/2026-11-26-phase3.md`, `docs/agents/cards/2026-11-26-phase3-impact.md`
- 过期时间：2026-12-26
- 人签：____

---

## 附：本 spec 的刻意说明

1. **为什么是「只判新增行」而不是全量 lint**：全量扫描当前源码会一次报出 189 处存量（TS 187 + Rust 2），而红线规定源码不在治理任务范围——门禁一上线就红，唯一后果是被人加豁免绕过（手册 7.3 红灯疲劳）。只判新增行是**棘轮**：存量冻结，新增必拦。存量清理另开含源码写入范围的任务卡。
2. **为什么白名单是文件而不是注释标记**：行内标记（`// silent-ok`）等于给 Agent 一把「自己打标记就免检」的钥匙，与 `gates-map.md` §3 #8 已否掉的行级豁免同构。白名单是独立文件，改动会出现在 diff 里，人看得见。
3. **人签仍为 `____`**：slow lane 唯一常规人批准点，由人点亮；Agent 代签 = 伪造批准。
