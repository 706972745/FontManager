# 任务卡：速览滚动 P2 —— 去掉 IntersectionObserver 的第二层加载门控

> 来源：用户 2026-11-28「刻意没做的继续做」。P1 卡 `2026-11-28-quickbar-scroll-p1.md` §5 列了两项未做（预取带 IPC 抑制、`measureElement` 二次提交收敛）。本轮处理其中**唯一有安全解法的一条**：新行挂载时 IntersectionObserver 回调引起的额外 React 提交。另两项未做的理由见 §5。

- 通道：fast（见 §3）
- 写入范围：`src/components/QuickBar.tsx`
- 允许新增：`docs/agents/cards/2026-11-28-quickbar-scroll-p2.md`
- 验收标准：
  1. 新行挂载时不再有 `setInView` 引起的额外提交；字体加载仍由「虚拟列表是否挂载」决定。
  2. 加载范围不缩小：视口 ± overscan（4×112=448px）内的行一律加载，不会出现「行已可见但预览是系统字体」。
  3. 首屏、滚动、展开字重、改示例文字、切字号档的观感与行为不变。
  4. 类型检查与全量单测通过。
- 证据要求：`npx tsc --noEmit`、`pnpm i18n:check`（G1）、`pnpm build`（G2）、`pnpm test`（G3）、`node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi`（G6）、`node tools/route-c.mjs --assert-on`（G7）、`bash scripts/check-scope.sh <本卡>`（M1）、`node scripts/check-silent-errors.mjs --base HEAD`（M2/M3）。
- 禁止：新增依赖；改 `fontLoader.ts` / `fontStore.ts` / `momentumScroll.ts`；动 `qb-radius`；顺带整理其他代码。

## 1. 变更内容

### P2-① 删掉 `useInView` 这一层（`src/components/QuickBar.tsx`）

- 删 `const [itemRef, inView] = useInView(QB_ROOT_MARGIN)` 与行根节点的 `ref={itemRef}`。
- `useListFontCss(index < ANIMATED_ITEMS || inView ? previewFace : null, listCharSet)` → `useListFontCss(previewFace, listCharSet)`。
- 删 `QB_ROOT_MARGIN` 常量与 `useInView` 导入；注释改写为「挂载即加载」及理由。
- `experiment.quickbarRootMargin()` 与 `tests/experiment.test.ts` 的断言**保留不动**（开关本身仍可读，只是速览不再用它；删函数会连带改测试，超出范围）。

## 2. 为什么这是安全的（与 0.9.9-24 回归的区别）

`fontLoader.ts` 顶部记录过一条回归：**让「滚动中」反过来决定要不要加载**，结果预览格停在 skeleton，用户判定界面坏了。

本轮不是那个：加载的触发条件从「IO 判定在 240px 预取带内」改成「虚拟列表已挂载」，而虚拟列表只挂视口 ± 448px —— **加载范围更大而不是更小**（240px → 448px），且在视口内的行**必然**已挂载。所以「行可见但没加载」的新空窗不存在。

收益：每次新行挂载少一次 `setInView(true)` 提交。滚动时一次区间变化原本有「measure 提交 + 新行自身渲染」，IO 回调是第三次。

## 3. 判级留痕

（待回填）

## 4. 影响分析（fast lane 轻量版）

- 直接影响：1 个文件，净删代码 + 改注释。
- 间接影响：字体加载量增加约 2 行（240px → 448px 预取带），LRU 上限 200 条 / 160MB 不变，仍在预算内。
- 数据与落盘：无。
- 回归项：首屏 24 行入场动画、滚动、展开字重、改示例文字后子集字符集更新、切字号档。

## 5. 本轮仍未做（含理由，避免反复讨论）

1. **预取带 → `ipc.listPreviewFont` 抑制**：没有「不引入空白/闪烁」的解法。现有 `prefetchFace` 在开启列表子集时直接 `skipSubset`（它预取完整字体，与子集抢预算）；把「滚动中」当信号延后加载，正是 0.9.9-24 回归的做法。要动只能改后端批量接口或改「族名用 UI 字体渲染」这类设计，属独立提案。
2. **`measureElement` 强制布局 + `resizeItem` 二次提交**：P1 已做能做的部分（去掉 `content-visibility`，让首测就拿真实高度，不再出现「先报 112 再纠正」）。剩余部分要放弃 auto 行高（展开字重必须变高），需重新设计行高策略，风险远大于收益。
3. **搜索卡顿**（另案）：`query` 无 debounce，每键全量 `sortFamilies`（实测 8.4ms）+ 匹配 8–25ms；`sortFamilies` 在 `fontStore.ts`（高耦合），需 slow lane + 人签。

## 6. 收工核对

- [ ] P2-① 已删 `useInView` / `QB_ROOT_MARGIN` / `ref`，`useListFontCss` 直接吃 `previewFace`
- [ ] 门禁原始输出已贴
- [ ] 判级已回填
- [ ] 未加依赖、未动承重墙
- [ ] `tsc --noEmit` EXIT 0
