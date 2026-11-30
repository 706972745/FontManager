# 任务卡：优化 Batch 1 收口与安装验收

> 来源：Batch 1 代码已由 wb-exec 完成并经主控合并；本卡只记录门禁、真机交互、安装包/安装结果与用户复测清单，不再改业务代码。当前实现任务卡：`2026-11-30-optimization-batch1.md`。

- 通道：判级：fast（未命中 S1–S12；diff 5 文件/225 行；base=dbc6b98242c99d56e26dae6efc73b4ffdb0e690a；rules=S-<unreadable>；规则文档首行 S-1.3，unreadable 为本机 grep 多字节方括号既有问题）
- 写入范围: `STATE.md`, `CHANGELOG-agent.md`, `docs/agents/cards/2026-11-30-optimization-batch1.md`, `docs/agents/cards/2026-11-30-optimization-batch1-closeout.md`, `docs/qa/2026-11-30-optimization-batch1-qa.md`
- 允许新增: `docs/agents/cards/2026-11-30-optimization-batch1-closeout.md`, `docs/qa/2026-11-30-optimization-batch1-qa.md`
- S8=否
- 验收标准：
  1. `STATE.md` 覆盖为 Batch 1 当前状态、证据、决策、待办，不把未执行项写成已完成。
  2. `CHANGELOG-agent.md` 追加一条本轮记录，含 wb-exec job、改动域、门禁、打包/安装/真机证据和未执行边界。
  3. 实现任务卡补齐最终 G4/G5、生产构建、NSIS 打包、静默安装与真机交互证据。
  4. QA 报告给出可执行的用户复测清单，覆盖列表选择/右键/滚动、速览计数与复制、卡片/速览/样张版权徽标、复制 1.5s 反馈、CSS 等值/缩放回归。
  5. 不修改业务源码、依赖、DTO、路由或视觉数值；不 commit/push。
- 证据要求：M15 原始判级；M1 原始输出；M11 原始输出；最终 `git status --short`；构建/安装哈希与 `/api/v1/health`；QA 报告中的真机截图路径。
- 禁止：改代码/依赖/安装器/后端；把 A5/A6/A7/A8/A9 写成已完成；上传 GitHub。
- 越界后果：任务整体打回（M1 机械检查）。

## 收口记录

- M15（隔离收口 worktree，base=`dbc6b98242c99d56e26dae6efc73b4ffdb0e690a`，该 base 仅含 Batch 1 实现且未污染主仓历史）：`判级：fast（未命中 S1–S12；diff 5 文件/225 行；base=dbc6b98…；rules=S-<unreadable>）`，EXIT 0。
- M1（同一隔离 worktree/base）：`[check-scope] 通过：5 个改动文件全部在写入范围内`，EXIT 0。
- M11（同一隔离 worktree）：`[check-doc-freshness] 通过：检查 92 条路径引用，无失效引用`，EXIT 0。
- 本卡无业务源码变化；实现任务与真机验收证据见 `2026-11-30-optimization-batch1.md` / `../qa/2026-11-30-optimization-batch1-qa.md`。

