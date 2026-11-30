# 任务卡：Round 3 收口（速览收起字重不跳 + A6 首批异步订阅）

> 来源：用户在 Round 2 后补充「收起字重，卡片会跳一下是速览界面才会出现」，并要求修完继续优化。Round 3 用共享 `FaceListExpansion` 把动画层与间距层拆开，修复主界面与速览同根问题；随后按文档优先级完成 A6 首批（非启动链异步订阅助手）。本卡只做证据与状态收口，不改业务源码。

- 通道：fast（未命中 S1–S12；diff 4 文件/200 行；base=`84b7dc0…`；rules=S-<unreadable>；规则文档首行 S-1.3）
- 写入范围: `STATE.md`, `CHANGELOG-agent.md`, `docs/agents/cards/2026-11-30-round3-closeout.md`, `docs/qa/2026-11-30-round3-collapse-a6-qa.md`
- 允许新增: `docs/agents/cards/2026-11-30-round3-closeout.md`, `docs/qa/2026-11-30-round3-collapse-a6-qa.md`
- S8=否
- 验收标准：
  1. STATE/CHANGELOG/QA 准确记录用户澄清「主诉是速览」、共享修复覆盖两处、QuickBar 高帧轨迹，不虚报 Settings 事件端到端已触发。
  2. 记录两张实现卡的 wb-exec job、M15/M1/spec、测试、门禁、安装包与真机证据。
  3. 用户复测清单聚焦速览收起跳变、主界面同根回归、A6 速览热键/焦点和字体预览。
  4. 不改业务源码、依赖、DTO、路由；不 commit/push；不上传 GitHub。
- 证据要求：M15、M1、M11；两张实现卡最终 M15/M1/spec 原文；G1–G7/M6/M2-M3/M10/M11 摘要；安装包 SHA-256；健康检查；QuickBar 高帧轨迹。
- 禁止：改代码/依赖/安装器；把 A8/A9/V3 等未做项写成完成；上传 GitHub。
- 越界后果：任务整体打回（M1 机械检查）。


## 收口记录

- M15（隔离 gate worktree）：`fast；diff 4 文件/200 行`，EXIT 0。
- M1：`通过：4 个改动文件全部在写入范围内`，EXIT 0。
- M11：92 条路径引用、0 失效，EXIT 0。
- 实现卡最终：速览跳变卡 M15 slow S7 `7 文件/520 行` + M1 + spec 五条全过；A6 卡 M15 fast `5 文件/333 行` + M1。
- 公共门禁：G1/G2/G3/G4/G5/G6/G7、M6、M2/M3、M10、M11 全过；前端 657/656/0/1，Rust 361/0/16。
- 安装包：9,835,788 B / SHA-256 `eba97a94…b756cb`；NSIS 静默安装 EXIT 0；health ok=true、families 4215、faces 6895、routeCount 66。
- 未 commit/push、未上传 GitHub。
