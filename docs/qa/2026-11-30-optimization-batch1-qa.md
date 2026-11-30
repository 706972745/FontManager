# FontManager 优化 Batch 1 · QA 验收报告（2026-11-30）

## 结论

- **通过（本地验收）**：A1 列表行 memo/Set、A2 速览派生集合收口、A3 版权徽标共享展示模型、A4 复制反馈 hook、V1 等值字阶令牌化、V2 `.app-frame` 重复声明清理已落地。
- **未发现功能或交互回归**：全量前端测试、Rust 单测、生产构建、NSIS 打包/静默安装、安装版启动和核心界面真机操作均通过。
- **未上传 GitHub，未 commit/push**。版本号保持 `2.8.8`（用户只要求本地优化、打包和安装，未要求新版本发布）。
- **性能口径克制**：本批以等价重构/复用为主；未采集生产 React Profiler 前后百分比，不承诺提速数字。A1 的真实收益仍需后续固定字库 Profiler 采样。

## 交付物

| 项 | 值 |
|---|---|
| 安装包 | `src-tauri/target/release/bundle/nsis/FontManager_2.8.8_x64-setup.exe` |
| 安装包大小 | 9,849,043 B（9.39 MiB） |
| 安装包 SHA-256 | `92317bd84381477bdb95120a8fa1563fff498ff2a37f066cdf632402fb0d96dc` |
| Release exe SHA-256 | `bc65b85c19d08d4911d1b2d2e546f03cb980b4cda5e409ad578b92bffe22f94a` |
| 安装目录 | `E:\Users\87557\Desktop\FontManager` |
| 安装后 exe FileVersion / ProductVersion | `2.8.8 / 2.8.8` |
| 安装后进程 | 启动后采样 33–34 线程 / 约 127–130 MB WorkingSet / Responding=true |

## wb-exec 派发与主控复核

| job | 用途 | 结果 |
|---|---|---|
| `a22627643aca` | Batch 1 六项实现 | done / exit 0 / violations=[] |
| `c52757574f61` | 压缩测试代码，使总 diff 保持在 fast 预算内 | done / exit 0 / violations=[] |

主控逐文件读取真实 diff 后合并；未直接采信执行体 summary。最终实现 diff：**10 文件 / 442 行**（含任务卡），fast 预算内。

## 门禁原始结果

| 门禁 | 结果 |
|---|---|
| G1 `pnpm i18n:check` | `OK`；8 个非英文语言包 100%。Node 22.23.4 有 engines 警告，构建仍 EXIT 0 |
| G2 `pnpm build` | `✓ built in 6.17s`，EXIT 0；tauri 内嵌 beforeBuild 再跑一次 `✓ built in 9.42s` |
| G3 `pnpm test` | tests **635** / pass **634** / fail **0** / skipped **1**，EXIT 0 |
| G4 `cargo check --locked --all-targets` | `Finished dev profile ... in 2m 54s`，EXIT 0；13 条既有 warning |
| G5 `cargo test --lib` | `357 passed; 0 failed; 16 ignored`，EXIT 0 |
| G6 silent paths | `FAIL 0 · WARN 2 · PASS`，EXIT 0（2 条既有警告） |
| G7 route C | `on`，EXIT 0 |
| M6 deps | `PASS`，无依赖清单/锁文件变化 |
| M2/M3 silent errors | `PASS`，新增行无空 catch/吞错 |
| M10 | `AGENTS.md` 81 行 |
| M11 | `92` 条路径引用、`0` 失效，EXIT 0 |
| M15 | `判级：fast（未命中 S1–S12；diff 10 文件/442 行；base=HEAD；rules=S-<unreadable>）`，EXIT 0；规则文档首行为 S-1.3，`rules` 不可读是本机 grep 多字节方括号的既有环境问题 |
| M1 | `通过：10 个改动文件全部在写入范围内`，EXIT 0 |

> Rust 构建时环境默认 toolchain 选择异常；按 AGENTS 记录固定 `RUSTUP_TOOLCHAIN=1.99.1-x86_64-pc-windows-msvc` 后 G4/G5 通过。项目源码/锁文件未因构建改变。

## 真机交互验收

安装版从 `explorer.exe` 拉起（避免 Agent shell WebView2 假阳性），窗口与 API 正常：

- `/api/v1/health`：`ok:true`、`version:2.8.8`、`families:4215`、`faces:6895`、`routeCount:66`。
- 主界面卡片视图：4215 字族、183 已启用；版权徽标显示“未知”，与改造前一致。
- 列表视图：虚拟列表正常显示；单击 `_evol`、Ctrl+点击 `.苹方-繁` 后显示“已选 2 个”，右侧详情同步；右键菜单正常弹出（启用/收藏/应用/分组/快照/标签/导出/复制/回收站）。
- 速览：`Alt + \`` 打开；顶栏“已启用 183”与元信息“183 / 183”一致；单击条目后剪贴板为 `細明體-ExtB`，出现“已复制”和全局 toast，约 1.5 秒后自动消退；版权列仍显示“未知”。
- 样张：三列虚拟样张墙正常；点击 `_evol` 后剪贴板为该族名，出现“已复制”+ toast；每个样张版权徽标仍为“未知”。
- 关闭/重启：安装版可通过速览关闭按钮退出，重新从 explorer 启动成功，API 再次可用。
- 截图证据（本机临时目录，不随仓库分发）：
  - `C:\Users\87557\AppData\Local\Temp\fm-new-main2.png`
  - `C:\Users\87557\AppData\Local\Temp\fm-new-list.png`
  - `C:\Users\87557\AppData\Local\Temp\fm-sel3.png`
  - `C:\Users\87557\AppData\Local\Temp\fm-context.png`
  - `C:\Users\87557\AppData\Local\Temp\fm-quickbar-copied.png`
  - `C:\Users\87557\AppData\Local\Temp\fm-quickbar-after.png`
  - `C:\Users\87557\AppData\Local\Temp\fm-specimen-copied.png`

## CSS 等值证据

对 `HEAD:src/app.css` 做**确定性变换**后与工作区逐字节比较：

- 所有 `font-size: 10px/11px/13px/14px` 仅替换为 `var(--fs-10/11/13/14)`；
- `.app-frame` 仅删除连续重复的一条 `overflow: hidden`；
- 变换结果与工作区 `src/app.css` **完全相同**；
- `tokens.css` 实测 `--fs-10:10px / --fs-11:11px / --fs-13:13px / --fs-14:14px`；
- 输出：`CSS_EQUIVALENCE=PASS`、`after_exact_expected=PASS`。

当前真机为系统 **125%** 缩放；100%/150% 尚未自动切换验证。

## 用户复测清单（建议逐项点一遍）

### 1. 主列表（A1）
1. 切到列表视图，连续单击 3 行：每行蓝线跟随，右侧详情同步。
2. Ctrl+点击第 1/3 行：多选计数正确；Shift+点击区间首尾：范围选择正确。
3. 键盘 Tab 到行、Enter / Space：焦点与选择行为不变。
4. 右键任一行：菜单出现且各项动作可点；Esc 可关。
5. 滚轮快速上下滚：虚拟列表持续出内容，无空白/跳位。
6. 搜索建议跳转：贴边定位（普通选中）与居中定位（搜索跳转）观感要保持原来的两种语义。

### 2. 速览（A2 + A3 + A4）
1. `Alt + \`` 打开速览；确认顶栏“已启用 N”和元信息右侧总数一致。
2. 输入搜索词/勾筛选：顶栏已启用总数不因搜索/筛选变 0，列表计数和空态文案正确。
3. 单击条目：剪贴板收到族名，“已复制”与 toast 出现；1.5 秒后消失。
4. 快速连点同一行：反馈计时重置，不闪烁、不叠加。
5. 双击条目：仍复制并套用到最近设计软件；完整界面双击仍只复制。
6. 展开多字重族并点字重行：字重名可复制，反馈正常。

### 3. 版权徽标（A3）
在卡片、速览、样张三处选同一字族，确认同一输入下徽标类别、文案、悬停 title 一致。重点覆盖：
- 自动 OFL → 商用免费；
- 自动未知 → 未知；
- 手动“收费”即使填了日期，title 也不附日期；
- 手动“限时”有日期 → “已购买（日期）”，无日期 → “永久授权”；
- 自动限时 + 过期 → 徽标文案仍是“限时”，title 带“已过期”。

### 4. 样张与复制反馈（A4）
1. 切到样张视图，点击任意格子：族名进剪贴板，格内“已复制”+toast 出现，1.5 秒消退。
2. 切换字重菜单、启停开关、收藏：不误触发复制。
3. 字数很长的族名：反馈出现/消失不应推动右侧徽章。

### 5. 视觉与缩放（V1）
1. 浅色/深色主题、100% / 125% / 150% 缩放各看一遍：字阶不应比改造前变大/变小/变粗。
2. 检查顶栏、速览、设置页、列表头、详情标签、按钮、Tooltip 的原有字号与换行。
3. 检查 hover / active / focus-visible / disabled 与“减少动效”模式。
4. 主窗口/速览圆角、边框、阴影应完全不变（本批未改 `--qb-radius` 数值/链）。

## 边界与后续

- 本批未做：A5 字体加载生命周期整体模板化（需先补并发/统计测试）；A6 事件订阅助手；A7 API 真分页（承重墙，需独立 slow-lane/人工批准）；A8 扫描 stat 缓存（需 profiling）；A9 路径键归一化（与 2.8.8 registry 改动冲突）。
- 未采集 React Profiler 前后对比，因此不宣称 A1/A2 的具体性能百分比。
