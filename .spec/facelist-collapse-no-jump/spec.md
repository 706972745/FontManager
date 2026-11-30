## Feature: 收起字重时下一张卡片不再跳动

- Problem: 主界面卡片和速览的字重展开区把 `margin-top`、`border-top`、`padding-top` 放在做 `height: 0 ↔ auto` 动画的同一节点上。height 到 0 时 border/padding 仍有最小占位，margin 完全不参与高度动画；AnimatePresence 卸载节点时这些残余间距瞬间消失，下一张卡片/下一行向上跳约 10–17px。
- Success Metrics: 收起动画最后 200ms 的高帧采样中，下一张卡分隔线单调向上，卸载帧无单帧 >3px 的突跳；展开后卡片、分隔线、字重行与现版截图/间距一致。
- Acceptance Criteria: [ ] 新增共享 `FaceListExpansion`，外层只负责挂载/高度/透明/overflow，内层 wrapper 负责间距；[ ] FamilyCard 与 QuickBar 都迁移到该组件，展开视觉与现版一致；[ ] `.card-styles`/`.qb-faces` 外层不再有纵向 margin/border/padding，内层分别拥有原 10+1+6 与 8+1+5 间距；[ ] 修复前后高帧 GDI 轨迹留证，卸载帧无 >3px 突跳；[ ] 行点击复制、双击套字、展开/收起、减少动效、虚拟列表测量不回归；[ ] G1–G7 + M1/M2-M3/M6/M10/M11 + spec 全过；[ ] unhappy path：减少动效下瞬时收起仍无跳变，快速连点展开/收起不残留空 wrapper。
- Non-Goals: 不改 DTO/schema/API；不加依赖；不改字体加载、face-line 行高、滚动策略、窗口圆角/形变链；不做视觉重设计；不整理其它 CSS。
- Constraints: `src/app.css` 属 LB-08，只改字重展开区间距归属，非空 `--qb-radius` / 窗口圆角选择器；动画 token 继续走 `design/springs.ts`，不新增硬编码时长；减少动效保持 duration 0。
- Evidence: M15/M1/`check-spec.sh`；G1–G7、M2/M3、M6、M10、M11；`tests/quickbarUiContract.test.ts` + `tests/faceListCollapseLayout.test.ts`；全量 pnpm test；GDI 高帧轨迹（修复前后）与安装版真机截图。
- 受影响文件: `src/components/FaceListExpansion.tsx`, `src/components/FamilyCard.tsx`, `src/components/QuickBar.tsx`, `src/lib/faceListExpansion.ts`, `src/app.css`, `tests/quickbarUiContract.test.ts`, `tests/faceListCollapseLayout.test.ts`, `.spec/facelist-collapse-no-jump/spec.md`, `docs/agents/cards/2026-11-30-facelist-collapse-no-jump.md`
- 过期时间：2026-12-31
- 人签：IIEOzo 2026-11-30（用户当日明确反馈「收起字重的时候，卡片下面会跳一下」，要求查看并修复）
