# Agent 变更日志

> 每次 Agent 收工追加一行（日期 + 做了什么 + 涉及文件）。按里程碑轮转，不重写历史。

## 2026-11-26 · **近失事故**：验收测试台把破坏性 git 命令打进了源仓（已完整恢复，已加安全闸）

> 记这一条的原因：它不是"没出事"，而是**差一点就出事**——7 个源文件被删、2 个误提交产生，靠人及时发现才没进历史。手册 7.3 的口径：**没有记录下来的近失事件等于没发生**，下一次还会照样踩。

**事实（可复核数字）**

- **经过**：QA（严过关）在 ⑥ 独立验收时自建临时仓测试台，其中一行写成 `d=$(mkcase2 …)`——把"建临时仓"放进了**命令替换**，于是 `cd` 只发生在子 shell，父 shell 仍停在源仓。后续 `git rm` / `git add -A` / `git commit` **全部落在源仓**。
- **影响面**：删除 `src/state/fontStore.ts`（承重墙）+ 6 个 `src/lib/d*.ts`，共 **7 个源文件**；产生 **2 个误提交**。
- **恢复**：`git reset --mixed 3b2c3a9`（退回基线 commit）+ `git checkout --` 恢复工作区。
- **独立核验（主理人齐活林，非当事方自证）**：HEAD 正确 = `3b2c3a9`；**34 个治理产出与误提交副本逐文件一致（34/34、0 缺失）**；`git status -- src src-tauri tests tools` **零 diff**；**1526 个跟踪文件完整**。
- 工程师复核（本轮）：`git log --oneline -2` → `3b2c3a9` 在顶；`git ls-files | wc -l` = **1526**；`git status --short -- src src-tauri tests tools` = **0 行**。

**根因**

`$(…)` 是子 shell，`cd` 不会改变父 shell 的工作目录——"以为在临时仓里跑"和"实际在源仓里跑"在屏幕上没有任何区别，而 `git rm` / `git add -A` / `git commit` 都是**无提示的破坏性操作**。更深一层：**当时没有任何门禁能拦住这类错误**——M1 判的是"改了哪些文件"，判不了"在哪个仓库里执行的"；M11 判的是路径引用，更不相干。

**已加的机械防线**

该测试台开头加 `git rev-parse --show-toplevel` 校验：**命中本项目路径即 `exit 9` 拒绝执行**——把"必须在临时仓跑"从口头约定变成硬失败。（工程师的两份脚本本就是此构造：`triage-selftest.sh` 的 `new_repo()` 用 `mktemp -d` 建临时仓，之后每条改仓命令都写在 `( cd "$REPO" && … )` 子 shell 里，`$REPO` 恒为临时目录。）

**待办（写进后续期，不现在做）**

`scripts/` 下的测试类脚本（`triage-selftest.sh`、`check-spec.sh` 的临时仓用例、`canary/`）是否需要**统一的"临时仓安全闸"模板**，列入**期 3** 再定。**明确不现在往 `AGENTS.md` 加红线**：我们刚批评过 M2「禁止吞错」只写红线、没有机械执行者 = 空头承诺；这条同理，**等有可复用、可自测的模板之后才够格进红线**。红线不是许愿池。

## 2026-11-26 · 期 2：判级引擎 M15 + spec 门禁 + 任务卡载体（本卡被自家引擎判为 slow）

**做了什么**

- **M15 判级引擎上线**：新增 `scripts/triage.sh`（按 `docs/agents/triage-rules.md` 的 **S1–S12 编号**逐条实现，不新增/不删改规则语义；规则版本号从规则文件读，M15 上线当次实测输出为 `rules=S-1.0`（历史记录，勿改；现行版本见下方「规则演进」条）。数据源只用 git：`git diff --name-only --diff-filter=ACMRD` ∪ 未跟踪 + `--numstat` 行数 + `-U0` 增删行（带文件与行号）+ 未跟踪文件全文 + 删除文件的基线原文。退出码 **0=fast / 1=slow / 2=用法错**，第一行可直接贴进任务卡「通道」字段。
- **判级规则可测试（手册 3.2 硬要求）**：新增 `scripts/triage-selftest.sh`，在 `${TMPDIR:-/tmp}` 下建**临时 git 仓**构造 diff（不污染主仓、用例后即删），按规则表 §5 正反例逐条断言「退出码 + 证据行出现/不出现」，另加 2 个边界用例（无效 `--base` → exit 2；无 `--card` 时 S8 不命中但留痕）。首轮实测 **`PASS 26 / FAIL 0`，EXIT 0**（S-1.1 后增至 29 例，期 2 返工后为 **35 例**、截至 2026-11-26 实测 —— 见下条与本文件「期 2 返工」小节）。
- **spec 门禁上线**：第一轮已交付 `scripts/check-spec.sh`（五条判定：9 字段非空 / 过期时间 ≥ 今天 / 人签非占位 / 承重墙对账 / 文件可读），本轮补 `.spec/governance-phase2/spec.md` 作为**真实样例**——人签留 `____`，故 `check-spec.sh` **如实判红**（唯一红灯 = 「人签仍为占位符「____」」）。这是设计意图：第一处人批准点必须由人点亮，Agent 代签 = 伪造批准。
- **任务卡载体**：`docs/agents/cards/` 落 **TEMPLATE（附录 B 原文结构 + `S8=是/否` 声明行）**、`2026-11-26-phase2.md`（期 2 真实卡）、`2026-11-26-phase2-impact.md`（附录 A 影响分析；「公共方法调用方」按文档类任务等价物改写为**引用点 grep 证据**，未编造代码调用方）。
- **拦截案例（本期最重要的一条留痕）**：本任务卡**第一轮起草时按 fast 走**（依据「未命中 S1–S11」，当时规则表未定稿）；规则表落盘后用 `triage.sh` 机器复判，命中 **S12 治理文件**（写入范围含 `AGENTS.md` / `triage-rules.md` / `gates-map.md`）+ **S7 规模**（14 文件 / 1700+ 行）→ **改判 slow，EXIT 1**。主理人裁定**不拆卡**：拆卡只能消掉 S7、消不掉 S12，而"只改通道行、保留两轮写入范围"正是 S12 要防的规避手法。判级行与改判理由原样留在卡内「判级留痕」小节——**这是 M15 生效的第一份真实证据，也是本项目第一次自己拦下自己。**
- **发现并上报一处规则口径缺陷（未私自放宽）**：S6（权限/迁移）与 S9（运行数据）是「全 diff 内容正则、任意文件」，无路径白名单，因此**编辑 `triage-rules.md` 自身或任何引用这些字面量的文档都会自命中**；实测判级行带出 `S6/S9 …impact.md:66`。修法须走规则表 §4 三步（改规则 + 补正反例 + 升版本号），owner 是架构师；工程师无权给规则加白名单，故如实留红。
- **规则版本演进 S-1.0 → S-1.1 → S-1.2，并按新规则重判（留痕不回改）**：架构师据上报发 **S-1.1**（S6/S9 内容正则收窄为**只扫代码路径** `src/**`、`src-tauri/**`、`tools/**`、`mcp/**`、`scripts/**`、`.github/**`，排除 `docs/**` 与所有 `*.md`；`data/` 路径口径仍全局），并在 §5 补 S6-b / S9-b 反例；随后 **S-1.2** 补「`rules=` 记判级当时版本、历史判级行与实测记录永不回改、重判另起一行」的留痕约定。工程师据此：① 改 `triage.sh` 的 S6/S9 实现（加入代码路径口径 + `*.md` 排除），② 补 3 条反例用例（S6-b 文档引用字面量、S9-b 文档提到 `state.json`、S9-c `data/` 全局口径），selftest 由 26 例增至 **29 例全绿**；③ 卡内 `通道` 行改为 `triage.sh` **最新逐字输出**（`rules=S-1.2`），S-1.0 首判行与 S-1.1 重判行**原样移入**「判级留痕」引用块（历史证据，勿改）。**二阶发现（未规避，留红上报）**：`scripts/triage-selftest.sh` 的测试夹具必须写出这些字面量，而 `scripts/**` 仍在扫描范围，故重判行仍带 `S6/S9 …triage-selftest.sh:277/341`；不把夹具改成字符串拼接躲正则（那是改代码骗门禁），建议 S-1.3 给夹具一个显式标记或豁免自测脚本路径（**该编号当日已用于"重命名口径"，故本建议实际顺延为 S-1.4**），交 ⑦ 人工验收确认。
- **升版记录（一行）**：`S-1.0 → S-1.1 → S-1.2：S6/S9 扫描范围收窄，因本卡自判暴露文档字面量假阳`。
- **已知假阳记录**：判级自测夹具自命中 S6/S9，裁定**不修**（幂等 + 行级豁免有后门风险），转 `docs/agents/gates-map.md` §3 缺口清单。
- **文档同步（一处改完）**：`AGENTS.md` 命令表 +2 行（M15、spec 门禁，数字全取自实测）、指针节 +2 条；`docs/agents/INDEX.md` +4 条（`triage-rules.md` / `cards/` / `.spec/` / `gates-map.md`）、修正 2 条过期陈述（原写「`.spec/` 尚无」「9 个 .md」）；`docs/agents/metrics.md` 新增 §3.5「判级分布」采集口径（**不改 5 指标定义**）；`STATE.md` 全量覆盖。

**涉及文件**

```
新增  scripts/triage.sh                      （M15 判级引擎）
新增  scripts/triage-selftest.sh              （S1–S12 正反例 24 + 反例扩充 3 + 删除/区段 4 + 重命名 2 + 边界 2 = 35 例，截至 2026-11-26 实测）
新增  .spec/governance-phase2/spec.md         （期 2 自有 spec，人签待签）
新增  docs/agents/cards/2026-11-26-phase2-impact.md  （附录 A 影响分析）
新增  docs/agents/cards/2026-11-26-phase2.md  （第一轮，本轮改判 slow 并补 ②⑥⑦）
新增  docs/agents/cards/TEMPLATE.md           （第一轮，本轮补 S8 行）
新增  .spec/TEMPLATE.md / .spec/README.md     （第一轮）
新增  scripts/check-spec.sh                   （第一轮）
修改  AGENTS.md（68 → 72 行）、docs/agents/INDEX.md、STATE.md、docs/agents/metrics.md、CHANGELOG-agent.md
未改  src/、src-tauri/、tests/、tools/（一个字节没动）
未改  ci.yml、release.yml、agent-gates.yml
未改  docs/agents/triage-rules.md、gates-map.md、load-bearing.md、CODEOWNERS（他人 / 人持有）
```

**门禁实测（2026-11-26 本机）**：`bash -n scripts/triage.sh scripts/triage-selftest.sh` OK · `triage-selftest.sh` 截至 2026-11-26 实测 `PASS 35 / FAIL 0` EXIT 0 · `triage.sh --base HEAD --card <本卡>` → `判级：slow（…S12…S7…）` EXIT 1 · `check-spec.sh --spec .spec/governance-phase2/spec.md` → 红灯（人签空）EXIT 1 · M1 `check-scope.sh` → 仅 `docs/qa/` 一处越界（**预期红**：验收报告不进实施预算）EXIT 1 · M10 `wc -l AGENTS.md` = 72 · M11 → 0 失效 EXIT 0 · G1 / G3 见任务卡证据节。

**留给人类**：① `.spec/governance-phase2/spec.md` 的 `人签：____` 待用户签名（签名后 spec 门禁才转绿）；② ⑥ 独立审查交 QA；③ ⑦ 人工验收 + S12 双人批准（主理人 + `@706972745`）；④ 全部治理文件仍未 commit / 未 push，提交时机待批准；⑤ 规则口径遗留：S-1.1 已修文档假阳，`scripts/**` 下的**测试夹具**仍会命中 S6/S9，是否在 **S-1.4** 给夹具豁免由架构师决定（本条原写「S-1.3」，S-1.3 已用于重命名口径，故顺延）。

## 2026-11-26 · 期 2 返工（QA 独立验收 D-01~D-11 —— 修掉一个 P0 门禁假绿，规则表一个字未动）

**做了什么**

- **D-01（P0）删除文件漏判 = 门禁假绿**：`scripts/triage.sh` 三处 `--diff-filter=ACMR` 把**删除（D）**过滤掉，`git rm src/state/fontStore.ts` 返工前实测 `判级：fast（未命中 S1–S12；diff 0 文件/0 行）` **EXIT 0** —— 最危险的改动（删承重墙 / 删掉一整批文件）直接放行；而规则表 §2 的 S1（`git diff --name-only <base>` ∩ 路径表）与 S7（文件数 = 唯一路径数 + 未跟踪）**都没有排除删除**，属实现偏离规则。修法：①三处 `ACMR` → **`ACMRD`**（含 `numstat` 那处，删除也计入 S7 行数）；②新增 `DELETED` 集合，删除文件的内容改从 **`git show <base>:<path>` 取基线原文**按「删除行」进入记录流（行号 = 被删文件里的真实行号，证据可直接回查），使 S6/S9 这类内容级规则也能看见删除行；③selftest 补 3 例删除用例（删承重墙→S1、删 12 文件→S7、删含 `perm_for(` 的普通文件→S6）。
- **D-03（P1）S4 依赖区段边界假阳**：`dep_linenos()` 原来只在遇到 `scripts`/`engines`/… 白名单键时收工、**不认 `}`**，于是 `dependencies` 之后的 `main`/`module`/`types`/`exports` 全被当成依赖区段。改为按 **JSON 花括号配对**定区段（`"dependencies": {` 起、配对的 `}` 止）。实测改 `"main"` 由 `slow（S4 依赖 package.json:+main）` 变回 `fast` EXIT 0；补 1 例反例。
- **D-04（P2）S4 证据包名错**：原实现取「依赖区段内第一条增删行」，加 `axios` 却输出 `S4 依赖 package.json:+typescript`。改为优先取 `+` 行中**新出现的包名**（未被同一次 diff 的 `-` 行拿掉，从而区分「新增包」与「版本升级」），无新包时退化输出 `修改 <包名>` / `删除 <包名>`。实测 → `S4 依赖 package.json:+axios`。
- **S-1.3（架构师出规则，我改实现）重命名口径**：D-01 修完后暴露出**同族缺口**——`git mv` 掉承重墙路径被 `-M` 识别为 **R**，而 `git diff --name-only` 对 R 只输出新路径，于是 `git mv src/state/fontStore.ts src/state/fontStore2.ts` 实测判 `fast`。按「规则表是权威、实现服从规则」，我没有自行改实现，先上报；架构师发 **S-1.3**（§2 写死取法：路径类规则 S1/S10/S11/S12 一律 `git diff --name-only --no-renames <base>`，R 拆回 D+A，**禁用**另一种取法防两套口径漂移；已知副作用 S7 文件数在重命名时 1→2，取保守方向）。我据此把 `triage.sh` 取文件集的四处 `git diff … <base>` 统一加 `--no-renames`，并按 §5 的 **S1-r** 补 2 例（`git mv` 承重墙 → slow 且证据点名**旧路径**；`git mv` 普通组件 → fast）。实测：`slow（命中 S1 承重墙 src/state/fontStore.ts；…）` / `fast（未命中 S1–S12；diff 2 文件/2 行；…）`。
- **文档类 D-02 / D-05 / D-06 / D-07 / D-08 / D-10 / D-11 全部照单修**：本文件三处 selftest 例数（26/29 → **35**，截至 2026-11-26 实测，并把"首轮 26"显式标成历史口径）；`AGENTS.md` M10 `68 → 72 行`、M11 `45 → 54 条`、M15 selftest 例数（**并去掉版本号副本，改为「以规则文件首行为准」——每升一次版就要改一处数字，那是漂移源**）；`docs/agents/INDEX.md` 6 处反引号路径按本页自定约定「相对 `docs/agents/` 解析」全量对齐（实测 **60 个路径 token / 0 缺失**）；影响分析变更清单 `指针 +3 条 → +2 条`、`修 1 条 → 修 2 条`；卡内重判行标签 `← S-1.1 后重判` → `← S-1.2 重判（S-1.1 已收窄扫描范围…）`（标签必须与同行 `rules=S-1.2` 一致；历史行本身一字未动）；`docs/agents/inventory.md:86` 由「本条红线后半段作废」改为 **【已整体作废】**（整条内容就是"禁止入库"，不存在仍有效的前半段）。另外按主理人裁定**撤回「把 QA 验收报告写进本卡可写范围」**：验收物不是实施者的改动，M1 报 `docs/qa/` 越界属预期红，由主理人单独提交。
- **D-12（P2）S4 证据措辞**：依赖**版本升级**时原输出 `S4 依赖 package.json:删除 typescript`（因为取的是区段内第一条增删行）。改为按包名把两侧版本配对，区分**新增 / 升级（含降级）/ 删除**：`+axios` ｜ `typescript ^5.0.0→^6.0.0`（降级 `^5.0.0→^4.9.0`）｜ `删除 left-pad 1.3.0`；两侧同名同版本（只动了行尾逗号的格式变化）跳过不算依赖事件。**判级通道不变**，只修证据可读性——但证据读错会直接误导 M6 白名单判定，所以照单改。
- **D-13（P2）影响分析行数**：`impact.md` 写「返工后 18 文件 / 2315 行」，实际已变。改为**带口径的两个数**：实施改动 **2145** 行；含 QA 验收报告 **2546** 行（报告 401 行）——并注明行数口径与 `triage.sh` 的 S7 算法完全一致（`git diff --numstat HEAD` 的 Σ(增+删) + 未跟踪文件全文行数）。教训同上一条：**报数字必须带上口径**，否则换个工具就对不上。
- **明确不属本卡、未动**：`docs/agents/triage-rules.md`（规则表是架构师唯一权威）、`docs/agents/gates-map.md`（D-05 两处数字 + D-09 M15 状态标色，owner = 架构师）、源码、CI、手册。

**涉及文件**

```
修改  scripts/triage.sh                       （ACMRD + 删除文件基线原文 + S4 区段/包名 + S-1.3 的 --no-renames）
修改  scripts/triage-selftest.sh              （+6 例：删除×3、S4 区段×1、重命名×2 → 35 例，截至 2026-11-26 实测）
修改  AGENTS.md                               （M10/M11/M15 数字回填 + 去掉版本号副本，仍 72 行）
修改  docs/agents/INDEX.md                    （6 处路径 → 相对路径 + 版本号改为指向规则文件）
修改  docs/agents/inventory.md                （仅第 86 行一句：整条作废）
修改  docs/agents/cards/2026-11-26-phase2.md  （重判标签 + 返工记录 + 通道行重贴 + 撤回 QA 报告入范围）
修改  docs/agents/cards/2026-11-26-phase2-impact.md （变更清单数字 + 例数改口径）
修改  CHANGELOG-agent.md                      （本条目）
未改  docs/agents/triage-rules.md、gates-map.md、src/、src-tauri/、.github/workflows/、手册
```

**门禁实测（2026-11-26 本机，返工后）**：`bash -n` 两脚本 OK · `triage-selftest.sh` 截至 2026-11-26 实测 `PASS 35 / FAIL 0` EXIT 0 · `triage.sh --base HEAD --card <本卡>` 判级行与本卡「通道」行 `grep -Fx` 逐字一致（`rules=S-1.3`）· M1 `check-scope.sh` → **仅 `docs/qa/` 一处越界 EXIT 1，属预期红**（验收报告不进实施预算，主理人裁定单独提交；其余 18 文件全部在范围内）· M10 `wc -l AGENTS.md` = 72 · M11 无失效引用 EXIT 0 · `check-spec.sh` 唯一红灯仍为「人签=____」（设计意图，等人签）。

**留给人类**：① D-01 的教训写进卡内返工记录——**自测用例必须覆盖"删除"这种改动类型**，29 例全绿也挡不住 P0 假绿；② `gates-map.md` 的 D-05/D-09 待架构师修；③ spec 人签仍未点；④ 全部治理文件仍未 commit / 未 push。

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
