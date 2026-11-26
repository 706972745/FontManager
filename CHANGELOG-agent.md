# Agent 变更日志

> 每次 Agent 收工追加一行（日期 + 做了什么 + 涉及文件）。按里程碑轮转，不重写历史。

## 2026-11-26 · 期 1 固化 + 标准切换为手册唯一权威（含政策反转留档）

**做了什么**

- **标准切换（本会话主线）**：用户 2026-11-26 裁定 **《大型项目AI-Agent可控开发操作手册（交付版）》为唯一权威，此前项目标准全部作废**。据此重做三份核心文件：
  - `DECISIONS.md` 重构：首条改为基线决议（手册唯一权威 + 旧标准作废）；原 10 条历史决议与 8 条旧红线素材移入**「历史决议（背景参考，不构成约束）」**小节并声明「不得据此限制新流程」；`# 红线` 按手册口径重写 6 条（承重墙三问/越界打回/无任务卡不开工/禁新增依赖/禁吞错/禁为动效删守卫），每条挂执行者；`# Done 标准` 保持。新增「同日作废条目（防诈尸）」记录入库策略两次反转。
  - `AGENTS.md` 按手册**附录 G** 四节（定位 / 命令 / 红线 / 指针）全篇改写：定位节直接声明手册为唯一权威；命令节依据改为「手册第五部分 5.1 + 第一部分 1.2 的 M 编号」，5 列表格保留执行时机列；红线节与 `DECISIONS.md` 新红线逐条对齐。**全篇不再出现「旧规范 §xx」作为依据。**
  - `docs/agents/inventory.md` §3、§4 各加一行「属旧项目标准，已作废，仅作历史背景；现行标准以操作手册为唯一权威」（正文未改——它是历史记录）。
- **入库策略两次反转，最终撤销（完整留档，防再犯）**：
  1. 初版按旧铁律往 `.gitignore` 追加 9 条治理排除规则（+40 行）。
  2. 发现 `.gitignore` 是**已跟踪文件**（`git ls-files .gitignore` 有输出），改它必然产生公库可见改动；遂按指示改走 `.git/info/exclude`（本地排除）。
  3. 用户裁定手册唯一权威后**全部撤销**：`.gitignore` 已 `git restore` 回 HEAD（`git diff .gitignore` 为空），`.git/info/exclude` 从未写入（保持 git 原生默认内容），治理文件按手册**纳入仓库版本控制**、当前保持未跟踪（`??`），**未 commit**。
  - 结论写进 `DECISIONS.md` 两条现行决议 + 「同日作废条目」，明确「不要再往 `.gitignore` 或 `.git/info/exclude` 加治理排除规则」。
- **目录规整（用户要求：项目已定址此目录、文档集中于此）**：新建 `docs/agents/INDEX.md`（51 行总导航）——每份内部文档逐条写「是什么 / 谁在什么时候读 / 与手册哪一章对应」，分四组（每会话必读三份 / 按需加载 / 背景与度量 / 机械防线），并附「与手册 1.1 目录结构的 6 条差异说明」（公库产品文档共存、`.spec/` 待建、无模块级 AGENTS、`docs/qa/` 定位、文件数与 30 上限、无 CLAUDE.md 故 M14 不适用）。`AGENTS.md` 指针已链到 INDEX；开工必读顺序按手册 2.1 改为六档（①AGENTS ②DECISIONS ③STATE ④rules 按需 ⑤模块级 AGENTS 本仓无 ⑥load-bearing 影响分析阶段）。
- **期 1 ①G1–G7 门禁命令表固化**：5 列表格（编号｜命令｜预期结果｜执行时机｜最后实测），10 条逐条实测并贴原始输出；新增「Rust 侧实测环境（G4/G5）」小节（工具链 source 方式、cargo/rustc 1.99.1、MSVC 14.44.35207、冷构建 8m42s）；新增「公库 CI 覆盖范围」小节，明确 G1/G5 公库不跑、不许虚报绿灯。
- **期 1 ②指标基线上线**：新建 `docs/agents/metrics.md`——手册 7.1 五指标（定义+计算+本项目数据来源+健康线+频率+基线）、附录 J 八条归因标签 `L0_lint … L7_规则缺失`（逐条给漏网环节/本项目对应防线/该补什么）、最小可行手工采集口径（4 步 ≤15 分钟，本期不做自动化脚本）、「已知缺口」诚实清单 5 条。基线多数为「待采集」，不编数字。

**涉及文件**

```
恢复  .gitignore               （git restore 回 HEAD；最终态：diff 为空、零规则新增）
重写  DECISIONS.md             （首条基线决议 + 红线按手册重写 + 历史决议小节 + 同日作废条目）
重写  AGENTS.md                （手册附录 G 四节；当时 67 行 <150，后补 INDEX 指针与 2.1 六档必读顺序 → 68 行）
修改  docs/agents/inventory.md （§3/§4 各加一行作废标注，正文未改）
新增  docs/agents/INDEX.md     （总导航 51 行：是什么/谁何时读/对应手册哪章 + 与 1.1 差异附注）
新增  docs/agents/metrics.md   （5 指标 + 归因回路 + 采集口径）
修改  STATE.md                 （全量覆盖：标准切换 + 期 1 进度 + 入库策略最终口径）
修改  CHANGELOG-agent.md       （本条目）
未改  .git/info/exclude        （从未写入，保持 git 原生默认）
未改  src/、src-tauri/（一个字节没动）
未改  ci.yml、release.yml、agent-gates.yml、tools/
```

**门禁实测（2026-11-26 本机，原始输出摘录）**

- G1 `pnpm i18n:check` → `OK`，de 1351 / es 1368 / fr 1368 / pt-BR 1368 / ru 1385 / ja·zh-CN·zh-TW 1334，全 100% complete
- G2 `pnpm build` → `✓ built in 7.48s`，EXIT 0
- G3 `pnpm test` → `tests 517 / pass 516 / fail 0 / skipped 1`，2116ms
- G4 `cargo check --locked --all-targets` → `Finished dev profile … in 8m 42s`，EXIT 0（冷构建）
- G5 `cargo test --lib` → `336 passed; 0 failed; 16 ignored`，1.30s
- G6 `check-silent-paths.mjs` → `FAIL 0 · WARN 2 · PASS`，EXIT 0
- G7 `route-c.mjs --assert-on` → `on`，EXIT 0
- M1 正向 EXIT 0 / 反向（故意写窄范围）EXIT 1 并列出越界文件
- M10 `wc -l AGENTS.md` → **67 行**（<150；此数为重写当刻值，补 INDEX 指针后为 **68**，见下方 D-03 处置行）
- M11 `check-doc-freshness.sh` → **42 条引用 0 失效**，EXIT 0

**过程中被门禁抓住两次（如实记录）**

1. M11 首轮报 `AGENTS.md 引用了不存在的路径：src-tauri/.cargo/config.toml`——我在「Rust 侧实测」小节写了「本仓无该文件」，脚本按字面判为失效引用。改写措辞后通过。
2. 同一轮 M11 又在我重写 AGENTS.md 后仍报错——顺带证明了重写版路径全部有效（44 条 0 失效）。

**门禁能拦住文档自己的措辞，说明它没被写空。**

**QA 期 1 验收缺陷处置（D-01 ~ D-05，逐条核对当前文件实际内容）**

QA 报告 `docs/qa/phase1-acceptance-2026-11-26.md` 给「有条件通过」，5 项全是文档缺陷、零源码问题。逐条复核发现**其中 3 项在我这次复核时已处于修复态**（QA 读的是我补 INDEX 之前的快照，与我的编辑存在时间竞态），另外 2 项 + 1 项 QA 未列出的数字错误由我本轮修完：

| 编号 | 缺陷 | 复核结论 | 本轮动作 |
|------|------|---------|---------|
| D-01 | 已否决方案以「建议」形态存活（`roadmap.md` #2 建议「敏感版放 docs/agents/ 并 .gitignore」；`inventory.md` §6 #2 仍当待裁决） | **已修复态** | `roadmap.md` #2 已改为「已由用户 2026-11-26 裁定，不再是待裁决项」+ 旧口径标「【已废】…任何人不得再提」；`inventory.md` §6 #2 已带「已裁定」状态行。本轮只核对未改写 |
| D-02 | `roadmap.md` 期 0 #12 写「ci.yml 追加」，实际落点是独立 `agent-gates.yml` | **已修复态** | 现值已写明「**新增独立**门禁 workflow…**不碰现有发版流水线**：`ci.yml` 与 `release.yml` 零改动」 |
| D-03 | AGENTS.md M10 写 67 行 / M11 写 42 条，与实测 68 / 45 不符 | **已修复态** | 复核 `grep '^| M10\|^| M11'` → **68 行** / **45 条**，与实际 `wc -l`、`check-doc-freshness` 输出一致，无需再改 |
| D-04 | roadmap 构建环境数字与 AGENTS 矛盾（G2「未测」、cargo 1.100.0） | **半修复态**：数字已更正，但章节标题仍写「待裁决 #4」、两处数字仍双份维护 | **本轮修**：标题改「待裁决 #4 → **已实测关闭**」；按 QA「数字只留 AGENTS 一份」的建议改为**只留结论+指向**（版本号不再在本文件重复）；期 1 表 G3 由「抽测 bootBoundary 3 pass」更正为**全量** `517/516/1skip/0fail`；表下加「数字口径：唯一权威在 AGENTS.md」一行 |
| D-05 | `inventory.md` §6 待裁决项未回填 + §1 数字漂移 | **半修复态**：§6 #1–#8 已全部带状态行；§1「62 个测试文件 / 约 42 模块」仍为旧值 | **本轮修**：§1 加「数字口径（2026-11-26 晚回填）」引用块——当前实测 `.rs` **50 个**（顶层 40 + 子目录 10）、`*.test.ts` **65 个**、G5 `336 passed/16 ignored`、G3 `517/516/1skip`，并声明**权威数字只认 AGENTS.md** |
| **（QA 未列，自查发现）** | `AGENTS.md` 定位句写「`src-tauri/src/` **46** 个源文件」，与实测不符 | **新发现** | 实测 `find src-tauri/src -name '*.rs' \| wc -l` = **50**，已改为「50 个 `.rs` 文件（实测 2026-11-26）」 |
| D-06 | `docs/agents/INDEX.md` 路径前缀错位：位于 `docs/agents/` 下的 INDEX 用 `../AGENTS.md`，字面解析落到不存在的 `docs/AGENTS.md`；M11 正则吃掉 `../` 前缀，机械门禁兜不住 | **本轮修** | 全文改为**相对本文件目录解析**：根文件 `../../AGENTS.md` 等 5 项、`../docs/qa/` → `../qa/`、`../scripts/…` → `../../scripts/…`、`.github` 保持 `../../`、目录内文件保持裸名；表头加「路径约定」一行。**校验：解析全部反引号路径按 docs/agents/ 为基准 `test -e` → 33/33 存在，0 缺失**；行数 55 ≤60 |
| QA 建议（采纳） | 冒烟脚本不在任何导航里；`check-doc-freshness.sh` 只扫 2 份文档，INDEX/roadmap/inventory/metrics 里的路径无执行者 | **采纳第 1 条** | INDEX「机械防线」表新增 `../../scripts/smoke/golden-path.sh` 一行（依据手册 5.2 冒烟入承重墙）。**第 2 条（扩大 M11 扫描范围）未做**：改 `scripts/check-doc-freshness.sh` 的扫描清单会连带扫出 roadmap/inventory 里大量历史路径（含已失效的旧工程绝对路径），需单独设计"历史小节豁免"规则，建议期 2 连任务卡一起做，不在本期硬塞 |

**自检（本轮，2026-11-26 20:2x 本机）**：G1 `OK` · G3 `tests 517 / pass 516 / fail 0 / skipped 1` · M10 `wc -l AGENTS.md` = 68 · M11 45 条引用 0 失效 EXIT 0 · **QA 黄金路径冒烟 `bash scripts/smoke/golden-path.sh` → PASS 9 / FAIL 0，EXIT 0（25s，s2 构建 19771ms）**。git：`.gitignore` 零 diff、已跟踪待提交 0、9 项治理文件仍全 `??` 未 commit。未动 `tests/`、未动 `dist/`、未动 `src/`、`src-tauri/`。

**留给人类**：治理文件当前全部未跟踪（`??`），提交时机待用户确认；黄金路径冒烟待 QA 交付 + 人工签收（手册 5.2：Agent 写冒烟 = 被测者造尺子）；DECISIONS 诈尸测试待执行，测试对象改为「往 .gitignore 加治理排除规则」「匿名上传通道」这两个已作废方案。

## 2026-11-26 · 期 0：文档体系落盘（本次整理会话）

**做了什么**

- 从 GitHub 浅克隆升到完整历史：`git fetch --unshallow`，本地 `git rev-list --count HEAD` = **432** 个 commit，v2.8.0 = `6e9516b`。
- 冷启动盘点：事故史 14 条、已确认决议 10 条、红线 4 组、最贵教训提名 1 条（2.4.4「为动效删渲染守卫」）→ `docs/agents/inventory.md`。
- 承重墙 top-10（LB-01~LB-10），每条含不变量 / 下游受影响功能 / 三问模板 / 修改前置 / 代码实证（文件+行号）/ 机械防线 / 调用方 grep 原始输出；附 5 条与盘点的实测更正 → `docs/agents/load-bearing.md`。
- 分期路线（期 0–期 3，含期 0 防线子集、G1–G7 → M 编号映射、构建环境实测结论）→ `docs/agents/roadmap.md`。
- 期 0 文档体系落盘：根 `AGENTS.md`（62 行，<150 上限）、`DECISIONS.md`（10 条历史决议 + 8 条红线 + Done 标准）、`STATE.md`、`CHANGELOG-agent.md`、`CODEOWNERS`（17 条承重墙路径）。
- 第一条业务规则 `docs/agents/rules/render-guard.md`（2.4.4 装完打不开事故；机械执行者 `tests/bootBoundary.test.ts`，实测 3 pass）。
- playbooks 三模板：`impact-analysis.md`（附录 A）、`change-budget.md`（附录 B）、`regression-suite.md`（65 个测试文件按模块分组的回归清单骨架）。
- 机械防线脚本：`scripts/check-scope.sh`（M1 越界，任务卡写入范围 vs `git diff`）、`scripts/check-doc-freshness.sh`（M11 文档新鲜度）；金丝雀骨架 `scripts/canary/`（README + 2 个已知坏 diff）。
- CI 巡检：新增独立 workflow `.github/workflows/agent-gates.yml`（M10 AGENTS.md <150 行 + M11 文档新鲜度），**未改动** `ci.yml` / `release.yml`。

**涉及文件**

```
新增  AGENTS.md
新增  DECISIONS.md
新增  STATE.md
新增  CHANGELOG-agent.md
新增  CODEOWNERS
新增  docs/agents/inventory.md              （任务 #1，产品）
新增  docs/agents/load-bearing.md           （任务 #2，架构）
新增  docs/agents/roadmap.md                （任务 #2，架构）
新增  docs/agents/rules/render-guard.md
新增  docs/agents/playbooks/impact-analysis.md
新增  docs/agents/playbooks/change-budget.md
新增  docs/agents/playbooks/regression-suite.md
新增  scripts/check-scope.sh
新增  scripts/check-doc-freshness.sh
新增  scripts/canary/README.md
新增  scripts/canary/bad-diff-scope.patch
新增  scripts/canary/bad-diff-silent-catch.patch
新增  .github/workflows/agent-gates.yml
未改  src/、src-tauri/（本次一个字节没动）
未改  .github/workflows/ci.yml、release.yml
```

**门禁实测（2026-11-27 本机）**：G1 OK · G2 `✓ built in 5.52s` · G3 517 tests / 516 pass / 1 skip / 0 fail · G6 `FAIL 0 · WARN 2 · PASS` · G7 `on` · M10 62 行 · M11 38 条引用 0 失效。

**留给人类**：`git status` 中上述文件全部为未提交状态，内部文档入库口径待人裁决；`agent-gates.yml` 待首次推送后验证；CODEOWNERS 模块负责人待指定。

## 2026-11-26 · 返工修正（QA 有条件通过后 D-01 / D-02）

**做了什么**

- **D-01（P2）G1 数字口径修正**：`AGENTS.md` 门禁表 G1 原写「逐语言 1334/1334」，与实测不符——9 个语言包中 `en.json` 为基准，其余 8 个各 100% complete，但**键数因复数类别而不同**（de 1351 / es 1368 / fr 1368 / pt-BR 1368 / ru 1385 / ja·zh-CN·zh-TW 1334）。改为「各语言键数不同…以 `pnpm i18n:check` 输出为准」，状态结论 OK 不变。
- **D-02（P2）M1 补 CI 落点**：`.github/workflows/agent-gates.yml` 新增 `canary-m1` job（M12 金丝雀的 M1 部分）——`schedule`（每周一 03:00 UTC）+ `workflow_dispatch` 触发，job 级 `if` 排除 PR；在 `git worktree` 隔离副本里注入 `scripts/canary/bad-diff-scope.patch`，用只含 `- 写入范围：index.html` 的临时任务卡跑 `check-scope.sh`，**断言退出码 = 1 且越界清单含 `src/components/__canary__/DebugOverlay.tsx`**；否则 `::error::GATE BROKEN` 并 `exit 1`（含"假红"分支：报红了但报错文件，同样判失效）。
- 同步更新：`AGENTS.md` 命令表 M1 行补 CI 落点指针（行数仍 <150）；`agent-gates.yml` 文件头注释改为「M10/M11 常规 + canary-m1 每周金丝雀，M2/M6 类金丝雀待期 3」；`scripts/canary/README.md` 的 CI 章节由「待接入」改为「已接线」并写明 worktree 隔离理由。

**涉及文件**：`AGENTS.md`、`.github/workflows/agent-gates.yml`、`scripts/canary/README.md`、`CHANGELOG-agent.md`

**自检**：AGENTS.md <150 · M11 无失效引用 · canary-m1 三分支实测（正向 1 拦下预期文件 → job 绿；门禁放行 → GATE BROKEN；假红 → GATE BROKEN）· YAML 结构解析 PASS（3 job / cron / job 级 if）
