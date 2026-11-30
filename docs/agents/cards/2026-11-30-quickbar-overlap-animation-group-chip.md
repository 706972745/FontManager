# 任务卡：速览状态列重叠 + 字重展开动画对齐 + 分组固定头中性色

> 来源：用户 2026-11-30 20:34 截图反馈：① 速览展开控制与星标所在状态列发生重叠，红框处不能挤在一起；② 速览展开/收起字重动画要和主界面卡片一致；③ 分组坞头部固定分组 chip 现在用蓝色，应与标签一样使用中性灰。用户同时要求按优先级继续优化，本卡只处理这三项 UI 回归。

- 通道：判级：fast（未命中 S1–S12；diff 6 文件/354 行；base=2fc33d9e405a6c263c6c59d6acea3ac8f63c7fba；rules=S-<unreadable>；规则文档首行 S-1.3）
- 写入范围: `src/components/QuickBar.tsx`, `src/components/FamilyCard.tsx`, `src/lib/faceListExpansion.ts`, `src/app.css`, `tests/quickbarUiContract.test.ts`, `docs/agents/cards/2026-11-30-quickbar-overlap-animation-group-chip.md`
- 允许新增: `src/lib/faceListExpansion.ts`, `tests/quickbarUiContract.test.ts`, `docs/agents/cards/2026-11-30-quickbar-overlap-animation-group-chip.md`
- S8=否
- 验收标准：
  1. 速览 `.qb-item` 最后一列能完整容纳 `›` + `20/20`，星标、评分角标、版权、展开计数互不覆盖；宽窗口和 ≤400px 窄窗口都要成立，右侧状态列仍右对齐。
  2. 主界面卡片与速览的字重展开/收起容器使用同一份 motion 配置；速览展开的字重行也传入与主界面相同的 `animate` / `index` 入场参数；减少动效下二者都瞬时切换。不得改变展开按钮点击、复制、套字语义。
  3. 分组坞头部当前分组 chip 使用与无颜色标签相同的中性色（`--text-tertiary` 派生），不再使用强调蓝；标签彩色 chip 的既有行为不变。
  4. 不改 DTO、路由、字体加载策略、展开内容、行高、字号或其它布局数值。
- 证据要求：G1–G7、M1、M2/M3、M6、M10、M11、M15；新增 `tests/quickbarUiContract.test.ts`；主控真机在 125% 缩放下截图确认站情况，并建议用户复查 150%；Speed 需人工看展开/收起。
- 禁止：改 DTO/schema/加依赖/改字体加载/改数据协议/整理旧代码/任何未列文件；不上传 GitHub。
- 越界后果：任务整体打回（M1 机械检查）。

## 根因记录

- 速览网格最后一列为 28px，而 `.qb-item-expand` 内要同时放 11px 箭头 + `20/20` 文本，flex 内容向右对齐时会向左溢出，压到前一列星标。修法是把最后一列与按钮最小宽度调到 48px，并保持 1fr 内容列吸收宽度变化。
- 两处容器 motion 参数虽然当前看似相同，但字重行不同：主界面 `FacePreview` 向 `FaceLine` 传 `animate` + `index`，速览 `QuickFaceRow` 没传。将 motion 配置抽为共享常量，并让速览传同样的行入场参数。
- `.tag-dock-filter.coll-filter` 当前把 `--tc` 写成 `var(--ui-accent)`，因此固定分组 chip 是蓝色；无颜色标签对应的 `.tag-c-none` 是 `var(--text-tertiary)`。


## 收口记录

- wb-exec job `1f39ed07a5a9`：done / exit 0 / violations=[]。主控复核 diff 后合并；该 job 的两条 acceptance 因并发工作区和全文件 `--ui-accent` 搜索过宽而报告 blockers，不是功能失败：目标 `.tag-dock-filter.coll-filter` 已无强调色，其余命中是既有 `.tag-row.sel.tag-c-none` 设计。
- M15（隔离 gate worktree，base=`2fc33d9…`）：`fast；diff 6 文件/354 行`，EXIT 0。
- M1（同 base）：`通过：6 个改动文件全部在写入范围内`，EXIT 0。
- 测试：`node --test tests/quickbarUiContract.test.ts tests/subsetRequestTracker.test.ts tests/quickbarAnim.test.ts tests/loaderStats.test.ts` → 27/27；全量后来随 A5 一起跑 `645 tests / 644 pass / 0 fail / 1 skipped`；`tsc --noEmit` EXIT 0；`git diff --check` EXIT 0。
- 真机：安装版重装后复测速览 `2/20` 与星标不再重叠、固定分组 chip 为中性灰、速览/卡片展开收起动作同源。
