# 任务卡：A6 小型异步订阅助手（先迁移非启动链调用点）

> 来源：用户要求修完收起跳变后继续优化；按文档优先级，A5/A7 已完成，下一项是 A6 的 P2 结构治理。A6 明确要求首批**不要改 `src/App.tsx`**（LB-08），先在不属于承重墙的调用点验证助手。本卡迁移 `SettingsOverlay.tsx` 的两条事件订阅与 `useQuickbarDock.ts` 的四条窗口/事件订阅；不碰 `src/App.tsx`、`src/state/fontStore.ts`、`src/tray.ts`。

- 通道：fast（未命中 S1–S12；diff 5 文件/333 行；base=`fb8a4a4…`；rules=S-<unreadable>；规则文档首行 S-1.3）
- 写入范围: `src/lib/asyncSubscription.ts`, `tests/asyncSubscription.test.ts`, `src/components/SettingsOverlay.tsx`, `src/lib/useQuickbarDock.ts`, `docs/agents/cards/2026-11-30-a6-async-subscription.md`
- 允许新增: `src/lib/asyncSubscription.ts`, `tests/asyncSubscription.test.ts`, `docs/agents/cards/2026-11-30-a6-async-subscription.md`
- S8=否
- 验收标准：
  1. 新增 `subscribeAsync(start, { onError })`：同步/异步注册失败走 onError；Promise 在卸载前解析时保存 unlisten；在卸载后解析时立即调用 unlisten；重复 dispose 幂等；unlisten 抛错走 onError、不裸抛。
  2. 6 条迁移调用保留原回调体、alive 守卫、错误处理语义和日志；不得为复用改变 payload 校验、状态更新或时序。
  3. SettingsOverlay 两条：`workshop:progress` 与 `plugins:changed` 打开时注册、关闭/卸载清理；插件刷新仍走 `refreshPluginList`。
  4. QuickBarDock 四条：`onMoved`、`onFocusChanged`、`DOCK_NEAR_EVENT`、`GLOBAL_HOTKEY_EVENT` 全部纳入同一清理通道；原四条“拿不到事件就退化”的注释语义保留。
  5. 不改启动链、全局 store、窗口形变/热键状态机算法；无新依赖；减少事件泄漏与晚到 unlisten 残留。
- 证据要求：M15/M1；G1–G7、M2/M3、M6、M10、M11；`tests/asyncSubscription.test.ts` 覆盖慢注册/立即卸载/重复 dispose/注册失败/注销抛错/晚到解析；全量 `pnpm test`；tsc；真机设置页插件刷新与速览移动、失焦、靠近、热键至少各触发一次。
- 禁止：改 `src/App.tsx`、`src/state/fontStore.ts`、`src/tray.ts`、`src/design/springs.ts`；改 DTO/加依赖/改窗口算法/整理无关代码；不上传 GitHub。
- 越界后果：任务整体打回（M1 机械检查）。


## 收口记录

- wb-exec job `cfb5d0048421`：done / exit 0 / violations=[]。新增 helper + 7 条单测；迁移 SettingsOverlay 两条、useQuickbarDock 四条异步订阅。
- M15（隔离 gate worktree，base=`fb8a4a4…`）：`fast；diff 5 文件/333 行`，EXIT 0；M1 `通过 5 文件`。
- 测试：`tests/asyncSubscription.test.ts` 7/7；全量前端 657 tests / 656 pass / 0 fail / 1 skipped；`tsc --noEmit` EXIT 0。
- 真机：速览全局热键唤起、展开/收起、焦点切换自动收起均正常；说明 `GLOBAL_HOTKEY_EVENT` / 焦点与窗口事件迁移未破坏状态机。SettingsOverlay 两 effect 由类型检查与 helper 单测覆盖；`plugins:changed` / `workshop:progress` 未注入真实事件，不宣称端到端已触发。
- 未碰 `src/App.tsx`、`src/state/fontStore.ts`、`src/tray.ts`；无依赖变化。
