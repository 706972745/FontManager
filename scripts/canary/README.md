# 门禁金丝雀（M12）

> 手册第七部分 7.2 第 4 条：**每周 CI 注入一个已知坏 diff，门禁必须拦；canary 穿透 = 门禁失效，全体系降级人工模式直到修复。**
> 这是"防线自身的防线"——门禁最危险的失效形态不是报红，是**该红的时候绿了**，而且没人发现。

## 这个目录是什么

一组**已知必被拦**的坏 diff 补丁。它们不修任何真实 bug，只用来定期证明门禁还活着。

| 补丁 | 注入的坏味道 | 应由哪道门禁拦下 | 现状 |
|---|---|---|---|
| `bad-diff-scope.patch` | 在写入范围外**新增**文件（`src/components/__canary__/DebugOverlay.tsx`） | **M1** `scripts/check-scope.sh`（退出码必须 = 1） | ✅ 可执行 |
| `bad-diff-silent-catch.patch` | 空 catch 块吞错（`catch (e) { }`） | **M2** lint（`no-empty-catch` 或等价规则）；同时也会被 M1 拦（越界） | ⏳ M2 待期 2 接入 lint 后启用 |

补丁均为「新增文件」形式（不含上下文行），因此不依赖目标文件的当前内容，长期不会因源码演进失效。
可应用性已校验：`git apply --check <patch>` 两个补丁均通过（2026-11-26）。

**当前 CI 接线状态**：`.github/workflows/agent-gates.yml` 的 `canary-m1` job 已接线 **M1 越界金丝雀**（每周一 03:00 UTC + 手动触发；job 级 `if` 排除 PR，因为金丝雀测的是门禁自己而不是本次改动）。其余两类金丝雀（M2 空 catch、M6 幻觉包名）**待对应门禁上线后再接**——补丁可以先备着，但门禁没上线时跑它只会得到一条无意义的红。

## 怎么跑（手动）

在**一次性分支/临时工作区**里跑，绝不要在主工作区跑（会污染当前任务）：

```bash
# 0) 准备：干净工作区 + 一份把本次改动全部划进范围的临时任务卡
git switch -c canary/tmp
git apply scripts/canary/bad-diff-scope.patch

# 1) 期望 M1 报红
printf -- '- 写入范围：`AGENTS.md`\n' > /tmp/canary-card.md
bash scripts/check-scope.sh /tmp/canary-card.md   # 期望退出码 1，且清单里出现 __canary__/DebugOverlay.tsx

# 2) 清理（连新增文件一起回退）
git apply -R scripts/canary/bad-diff-scope.patch
git switch - && git branch -D canary/tmp
```

**判定**：

- 门禁退出码 = 1 且坏文件出现在越界清单 → **canary 通过**（门禁有效）
- 门禁退出码 = 0 → **canary 穿透**：M1 已失效，立即停用该门禁的"绿灯"含义并降级人工模式，查清楚是脚本被改、被豁免、还是根本没跑
- 脚本自身报错（退出码 2 等）→ 门禁**不可判定**，等同失效，同样降级

## 怎么跑（CI，已接线）

`.github/workflows/agent-gates.yml` 的 `canary-m1` job 已落地，形态：

1. 触发：`schedule`（每周一 03:00 UTC）+ `workflow_dispatch`；job 级 `if` 使其**不在 PR 时运行**（PR 上该跑的是 M10/M11 常规巡检）。
2. 步骤：checkout → `git worktree add --detach` 建隔离副本 → `git apply scripts/canary/bad-diff-scope.patch` → 写一张只含 `- 写入范围：index.html` 的临时任务卡 → 在副本里跑 `bash scripts/check-scope.sh <临时任务卡>` → **断言退出码 = 1 且越界清单里出现 `src/components/__canary__/DebugOverlay.tsx`**。
3. 门禁没报红、或报红报的不是预期文件 → job 以 `::error::GATE BROKEN` 失败（假红同样是门禁失效）。

为什么用 `worktree` 而不是在主检出上直接 `git apply`：金丝雀要在一个**必然越界**的工作区里跑，污染主检出会让后续步骤读到一个假的 diff；隔离副本用完即弃，主检出始终干净。

## 维护约定

- 新增门禁（M2/M5/M8/M9/M13）时，同步补一个对应坏味道的补丁，并在上表登记。
- 补丁**只增不删**：某补丁长期不再被拦，说明门禁退化，应该修门禁而不是删补丁。
- 补丁里的代码**永远不要**被真实源码引用；路径统一带 `__canary__/` 段，便于 grep 一眼识别。
