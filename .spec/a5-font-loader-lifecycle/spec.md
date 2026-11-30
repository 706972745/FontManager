## Feature: A5 字体加载生命周期复用与子集统计去重

- Problem: `useListFontCss` 的两个 effect 会对同一 `(face, chars, listName)` 各调一次 `ensureListSubset`，虽然内部在途表避免了重复 IPC，但外层 hit/miss 统计按调用者累加，同 variant 多订阅者会把命中率放大；同时 `useFontCss` / `usePathFontCss` / `useListFontCss` 各自重复 pin、listener、time-to-ink 清理模板，修一处漏一处会形成只在真机滚动时出现的泄漏或加载停滞。
- Success Metrics: 同一 variant 两个并发订阅者只调用一次 `start`、拿到同一个 Promise、单次完成只增加 1 个 hit/miss；`tests/subsetRequestTracker.test.ts` 全绿；卡片/速览/样张真机预览不缺字且 LRU 淘汰后仍能重新加载。
- Acceptance Criteria: [ ] 新增可单测的 `SubsetRequestTracker`：同 variant 在途合并、只有 owner 计数、完成/失败后清在途；失败原样 reject 不吞；[ ] `fontLoader` 的裸 `subsetInflight`/计数删除，`faceStats()` 字段名不变并读 tracker snapshot；[ ] `useListFontCss` 每次挂载只发起一次子集请求，成功/listReady、失败回退完整字体、subsetCapable 跳过与卸载 alive 守卫保持旧语义；[ ] 三个公开 hook 的签名/返回值不变，pin/listener/time-to-ink 模板由同一内部 hook 负责；[ ] LRU 容量、pin 计数、repair、解码队列、字符选择与缺字回退不改；[ ] 门禁 G1–G7 + M1/M2-M3/M6/M11 + spec 全过。
- Non-Goals: 不改 DTO/API/前端业务交互；不新增依赖；不改 LRU/pin/repair 容量或策略；不改子集字符选择；不合并/拆分其它字体加载模块；不整理无关旧代码。
- Constraints: 只在 fontLoader.ts 内部收口，公开签名不变；同 variant 并发必须返回同一 Promise；禁止吞错；卸载订阅者不得 setState；计时统计不得参与加载决策。
- Evidence: G1–G7、M1、M2/M3、M6、M11、M15、`check-spec.sh`；`tests/subsetRequestTracker.test.ts` 原始输出（单飞/不同 variant/失败/hitRate/source guard）；全量 `pnpm test`；真机安装版滚动卡片与打开速览、样张确认字体预览正常且失败可回退。
- 受影响文件: `src/lib/fontLoader.ts`, `src/lib/subsetRequestTracker.ts`, `tests/subsetRequestTracker.test.ts`, `.spec/a5-font-loader-lifecycle/spec.md`, `docs/agents/cards/2026-11-30-font-loader-lifecycle-stats.md`
- 过期时间：2026-12-31
- 人签：IIEOzo 2026-11-30（用户 20:34 明确要求按主控优先级继续优化；A5 是优先级第一项）
