# 任务卡：速览界面（QuickBar）滚动卡顿 —— P0 三处修复

> 来源：用户 2026-11-27 反馈「速览界面滚动卡顿」。诊断由工程师（寇豆码）完成、QA（测试）独立复核。**根因表述（中性版，别当结论读）**：滚动链路上存在多处同步工作块 —— `measureElement` 读 `offsetHeight` 的强制同步布局、预取带触发的子集加载 IPC、`resizeItem → notify(false)` 的二次提交，以及区间变化时的同步渲染提交；本卡只处理其中**可独立落地的三处**（见 §2），**不代表已消除卡顿根因**（射程见 §7）。不是字体解码慢。
> 裁定结论：三处各付什么成本要说准 —— ① 移除**输入任务内的同步工作块**（**不减少工作量**，只改调度）；② 是**噪声级重复计算**（≈0.073ms/渲染）；③ 只在**光标压在列表上**时生效（滚动时连续启动 180ms 背景过渡）；三者都只在滚动路径上生效，静止态视觉与交互一字不动。

- 通道：fast（未命中 S1–S12；证据见 §3 判级留痕）
- 写入范围：`src/components/QuickBar.tsx`, `src/app.css`
- 允许新增：`docs/agents/cards/2026-11-27-quickbar-scroll-p0.md`
- S8=否（本轮未发生顶格重试）
- 验收标准：(1) 滚动时虚拟列表的区间变化不再走 `ReactDOM.flushSync`，重渲染回到 React 正常调度（**只改调度、不减少工作量**，见 §2 ①）；(2) `useVirtualizer` 收到的 options 对象、`getItemKey`、`estimateSize` 身份在数据不变时逐帧稳定，virtual-core 的 `getMeasurementOptions` 缓存不失效、`pendingMin` 不被逐帧清空（**收益经 QA 实测为 ≈0.073ms/渲染，噪声级**，见 §2 ②）；(3) 关闭同步提交后不出现白边 / 错位，且余量算式必须用本仓真实常量（`followSpeedLimit` 上限 18000px/s → 60fps 300px/帧、长帧 900px/帧 = **1.5 帧 / 0.5 帧**余量），不达标则 `qbOverscan` 调 6–8；(4) 滚动期间 `.qb-item` 的 180ms 背景过渡被压掉，静止后恢复 —— **此项是人工观察项，不是机械门禁**（③ 无单测，理由见 §7）；(5) `families` 变化（换筛选、改搜索词）时行 key 仍然正确，不出现串行 / 复用错行；(6) 静止态视觉、hover 手感、`prefers-reduced-motion` 行为不变。
- 证据要求：跑 `pnpm i18n:check`（G1）、`pnpm build`（G2）、`pnpm test`（G3）贴**原始输出**（G2 必须出现 `✓ built in`；G3 必须 `fail 0`、`tests` 总数不得低于 **529**、`pass` 不得低于 **528** —— 基线是 `tests 529 / pass 528 / skipped 1`，卡里早先写的「pass ≥ 529」是笔误，按字面会把基线也判成不达标）；`node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi`（G6）、`node tools/route-c.mjs --assert-on`（G7）、`bash scripts/check-scope.sh docs/agents/cards/2026-11-27-quickbar-scroll-p0.md`（M1）、`node scripts/check-silent-errors.mjs --base HEAD`（M2/M3）；外加手动掉帧计数（§6 两条腿协议，`src/lib/frameWatch.ts` 的 >50ms 计数）。
- 禁止：新增/升级依赖 / 改 DTO.schema / 改 `docs/agents/load-bearing.md` / 动 `src/app.css` 的 `qb-radius` 相关行（LB-08，命中即 S2 升 slow）/ 动 `fontStore.ts` / 动 `momentumScroll.ts` / 顺带整理「看起来也能优化」的其他代码 / 任何未列文件
- 越界后果：任务整体打回（M1 机械检查）

## 1. 背景（三处各自的实证）

只读勘察（2026-11-27，`git rev-parse HEAD` = `fc89009`）：

1. **同步提交**：`node_modules/@tanstack/react-virtual/dist/cjs/index.cjs:25` 默认 `useFlushSync = true`，`:91-95` 在 `sync` 区间变化时直接 `reactDom.flushSync(rerender)`。滚动时区间每变一次 → 一次不可中断的同步渲染，13 行 `QuickItem` + `measureElement` 读 `offsetHeight`（强制同步布局）全挤进同一帧。**注意（QA 修订）**：关掉它不减少工作量，只是改调度 —— 根因表述用「输入任务内的同步工作块」，不写「卡顿根因已消除」。
2. **options 身份**：`@tanstack/virtual-core/dist/cjs/index.cjs:560-582` 的 `getMeasurementOptions` 用 `[count, paddingStart, scrollMargin, getItemKey, enabled, lanes, laneAssignmentMode]` 做浅比较 memo，回调体里 `this.pendingMin = null`。`QuickBar.tsx:687` 的内联 `getItemKey: (i) => families[i].name` 每次渲染都是新身份 → 缓存逐帧失效、`pendingMin` 逐帧清空，测量从头重算。**量级（QA 实测）**：单次全量重建 0.0759ms vs memo 命中 0.0030ms ⇒ ≈0.073ms/渲染，噪声级，是「去掉不该有的重复计算」而非卡顿主因。
3. **hover 过渡**：`src/app.css:7143` `.qb-item { transition: background-color var(--t-quick) ease-out }`（`--t-quick: 180ms`，`tokens.css:87`）。滚动中行从光标下连续穿过，每穿过一行就启动一次 180ms 背景过渡 → 连续重绘整行背景（`background-color` 是 paint 属性，不走合成器）。

## 2. 变更内容

### P0-① 关闭虚拟列表的同步提交（`src/components/QuickBar.tsx`）

`useVirtualizer({...})` 增加 `useFlushSync: false`（该字段在 `@tanstack/react-virtual/dist/esm/index.d.ts:12` 有类型声明，v3.14.5 支持）。

**`overscan` 依据（回应「关掉会不会露出白边」）—— 第一版算错了，这里是复查后的真上界**：

- `MAX_RENDER_SPEED = 1600`（`momentumScroll.ts:92`）；`followSpeedLimit = max(1600, |v|×3)`（`:162-163`），`|v|` 被 `measureVelocity` 夹在 `GLIDE_MAX_VELOCITY = 6000`（`:64` / `:204`）→ 上限 **18000px/s**；`dt = clamp(Δ/1000, 0.001, 0.05)`（`:332`）、`cap = speedLimit × dt`（`:178-180`）。
- ⇒ **60fps 单帧上限 ≈300px**、**单帧 50ms 时上限 900px**（正是要优化的那种帧）。第一版写的「单帧位移远小于 448px」是错的（把 1600 当成了上限，忽略了 `×3` 与 `dt` 上限）。
- `overscan: 4` × 112px = **448px** ⇒ 能盖 **1.49 个 16.7ms 帧**、只盖 **0.50 个 50ms 帧**。结论按条件分开写，不简化成「一定不露白」：**常态 60fps（单帧 ≤300px）有富余**；**「≥3 格/帧」的连甩 + 50ms 卡帧复合出现时可能露一帧白**。**保持 4 的理由**：长帧本身已意味着整帧崩了，而 6 行 = 672px、8 行 = 896px 也追不上 900px；抬默认值是让每次提交都多挂几行 DOM，与「不增加滚动开销」相抵。⇒「**最大滚速 + 卡帧时不得露白**」列为 §6 里的**阻塞型**手动验收项；真机看到白边时用 `qbOverscan` 开关临时调 6 复测（**改默认值要另开卡**，见 §7）。

**已知行为风险（QA 提出，列入 §6 手动用例）**：`scrollToIndex` 没有独立的 `notify(true)`（`notify` 只在 `virtual-core:cjs:360/883/1100` 三处），它靠 scroll 事件走到「滚动中」那条路。关掉 flushSync 后它同样延后一帧提交 → `QuickBar.tsx` 的「右键菜单打字即搜 → 滚到该族」跳转后**首帧可能出现一条空白带**。用例见 §6「通过标准」里的**阻塞型肉眼项 2**（滚动容器是 `.qb-body`，跳转后盯 1–2 帧）。

### P0-② 稳定 options / `getItemKey` / `estimateSize` 身份（`src/components/QuickBar.tsx`）

- `estimateSize` → `useCallback`，依赖 `[sizeIndex]`。**注意因果**：`estimateSize` 与 `gap` **不在** `getMeasurementOptions` 的 memo 依赖里（`virtual-core:cjs:562-569` 只有 `[count,paddingStart,scrollMargin,getItemKey,enabled,lanes,laneAssignmentMode]`），所以「换字号档 → 测量缓存失效」**不成立**；换档是靠 `measureElement` 实测（`resizeItem → itemSizeCacheVersion++`）纠正的。这里 `useCallback` 只是让 options 对象真的稳定。
- `getItemKey` → `useCallback`，依赖 `[families]`；返回 `families[i]?.name ?? \`#${i}\``。**这是全卡唯一真正起作用的身份稳定点**（memo 依赖里只有它）。QA 用真 virtual-core（4211 项 / 10 次重渲染）实测：稳定 key 命中 10/10、内联 key 重建 10/10；单次全量重建 **0.0759ms** vs 命中 **0.0030ms** → 净收益 **≈0.073ms/渲染**（16.7ms 帧的 0.4%，**噪声级**）。机制成立，但它**不是**卡顿主因，不许拿它当性能修复的证据。
- `getScrollElement` → `useCallback(…, [])`（只读 ref，恒稳定）。
- 整个 options 对象 → `useMemo`，依赖 `[families.length, getScrollElement, estimateRowSize, getRowKey]`。**它严格来说不是必需的**（`useVirtualizerBase` 每次渲染都 `instance.setOptions(resolvedOptions)`，`dist/cjs/index.cjs:115`，options 永远最新），保留它只是把「这个对象不该逐帧变」写成代码，零代价、零功劳。
- 越界兜底（`?? \`#${i}\``）是**防御性加固**，不是修了一个既有崩溃：`indexFromElement` 在节点缺 `data-index` 时返回 **-1**（`virtual-core:cjs:775-783`）→ `getItemKey(-1)` → 旧写法 `families[-1].name` 抛 `TypeError`；但本组件恒渲染 `data-index`，ResizeObserver 那条路又被 `resizeItem` 的 `index >= count` 守卫（`:828-832`）挡住 → 现实里走不到。理由已按此改写进代码注释。

### P0-③ 滚动期间压掉行 hover 过渡（`src/components/QuickBar.tsx` + `src/app.css`）

- JS 侧：`useEffect` 在 `.qb-body` 上挂 **passive** `scroll` 监听；首次滚动把 `data-scrolling="true"` 写到 `.qb-body`，尾部 140ms 静默后摘掉。**只用 DOM 属性，不用 setState** —— 一旦 setState 就是每帧一次 React 重渲染，等于把 ① 的收益还回去。**安全性依据（QA 要求写死）**：`data-scrolling` **从未出现在 JSX 里**，React 只清理自己渲染过的属性，所以任何 re-render 都不会把属性摘掉；反过来说，一旦把它写成 JSX 属性（哪怕值 `undefined`），每次 re-render 都会清掉它，那时就**必须**配 state。监听随 `docked` 变化重挂（`.qb-body` 在收起态不挂载，`[]` 依赖会拿到 `null` 并永远不再挂上）。清理时摘监听 + 清定时器 + 摘属性。
- CSS 侧：`.qb-body[data-scrolling="true"] .qb-item { transition: none }`（权重 (0,3,0) > `.qb-item` 的 (0,1,0)，且不依赖规则顺序）。只压 `.qb-item` 自己那条 `background-color`；`.qb-anchor` **不压**的理由要写准：它的 transition 列表里**也有** `background-color`，但 hover 态与静止态**同色**（都是 `--qb-anchor-hover`，`app.css:7212` / `:7230`），滚动穿过时只有 transform / opacity 变化（走合成器、不重绘）—— 是「按实际会变的属性判断」，不是「它只有两条过渡」。

## 3. 判级留痕

- 判级：`bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-27-quickbar-scroll-p0.md`
- 结果（首次判级 = 动代码之前，工作区只有本卡自身 78 行）：见下方（**逐字保留脚本输出，不转述**；改动完成后的定稿复跑在 §5）

```text
判级：fast（未命中 S1–S12；diff 1 文件/78 行；base=HEAD；rules=S-1.3）
  - 注：S8=否（任务卡声明，未触发顶格重试）
EXIT=0
```

判级说明：`src/components/QuickBar.tsx` **不在** `docs/agents/load-bearing.md` 的 LB-01~LB-10 路径内。`src/app.css` 在 LB-08 的引用面里，但规则表把 app.css 的特例写成 **S2：diff 里出现 `qb-radius` 才升 slow**；本卡只动 `.qb-item` 的 transition 与一条新增属性选择器规则，**不碰 `qb-radius`**，因此不命中 S2。

## 4. 影响分析（fast lane 轻量版）

- 直接影响：2 个文件。实测 `git diff --stat`：`src/components/QuickBar.tsx` +139/−8 行，`src/app.css` +18/−0 行；合计 **157 增 / 8 删**。增量里绝大部分是**注释**（QA/主理人要求把实证、算式、取舍、条件表述写进代码，避免下一张卡复用错的依据）；**可执行代码**只有：`useFlushSync: false`（1 行）、三个 `useCallback` + 一个 `useMemo` 的包裹、12 行滚动监听、1 条 CSS 规则。**没有**重写 `QuickItem`、没有改行结构。
- 间接影响：`QuickItem` 本身不改；行 key 语义不变（仍是族名），所以 `measureElement` 的实测缓存命中口径不变。
- 数据与落盘：无。不碰 `data/`、`state.json`、字体库真身。
- 动效令牌：不改 `tokens.css` / `springs.ts`（LB-07）；③ 只是**滚动期间跳过**既有 `--t-quick` 过渡，令牌数值与引用一字不动。
- 回归项：G3 全量前端单测（无 QuickBar 专项测试，`tests/dockHint.test.ts` 依赖 QuickBar 的文案拆分口径，必跑）；G2 类型检查覆盖 `useVirtualizer` 新字段。

## 5. 门禁原始输出

全部在**代码定稿后**重跑一遍，输出逐字粘贴（不转述）。

### G1 `pnpm i18n:check`

```text
$ pnpm i18n:check 2>&1 | tail -6

zh-TW.json — 1334/1334 keys (100.0%)  plurals: other
  complete

OK
G1_EXIT=0
```

（`OK` 是全量 9 个语言包全 `complete` 之后脚本给的总结论；上面按 `tail -6` 截了尾部，未删改任何行。）

### G2 `pnpm build`

```text
$ pnpm build 2>&1 | tail -6

(!) Some chunks are larger than 500 kB after minification. Consider:
- Using dynamic import() to code-split the application
- Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options/#output-manualchunks
- Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
✓ built in 7.84s
G2_EXIT=0
```

### G3 `pnpm test`

```text
$ pnpm test 2>&1 | tail -10

1..529
# tests 529
# suites 0
# pass 528
# fail 0
# cancelled 0
# skipped 1
# todo 0
# duration_ms 1833.121
G3_EXIT=0
```

基线口径（`2026-11-27-scroll-jitter.md` §5）：`tests 529 / pass 528 / fail 0 / skipped 1`。本卡前后**完全一致** —— 529 条里 1 条是既有的 skip，pass 数未降。

### G6 `node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi`

```text
安装器静默路径检查 —— src-tauri/windows/installer.nsi
扫描：1079 行 · MessageBox 3 处 · /S 区段内 Abort/Quit 9 处 · 预处理嵌套深度残留 0

[WARN] 行 312（Function ZfmDirLeave） MessageBox 位于 Function（/S 下页面回调不执行，仅影响 GUI 路径）；若将来把这段挪进 Section/.onInit，必须改成 ${If} ${Silent} 分流

[WARN] 行 518（Function .onInit） Abort 前 5 行没有 SetErrorLevel → 退出码依赖 NSIS 默认值（位于 !if 预处理块内，当前构建可能不参与编译）；显式写 0 或 1（成功路径在 .onInstSuccess 里置 0）

结果：FAIL 0 · WARN 2 · PASS
G6_EXIT=0
```

### G7 `node tools/route-c.mjs --assert-on`

```text
on
G7_EXIT=0
```

### M2/M3 `node scripts/check-silent-errors.mjs --base HEAD`

```text
[check-silent-errors] 比较基线：HEAD
[check-silent-errors] 未跟踪新文件：0 个（按全文新增行判定）
存量未判定（本门禁只判新增行，存量清理需另开含源码范围的任务卡）
PASS
M2M3_EXIT=0
```

### M1 `bash scripts/check-scope.sh docs/agents/cards/2026-11-27-quickbar-scroll-p0.md`

```text
[check-scope] 通过：3 个改动文件全部在写入范围内
M1_EXIT=0
```

### 判级复跑 + `git diff --stat`

```text
判级：fast（未命中 S1–S12；diff 3 文件/433 行；base=HEAD；rules=S-1.3）
  - 注：S8=否（任务卡声明，未触发顶格重试）
TRIAGE_EXIT=0

$ git diff --stat
 src/app.css                 |  18 ++++++
 src/components/QuickBar.tsx | 147 +++++++++++++++++++++++++++++++++++++++++---
 2 files changed, 157 insertions(+), 8 deletions(-)

$ git status --short
 M src/app.css
 M src/components/QuickBar.tsx
?? docs/agents/cards/2026-11-27-quickbar-scroll-p0.md
```

口径说明：`433 行` = 本卡自身 `268 行`（未跟踪文件全文计入 S7）+ 代码侧 `165 行`（157 增 + 8 删，即 `git diff --stat` 的「157 insertions(+), 8 deletions(-)」）。增行里**大部分是注释**：四轮复核要求把实证/算式/取舍/条件表述写进代码，所以行数从首版的 110 涨到 157；**可执行代码的净变化只有 `useFlushSync: false` 一行 + 三个 useCallback/useMemo 包裹 + 12 行滚动监听**。

### 附注：注释纠错后的定点复跑（按主理人指示，只跑 G2 + M1）

第 3 轮改动只动注释与任务卡（① 余量结论改为**分条件表述**、§7 补「已知观察项（overscan 触发条件 + 改默认值须另开卡）」与**射程声明**），因此按指示**不重跑全量**，只复跑类型/构建与越界检查：

```text
$ pnpm build 2>&1 | tail -1
✓ built in 7.84s
G2_EXIT=0

$ bash scripts/check-scope.sh docs/agents/cards/2026-11-27-quickbar-scroll-p0.md
[check-scope] 通过：3 个改动文件全部在写入范围内
M1_EXIT=0
```

G1/G3/G6/G7/M2-M3 的结论沿用上表：本轮 diff 里**没有任何可执行代码变化**（`git diff` 的增行全为注释），G3 的用例集合与运行环境未变。

### 附注 2：定稿复核 D1–D3 后的留痕（只跑 tsc + diffstat）

第 4 轮只改文字（卡头中性表述、`getRowKey` 注释的引用与 RO 机制、§2-① 断链、两处 nit），按指示**不重跑 G1–G7**：

```text
$ npx tsc --noEmit
TSC_EXIT=0

$ git diff --stat
 src/app.css                 |  18 ++++++
 src/components/QuickBar.tsx | 147 +++++++++++++++++++++++++++++++++++++++++---
 2 files changed, 157 insertions(+), 8 deletions(-)

$ git status --short
 M src/app.css
 M src/components/QuickBar.tsx
?? docs/agents/cards/2026-11-27-quickbar-scroll-p0.md
```

可执行代码与第 3 轮**逐字相同**（本轮 diff 增行只有注释行），所以 G1–G7 的结论不变。

### 独立复核（`software-qa-engineer`，2026-11-27）

QA 用自己的工具链复跑，**与上表一致**：`npx tsc --noEmit` EXIT 0；`node --test "tests/**/*.test.ts"` = `tests 529 / pass 528 / fail 0 / skipped 1`（2004ms）；M1 `通过：3 个改动文件全部在写入范围内` EXIT 0；M6 `PASS`；M2/M3 `PASS`；G7 `on`（G1 / G2 的 vite 半边 / G6 未复跑，以上表为准）。QA 另用真 virtual-core 做了 ② 的机制实测（见 §2 ②）。

**QA 提的 4 条必改项 + 1 处卡内笔误全部已改**（改的是注释与本卡，未改行为）：① 白边算式改真上界 + 阻塞型验收项；① 措辞降级；② `estimateSize` 因果修正 + 0.07ms 量级 + 越界改称防御性加固；③ `.qb-anchor` 理由修正 + 补「不在 JSX 里」依据；第 5 项是卡内自相矛盾（「pass ≥ 529」笔误 → `pass ≥ 528 / tests ≥ 529`）。另据 QA 意见重写了 §6 验收协议（reset + 两条腿 + ≥30% 通过标准）。

## 6. 手动验证协议（两条腿；第一版协议有两个会让数字失效的坑，已按 QA 意见重写）

**坑 A：`drops` 是累计值。** `frameStats` 是模块级单例（`frameWatch.ts:62`），`reset()` 全仓**无人调用** → 第 2、3 轮会把前几轮的掉帧算进去，中位数失去意义。**每轮开始前必须 `frameStats.reset()`**（读前后差值等价）。
**坑 B：dev 的数字不代表用户看到的，而打包版敲不进控制台。** dev 是 development 版 React + HMR，绝对帧开销远高于打包版；打包版 WebView2 又不能用 `--remote-debugging-port`（`DiagHud.tsx:8-9` 写死：会让渲染进程崩）→ dev 那套 `import(...)` 在真机上无法执行。所以分两条腿。

### 腿 1：dev 侧（只做「同环境改前 vs 改后」的相对对比）

1. `pnpm dev`，Alt+` 唤出速览；每轮先 **reload**（清 LRU、冷启动一致）+ 滚到同一行起点。
2. 控制台 `import("/src/lib/frameWatch.ts").then(m => { window.__fw = m; return m.startFrameWatch(); })`。
3. 每轮：`window.__fw.frameStats.reset()` → 滚轮连滚 **3 秒** → 读 `window.__fw.frameStats.snapshot().drops`。**3 轮取中位数**。
4. 同一套流程在「改前」的构建上再跑一遍（`git stash` 或旧包），比两个中位数。

### 腿 2：打包侧（关闭用户 bug 的权威证据）

1. 用 `?diag=1` 启动/打开挂 DiagHud（`localStorage["zfm.exp.diag"]=1` 亦可），HUD 文本尾段是 `frame N drop M worst W`。
2. 同机、同字体库、同窗口尺寸，滚 3 秒；读 **drop 的差值**（相邻两次快照相减），`worst` 一并记。UIA 读 `role="status"` 或截图均可，**不需要控制台**。
3. 3 轮取中位数，改前 / 改后各一组。
4. **改前基线从哪来（否则腿 2 不可执行）**：手边已安装的 **2.8.2** 包（`E:\Users\87557\Desktop\FontManager\`，`2026-11-27-scroll-jitter.md` §5 记录）不含本卡改动，直接用它跑改前那组，**不必回滚或重装**；改后那组用含本卡改动的新包。两次都用同一个字体库、同窗口尺寸、同 `?diag=1`。

### 通过标准（两腿都要）

- 腿 1：`Δdrops` 中位数相对改前**下降 ≥30%**，且 `worst` 不上升。
- 腿 2：同上；**只有腿 1 改善、腿 2 不动 → 不算修好**（说明改的只是 dev 环境噪声）。
- **阻塞型肉眼项**：最大滚速（连甩十几格）下**不得出现白边 / 行错位**；出现就按 §2 ① 把 `qbOverscan` 调到 6–8 重测，仍不行则本卡不算达标。
- **阻塞型肉眼项 2**：右键菜单「打字即搜」选中一个族 → 列表滚到该族，**盯跳转后 1–2 帧**不得出现空白带（`scrollToIndex` 同样受延后一帧提交影响，见 §2 ①末段）。

## 7. 未做但已记录（不在本卡范围）

- **已知观察项：`overscan` 保持 4，未改默认值**。算式见 §2 ①（448px = 1.49 个 16.7ms 帧 / 0.50 个 50ms 帧）。**触发条件**：真机上以最大滚速连甩（≥3 格/帧）且同时遇到 50ms 级卡帧时，**可能露一帧白**。**处置**：先把 `experiment.quickbarOverscan()` 的 `qbOverscan` 开关（0–20）调到 **6** 复测；若要改默认值，**必须另开卡**并同时改 `src/lib/experiment.ts:89` 的默认值与 `tests/experiment.test.ts:41` 的断言（两处都在本卡写入范围之外，动它就是越界）。
- **射程声明（避免这张卡被当成 bug 的收口）**：本卡只覆盖**三件事** —— ① 虚拟列表的同步提交（`useFlushSync`）、② 测量缓存的身份稳定（`getItemKey`/options）、③ 滚动的行 hover 过渡。它**不覆盖** QA 实测排在滚动主因**前两位**的两项：**(a) 新行进 240px 预取带触发 `ipc.listPreviewFont` 子集加载**；**(b) `measureElement` 读 `offsetHeight` 的强制布局链（`resizeItem → notify(false)` 二次提交 + IO 的第三次提交）**。因此**这张卡不能用来关闭用户那条卡顿 bug**；② 是 0.07ms 级噪声、① 只改调度不改工作量、③ 只在「光标压在列表上」时有效。后续需**另开卡**做 (a)(b)，并建议一并考虑 `QuickItem` 的 `React.memo`（滚动时 `families` 数组不变、`family` 对象身份稳定 → memo 有效，只剩 1–2 个新行）与去掉 `.qb-item` 的 `content-visibility: auto`（虚拟化后收益≈0，却与 `measureElement` 实测打架）。
- ③ 属**人工观察项**：本仓没有 QuickBar 的渲染测试台（`tests/dockHint.test.ts` 只测文案拆分），要新增「滚动时 `.qb-body` 带 `data-scrolling`」的测试需新建 `tests/*.test.ts` + DOM 环境，**超出本卡写入范围**，因此 ③ 靠「读代码路径 + §6 手测」确认，**不假装有单测、不在 §8 勾成「已验收」**。
- `QB_SCROLL_IDLE_MS = 140` < `GESTURE_GAP = 250`（`momentumScroll.ts:55`）：慢速点滚（每 200ms 一格）时属性会 off/on 反复翻转，每次翻转 = 一次属性写 + 13 个后代样式重算（微秒级）。代价可接受，但意味着「压过渡」在慢滚下是**断续生效**的，不是全程生效。
- 越界兜底的 key 形状 `#${i}` 理论上可能与一个名字就叫 `#3` 的字族撞 key（`itemSizeCache` / `elementsCache` 会串）。QA 判定可忽略，本卡接受：真撞上的前提是族名以 `#` 开头且恰好等于越界下标，而越界本身已是「不该发生」的路径。要彻底干净可改成 `\u0000${i}`，但那会让代码可读性变差，收益为零。
- 诊断里被否决的项（位置地标、`contain: strict`、字体先加载后挂载）理由见 `2026-11-27-scroll-jitter.md` §1，不重复。
- 本卡**未**改 `STATE.md` / `CHANGELOG-agent.md`（不在写入范围）；收口后需由主理人在下一张卡里补记。

## 8. 收工核对

- [x] 三处 P0 全部落地（①`useFlushSync: false` ②options/`getItemKey`/`estimateSize` 身份稳定 ③滚动期压掉行背景过渡）
- [x] 门禁原始输出贴 §5（代码定稿后重跑）：G1 `OK` · G2 `✓ built in` · G3 `tests 529 / pass 528 / fail 0 / skipped 1` · G6 `FAIL 0 · WARN 2 · PASS` · G7 `on` · M2/M3 `PASS` · M1 退出码 0
- [x] 判级 `fast`（S-1.3），未命中 S1–S12；`src/app.css` 未动 `qb-radius` 相关行（S2 不命中，见 §3）
- [x] 未加依赖、未改 DTO、未动承重墙、未顺带整理其他代码
- [x] 独立复核（`software-qa-engineer`）**4 条必改项 + 1 处卡内笔误**已全部落到代码注释与本卡：① 白边算式改成真上界 + 阻塞型验收项；① 措辞去掉「根因就是它」；② 修 `estimateSize` 因果 + 补 0.07ms 量级 + 越界改称「防御性加固」；③ 修 `.qb-anchor` 理由 + 补「不在 JSX 里」这条正确性依据；第 5 项为笔误（`pass ≥ 529` → `pass ≥ 528`）
- [x] 第 3 轮（主理人 + QA 定稿复核）D1–D3 与两条 nit 已改：卡头改中性表述；`getRowKey` 注释的占位引用与 RO 机制说错改准（`virtual-core:cjs:804-827` / `:135-143`）；§2-① 断链改指 §6「阻塞型肉眼项 2」；「5 条 / 四条必改」统一为「4 条 + 1 处笔误」；§6 腿 2 补改前基线来源（已装的 2.8.2）
- [ ] **人工观察项（非机械门禁）**：滚动期过渡确实被压掉（需肉眼/录屏确认）
- [ ] 用户真机验收（§6 两腿：dev 相对对比 + 打包 `?diag=1` 的 drop 差值 + 两条阻塞型肉眼项）

