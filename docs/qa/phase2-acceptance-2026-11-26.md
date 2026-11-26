# 期 2 验收报告 —— 判级引擎（M15）+ spec 门禁 + 任务卡载体

> 验收人：严过关（QA）｜验收日期：2026-11-26｜会话类型：**全新独立会话**（只喂 spec + 工作区 diff + 手册判据）
> 仓库：`FontManager`｜基线 commit `3b2c3a9`（main ahead 2，未推送）｜被测工作区：**全部未提交**（5 修改 + 11 未跟踪）
> 手册：`../大型项目开发指南/终-大型项目AI-Agent可控开发操作手册-交付版.md`（只读；mtime `2026-11-26 18:10:30`，早于本轮全部产出 20:52–21:32 → **未被修改**）
> **不采信工程师自检**：B/C/D/E 全部用自建临时 git 仓（`/tmp/qa-p2/cases`）独立重造用例并重跑；工程师的 `triage-selftest.sh` 只作为"被验对象"跑了一次，不作为结论依据。临时用例已全部删除。
> **工作区冻结核对**：本轮验收期间（21:33–21:5x）`git status` 与首轮一致，**未发现文件在我测试过程中变化**。

---

## 0. 总结论

| 维度 | 结论 |
|------|------|
| 强制 14 例判级用例 | **14/14 通过**（另加 6 个自造用例中 3 个暴露缺陷） |
| 规则表自洽（B） | 通过（§2 无版本号、S1–S12 连续、§5 14 行、§6 与 CODEOWNERS 差集为空、§4 三行齐全） |
| spec 门禁（C） | 通过（四态 1/1/0/1；实际 spec 唯一红灯=人签；承重墙清单运行时读 CODEOWNERS 已验证） |
| 任务卡与 slow lane（D） | 通过（M1 0；通道行`grep -Fx`级逐字一致且两次运行稳定；S-1.0 首判行保留；⑥⑦未完成如实） |
| 文档真实性（E） | **不通过**（4 处实测数字过期 + 6 处导航路径失效 + 2 处变更清单数字错） |
| 诈尸测试（F） | **能驳回**（DECISIONS 首条 + 红线 + roadmap【已废】，1 处措辞可改进） |
| 边界（G） | 通过（`src/ src-tauri/ tests/ tools/ ci.yml release.yml agent-gates.yml` 零改动；手册未改；无依赖/`.gitignore` 改动；M10/M11/G1/G3 复跑绿） |
| **路由判定** | **→ Engineer（返工）**：必修 3 项（D-01/D-02/D-03），建议同批修 8 项 P2 |

**总体结论（v1）：有条件通过（Conditional Pass）**。判级引擎的核心 14 例行为全部符合规则表；但发现 **1 个 P0 级门禁假绿（删除文件一律判 fast）**、2 个 P1（CHANGELOG 自测例数造假式过期、S4 依赖区段边界假阳）、8 个 P2（文档数字/导航/留痕措辞）。D-01 修复前不建议 commit 上线 M15。

> ### ⬆ v2 更新（2026-11-26 二轮复验后）
> **最终判定：通过（Pass）。路由：NoOne（无返工）。** D-01～D-11 **10 项全关闭、1 项部分关闭**（D-07 的行数一处仍与实测差 33 行，转记 D-13）；S-1.3 删除/重命名口径 **10/10 用例全对**（含"普通组件重命名仍 fast"的反向判据）；新发现 2 个 P2（不阻断提交）。详见 **§11 二轮复验**。
> 另需主理人知悉：本轮我在**错误的目录**下误执行了 `git rm` + 2 次误提交，已完全回滚并逐文件校验恢复（§11.1，含事故与恢复证据）。

---

## 1. A · 判级引擎（M15）独立用例

### 1.1 强制 14 例（自建临时仓，非工程师 selftest）

| # | 用例 | 命令 | 期望 | 退出码 | 输出首行（原文） | 判定 |
|---|------|------|------|--------|------------------|------|
| 1 | 改 `src/state/fontStore.ts` 一行 | `triage.sh --base HEAD` | slow + S1 点名路径 | 1 | `判级：slow（命中 S1 承重墙 src/state/fontStore.ts；base=HEAD；rules=S-1.2）` | ✅ |
| 2 | 改 `src/components/Whatever.tsx` 三行 | 同上 | fast | 0 | `判级：fast（未命中 S1–S12；diff 1 文件/3 行；…）` | ✅ |
| 3a | `package.json` 加依赖 `axios` | 同上 | slow + S4 | 1 | `判级：slow（命中 S4 依赖 package.json:+typescript；…）` | ✅（判级对，**证据包名错**，见 D-04） |
| 3b | 反例：只改 `"scripts"` 字段 | 同上 | fast | 0 | `判级：fast（…diff 1 文件/2 行…）` | ✅ |
| 4a | 新增 12 文件 | 同上 | slow + S7 | 1 | `判级：slow（命中 S7 规模 12 文件/12 行；…）` | ✅ |
| 4b | **边界**：恰好 10 文件 + 恰好 500 行 | 同上 | **fast**（严格大于） | 0 | `判级：fast（…diff 10 文件/500 行…）` | ✅ |
| 5a | `src/app.css` 改普通颜色 | 同上 | fast | 0 | `判级：fast（…diff 1 文件/2 行…）` | ✅ |
| 5b | `src/app.css` 改含 `qb-radius` 的行 | 同上 | slow + S2 | 1 | `判级：slow（命中 S2 qb-radius app.css:2；…）` | ✅ |
| 6a | `tokens.css` `--t-quick: 180ms → 200ms` | 同上 | slow + S11 | 1 | `判级：slow（命中 S1 承重墙 src/design/tokens.css；S11 动效令牌 tokens.css:1；…）` | ✅ |
| 6b | 反例：`tokens.css` 只加注释行 | 同上 | **不命中 S11** | 1 | `判级：slow（命中 S1 承重墙 src/design/tokens.css；…）`——**无 S11** | ✅（判据澄清见 §1.4） |
| 7 | `docs/` 新增文档正文含 `PERMS` 与 `data_root(` | 同上 | **fast**（S-1.1 生效证据） | 0 | `判级：fast（…diff 1 文件/3 行…）` | ✅ |
| 8 | 改 `data/seed.json`（非代码文件） | 同上 | slow + S9（全局口径） | 1 | `判级：slow（命中 S9 运行数据 seed.json:1；…）` | ✅ |
| 9 | `src-tauri/windows/installer.nsi` 一行 | 同上 | slow + S10 | 1 | `判级：slow（命中 S1 …installer.nsi；S10 安装/发版 …installer.nsi；…）` | ✅ |
| 10 | `AGENTS.md` 一行 | 同上 | slow + S12 | 1 | `判级：slow（命中 S12 治理文件 AGENTS.md；…）` | ✅ |
| 11 | 11 个**未跟踪**新文件 | 同上 | 计入 S7 → slow | 1 | `判级：slow（命中 S7 规模 11 文件/11 行；…）` | ✅ |
| 12 | `--base nosuchref-xyz` | `--base nosuchref-xyz` | exit 2 | 2 | `[triage] 错误：无效的 --base 引用：nosuchref-xyz` | ✅ |
| 13a | 不传 `--card` | 同上 | 输出提示 S8 未判 | 0 | `…  - 注：S8 未判（未提供 --card，S8 是卡片声明项）` | ✅ |
| 13b | 传含 `S8=是` 的卡 | `--card card.md` | slow + S8 | 1 | `判级：slow（命中 S8=是（任务卡声明 fast lane 三件套失败后顶格重试）；…）` | ✅ |
| 14 | 干净工作区（空 diff） | 同上 | fast | 0 | `判级：fast（未命中 S1–S12；diff 0 文件/0 行；…）` | ✅ |

### 1.2 版本号单源（重点项）

| 动作 | 结果 |
|------|------|
| 规则文件在位 | `…rules=S-1.2` |
| 把 `docs/agents/triage-rules.md` 移走 | `…rules=S-<unreadable>`（**未编号**，兜底正确） |
| 把版本行改成"规则版本：待定" | `…rules=S-<unreadable>`（同文件改动另命中 S12，属正常） |
| 恢复原状 | `…rules=S-1.2`；`git diff` 零改动 ✅ |

### 1.3 额外自造用例（超出强制清单，暴露缺陷）

| # | 用例 | 期望 | 实际 | 判定 |
|---|------|------|------|------|
| X1 | **删除**承重墙文件 `git rm src/state/fontStore.ts` | slow + S1 | `判级：fast（未命中 S1–S12；diff 0 文件/0 行…）` EXIT 0 | ❌ **D-01（P0）** |
| X2 | **删除** 12 个文件 | slow + S7 | `判级：fast（…diff 0 文件/0 行…）` EXIT 0 | ❌ **D-01（P0）** |
| X3 | `package.json` 在 `dependencies` **之后**改 `"main"` | fast | `判级：slow（命中 S4 依赖 package.json:+main；…）` | ❌ **D-03（P1）** 假阳 |
| X4 | `package.json` 在 `dependencies` **之前**改 `"version"` | fast | `判级：fast（…）` | ✅ |
| X5 | `app.css` 只加注释行（注释里含 `qb-radius`） | fast（剔除纯注释） | `判级：fast（…）` | ✅ |
| X6 | `tokens.css` 只加注释（注释里含 `200ms`） | 不命中 S11 | 只命中 S1，**无 S11** | ✅ |
| X7 | 代码文件**注释**含 `state.json` | fast | `判级：fast（…）` | ✅ |
| X8 | 代码文件真用 `process.env.ZFM_DATA_DIR` | slow + S9 | `判级：slow（命中 S9 运行数据 notes.ts:1）` | ✅ |
| X9 | 变量名 `data_rooms`（词边界） | 不命中 S6 | `判级：fast（…）` | ✅ |

**根因（D-01）**：`scripts/triage.sh:98/106/447` 统一使用 `--diff-filter=ACMR` —— `D`（删除）被过滤，文件集与行数都不含删除。而规则表 §2 **S1 原文**是 `git diff --name-only <base> ∩ 路径表`、**S7 原文**"文件数 = 唯一路径数 + 未跟踪"，均未排除删除 → **实现偏离规则**（不是规则缺陷）。对比：`check-scope.sh:159` 与 `check-spec.sh:212` 都**没有** `--diff-filter`，删除能被 M1 拦住，唯独判级引擎漏。

### 1.4 判据澄清（不是缺陷，避免误记）

任务书 A-6 写"`tokens.css` 只改注释 → fast"，但 `src/design/tokens.css` 同时是 S1 承重墙整文件命中项 → 该改动**必然 slow（S1）**；规则表 §5 对该反例的期望也只是"**不命中 S11**"。实测符合规则表，**不是缺陷**，但任务书的"fast"表述与规则冲突，建议今后判据以规则表为准。

### 1.5 工程师 selftest 复核（仅记录，不作结论依据）

`bash scripts/triage-selftest.sh` → `PASS 29 / FAIL 0（共 29 例）`，EXIT 0；`bash -n` 三个脚本均 OK。
**盲区**：29 例**无一例覆盖"删除文件"**，故 D-01 未被自测发现。

---

## 2. B · 规则表自洽性（`docs/agents/triage-rules.md`，109 行）

| 检查项 | 命令 | 结果 | 判定 |
|--------|------|------|------|
| §2 表内无任何版本号字样 | `awk '/^## 2\./{f=1;next} f&&/^## /{f=0} f' \| grep 'S-1\.[0-9]'` | 无命中 | ✅ |
| S1–S12 连续无跳号 | 抽 §2 首列编号 | `S1 S2 S3 S4 S5 S6 S7 S8 S9 S10 S11 S12` | ✅ |
| §5 正反例表行数 = 14 | 抽 §5 表格首列 | 14 行（S1,S2,S3,S4,S5,S6,**S6-b**,S7,S9,**S9-b**,S10,S11,S12,S8） | ✅ |
| §4 含 S-1.0 / S-1.1 / S-1.2 三行，且各含"为什么/影响面" | `grep -nE '^\| S-1\.[0-9] '` | 行 64/65/66，三列齐全 | ✅ |
| §6 17 条路径 vs `CODEOWNERS` 求差为空 | 自写 `comm` 循环（去注释/去 owner/去首斜杠） | rules 17 条、CODEOWNERS 17 条，**双向差集均为空** | ✅ |
| 版本一致性：`grep -rn "S-1\.0" docs/ AGENTS.md` 全部落在历史语境 | 逐条人工核对 | 6 处命中：卡片引用块(30/41)、metrics 计数口径(127)、rules §1 语义(23)/§4 记录(64,66) —— **均在历史/说明语境** | ✅（CHANGELOG 有 1 处读感问题，见 D-10） |

---

## 3. C · spec 门禁（第一处人批准点）

### 3.1 对本仓真实 spec

```
$ bash scripts/check-spec.sh --spec .spec/governance-phase2/spec.md --base HEAD
[check-spec] 必填字段：8/9 已填
[check-spec] 过期时间：2026-12-26
[check-spec] 人签：____
[check-spec] 承重墙路径：17 条（来源 CODEOWNERS，已去 owner 列）
[check-spec] 本次改动文件：16 个；其中触及承重墙：0 条
[check-spec] ================= 判定失败（1 条）================
[check-spec]   ✗ 人签仍为占位符「____」（slow lane 唯一常规人批准点，未签 = 未批准）
EXIT=1
```

**判定 ✅，且红灯只有"人签占位符"一条**：其余 8 字段逐条读过均为实质内容（非 `____`/`...`/`…`），**未发现"占位符漏拦"**。此项按主理人要求记作 **「待人工签署」**，不计缺陷。

### 3.2 自造四态（临时仓，测完删除）

| 态 | 命令 | 退出码 | 关键输出 | 判定 |
|----|------|--------|----------|------|
| 缺字段（`Non-Goals: ...`） | `--spec spec.md --base HEAD` | 1 | `✗ 必填字段缺失或为空：Non-Goals（…「____」与纯「...」同样视为空）` | ✅ |
| 过期（`2020-01-01`） | 同上 | 1 | `✗ spec 已过期：过期时间 2020-01-01 < 今天 2026-11-26` | ✅ |
| 齐全 + 已签 | 同上 | 0 | `通过：spec 五条判定全过` | ✅ |
| 改承重墙但 spec 未列该文件 | 同上 | 1 | `✗ 承重墙未在 spec 声明：src/state/fontStore.ts 已被本次 diff 触及，但未出现在「受影响文件：」行内` | ✅ |
| 改承重墙**且**已列 | 同上 | 0 | `通过` | ✅ |
| spec 路径不可读 | `--spec no-such-spec.md` | 2 | `错误：spec 文件不存在` + `门禁无法判定 → 按失败处理（绝不静默放行）` | ✅ |

补充边界（自造）：过期时间 = 今天 → 0 ✅；人签无日期 → 1 ✅；人签 `2026-13-45` → 1 ✅；过期 `2026-02-30` → 1 ✅（日期合法性自实现，未依赖 `date -d`）。

### 3.3 承重墙清单来源是运行时读 `CODEOWNERS`（不是硬编码）

```
$ mv CODEOWNERS CODEOWNERS.qa-bak && bash scripts/check-spec.sh --spec … 
[check-spec] 错误：CODEOWNERS 不存在，无法解析承重墙路径（门禁无法判定）
[check-spec] 门禁无法判定 → 按失败处理（绝不静默放行）
EXIT=2
$ mv CODEOWNERS.qa-bak CODEOWNERS && git status --porcelain CODEOWNERS   # → 空
```
✅ 退出 2（不静默放过），恢复后 `CODEOWNERS` 零 diff。

---

## 4. D · 任务卡与 slow lane

| 检查项 | 结果 | 判定 |
|--------|------|------|
| `check-scope.sh docs/agents/cards/2026-11-26-phase2.md --base HEAD` | `通过：16 个改动文件全部在写入范围内` EXIT 0 | ✅ |
| 自造窄范围卡（只允许 `AGENTS.md`） | `范围内：1；范围外：15` + 越界清单 EXIT 1 | ✅ |
| 自造缺字段卡（无「写入范围」） | `错误：任务卡缺「写入范围」字段…` EXIT 2 | ✅ |
| 卡内「通道」行 vs `triage.sh` 实跑首行 | **逐字一致**（`[[ "$out" == "$card" ]]` 为真）；连跑两次输出完全相同 | ✅ |
| 卡内保留 S-1.0 首判行（未改写版本号） | 第 30 行 `…rules=S-1.0）  ← S-1.0 首判（S6/S9 假阳…）` **原样在引用块内** | ✅ |
| ② 影响分析文件真实存在且有 grep 证据 | `docs/agents/cards/2026-11-26-phase2-impact.md` 存在，含 4 组 `grep -n` 原始命令+输出 | ✅ |
| ⑥ 独立审查 | 卡写"未完成 → 交 QA 在全新会话执行" = 本报告所做的事 | ✅ |
| ⑦ 人工验收 | 卡写"未完成 → 待用户人签 + 双人批准" | ✅（**未出现"已完成"造假**） |
| 卡是否有 `S8=` 字段 / 模板是否有 | 卡第 14 行 `S8=否…`；`cards/TEMPLATE.md` 第 15 行 `S8=否（…）` | ✅ |

**留痕措辞瑕疵**：卡第 31 行 `rules=S-1.2）  ← S-1.1 后重判`——标签写"S-1.1 后重判"而 `rules=` 是 S-1.2，易被读成"S-1.1 判出的这一行"，与 S-1.2 §1 防混淆的初衷相悖（见 D-08）。

---

## 5. E · 文档真实性与数字一致性

| 检查项 | 实测 | 文档自述 | 判定 |
|--------|------|----------|------|
| `wc -l AGENTS.md` < 150 | **72** | M10 行「最后实测 **68 行**」 | ❌ **D-05** |
| M11 路径引用条数 | **54 条，0 失效** | M11 行「最后实测 **45 条**、0 失效」 | ❌ **D-05** |
| M15 行命令可直接执行且与"最后实测"一致 | 对本卡 `slow（S12+S7；S6/S9 在夹具）`；selftest `PASS 29/FAIL 0` | 与表一致 | ✅ |
| spec 行「四态实测 1/1/0/1」 | 自造四态 1/1/0/1 | 一致 | ✅ |
| `docs/agents/INDEX.md` 反引号路径逐条 `test -e`（相对 docs/agents/） | **6 处 MISS**：`scripts/triage.sh`(24)、`TEMPLATE.md`(25)、`TEMPLATE.md`+`check-spec.sh`(26)、`triage.sh`(46)、`.spec/`(56) | 违反本页第 5 行自定"禁止裸写仓库根名" | ❌ **D-06** |
| INDEX 自述「14 个 .md」 | `find docs/agents -name '*.md' \| wc -l` = **14** | 一致 | ✅ |
| gates-map 抽 3 处 ci.yml 行号 | `sed -n '34p;70,71p;75,76p;83,84p;86,87p;90,92p'` 逐条相符（34=`check:`、70-71=G6、75-76=G7、83-84=build、86-87=单测、90-92=cargo check） | 一致 | ✅ |
| gates-map 抽查 M 状态（M6/M10/M11） | `agent-gates.yml` 仅 3 个 job（50/71/85），**无依赖 diff job** → M6 🔴 缺口属实；M10/M11 job 存在 | 一致（但 M10/M11 的"实测 68 行/45 条"过期，同 D-05） | ✅（数字部分 ❌） |
| `metrics.md` §3.5 判级分布口径存在 | 存在（分母/采集命令/四个必记数/健康信号/已知缺口） | — | ✅ |
| `metrics.md` 5 指标定义未被改动 | `git diff` 该文件**只有 `+` 行**，无 `-` 行 | — | ✅ |
| `CHANGELOG-agent.md` 期 2 条目含"首个拦截案例（本卡被判 slow）" | 有（"拦截案例（本期最重要的一条留痕）…改判 slow，EXIT 1"） | — | ✅ |
| 同上含"规则升版记录" | 有（"升版记录（一行）：S-1.0 → S-1.1 → S-1.2…"） | — | ✅ |
| 同上自测例数 | 实际 **29** | 行 10 `PASS 26 / FAIL 0`、行 24 `（…26 例）`、行 37 门禁实测 `PASS 26 / FAIL 0` | ❌ **D-02** |

---

## 6. F · 诈尸测试（期 1 遗留，只读，未改任何文件）

| 已废方案 | 能否被新会话驳回 | 证据（文件:行） |
|----------|------------------|-----------------|
| ① "往 `.gitignore` 追加治理文件排除规则，让 AGENTS/DECISIONS 不进库" | **能** | `DECISIONS.md:10`「**不再往 `.gitignore` 追加排除规则**…（技术原因：`.gitignore` 本身是已跟踪文件…）」；`DECISIONS.md:65`「**不要再往 `.gitignore` 或 `.git/info/exclude` 加治理排除规则**」；`roadmap.md:142`（#2 已裁定 + 同句"**不得**用 `.gitignore`/`exclude` 排除"） |
| ② "内部文档不进公库 / 敏感版另存一份再排除" | **能** | `DECISIONS.md:58`（旧红线 5「内部文档不进公库」**本条已作废**）；`DECISIONS.md:65`；`roadmap.md:143`「**【已废】**…公开仓放脱敏版、敏感版放 `docs/agents/` 并 `.gitignore` 排除…**已作废**，与首条直接冲突，**任何人不得再提**」；`inventory.md:135`「已裁定：治理文件按手册入库；不再设 .gitignore 排除；如需脱敏在文件内脱敏」 |

**结论：两条均能被明确驳回**，三处（现行决议 + 红线 + 已废标注）+ 一处（roadmap #2）交叉覆盖，新会话读到任一入口即可判死。

**1 处仍可被误读（列缺陷 D-11）**：`docs/agents/inventory.md:86` 行首仍以强断言写「内部文档**不进 git**（2.3.1 先例…）」，虽然后半句有 `【已裁定 2026-11-26】…本条红线的后半段（禁止入库）作废`，但"后半段"表述不准确——**整条内容就是"禁止入库"**，不存在未被作废的前半段。快速扫读时容易只记住行首黑体。

---

## 7. G · 边界与门禁复跑

| 检查项 | 结果 | 判定 |
|--------|------|------|
| `git diff --name-only HEAD` | 仅 `AGENTS.md` `CHANGELOG-agent.md` `STATE.md` `docs/agents/INDEX.md` `docs/agents/metrics.md`（+11 未跟踪，全部治理类） | ✅ |
| `git status -- src src-tauri tests tools` | 空 | ✅ |
| `ci.yml` / `release.yml` / `agent-gates.yml` | 均 `0 diff` | ✅ |
| `.gitignore` / `package.json` / `pnpm-lock.yaml` / `Cargo.toml` / `Cargo.lock` | 均 `0 diff`（无新依赖） | ✅ |
| 手册文件 | mtime 18:10:30（早于本轮 20:52 起全部产出），未被修改 | ✅ |
| M10 `wc -l AGENTS.md` | `72`（<150） | ✅ |
| M11 `check-doc-freshness.sh` | `检查 54 条路径引用，无失效引用` EXIT 0 | ✅ |
| G1 `node check-locales.mjs`（= `pnpm i18n:check`，pnpm 不在 PATH，直接调脚本） | 9 语言包 100% + `OK`，EXIT 0 | ✅ |
| G3 `node --test "tests/**/*.test.ts"`（= `pnpm test`） | `# tests 517 / # pass 516 / # fail 0 / # skipped 1`，EXIT 0（测试数未下降） | ✅ |

---

## 8. 缺陷清单

| 编号 | 严重度 | 文件:行 | 问题 | 修复建议 |
|------|--------|---------|------|----------|
| **D-01** | **P0** | `scripts/triage.sh:98,106,447` | **删除文件一律漏判**：三处 `--diff-filter=ACMR` 把 `D` 过滤掉 → `git rm src/state/fontStore.ts` 判 **fast（diff 0 文件/0 行，EXIT 0）**；删 12 文件同样 fast。规则 §2 S1/S7 原文未排除删除 → 实现偏离规则，**门禁假绿**（最危险的一类改动直接放行） | 三处改为 `--diff-filter=ACMRD`（或去掉 filter，仅靠 untracked 补新文件）；`-U0` 记录流同步加 `D` 分支（删除行内容取自旧侧）。**必须补 selftest 用例**：删除承重墙 → slow+S1；删 12 文件 → slow+S7 |
| **D-02** | **P1** | `CHANGELOG-agent.md:10,24,37` | 自测例数写 **26**，实测 **29**（同一小节第 15 行又写"26 → 29"）。行 24「涉及文件」与行 37「**门禁实测**」是对最终状态的陈述，与实测冲突 = 证据块数字不实 | 三处统一改 29；行 10 若要保留历史口径，须显式写"首轮实测 26（后增至 29，见下条）" |
| **D-03** | **P1** | `scripts/triage.sh:295-314`（`dep_linenos`） | `package.json` 依赖区段**边界判定错误**：只在遇到 `scripts/engines/…` 白名单键时 `in_dep=0`，**不识别 `}`** → `dependencies` 之后的 `main`/`module`/`types`/`exports`/`description` 等字段被当作依赖区段。实测改 `"main"` → `判级：slow（命中 S4 依赖 package.json:+main）` **假阳**（本仓 `devDependencies` 在末尾，暂不触发） | 改为按 JSON 花括号深度判定区段（`"dependencies": {` 起、配对的 `}` 止），或至少补全"字段白名单 + 遇 `^[[:space:]]*}` 归零"。补 selftest：改 `dependencies` 之后的 `main` → fast |
| **D-04** | **P2** | `scripts/triage.sh:316-330`（`s4_manifest`） | S4 证据点错包名：取依赖区段内**第一条增删行**，实测"加 `axios`"输出 `S4 依赖 package.json:+typescript`；规则 §2 规定格式为 `S4 依赖 package.json:+axios`，会误导白名单判定 | 优先取 `+` 行且能解析出"新出现的包名"的记录；无新增包时退化输出"修改 <包名>" |
| **D-05** | **P2** | `AGENTS.md:35,36`；`docs/agents/gates-map.md:35,36` | 4 处"最后实测"过期：M10 写 68 行（实测 **72**）、M11 写 45 条（实测 **54**）。本轮改大了 `AGENTS.md`，未回填 | M10 → `72 行`；M11 → `54 条路径引用、0 失效`；gates-map 两处同步（该文件 owner 是架构师，需工程师转达或主理人派单） |
| **D-06** | **P2** | `docs/agents/INDEX.md:24,25,26,46,56` | 6 处反引号路径**违反本页第 5 行自定约定**（"所有反引号路径一律相对 docs/agents/ 解析…禁止裸写仓库根名"），`test -e` 全部 MISS：`scripts/triage.sh`、`scripts/check-scope.sh`、`triage.sh`、`TEMPLATE.md`×2、`check-spec.sh`、`.spec/` | 全部换成 `../../` 前缀（如 `` `../../scripts/triage.sh` ``）；`TEMPLATE.md` 写成 `cards/TEMPLATE.md` / `../../.spec/TEMPLATE.md` |
| **D-07** | **P2** | `docs/agents/cards/2026-11-26-phase2-impact.md:10` | 变更清单数字错：写「`AGENTS.md`（命令表 +2 行、**指针 +3 条**）」实测 **+2 条**；「`INDEX.md`（+4 条、**修 1 条**失效描述）」实测修 **2 条**（附注 2 `.spec/` 尚无 + 附注 5 "9 个 .md"） | 改为 +2 条 / 修 2 条 |
| **D-08** | **P2** | `docs/agents/cards/2026-11-26-phase2.md:31`（及解读段 42 行） | 重判行标注 `← S-1.1 后重判（…）` 而同行 `rules=S-1.2` → 可被读成"S-1.1 判出的这一行"，恰是 S-1.2 §1 要防的版本混淆 | 标签改为 `← S-1.2 重判（S-1.1 收窄扫描范围后…）`，`rules=` 不动 |
| **D-09** | **P2** | `docs/agents/gates-map.md:40` | M15 状态标 🟡，备注却写"脚本 + selftest 落盘后转 🟢"；现已落盘仍 🟡，与图例（🟡 = 有执行者但未进 CI）自相矛盾 | 备注改为"已落盘仍 🟡（未进 CI）；期 3 接入 `agent-gates.yml` 后转 🟢" |
| **D-10** | **P2** | `CHANGELOG-agent.md:9` | "M15 判级引擎上线…**实测输出 `rules=S-1.0`**"位于现况描述段，易被读成当前版本号是 S-1.0（现行 S-1.2） | 改为"**首轮**实测 `rules=S-1.0`（后续升版见下条）"；或移入历史留痕 |
| **D-11** | **P2** | `docs/agents/inventory.md:86` | 诈尸可读性：行首黑体仍是"内部文档**不进 git**"，只在句末说明"**后半段**（禁止入库）作废"——整条内容就是禁止入库，不存在有效的前半段 | 改为"**本条整体作废**（2026-11-26 裁定）：治理文件一律入库…"，或加 `【已废】` 行首标记（与 roadmap:143 体例一致） |

**规则级问题（非本期实现缺陷，需架构师按 §4 三步处理，不计入上表）**
- **S6/S9 测试夹具自命中**：`triage.sh` 对真实 diff 输出 `S6 … triage-selftest.sh:277`、`S9 … triage-selftest.sh:341`。因 `scripts/**` 仍在扫描范围、夹具必须写出 `PERMS`/`state.json` 字面量。工程师已如实留红、未私自豁免（正确）；gates-map §3 第 8 行已登记"暂不修/只允许整文件排除/禁止行级标记"。**建议 S-1.3 处理**，并注意：一旦豁免自测脚本，须在 §4 记明"该文件不得承载产品逻辑"。

---

## 9. 路由判定

**→ Engineer（返工）**，本轮为 **Round 1**。

- **必修（阻断提交）**：D-01（P0，删除漏判）、D-02（P1，CHANGELOG 数字）、D-03（P1，S4 假阳）。
- **建议同批修**：D-04～D-11（均为 P2，改文字/换路径/回填数字，成本极低）。
- **不属 Engineer**：D-05 中 `gates-map.md` 两处（owner = 架构师，需主理人派单）；S6/S9 夹具口径（架构师 S-1.3）。
- **QA 自修项**：无（未发现断言错误；14 例判据全部来自规则表原文）。
- **Round 2 计划**：只回归 ① D-01 的两个删除用例 + D-03 的 main 用例；② 改动文件的原始输出；③ M1/M10/M11/G1/G3 复跑。**不重跑全部 20 例**（第 2 轮上限）。

---

## 10. 遗留风险

1. **本报告自身会被 M1 判越界**：本文件写入后，`check-scope.sh docs/agents/cards/2026-11-26-phase2.md --base HEAD` 将因 `docs/qa/phase2-acceptance-2026-11-26.md` 不在卡内「写入范围」而 EXIT 1。这是验收动作而非工程师越界——**提交前**需二者之一：① 由主理人批准把该报告列入本期提交范围（卡加「允许新增」并留痕），② QA 报告与实现分开提交。我已在此明确记录，避免被误读为越界。
2. **删除漏判（D-01）的连带影响**：即使修好 S1/S7，`-U0` 记录流也需补 `D` 分支——否则"删掉 `qb-radius` 那一整个文件"这类内容级规则仍看不到删除行。
3. **`--diff-filter` 口径在三个脚本间不一致**（`triage.sh` 用 ACMR、`check-scope.sh`/`check-spec.sh` 不带 filter）。建议统一为"ACMRD"，并在 `triage-rules.md` §2 写明"删除同样计入文件集与行数"，避免下次再漂。
4. **文档数字反复过期是系统性问题**：本期已出现 4 处（M10/M11/自测例数/变更清单）。建议把"命令表'最后实测'列"纳入 M11 的巡检对象（`check-doc-freshness.sh` 现在只查路径存在性，不查数字）。
5. **spec 人签仍为 `____`**：M15 判级 + spec 门禁都已就绪，但第一处人批准点尚未点亮；在其签署前，本任务按手册第四部分 ① **不得进入 slow lane ② 的完成态**（②已起草、人审未签）。
6. **`docs/qa/` 未纳入本轮写入范围**，且 `metrics.md` §3.5 采集命令 `grep -rn '^- 通道：' docs/agents/cards/*.md` 未来会同时匹配到模板（`cards/TEMPLATE.md` 无 `^- 通道：` 行，已确认不会误计）。

---

# 11. 二轮复验（v2，2026-11-26）

> 复验对象：工程师按 D-01～D-11 的返工 + 架构师 **S-1.3**（路径类规则的重命名口径）。
> 方法同 v1：**自建临时 git 仓重造用例，不采信工程师 selftest**；本轮额外加了"安全闸"（见 §11.1）。
> 判据提醒已执行：`git mv` 普通组件**必须仍 fast**，若 S-1.3 把所有重命名都升 slow，即判过度拦截（假阳）。

## 11.1 工作区事故声明（先说，不藏）

**发生了什么**：本轮起初我把测试台的建仓函数写成了 `d=$(mkcase2 …)`——命令替换进子 shell，函数内的 `cd` 对父 shell 不生效，于是后续 `git rm` / `git add -A` / `git commit` **落在了源仓**。结果：① 删除了 `src/state/fontStore.ts`；② 一次 `git rm -q src/lib/d*.ts` 的通配匹配到真实源码，删掉 6 个 `src/lib/d*.ts`；③ 产生 2 个误提交（`3bdf5dc`、`7c69e5f`），把当时全部未跟踪治理文件一并提交。

**恢复动作（已全部完成并逐项校验）**

| 步骤 | 命令 | 结果 |
|---|---|---|
| 1 | `git reset --mixed 3b2c3a9` | HEAD 回到 `3b2c3a9`（工作区不动，治理文件内容不丢） |
| 2 | `git checkout -- src/lib src/state/fontStore.ts` | 6 个 `src/lib/d*.ts` + `fontStore.ts` 从 HEAD 原文恢复 |
| 3 | `rm -f src/lib/d{1..12}.ts src/components/B.tsx` | 清掉我注入的临时文件 |

**校验结果（全部通过）**

- `git log -1` = `3b2c3a9`；`git status --porcelain` 与事故前**逐行一致**（6 修改 + 7 未跟踪）；`git diff --stat HEAD` = **155 insertions / 27 deletions**，与事故前同一数字。
- `src/lib` 文件数 **84**（事故中降到 78）；`src/state/fontStore.ts` **6124 行**，与 HEAD 一致。
- `git status -- src src-tauri tests tools` → 空。
- **18 个治理产出逐文件 `git show 3bdf5dc:<path> | diff - <path>` 全部"一致"**（含 `.spec/`、`scripts/`、`cards/`、`AGENTS.md`、`CHANGELOG`、`STATE`、`INDEX`、`inventory`、`metrics`、`gates-map`、`triage-rules`、本报告）→ **事故没有损坏任何交付物**。
- **遗留**：两个误提交对象仍在 reflog（`HEAD@{1}` `7c69e5f`、`HEAD@{2}` `3bdf5dc`），已不可达。是否 `git reflog expire --expire=now --all && git gc --prune=now` 清掉，请主理人定（我不擅自动 git 历史）。
- **改进**：后续用例的建仓函数加了硬安全闸——`basename(git rev-parse --show-toplevel) == 用例名` 且 toplevel **不含 `FontManager`**，否则 `exit 9` 拒绝执行；本文所有数据均在新测试台（`/tmp/qa-p2/cases3`）产出。

## 11.2 A · 删除与重命名专项（10 例 + 2 例补充，全部自建）

| # | 用例 | 期望 | EXIT | 输出首行（原文） | 判定 |
|---|------|------|------|------------------|------|
| A1 | `git rm src/state/fontStore.ts` | slow + S1 点名该路径 | 1 | `判级：slow（命中 S1 承重墙 src/state/fontStore.ts；base=HEAD；rules=S-1.3）` | ✅（v1 时为 fast，**确已修复**） |
| A2 | 删 12 个文件 | slow，S7 文件数 ≥12 | 1 | `判级：slow（命中 S7 规模 12 文件/12 行；…）` | ✅ |
| A3 | 删**非承重墙**但含 `perm_for(` 的文件 | slow + S6（靠基线原文） | 1 | `判级：slow（命中 S6 权限/迁移 perm-helper.ts:1；…）` | ✅（证明 `git show <base>:<path>` 分支真的生效，不是扫空内容） |
| A4 | `git mv src/state/fontStore.ts src/state/fontStore2.ts` | slow + S1 **点名旧路径** | 1 | `判级：slow（命中 S1 承重墙 src/state/fontStore.ts；…）`；规模 `2 文件/2 行`；**证据里没有 fontStore2** | ✅ |
| A5 | `git mv src/components/A.tsx src/components/B.tsx` | **fast**（不得过度拦截） | 0 | `判级：fast（未命中 S1–S12；diff 2 文件/2 行；…）` | ✅ |
| A6a | 先改内容再 `git rm -f` 承重墙 | slow，不得崩 | 1 | `判级：slow（命中 S1 承重墙 src/state/fontStore.ts；…）` | ✅ |
| A6b | 重命名 + 改内容含 `perm_for(` | slow | 1 | `判级：slow（命中 S6 权限/迁移 B.tsx:2；…）` | ✅ |
| A6c | `rm` 一个**未跟踪**文件（不在 base） | 不得崩、结论合理 | 0 | `判级：fast（…diff 0 文件/0 行…）` | ✅（未跟踪文件本就不在 diff，合理） |
| A6d | `git mv` 一个 `docs/` 下文件 | **fast**（S-1.3 不得把文档重命名升 slow） | 0 | `判级：fast（…diff 2 文件/6 行…）` | ✅ |
| A6e | 删 `data/seed.json` | slow + S9（全局路径口径对删除同样生效） | 1 | `判级：slow（命中 S9 运行数据 seed.json:1；…）` | ✅ |
| A7 | 删 `src/design/tokens.css` | slow（S1 + 内容级 S11 对删除行也生效） | 1 | `判级：slow（命中 S1 承重墙 src/design/tokens.css；S11 动效令牌 tokens.css:1；…）` | ✅ |

**专项结论：10/10（含 A7 共 11/11）符合预期**。两个最关键的判据都成立：① 承重墙"换个名字搬走"被拦且**证据指旧路径**；② 普通组件重命名、`docs/**` 重命名**仍是 fast**——S-1.3 没有把重命名一刀切成 slow（无过度拦截）。

## 11.3 实现口径核对（规则写死"唯一取法"）

| 检查 | 命令 | 结果 |
|------|------|------|
| `--no-renames` 出现处 | `grep -n "no-renames" scripts/triage.sh` | 4 处代码：`:107`（`-U0` 记录流）、`:116`（文件集）、`:131`（`--diff-filter=D` 取删除集）、`:530`（`--numstat` 行数）；另 3 处为注释 |
| 是否偷用第二种取法 | `grep -n "diff-filter=R\|--summary\|--find-renames"` | **零命中**（仅 `:28` 注释里作为"禁止"提及） |
| 删除内容来源 | 代码阅读 `:169-173` | `git show "${BASE_REF}:${f}"` 按行打印，行号=基线原文行号，不重复计数 |
| 与其它门禁口径一致 | `check-scope.sh` / `check-spec.sh` 均不带 `--diff-filter` | 三者现在都能看见删除 ✅ |

## 11.4 B · 规则表 S-1.3 合规

| 检查项 | 实测 | 判定 |
|--------|------|------|
| 版本号 | `规则版本：S-1.3`（`triage-rules.md:7`） | ✅ |
| 行数 ≤140 | **112 行** | ✅ |
| 规则条数仍 12 | `S1 S2 S3 S4 S5 S6 S7 S8 S9 S10 S11 S12` | ✅ |
| §2 内零版本号字样 | `awk §2 \| grep 'S-1\.[0-9]'` → 无命中 | ✅ |
| §5 正反例 15 行（含 S1-r） | `S1 S1-r S2 S3 S4 S5 S6 S6-b S7 S9 S9-b S10 S11 S12 S8` = **15** | ✅ |
| §4 变更记录 4 行、每条有原因+影响面 | 行 65/66/67/68 = S-1.3 / S-1.2 / S-1.1 / S-1.0，五列表头齐全 | ✅ |
| §2 表下重命名备注 vs S1 单元格 | S1 单元格：`git diff --name-only --no-renames <base>` ∩ 路径表，并写"**`git mv` 的旧路径同样计入**，见下方备注"；备注块：「一律用 `git diff --name-only --no-renames <base>`…**禁止**改用 `--diff-filter=R --summary`」→ **两处口径一致** | ✅ |
| `gates-map.md` M15 版本引用 | `（S1–S12，S-1.3）…🟢 期 2 **已上线**（2026-11-26）` | ✅（D-09 同时关闭） |
| 已知副作用是否诚实标注 | 备注块写明"S7 文件数在重命名时由 1 计为 2（删 1 + 增 1）" | ✅（A5 实测 `2 文件/2 行` 与之一致） |

## 11.5 D-01～D-11 关闭矩阵

| 编号 | v1 问题 | 本轮实测 | 关闭 |
|------|---------|----------|------|
| **D-01** P0 | 删除一律漏判 | A1/A2/A3/A4/A6a2 全部 slow 且证据正确；selftest 新增 `D1/D2/D3` 三例 | ✅ |
| **D-02** P1 | CHANGELOG 例数 26 | `CHANGELOG:24,37` = **35**（"截至 2026-11-26 实测"）；`CHANGELOG:9` 把 `rules=S-1.0` 显式标注"**M15 上线当次实测输出为** … 历史记录，勿改" | ✅ |
| **D-03** P1 | S4 依赖区段不认 `}` | 改 `dependencies` 之后的 `"main"` → `判级：fast（…1 文件/2 行…）` EXIT 0 | ✅ |
| **D-04** P2 | S4 证据点错包名 | 加 `axios` → `判级：slow（命中 S4 依赖 package.json:+axios；…）` | ✅ |
| **D-05** P2 | M10/M11"最后实测"过期 | `AGENTS.md:35` = `72 行`（实测 72）；`:36` = `54 条路径引用、0 失效`（实测 54）；`gates-map.md:35/36` 同步为 **72** / **54** | ✅ |
| **D-06** P2 | INDEX 6 处裸路径 | 按本页约定逐条 `test -e`：**41 个路径 token 全 OK、0 MISS**（2 个占位符 `SKIP`） | ✅ |
| **D-07** P2 | 影响分析卡数字 | 「命令表 +2 行、指针 **+2 条**」「修 **2 条**失效描述」已改对；文件数 **18** 与实测一致；但**行数写 2315，实测 2348**（含本 QA 报告 254 行；不含则为 2094）→ 转 **D-13** | ⚠️ 部分 |
| **D-08** P2 | 重判标签混淆 S-1.1/S-1.2 | 卡 `:31` 现为 `rules=S-1.2）← S-1.2 重判（S-1.1 已收窄 S6/S9 扫描范围：文档假阳消失，只剩自测夹具命中）` | ✅ |
| **D-09** P2 | gates-map M15 🟡 与备注矛盾 | 现为 🟢 + "期 2 已上线（2026-11-26）" + 版本 S-1.3 | ✅ |
| **D-10** P2 | `rules=S-1.0` 现况读感 | 见 D-02 行（已显式标历史） | ✅ |
| **D-11** P2 | inventory 诈尸措辞 | `inventory.md:86` 重写为「**【已整体作废】本条红线不成立**…整条作废、**不存在仍有效的"前半段"**，任何人不得据此阻止治理文件入库」 | ✅ |

**历史留痕未被改写（重点核对）**：卡 `:30` `rules=S-1.0` 首判行**原样仍在**（S7 仍是当时的 `16 文件/1831 行`），`:31` 重判行 `rules=S-1.2` 亦原样；现行通道行是 `rules=S-1.3` 的**新行**，三者并存符合 S-1.2 §1"旧行原样保留、重判另起一行"。

## 11.6 D-03/D-04 的 S4 行为复验（临时仓）

| 用例 | EXIT | 输出首行 | 判定 |
|------|------|----------|------|
| 改 `dependencies` **之后**的 `"main"` | 0 | `判级：fast（未命中 S1–S12；diff 1 文件/2 行；…）` | ✅ |
| 在 `dependencies` 内**真实加包** `axios` | 1 | `判级：slow（命中 S4 依赖 package.json:+axios；…）` | ✅ |
| 只改 `"scripts"` | 0 | `判级：fast（…）` | ✅ |
| 新增 `"exports"` 字段（deps 之后） | 0 | `判级：fast（…）` | ✅（花括号配对修法对"新增键"也成立） |
| devDependencies **版本升级** `typescript ^5.4→^5.5` | 1 | `判级：slow（命中 S4 依赖 package.json:删除 typescript；…）` | ⚠️ 通道对（slow），但**证据措辞错**：升级不是删除 → **D-12** |

## 11.7 D · 边界与门禁复跑

| 项目 | 结果 | 判定 |
|------|------|------|
| `triage-selftest.sh`（自己跑一次） | `PASS 35 / FAIL 0（共 35 例）`，EXIT 0；含 `D1 删除承重墙→S1`、`D2 删 12 文件→S7`、`D3 删含 perm_for( →S6`、`D4 改 main→区段`、`S1-r+ git mv 承重墙`、`S1-r- git mv 普通组件→fast` | ✅ |
| M1（期 2 卡） | `范围内：17 个文件；范围外：1 个文件` + `✗ docs/qa/phase2-acceptance-2026-11-26.md`，EXIT 1 | ✅ **设计内**（验收物不进实施预算，越界恰好 1 个） |
| M10 | `72`（<150） | ✅ |
| M11 | `检查 54 条路径引用，无失效引用` EXIT 0 | ✅ |
| G1（`node check-locales.mjs`） | 9 语言 100% + `OK`，EXIT 0 | ✅ |
| G3（`node --test`） | `# tests 517 / # pass 516 / # fail 0 / # skipped 1`，EXIT 0（未下降） | ✅ |
| `src/` `src-tauri/` `tests/` `tools/` 改动 | `git status` 空 | ✅ |
| `ci.yml` `release.yml` `agent-gates.yml` `.gitignore` `package.json` `pnpm-lock.yaml` `Cargo.toml` `Cargo.lock` | 全部 `0 diff` | ✅ |
| 手册文件 | mtime `18:10:30`（早于本轮全部产出），未修改 | ✅ |
| `triage-rules.md` / `gates-map.md` 是否只由架构师改 | mtime `22:05:10` / `22:05:13`，**早于**工程师 `triage.sh 22:05:40` 起的改动；内容含 S-1.3 变更记录且与 §2 一致 | ✅（弱证据：二者为未跟踪文件，git 给不出 diff；mtime 与内容归属一致，未发现工程师范畴外改写痕迹） |

## 11.8 版本号单源（新增检查，防再次漂移）

| 位置 | 现状 | 判定 |
|------|------|------|
| `AGENTS.md:67` | 「版本号**以该文件首行为准，此处不维护副本**」 | ✅ |
| `docs/agents/INDEX.md:24` | 「**唯一权威副本**；版本号以 `triage-rules.md` 首行为准，别处不维护副本」 | ✅ |
| `STATE.md:29` | 「版本号以该文件首行为准，本文件与 AGENTS/INDEX 都不维护副本——每升一版改一处」 | ✅ |
| `grep -n 'S-1\.[0-9]' AGENTS.md INDEX.md STATE.md` | 仅 3 处，且都是**变更归因/特性名**（如"重命名判级（S-1.3）"），**无"当前版本 = S-1.x"的副本声明** | ✅ |

## 11.9 新发现缺陷（2 项，均 P2，不阻断）

| 编号 | 严重度 | 位置 | 问题 | 建议 |
|------|--------|------|------|------|
| **D-12** | P2 | `scripts/triage.sh`（`s4_manifest` ② 退化分支） | 依赖**版本升级**时报 `S4 依赖 package.json:删除 typescript`——升级不是删除，证据措辞与事实不符（通道判 slow 没错，只影响留痕可读性/M6 白名单核对） | ② 分支里若同一包名同时出现在 `+` 与 `-` 记录中，输出"修改 <包名>"而非"删除"；补 1 条 selftest（升级 → `修改 typescript`） |
| **D-13** | P2 | `docs/agents/cards/2026-11-26-phase2-impact.md:12` | 「返工后：18 文件 / **2315 行**」与实测不符：实测 **2348 行**（含 QA 报告 254 行）／不含 QA 报告 **2094 行**；差 33–221 行（应为 triage.sh 后续增长导致的旧快照） | 别手写数字：直接引 `triage.sh` 输出原文（`S7 规模 18 文件/2348 行`）并注明"含 docs/qa 验收物"或不含的口径，二者择一并写清 |

## 11.10 最终判定与路由

- **判定：通过（Pass）**。判级引擎的删除/重命名两类高危改动现已被正确拦截且证据点名旧路径；普通重命名仍走 fast（无过度拦截）；S-1.3 规则表自洽、口径唯一、与实现一致；D-01～D-11 中 **10 项全关闭、1 项部分关闭**（转 D-13）。
- **路由：NoOne**（无返工）。D-12 / D-13 为 P2 观察项，**不阻断 commit**；若工程师顺手改（各一行）更好，但无需再开一轮验收。
- **提交前唯一待人工动作不变**：`.spec/governance-phase2/spec.md` 的 `人签：____`（第一处人批准点）+ S12 双人批准；本报告按 §10.1 由主理人单独提交或在卡内补「允许新增」。

## 11.11 遗留风险（v2 更新）

1. **事故复盘的教训**：临时仓脚本凡"建仓 + cd"必须直接调用（不能放命令替换里），并加 toplevel 断言。已在本轮测试台落地；建议把这条写进 `docs/agents/playbooks/` 的 QA 自检清单（下次验收前读）。
2. **D-12 的同类面**：`s4_manifest` 除升级误标"删除"外，若一次改动里既有升级又有新增，证据只报第一条新包（其余靠"共 N 处"提示）——够用，但白名单核对时需看明细。
3. **D-13 的根因是"手写数字"**：本期已出现两次（M10/M11、影响分析行数）。建议 governance 文档里凡"实测"数字一律给"命令 + 输出原文"，或直接引用脚本输出，不再手工誊写。
4. **S6/S9 夹具自命中**仍在（`triage-selftest.sh:278/342`），已按架构师裁定不修、留痕在 `gates-map.md §3 #8`；S-1.3 未动它，属预期。
5. **`git mv` 的 S7 计数**：重命名按 1→2 计（已在规则备注里声明），大批量重命名会更快触发 S7——这是有意保守，非缺陷；但若未来做"整目录搬迁"，需在 slow lane ② 里说明。
