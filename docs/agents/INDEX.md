# docs/agents/INDEX —— 内部文档导航（一页）

> 项目已定址本目录，文档集中于此。**标准依据：《大型项目AI-Agent可控开发操作手册（交付版）》为唯一权威**（2026-11-26 用户裁定，见 `../../DECISIONS.md` 首条）。
> 本页只回答三件事：这文件是什么、谁在什么时候读、对应手册哪一章。新增/删除文档时**必须同步改本页**（`../../scripts/check-doc-freshness.sh` 兜路径，兜不住语义）。
> **路径约定**：本页所有反引号路径一律**相对本文件所在目录（docs/agents/）解析**——同目录文件直接写文件名，跨目录用 `../` 或 `../../`，禁止裸写仓库根名。

## 每会话必读三份（手册 2.1 ①②③，顺序固定）

| 文件 | 是什么 | 谁 / 何时读 | 手册对应 |
|------|--------|------------|---------|
| `../../AGENTS.md`（仓库根） | 定位 / 命令 / 红线 / 指针，<150 行 | 每个新会话第一步，自动必读 | 附录 G 模板 + 2.1 ① |
| `../../DECISIONS.md` | 现行决议（倒序）+ 红线 + Done 标准；文末「历史决议」仅作背景 | 每会话第二步；**接任何"能不能这么做"的问题前先查这里**（防诈尸） | 附录 H + 2.1 ② |
| `../../STATE.md` | 当前任务目标 / 约束 / 已做决策 / 下一步（草稿纸，任务结束即覆盖） | 每会话第三步；任务交接的唯一正本（聊天记录不算） | 附录 F + 2.1 ③ + 第六部分 4 |

## 按需加载（手册 2.1 ④⑤⑥）

| 文件 | 是什么 | 谁 / 何时读 | 手册对应 |
|------|--------|------------|---------|
| `rules/render-guard.md` | 业务规则 1 条：render 异常不许白屏、守卫不许为动效删 | 任务卡指定域时（改渲染/启动链/动效） | 2.2 规则格式 + 附录 C |
| `rules/github-upload.md` | GitHub 上传规则：公开仓只放源码+说明（白名单/黑名单）、治理体系只进私有仓、发版前版本号六处校验 | **任何 `git push` 之前必读**；发版前再读 §6 | 2.2 + 第〇部分 #12 |
| `load-bearing.md` | 承重墙 LB-01~LB-10：文件+不变量+下游功能+grep 证据 | **影响分析阶段必读**；改这些路径前过三问 | 2.3 承重墙格式 |
| `playbooks/impact-analysis.md` | 影响分析三问模板（slow lane ②） | 命中承重墙时，Agent 起草、人审 | 附录 A |
| `playbooks/change-budget.md` | 变更预算模板（一次任务允许改多少） | 排期与判定是否拆任务时 | 附录 B |
| `playbooks/regression-suite.md` | 回归清单骨架（65 个测试文件按模块分组） | 影响分析收尾、列回归项时 | 5.2 测试建设节奏 |
| `triage-rules.md` | 判级规则 S1–S12（**唯一权威副本**；版本号以 `triage-rules.md` 首行为准，别处不维护副本）+ §5 正反例表 + §6 承重墙路径表 | **写任务卡之前必读**；`../../scripts/triage.sh` 按编号实现，不许增删规则 | 3.2（M15，必须是代码） |
| `cards/` | **已启用**任务卡实例目录（`cards/TEMPLATE.md` + `YYYY-MM-DD-<任务>.md`），含附录 A 影响分析实例 | 每个任务开工：复制模板 → 写预算 → 收工跑 `../../scripts/check-scope.sh` | 附录 A + 附录 B + 第四部分 ③ |
| `../../.spec/` | 一功能一份 spec（`../../.spec/TEMPLATE.md` + `<feature-kebab>/spec.md`），`../../scripts/check-spec.sh` 机械判定 | slow lane ①；人签前**唯一**能提前声明"会碰哪些承重墙"的载体 | 1.1 + 第四部分 ① + 附录 E |

## 背景与度量（非每会话必读）

| 文件 | 是什么 | 谁 / 何时读 | 手册对应 |
|------|--------|------------|---------|
| `inventory.md` | 冷启动盘点：事故史 14 条 / 决议 10 条 / 红线素材；§3 §4 已标"作废，仅历史背景" | 做影响分析、写规则、判需求等级时当素材查 | 2.4 冷启动盘点 |
| `roadmap.md` | 期 0–期 3 分期路线、验收指标、放弃/回退信号、构建环境结论 | 排期、判断"这一步该不该现在做" | 第九部分 |
| `metrics.md` | 5 结果指标 + 8 条归因标签 L0–L7 + 最小可行采集口径 + 判级分布口径 | 每周看板（周一 15 分钟）、季度归因复盘 | 7.1 + 附录 J + 8.3 |
| `gates-map.md` | G1–G7 与 M1–M15 的映射矩阵：每条防线的执行位置、覆盖状态（🟢/🟡/🔴）、补齐期次 | 排期补门禁、问"这条防线到底谁在执行"时 | 1.2 + 3.2 + 5.1 + 第九部分 |
| `../../CHANGELOG-agent.md` | Agent 变更日志，每次收工追加，按里程碑轮转 | 查"上次改了什么/为什么反转"；**返工率与越界率的分子来源** | 1.1 + 8.3 轮转 |
| `../../CODEOWNERS` | 承重墙路径 → owner 必审 | GitHub review 时自动；改承重墙前确认 owner | 第〇部分 #6 + 2.3 |
| `../qa/` | QA 验收报告（结论 + D-xx 问题编号 + 自检原始输出） | 验收签收时；返工率与逃逸 bug 率的数据来源 | 第四部分 七步（验收） |

## 机械防线（本地执行；公库无对应 job）

| 文件 | 是什么 | 谁 / 何时读 | 手册对应 |
|------|--------|------------|---------|
| `../../scripts/check-scope.sh` | M1 越界：diff 文件清单 vs 任务卡「写入范围」 | 每个任务收工前必跑 | M1 + 5.1 |
| `../../scripts/triage.sh` | M15 判级引擎：按 `triage-rules.md` S1–S12 输出一行判级结论（0=fast / 1=slow / 2=用法错） | 写任务卡**之前**跑，判级行原样贴进「通道」字段 | 3.2（M15） |
| `../../scripts/triage-selftest.sh` | M15 自测：临时 git 仓构造 S1–S12 正反例，断言退出码与证据行 | 改 `../../scripts/triage.sh` 或 `triage-rules.md` 之后立即跑；收工前必跑 | 3.2 末段（判级必须可测试） |
| `../../scripts/check-spec.sh` | spec 门禁：9 字段齐全 / 未过期 / 人签有效 / 承重墙对账（5 条全过才 0） | slow lane ① 收工前；改任何 spec 后 | 第四部分 ① + 附录 E |
| `../../scripts/check-deps.mjs` | M6 依赖白名单：新增/升级依赖、锁文件漂移；白名单 `../../scripts/deps-allowlist.txt` | 改 `package.json` / `Cargo.toml` / 锁文件前后必跑；CI job `m6-deps` | M6 + 1.2 |
| `../../scripts/check-deps-selftest.sh` | M6 自测：临时 git 仓正反例 | 改 `../../scripts/check-deps.mjs` 或白名单格式后 | M6 |
| `../../scripts/check-silent-errors.mjs` | M2/M3 吞错门禁：**只判新增行**的空 catch / catch 只 return null / Rust 空 arm | 改源码前后必跑；CI job `m2-silent-errors` | M2/M3 |
| `../../scripts/check-silent-errors-selftest.sh` | M2/M3 自测：临时 git 仓正反例 | 改 `../../scripts/check-silent-errors.mjs` 后 | M2/M3 |
| `../../scripts/check-doc-freshness.sh` | M11 文档新鲜度：文档引用的仓库路径是否还存在 | 改任何规则/文档后跑；收工前必跑 | M11 |
| `../../scripts/canary/` | M12 金丝雀：注入已知坏 diff 验证门禁还能拦 | 每周一次；门禁改动后立即 | M12 + 7.2 |
| `../../scripts/smoke/golden-path.sh` | 黄金路径冒烟：构建产出 → 启动兜底 → 核心单测 → i18n → 三道路径安全闸；任一项 FAIL 即红 | 发版前必跑；改动涉及启动链 / 状态机 / 套字链时 | 5.2（冒烟入承重墙，人签） |
| `../../.github/workflows/agent-gates.yml` | 上述巡检的 workflow 副本（本地校验用） | 首次推送前验证 YAML；与 scripts 保持同步 | 1.1 + 第〇部分 #12 |

## 附注：与手册 1.1 目录结构的差异（均为现状说明，不是偏离）

1. 本目录上一级 docs/ 下同时存在**公库产品文档** `../PLUGINS.md`、`../TRANSLATING.md`、`../多软件共用插件库.md` —— 手册 1.1 只画 Agent 记忆骨架，不排斥产品文档，属正常共存。
2. 手册 1.1 的 `../../.spec/`（每功能一份 spec）本仓**已建**（期 2 / 期 3）：`../../.spec/TEMPLATE.md` + `../../.spec/README.md` + `../../.spec/governance-phase2/spec.md` + `../../.spec/governance-phase3/spec.md`，机械判定在 `../../scripts/check-spec.sh`。
3. 手册 2.1 ⑤「模块级 AGENTS.md」本仓**无**：单仓单应用，无子项目就近规则；如未来出现子包需另议。
4. 手册 1.1 未画 QA 报告目录：本仓把它们放在 `../qa/`，与 docs/agents/ 平级（QA 报告不是 Agent 记忆，是验收证据）。
5. 数量：本目录现 **18 个 .md**（顶层 7：INDEX / inventory / load-bearing / metrics / roadmap / triage-rules / gates-map；rules×2：render-guard / github-upload、playbooks×3、cards×6：phase2 / phase2-impact / phase3 / phase3-impact / scroll-jitter / TEMPLATE），手册 1.1 上限 30 个，余量充足；过期即删、不归档。（2026-11-27 实测 `find docs/agents -name "*.md" | wc -l` = **18**；此前写「17 个 / cards×5」是新增 `cards/2026-11-27-scroll-jitter.md` 前的口径，再往前的「16 个 / rules×1」「14 个 / cards×3」分别是新增 `github-upload.md`、存量漂移造成的旧值，一并记在此处。）
6. 入口唯一性：本仓**无** CLAUDE.md / .cursorrules（实测），故手册 2.5 单源投影与 M14 漂移检查当前不适用。
7. **`../../scripts/` 与 `../../tools/` 是两套不同用途的脚本目录**，别混：`../../scripts/` = 本体系新增的**治理门禁**（`../../scripts/check-scope.sh` / `../../scripts/check-doc-freshness.sh` / `../../scripts/canary/`，对应手册 1.1 的 scripts/）；`../../tools/` = 产品**自有**的构建与检查脚本（`../../tools/check-silent-paths.mjs`（G6）/ `../../tools/route-c.mjs`（G7）/ `../../tools/check-panel-i18n.mjs` / `../../tools/build-workshop-panel.mjs` / `../../tools/nsis-fork-audit.js` / `../../tools/make-icons.py`），属源码区、手册 1.1 未提及。门禁命令表里 G6 与 G7 调的是 tools/，M1 与 M11 调的是 scripts/。
8. 手册 1.1 的 docs/agents/ 图里没有 `INDEX.md` / `metrics.md`：前者是本仓的导航补充（数量增长后的定位成本），后者对应手册第七部分 7.1 与附录 J 的落地要求。
