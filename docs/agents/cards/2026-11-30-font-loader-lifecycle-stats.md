# 任务卡：A5 字体加载生命周期复用 + 子集统计去重

> 来源：用户要求按主控优先级继续优化；A5 是优先级第一项。文档要求先钉住同 variant 多订阅者的 IPC/完成通知/hit-miss 计数，再收口 hooks 内部生命周期，不改 LRU、pin、repair、失败回退与加载队列。

- 通道：slow（规模预计 >500 行，S7；A5 中风险，需 spec + 影响分析）
- 写入范围: `src/lib/fontLoader.ts`, `src/lib/subsetRequestTracker.ts`, `tests/subsetRequestTracker.test.ts`, `.spec/a5-font-loader-lifecycle/spec.md`, `docs/agents/cards/2026-11-30-font-loader-lifecycle-stats.md`
- 允许新增: `src/lib/subsetRequestTracker.ts`, `tests/subsetRequestTracker.test.ts`, `.spec/a5-font-loader-lifecycle/spec.md`, `docs/agents/cards/2026-11-30-font-loader-lifecycle-stats.md`
- S8=否
- 验收标准：
  1. 同一 variant 的并发 `ensureListSubset` 只发起一次真实请求，所有订阅者共享同一 Promise；owner hit/miss 计数只加一次，后到的共享订阅者不得重复计数。
  2. 已缓存子集、明确不可子集、IPC 失败、产物加载失败四种路径仍保持既有命中/回退语义；失败仍回退完整字体，不能缺字，不能吞错。
  3. `useListFontCss` 对同一 `(face, chars, listName)` 的一次渲染/挂载只触发一次子集请求，不再由两个 effect 重复调用；listReady、fallback、LRU 淘汰后重载与卸载清理不变。
  4. `useFontCss` / `usePathFontCss` / `useListFontCss` 的公开签名与返回值不变；pin/监听订阅/time-to-ink 清理模板收口到同一内部 hook；pin 引用、LRU 上限、repair、并发解码队列、time-to-ink 口径不改。
  5. unhappy path：共享请求失败时所有等待者都走完整字体回退；晚到订阅者仍能拿到结果；卸载的订阅者不再 setState。
- 证据要求：G1–G7、M1、M2/M3、M6、M10、M11、M15；新增 `tests/subsetRequestTracker.test.ts`（并发单飞、独立 variant、失败、命中率）；全量 `pnpm test`；主控真机确认卡片/速览/样张字体预览不缺字，切换列表和滚轮后仍能重新加载。
- 禁止：改 DTO/schema/加依赖/改 LRU 容量或 pin 语义/改子集字符选择/整理无关代码/任何未列文件；不上传 GitHub。
- 越界后果：任务整体打回（M1 机械检查）。


## 影响分析（slow lane ②）

### 直接影响

- 修改 `src/lib/fontLoader.ts`，新增 `src/lib/subsetRequestTracker.ts` 与 `tests/subsetRequestTracker.test.ts`；无落盘格式变化。
- 公开三个 hook 的名称、参数、返回值保持不变；`faceStats()` 字段名保持不变。

### 间接影响

- 卡片主预览、速览条目、样张、字重行、详情预览共用这些 hook；失败必须继续回退完整字体，不能出现缺字。
- 不触运行数据、不触字体文件、不触权限/API/DTO；不改 LRU 容量、pin 引用、repair、加载队列。

### 回归测试项

- 同 variant 并发单飞 + owner 计数：`tests/subsetRequestTracker.test.ts`。
- 全量前端：`node --test "tests/**/*.test.ts"`。
- 真机：卡片/速览/样张预览加载、滚动后 LRU 淘汰再加载、失败回退、无控制台/日志异常。
- Rust 不受影响，但发版门禁仍跑 G4/G5 证明构建完整。


## 收口记录

- wb-exec job `cc5cd132214f`：done / exit 0 / violations=[]。执行体因同工作区并发任务报告 blockers；主控按路径复核，本 job 只改 3 个 owned 源/测试文件。
- M15（隔离 gate worktree，base=`2fc33d9…`）：`slow（S7 规模 5 文件/591 行）`，EXIT 1（慢通道预期）。
- M1（同 base）：`通过：5 个改动文件全部在写入范围内`，EXIT 0。
- spec（同 base）：9/9 字段、过期时间 2026-12-31、人签 IIEOzo 2026-11-30、触及承重墙 0 条，五条全过。
- 测试：`tests/subsetRequestTracker.test.ts` 6/6；全量 `645 tests / 644 pass / 0 fail / 1 skipped`；`tsc --noEmit` EXIT 0；G4 `cargo check --locked --all-targets` EXIT 0；G5 `361 passed / 0 failed / 16 ignored`。
- 真机：安装版卡片/速览/样张预览正常，滚动与展开后仍能加载；未发现缺字或回退异常。
