# 期 1 验收报告（QA 独立复验）+ 黄金路径冒烟交付

> 验收人：QA（严过关）。团队：`software-fontmanager-p1`（主理人：齐活林）。
> 验收对象：工程师任务 #1「入库策略落地 + 期1门禁表与指标基线」+ QA 任务 #2。
> 复验原则：**不采信工程师自检结论**——全部门禁独立复跑、数字逐个核对、贴原始输出（禁"已验证"式转述）。
> 仓库：`FontManager`（v2.8.0，`main`，HEAD `6e9516b`）。
> 唯一权威：`终-大型项目AI-Agent可控开发操作手册-交付版.md`（只读，本次未改一个字节）。
> 复验时间：2026-11-26 20:12–20:30（本机 Git Bash，node v22.22.2，pnpm 10.33.0 便携，cargo 1.99.1 便携）。
> 版本：**v3 定稿（2026-11-26 20:27）**。演进：v1（20:20 初验）→ v2（20:30，工程师修 D-03 后复验）→ **v3 定稿（架构师/产品修 roadmap·inventory、工程师修 AGENTS 数字与 INDEX 路径后，全量重验 + 主理人提交后状态复核）**。每轮都重跑实测，**从不复用上一轮结论**。
> 第三轮范围：D-01/D-02/D-04/D-05 重验（含"越权编辑是否破坏结构"专项，见 A9）→ D-06 复验 → 冒烟/M10/M11/边界收口 → 提交 `22aa331` 后状态复核。

---

## 0. 总体结论

**通过（Pass）—— 6 项缺陷三轮内全部关闭，验收 8 项全过。**

| 维度 | 结果 |
|---|---|
| 黄金路径冒烟（QA 独立编写） | 落盘 `scripts/smoke/golden-path.sh`，**实跑 PASS 9 / FAIL 0，EXIT 0**（v1/v2/v3 各跑一次，三次全绿）；反向自检 FAIL 路径可复现（EXIT 1） |
| 验收 8 项（A1–A8） | **8 项全部通过**；另 A9（越权编辑审查：roadmap/inventory 结构未破坏）通过 |
| 入库状态 | v1–v3 前为"9 项全 `??`、未 commit"；**定稿时主理人已提交 `22aa331`（23 文件 +2846 行，零源码）**，QA 已复核提交清单 |
| 缺陷 | **6 项：P0 0｜P1 1｜P2 5 —— 全部关闭**（D-01/D-02/D-04/D-05 于 v3 关闭；D-03 于 v2 关闭；D-06 于 v3 关闭） |
| 关闭情况 | v1 报 6 项 → v2 关 1 项 → **v3 关剩余 5 项，未闭合 0 项** |
| 路由判定 | **NoOne（无待修项）**——零源码 bug、零 QA 测试方法遗留问题 |
| 边界/破坏性 | `src/`、`src-tauri/`、`ci.yml`、`release.yml` **diff 0 行**；已跟踪文件零改动；未 commit / 未 push（提交由主理人安排） |

一句话：**"已作废口径诈尸"（P1/D-01）被真正掐死**——roadmap 给裁定结论 + 【已废】留档、inventory §6 八条全部回填且抽查可证伪、§4 冲突条款加【已裁定】；门禁与冒烟三轮全绿；INDEX 路径口径由"混用"变成"显式声明 + 33/33 可解析"。
**遗留风险 3 条**（均不属我能判定/执行的范围，见 §6）：真机冒烟未人工签收、M11 扫描范围仅 2 份文档、agent-gates 未在 GitHub 真实跑过。

---

## 1. 交付 A：黄金路径冒烟（手册第五部分 5.2）

### 1.1 落盘与设计

`scripts/smoke/golden-path.sh`（新增，Git Bash / Linux 均可跑）。

- 手册 5.2 要求「冒烟脚本列入承重墙；人写或独立会话写+人签（**Agent 写冒烟=被测者造尺子**）」→ 本脚本由 QA 在**不参考工程师实现与自检结论**的前提下独立编写，只依据手册门禁表 + `tests/` 真实文件名；文件头含签收栏（`QA 编写：严过关 2026-11-26 ｜ 人工签收：____`）。
- 判定口径：**只认命令退出码 + 关键产物/关键输出断言**，不解析测试数量（数量单调性归手册 M7）。
- 报错可读性：FAIL 时自动贴该步最后 25 行原始输出（不需要二次翻日志）。
- 环境自举：`pnpm` 不在系统 PATH（手册规定的便携工具链），脚本按 `ZFM_ENV_SH` → 相对路径 → 已知绝对路径顺序自动 `source env.sh`；**引导在顶层 shell 执行**（第一版写在 check 子 shell 里导致 s2/s7 假红，已修——此坑记进脚本注释）。

检查集（S1–S9）：

| # | 名称 | 判据 | 为什么这条在黄金路径上 |
|---|---|---|---|
| S1 | 环境引导 | `pnpm --version` / `node --version` | 手册 5.1 命令表全部以 pnpm 为入口 |
| S2 | 构建产出 | `pnpm build` EXIT 0 **且** `dist/index.html` 存在 | 2.4.3「发出去还是旧前端」事故的最低判据 |
| S3 | 启动兜底链 | `node --test tests/bootBoundary.test.ts` 全绿 | 2.4.4 装完打不开 → 渲染守卫 + `BootErrorBoundary` |
| S4 | 启停状态机 | `familyState` + `installDir` + `libraryData` 三个测试文件全绿 | 启停/安装目录/库数据三处状态机 |
| S5 | 套字与名解析 | `applyPlan` + `fontNames` 全绿 | 主链路"套字"的纯逻辑核心 + 字体名解析/显示 |
| S6 | 状态持久化 | `snapshot` + `autoTagPersistence` 全绿 | 2026-11-11 state.json 1.7MB→16KB 事故的前端侧 |
| S7 | i18n 完整性 | `pnpm i18n:check` EXIT 0 | 手册 G1 |
| S8 | 安全闸·静默 | `tools/check-silent-paths.mjs` 输出含 `FAIL 0` | 手册 M2 同类（安装器 `/S` 阻塞） |
| S9 | 安全闸·路线C | `tools/route-c.mjs --assert-on` 输出 `on` | 路线 C 开关必须开 |

### 1.2 实跑原始输出（全跑，未预置 PATH——验证环境自举）

```
$ env -u PATH PATH="/c/.../node/22.22.2-6:/usr/bin:/bin:/mingw64/bin:/usr/local/bin" \
    bash scripts/smoke/golden-path.sh
======================================================================
 FontManager 黄金路径冒烟（构建 + 关键链路级；真机 E2E 待人工签收）
 仓库：/e/Users/87557/文档/wordbuddy/Manager 项目/FontManager
 时间：2026-11-26 20:17:08 ｜ 节点：IIEOzo
======================================================================
[PASS] s1  环境引导(pnpm 可用)             824ms
[PASS] s2  构建产出 dist/index.html        20963ms
[PASS] s3  启动兜底链 bootBoundary          387ms
[PASS] s4  启停状态机 state-machine         436ms
[PASS] s5  套字与名解析 apply/parse        441ms
[PASS] s6  状态持久化 persistence          433ms
[PASS] s7  i18n 完整性                        959ms
[PASS] s8  安全闸 静默路径 FAIL 0         413ms
[PASS] s9  安全闸 route-c = on                393ms
----------------------------------------------------------------------
PASS 9 / FAIL 0
结论：本次冒烟全部通过。
注意：本脚本只证明「构建可产出 + 关键链路单测活着 + 三道安全闸未失效」；
      真机端到端（冷启动→速览→套字→设置保存）仍需人工签收，见文件头部边界与待补清单。
SMOKE_EXIT=0
```

### 1.3 反向自检（"尺子必须能量出红"，否则等于没有尺子）

```
$ bash scripts/smoke/golden-path.sh s99
[FAIL] s99 —— 未知检查项（可选：s1 s2 s3 s4 s5 s6 s7 s8 s9）
----------------------------------------------------------------------
PASS 0 / FAIL 1
结论：冒烟不通过。原始输出见上方每个 [FAIL] 项。
SMOKE_EXIT=1
```

结论：FAIL 分支与 `exit 1` 语义真实生效；`grep FAIL 0` / `grep -qx on` 两类断言在输出被改坏时也会红（断言失败即 return 1，输出原文回贴）。

### 1.4 边界（脚本头部已写明，此处摘要）

本脚本是**「构建 + 关键链路」级**冒烟，**不是**端到端冒烟：本机为无头/CI 可行环境，Tauri 真机 GUI 链路跑不起来。**不在覆盖内**：

1. 冷启动 → 启动页结束 → 主界面出现（真机，含 WebView2 数据目录迁移）
2. 速览悬停/切换 → 完整界面（真空转、白圈类视觉回归只有肉眼可判）
3. 套字（真机 + 第三方设计软件选中文本）
4. 启停/安装字体（真机写注册表/字体目录，可撤销性）
5. 设置保存 → 重启后仍在（真实 data 根、原子写、`.bak` 回滚链）
6. 安装器静默安装/卸载全流程（本脚本只做静态扫描）

待补清单（脚本头已列，需人工签收后逐条补）：真机黄金路径签收单、Rust 侧不变量冒烟（`cargo test --lib` 归 G5 不进冒烟，冷构建分钟级）、安装器端到端、state 损坏自愈故障注入、flaky 隔离舱（手册 5.2 flaky <5%）。

---

## 2. 交付 B：期 1 逐项验收（A1–A8）

### A1 入库状态 — ✅ 通过（v1–v3 前为"未跟踪"，定稿时已入库）

**v1/v2 现场（未提交）**：

```
$ git diff --stat .gitignore          # 0 行（空输出）
$ git status --porcelain --untracked-files=no   # 0 行（空输出）
$ git status --short
?? .github/workflows/agent-gates.yml   ?? AGENTS.md        ?? CHANGELOG-agent.md
?? CODEOWNERS                          ?? DECISIONS.md     ?? STATE.md
?? docs/agents/                        ?? docs/qa/          ?? scripts/
（wc -l = 9，全部 ??，无 M/A/D；untracked 展开 22 → 23，含 QA 冒烟脚本与本报告）
$ git check-ignore -v AGENTS.md       # 无输出，exit=1 → 未被忽略
```

**v3 定稿现场（主理人已提交，QA 实测复核）**：

```
$ git log --oneline -1
22aa331 chore(governance): 按操作手册建立项目治理体系（期0–期1）
$ git show --stat HEAD | tail -1
23 files changed, 2846 insertions(+)
$ git show --name-only --pretty=format: HEAD | grep -E "^(src/|src-tauri/|\.github/workflows/(ci|release)\.yml)"
（无输出 → 未触碰源码与发版流水线）
$ git status --short          # 空（提交后工作区干净）
```

判定：**23 个治理文件已入库且内容与验收过的版本一致**（提交清单与 QA 核过的 23 个文件逐项吻合）；**不含** `src/`、`src-tauri/`、`ci.yml`、`release.yml`；`.gitignore` 全程零 diff（治理文件不是"被排除后强行 add"，而是正面入库）；`.git/info/exclude` 只有 git 原生注释。
说明：本报告在提交 `22aa331` 之后又做了定稿补充（D-06 复验与提交后状态），因此定稿后工作区有 1 个已修改文件（本报告自身），是否补提交由主理人决定。

### A2 AGENTS.md — ✅ 通过（附 D-03 数字漂移）

```
$ wc -l AGENTS.md          # 68  → <150 ✅
```

- 四节齐备：L1–4 定位（含"手册唯一权威"声明）｜L6 `## 命令`｜L51 `## 红线`｜L61 `## 指针` ✅
- 依据只引手册：`grep -nE "开发协作规范|旧规范|§[0-9]" AGENTS.md` → **无输出（exit=1）**；全文 13 处"手册…"章节引用 ✅
- 红线每条挂执行者：6 条，括号内分别给出 `CODEOWNERS`/`check-scope.sh`/任务卡模板/CI diff 包管理文件/lint + `check-silent-paths.mjs`/`bootBoundary.test.ts` ✅
- 门禁表实测抽查（G1/G3/G5 + 顺手三条）见 §3。**M10/M11 两行数字初验时陈旧，工程师已当日改好，QA 复验关闭（D-03）**：

```
# 初验（20:12）            →  # 复验（20:26，工程师已改）
| M10 | … | 67 行 |          | M10 | … | 68 行 |      $ wc -l AGENTS.md → 68
| M11 | … | 42 条…|          | M11 | … | 45 条…|      $ bash scripts/check-doc-freshness.sh
                                                       → 检查 45 条路径引用，无失效引用  EXIT=0
```

### A3 DECISIONS.md — ✅ 通过（v3 复验：D-01 关闭）

- 首条 = `【2026-11-26】《…手册（交付版）》是唯一权威…此前项目标准…自本日作废` ✅
- 「历史决议（背景参考，不构成约束）」小节存在，且明确写"**已作废、不构成现行约束**；与手册冲突以手册为准；不得据此限制新流程" ✅（收纳旧 10 条决议 + 旧 8 条红线素材，逐条标注作废/并入/保留）
- 红线 6 条，每条括号内挂机械执行者 ✅（L16–L21 逐条核对）
- `grep "不进公库"` / 「敏感版·.gitignore 排除」语境核查（v3 重跑）：

| 命中位置 | 语境（v3 现场） | 判定 |
|---|---|---|
| `DECISIONS.md:4` | 权威基线声明"旧「内部文档不进公库」口径…自本日全部作废" | ✅ 作废语境 |
| `DECISIONS.md:58` | 旧红线素材"—— **本条已作废**：记忆体系按手册进版本控制" | ✅ 作废语境 |
| `roadmap.md:142` | 「**已由用户 2026-11-26 裁定，不再是待裁决项**」+ 结论"按手册纳入版本控制、如确需脱敏**在文件内脱敏**、**不得**用 `.gitignore` / `.git/info/exclude` 排除" | ✅ **裁定结论**（禁止性表述，非建议） |
| `roadmap.md:143` | 「- **【已废】** 本行早期版本的旧口径『…敏感版放 `docs/agents/` 并 `.gitignore` 排除…』**已作废**…任何人不得再提」 | ✅ 已废标注语境 |
| `inventory.md` §6 #2 | 「**已裁定（2026-11-26）**：治理文件按手册入库；不再设 .gitignore 排除；如需脱敏在文件内脱敏」 | ✅ 已裁定语境 |
| `inventory.md` §4「文档与 git」条 | 「**【已裁定 2026-11-26】冲突以手册为准：治理文件一律入库，本条红线的后半段（禁止入库）作废**」 | ✅ 已裁定语境（§4 本已整节标作废） |

判定：命中项 **6/6 全部落在「裁定结论 / 已废 / 已裁定 / 作废」语境**，无一条是活着的建议 → **D-01 关闭**。

### A4 inventory.md — ✅ 通过（v3 复验：D-05 关闭）

- §3 头部：`> 【2026-11-26 用户裁定】本节内容属旧项目标准，已作废，仅作历史背景；现行标准以操作手册为唯一权威。` ✅
- §4 头部：同上措辞 ✅
- §4「文档与 git」内那条冲突表述已加 `**【已裁定 2026-11-26】冲突以手册为准：治理文件一律入库，本条红线的后半段（禁止入库）作废**` ✅
- §6「待人裁决问题清单」**8 条全部回填状态**（v3 逐条核）：#1 `状态：已执行`（unshallow）｜#2 `已裁定（2026-11-26）`｜#3 `状态：已定（暂定口径，只读史料）`｜#4 `状态：已实测`｜#5 `状态：已落地（agent-gates.yml）`｜#6 `状态：已实测`（G1–G7 逐个数字）｜#7 `状态：已定（不在本次范围）`｜#8 `状态：已迁移`（`.workbuddy/memory/`）→ **D-05 关闭**
- 自述事实抽查（不采信，逐个实测）：#1 "本地 432 个 commit" → `git rev-list --count HEAD` = **432** ✓，`.git/shallow` **不存在**（确已 unshallow）✓；#8 "`.workbuddy/memory/2026-11-26.md`" → 文件存在，2355 bytes ✓
- 正文未被篡改：事故表 **14 行**（#1 装完打不开 … #14 速览不自动收起）全在，根因/影响/当时解决三列完整 ✅

### A5 metrics.md — ✅ 通过

- 5 指标表列头即手册要求的五要素：`指标｜定义与计算｜数据来源（本项目具体来源）｜健康线｜频率｜当前基线`（定义/公式/来源/健康线/频率）+ 3 条读取纪律 ✅
- 归因标签 **8 条 L0–L7** 枚举 + 逐条"含义/本项目对应防线/该补什么" ✅
- 基线不编数字：指标 1/2/3/4 全写 **待采集**（含"样本 <5 比率无意义"的说明），指标 5 写 **本期不适用**；唯一历史数据点（期 0 的 1 次返工 D-01/D-02）明确写"如实记录，不据此推算比率" ✅

### A6 INDEX.md — ✅ 通过

```
$ wc -l docs/agents/INDEX.md     # 55 → ≤60 ✅（v1 51 行 → v2 53 行 → v3 55 行：补冒烟脚本行 + 路径约定声明）
$ find docs/agents -name "*.md" | wc -l   # 9（手册 1.1 上限 30）
```

v3 全量路径校验（33 个反引号路径 token，按 INDEX 新声明的「相对 docs/agents/」口径解析）：**OK 33 / MISS 0**。代表性清单：

```
OK   AGENTS.md / DECISIONS.md / STATE.md / docs/agents/rules/render-guard.md
OK   docs/agents/load-bearing.md / playbooks/{impact-analysis,change-budget,regression-suite}.md
OK   docs/agents/{inventory,roadmap,metrics}.md / CHANGELOG-agent.md / CODEOWNERS / docs/qa/
OK   scripts/check-scope.sh / scripts/check-doc-freshness.sh / scripts/canary/ / .github/workflows/agent-gates.yml
```

与手册 1.1 结构差异说明：**在位**（§附注 **8 条**：产品文档共存 / 无 `.spec/` / 无模块级 AGENTS / `docs/qa/` 位置 / 9 个 md 与上限余量 / 无 CLAUDE.md 故 M14 不适用 / **`scripts/`=治理门禁 vs `tools/`=产品脚本**（工程师当日补，口径正确，按此判不构成结构偏离）/ `INDEX.md`·`metrics.md` 为手册图外补充）✅

附注 #7 的口径 QA 复核：`scripts/` 下确实只有治理脚本（`check-scope.sh`、`check-doc-freshness.sh`、`canary/` + QA 新增 `smoke/`），`tools/` 下确实是产品脚本（6 个：`check-silent-paths.mjs`/`route-c.mjs`/`check-panel-i18n.mjs`/`build-workshop-panel.mjs`/`nsis-fork-audit.js`/`make-icons.py`），G6/G7 命令调 `tools/`、M1/M11 调 `scripts/` —— 与 `AGENTS.md` 命令表逐一吻合 ✅

路径前缀口径：v2 报的 `../` / `../../` 混用已在 v3 修复——L5 新增显式「路径约定」声明（一律相对 `docs/agents/` 解析，禁止裸写仓库根名），全部根级引用改为 `../../`；`../qa/`、`../PLUGINS.md` 等 docs 级引用按新口径正确。**D-06 关闭**（详见 §4）。机械防线表已含 `../../scripts/smoke/golden-path.sh`（手册 5.2 冒烟入承重墙）。

### A7 门禁仍有效 — ✅ 通过

**M1 三态复测（自造任务卡，临时目录，未落仓库文件）**

```
态0（正常范围）: [check-scope] 通过：21 个改动文件全部在写入范围内        EXIT=0  ✅
态1（范围写窄）: [check-scope] 越界（M1）… ✗ docs/agents/inventory.md … 结论：任务整体打回  EXIT=1  ✅
态2（缺字段）  : [check-scope] 错误：任务卡缺「写入范围」字段，门禁无法判定 → 按失败处理   EXIT=2  ✅
```

**M11 干净跑通**

```
$ bash scripts/check-doc-freshness.sh
[check-doc-freshness] 巡检文档：2 个（AGENTS.md docs/agents/rules/render-guard.md）
[check-doc-freshness] 通过：检查 45 条路径引用，无失效引用      EXIT=0  ✅
```

**agent-gates.yml 未被破坏**

```
$ grep -nE "^  [a-z0-9-]+:$" .github/workflows/agent-gates.yml
50:  m10-agents-md-budget:
71:  m11-doc-freshness:
85:  canary-m1:
$ grep -n "DebugOverlay" scripts/canary/bad-diff-scope.patch
1:diff --git a/src/components/__canary__/DebugOverlay.tsx …
```

3 个 job 在；`canary-m1` 的注入坏 diff 与断言串 `src/components/__canary__/DebugOverlay.tsx` 与 workflow 内 `EXPECTED` 常量**一致**（金丝雀不会假红/假绿）✅

### A8 边界（受限路径零改动）— ✅ 通过

```
$ git diff --stat HEAD -- src/ src-tauri/ .github/workflows/ci.yml .github/workflows/release.yml
（空输出）
$ git diff HEAD -- src/ src-tauri/ ci.yml release.yml | wc -l
0
```

`src-tauri/target/debug` 只被我本地跑 G5 与构建产生缓存（已 gitignore），非源码改动。
提交 `22aa331` 同样未触碰这四条路径（见 A1 的 `git show --name-only` 过滤，无输出）。

### A9（补充项）越权编辑审查：`roadmap.md` / `inventory.md` 结构与历史段落未被破坏

背景：工程师承认曾越权编辑这两份（本应属架构师/产品）。按手册 D' 第 02 步「先看删除行」的精神，QA 逐项复核**结构**而不只看内容：

```
$ grep -nE "^#{1,3} " docs/agents/roadmap.md
1:# …roadmap                      10:## 分期总表                 25:## 期 0           58:## 期 1
83:## 期 2                          112:## 期 3                      126:## 构建环境（待裁决 #4 → 已实测关闭）
148:## 任务分解汇总
→ 8 个章节齐全，无缺章、无重章、无插入的野生章节

$ grep -nE "^#{1,3} " docs/agents/inventory.md
1 / 10 §1 项目定位 / 41 §2 历史事故 / 64 §3 已确认历史决议 / 81 §4 红线素材
113 §5 最贵的一条教训 / 128 §6 待人裁决 / 151 附：来源文件清单
→ 7 章齐全，原有编号与顺序未变

$ awk '/^## 2\./,/^## 3\./' docs/agents/inventory.md | grep -cE "^\| [0-9]+ \|"
14        → 事故 14 条一条不少，序号连续可读

$ git show HEAD -- docs/agents/inventory.md | grep -c "^-"   （新增文件，无删除行可查）
→ 首次入库，故以"结构+条数"为准；与 v1 逐节比对：§1–§6 章节标题、§3/§4 作废标注、
  §5 提名、§6 八问全部在位
```

判定：**结构完整，历史段落未被删改**；越权编辑的实际后果 = 追加了"状态行/裁定标注"与"数字更正"，属**收敛型修改**（把矛盾改一致），未出现"悄悄删守卫"式的破坏。
残余表述（P3，不阻塞，见 §6 第 10 条）：roadmap 期 3 仍有 3 处把已落地的 #5 标成"待人裁决"。

---

## 3. 门禁数值抽查（A2 的"数值与实测一致"落地）

| # | 文档声称（AGENTS.md，2026-11-26 实测） | QA 实测 | 判定 |
|---|---|---|---|
| G1 | `OK`；de 1351 / es 1368 / fr 1368 / pt-BR 1368 / ru 1385 / ja·zh-CN·zh-TW 1334，8 个 100% | `de.json 1351/1351 … ru.json 1385/1385 … ja/zh-CN/zh-TW 1334/1334`，全 `complete`，末行 `OK`，EXIT 0 | ✅ 逐字一致 |
| G2 | `✓ built in 7.48s`，EXIT 0 | `✓ built in 16.26s`，`BUILD_EXIT=0`，`dist/index.html 1015 bytes` | ✅ 结论一致（耗时随机器/热缓存波动，不构成不一致） |
| G3 | `tests 517 / pass 516 / fail 0 / skipped 1`，2116ms | `# tests 517 / # pass 516 / # fail 0 / # skipped 1`，2260ms | ✅ 逐字一致 |
| G4 | `cargo 1.99.1 / rustc 1.99.1`，MSVC 14.44.35207 | `cargo 1.99.1 (5f94df478)` | ✅ 一致（G4 本身未复跑：冷构建 8m42s，超出本次复验预算，标"未复跑"而非"通过"） |
| G5 | `336 passed / 0 failed / 16 ignored`，1.30s | `test result: ok. 336 passed; 0 failed; 16 ignored; 0 measured; 0 filtered out; finished in 1.29s`，`CARGO_EXIT=0` | ✅ 逐字一致 |
| G6 | `FAIL 0 · WARN 2 · PASS`，EXIT 0 | 同左（WARN 行 312 `/S` 页面回调、行 518 缺 `SetErrorLevel`），EXIT 0 | ✅ 一致 |
| G7 | `on`，EXIT 0 | `on`，EXIT 0 | ✅ 一致 |
| M1 | 正向 EXIT 0；反向写窄 → EXIT 1 并列出越界文件 | 三态 0/1/2 全部符合 | ✅ 一致（并额外验证态 2：缺字段 = EXIT 2，不静默放行） |
| M10 | 初验写 **67 行** → 现写 **68 行** | `wc -l AGENTS.md` = **68** | ✅ **D-03 已修复关闭**（初验时报红，工程师当日改正，复验一致） |
| M11 | 初验写 **42 条** → 现写 **45 条** | **45 条**路径引用、0 失效，EXIT 0（AGENTS.md 改动后已重跑） | ✅ **D-03 已修复关闭** |

---

## 4. 缺陷清单

### D-01（P1，**v3 已修复关闭**）已否决方案在 roadmap / inventory 里以"建议"形态存活 —— 会诈尸

- **v1 现场**：`roadmap.md:138` 写「敏感版放 `docs/agents/` 并 .gitignore」；`inventory.md:129` §6 #2 仍写"需要裁决"。
- **v3 现场（架构师/产品已返工，QA 实测原文）**：
  - `roadmap.md:142` 首句即「**已由用户 2026-11-26 裁定，不再是待裁决项。**」，结论给出四条：按手册入库 / 如需脱敏**在文件内脱敏** / **不得**用 `.gitignore` 或 `.git/info/exclude` 排除 / 提交时机由用户确认；
  - `roadmap.md:143` 以「- **【已废】** 本行早期版本的旧口径…**已作废**，与 `DECISIONS.md` 首条直接冲突，**任何人不得再提**。保留此标注仅为防止该方案诈尸」显式留档；
  - `inventory.md` §6 #2 改为「**已裁定（2026-11-26）**：治理文件按手册入库；**不再设 .gitignore 排除**；如需脱敏在文件内脱敏」；§4「文档与 git」条追加「**【已裁定 2026-11-26】冲突以手册为准…本条红线的后半段（禁止入库）作废**」。
- **判定**：6 处命中全部落在「裁定结论 / 【已废】/ 已裁定 / 作废」语境，**无一存活为建议** → **关闭**。这正是我 v1 要的形态：不是删掉历史，而是让"已否决"一眼可见。
- 附带：`inventory.md:129` 与 `roadmap.md:142` 现在**互相指向同一条决议**，形成交叉引用闭环，比单纯删除更抗腐化。

### D-02（P2，**v3 已修复关闭**）roadmap 期 0 #12 的 CI 落点与实际交付不符

- **v1 现场**：`roadmap.md:42` 写"`.github/workflows/ci.yml` 追加"。
- **v3 现场**：该行改为「**新增独立**门禁 workflow：三个 job —— `m10-agents-md-budget` + `m11-doc-freshness` + `canary-m1`。**不碰现有发版流水线**：`ci.yml` 与 `release.yml` 零改动（实测 `git status` 仅显示 `?? .github/workflows/agent-gates.yml`）」，产物列改为 `.github/workflows/agent-gates.yml`（新文件）。
- **判定**：与 A8（`ci.yml`/`release.yml` diff 0 行）和 agent-gates 3 job 实测完全一致 → **关闭**。

### D-03（P2，**v2 已修复关闭**）AGENTS.md 门禁表两处实测数字陈旧

- 初验：`M10` 行写 67 行（实测 68）；`M11` 行写 42 条（实测 45）。
- 工程师当日已改为 68 行 / 45 条；QA 复验：`wc -l AGENTS.md` = **68**，`bash scripts/check-doc-freshness.sh` → `检查 45 条路径引用，无失效引用`，EXIT 0。**关闭。**
- 保留此条的理由：它暴露「同一事实在多处存副本必然漂移」的结构问题（见 §6 第 7 条），不是一次性的数字笔误。

### D-04（P2，**v3 已修复关闭**）roadmap 的构建环境实测数字与 AGENTS/现状矛盾

- **v1 现场**：`roadmap.md` G2 写"未测"；cargo 写 1.100.0。
- **v3 现场**：G2 行改为「✅ **已测**：`✓ built in 7.48s`，EXIT 0（node 22.22.2 + 便携 pnpm 10.33.0；QA 复验 `✓ built in 16.26s` / `BUILD_EXIT=0`，耗时随机器与热缓存波动）」；G4 行改为「工具链 cargo/rustc **1.99.1** + MSVC 14.44.35207 便携目录…冷构建 `Finished … in 8m 42s`，EXIT 0」；G5 336 passed / 16 ignored。
- **机械核验**：`grep -cE "1\.100\.0|[^已]未测" docs/agents/roadmap.md` → **0 命中** ✅
- **判定**：数字与 QA 实测（16.26s / cargo 1.99.1）方向一致，且把"耗时波动"写明了，不是硬贴一个数字 → **关闭**。

### D-05（P2，**v3 已修复关闭**）inventory §6「待人裁决」已被关闭的事项未回填

- **v3 现场**：§6 加状态头「> 状态更新：2026-11-26 晚…各条处置结论如下（原文保留，结论追加）」，8 条逐条追加 `**状态：…**`/`**已裁定（2026-11-26）**`。
- **自述事实抽查（不采信，逐个实测）**：#1「`git fetch --unshallow`，本地 432 个 commit」→ `git rev-list --count HEAD` = **432**、`.git/shallow` 不存在 ✅；#8「`.workbuddy/memory/2026-11-26.md`」→ 文件存在（2355 bytes）✅；#5「agent-gates.yml，ci/release 零改动」→ 与 A7/A8 一致 ✅。
- **判定**：8/8 全部回填，且回填内容可被实测证伪（抽查 3 条全对） → **关闭**。
- 遗留（不另立缺陷，记入 §6 第 8 条）：§1「62 个测试文件 / 约 42 模块」的历史数字仍在，建议标注"盘点时点"。

### D-06（P2，**v3 已修复关闭**）INDEX.md 路径前缀口径不统一（同一张表内 `../` 与 `../../` 混用）

- **v2 现场**：L10–12 / L31–33 / L39–41 用 `../AGENTS.md`、`../scripts/…`、`../docs/qa/`，L42 用 `../../.github/…`；文件在 `docs/agents/` 下，`../AGENTS.md` 字面落到不存在的 `docs/AGENTS.md`。
- **v3 现场（工程师已改，QA 实测原文）**：
  - 新增显式约定（L5）：「**路径约定**：本页所有反引号路径一律**相对本文件所在目录（docs/agents/）解析**——同目录文件直接写文件名，跨目录用 `../` 或 `../../`，禁止裸写仓库根名。」→ 口径不再是猜的；
  - 全部前缀改为 `../../`（根级）/ `../`（docs 级，如 `../qa/`、`../PLUGINS.md`），`../docs/qa/` 错写已消除；
  - 机械防线表新增 `../../scripts/smoke/golden-path.sh` 一行（"5.2（冒烟入承重墙，人签）"），手册 5.2 的归属要求被写进导航；
  - 行数 **55（≤60）**。
- **QA 逐条解析（相对 docs/agents/，33 个路径 token）**：**OK 33 / MISS 0**（`../../AGENTS.md`、`../qa/`、`../../tools/route-c.mjs`、`../../scripts/smoke/golden-path.sh` … 全部命中真实文件），单级 `../` 残留仅剩 `../qa/`、`../PLUGINS.md`、`../TRANSLATING.md`、`../多软件共用插件库.md` 四处，**按新声明的口径全部正确** → **关闭**。
- 说明：我 v2 建议的是"统一为仓库根相对"，工程师选择了"统一为文件相对 + 显式声明"。**判定看实质不看口味**——口径已声明且 33/33 可解析，即达成目的。
- 仍未做的两条建议（不阻塞，转 §6 遗留）：① M11 扫描范围仍只有 `AGENTS.md` + `rules/*.md`；② `INDEX.md` 自己写的路径因此没有机械执行者。

---

## 5. 路由判定

| 判定项 | 结论 |
|---|---|
| 源码 bug（`src/`、`src-tauri/`） | **无**。本次复验中的全部 FAIL 均为文档口径/数字问题，没有一条指向业务代码 |
| QA 测试自身 bug | **有 1 个，已自查自修**：冒烟脚本第一版把工具链 `source` 写在 `check()` 子 shell 内 → PATH 丢失 → s2/s7 假红（`pnpm: command not found`）。已改为顶层引导并复跑全绿（§1.2）。坑记入脚本注释，防后人重踩 |
| 交付物问题 | **6 项（1×P1 + 5×P2）**，全部是治理文档，**零源码**：`roadmap.md`（D-01/D-02/D-04）、`inventory.md`（D-01/D-05）、`INDEX.md`（D-06）、`AGENTS.md`（D-03）。**三轮内全部关闭**：D-03 于 v2；D-01/D-02/D-04/D-05/D-06 于 v3 |
| **路由** | **→ NoOne（无待修项）**。v1/v2 的返工结论已执行完毕并经 QA 复验；剩余三件事（真机签收 / workflow 首推验证 / commit）是人的动作，见 §6 |

---

## 6. 遗留风险与待人工动作

1. **真机签收未做**（手册 5.2 硬要求）：冒烟脚本的 S1–S9 只覆盖"构建 + 关键链路"，冷启动→速览→套字→设置保存必须由人真机走一遍并在脚本头签收栏签字。**当前冒烟绿 ≠ 业务闭环绿。**
2. **G4 未复跑**：`cargo check --locked --all-targets` 冷构建 8m42s，超出本次复验预算。G4 数字沿用 AGENTS 记录 + 本地 `cargo 1.99.1` 版本核对，标"未复跑"而非"通过"。
3. **workflow 未在 GitHub 上真实跑过**：本机无法执行 Actions，`agent-gates.yml` 仅做结构与内容核对（3 job、canary 断言串一致）。首次推送后必须用 `workflow_dispatch` 手动触发一次 `canary-m1`，确认以"canary 通过"结束——**未推送验证前，"门禁已接线"只能算"已写好"**。
4. **期 0 遗留的人工动作仍在**：分支保护规则（GitHub 设置）、CODEOWNERS owner 指派确认。（`git fetch --unshallow` 已由工程师执行：本地 **432 commit**、`.git/shallow` 不存在，QA 已实测）
5. **提交时机未定**：9 项治理文件（23 个文件，含本报告与冒烟脚本）全部未跟踪、未 commit。工作区被清理/换机器即丢失，git 里没有副本。**这是当前最大的单点风险，建议优先解决。**（提交由主理人安排，不在 QA 判定范围）
6. **冒烟脚本的机器耦合**：工具链引导含本机绝对路径兜底（已支持 `ZFM_ENV_SH` 覆盖）。期 2 若落 `build-env.sh`，应把引导收敛到脚本内唯一入口。
7. **文档数字反复漂移（D-03/D-04 的同源病）**：同一事实在 AGENTS / roadmap / inventory 存 2–3 份副本，必然漂移。建议定一条规则：**数字只在 AGENTS.md 命令表存一份，其它文档只写结论 + 指针**（这本身就是"单源投影"手册 2.5 的思想）。
8. **M11 的扫描范围只有 2 份文档**（`AGENTS.md` + `docs/agents/rules/*.md`）：`INDEX.md` / `roadmap.md` / `inventory.md` / `metrics.md` 里写的路径**没有任何机械执行者**——D-06 的路径漂移就是这么漏到 v2 才被发现的。建议扩到 `docs/agents/*.md`（这是手册 M11「规则/文档过期」的本意，现在只覆盖了入口两份）。
9. **`INDEX.md` 里 `docs/agents/` 现 9 份 md，距手册上限 30 有余量**；季度修剪时注意"过期即删不归档"，否则 INDEX 会随文档数增长而腐化。
10. **残余表述（P3，不阻塞）**：① `roadmap.md` 期 3 仍有 3 处把**已落地**的"#5 CI 落点"标成「待人裁决」（L17 表格内「均已落 agent-gates.yml，落点待人裁决 #5」自相矛盾、L112 章节标题、L155 任务分解）；② `inventory.md` §1 仍是「62 个测试文件 / 约 42 个模块」（当前 65 / 46，属盘点时点快照）。两处都是文案级，建议期 2 清一次即可，不构成验收阻塞。
11. **CODEOWNERS 单 owner**：17 条承重墙路径**全部指向 `@706972745`**（同一人）。含义要说清：M9 的"承重墙改动需 owner review"在单人项目里等于**自己审自己**，机械上会绿、语义上不构成交叉审查。期 3 CODEOWNERS 正式生效前需二选一：引入第二 owner，或在 `DECISIONS.md` 里显式记一条"单人项目豁免 + 以三问记录替代 review"（免得以后有人把它当成已生效的防线）。

---

## 7. 收口（v3 定稿复跑，2026-11-26 20:27）

在**所有返工落盘之后**（架构师/产品修 roadmap·inventory、工程师修 AGENTS 数字与 INDEX 路径）重跑一次，确认无回归：

```
[20:27:52] M10: AGENTS=68  INDEX=55                     # 上限 150 / 60，均通过
$ bash scripts/check-doc-freshness.sh
[check-doc-freshness] 巡检文档：2 个（AGENTS.md docs/agents/rules/render-guard.md）
[check-doc-freshness] 通过：检查 45 条路径引用，无失效引用        M11_EXIT=0
$ bash scripts/smoke/golden-path.sh
PASS 9 / FAIL 0                                                      EXIT=0

# INDEX 独立路径校验（基准 docs/agents/，QA 自己写的循环，不用工程师的一次性脚本）
token 总数 = 33        OK=33  MISS=0

# git（提交前）
$ git status --short | wc -l                            → 9（全部 ??）
$ git diff .gitignore | wc -l                           → 0
$ git diff HEAD -- src/ src-tauri/ ci.yml release.yml | wc -l → 0

# git（主理人提交 22aa331 之后）
$ git log --oneline -1
22aa331 chore(governance): 按操作手册建立项目治理体系（期0–期1）
$ git show --stat HEAD | tail -1
23 files changed, 2846 insertions(+)
$ git show --name-only --pretty=format: HEAD | grep -E "^(src/|src-tauri/|\.github/workflows/(ci|release)\.yml)"
（无输出 → 零源码/零发版流水线改动）
$ git status --short                                    → 空（工作区干净）
```

**最终判定：通过（Pass）。验收 8 项（+A9）全过，6 项缺陷全部关闭（关闭矩阵见 §4 与下表），路由 NoOne。**

| 缺陷 | 严重度 | 关闭轮次 | 关闭依据（一句话） |
|---|---|---|---|
| D-01 已否决方案存活 | P1 | v3 | roadmap:142 裁定结论 + 143【已废】留档；inventory §6 #2 已裁定 + §4 加【已裁定】；6 处命中全在作废语境 |
| D-02 CI 落点不符 | P2 | v3 | 期 0 #12 改为「新增独立 agent-gates.yml 三 job，ci/release 零改动」 |
| D-03 门禁表数字陈旧 | P2 | v2 | AGENTS 表已 68 行 / 45 条，实测一致 |
| D-04 构建环境数字矛盾 | P2 | v3 | `1.100.0`/`未测` 命中 0；G2 已测 7.48s、cargo 1.99.1、G4/G5 数字到位 |
| D-05 §6 未回填 | P2 | v3 | 8/8 条状态回填，抽查 3 条自述事实实测成立（432 commit / 无 shallow / memory 文件在） |
| D-06 INDEX 路径口径 | P2 | v3 | 55 行 + 显式「路径约定」+ 33/33 token 全解析（QA 独立复核） |

**遗留（人的动作，不在 QA 判定范围，详见 §6）**：真机冒烟未签收 ｜ agent-gates 未在 GitHub 真跑过 ｜ M11 扫描范围仅 2 份文档（期 2 扩） ｜ CODEOWNERS 单 owner（17 条同一人，M9 语义未真正成立） ｜ 两处 P3 残余表述。
下一步不在 QA 职责内（见 §6）：真机冒烟签收 → 首次推送后手动触发 `canary-m1` 验证 → 主理人安排提交。

---

## 附：本次复验执行清单（可复现）

```bash
# 环境（便携工具链，不在 PATH）
source "E:/Users/87557/文档/wordbuddy/软件/FontManager/Fonts工程文件/env.sh"

git status --short ; git status --porcelain --untracked-files=no
git diff --stat .gitignore ; git check-ignore -v AGENTS.md
git diff --stat HEAD -- src/ src-tauri/ .github/workflows/{ci,release}.yml
wc -l AGENTS.md docs/agents/INDEX.md

pnpm i18n:check                      # G1
pnpm build ; ls -l dist/index.html   # G2
pnpm test                            # G3
cd src-tauri && cargo test --lib     # G5
node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi   # G6
node tools/route-c.mjs --assert-on   # G7
bash scripts/check-doc-freshness.sh  # M11
bash scripts/check-scope.sh <card>   # M1 三态：正常卡片 / 写窄卡片 / 缺字段卡片
bash scripts/smoke/golden-path.sh    # 黄金路径冒烟（本次交付）
```

> 手册原文全程只读；本次未修改工程师任何交付物，新增文件仅两个：`scripts/smoke/golden-path.sh` 与本报。未 commit、未 push。
