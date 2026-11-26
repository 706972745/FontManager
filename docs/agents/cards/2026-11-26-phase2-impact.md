## 影响分析：期 2 治理自检闭环（spec 门禁 + 任务卡载体 + 判级引擎）

> 手册附录 A（slow lane ②）。本任务**无源码改动**，`### 公共方法调用方` 一节按主理人裁定改写为
> **「引用点 grep 证据（文档类任务等价物）」**：文档/脚本没有被 import 的调用方，它的「调用方」是引用它的门禁、导航与流程。
> 起草：工程师（寇豆码）。人审：见文末。核对日期：2026-11-26，基线 commit `3b2c3a9`（本地 ahead 2，未推送）。

### 直接影响

- 新增 4 件：`scripts/triage.sh`、`scripts/triage-selftest.sh`、`.spec/governance-phase2/spec.md`、`docs/agents/cards/2026-11-26-phase2-impact.md`（本文件）
- 修改 5 件：`AGENTS.md`（命令表 +2 行、指针 +2 条）、`docs/agents/INDEX.md`（+4 条、修 2 条失效描述）、`STATE.md`（全量覆盖）、`CHANGELOG-agent.md`（追加期 2 小节 + 返工小节）、`docs/agents/metrics.md`（+1 采集口径小节）
- 第一轮已落盘、本轮只微调：`.spec/TEMPLATE.md`、`.spec/README.md`、`scripts/check-spec.sh`、`docs/agents/cards/TEMPLATE.md`、`docs/agents/cards/2026-11-26-phase2.md`
- 预计规模：12 文件 / >700 行（**实测落盘后：16 文件 / 1831 行**，触发 S7；**期 2 返工+收尾后：18 文件 / 2546 行**；无 `src/`、`src-tauri/`、`tests/`、`tools/` 改动）
  - **行数口径**（与 `scripts/triage.sh` 的 S7 算法**完全一致**，换算法必然对不上）：行数 = `git diff --numstat HEAD` 的 Σ(增+删) + 每个未跟踪文件的全文行数；文件数 = 唯一路径数 + 未跟踪文件数（`git ls-files --others --exclude-standard`）。拆开看：**实施改动 2145 行 + QA 验收报告 401 行 = 2546 行** —— 报哪个数都必须带口径。

### 间接影响

- **`AGENTS.md` 是全体系唯一入口**（每会话第一步必读）。改它 = 改所有未来会话的行为起点：命令表加 M15/check-spec 两行后，若与脚本实际输出不符，后续每个会话都会照着错命令跑（期 1 已发生过同类事故：M10 写 67 行、实测 68；M11 写 42 条、实测 45，见 `CHANGELOG-agent.md` D-03）。**故本轮两行数字全部取自实测输出，不写预计值。**
- **`docs/agents/triage-rules.md` 是判级唯一权威**，`scripts/triage.sh` 只按编号实现。二者一旦漂移，后果是「机器判级绕过人手写的规则」或反之。防线：脚本内**不硬编码规则语义**，规则版本号从规则文件读取（`rules=<version>`），selftest 逐条正反例对齐 §5。
- **`docs/agents/INDEX.md` 是导航单源**（手册 2.1 之外的补充）。新增 4 条后必须同步「文件数」与「与手册 1.1 差异」两处旧描述（原写「`.spec/` 本仓尚无」「9 个 .md」），否则 INDEX 自己先腐化。
- **`STATE.md` 是任务交接正本**：全量覆盖意味着上一轮的交接信息消失，属手册附录 F 的刻意设计（草稿纸不累积），但要求本轮把「谁在等谁」写全（QA 验收 + 人签 + 双人批准）。
- 不受影响：`src/`、`src-tauri/`、`tests/`、`tools/`、`ci.yml`、`release.yml`、`agent-gates.yml`、`load-bearing.md`、`CODEOWNERS`、`DECISIONS.md`、`docs/agents/triage-rules.md`、`docs/agents/gates-map.md`（后四者为他人/human 持有）。

### 引用点 grep 证据（文档类任务等价物，替代「公共方法调用方」）

原始命令与输出（已剔除 `node_modules/`、`dist/`；`<FILES>` = `git ls-files` ∪ 未跟踪，限 `.md/.sh/.yml/.json/.mjs`）：

```bash
$ grep -n "AGENTS\.md" <FILES> | head -12
.github/workflows/agent-gates.yml:34:      - "AGENTS.md"
.github/workflows/agent-gates.yml:51:    name: M10 AGENTS.md < 150 行
.github/workflows/agent-gates.yml:61:          LINES=$(wc -l < AGENTS.md | tr -d ' ')
AGENTS.md:35:| M10 | `wc -l AGENTS.md` | < 150 行 | 本地仅 · 本地巡检 | 68 行 |
AGENTS.md:59:- 每会话开工必读（顺序固定，手册 2.1）：① 本文件 → ② `DECISIONS.md` → ③ `STATE.md` …
CHANGELOG-agent.md:27:重写  AGENTS.md                （手册附录 G 四节；当时 67 行 <150 …）
```
→ **改 `AGENTS.md` 会同时影响 3 个引用方**：`agent-gates.yml` 的 `m10-agents-md-budget` job（有 `paths:` 过滤，见第 34 行）、`CHANGELOG-agent.md` 的历史记录（不改，只追加）、以及每个会话的必读顺序（第 59 行）。**结论：改动必须保持 <150 行，且不得改变 6 档必读顺序的语义。**

```bash
$ grep -n "triage-rules" <FILES>
docs/agents/cards/2026-11-26-phase2.md:8/21/28  （判级依据与 owner 声明）
docs/agents/cards/TEMPLATE.md:12              （通道判级依据指向规则表）
docs/agents/gates-map.md:31/40               （M6 缺口由 S4 顶住；M15 = 规则表 + triage.sh）
docs/agents/triage-rules.md:39               （S12 自身在治理文件清单内）
scripts/triage-selftest.sh:8/362/368         （用例照 §5；失败时禁止改规则表迁就脚本）
scripts/triage.sh:6/34/69/228/510            （唯一权威声明 / 版本单源 / §6 条目自检 / S12 路径）
```
→ **新增 `scripts/triage.sh` 后有 6 个引用方**，其中 3 个是机械的（selftest 断言、版本号读取、§6 条目数自检）。**结论：规则文件任何增删必须同时动 §5 与版本号，否则 selftest 与版本留痕立刻失真（规则文件 §4 已固定三步流程）。**

```bash
$ grep -n "agents/cards" <FILES>
docs/agents/cards/2026-11-26-phase2.md:9/12/27  （写入范围 / 证据要求 / 目录写法说明）
docs/agents/cards/TEMPLATE.md:32                （自检命令示例）
```
→ 目录本轮首次出现，尚无外部引用方；**`AGENTS.md` 指针节新增 `docs/agents/cards/` 后即为第 3 个引用方**（本轮同步完成）。

```bash
$ grep -n "\.spec/" <FILES>
docs/agents/INDEX.md:49:2. 手册 1.1 的 .spec/（每功能一份 spec）本仓**尚无**，期 2 spec 门禁上线时建。
.spec/README.md / .spec/TEMPLATE.md           （本轮第一轮产出，互相引用）
docs/agents/gates-map.md:42                   （spec 门禁不是 M 编号，属人批准点）
scripts/check-spec.sh:12                      （用法示例）
```
→ **`INDEX.md:49` 本轮落地后即成失效陈述**（`.spec/` 已存在），必须在同一轮改掉；这也是「文档类任务」最容易漏的引用点：**没有编译器会报错，只有 M11 会**（M11 当前只巡检 `AGENTS.md` 与 `rules/*.md`，兜不住 INDEX —— 已在下方回归项里如实标注为缺口）。

### 权限与数据隔离风险

- 无权限点、无数据隔离边界、无数据迁移改动：不碰 `PERMS` / `DANGEROUS_PERMS` / `state.json` / `ZFM_DATA_DIR` / 安装器 / 发版链。
- **发现一处规则自身缺陷（如实上报，不在本轮私自放宽）**：S6（权限/迁移）与 S9（运行数据）是「全 diff 内容正则，任意文件」。`docs/agents/triage-rules.md` §2 的表**本身写着这些字面量**（`PERMS`、`state.json`…），因此**任何对本规则文件的编辑都会自命中 S6/S9**。实测判级输出确实带上了 `S6 权限/迁移 triage-rules.md:33`、`S9 运行数据 triage-rules.md:36`。这不是本任务的越权，是**规则口径问题**：修它必须走 `triage-rules.md` §4 三步（改规则 + 补正反例 + 升版本号），owner 是架构师，工程师无权自行加路径白名单。**风险后果**：若不修，未来每次改规则表都会被自家引擎判成「碰权限/运行数据」，S6/S9 的告警可信度会被稀释（报警疲劳，手册 7.3）。
- 判级引擎自身的安全性：只读 git 数据 + 只读工作区文件，不写仓库；临时文件落 `${TMPDIR:-/tmp}` 且 `trap ... EXIT` 清理；不 eval 任何 diff 内容（避免 diff 注入执行）。

### 回归测试项（每项必须挂 CI job 或选择器，挂不上=无效项）

- [ ] `scripts/triage-selftest.sh`（覆盖 S1–S12 正反例 + S6-b/S9-b/S9-c + 删除/重命名 + 边界，**数量以脚本实测输出为准，不在此写死例数**）→ **本轮无 CI job**（`agent-gates.yml` 本轮不许动），登记为「本地必跑」并写进 `AGENTS.md` 命令表 M15 行；期 3 接入 CI
- [ ] `scripts/check-spec.sh` 四态（1/1/0/1）→ 同上，本地必跑；期 3 接入 CI
- [ ] M1 `scripts/check-scope.sh` → 本地必跑（`agent-gates.yml` 已有 `canary-m1` 金丝雀兜门禁自身）
- [ ] M10 `wc -l AGENTS.md` <150 → CI job `m10-agents-md-budget`（`paths: AGENTS.md`）
- [ ] M11 `scripts/check-doc-freshness.sh` → CI job（`agent-gates.yml` 常规巡检）；**已知缺口：M11 不扫 `docs/agents/INDEX.md`，INDEX 的路径正确性靠人工 `test -e` 逐条验（本轮已做）**
- [ ] G1 `pnpm i18n:check` / G3 `pnpm test` → 无源码改动，作「没碰坏别的」的回归基线（G3 挂在 `ci.yml`）
- [ ] 黄金路径冒烟 `scripts/smoke/golden-path.sh` → 本轮不涉及启动链/状态机，**不跑**（如实标注，不虚报）

人审（只勾选清单无误报/漏报）：____
