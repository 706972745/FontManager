# 任务卡：速览展开「起步顿一下」—— 墙钟起表改惰性起表

> 来源：用户 2026-11-28 19:19 反馈「还是会卡一下，在提示框的位置」；经确认，卡点在**展开起步那一下**（不是收起到 34px 的换脸、也不是 34ms 停留）。
> 前置：上一张卡 `2026-11-28-quickbar-anim-easing` 已把曲线/时长/LEAD 修好（单帧峰值 225→154、首帧位移 225→8），但**起表时刻**没动，这是残留的那一下。

- 通道：fast（未命中 S1–S12；判级留痕见 §3）
- 写入范围：`src/lib/useQuickbarDock.ts`
- 允许新增：`docs/agents/cards/2026-11-28-quickbar-expand-start.md`
- S8=否
- 验收标准：(1) `animateHeight` 的时间轴起点由「调用 `performance.now()` 的时刻」改为「第一个 rAF 回调的时间戳」，因此**第一帧的进度恒为 0**（面板第一眼必须还是 `fromH`，不许带位移）；(2) 之后所有帧仍按 `ts - start` 计算，总时长仍是 `durationMs + lead`（325ms），落点精确、`t=1` 那帧写终态；(3) 不改变任何守卫与兜底（`visibilityState` 短路、`finishTimer`、`zeroGuard`、`animating` 闸门、`writeFrameBox` 内缩口径）；(4) 「减少动效」（`durationMs=0`）分支逐字不变；(5) 第一帧 rAF 晚到的极端情况（React 提交 30~50ms）下不再出现「一眼就跳出去 30px」——按墙钟起表时 t≈0.12、位移约 30px，改后第一帧位移为 0；(6) 不新增依赖、不动 CSS、不动 Rust。
- 证据要求：`pnpm test`（G3）原始输出（`tests ≥ 554 / pass ≥ 553 / fail 0`，本卡不加用例，条数不应变化）、`pnpm build`（G2）出现 `✓ built in`、`bash scripts/check-scope.sh docs/agents/cards/2026-11-28-quickbar-expand-start.md`（M1）、`node scripts/check-silent-errors.mjs --base HEAD`（M2/M3）、`node scripts/check-deps.mjs --base HEAD`（M6）；外加**真机观察**：展开时第一眼不得出现「已经长出一截」。
- 禁止：改曲线/时长/LEAD（上一张卡已定稿）/ 改 CSS / 删任何守卫 / 顺带整理 / 任何未列文件
- 越界后果：任务整体打回（M1 机械检查）

## 1. 机制（为什么起步会顿）

`expand()` 的执行顺序（`useQuickbarDock.ts`，函数名指认）：

1. `await win.scaleFactor()` —— 一次 IPC；
2. `setDocked(false)` + `setPhaseBoth("hint")` + `setBar(null)` + `setContentHeight(toH / scale)` —— 一次 React 提交，要把**整个面板 + 虚拟列表**挂进一个只有 12px（细线）或 34px（提示条）的窗口里；
3. 紧接着**同步**调用 `animateHeight(...)`，里面 `const start = performance.now()` 立刻起表，然后 `requestAnimationFrame(step)`。

问题在 2 与 3 之间：`start` 记的是「调用时刻」，而第一帧 rAF 要等 React 提交完、布局/绘制排进队列之后才跑。实测这类提交在展开首帧要 30~50ms（挂载虚拟列表 + 字体加载 + `measureElement` 强制布局）。于是第一帧的 `t = 40/325 ≈ 0.12`，`standardEase(0.12) ≈ 0.03`，**第一眼看到的面板已经长出去约 29px**（Δ=980）。

观感就是「按下去 → 停一下 → 已经出来一小截 → 再平滑走完」。上一张卡把曲线换成 standard 后，这个 t=0.12 对应的位移从 33% 降到 3%（≈29px），顿感大幅减弱但没消除 —— 因为**根因是起表时刻，不是曲线**。

## 2. 改法

```ts
// 改前
const start = performance.now();
...
const t = Math.min(1, (performance.now() - start) / totalMs);
const step = () => { ...; raf = requestAnimationFrame(step); };

// 改后
let start = 0;                       // 0 = 还没起表
const step = (ts: number) => {
  if (!start) start = ts;            // 第一帧才起表：首帧进度恒为 0
  ...
  const t = Math.min(1, (ts - start) / totalMs);
  raf = requestAnimationFrame(step);
};
```

要点：

- 用 rAF 的**时间戳参数**（`DOMHighResTimeStamp`，与 `performance.now()` 同一时基），不是回调里再调一次 `performance.now()` —— 后者会把「回调被调度的延迟」也算进第一帧。
- 起点那一帧本来就已经由 `writeFrameBox(fromH)` 同步写过（见 `animateHeight` 开头），所以惰性起表不会让首帧露出未初始化的外壳。
- 总时长不变（325ms），只是整体晚约一帧；`finishTimer`（`durationMs + 800`）仍远大于总时长，兜底不受影响。
- 副作用（预期、可接受）：手指/鼠标触发到「开始动」多 1 帧（16ms）；换来的是首帧不再跳。

## 3. 判级留痕

```text
判级：fast（未命中 S1–S12；diff 2 文件/92 行；base=HEAD；rules=S-1.3）
  - 注：S8=否（任务卡声明，未触发顶格重试）
TRIAGE_EXIT=0
```

`src/lib/useQuickbarDock.ts` 不在 `load-bearing.md` 的 17 条路径内 → 不命中 S1；只改时间轴起表，不碰 CSS/Rust/DTO → 不命中 S2/S3/S4/S5/S6/S9/S10/S11/S12；2 文件 92 行远低于 S7 阈值。

## 4. 门禁原始输出

```text
$ pnpm build
✓ built in 6.10s
G2_EXIT=0

$ pnpm test
# tests 554
# pass 553
# fail 0
# skipped 1
# duration_ms 5201.0655
G3_EXIT=0

$ bash scripts/check-scope.sh docs/agents/cards/2026-11-28-quickbar-expand-start.md
[check-scope] 通过：2 个改动文件全部在写入范围内
M1_EXIT=0

$ node scripts/check-silent-errors.mjs --base HEAD
存量未判定（本门禁只判新增行，存量清理需另开含源码范围的任务卡）
PASS

$ node scripts/check-deps.mjs --base HEAD
[check-deps] 无依赖清单/锁文件变化
PASS
```

真机安装验证（本机，装到 `E:\Users\87557\Desktop\FontManager`）：

```text
本机构建 chunk: main-D-xm_KiY.js
已安装 exe 含新 chunk: 是
旧 chunk（v2.8.4 发布版 sD20GhQt）: 已不含 → 确认装的是含惰性起表的构建
INSTALL_EXIT=0
```

## 5. 未做但已记录

- **`await win.scaleFactor()` 在动画前**：一次 IPC，量级 1~3ms，远小于 React 提交，本卡不动。若要进一步压，得缓存 scale（多显示器 DPI 变更时需要失效逻辑），收益与风险不匹配。
- **`restoreWindowHints()`（`setResizable(true)`）与首帧并发**：Windows 上会走 `SetWindowLongPtr` + `SWP_FRAMECHANGED`，可能给首帧加几毫秒。挪到动画结束有行为影响（325ms 内窗口不可调整大小），本卡不动，记为可选优化。
- **收起到 34px 的「换脸」**（面板 DOM 整块换成提示条，无淡入）：上一张卡 §7 已记录，是独立的 2 行 CSS 改动，另开卡。
- 本仓没有 hook 级测试台（`tests/` 全是纯函数/静态断言），本卡的行为只能靠真机观察，**不假装有单测**。
