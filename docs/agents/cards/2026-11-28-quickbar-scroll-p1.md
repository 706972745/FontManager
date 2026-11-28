# 任务卡：速览滚动 P1 —— 行组件 memo 化 + 摘掉与虚拟化冲突的 containment

> 来源：用户 2026-11-27 报「速览界面特别卡顿」，P0 卡 `2026-11-27-quickbar-scroll-p0.md` 已落地三处（同步提交 / 测量缓存身份 / 滚动期 hover 过渡）但**射程不含**本轮两项。用户 2026-11-28 说「继续修复」，本轮做 P0 卡 §7 里风险最低、收益最直接的两项。

- 通道：fast（见 §3 判级留痕）
- 写入范围：`src/components/QuickBar.tsx`, `src/app.css`
- 允许新增：`docs/agents/cards/2026-11-28-quickbar-scroll-p1.md`
- 验收标准：
  1. 滚动时只有新挂载的 1–2 行重新求值，已挂载且 `family` 未变的行不重跑（`memo` 浅比较命中）。
  2. 组件内部 store 订阅不被冻结：启停字体、改示例文字、切字号档、改版权状态仍照常刷新对应行。
  3. `.qb-item` 不再有 `content-visibility` / `contain-intrinsic-size`，首次滚过一行不再因「先报 112px、后纠正真实高度」触发 `resizeItem → applyScrollAdjustment` 的列表自跳。
  4. 静止态视觉、hover 手感、展开字重、`prefers-reduced-motion` 行为不变。
- 证据要求：`pnpm i18n:check`（G1）、`pnpm build`（G2，须见 `✓ built in`）、`pnpm test`（G3，`fail 0`、`tests ≥ 529`、`pass ≥ 528`）、`node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi`（G6）、`node tools/route-c.mjs --assert-on`（G7）、`bash scripts/check-scope.sh <本卡>`（M1）、`node scripts/check-silent-errors.mjs --base HEAD`（M2/M3）贴原始输出。
- 禁止：新增/升级依赖；改 `fontStore.ts` / `momentumScroll.ts` / `fontLoader.ts`；动 `qb-radius` 相关行（LB-08 / S2）；顺带整理其他代码。

## 1. 背景（为什么是这两项）

P0 卡的诊断结论里，滚动主因前两位是「预取带触发 `ipc.listPreviewFont` 子集加载」与「`measureElement` 强制布局 + 二次提交」。这两项本轮**不动**，理由写进 §5。

本轮两项是同一份诊断里**风险最低、可独立验证**的部分：

1. **`QuickItem` 没有 `memo`**。虚拟化滚动时只换 1–2 行，但区间一变 `QuickBar` 整体重渲染，`<QuickItem>` 每次都在新 map 里重新求值 —— 13 行 × 14 个 store 订阅 + 派生计算全部白跑。`families` 是 `useMemo` 产物，纯滚动时数组身份不变、`family` 对象身份也不变，`memo` 浅比较必然命中。
2. **`.qb-item` 的 `content-visibility: auto` + `contain-intrinsic-size: auto 112px`**。那条规则是虚拟化之前写的（原文注释：「屏幕外的行跳过布局与绘制」），当时 4211 行全挂载才需要；现在只挂 12–19 行，屏外没有节点，收益趋零。反过来它与 `measureElement` 打架：被跳过的行按 112px 报尺寸，进视野后真实高度（96px 档约 118px）才经 RO 纠正 → `resizeItem` → 改写 `scrollTop`，表现为「第一次往下滚时列表自己跳一下」。

## 2. 变更内容

### P1-① `QuickItem` 包 `memo`（`src/components/QuickBar.tsx`）

- `function QuickItem(...)` → `const QuickItem = memo(function QuickItem(...) {...})`。
- `react` 导入加 `memo`。
- 注释写清两件事：为什么滚动路径必然命中（`families`/`family` 身份稳定）；以及 `memo` 只挡父级重渲染，**内部 store 订阅仍各自生效**（不是冻结渲染）。

### P1-② 移除 `.qb-item` 的 containment（`src/app.css`）

- 删 `content-visibility: auto` 与 `contain-intrinsic-size: auto 112px`，注释改写为「虚拟化接管后这层是重复的，且会污染 `measureElement` 的实测值」。

**不改** `min-height: 112px` —— 它是行高下限（网格基准），与 containment 无关。

## 3. 判级留痕

```text
$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-28-quickbar-scroll-p1.md
判级：fast（未命中 S1–S12；diff 3 文件/118 行；base=HEAD；rules=S-1.3）
  - 注：S8 未判（任务卡未写 S8=是/否，按否处理并在留痕中标明）
```

S8=否（本卡未发生顶格重试）。

> 首次判级曾判 `slow`（S7 规模 4 文件/549 行）—— 原因是上一张 P0 卡尚未提交，其 268 行卡片 + 147 行代码被算进了本轮 diff。P0 已单独提交（`15f4e2f`）后复跑，本轮 diff = 3 文件/118 行（其中可执行代码 42 行，其余为注释与卡片），回到 fast。

## 3.1 门禁原始输出（2026-11-28，定稿后重跑）

```text
=== G1 ===   pnpm i18n:check
OK

=== G2 ===   pnpm build
✓ built in 7.09s

=== G3 ===   pnpm test
# tests 529
# pass 528
# fail 0
# skipped 1

=== G6 ===   node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi
结果：FAIL 0 · WARN 2 · PASS

=== G7 ===   node tools/route-c.mjs --assert-on
on

=== M1 ===   bash scripts/check-scope.sh docs/agents/cards/2026-11-28-quickbar-scroll-p1.md
[check-scope] 通过：3 个改动文件全部在写入范围内

=== M2/M3 ===   node scripts/check-silent-errors.mjs --base HEAD
PASS

=== 未跑 ===
G4 / G5（cargo）：本轮无 Rust 改动。
```

## 4. 影响分析（fast lane 轻量版）

- 直接影响：2 个文件；`QuickBar.tsx` 只动函数签名与 import，`app.css` 只删 2 行 + 改注释。
- 间接影响：`QuickItem` 的渲染时机。风险点：`memo` 会掩盖「父级传了新 props 但浅比较相等」的情况 —— 本组件 props 只有 `family`（对象）与 `index`（数字），无回调、无内联对象，浅比较语义正确。
- 数据与落盘：无。
- 动效令牌：不动 `tokens.css` / `springs.ts`。
- 回归项：G3 全量单测；手测启停字体 / 改示例文字 / 切字号档 / 展开字重 / 悬停跑马灯 / 减少动效。

## 5. 本轮**未做**及理由（避免下一轮重复讨论）

1. **预取带 → `ipc.listPreviewFont` 子集加载**：`fontLoader.ts:26-33` 写死了 0.9.9-24 的回归教训 —— 「让『滚动中』这个信号反过来决定要不要加载，结果预览格停在 skeleton，用户直接判定界面坏了」。要动必须换思路（空闲预取 / 请求合并），属独立设计，不在本卡。
2. **`measureElement` 强制布局 + `notify(false)` 二次提交**：这是虚拟化库的测量模型（挂载读 `offsetHeight` → 有 delta 则 `resizeItem` → 通知重渲染）。要消掉只能给行固定高度、放弃 `auto` 行高，而展开字重必须变高 —— 需要重新设计行高策略，风险远大于本卡。
3. **`QuickItem` 内部派生计算加 `useMemo`**：`memo` 命中后内部根本不跑；`memo` 未命中（`family` 变了）时 `useMemo` 也会失效。加了没有收益，只会增加依赖数组维护成本 —— 刻意不做。

## 6. 已知观察项

- `memo` 的正确性依赖「`families` 数组身份只在数据真变时才换」。`families` 是 `useMemo`（依赖全为 store 切片与筛选条件），已满足；若将来有人在 `families` 外面再包一层每渲染新建的 `.map()`，memo 会静默失效（不会报错，只会变慢）。已写进代码注释。
- 移除 containment 后，屏外 overscan 行也会参与样式计算 —— 但它们本来就在 DOM 里，且只有 12–19 行，量级可忽略。

## 7. 收工核对

- [x] P1-① `QuickItem` 已包 `memo`，注释写明命中条件与「不冻结内部订阅」
- [x] P1-② `.qb-item` 已移除 `content-visibility` / `contain-intrinsic-size`
- [x] 门禁原始输出已贴（G1/G2/G3/G6/G7/M1/M2-M3，见 §3.1）
- [x] 判级结论已回填 §3（fast / 3 文件 118 行）
- [x] 未加依赖、未动承重墙、未改 `qb-radius` 相关行
- [x] `memo` 前提已核：`familiesFor`（`fontStore.ts:5994-6014`）三层弱缓存返回同一 `Map`，`Family` 对象在数据不变时复用；`families` 由 `useMemo` 产出，纯滚动时数组身份不变 ⇒ 浅比较必然命中
- [ ] 手测项：启停字体 / 改示例文字 / 切字号档 / 展开字重 / 减少动效（需真机，另见下条）
- [ ] 用户真机验收：滚动体感 + 首次下滚不再「自己跳一下」
