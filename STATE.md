# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-27（滚动抖动修复 C1/C2 已交付：门禁全绿 + QA 独立验收 + 用户真机验收通过）

## 目标（本次会话）

按用户 2026-11-27 指示「先做第①②项，把画面别抖的问题修掉」，只做两项已批准修复（任务卡 `docs/agents/cards/2026-11-27-scroll-jitter.md`，M15 判级 = fast）：

1. **C1 网格估高对齐真实行高** —— `FontGrid` 的 `estimateSize` 不再随字号档位偏离真机行高（旧算式 32 档估 168 / 真机 210，96 档估 264 / 真机 214.6）。
2. **C2 卡片换字去掉 100ms 空档** —— `FamilyCard` 预览区从 `AnimatePresence mode="wait"` 换成 `popLayout`，「待加载占位 → 真字体」不再等占位淡出满 100ms，且退出节点不占文档流（不产生横移）。

## 现状（一句话）

两项都已实现并全绿：新增纯函数 `src/lib/gridMetrics.ts`（算式逐项从 CSS 推导，注释在文件顶部）+ 6 条钉死数字的测试 `tests/gridMetrics.test.ts`；`FamilyCard` 换字改 `popLayout`。**未打包、未 commit、未 push**，等 QA 独立验收与用户真机检查。

| 项 | 状态 | 证据 |
|---|---|---|
| C1 `gridRowHeight(sizePx)` | ✅ | 头部 **28**（`.star-btn` = `--ctl-h`）+ 预览块 `max(size*1.35, 10 + size*1.15)`。8/14/18/24/32/48/64 档内容高最高 114.4，+43 内边距/下边框 = 157.4 < `min-height:196` ⇒ 行高 **210**；96 档 28+129.6=157.6，+43=200.6 > 196 ⇒ 行高 **214.6** |
| C1 关键修正 ①（QA 抓到的 P1） | ✅ 已修 | 头部不是 `app.css:8214` 的 `min-height: 16px`（那只是下限），实际由星标 `.star-btn { width/height: var(--ctl-h) }`（`app.css:12271-12280` + `tokens.css:131` 的 28px，`FamilyCard.tsx:352-360`）撑到 **28**。按 16 算会把 96 档算成 210（真机 214.6，差 4.6px > 2px 验收线） |
| C1 关键修正 ② | ✅ | `FamilyCard.tsx:384` 的内联 `minHeight: size * 1.35` 顶掉 `app.css:8259` 的 `min-height: 46px` ⇒ 96 档预览块是 129.6（不是一行字的 110.4） |
| C1 越界临界点 | ✅ | 内容高 ≥153（预览块 ≥125 ⇒ 字号 ≈92.6px）才顶破 196 ⇒ 8 档里只有 96 一档外推（92 档仍 210 / 93 档 210.55）；旧算式 96 档 264 是**高估 49.4px** |
| C2 `AnimatePresence mode="popLayout"` | ✅ | framer-motion `PopChild` 在 commit 期间（useInsertionEffect，早于绘制）给退出节点注入 `position: absolute !important` + 实测宽高与 top/left ⇒ 新节点当帧进入、退出节点脱离文档流 |
| C2 只影响 pending→real | ✅ | `noscript` / `thumb` / `failed` 的 `initial` / `animate` / `transition`（`spring` / `INTRO_OFF` / `delay`）一字未动；`springs.ts` 未碰 |
| C2 减少动效瞬时切换 | ✅ | `exit` 时长接 `noMotion`（系统 `useReducedMotion` 或软件内 `motionPref === "reduced"`）→ 0 |
| G1 i18n | ✅ | `OK`（zh-TW 1334/1334 100%） |
| G2 `pnpm build` | ✅ | `✓ built in 15.75s`（头部改 28 之前）与 `✓ built in 13.87s`（改完之后），两次 `tsc` + `vite build` 全通 |
| G3 `pnpm test` | ✅ | `tests 529 / pass 528 / fail 0 / skipped 1`（2109ms）。**不含新文件时基线 523**，净增 6 条、0 条消失（本文件历史记的 517 是更早提交的口径，中间已有 6 条新测试落地） |
| Revert 验证 | ✅ | 把 `gridRowHeight` 改回 `120 + sizePx*1.5` → `pass 1 / fail 5`（actual 132 / 168 / 264 / 258 / 120）；改回后 `pass 6 / fail 0` |
| G4 `cargo check --locked --all-targets` | ✅ | `Finished dev profile … in 21.92s` EXIT 0（13 warnings lib / 12 warnings lib test，均为存量） |
| G5 `cargo test --lib` | ✅ | `336 passed / 0 failed / 16 ignored` 1.49s |
| G6 `check-silent-paths.mjs` | ✅ | `FAIL 0 · WARN 2 · PASS`（与基线同两条 WARN） |
| G7 `route-c.mjs --assert-on` | ✅ | `on` |
| M1 `check-scope.sh` | ✅ | `通过：8 个改动文件全部在写入范围内` EXIT 0 |
| M6 `check-deps.mjs` | ✅ | `无依赖清单/锁文件变化` `PASS` |
| M2/M3 `check-silent-errors.mjs` | ✅ | `未跟踪新文件：1 个（按全文新增行判定）` `PASS` |
| M10 `wc -l AGENTS.md` | ✅ | `81`（上限 150） |
| M11 `check-doc-freshness.sh` | ✅ | `3 个文档 / 87 条路径引用 / 0 失效` EXIT 0 |
| 真机检查 | ⏳ | 需人看：网格滚动拇指是否一次到位、搜索建议跳转是否不再「先落错再挪」、首屏换字是否不再「先灰后黑」 |

## 已做决策

1. **算式放在 `src/lib/gridMetrics.ts` 而不是组件内**：`node --test` 跑的是 Node 类型擦除，只能吃 `.ts` 吃不了 `.tsx`；纯函数才能把数字钉死。
2. **不取整返回值**：`estimateSize` 允许小数（96px 档 214.6、93px 档 210.55 这类值），取整会把「从 CSS 推导」这件事藏起来。虚拟列表与浏览器都吃小数高度。
3. **`min-height: 46px` 不写进算式**：`app.css:8259` 的这条被 `FamilyCard.tsx:384` 的内联 `minHeight: size*1.35` 顶掉，真机上不参与计算（评审粗算把它写成 `max(46, size*1.15)`，漏了这一项）。
4. **`.card-styles` 的 `border-top: 1px + padding-top: 6px` 不写进算式**：`FamilyCard.tsx:469-495` 是 `{expanded && …}` 条件渲染，默认态不挂载、不占高；即便算上，64 档也还有 38.6px 余量，不影响默认态行高。
5. **测试要能防「简化成 `return 210`」**：8..64 档同为 210 是 CSS 下限在起作用，所以额外用 92 / 93 / 120 / 400 四档钉住 `>196` 之后的外推分支（210 / 210.55 / 247 / 625）。
6. **头部按「最高子元素」取 28，不按 `min-height` 取 16**（QA 抓到的 P1，已返工）：`.card-head` 是 `display:flex; align-items:center`，`min-height:16px` 只是下限，真正定高的是星标 `.star-btn`（`--ctl-h: 28px`）。凡「下限 + 内容撑开」的盒子都必须按子元素取，否则高字号档会偏。第 1 版按 16 算，96 档给 210、真机 214.6。
7. **C2 选 `popLayout` 而不是手写绝对定位**：`src/app.css` 不在本次写入范围内，纯 CSS 方案不可行；`popLayout` 由 framer-motion 在 commit 期注入「绝对定位 + 实测宽高 + top/left」，比手写更稳（`.family-card` 本来就是 `position: relative`，anchorX/anchorY 默认 `left`/`top`，与 `offsetLeft/offsetTop` 同口径）。
8. **C2 保留 100ms 交叉淡出**（只去掉它的阻塞语义）：直接删 exit 会让底色「啪」地跳变；减少动效下时长压 0。
9. **不碰 `measureElement` / `overscan` / `getItemKey`**：它们是最终校正与有界实验参数，本次只修初值。

## 下一步（离开本会话前的交接）

1. **QA 独立验收**：重点看 C2 的「横移」这一条 —— 需要真机确认 `.card-preview`（`display:flex`）里待加载态淡出期间真字没有被挤位；以及 C1 在 8 档下滚动条拇指是否一次到位。
2. **用户真机检查**三项：网格滚动 / 搜索建议跳转 / 首屏换字。
3. **未做（按约束）**：打包 + 安装、commit、push。本卡改动全在工作区（5 改 + 3 新增，含本文件）。
4. **另案（照旧，不在本卡）**：① 位置地标（外部方案 5.4，中文族名取不出拼音首字母、排序键 `name` ≠ 显示名，约 1.5~2 人日）；② 存量 189 处吞错清理；③ M1 真实 PR 接线。
5. **口径漂移提示**：`AGENTS.md` 门禁表里 M10 / M11 的「最后实测」仍是 74 行 / 60 条，本机实测已是 81 行 / 87 条 —— `AGENTS.md` 不在本卡写入范围，未改，留给下一张卡统一更正。

## 约束（本卡写入范围 / 非目标）

- 允许写：`src/components/FontGrid.tsx`、`src/components/FamilyCard.tsx`、`src/lib/gridMetrics.ts`、`tests/gridMetrics.test.ts`、`CHANGELOG-agent.md`、`STATE.md`、`docs/agents/INDEX.md`、`docs/agents/cards/2026-11-27-scroll-jitter.md`。
- **非目标**：不改版本号（`package.json` / `src-tauri/tauri.conf.json` / `src-tauri/Cargo.toml`）、不加依赖、不动 `src/lib/momentumScroll.ts` / `src/design/tokens.css` / `src/design/springs.ts`、不动 `src/app.css`（所以 C2 只能靠 motion 的行为，不能新增类）、不整理旧代码、不 commit / 不 push / 不打包。
- 不许吞错（空 catch / catch 只 return null）；本次无新增 catch。

## 上下文健康度

本卡工作已完成并全绿，未完成事务只有**QA 验收 + 用户真机检查 + commit/push**。接手顺序：`AGENTS.md` → `DECISIONS.md` → 本文件 → `docs/agents/cards/2026-11-27-scroll-jitter.md` → `src/lib/gridMetrics.ts`（算式推导在文件顶部）。
**注意：改动全在工作区未提交，换机器/重克隆都会看不到。**
