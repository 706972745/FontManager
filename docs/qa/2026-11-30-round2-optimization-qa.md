# FontManager Round 2 · QA 验收报告（2026-11-30）

## 结论

- **通过（本地验收）**：用户反馈的速览状态列重叠、速览/主界面字重展开动画不一致、分组固定 chip 蓝色三项已修复；A5（字体加载生命周期复用 + 子集统计去重）与 A7（本地字体列表 API 真正只克隆当前页）已落地。
- 安装包已重打包并静默覆盖安装到 `E:\Users\87557\Desktop\FontManager`，安装版启动、健康检查、速览/样张预览、分页 API 真机通过。
- **未上传 GitHub，未 commit/push**。版本号仍为 `2.8.8`（本轮是本地优化构建，不是正式发版）。

## 1. 用户反馈三项

| 问题 | 修法 | 真机证据 |
|---|---|---|
| 速览 `星标 + 2/20` 重叠 | `.qb-item` 宽/窄网格最后一列 28→48px；展开按钮 `min-width:48px`、`width:100%`、右对齐、nowrap、tabular-nums | `C:\Users\87557\AppData\Local\Temp\fm-qb-rated-zoom.png`：1 星角标、星标、`› 2/20` 三段分离，无覆盖 |
| 速览展开/收起字重动画与主界面不同 | 新建 `src/lib/faceListExpansion.ts` 作为唯一 motion 配置；`.qb-faces` 与 `.card-styles` 共用；`QuickFaceRow` 与主界面 `FacePreview` 同样传 `animate + index` | `fm-qb-expanded2.png` / `fm-qb-collapsed2.png`：展开出现 Text/Text Italic，再次点击完整收起；`tests/quickbarUiContract.test.ts` 锁共享参数 |
| 分组坞固定分组 chip 是蓝色 | `.tag-dock-filter.coll-filter { --tc: var(--text-tertiary); }`，与 `.tag-c-none` 中性标签同源 | `fm-group-chip.png`：选中 8688 后头部 chip 为灰；`tests/quickbarUiContract.test.ts` 断言不再用 `--ui-accent` |

> 真机测量时曾给 Sitka 临时点亮 1 星验证角标，随后**再点一次恢复**（未残留收藏/评分）。

## 2. A5：字体加载生命周期 + 子集统计

- 新增 `src/lib/subsetRequestTracker.ts`：同一 variant 并发只调用一次 `start`，后来者返回同一个 Promise；只有 owner 在完成/失败时记一次 hit/miss；完成后清在途，异常原样 reject。
- `fontLoader.ts` 删除裸 `subsetInflight` 与 `subsetHits++/subsetMisses++`，`faceStats()` 字段名不变并改读 tracker snapshot。
- `useFontCss` / `usePathFontCss` / `useListFontCss` 的 pin、listener、time-to-ink 清理收口到内部 `useFontLifecycle`；公开签名/返回值不变。
- `useListFontCss` 两个会调 `ensureListSubset` 的 effect 合并为一个；保留 subsetCapable、listReady、失败回退完整字体、卸载 alive 守卫。
- 测试：`tests/subsetRequestTracker.test.ts` 6/6；全量前端 **645 tests / 644 pass / 0 fail / 1 skipped**。
- 真机：主界面卡片、速览展开字重、样张墙首屏和滚动后新进字样均正常显示；`fm-round2-specimen-scroll.png` 覆盖 309–322-CAI978 等连续预览。

## 3. A7：API 真正只克隆当前页

### 实现

- `services/fonts.rs` 新增 `query_page` + 纯遍历内核 `query_page_in`：一次遍历完成 q/family/license 过滤、过滤后 total 统计、当前页复制。
- 只有 `offset..offset+limit` 窗口里的 FontFace 会 `clone`；`Vec::with_capacity` 用快照长度封顶，避免 `usize::MAX`。
- `api.rs::list_fonts` 直接调 `fonts::query_page`，不再先 `query(..., None, 0)` 全量复制。
- JSON 仍恰好 `{total, offset, limit, faces}`；路由、`read:fonts`、默认 limit=100、上限 2000 不变。
- license 语义保持：大小写不敏感精确匹配；空串仍是精确过滤，None 才是不筛选。

### 等价与性能

- Rust 单测：`query_page_matches_legacy_semantics`（3 个 query_page 测试全过）、`list_fonts_body_shape_is_stable`（1 个 API shape 测试全过）；`cargo test --lib` **361 passed / 0 failed / 16 ignored**。
- 基线（优化前安装版，6895 面，`limit=100`，35 次）：**p50 20.985 ms / p95 42.001 ms**。
- 优化后安装版（同机同参数，35 次）：**p50 5.497 ms / p95 27.803 ms**。
- 同一份当前 6895 面快照通过分页重建后，按旧逻辑独立实现参考结果；12 组矩阵全部与新 API 深度相等：无筛选、q、family、license（含大写）、组合、空结果、offset 0/中间/越界、limit 0、limit 2000、family+q、license 空串。
- `limit=9999` 仍封顶 2000；offset 越界仍返回准确 total + 空页。
- 说明：跨版本 raw 字节仅在 all/empty/offset_far/limit_zero 四组稳定快照上相等；q/family/license 因重启后扫描快照顺序变化而字节不同，已改用同快照独立参考实现逐项比对。

## 4. 门禁

| 门禁 | 结果 |
|---|---|
| G1 i18n | `OK` |
| G2 build | `✓ built in 5.00s`，EXIT 0 |
| G3 test | 645 tests / 644 pass / 0 fail / 1 skipped |
| G4 cargo check | `Finished dev profile ... in 9.72s`，EXIT 0，13 条既有 warning |
| G5 cargo test --lib | 361 passed / 0 failed / 16 ignored |
| G6 silent paths | `FAIL 0 · WARN 2 · PASS` |
| G7 route C | `on` |
| M6 deps | `PASS` |
| M2/M3 silent errors | `PASS`（3 个未跟踪新文件全文扫描） |
| M10 | 81 行 |
| M11 | 92 条路径、0 失效 |
| UI task M15 / M1 | `fast 6 文件/354 行` / `通过 6 文件` |
| A5 task M15 / M1 / spec | `slow S7 5 文件/591 行` / `通过 5 文件` / spec 五条全过 |
| A7 task M15 / M1 / spec | `slow S1 api.rs + S1 fonts.rs；4 文件/462 行` / `通过 4 文件` / spec 五条全过 |

## 5. 安装与运行

| 项 | 值 |
|---|---|
| 安装包 | `src-tauri/target/release/bundle/nsis/FontManager_2.8.8_x64-setup.exe` |
| 大小 / SHA-256 | 9,835,823 B / `cc5e772cabdf0c87d0efae95eb9fe4ccd1fbe7bc341154a94ab85f428836b89e` |
| 安装退出码 | 0 |
| FileVersion / ProductVersion | 2.8.8 / 2.8.8 |
| `/api/v1/health` | ok=true、version=2.8.8、families=4215、faces=6895、routeCount=66 |
| 进程采样 | 35 线程 / 约 134.5 MB WorkingSet / Responding=true |

## 6. wb-exec

| job | 内容 | 结果 |
|---|---|---|
| `1f39ed07a5a9` | 三项 UI 修复 | done / exit 0 / violations=[]（报告的两条 blocker 为并发工作区与过宽全文件 grep，不是功能失败） |
| `cc5cd132214f` | A5 | done / exit 0 / violations=[]（blocker 同为并发工作区命名范围） |
| `f79b92ac06fc` | A7 | WorkBuddy 子进程 cargo 调用 20+ 分钟无输出，主控取消；源码/测试完整，主控在真实工作区独立编译/测试/验收 |

## 7. 用户复测清单

1. **速览重叠**：打开速览，找到有星标和多字重的族（如 Sitka），点击星标显示评分角标，确认星标、角标、`› 2/20` 三块不互相覆盖。
2. **展开动画**：同一行点 `› 2/20` 展开，再点收起；与主界面卡片展开同一字重列表对照，节奏、淡入、行错峰应一致。
3. **分组固定色**：侧栏点任一分组，确认底部“分组”头部 chip 为灰色，不是蓝色；标签自身颜色不受影响。
4. **字体预览（A5）**：首屏卡片、速览展开字重、样张墙上下滚动；滚动后新进视口仍需显示预览，不能永久空白或出现缺字。
5. **API 分页（A7）**：`GET /api/v1/fonts?limit=100&offset=0`、`?q=noto`、`?family=Sitka`、`?license=free_commercial`、`?offset=999999`、`?limit=0`、`?limit=9999`；核对 `total` 是过滤后总数、页大小、JSON 字段不变。
6. **原功能回归**：速览单击复制/双击套字、列表多选与右键、卡片启停、收藏、设置页和样张复制各点一次。

## 8. 未做 / 边界

- 未做 A6 事件订阅助手、A8 扫描 stat 缓存、A9 路径归一化、V3 CSS 拆分和更大范围文件拆分；这些仍按文档前置条件单独立项。
- A1/A2 仍没有生产 React Profiler 百分比；A7 的延迟是单机同参采样，不是承诺固定百分比。
- 100%/150% DPI 截图矩阵未自动跑；当前真机为 125%。
