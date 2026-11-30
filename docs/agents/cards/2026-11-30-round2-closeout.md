# 任务卡：Round 2 收口（速览三处 UI + A5 + A7）

> 来源：用户 2026-11-30 20:34 截图反馈 + 明确要求「按照你的优先级建议继续优化，用 wb-exec 分派工作」。本卡只负责把三张实现卡的证据、安装包、真机复测和边界写清楚，不再改业务源码。

- 通道：待判级
- 写入范围: `STATE.md`, `CHANGELOG-agent.md`, `docs/agents/cards/2026-11-30-round2-closeout.md`, `docs/qa/2026-11-30-round2-optimization-qa.md`
- 允许新增: `docs/agents/cards/2026-11-30-round2-closeout.md`, `docs/qa/2026-11-30-round2-optimization-qa.md`
- S8=否
- 验收标准：
  1. `STATE.md` 覆盖为 Round 2 当前状态、证据、决策、待办，不把未验证项写成已完成。
  2. `CHANGELOG-agent.md` 追加本轮记录：三处 UI 修复、A5、A7、三张任务卡、wb-exec job、门禁、安装包/安装、真机交互和 A7 延迟。
  3. QA 报告给出用户可执行的复测清单，至少覆盖：速览 `20/20` 与星标、展开/收起动画、分组固定 chip 中性色、字体预览/滚动、A7 API 分页。
  4. 不修改业务源码、依赖、DTO、路由或视觉数值；不 commit/push；不上传 GitHub。
- 证据要求：M15、M1、M11、最终 git status；三张实现卡的 M15/M1/spec 输出；完整门禁输出摘要；安装包 SHA-256、安装后健康检查、真机截图路径。
- 禁止：改代码/依赖/安装器；把 A6/A8/A9 等未做项写成完成；上传 GitHub。
- 越界后果：任务整体打回（M1 机械检查）。

## 收口记录

- 通道：判级：fast（未命中 S1–S12；diff 4 文件/193 行；base=`5ac72d8e4035ce9e17017f08366fb56673ba5c0c`；rules=S-<unreadable>；规则文档首行 S-1.3）。
- M15（隔离 gate worktree）：`fast；4 文件/193 行`，EXIT 0。
- M1：`通过：4 个改动文件全部在写入范围内`，EXIT 0。
- M11：检查 92 条路径引用，0 失效，EXIT 0。
- 收口事实：UI/A5/A7 三张实现卡均有独立 M15/M1；A5/A7 spec 五条全过；G1–G7/M6/M2-M3/M10/M11 全过；NSIS 安装包和安装版健康检查通过；未 commit/push。
- 最终 diff 含 Round 2 源码/测试/spec/任务卡/QA/STATE/CHANGELOG，无未声明业务文件；用户复测清单见 QA 报告 §7。
