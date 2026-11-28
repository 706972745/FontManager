# 任务卡：速览窗口展开/收起动画 —— 曲线 + 时长 + LEAD 相位三处修正

> 来源：用户 2026-11-28 反馈「速览界面的展开动画和收起动画在视觉上看起来并不是很流畅」。
> 诊断由工程师（寇豆码）完成、QA（严过关）独立复核（复核结论：采信主结论、修正 4 处细节，已并入本卡 §1）。
> **射程声明**：本卡只改「速览窗口高度动画」这一条链的**时间轴形状**（曲线 / 时长 / LEAD 的映射方式）。不碰任何守卫、不碰状态机、不碰 CSS 过渡、不碰圆角与内缩口径、不碰 Rust 侧。**改前改后的动画「时长观感」会变长（200ms → 325ms），这是刻意的产品取舍**，见 §2 ①。

- 通道：fast（未命中 S1–S12；判级留痕见 §3）
- 写入范围：`src/lib/useQuickbarDock.ts`, `src/lib/quickbarAnim.ts`, `tests/quickbarAnim.test.ts`
- 允许新增：`docs/agents/cards/2026-11-28-quickbar-anim-easing.md`
- S8=否（本轮未发生顶格重试）
- 验收标准：(1) 窗口高度动画的缓动由手写 `1-(1-t)^3` 换成**与设计语言同源**的 `cubic-bezier(0.4,0,0.2,1)`（`src/design/tokens.css:108` 的 `--ease-std` 同款），JS 侧新增纯函数并有单测锁住「与令牌数值一致」，**不新增第四条曲线**；(2) 往返时长 `ANIM_MS` 由 200 提到 280，且**必须与 (1) 成对**——单独换曲线不降低峰值位移（实测 200ms + 新曲线：窗口 216.3 / **内容 276.2**，内容轨反而比现状的 264.4 更差）；(3) LEAD 由「把内容压进 155ms」改为**相位延迟**（内容晚 45ms 起跑、跑满同样 280ms），总时长 = 280+45 = 325ms；改动后 `leadNormalized` 的**既有 7 条断言必须原样通过**（新语义下 `leadNormalized(1,D,L)` 仍为 1、起点前仍为 0、仍单调）；(4) 量化达标：Δ=980 逻辑 px、60fps 下**单帧最大位移 ≤ 170 逻辑 px**（现状窗口 225.2、内容轨 264.4；实测改后两条轨 153.7 / 155.4），且 45ms 处**窗口高度**从 523.8 降到 ≈76（「长出来却全透明」的空档缩 85%）、内容从**零斜率**起步（50/67/83ms 分别 0.7/14.4/52.1 px，现状 92/356/562）。**注意：相位延迟的定义就是滞后轨前 45ms 为 0，那 45ms 仍在**，消失的是「停一下再窜出去」里的后半段，验收时不许按「前 45ms 必须有位移」判；(5) 圆角不变量不变：窗口高度**始终 ≥** 内容高度（展开窗口轨领先、收起内容轨领先），`.qb-frame` 的内缩仍按**内容**高度算（`animateHeight` 里的 `writeFrameBox`，原样不动）；(6) 减弱动效（`motionReduced()` → `durationMs=0`）仍走 `animateHeight` 开头那条「一帧到位」分支，行为逐字不变；(7) 所有兜底超时（`finishTimer` / `zeroGuard` / `healGeometry` / `queueToggle`）随常量自动放宽，不许手改数值。
- 证据要求：跑 `pnpm i18n:check`（G1）、`pnpm build`（G2）、`pnpm test`（G3）贴**原始输出**（G2 必须出现 `✓ built in`；G3 必须 `fail 0` 且 **tests 总数 ≥ 548、pass ≥ 547**——基线 `tests 548 / pass 547 / skipped 1`，本卡新增用例后应只增不减，见手册 M7 单调性）；`bash scripts/check-scope.sh docs/agents/cards/2026-11-28-quickbar-anim-easing.md`（M1）；`node scripts/check-silent-errors.mjs --base HEAD`（M2/M3）；`node scripts/check-deps.mjs --base HEAD`（M6）。**不跑 G4/G5**：本卡不碰 Rust；**不跑 G6/G7**：不碰安装器与路线 C（理由写在 §5 末尾，不许沉默跳过）。
- 禁止：新增/升级依赖 / 改 DTO.schema / 动 `src/design/tokens.css` 与 `src/design/springs.ts`（LB-07，需 slow + 人工批准，本卡走 fast 所以绕开）/ 动 `src/app.css` / 动 `src-tauri/**` / 动 `fontStore.ts`（LB-02）/ 删除或改写任何守卫与提前返回（`animating` / `mutating` 闸门、`visibilityState` 短路、`zeroGuard`、`finishTimer`、`healGeometry`）/ 顺带整理「看起来也能优化」的其他代码 / 任何未列文件
- 越界后果：任务整体打回（M1 机械检查）

## 1. 背景与实证（诊断 + QA 复核后的口径）

现场（**改动前**的形态）：`src/lib/useQuickbarDock.ts` 的 `animateHeight` 是 **rAF 逐帧 + 每帧一次 `win.setSize()`** 的手写高度动画；全程 `ANIM_MS = 200`、两处纯 ease-out cubic `1 - Math.pow(1 - t, 3)`（窗口轨与内容轨各一处）、LEAD 45ms。

> 引用口径：本卡的代码位置一律按**函数名/符号**指认，不再写行号。原因：搬常量（`ANIM_MS`/`ANIM_LEAD_MS` 进 `lib/quickbarAnim.ts`）让 hook 整体位移了近 20 行，行号引用在这种改动里必然失效——本卡已经因行号踩过一次（见 §5 的 S7 一轮）。

三处结构性问题（按对观感影响排序）：

1. **曲线**：`1-(1-t)^3` 在 t=0 处导数 = 3，第一帧就吃掉总行程的 1/4。仓库自己已在 `src-tauri/src/window_morph.rs:29-32` 判过它（原文「起步那一帧就已经是最高速度，观感是猛地一冲，收尾又偏急」）并改用 `cubic-bezier(0.4,0,0.2,1)`；`src/design/tokens.css:106-108` 也立了 `--ease-std` 同款令牌。**原生形变换了、dock 这条没换** —— 同一套设计语言里两套曲线。
2. **时长**：`ANIM_MS=200`。Δ=980 逻辑 px、60fps 下平均 81.7 px/帧；任何单调曲线的峰值都在平均的 2.7 倍左右 ⇒ **峰值 225 px/帧**（内容轨更糟，见 ③）。
3. **LEAD 用「重映射」实现「延迟」，变成了「压缩」**：`:667-677` 里 `leadNormalized` 把内容进度映射成 `(t·200-45)/155`，于是展开时内容被压进 **155ms**：

| 轨道 | 有效时长 | 峰值位移（逻辑 px/帧，60fps，Δ=980） |
|---|---|---|
| 窗口（现状） | 200ms | 225.2 |
| 内容（现状） | **155ms** | **264.4** |
| 窗口（本卡后，280ms + standard） | 280ms | 159.5（斜率上界）／153.7（逐帧实测） |
| 内容（本卡后，280ms + standard + 相位延迟） | 280ms | 159.5（斜率上界）／155.4（逐帧实测） |

> 两列口径不同，别混用：`159.5` = Δ×16.67/280×峰值斜率 2.7347（连续上界）；`153.7/155.4` = 逐帧差分的实测值（一帧跨过的区间平均斜率必然低于峰值）。同一模型复算现状的 225.2/264.4 完全命中，说明两套口径是一致的。

「前 45ms 画面完全静止」是 ③ 的直接后果：窗口在长、但窗口比内容高出来的那截是**全透明**的（`src/app.css:14-19` + `tauri.conf.json` 的 `transparent:true, shadow:false`；`.qb-frame` 的实底只在 frame 盒内，`:6297-6298`），所以 `0~45ms` 用户看到的是「什么都没发生」。之后 155ms 冲完 980px —— 观感是「先停一下，再窜出去」。

**必须说清的一点（防口径漂移）**：改成相位延迟后，**内容轨前 45ms 仍然是 0**（这是「滞后」的定义，不是缺陷）。真正的改善是：① 45ms 时窗口只长到 ≈76px，而现状是 **523.8（解析值）/ 566.6px（首个 ≥45ms 的渲染帧，50.01ms）**，「长出来却全透明」的空档缩了 85%；② 内容从**零斜率**起步（`standardEase` 在 0 处导数为 0），50/67/83ms 分别是 0.7/14.4/52.1px，而现状是 92/356/562px。因此观感上消失的是「再窜出去」那一段，不是那 45ms。

**R1 独立复算（QA）**：报告首版写的 264/172 是按 50fps 算的（与其声明的 16.67ms 自相矛盾，且 172 超过该曲线在 60fps 下的数学上界 148.9）。**本卡一律采用 60fps 口径：现状 225 / 本卡后 160**。另：`setSize` 吃物理像素，DPR=150% 时上述数字整体 ×1.5 —— 这正是用户在这个分辨率下能看出「顿」的原因。

## 2. 变更内容

### ① 曲线：新增 `standardEase`，并把两处 `1-(1-t)^3` 换掉（`src/lib/quickbarAnim.ts` + `src/lib/useQuickbarDock.ts`）

- `quickbarAnim.ts` 新增纯函数 `standardEase(x: number): number`，实现 `cubic-bezier(0.4, 0, 0.2, 1)`：先牛顿迭代解 `Bx(t)=x`，不收敛再二分兜底（解法直接照 `window_morph.rs:49-87`，误差 ≤1e-5）。端点必须精确返回 0 / 1，非有限输入返回 0，越界输入 clamp。
- 曲线**不放 `src/design/springs.ts`**：那是 LB-07 承重墙，取 S1 → slow + 人工批准，本卡走 fast 故绕开。代价是 JS 侧多一份数值副本，**用单测锁住**（见 ③ 的「令牌一致性」用例）：读 `tokens.css` 正则取 `--ease-std` 的四个控制点，与 `standardEase` 内的常量逐字比对，不一致即红。这条测试替代的是「不许写死数字」的人工纪律。
- `animateHeight` 的 `step()` 里两处 `1 - Math.pow(1 - w, 3)`（窗口轨、内容轨）→ `standardEase(w)`。
- `ANIM_MS` 200 → **280**（`:33`）。**必须与曲线同批落地**：总行程与时长不变时，换曲线只挪峰值位置、不降峰值 —— 实测（200ms + standard）窗口 216.3、**内容 276.2**，内容轨反而比现状的 264.4 更差。（首版卡里写的「225 → 245」是错的：245 是老曲线在 200ms 的斜率上界 `980×16.67/200×3`，不是新曲线的结果。）280 而不是 300 的理由：300 会把总时长推到 345ms，热键/悬停的响应感明显变钝；280 的逐帧峰值 153.7/155.4 已达成目标且总时长 325ms ≈ Windows/MORPH 的 300ms 档。

### ② LEAD：从「压缩」改成「相位延迟」（`src/lib/useQuickbarDock.ts` + `src/lib/quickbarAnim.ts`）

总时长改为 `totalMs = durationMs + lead`；两条轨用**同一份**曲线与**同一段** 280ms，只是起跑时刻差 45ms：

```
t        = clamp(elapsed / totalMs)                  // 总进度
pLead    = min(1, t * totalMs / durationMs)          // 领先轨原始进度（= elapsed/duration）
pLag     = leadNormalized(t, durationMs, lead)        // 滞后轨原始进度
tw       = shrinking ? pLag : pLead                   // 窗口轨（保持不变式：窗口恒在身上）
tf       = shrinking ? pLead : pLag                   // 内容轨
```

`leadNormalized` **签名与不变量不变**（`t` 的语义从「以 duration 为总长的进度」改为「以 duration+lead 为总长的进度」，函数注释同步改），实现由 `(t·D-L)/(D-L)` 改为 `(t·(D+L)-L)/D`。已逐条验算：现有 7 条断言在新语义下**全部原样通过**（`t=1` → 1；`t=0` → 0 并被 clamp；`t=L/(2D)` → 0；`t=0.995` → 0.994 > 0.99；单调；`(1,10,45)` → 1 且不产生负数；有限）。**这 7 条断言一个字都不改**，只允许在文件里新增用例。

不变式核对（这是圆角能保住的原因，不许动）：展开时 `pLead ≥ pLag` ⇒ 窗口高度 ≥ 内容高度；收起时 `tw=pLag ≤ tf` ⇒ 窗口高度 ≥ 内容高度。两个方向「内容底边始终缩在窗口底边内侧」的结论与改动前完全一致，只是余量从「前段 141px、尾段 0.66px」变成「前段更大、尾段同样收窄到 0」。

### ③ 单测（`tests/quickbarAnim.test.ts`）

保留现有 3 个用例（断言不动），新增：

1. `standardEase` 端点：`(0)=0`、`(1)=1`、`(NaN)=0`、`(-0.5)=0`、`(1.5)=1`。
2. `standardEase` 起步慢（本卡的核心性质）：`standardEase(0.05) < 0.02`；作为对照，`1-(1-0.05)^3 ≈ 0.143`。
3. `standardEase` 单调不减 + 最大斜率 < 3.1（有限差分，步长 1e-3）。
4. **令牌一致性**：读 `src/design/tokens.css`，取 `--ease-std: cubic-bezier(a, b, c, d)` 的四个数，与 `standardEase` 暴露出的控制点常量逐个 `assert.equal`（防 JS 副本与 CSS 令牌漂移）。
5. `leadNormalized` 相位语义：`leadNormalized(t, D, L)` 对若干采样点等于 `clamp((t*(D+L)-L)/D)`；并断言「内容不被压缩」——`D=200,L=45` 时 `leadNormalized(1,...)` 为 1（不是旧实现修 bug 前的 0.775），且窗口到位那一刻（`t=D/(D+L)`）内容进度是 `(D-L)/D = 0.839`（`D=280,L=45`），**不等于 1** —— 内容还要再花 45ms 跑完剩下的 16%。

   > 注（首版此处写错，已改）：原先写「`t=D/(D+L)` 处内容进度 = 1」是把「总进度 1」和「内容进度 1」串成了一个。按定义 `pLag = (t(D+L)-L)/D`，代入 `t=D/(D+L)` 得 `(D-L)/D`。**照首版写这条断言，新实现必挂**（工程师已实测）。
6. **帧位移护栏**（就是要追的那条指标，Δ=980、60fps）：用 `t = k·16.67/totalMs` 逐帧算两条轨的高度，断言**两条轨的单帧最大位移都 ≤ 170 逻辑 px**，并断言「旧参数（200ms + `1-(1-t)^3`）算出的峰值 > 220」——后一半是反证，保证这条护栏真的在量一个会挂的东西。

### ④ 明确不改的（写出来防止后续「顺手」）

- 不动 `writeFrameBox` / `frameGlowInset` / `--qb-inset` 口径（都在 `animateHeight` 内）：内缩按内容高度算这一条是白片事故的修正，`frameGlowInset` 恒 0 是 2.7.6 砍阴影的结果，都与本卡无关。
- 不动 `.qb-frame` 的任何 CSS 过渡（`app.css:6315-6317`、`:6400-6402`）：它们只过渡 bg/border，`data-anim` 期间还全关，不参与高度。
- 不动 `QuickBar.tsx` 的 `frameStyle`（`:891-896`）：QA 复核把「React 清掉行内 height 导致一帧撑开」降级为**待验证的脆弱点**（机制成立但「必然被绘制」不成立：rAF 回调总在同一帧 paint 之前，每帧都会重写）。**本卡不修它**，理由：修法要动 `motion.div` 的 style 语义，风险大于收益，且无抓帧证据。验证方法留在 §7。
- 不动 `window_morph.rs`（原生形变已达顺滑基线）；不动 `window_dock.rs` 常量。

## 3. 判级留痕

- 判级：`bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-28-quickbar-anim-easing.md`
- 结果见下方（**逐字保留脚本输出，不转述**）：

首次判级（**动代码之前**，工作区只有本卡自身 185 行）：

```text
判级：fast（未命中 S1–S12；diff 1 文件/185 行；base=HEAD；rules=S-1.3）
  - 注：S8=否（任务卡声明，未触发顶格重试）
EXIT=0
```

定稿后的复跑见 §5。

判级说明（人工核对，非裁量）：

- **S1 不命中**：`src/lib/useQuickbarDock.ts` / `src/lib/quickbarAnim.ts` / `tests/quickbarAnim.test.ts` **都不在** `load-bearing.md` 的 LB-01~LB-10 路径表（§6 的 17 条）内。
- **S11 不命中**：不碰 `tokens.css` / `springs.ts`（曲线副本放 `lib/quickbarAnim.ts`，并用单测与令牌对账，见 §2 ①）。
- **S7 不命中（定稿口径 3 文件 / 496 行）**：3 个源码/测试文件。**曾经命中过一次**——代码定稿时卡还是未跟踪状态，`triage.sh` 把卡自身并进去，第一轮算出 617 行、第二轮（P1 修复后）算出 515 行，两次都判 `slow`。按 §5 的处置把卡单独提交后再复跑 ⇒ `fast`（496 ≤ 500）。三轮输出都留在卡里，不删不改。
- **S3 不命中**：模块桶只有 `src/lib` 一个（`tests/**`、`docs/**` 按 §3 排除），且不含 `src-tauri/*`。
- **S2 / S4 / S5 / S6 / S9 / S10 / S12 不命中**：不碰 app.css、不加依赖、不改 DTO/命令面、无权限或数据路径、不碰安装器与治理文件。

## 4. 影响分析（fast lane 轻量版）

- 直接影响：3 个文件。`useQuickbarDock.ts` 只改 3 处数值/表达式 + 时间轴映射（`ANIM_MS`、`:667-677` 段）；`quickbarAnim.ts` 新增一个纯函数 + 改一个既有纯函数的实现与注释；`tests/quickbarAnim.test.ts` 新增用例。
- 间接影响：`animateHeight` 的 4 个超时兜底（`finishTimer` `:651`、`zeroGuard` `:608`、`healGeometry` `:1279`、`queueToggle` `:1467`）都读 `ANIM_MS`，自动从 200 放宽到 280，无需手改；`animSettled()` 的语义不变（仍在最后一帧 `finish()` 里通知）。
- 观感变化（**产品取舍，用户已批准**）：单次展开/收起的**墙钟时长从 200ms 变 325ms**；悬停展开的总延迟从 `SETTLE_MS(100)+200=300ms` 变 `100+325=425ms`。峰值位移：展开窗口轨 225.2→153.7（−32%）、内容轨 264.4→155.4（−41%）；起步从「第一帧即峰值」改成「前 3 帧高度 **8.2 / 37.7 / 98.9**（对应位移 8.2 / 29.5 / 61.2）」。与 §1 的连续上界 159.55 的差：**窗口轨 −3.6%、内容轨 −2.6%**（逐帧差分必然低于峰值斜率，方向一致）。
- 数据与落盘：无。
- 回归项：G1（未动文案，应有 `OK`）、G2（类型检查覆盖新函数签名）、G3（`quickbarAnim.test.ts` 是本卡唯一专项测试）。

## 5. 门禁原始输出

代码定稿后重跑一遍，输出逐字粘贴（不转述）：

### G1 `pnpm i18n:check`

```text
es.json — 1368/1368 keys (100.0%)  plurals: many, one, other
  complete

fr.json — 1368/1368 keys (100.0%)  plurals: many, one, other
  complete

ja.json — 1334/1334 keys (100.0%)  plurals: other
  complete

pt-BR.json — 1368/1368 keys (100.0%)  plurals: many, one, other
  complete

ru.json — 1385/1385 keys (100.0%)  plurals: few, many, one, other
  complete

zh-CN.json — 1334/1334 keys (100.0%)  plurals: other
  complete

zh-TW.json — 1334/1334 keys (100.0%)  plurals: other
  complete

OK
EXIT=0
```

### G2 `pnpm build`

```text
dist/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2            25.96 kB
dist/assets/jetbrains-mono-latin-wght-normal-B9CIFXIH.woff2          40.40 kB
dist/assets/inter-latin-wght-normal-Dx4kXJAl.woff2                   48.26 kB
dist/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2               85.07 kB
dist/assets/sponsor-alipay-1EHHI9qV.png                             130.99 kB
dist/assets/sponsor-wechat-DhWDXrFx.png                             167.97 kB
dist/assets/springs-DwrBdJhz.css                                      0.85 kB │ gzip:   0.42 kB
dist/assets/setup-CW4c5lut.css                                       15.87 kB │ gzip:   6.04 kB
dist/assets/workshop-B1XwUcSU.css                                    25.86 kB │ gzip:   4.69 kB
dist/assets/main-BudOwZ_M.css                                       206.88 kB │ gzip:  36.19 kB
dist/assets/modulepreload-polyfill-B5Qt9EMX.js                        0.71 kB │ gzip:   0.40 kB
dist/assets/core-BpbjnVkq.js                                          0.91 kB │ gzip:   0.48 kB
dist/assets/event-Evzr3Kop.js                                         1.36 kB │ gzip:   0.65 kB
dist/assets/splash-D2PHf3-d.js                                        2.26 kB │ gzip:   1.26 kB
dist/assets/tray-CijOR5OJ.js                                          9.06 kB │ gzip:   3.80 kB
dist/assets/setup-C2xfRGbY.js                                        19.69 kB │ gzip:   7.72 kB
dist/assets/workshop-D678hFNx.js                                    206.82 kB │ gzip:  64.25 kB
dist/assets/springs--t91Wian.js                                     328.32 kB │ gzip: 105.64 kB
dist/assets/main-sD20GhQt.js                                      1,332.06 kB │ gzip: 393.87 kB

(!) Some chunks are larger than 500 kB after minification. Consider:
- Using dynamic import() to code-split the application
- Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options#output-manualchunks
- Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
✓ built in 6.01s
EXIT=0
```

### G3 `pnpm test`

```text
1..554
# tests 554
# suites 0
# pass 553
# fail 0
# cancelled 0
# skipped 1
# todo 0
# duration_ms 5811.4253
EXIT=0
```

### M1 `bash scripts/check-scope.sh docs/agents/cards/2026-11-28-quickbar-anim-easing.md`

```text
[check-scope] 通过：3 个改动文件全部在写入范围内
EXIT=0
```

> M1 的计数口径跟着工作区走：卡自身是 `M` 时它会数出 4 个（卡 + 3 个代码文件），卡入库后就是 3 个。两种状态都通过——**计数差异来自卡本身，不是越界**。

### M2/M3 `node scripts/check-silent-errors.mjs --base HEAD`

```text
[check-silent-errors] 比较基线：HEAD
[check-silent-errors] 未跟踪新文件：0 个（按全文新增行判定）
存量未判定（本门禁只判新增行，存量清理需另开含源码范围的任务卡）
PASS
EXIT=0
```

### M6 `node scripts/check-deps.mjs --base HEAD`

```text
[check-deps] 比较基线：HEAD
[check-deps] 无依赖清单/锁文件变化
PASS
EXIT=0
```

### 判级复跑 + `git diff --stat`

分三轮，全部逐字保留（**不删第一、二轮**）：

**第一轮 —— 代码首次定稿，卡还是未跟踪状态**（`4 文件/617 行` → slow）：

```text
=== 判级复跑 ===
判级：slow（命中 S7 规模 4 文件/617 行；base=HEAD；rules=S-1.3）
  - S7 规模 4 文件/617 行
  - 注：S8=否（任务卡声明，未触发顶格重试）
  - 规模统计：4 文件/617 行（阈值 >10 文件或 >500 行）
TRIAGE_EXIT=1
```

**第二轮 —— QA 提的 P1（假护栏）与 P2-5 修完后，卡仍是未跟踪状态**（`4 文件/515 行` → 仍 slow）：

```text
=== 判级复跑 ===
判级：slow（命中 S7 规模 4 文件/515 行；base=HEAD；rules=S-1.3）
  - S7 规模 4 文件/515 行
  - 注：S8=否（任务卡声明，未触发顶格重试）
  - 规模统计：4 文件/515 行（阈值 >10 文件或 >500 行）
TRIAGE_EXIT=1

=== git diff --stat ===
 docs/agents/cards/2026-11-28-quickbar-anim-easing.md |   2 +-
 src/lib/quickbarAnim.ts                              | 185 ++++++++++++++++--
 src/lib/useQuickbarDock.ts                           |  70 ++++++-----
 tests/quickbarAnim.test.ts                           | 241 ++++++++++++++++++++
 4 files changed, 467 insertions(+), 48 deletions(-)

=== git status --short ===
 M docs/agents/cards/2026-11-28-quickbar-anim-easing.md
 M src/lib/quickbarAnim.ts
 M src/lib/useQuickbarDock.ts
 M tests/quickbarAnim.test.ts
```

> 口径说明（不许含糊过去）：两轮多出来的行数就是**本卡自身**（未跟踪文件全文计入 S7，`triage.sh` 的设计如此）。**代码 + 测试只有 3 文件 / 496 行**（`quickbarAnim.ts` 185 + `useQuickbarDock.ts` 70 + `quickbarAnim.test.ts` 241），本身不超 500 阈值——是任务卡自己把总量顶过了线。
> 处置（主理人裁决，2026-11-28）：把**任务卡单独提交进 HEAD**（纯文档，不含任何代码），再从新 HEAD 复跑。这不是压行数、也不是删证据换绿灯——卡原样入库、可 review；只是把它从「未跟踪的新增文件」变成「已存在的治理载体」，判级量的就回到代码本身。**工程师曾试图把 §5 的 G1/G2 截成 tail 把总量压到 483 行，已明确回退（那是拿证据粒度换门禁）。**
> 过程留痕（审计用）：本轮工程师两次**并发写坏本卡**——① `git checkout HEAD -- <本卡>` 覆盖了主理人未提交的修订（内容由主理人按自己的记录逐段重建，无信息丢失）；② 主理人提交后又在同一段落上并发编辑。已当场叫停其一切卡内编辑与 git 操作，收尾由主理人一人完成。**代码与门禁结论未受影响**（两次都只波及本卡文本）。

**第三轮 —— 卡已入库，定稿口径**：

```text
=== 判级复跑 ===
判级：fast（未命中 S1–S12；diff 3 文件/496 行；base=HEAD；rules=S-1.3）
  - 注：S8=否（任务卡声明，未触发顶格重试）
TRIAGE_EXIT=0

=== git diff --numstat ===
172	13	src/lib/quickbarAnim.ts
45	25	src/lib/useQuickbarDock.ts
240	1	tests/quickbarAnim.test.ts

=== git status --short ===
 M src/lib/quickbarAnim.ts
 M src/lib/useQuickbarDock.ts
 M tests/quickbarAnim.test.ts
```

> 这一轮的采集时刻：卡已提交（`3ca3c4a`）、工作区只有 3 个源码/测试文件被改。
> `496` 行 = 185 + 70 + 241，全部是代码与测试；卡本身 0 行（未改）。
> 也就是说「曲线与时长必须成对」这道保险现在**在代码里**（`QUICKBAR_ANIM_MS` 被单测直接吃，
> 改动即触发护栏），不再依赖本卡的篇幅。

### M11 `bash scripts/check-doc-freshness.sh`

```text
[check-doc-freshness] 巡检文档：3 个（AGENTS.md docs/agents/rules/github-upload.md docs/agents/rules/render-guard.md）
[check-doc-freshness] 通过：检查 92 条路径引用，无失效引用
M11_EXIT=0
```
**未跑的门禁与理由**（按 AGENTS.md「别虚报绿灯」要求显式声明）：G4（`cargo check`）与 G5（`cargo test`）——本卡 diff 不含任何 `src-tauri/**` 文件，Rust 编译产物与测试集合不变；G6（安装器静默路径）与 G7（路线 C 开关）——不碰 `installer.nsi`、不碰路线 C 判定代码。

## 6. 手动验证协议（用户侧，非机械门禁）

打包版或 dev 版均可，同机同字体库：

1. 热键 `Alt + \`` 唤出速览 → 靠近顶边展开 → 移开收起，各做 5 次，看**起步**是否还有「先停一下再窜出去」。
2. 把窗口拖到屏幕顶边让速览收成细线，再悬停展开、移开收起。
3. 设置里打开「减少动效」，重复 1~2：应仍是**一帧到位**，不允许出现「动画只跑一半就停住」。
4. 全程盯面板**底边两角**：不得出现直角/白边/底边被切 1~2px（圆角不变量）。
5. 连按热键 3 下（收→展→收）：最后一次必须是收起，且不出现「按了没反应」。

通过标准：①「先静止后暴起」的观感消失；② 底边两角全程圆角完整；③ 减少动效档位行为不变；④ 连按热键的意图合并仍正确。

## 7. 未做但已记录（不在本卡范围）

- **`QuickBar.tsx:891-896` 的 `frameStyle` bar 分支**：`setBar(null)` 后 React 可能把 `writeFrameBox` 刚写的行内 `height` 清成 `''`（`.qb-frame` 是 `motion.div`，走普通 style diff），理论上有一帧「面板按窗口高度撑开」。**机制成立、是否被绘制未证**。验证方法：在 `writeFrameBox` 里记 `frameEl.style.height` 与 `getBoundingClientRect().height`，展开 20 次比对是否有单帧二者不相等；或临时给 `.qb-frame` 加 `outline: 2px solid red` 抓帧。证实后再另开卡（改法应走 ref 管理，不破坏 framer-motion 的 opacity 链）。
- **收起落点 34px 处的内容切换**（`collapse()` 的 done 回调把 `.qb-content` 换成 `.qb-dockbar`）：几何落定后 1~2 帧「整块换脸」。收成细线那条路是刻意把换装搬到屏幕外（`shrinkToBar` 的三段 morph），hint 这条没有。修法是给 `.qb-dockbar` 加 120ms 淡入（`app.css`）——**属 CSS 侧改动，另开卡**。
- **「收起不流畅」若指整段**：`HINT_HOLD_MS`（1000ms）的停留 + `shrinkToBar` 的三段 morph（180/70/160ms）占整个收起过程的大头（≈1.6s）。那是 2026-11 的产品设计取舍，**不是缺陷**，本卡不动。若用户在真机验收后仍觉得「收起慢」，要讨论的是 `HINT_HOLD_MS`，另开卡。
- **rAF + 每帧 IPC 的天花板**：60fps + 每帧一次 `setSize` 这条路的最低峰值就是 ~150 px/帧；要追平原生 morph（11ms 一拍、单拍 97 px）需把高度动画搬到 Rust，但那样 DOM 内容无法逐帧跟随，LEAD 机制失效，属重构级课题。
- 本卡**未**改 `STATE.md` / `CHANGELOG-agent.md`（不在写入范围），收口后由主理人在下一张卡里补记。

## 8. 收工核对

- [x] `ANIM_MS` 200 → 280（常量已搬进 `lib/quickbarAnim.ts` 的 `QUICKBAR_ANIM_MS`，由 hook 与单测共用）
- [x] 两处 `1-(1-t)^3` → `standardEase`（`animateHeight.step()` 内的窗口轨与内容轨）
- [x] LEAD 改为相位延迟（`leadNormalized` 语义 + 总时长 `durationMs+lead`）
- [x] `standardEase` 纯函数 + 6 组新用例；现有 3 个用例断言一字未改且全绿
- [x] **帧位移护栏真的锁住「曲线必须与时长成对」**：QA 变异测试把 `QUICKBAR_ANIM_MS` 改回 200 → `not ok 9 ... 展开窗口轨单帧峰值 216.3px`，`# fail 1`（修前这道护栏吃的是测试里的字面量 280，改产品常量照样全绿 = 假护栏）
- [x] G1/G2/G3/M1/M2-M3/M6/M11 原始输出贴 §5；G3 `tests 554 / pass 553 / fail 0`
- [x] 判级 `fast`（3 文件 / 496 行），未命中 S1–S12；未碰 LB-07 / app.css / src-tauri / fontStore
- [x] 守卫与兜底一个没删：`animating`/`mutating` 闸门、`visibilityState` 短路、`zeroGuard`、`finishTimer`、`healGeometry`、`writeFrameBox` 内缩口径
- [x] 独立复核（`software-qa-engineer`）两轮结论已并入（Round 1「有条件通过」的 P1/P2-5 已修并二次验证；Round 2「通过」）
- [ ] 用户真机验收（§6 五条）
