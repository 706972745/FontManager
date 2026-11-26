# 期 0 文档体系验收报告（QA 独立复验）

> 验收人：QA（严过关）。团队：software-fontmanager-22f7。
> 验收对象：工程师（寇豆码）任务 #3「落盘手册第〇部分文档体系」。
> 复验原则：**不采信工程师自检结论**，全部独立复跑、自造用例、贴原始输出。
> 仓库：`FontManager`（v2.8.0，commit `6e9516b`，branch `main`）。
> 权威标准：`终-大型项目AI-Agent可控开发操作手册-交付版.md`（只读，未改）。
> 复验日期：2026-11-26。

---

## 0. 总体结论

**有条件通过（Conditional Pass）**。文档 + 脚本 + CI 骨架真实落地且脚本/门禁功能可复现，无 P0/P1 缺陷；
存在 **2 项 P2 文档准确性/完整性缺陷**（均为轻量文案修正，不涉及源码逻辑），建议工程师返工后即可视为全过。
**路由判定：Engineer 返工（P2 文案修正）**——非源码 bug，非 QA 测试方法问题。

- 12 项清单：**9 项 ✅ 通过｜1 项 ⚠️ 部分通过（#5 CI 接线延期期3）｜2 项 N/A（#7 分支保护/#9 无 CLAUDE.md）**
- 缺陷：**2 项**，最高严重度 **P2**
- 脚本/门禁：两个脚本 `bash -n` 通过，自造 4 组用例全部符合预期，金丝雀隔离区拦截成功
- 边界/破坏性：**零已跟踪文件改动**（无 `M`），`src/`、`src-tauri/`、`ci.yml`、`release.yml` 零改动，主工作区无污染

---

## 1. 环境事实核对（AGENTS.md 声称 vs 实测）

| 项 | 文档声称 | 实测 | 判定 |
|---|---|---|---|
| node 版本 | 系统 Node v22.22.2 | `node -v` → `v22.22.2` | ✅ 一致 |
| 包管理器 | pnpm 10.33.0（不在 PATH，便携） | `packageManager=pnpm@10.33.0`；`pnpm` 不在 PATH | ✅ 一致 |
| engines | Node ≥24 | `engines.node=">=24"` | ✅ 一致 |
| 前端测试文件数 | 65 | `ls tests/*.test.ts \| wc -l` → `65` | ✅ 一致 |
| `test` 脚本 | `node --test "tests/**/*.test.ts"` | package.json 实际定义相同 | ✅ 一致 |
| `i18n:check` 脚本 | `node check-locales.mjs` | package.json 实际定义相同 | ✅ 一致 |
| cargo | 便携 cargo 1.100.0（不在 PATH） | 不在 PATH；便携 `cargo 1.100.0 (3acc79c0c)` 可调用 | ✅ 一致 |
| 无 CLAUDE.md/.cursorrules | 实测无 | 仓库根无该文件 | ✅ 一致 |

---

## 2. 手册第〇部分 12 项清单逐项判定

| # | 手册完成判据 | 结果 | 证据原文 |
|---|---|---|---|
| 1 | AGENTS.md 存在且 <150 行 | ✅ | `wc -l AGENTS.md` = **62** 行（<150）；含定位/命令/红线/指针四节 |
| 2 | DECISIONS.md 含 ≥3 条带日期历史决议 | ✅ | **10 条**决议，全部 `- 【YYYY-MM-DD】…（来源：…）`；倒序（2026-11-26 → 2026-11-07） |
| 3 | STATE.md 存在 | ✅ | 22 行，附录 F 五字段齐全（目标/约束/已做决策/下一步/上下文健康度） |
| 4 | load-bearing.md 每条含 文件+不变量+下游功能 | ✅ | LB-01~LB-10 每条均含「不变量」「下游受影响功能」+ 代码实证 + grep 证据 |
| 5 | 门禁金丝雀：注入坏 diff，**CI 能拦** | ⚠️ 部分 | 金丝雀 patch 隔离区 apply → `check-scope.sh` 退出码 **1** 并列出 `DebugOverlay.tsx`（本地拦截成立）。**但 M1 `check-scope.sh` 未接入任何 workflow**（`agent-gates.yml` 仅 M10/M11，`ci.yml` 只 check），无 canary CI job → "CI 能拦"仅本地证实。见缺陷 D-02 |
| 6 | CODEOWNERS 清单内每个路径都有 owner | ✅ | 17 条路径全部有 owner（`@706972745` 兜底）；17 条路径文件**全部真实存在**（循环校验 0 缺失） |
| 7 | 建分支保护（GitHub 设置） | N/A | 人工动作（GitHub 仓库设置），非代码交付物；STATE.md 已列为期 0 剩余人工动作 |
| 8 | rules/、playbooks/ 目录存在 | ✅ | `docs/agents/rules/render-guard.md` + `docs/agents/playbooks/`{impact-analysis,change-budget,regression-suite}.md 均存在 |
| 9 | 若已有 CLAUDE.md/.cursorrules 则单源投影 | N/A | 实测**无** CLAUDE.md/.cursorrules；AGENTS.md L36 已注明"未来引入须走单源投影" |
| 10 | 第一条业务规则含执行者字段 | ✅ | `render-guard.md` 含「机械执行者：`tests/bootBoundary.test.ts`（3 断言组，实测 3 pass）」 |
| 11 | CHANGELOG-agent.md 存在 | ✅ | 46 行，含日期+做了什么+涉及文件 |
| 12 | CI 挂「AGENTS.md 行数 / 规则引用已删代码」两个巡检 job | ✅（待推送验证） | `agent-gates.yml` 含 `m10-agents-md-budget`（<150 行）+ `m11-doc-freshness`（`check-doc-freshness.sh`）。本地无法执行 Actions，标"待推送验证"（非缺陷） |

---

## 3. 格式合规（对照手册附录）

| 附录 | 要求 | 结果 | 证据 |
|---|---|---|---|
| G | AGENTS.md 含 定位/命令/红线(每条挂执行者)/指针 | ✅ | L3 定位；L5 `## 命令`；L38 `## 红线`（每条括号内执行者）；L53 `## 指针` |
| H | DECISIONS.md 格式/倒序/红线节/Done 标准节 | ✅ | 10 条 `【日期】…（来源）`；倒序；`# 红线`（8 条）；`# Done 标准`（6 勾选项） |
| F | STATE.md 五字段 | ✅ | 目标 / 约束(写入范围/非目标) / 已做决策 / 下一步 / 上下文健康度 |
| C+2.2 | render-guard.md 六字段 | ✅ | 规则(标题) / 为什么 / 影响范围 / 机械执行者 / 陷阱 / 最后触发（2026-11-26） |
| A | impact-analysis.md 结构 | ✅ | 直接影响 / 间接影响 / 公共调用方贴 grep / 权限数据隔离 / 回归项挂 CI / 人审 |
| B | change-budget.md 任务卡字段 + 可被 check-scope 解析 | ✅ | 通道/写入范围/允许新增/验收标准/证据/禁止/越界后果；**直接喂模板给 check-scope.sh，成功解析出 3 条模式**（`src/xxx/a.ts`,`src/xxx/b.ts`,`tests/xxx/a.test.ts`） |

---

## 4. 脚本真实验证（自造用例，贴原始输出）

### 4.1 `bash -n` 语法
```
=== bash -n check-scope.sh === EXIT=0
=== bash -n check-doc-freshness.sh === EXIT=0
```

### 4.2 check-scope.sh（M1 越界）
| 用例 | 构造 | 期望 | 实测 |
|---|---|---|---|
| A 正常 | 任务卡写入范围覆盖当前 18 个改动 | 0 | `[check-scope] 通过：18 个改动文件全部在写入范围内` **EXIT=0** ✅ |
| B 越界 | 任务卡只写 `AGENTS.md`,`STATE.md` | 1 | 打回，`范围内：2；范围外：16`，逐条列出越界文件 **EXIT=1** ✅ |
| C 缺字段 | 任务卡无「写入范围」 | 2 | `错误：任务卡缺「写入范围」字段…按失败处理` **EXIT=2** ✅ |
| 模板一致性 | 直接喂 `change-budget.md` | 能解析 3 模式 | `写入范围模式（3 条）：src/xxx/a.ts / src/xxx/b.ts / tests/xxx/a.test.ts` ✅ |

### 4.3 check-doc-freshness.sh（M11 新鲜度）
```
干净状态： [check-doc-freshness] 巡检文档：2 个 ；通过：检查 38 条路径引用，无失效引用  EXIT=0  ✅
反击测试： 在 render-guard.md 注入 `src/__ghost__/ghost.ts`
           ✗ docs/agents/rules/render-guard.md:9 引用了不存在的路径：src/__ghost__/ghost.ts
           失败：检查 39 条路径引用，1 条失效   EXIT=1  ✅
           （测后已恢复，diff 对比无差异）
```

### 4.4 金丝雀（M12）隔离区验证（未污染主工作区）
```
git worktree add --detach /tmp/fm-canary HEAD  → 应用 bad-diff-scope.patch → apply OK
隔离区跑 check-scope（写入范围仅 AGENTS.md）：
  ✗ src/components/__canary__/DebugOverlay.tsx
  结论：任务整体打回   EXIT=1   ✅ 门禁有效
清理：git apply -R → git worktree remove → 主工作区 git status 恢复原 8 项 ??（无污染）
```

---

## 5. 文档真实性抽查（防 AI 幻觉落盘）

### 5.1 DECISIONS 决议 × 历史来源（抽 3 条，日期+来源一致）
| 抽查 | DECISIONS 条目 | 回源核对结果 |
|---|---|---|
| #1 | 2026-11-26 多软件共用插件库契约 | `docs/多软件共用插件库.md`：L10/11 `Manager-Plugin`/`Manager-Workshop`、L13 "2026-11-26 改名"、L20/21 `FM`/`AM` 前缀、L39/40 `by-app/fm\|am.json`、L14 "不依赖 301" → **完全一致** ✅ |
| #9 | 2026-11-14（11-19 修订）插件中心 | `插件市场方案.md`：L3 "v3.4（2026-11-19 上传改接线）"、L8/9 匿名上传取消、L17 非上传者不可删除、L18 不做安装计数、L28 设备码登录 → **完全一致** ✅ |
| #10 | 2026-11-07 同步模型 | `GitHub同步实现文档.md`：L17 仓库不存 manifest、L18 Git Data API CAS（force:false）、L19 旧 asset 7 天后删、L22 每设备只往 ops/<deviceId>/ → **完全一致** ✅ |
> inventory.md §3「10 条已确认决议」与 DECISIONS.md 10 条 **一一对应**（日期、来源、语义均对得上）。

### 5.2 load-bearing.md grep 证据 × 重新实测（抽 4 条）
| 条目 | 文档声称 | 重新 grep 实测 | 判定 |
|---|---|---|---|
| LB-02 | `useFontStore` 共 48 个文件 | `grep -rln "useFontStore" src \| wc -l` → **48** | ✅ 精确 |
| LB-04 | `parser::` 引用 130 处 | `grep -rn "parser::" src-tauri/src --include=*.rs \| wc -l` → **130** | ✅ 精确 |
| LB-01 | main.tsx:10/48/50, BootErrorBoundary.tsx:25, tests:18/23 | 实际行号**逐条命中** | ✅ |
| LB-05 | perm_for: 444/639/1639/3572/3573；every_route_is_gated @3715 | `sed -n 3715p` → `fn every_route_is_gated()`；perm_for 关键行全部命中 | ✅ |

### 5.3 门禁命令 × 实际执行（抽 2+ 条实跑）
| 门禁 | 文档声称 | 实测输出关键行 | 判定 |
|---|---|---|---|
| G1 `node check-locales.mjs` | "OK，逐语言 1334/1334" | 8 个非 en 语言**全部 complete**；`OK` EXIT=0。但各语言键数**并非全是 1334**（de1351/es1368/fr1368/pt-BR1368/ru1385/ja,zh-CN,zh-TW 1334） | ⚠️ 数字不准，见 D-01 |
| G2 `tsc && vite build` | "✓ built in 5.52s" | `✓ built in 7.49s`（成功；秒数随机器波动） | ✅ 成功（时间差异属正常） |
| G3 `node --test "tests/**/*.test.ts"` | "517 tests / 516 pass / 1 skip / 0 fail" | `tests 517 / pass 516 / fail 0 / skipped 1` | ✅ **完全一致** |
| G6 `check-silent-paths.mjs` | "FAIL 0 · WARN 2 · PASS" | `结果：FAIL 0 · WARN 2 · PASS` EXIT=0 | ✅ 一致 |
| G7 `route-c.mjs --assert-on` | "输出 on，退出码 0" | 输出 `on` EXIT=0 | ✅ 一致 |
| G4 `cargo metadata --locked --no-deps` | "实测 EXIT 0" | 便携 cargo 1.100.0，`meta_exit=0` | ✅ 一致（G4/G5 全量 cargo check/test 需 MSVC，文档已如实标注"需 MSVC 环境"，非虚报） |

---

## 6. 边界与破坏性检查

| 检查项 | 结果 | 证据 |
|---|---|---|
| 已跟踪文件被修改（M） | ✅ 无 | `git status --short` 仅 8 项 `??`（新增），无 `M`/`D` |
| `git diff --stat` | ✅ 空 | 无输出（已暂存+已提交均零差异） |
| `src/`、`src-tauri/` 零改动 | ✅ | `git status -- src src-tauri` 无输出 |
| `ci.yml`、`release.yml` 零改动 | ✅ | `git status -- .github/workflows/ci.yml .github/workflows/release.yml` 无输出 |
| `agent-gates.yml` YAML 结构 | ✅ 可解析 | 无 TAB、缩进全 2 倍数；顶层键 `name/on/permissions/jobs` 齐全；两 job `m10/m11` 各含 runs-on+steps+checkout@v4 |
| 手册原文件被改 | ✅ 未改 | 手册在仓库外（`git ls-files` 无该文件），且全程只读 |
| 金丝雀/临时测试未污染主工作区 | ✅ | worktree 测后清理，git status 恢复原 8 项；render-guard.md 测后 diff 无差异 |

---

## 7. 缺陷清单

| 编号 | 严重度 | 文件 | 问题 | 修复建议 |
|---|---|---|---|---|
| **D-01** | **P2** | `AGENTS.md` L23 | G1 行"最后实测"写「逐语言 1334/1334」，**与实际输出不符**：8 个非 en 语言全部 complete，但键数各异（de1351/es1368/fr1368/pt-BR1368/ru1385/ja·zh-CN·zh-TW 1334）。状态"OK"正确，但数字是错的，违反手册"文档写的与实际输出必须一致" | 改成「逐语言全部 complete（覆盖率 100%）」或直接贴实际逐语言键数；不要用一个固定数字概括 |
| **D-02** | **P2** | `agent-gates.yml` / `scripts/check-scope.sh` / `ci.yml` | 第〇部分 #5 完成判据是"注入坏 diff，**CI 能拦**"，但 M1 `check-scope.sh` **未接入任何 workflow**（`agent-gates.yml` 仅 M10/M11，`ci.yml` 只 check），`scripts/canary/` 无对应 CI job，"CI 能拦"目前仅在本地脚本层证实。属 roadmap 期0→期3 的**明确延期**（canary README 已写明期0 不新增 scheduled 流水线），但与手册 #5 字面判据有落差 | 二选一：①在 `AGENTS.md`/`STATE.md` 明确标注"M1 CI 接线延期期3，当前仅本地/脚本可用"；②期0 补一个 `canary.yml`（workflow_dispatch + schedule），job 内 apply 坏 diff 跑 check-scope 断言退出码=1 |

> 说明：以下为**非缺陷**记录项（不影响通过，仅登记）：
> - CODEOWNERS owner 全为 `@706972745` 兜底：完成判据"每个路径都有 owner"**已满足**；模块级负责人精细化列为**待人工配置**（建议期1 前指定）。
> - `agent-gates.yml` 未能在本机执行 Actions：**待首次推送验证**（非缺陷）。
> - G4/G5（cargo check/test --lib）未跑全量：AGENTS.md **如实标注"需 MSVC 环境"**，并给可跑的 `cargo metadata` 实测 EXIT 0，属如实而非虚报。
> - `roadmap.md` 期2 曾写"18 个路径"：**已修正为 17**（roadmap L85 = 17；CODEOWNERS=17；load-bearing 末尾=17，三者一致），已闭环，不记缺陷。
> - G2 构建秒数 5.52s vs 实测 7.49s：计时值随机器波动，非判据，仅记录。

---

## 8. 智能路由判定

**路由：Engineer 返工（P2 文案修正）**

- 判定依据：
  - D-01、D-02 属**交付物（文档）**问题，非源码逻辑 bug，非 QA 测试方法问题。
  - QA 侧全部用例行为符合预期（无测试方法错误需自修）。
  - 无 P0/P1 阻断缺陷；核心交付物（AGENTS/DECISIONS/STATE/CODEOWNERS/rules/playbooks/两脚本/金丝雀/CI 巡检）**真实可运行、可复现**。
- 返工范围（轻量，不重跑脚本）：仅改 `AGENTS.md` G1 行数字（D-01）+ 补一句 M1-CI 接线说明或加 `canary.yml`（D-02）。修完即达"全过"。

---

## 9. 遗留风险

1. **CI 未实跑**：`agent-gates.yml` 的 M10/M11 两个 job 仅在本地以脚本等价验证，Actions 真实绿灯**待首次推送后确认**（尤其 ubuntu 下 bash 脚本行为、`wc -l` 换行差异）。
2. **M1 越界防线目前无自动化落点**：脚本可用但未挂 CI/pre-commit，实际开发中"越界改动"仍依赖人或手动跑脚本（期3 补）。
3. **CODEOWNERS 单点兜底**：所有承重墙路径指向同一 owner，分支保护开启"Require review from Code Owners"后仍能运转，但缺乏模块级责任分散，期1 前需人类指定。
4. **cargo 侧门禁未跑通全量**：G4/G5 依赖便携 MSVC 工具链，本机未跑通 `cargo check --all-targets` / `cargo test --lib`，Rust 侧回归证据仍缺（AGENTS.md 已如实标注"本地必跑"）。
5. **单源投影未建**（无 CLAUDE.md，N/A）：未来若引入多 Agent 工具配置，需补单源投影脚本 + M14 校验，否则会冒双规则漂移风险。

---

*本报告所有"实测"均为 QA 于 2026-11-26 在本机独立复跑所得；命令原始输出片段已内联引用，未转述为"已验证"。*

---

# 第二轮复验（D-01 / D-02 修复后）

> 复验人：QA（严过关）。工程师已返工 D-01/D-02 并声称 IS_PASS: YES。本轮**独立复验，不采信自检**。
> 关键差异：D-01 工程师给出比 QA 更严的更正（"脚本排除 en，只报 8 个文件"），须核实其对错。

## R2.1  D-01 复验 —— 结论：**关闭 ✅**

- **AGENTS.md L23 现状**：`9 个语言包（en.json 为基准，其余 8 个必须 complete）` ＋ `OK，8 个全部 complete 100%；各语言键数不同（de 1351 / es 1368 / ru 1385 等，含复数类别差异），以脚本输出为准`。
- **核实工程师"en 被排除"说法**：`check-locales.mjs` **第 50 行**：
  ```
  for (const file of readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "en.json")) {
  ```
  → **确凿：脚本显式排除 `en.json`（基准），只遍历其余 8 个。** 工程师说法**正确**，且比 QA 原报告"全部 complete"更精确（避免"9 个全部 complete"失真）。
- **独立重跑核对数字**（`node check-locales.mjs` EXIT=0）：
  ```
  de 1351/1351 · es 1368/1368 · fr 1368/1368 · ja 1334/1334 · pt-BR 1368/1368 · ru 1385/1385 · zh-CN 1334/1334 · zh-TW 1334/1334   全部 complete
  ```
  → 与 AGENTS.md 新文本（de1351/es1368/ru1385，8 个 complete）**逐字一致**。
- **判定**：D-01 **关闭**，无新缺陷。

## R2.2  D-02 复验 —— 结论：**关闭 ✅**

### 结构核对（`agent-gates.yml`）
| 项 | 实测 | 判定 |
|---|---|---|
| job 数量 | **3 个**：`m10-agents-md-budget`(L50)、`m11-doc-freshness`(L71)、`canary-m1`(L85) | ✅ |
| canary-m1 存在 | 是（L85，name「M12 金丝雀 · M1 越界门禁自检」） | ✅ |
| 触发 | `schedule` cron `"0 3 * * 1"`(L42) + `workflow_dispatch`(L43) | ✅ |
| job 级 if 语义 | `if: github.event_name == 'schedule' \|\| github.event_name == 'workflow_dispatch'`(L88) → **pull_request / push 事件下恒为 false，canary 被跳过**（语义核对，非仅看有无 if） | ✅ |
| YAML 结构 | 无 TAB、缩进全 2 倍数、顶层 name/on/permissions/jobs 齐 | ✅ |

### 补丁可干净应用
```
git apply --check bad-diff-scope.patch        → CHECK_OK EXIT=0
git apply --check bad-diff-silent-catch.patch → CHECK_OK EXIT=0
```
（HEAD 干净可应用；全程隔离 worktree `/tmp/fm-canary2`，测后 `git worktree remove`，主工作区零污染）

### 独立重跑 canary 三分支（自写断言脚本复刻 YAML step2，非用工程师模拟脚本）
| 分支 | 构造 | check-scope | 断言结果 | 期望 | 判定 |
|---|---|---|---|---|---|
| **a 正向** | 注入 scope 坏 diff + 卡 `index.html` | EXIT=1，清单含 `DebugOverlay.tsx` | `canary 通过`（job exit0） | 绿 | ✅ |
| **b 门禁放行** | 不注入补丁 + 卡 `index.html` | EXIT=0 | `GATE BROKEN 未被拦`（job exit1） | 红 | ✅ 证明断言非摆设 |
| **c 假红** | 注入 **silent-catch**（拦到错误文件 silentPref.ts），卡固定 `index.html` | EXIT=1，但清单**不含** `DebugOverlay.tsx` | `GATE BROKEN 报的不是预期文件`（job exit1） | 红 | ✅ 防假红生效 |

> 分支 c 说明：QA 首次误把 DebugOverlay 划进任务卡，触发 `grep` 命中"写入范围模式 ✓"行的**假阳**——但那是与 YAML 不一致的构造。按 YAML 真实配置（卡硬编码 `index.html`）重测，断言正确判红。"grep 应只匹配 `✗` 行"仅作**未来健壮性建议**（见遗留风险 #6），非当前缺陷（生产卡为固定 `index.html`，EXPECTED 永不出现在 ✓ 段）。

## R2.3  回归确认
| 项 | 命令/值 | 结果 |
|---|---|---|
| AGENTS.md <150 | `wc -l` | **62** ✅ |
| 两脚本语法 | `bash -n` ×2 | 均 EXIT=0 ✅ |
| M11 干净跑 | `check-doc-freshness.sh` | **39 条引用 0 失效**（较上轮 38 +1，因 AGENTS.md 补 canary 指针）✅ |
| 已跟踪改动 | `git status --porcelain --untracked-files=no \| wc -l` | **0** ✅ |
| src/src-tauri/ci.yml/release.yml | 同命令 subset | **0 改动** ✅ |
| CHANGELOG 返工条目 | `grep 返工\|D-01\|D-02` | 有「2026-11-26 · 返工修正（D-01/D-02）」段，逐条列明 ✅ |
| canary/README | `grep 已接线` | L44「怎么跑（CI，已接线）」+ L18 说明已接线 ✅ |

## R2.4  最终判定

**全过（NoOne）——期 0 文档体系验收通过。**

- 第一轮 2 项 P2 缺陷（D-01/D-02）**均已修复并经独立复验关闭**；无 P0/P1，无新增缺陷。
- 12 项清单维持 **9✅ + 1⚠️→现已补齐为 ✅**（#5 金丝雀 CI 接线完成）+ 2 N/A（#7 分支保护 GitHub 设置、#9 无 CLAUDE.md）。
- 智能路由：**NoOne（全过）**。

**遗留风险（不阻塞验收，转期 1/期 3 跟踪）**：
1. **CI 未实际推送运行**：`agent-gates.yml` 三个 job 均在本地等价验证，Actions 真实绿灯待首次推送确认（含 ubuntu 下 bash/`wc -l` 行为）。
2. **CODEOWNERS 单 owner**：17 条承重墙路径全指 `@706972745` 兜底，模块级负责人期待人工指定。
3. **M2/M6 类金丝雀未上线**：空 catch、幻觉包名补丁已备（`bad-diff-silent-catch.patch`），待期 2 接入 lint / 依赖白名单后接线。
4. **cargo 侧未跑全量**：G4/G5 依赖便携 MSVC，本机未跑通 `cargo check --all-targets`/`cargo test --lib`（文档已如实标注）。
5. **单源投影未建**（无 CLAUDE.md，N/A）：未来引入多 Agent 工具配置需补投影 + M14。
6. **（健壮性建议）canary 断言可更严**：现 `grep "${EXPECTED}"` 匹配整份输出，建议改为只匹配 `✗` 越界清单行，防未来任务卡写法变化导致假阳。

---

*第二轮复验所有"实测"均为 QA 于 2026-11-26 在本机独立复跑所得，不采信工程师自检结论。*
