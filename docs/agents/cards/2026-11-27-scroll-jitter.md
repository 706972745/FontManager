# 任务卡：滚动抖动修复（网格估高对齐 + 卡片换字去空档）

> 来源：用户 2026-11-27 指示「先做第①②项，把画面别抖的问题修掉」。第①②项出自同级评审（架构师高见远 + 工程师寇豆码，2026-11-27）对《文字密集界面的滚动舒适度优化方案》的裁定结果。
> 裁定结论：该方案 6 项里 4 项在本仓为空操作或负收益（理由见 `CHANGELOG-agent.md` 同日条目），仅 C1（网格估高）与 C2（换字空档）在现有实现之上有真实收益，本次只做这两项。

- 通道：fast（未命中 S1–S12；证据见 §3 判级留痕）
- 写入范围：`src/components/FontGrid.tsx`, `src/components/FamilyCard.tsx`, `src/lib/gridMetrics.ts`, `CHANGELOG-agent.md`, `STATE.md`, `docs/agents/INDEX.md`
- 允许新增：`tests/gridMetrics.test.ts`, `docs/agents/cards/2026-11-27-scroll-jitter.md`
- S8=否
- 验收标准：(1) 网格视图 `estimateSize` 不再随字号档位偏离真实行高超过 2px（8 档全覆盖：8/14/18/24/32/48/64/96）；(2) 滚动条拇指长度在滚动过程中不再逐行变短（进入网格时一次到位）；(3) 卡片从「待加载」切到「真字体」不再有 100ms 退场空档，切换前后不发生布局位移；(4) 五个渲染分支（noscript / thumb / real / failed / pending）在减少动效下仍瞬时切换。
- 证据要求：跑 `pnpm i18n:check`（G1）、`pnpm build`（G2）、`pnpm test`（G3）贴原始输出，其中 `tests/gridMetrics.test.ts` 必须新增且绿；`cd src-tauri && cargo check --locked --all-targets`（G4）、`cargo test --lib`（G5）、`node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi`（G6）、`node tools/route-c.mjs --assert-on`（G7）、`bash scripts/check-scope.sh <本卡>`（M1）、`node scripts/check-deps.mjs --base HEAD`（M6）、`node scripts/check-silent-errors.mjs --base HEAD`（M2/M3）、`wc -l AGENTS.md`（M10）、`bash scripts/check-doc-freshness.sh`（M11）。新增测试需做 Revert 验证（回退 `gridMetrics.ts` 后必须变红）。
- 禁止：改版本号 / 加依赖 / 改 `src/design/tokens.css` 与 `src/design/springs.ts`（LB-07 动效令牌）/ 动 `momentumScroll.ts` / 整理旧代码 / 任何未列文件
- 越界后果：任务整体打回（M1 机械检查）

## 1. 背景（为什么这两项，不碰别的）

评审实证（只读，2026-11-27）：

- 本仓现状**不是**原生滚动：`src/main.tsx:11` 全局 `installMomentumScroll()`，`src/lib/momentumScroll.ts` capture `wheel` + `preventDefault` + rAF 写 `scrollTop`。外部方案文档「无 wheel 监听、无 rAF 插值」的前提与代码不符。
- 外部方案的 5.1（字体先加载后挂载）与 `createFaceLru` 双上限 / `MAX_INFLIGHT_DECODE=6` 解码闸 / `listSubset` 子集通道正面冲突，且网格不挂载就 `measureElement` 量不到高度（自锁），**否决**。
- 外部方案的 5.2 `contain:strict` 在本仓是空操作（`.preview-text` 早已 `nowrap+ellipsis`；提示气泡走 `.hover-hint` 固定浮层、菜单走 portal、开关热区在 padding 内），**否决**。
- 外部方案的 5.3 文档自身已撤回；5.5 与本仓 `scrollToIndex` 双写冲突；5.6 针对不存在的代码写法——**均否决**。
- 外部方案的 5.4（位置地标）是唯一真缺失项，但中文族名取不出拼音首字母、排序键 `name` ≠ 显示名 `displayName`，实际 1.5~2 人日，**不在本次范围**。

## 2. 变更内容

### C1 网格估高对齐真实行高（`src/components/FontGrid.tsx` + 新增 `src/lib/gridMetrics.ts`）

现状：`estimateSize: () => 120 + SIZES[sizeIndex] * 1.5`。CSS 实证（`src/app.css:8131-8141`、`:1098-1100`、`:8214-8218`、`:8256-8260`）：

- `.family-card` = `padding: 20px 24px 22px 26px` + `min-height: 196px`
- `.grid-row` = `padding-bottom: 14px`
- 默认 32px 档：内容高 < 196 → 卡片 196 → 行 210；现状估 168（低估 42px / 20%）
- 96px 档：内容高越过 196 → 行 > 210；现状估 264（高估 25%）

做法：把行高算式抽成纯函数 `gridRowHeight(sizePx)` 放 `src/lib/gridMetrics.ts`（可被 `node --test` 直接 import，`.tsx` 不行），`FontGrid.tsx` 改为 `estimateSize: () => gridRowHeight(SIZES[sizeIndex])`。算式必须从 CSS 推导并写进注释，不许写魔法数；推导不出精确值的档位取 CSS 下限（196+14），偏差不得超过 2px。

### C2 卡片换字去掉 100ms 退场空档（`src/components/FamilyCard.tsx`）

现状：`AnimatePresence mode="wait"`（`:385`）+ `exit={{ opacity: 0, transition: { duration: 0.1 } }}`（`:461`）→ 字体就绪后必须等占位态淡出满 100ms 才上真字。这是「先灰后黑」的真实来源（不是字形解码迟到）。

做法：改成不阻塞上屏的切换（`popLayout` 或等价手段），要求：① 新节点当帧进入；② 退出的节点不参与文档流，不得造成 `.card-preview` 内文字横移；③ `useReducedMotion` / 减少动效时瞬时切换；④ 只影响 `pending → real` 这一对，`noscript` / `thumb` / `failed` 的既有入场参数不动。

## 3. 判级留痕

- 判级：`bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-27-scroll-jitter.md`
- 结果：见下方粘贴（**逐字保留脚本输出，不转述**）

```text
判级：fast（未命中 S1–S12；diff 1 文件/69 行；base=HEAD；rules=S-1.3）
  - 注：S8=否（任务卡声明，未触发顶格重试）
EXIT=0
```

判级说明：目标文件 `src/components/FontGrid.tsx` / `src/components/FamilyCard.tsx` **不在** `docs/agents/load-bearing.md` 的 LB-01~LB-10 路径内（LB-02 的调用方 grep 证据里出现过 `FamilyCard.tsx`，属「谁 import 了 useFontStore」的清单，不是承重墙路径）；`src/lib/gridMetrics.ts` 落在 `src/lib/` 桶内，本仓无 import-linter，依赖影响由本卡 §4 的 grep 证据覆盖。

## 4. 影响分析（fast lane 轻量版）

- 直接影响：2 个组件文件 + 1 个新纯函数模块；预计 +60/-10 行。
- 间接影响：`gridRowHeight` 只被 `FontGrid.tsx` 引用（grep 见下）；`FamilyCard.tsx` 的 `AnimatePresence` 只作用于卡片预览区，不影响列表 / 速览 / 样张。
- 数据与落盘：无。不碰 `data/`、`state.json`、字体库真身。
- 动效令牌：不改 `springs.ts`（LB-07），C2 只改 `exit` 与 `mode`，入场仍用既有 `spring` / `INTRO_OFF`。
- 回归项：G3 全量前端单测 + `tests/gridMetrics.test.ts` 新增；`tests/bootBoundary.test.ts`（渲染守卫）必跑。

## 5. 收工核对

- [x] 门禁原始输出贴本卡：G1 `OK`（zh-TW 1334/1334）· G2 `✓ built in 13.87s` · G3 `tests 529 / pass 528 / fail 0 / skipped 1`（原基线 523，净增 6）· G4 `Finished dev profile` EXIT 0 · G5 `336 passed / 0 failed / 16 ignored` · G6 `FAIL 0 · WARN 2 · PASS` · G7 `on` · M6 `PASS` · M2/M3 `PASS` · M10 `81` 行 · M11 `87 条 / 0 失效`
- [x] `check-scope.sh` 退出码 0（`通过：8 个改动文件全部在写入范围内`）
- [x] 新增测试 Revert 验证：改回 `120 + sizePx*1.5` → `fail 5 / pass 1`，改回后 `pass 6 / fail 0`
- [x] `CHANGELOG-agent.md` 追加；`STATE.md` 覆盖；`docs/agents/INDEX.md` 卡片口径同步
- [x] 打包 + 安装 + 用户真机验收：`FontManager_2.8.1_x64-setup.exe`（9.35 MiB，16:12 构建）装到 `E:\Users\87557\Desktop\FontManager\`，用户 2026-11-27 16:31 确认「都没什么问题」

### 5.1 返工留痕（QA 抓到、已修）

第 1 版把 `CARD_HEAD_HEIGHT` 按 `.card-head { min-height: 16px }` 取 16，96px 档算成 210。QA 实测指出 `.star-btn` 为 `--ctl-h: 28px`（`app.css:12271-12280` + `tokens.css:131`），且 `StarRating` 就是 `card-head` 的子项 → 头部真实 28。改为 28 后：8/14/18/24/32/48/64 档 210，96 档 214.6（旧公式 264，高估 49.4px）。教训：**取「min-height」当真实高度前，必须先确认容器内最高子项**——`min-height` 只是下限。

### 5.2 未做但已记录的

- `AGENTS.md` 门禁表 M10/M11 的「最后实测」仍写 74 行 / 60 条，本机实测已 81 行 / 87 条；`AGENTS.md` 不在本卡写入范围，留待下一张卡。
- 本机静默安装（`/S`、`/passive`、`/D=`）全部零落盘或超时，必须走图形向导；已在记忆里留痕，下次打包不要再试静默。

