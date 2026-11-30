# FontManager Round 3 · QA 验收报告（2026-11-30）

## 结论

- **通过（本地验收）**：用户补充确认的「速览界面收起字重时下一行跳一下」已修复；根因与主界面同源，`FaceListExpansion` 共享实现同时覆盖两处。
- A6 首批已完成：新增可单测的异步订阅助手，迁移 SettingsOverlay 2 条、useQuickbarDock 4 条注册；未碰 `src/App.tsx` / `src/state/fontStore.ts` / `src/tray.ts`。
- 安装包已重新打包并覆盖安装，版本仍 `2.8.8`。未 commit/push、未上传 GitHub。

## 1. 速览收起跳变

### 根因

`.qb-faces` 原来同时承担：

- `height: 0 ↔ auto` 动画；
- `margin-top: 8px`；
- `padding-top: 5px`；
- `border-top: 1px`；
- `overflow: hidden`。

`height` 到 0 时 padding + border 仍有最小占位、margin 完全不参与高度动画；AnimatePresence 卸载节点时约 14px 残余间距瞬间消失，下一行向上跳。主界面 `.card-styles` 是同一结构（10 + 1 + 6 = 17px）。

### 修法

- 新增 `src/components/FaceListExpansion.tsx`：外层 motion.div 只做挂载 / height / opacity / overflow，内层 wrapper 只负责纵向 spacing。
- FamilyCard 与 QuickBar 都迁移到同一组件；motion 参数仍唯一来自 `src/lib/faceListExpansion.ts`。
- `.qb-faces` 只保留 grid 位置与裁剪；`8px / 1px / 5px` 移到 `.qb-faces-inner`。
- `.card-styles` 只保留裁剪与左缩进；`10px / 1px / 6px` 移到 `.card-styles-inner`。
- 展开态视觉值不变，未改 face-line 行高、字号、滚动策略、窗口圆角链。

### 真机高帧证据（用户主诉：QuickBar）

GDI 连续采样第一行分隔线：

| 状态 | 水平线组（窗口相对 y） |
|---|---|
| Sitka 展开 | `[135, 558, 719, 881]` |
| 收起完成 | `[135, 487, 648, 809]` |

- 第一行底边 `558 → 487`，约 140ms 内单调收敛。
- 末段采样：`492 → 489 → 488 → 487`，对应 3 / 1 / 1px 递减，随后稳定。
- **没有卸载帧 14px 突跳**，下一行不再跳。
- 主界面同组件回归：第一张卡底边 `443 → 387`，末段仅 1px 变化。

## 2. A6：异步订阅助手首批

- 新增 `src/lib/asyncSubscription.ts`：
  - Promise 在卸载前解析 → 保存 off，卸载时调用一次；
  - 卸载先于解析 → 晚到 off 立即补调用；
  - 重复 dispose 幂等；
  - start 同步抛错 / reject / off 抛错 → 全部交 `onError`，不裸抛、不空吞。
- 迁移：
  - SettingsOverlay：`workshop:progress`、`plugins:changed`。
  - useQuickbarDock：`win.onMoved`、`win.onFocusChanged`、`DOCK_NEAR_EVENT`、`GLOBAL_HOTKEY_EVENT`。
- 回调体、alive 守卫、退化注释、cleanup 顺序保持；未改窗口形变/热键状态机算法。
- 单测：`tests/asyncSubscription.test.ts` 7/7（resolve 后卸载、晚到 resolve、重复 dispose、同步抛错、reject、off 抛错、晚到+抛错）。
- 真机：速览全局热键唤起、展开/收起、焦点切换自动收起均正常。
- **边界**：SettingsOverlay 的 `plugins:changed` / `workshop:progress` 没有注入真实事件，未宣称端到端触发；由 helper 单测 + tsc + effect 源码契约覆盖。

## 3. 门禁

| 门禁 | 结果 |
|---|---|
| G1 i18n | `OK` |
| G2 build | `✓ built in 5.48s` |
| G3 test | 657 tests / 656 pass / 0 fail / 1 skipped |
| G4 cargo check | `Finished dev profile ... in 0.95s`，EXIT 0 |
| G5 cargo test --lib | 361 passed / 0 failed / 16 ignored |
| G6 silent paths | `FAIL 0 · WARN 2 · PASS` |
| G7 route C | `on` |
| M6 deps | `PASS` |
| M2/M3 | `PASS`（5 个未跟踪新文件全文扫描） |
| M10 | `AGENTS.md = 81 行`（<150） |
| M11 | 92 条路径引用、0 失效 |
| 速览跳变卡 M15/M1/spec | `slow S7 7 文件/520 行` / `通过 7 文件` / spec 五条全过（app.css 已声明） |
| A6 卡 M15/M1 | `fast 5 文件/333 行` / `通过 5 文件` |

## 4. wb-exec

| job | 内容 | 结果 |
|---|---|---|
| `458e7592ed01` | 速览/主界面收起跳变 + FaceListExpansion | done / exit 0 / violations=[] |
| `cfb5d0048421` | A6 异步订阅助手 + 6 条迁移 | done / exit 0 / violations=[] |

## 5. 安装

| 项 | 值 |
|---|---|
| 安装包 | `src-tauri/target/release/bundle/nsis/FontManager_2.8.8_x64-setup.exe` |
| 大小 / SHA-256 | 9,835,788 B / `eba97a94594ec9ca70ba38fe8ea99fa64b3699981bdfa8ee5fa0256afeb756cb` |
| 安装退出码 | 0 |
| FileVersion / ProductVersion | 2.8.8 / 2.8.8 |
| `/api/v1/health` | ok=true、version=2.8.8、families=4215、faces=6895、routeCount=66 |

## 6. 用户复测清单

1. **主诉回归（速览）**：打开速览，找 Sitka/Noto 等有多字重的一行，展开再收起；盯下一行标题，不应该在收起结尾向上跳。可连续快速展开/收起 3 次。
2. **主界面同根回归**：卡片视图展开/收起任一字重列表，确认下一张卡片连续移动、无尾帧跳动。
3. **速览视觉不变**：`› 2/20` 与星标/评分角标仍不重叠；字重区上边距、发丝线与行高与之前一致。
4. **A6 速览**：Alt+` 唤起/收起，切换到别的窗口再回来，靠近细线展开；确认没有监听泄漏导致的「关不掉/自动收起失效」。
5. **A6 设置页**：打开设置、进出插件中心一次；下载/装卸插件若有条件，确认插件清单能刷新。
6. **字体预览**：速览展开字重、主界面卡片、样张墙滚动，预览仍正常；无缺字或永久空白。

## 7. 未做

- A8 扫描 stat 复用需先 profiling；A9 路径键归一化待专项；V3 CSS 拆分未做。
- A1/A2 生产 Profiler 百分比未补。
- 100% / 150% DPI 截图矩阵未跑；当前真机 125%。
- 未 commit/push、未上传 GitHub。
