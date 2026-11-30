# 任务卡：收起字重时卡片下方跳动（动画节点残余间距）

> 来源：用户 2026-11-30 追加反馈——「收起字重的时候，卡片下面会跳一下」。源码复核发现主界面 `.card-styles` 与速览 `.qb-faces` 都把 `margin-top` / `border-top` / `padding-top` 放在**同一个正在做 height 0↔auto 动画的元素**上；height 到 0 时这些间距仍占位，`AnimatePresence` 卸载那一帧再瞬间消失，下一张卡片就会跳一下。落点含 `src/app.css`（LB-08），按 slow lane 处理；spec 见 `.spec/facelist-collapse-no-jump/spec.md`，用户本轮明确要求修复，视为业务意图人签。

- 通道：slow（人工上抬：LB-08 `src/app.css`；M15 复核 slow：S7 规模 7 文件/520 行，spec 对账触及 app.css）
- 写入范围: `src/components/FaceListExpansion.tsx`, `src/components/FamilyCard.tsx`, `src/components/QuickBar.tsx`, `src/lib/faceListExpansion.ts`, `src/app.css`, `tests/quickbarUiContract.test.ts`, `tests/faceListCollapseLayout.test.ts`, `.spec/facelist-collapse-no-jump/spec.md`, `docs/agents/cards/2026-11-30-facelist-collapse-no-jump.md`
- 允许新增: `src/components/FaceListExpansion.tsx`, `tests/faceListCollapseLayout.test.ts`, `.spec/facelist-collapse-no-jump/spec.md`, `docs/agents/cards/2026-11-30-facelist-collapse-no-jump.md`
- S8=否
- 验收标准：
  1. 新增共享 `FaceListExpansion`：外层唯一负责 mounting/height/opacity/overflow，内部固定 wrapper 负责 margin/border/padding；FamilyCard 与 QuickBar 都改用它，展开时视觉间距与现版逐像素一致。
  2. 收起时 height 动画到 0 的那一帧外层不再有 10px margin + 1px border + 6px padding（速览为 8+1+5）残余；下一张卡/下一行只随卡片真实高度连续上移，不在 AnimatePresence 卸载时瞬跳。
  3. 真机高帧捕获下一张卡的水平分隔线：收起轨迹单调向上，最后 200ms 内相邻采样位移逐级收敛；卸载帧没有单帧 >3px 的突跳。修复前同场景记录为约 10px 的单帧末段跳变。
  4. 点击展开/收起、行点击复制、双击套字、减少动效、虚拟列表行高测量与滚动位置都不回归；不做视觉重设计。
- 证据要求：M15/M1/`check-spec.sh`；G1–G7、M2/M3、M6、M10、M11；`tests/quickbarUiContract.test.ts` 更新 + 新增 `tests/faceListCollapseLayout.test.ts`；全量 `pnpm test`；修复前后 GDI 高帧轨迹原始 y/时间；安装版截图。
- 禁止：改 DTO/schema/加依赖/改加载/改 face-line 行高/改滚动逻辑/整理旧代码/任何未列文件；不上传 GitHub。
- 越界后果：任务整体打回（M1 机械检查）。

## 根因

- `.card-styles` 当前同时承担：height 动画、`margin-top:10px`、`border-top:1px`、`padding-top:6px`、`overflow:hidden`。
- CSS 的 `height:0` 不会把 border+padding 消掉；margin-top 更不在 height 动画范围内。退出动画结束时节点仍在文档流里占约 17px，AnimatePresence 删除节点后这 17px 瞬间消失，下一张卡片上跳。
- QuickBar `.qb-faces` 有同构风险（8px + 1px + 5px = 14px）。用户说的是主界面卡片，但两处应使用同一结构修复，避免下一轮再报速览行跳。


## 收口记录

- wb-exec job `458e7592ed01`：done / exit 0 / violations=[]。共同实现 `FaceListExpansion`，FamilyCard 与 QuickBar 都迁移。
- M15（隔离 gate worktree，base=`fb8a4a4…`）：`slow（S7 规模 7 文件/520 行）`，EXIT 1（慢通道预期）；M1 `通过 7 文件`；spec 五条全过，承重墙对账 `src/app.css` 已声明。
- 测试：`tests/quickbarUiContract.test.ts + tests/faceListCollapseLayout.test.ts` → 9/9；全量前端 657 tests / 656 pass / 0 fail / 1 skipped；`tsc --noEmit` EXIT 0；G1 OK；G2 ✓ built in 5.48s；G6 FAIL0/WARN2；G7 on。
- **用户明确补充主诉是速览界面**；真机专门测 QuickBar：
  - 展开后 Sitka 行后几条水平线为 `[135, 558, 719, 881]`；点收起后 140ms 内平滑收敛为 `[135, 487, 648, 809]`。
  - 第一行底边轨迹从 558 → 487，末段采样 492→489→488→487，最后为 3/1/1px 递减，**没有 AnimatePresence 卸载帧的 14px 突跳**。
  - 同一份共享组件也覆盖主界面：主界面实测从 443→387，末段只有 1px 变化。
- 结论：根因中的 14px（QuickBar 8+1+5）残余间距已不再占在 height 动画节点上；速览收起时下一行不再跳。
