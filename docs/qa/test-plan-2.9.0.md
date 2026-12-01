# FontManager 2.9.0 测试方案（可判定用例）

> 上游基线：`docs/qa/feature-inventory-2.9.0.md`（commit `52fc086`，441 个可测交互点）。
> 本文件只写**用例**，不改源码、不写实现。凡与源码不一致，以源码为准并回写清单。
> 版本：测试方案 v1（2.9.0 发版前全量）。

---

## 0. 约定

### 0.1 判定方式（每条用例只能取其一，禁止混合）

| 取值 | 含义 | 落地形态 |
|---|---|---|
| `源码契约` | 新增 `tests/<name>.test.ts`，用 `node:test` + `readFileSync` **扫源码/样式/语言包**做断言（本项目既有写法，见 `tests/bottomBarContract.test.ts`、`tests/quickbarUiContract.test.ts`）。不跑 DOM、不跑 WebView2。 | 断言字符串、正则、行号区间、CSS 规则块、i18n 键存在性与引用计数 |
| `纯逻辑单测` | 直接 `import` `src/lib/*` 或 `src/state/*` 的纯函数/纯状态转换函数，喂输入断输出。 | `assert.equal` / `deepEqual` / 参数化表 |
| `门禁` | 跑 `AGENTS.md` 门禁命令表：`G1 pnpm i18n:check`、`G2 pnpm build`、`G3 pnpm test`、`G4 cargo check --locked --all-targets`、`G5 cargo test --lib`、`G6 check-silent-paths`、`G7 route-c --assert-on`、`M1/M2-M3/M6/M10/M11/M15`。 | 原始输出贴进报告 |
| `运行期人工` | 真窗口 + 截图 / 真 IPC 回包 / 真系统行为（DWM、托盘、热键注册、单实例、拖放、输入法、显示器缩放、iframe 焦点）。**这类必须人跑，不许伪装成源码契约。** | 截图 + `log_frontend` 摘录 + IPC 回包 |

**硬约束**：`运行期人工` 的项**不得**改写成 `源码契约` 来「凑自动化」。凡是「几何/DWM/焦点跨进程/输入法/系统热键/落盘副作用」一律 `运行期人工`。

### 0.2 优先级

| 值 | 判据 |
|---|---|
| `P0` | 主链路或不可逆数据操作：启停字体、导入/导出、批量、回收站、窗口进不去/退不出、启动卡死 |
| `P1` | 常用功能与状态一致性：筛选/排序/搜索/详情/标签/设置每次都会点到的 |
| `P2` | 低频、装饰、纯提示、极端环境 |

### 0.3 执行顺序与轮次控制

1. 每批先写 `源码契约` + `纯逻辑单测`（可自动化）→ 跑 → 只看自动化结论。
2. 再跑该批 `运行期人工`（组长用真实窗口，逐条截图）。
3. **最多 2 轮**：Round 1 出结论并路由（源码 bug→Engineer / 用例 bug→自修）；Round 2 只做回归；Round 2 仍红→写进「已知问题」，不启 Round 3。
4. 每批收工前必须贴 `G1/G2/G3`（E 批另加 `G4/G5`，U/TRAY 相关加 `G5`）。

### 0.4 期望结果的写法口径

只写**可观察量**：i18n 键名、`aria-label`/`role`/`aria-disabled`/`aria-pressed`/`aria-current`、`disabled` 判据、IPC 命令名（后端 `#[tauri::command]` 名）、Zustand 状态字段、CSS 自定义属性与字面值、`file:line` 区间、localStorage 键名。
**禁止**「显示正常」「工作正常」「交互流畅」这类不可判定表述。

---

## 1. 批次 A — 窗口框架与标题栏（34 条）

范围：`Titlebar.tsx`、`ResizeGrips.tsx`、`app.css` 外壳层、`App.tsx` 窗口态、形变与启动页交接，外加**跨弹层交互契约**（Esc 让路 / 弹层互斥 / 焦点陷阱 / 键盘可达）。

| ID | 覆盖元素 | 前置条件 | 操作步骤 | 期望结果（可判定） | 判定方式 | 优先级 |
|---|---|---|---|---|---|---|
| A-001 | TTL-01 品牌区拖拽 | — | 读 `Titlebar.tsx:200-205` | 品牌区根节点含 `data-tauri-drag-region`；该节点及其祖先子树内 `onPointerDown` 出现次数为 0（不拦截点击） | 源码契约 | P1 |
| A-002 | TTL-01 拖拽手感 | 主窗已显示 | 按住品牌区拖动 → 松手 | 窗口跟随指针移动；松手不触发「拖到顶部最大化」；松手后按钮仍可单击（无 drag 残留） | 运行期人工 | P1 |
| A-003 | TTL-02 插件中心（未装） | 未安装插件中心面板 | 打开主界面看标题栏动作区 | 动作区不含 `side.pluginCenter` 按钮（`useWorkshopInstalled` 为假时整块不渲染）；按钮总数比已装时少 1 | 源码契约 | P1 |
| A-004 | TTL-02 插件中心（已装） | 已装面板 | 点该按钮 | 只 `dispatch(OPEN_WORKSHOP_EVENT)`；`Titlebar.tsx` 内不出现 `workshop_panel_url` 的 `invoke`（单一入口约束）；由 `PanelHost` 取址开 iframe | 源码契约 | P1 |
| A-005 | TTL-03 重扫按钮 | `phase==="scanning"` | 看重扫按钮 | 按钮 `disabled` 为真（扫描中被禁用）；`aria-label`/`title` 取 `top.rescan` | 源码契约 | P0 |
| A-006 | TTL-03 重扫减少动效 | 设置「减少动效」 | 触发重扫 | 扫描图标用 CSS 慢转（`Titlebar.tsx:118-129` 段内出现 `noMotion` 分支且不使用 `rotation` 的 motion 属性）；减少动效下旋转周期为 3s 档 | 源码契约 | P2 |
| A-007 | TTL-04 导入文件夹 | `busy===true` | 看该按钮 | `disabled` 为真；`aria-label` 取 `top.importFolder` | 源码契约 | P1 |
| A-008 | TTL-04 导入语义 | — | 点按钮选一个目录 | 调用 `installPaths([dir],"copy")`；源码中该调用第 2 实参字面量为 `"copy"`（不是 `"link"`/`"move"`）；源目录保留（运行期核对源文件仍在） | 源码契约 | P0 |
| A-009 | TTL-05 进速览 | — | 点速览按钮 | 调用 `setQuickbar(true)`；按钮含 `data-tour="quickbar"`（导览靶子） | 源码契约 | P0 |
| A-010 | TTL-06 设置按钮 | — | 点设置按钮 | 调用 `setSettingsOpen(true)`；含 `data-tour="settings"` | 源码契约 | P1 |
| A-011 | TTL-07 最小化 | 主窗可见 | 点最小化 | 窗口最小化、不退出；`closeToTray` 取值**不影响**最小化路径（源码中最小化分支不读该设置） | 源码契约 | P1 |
| A-012 | TTL-08 最大化 | 主窗可见 | 点最大化 → 再点 | 调用 `win.toggleMaximize()`；`document.documentElement.dataset.maximized` 由 `onResized` 同步为 `"true"`/`"false"`（`App.tsx:637-671`） | 源码契约 | P0 |
| A-013 | 最大化去圆角/去内缩 | `data-maximized="true"` | 读 `app.css` | `:root[data-maximized="true"]` 下 `--frame-inset: 0px`；`.app-frame` 在 `data-maximized="true"` 分支 `border-radius: 0` 且 `border-color: transparent`（`app.css:6549-6556`） | 源码契约 | P1 |
| A-014 | 边框令牌基线 | — | 读 `app.css` | `:root` 里 `--frame-inset: 0px`（`app.css:44`）；`.app-frame` 有 `box-sizing: border-box` 且 `border: var(--frame-border-w-main, 1px) solid var(--frame-border-main, var(--accent-a))`（`app.css:59-74`） | 源码契约 | P1 |
| A-015 | 圆角同源 | — | 读 `app.css` | `.app-frame` 与 `.qb-frame` 的 `border-radius` 都是 `var(--qb-radius, 8px)`（`app.css:74`、`:2252`、`:2409`、`:2465`、`:3876`、`:4548`）；全文件不出现硬编码 `.app-frame { border-radius: 10px }` 之类字面量 | 源码契约 | P1 |
| A-016 | 边框色 5 档 | — | 切设置页 5 个边框色选项 | 「无边框」写 `--frame-border-w-main: 0px`（宽度归零，不是透明色）；其余 4 档写各自颜色令牌；主窗与速览分别写 `--frame-border-main` / `--frame-border-quick` | 源码契约 | P1 |
| A-017 | TTL-09 关窗 | 主窗可见，`closeToTray=true` | 点关闭 | 窗口隐藏到托盘、进程仍在；托盘图标可再唤出；`closeToTray=false` 时进程退出 | 运行期人工 | P0 |
| A-018 | TTL-09 批量中关窗 | 批量启停进行中 | 点关闭 → 托盘唤回 | 关窗不清中断点；源码中关窗路径先 `setBatchRunning(true)`（`set_batch_running`）；唤回后进度条继续 | 源码契约 | P0 |
| A-019 | TTL-10 ResizeGrips | 完整界面 | 数拖拽手柄 | `ResizeGrips.tsx:20-37` 渲染 8 个手柄（4 边 + 4 角）；速览分支不挂载该组件（`QuickBar` 分支里无 `<ResizeGrips`） | 源码契约 | P1 |
| A-020 | TTL-10 8 向缩放 | 完整界面，非最大化 | 依次拖 8 个手柄 | 每个方向都能改宽高；拖到最小尺寸后被夹住不移出屏幕 | 运行期人工 | P1 |
| A-021 | 形变锁定 | 进/出速览瞬间 | 读 `App.tsx` | 形变期间 `body` 加 `is-morphing`（`App.tsx:1043-1047`）；内容按 `morph` 写行内尺寸且被 `.app-frame` 的 `max-width/height: calc(100% - var(--frame-inset)*2)` 夹住 | 源码契约 | P1 |
| A-022 | 形变不播入场 | 形变进行中 | 读源码 | 形变期间 `intro` 为假（`useIntro` 的 `INTRO_OFF`），卡片/侧栏不播 stagger 入场 | 源码契约 | P2 |
| A-023 | morph-fade | — | 读 `app.css` | `.morph-fade > *` 动画 `240ms cubic-bezier(0.4,0,0.2,1) 20ms both`；只对直接子节点生效（不淡外壳，避免边框色渐变） | 源码契约 | P2 |
| A-024 | 动效令牌值 | — | 读 `src/design/springs.ts` | `spring` = stiffness 300 / damping 30 / mass 1；`springSnappy` = 500/35；`springSoft` = 180/24；`springBouncy` = 560/24；`easeTop` = 200ms `cubic-bezier(.32,.72,0,1)`；`scrimFade` = 180ms；`staggerDelay(i)` 前 14 项 ×40ms、之后 0 | 源码契约 | P1 |
| A-025 | reduced-motion 双通道 | — | 读 `App.tsx:1051,1067` | 两个 `MotionConfig`：系统通道 `reducedMotion="user"`，设置通道在 `motionPref==="reduced"` 时 `reducedMotion="always"`；两条都在（缺一条即 FAIL） | 源码契约 | P0 |
| A-026 | 显式接管清单 | 「减少动效」开启 | 依次展开字重、开详情面板、开关速览、走导览 | 4 处 width/height/x/y 类动画都直给终态、`duration:0`：`FamilyCard.tsx:83-91`、`DetailPanel.tsx:1150-1152`、`QuickBar.tsx:231-233`、`Onboarding.tsx:261-263`；源码契约断言每处存在 `noMotion` 判据 | 源码契约 | P1 |
| A-027 | CSS 侧 reduced-motion | 系统「减少动效」开 | 冷启动看骨架屏、把指针停在滚动条右缘 | 骨架屏走 `prefers-reduced-motion` CSS 分支（`App.tsx:81-94` 对应规则在 `@media (prefers-reduced-motion: reduce)` 内）；`.scroll-hot` 的粗细过渡也降级 | 源码契约 | P2 |
| A-028 | Esc 让路 | 打开任一顶层弹层 | 按 `Esc` | `topLayerOpen()` 为真时全局快捷键整段 return（`App.tsx:231-247` 的 `topLayerOpen` 判据包含 `overlayRegistry` 登记项）；`Esc` 只被栈顶弹层消费 | 源码契约 | P0 |
| A-029 | 弹层互斥 | 设置面板开着 | 按 `Ctrl+K` | 不叠开命令面板（`App.tsx:858-867` 有「已有其他顶层弹层则不再打开」分支）；设置面板仍在前 | 源码契约 | P1 |
| A-030 | 焦点陷阱覆盖 | — | 逐个打开 6 个主弹层 | 设置/命令面板/快捷键/对比/批量打标签/破坏性确认 6 处都调用 `useFocusTrap`；Tab 在面板内循环，`Esc`/关闭后焦点归还触发元素 | 源码契约 | P1 |
| A-031 | 键盘可达性总览 | 主界面就绪 | 只按 `Tab` 走 40 步 | 能依次到达：标题栏 5 按钮 + 3 窗口键、侧栏全部导航行/分组行/快照行、顶栏搜索/示例/字号/筛选/排序/对比/3 个视图 tab、卡片/行、详情面板内部控件；不出现「不可见但仍可聚焦」（焦点环可见） | 运行期人工 | P1 |
| A-032 | 骨架屏守卫 | 冷启动 `phase==="scanning" && fonts.length===0` | 看主区 | 渲染骨架屏而非空态（`App.tsx:432`）；`families.length===0` 且非扫描 → 空态（`:96-220`） | 源码契约 | P1 |
| A-033 | 启动页交接 | 冷启动 | 观察启动页 → 主窗 | 种子就绪后调 `splash_done`；`splash_done` 抛错时前端自己 `show()` 主窗（`App.tsx:590-607` 内有 catch 后 show 分支），不会停在启动页 | 源码契约 | P0 |
| A-034 | 启动页真机 | 冷启动（干净配置） | 连续冷启 5 次 | 5 次都进主窗，启动页消失；任一次卡在启动页即 FAIL 并附 `log_frontend` 尾部 | 运行期人工 | P0 |

---

## 2. 批次 B — 速览 QuickBar（46 条）

范围：`QuickBar.tsx`、`useQuickbarDock`、`dockHint/dockOpen/dragSnap/quickbarAnim`、速览 CSS 规格（宽度 472 逻辑像素、行高 96–120、无裁切）、速览专用交互。

| ID | 覆盖元素 | 前置条件 | 操作步骤 | 期望结果（可判定） | 判定方式 | 优先级 |
|---|---|---|---|---|---|---|
| B-001 | 速览显示规格·宽度 | — | 读常量 | `QUICKBAR_WIDTH = 472`（`fontStore.ts:827`）；实际写入窗口宽 = `Math.round(472 * uiScale)`（`fontStore.ts:1119`）；100% 缩放下窗口逻辑宽 472px | 源码契约 | P0 |
| B-002 | 速览显示规格·高度 | — | 读常量与夹取 | `QUICKBAR_HEIGHT = 992`（`fontStore.ts:828`）；目标高 = `min(max(992, menuMin.height), availHeight)`（`:1001-1006`），即不超过显示器可用高度 | 源码契约 | P1 |
| B-003 | 速览显示规格·行高 | — | 读 `app.css` | `.qb-item` 的 `min-height: 112px`（`app.css:7141`），落在 **96–120** 区间内；展开字重时实际高度可高于 112（不得为固定 `height`，否则展开会被裁） | 源码契约 | P0 |
| B-004 | 速览显示规格·无裁切 | — | 读 CSS | `.qb-item` 两套网格：宽档 6 列 `32px 44px minmax(0,1fr) 62px 18px 48px`，窄档（`@media (max-width:400px)`）5 列且末列 48px；`.qb-item-expand` 有 `min-width ≥ 48px`；`.qb-faces` 是裁剪层、`.qb-faces-inner` 承纵向间距（防展开行溢出行外） | 源码契约 | P0 |
| B-005 | 速览显示规格·内边距 | — | 读 CSS | `.qb-item` 横向内边距 `var(--qb-pad)`，`--qb-pad: 24px`（`app.css:6258`）；浅/深两套 `--qb-bg/--qb-fg/--qb-hair/--qb-accent` 都齐备（`:6247-6265`） | 源码契约 | P2 |
| B-006 | 真机无裁切 | 472×992 窗口，含长族名 + 中文族名 + 5 位字重数 | 截图列表首屏与展开态 | 末列（展开计数）与星标不重叠；长族名走省略不压星标；展开字重行不被行底发丝线切断 | 运行期人工 | P1 |
| B-007 | 进速览 IPC | 完整界面 | 点标题栏速览按钮 | 依次 `set_quickbar_mode(true)` + 几何形变；`App.tsx` 速览分支提前 return，只渲染 `QuickBar` + 导览 + 右键菜单宿主 + Toast + `ResizeGrips` + 悬停气泡（`App.tsx:1049-1064`） | 源码契约 | P0 |
| B-008 | 速览渲染树不含项 | 速览界面 | 读 JSX 分支 | 速览分支内不出现 `<DropZone`、`<SelectionBar`、`<SettingsOverlay`、`<CompareOverlay`、`<CommandPalette`（`App.tsx:1049-1064` 区间内 `grep` 计数为 0） | 源码契约 | P1 |
| B-009 | SYS-01 热键进速览 | `quickbarHotkeyOpens=true`，完整界面 | 按 `Alt+`` | 进速览并展开面板（`App.tsx:700-731`）；`App.tsx:710` 处读取 `quickbarHotkeyOpens`，该值为假时完整界面下按热键无反应 | 源码契约 | P0 |
| B-010 | 速览内热键 | 速览界面 | 按 `Alt+`` | 交给速览自身展开/收起，不再切回完整界面（`App.tsx:700-731` 内速览分支先返回） | 运行期人工 | P1 |
| B-011 | SYS-02 热键注册失败 | 先占用 `Alt+`` | 启动应用 | 收到 `quickbar://hotkey-error` 后 toast 用 `toast.hotkeyFailed` 且带被占用组合键文本（`App.tsx:735-753`）；不静默 | 源码契约 | P1 |
| B-012 | QB-01 抓手条 | 速览展开态 | 拖抓手条 | 走 `useWindowDrag` 自实现拖动（不依赖系统标题栏，因此拖到屏幕顶部不触发最大化）；`onPointerDown` 不 `preventDefault` 点击穿透 | 源码契约 | P1 |
| B-013 | QB-02 收起态展开 | `docked=true` 且已收起 | 焦点在提示条 → 按 `Enter` / `Space` | 调 `expandQuickbarPanel()`；提示条 `role="button"` 且可聚焦 | 源码契约 | P0 |
| B-014 | QB-02 键帽数量 | 收起态 | 读 JSX | 提示条键帽 ≤2 枚才渲染键帽，超过 2 枚退回纯文本（`QuickBar.tsx:966-978` 有 `length<=2` 判据）；键帽用 `--qb-hair-strong` 描边 | 源码契约 | P2 |
| B-015 | 自动隐藏·dock sensor | `docked=true` | 鼠标移到屏幕上缘 | 原生 dock sensor 展开面板（`set_dock_sensor`）；移开后按 `dockHint`/`dockOpen` 的延时收起 | 运行期人工 | P1 |
| B-016 | 自动隐藏·纯逻辑 | — | `dockOpen`/`dockHint` 参数化 | 指针进入即 arm、离开后延时收起、`autoHide=false` 时永不收起；边界（延时中点回、快速掠过）按函数表逐项断言 | 纯逻辑单测 | P1 |
| B-017 | 拖拽吸附·纯逻辑 | — | `dragSnap` 参数化 | 距屏幕上缘 ≤ 阈值 → 吸附贴顶（`docked=true`）；超过阈值 → 保持自由位置；负坐标被夹回可见区 | 纯逻辑单测 | P1 |
| B-018 | 拖拽吸附·真机 | 速览自由态 | 拖到屏幕顶部边缘松手 | 贴顶吸附、收起态出现、dock sensor 生效；再拖离后恢复自由窗口 | 运行期人工 | P1 |
| B-019 | QB-03 搜索匹配 | 已启用 3 族 | 在速览搜索框输入 | 只搜已启用（`onlyActive`），匹配字段含族名/标签/格式/厂商/备注/许可证/本地化名；与完整界面共用 `lib/familySearch.ts` | 纯逻辑单测 | P0 |
| B-020 | QB-04 建议 5 类 | 有输入且聚焦 | 看下拉 | 5 类（字体/标签/分组/快照/插件）；插件项走 `plugin_invoke` 开插件设置，其余把关键词填成选中名 | 源码契约 | P1 |
| B-021 | QB-05 清空 | 有关键词 | 点清空 | 关键词清空、列表回到全量已启用；`aria-label` 取 `top.searchClear` | 源码契约 | P1 |
| B-022 | QB-06 自动收起开关 | 展开态 | 点 Pin 图标 | 调 `setQuickbarAutoHide(!)`；图标在 Pin/PinOff 之间切换；`aria-label` 取 `quickbar.autoHide` | 源码契约 | P1 |
| B-023 | QB-07 回完整界面 | 速览 | 点返回 | 调 `setQuickbar(false)` + 几何还原；文案取 `quickbar.back` / `quickbar.backShort` | 源码契约 | P0 |
| B-024 | QB-08 最小化 | 贴顶收起态 / 自由态 | 点最小化 | 调 `minimizeQuickbar()`；失败时退回 `win.minimize()`，且 `.catch` 有可见处理（不得 unhandled rejection，`QuickBar.tsx:1083-1087`） | 源码契约 | P1 |
| B-025 | QB-09 关闭 | 速览 | 点关闭 | `win.close()`；`closeToTray=true` 时收进托盘不退出 | 运行期人工 | P1 |
| B-026 | QB-10 示例文字 | 速览 | 改示例文字 | 写同一份 `sampleText` 偏好；退出速览后完整界面显示同一串 | 源码契约 | P1 |
| B-027 | QB-11 字号滑条 | 速览 | 拖到最左 | 最小档为卡片档下限（下标 ≥ `MIN_PREVIEW_SIZE_INDEX=3`，即 24px）；速览没有样张视图，不做 8px 档 | 源码契约 | P1 |
| B-028 | QB-12 筛选共用 | 速览改了筛选 | 回完整界面看筛选角标 | 两处共用同一份筛选状态（同一 store 字段）；速览筛选菜单比完整界面多「收藏」范围项（`TOP-09` 条件是 `membership=true`） | 源码契约 | P1 |
| B-029 | QB-13 单击复制 | 展开态，列表有行 | 单击一行 | 复制族名到剪贴板；该行 `data-copied="true"` 且就地显示「已复制」；`aria-label`/提示取 `quickbar.copyHint` | 运行期人工 | P0 |
| B-030 | QB-13 双击套用 | 已配置设计软件可用 | 双击一行 | 复制 + 调 `apply_font_in_app`（速览专属：只有速览传 `onApply`）；完整界面双击=两次复制，不套用 | 源码契约 | P1 |
| B-031 | QB-13 语义结构 | — | 读 JSX | 行根节点是 `div` + `role="button"`（不是 `<button>`），避免行内 `<button>` 嵌套（`QuickBar.tsx:242-243` 注释与结构） | 源码契约 | P1 |
| B-032 | QB-14 展开字重 | 某族有 3 个已启用字重 + 1 个已停用字重 | 点展开 | 只列**已启用**字重（停用那个不出现）；`aria-label` 取 `card.expandStyles`/`hint.qbExpand` | 源码契约 | P1 |
| B-033 | QB-15 字重行双击 | 展开态 | 双击某个字重行 | 复制该字重全名 + `apply_font_in_app` 套用该字重 | 源码契约 | P1 |
| B-034 | QB-16 星标 | 展开态 | 点星标 | 未收藏 → 收下并给 1 星；已收藏且有评分 → 取消收藏并清评分（`set_favorite` 异步落盘） | 纯逻辑单测 | P1 |
| B-035 | QB-17 版权徽标 | 列表有行 | 看行内徽标 | 恒不可点；文案键取 `card.licFree`/`card.licPaid`/`card.licUnknown`；不渲染 `<button>` | 源码契约 | P2 |
| B-036 | QB-18 空态清搜索 | 有已启用字体但搜索无结果 | 点空态里的清除按钮 | 关键词清空并回到列表；`aria-label` 取 `top.searchClear` | 源码契约 | P1 |
| B-037 | QB-19 Esc 清词优先 | 速览 + 有关键词 | 按 `Esc` | 第一次只清空关键词、仍在速览；`stopPropagation` 不吃掉其它键 | 源码契约 | P0 |
| B-038 | QB-19 Esc 必能退出 | 速览 + **空**搜索框 | 按 `Esc` | 退出速览（`sc.quickbarExit` 语义）；空搜索框也必须能退出（历史事故：曾把人关在速览里） | 源码契约 | P0 |
| B-039 | QB-20 插件常驻提示 | 插件发 `plugin:hint` | 发两条 hint（先 A 后 B） | 后到的覆盖前一条且**不叠加计时器**（旧定时器被清）；`role="status"`；空文本立即清除（不等超时） | 源码契约 | P2 |
| B-040 | 滚动·免抖 | 列表已滚 | 快速滚一下 | 滚动期间 `.qb-body[data-scrolling="true"] .qb-item` 关闭 `background-color` 过渡（`app.css:7200` 段），停稳后恢复 | 源码契约 | P2 |
| B-041 | 滚动·动量纯逻辑 | — | `momentumScroll` 参数化 | 给定速度序列输出的滚动增量单调不增、末值为 0、不越界 | 纯逻辑单测 | P2 |
| B-042 | 虚拟列表 | 已启用族 > 60 | 看 DOM 行数 | 只挂视口 + overscan 12–19 行；滚动时不出现「列表自己跳一下」（`.qb-item` 无 `contain-intrinsic-size`/`content-visibility`） | 源码契约 | P1 |
| B-043 | 右键菜单可用 | 速览展开态 | 右键一行 | 弹出字族菜单（§4.1）；速览里「分组 ▸ / 快照 ▸ 新建…」不给新建入口 | 源码契约 | P1 |
| B-044 | 置顶行为 | 速览 | 点开其它应用窗口 | 速览窗口仍在最上层（原生 always-on-top）；退出速览后主窗不再强制置顶 | 运行期人工 | P1 |
| B-045 | 尺寸记忆 | 自由态拖动改宽高 | 退出速览 → 重进 → 重启应用 | 退出再进保持上次宽高；**重启后**也恢复上次宽高与位置（若只保留进程内记忆，本条 FAIL 并记为已知问题） | 运行期人工 | P2 |
| B-046 | 键盘导航 | 速览展开态 | `Tab` 依次走 + `↑/↓` 移动选中 + `Enter` | 焦点依次到 搜索框 → 清空 → autoHide → 返回 → 最小化 → 关闭 → 示例文字 → 字号 → 筛选 → 首行…；`Esc` 只被速览自己消费；焦点不落进隐藏的收起态元素 | 运行期人工 | P1 |

---

## 3. 批次 C — 侧栏 + 顶栏 + 主区（122 条）

范围：`Sidebar.tsx`（浏览 8 行 + 快照区 10 + 分组面板 10 + 页脚 4）、`TopBar.tsx`（搜索/示例/字号/筛选全部子项/排序/对比/视图切换）、`FamilyCard`/`FaceLine`/`FontList`/`SpecimenView` 全部按钮与手势、主区空态与骨架屏、主界面全局键盘语义。

| ID | 覆盖元素 | 前置条件 | 操作步骤 | 期望结果（可判定） | 判定方式 | 优先级 |
|---|---|---|---|---|---|---|
| C-001 | NAV-01 浏览折叠 | — | 点「浏览」标题 | `toggleSection("browse")`；折叠态持久化到 `collapsedSections`（重启后仍折叠）；`aria-expanded` 随之变化 | 源码契约 | P2 |
| C-002 | NAV-02 字体库行 | 库已加载 | 点该行 | `setNav({kind:"library"})`；`aria-current="page"` 只在当前行出现 | 源码契约 | P0 |
| C-003 | NAV-02 计数口径 | 库加载中 / 加载完 | 看计数文案 | 按**字族**计数；读库期间显示 `…`（三态：`…` / 数字 / `0`），`Sidebar.tsx:44-50` 三态判据齐备 | 源码契约 | P1 |
| C-004 | NAV-03 收藏行 | — | 点该行 | `setNav({kind:"favorites"})`；主区只列 `favorite` 为真的族 | 源码契约 | P1 |
| C-005 | NAV-04 最近导入 | — | 点该行 | `setNav({kind:"lastImported"})` | 源码契约 | P1 |
| C-006 | NAV-05 已启用 | 含 1 个「部分启用」族 | 点该行 | `setNav({kind:"activated"})`；部分启用的族**出现在**结果里 | 源码契约 | P0 |
| C-007 | NAV-06 启用至关闭 | 会话内有会话级启用 | 点该行 | `setNav({kind:"activatedSession"})`；只列会话级启用项，退出应用后该集为空 | 源码契约 | P1 |
| C-008 | NAV-07 已停用 | 有停用族 | 点该行 | `setNav({kind:"deactivated"})`；数量与全量扫描后一致（扫描未完成时不展示确定值） | 源码契约 | P1 |
| C-009 | NAV-08 系统字体 | — | 点该行 | `setNav({kind:"system"})`；视图内所有启停开关为禁用/只显示锁标记 | 源码契约 | P1 |
| C-010 | 导航行悬停提示 | 鼠标停在任一行 | 悬停 | 行上 `data-hint`/`data-hint-text` 取对应 `hint.*` 键（如 `hint.sideLibrary`、`hint.sideActivated`），提示不抢点击 | 源码契约 | P2 |
| C-011 | 侧栏选中块动效 | — | 在导航行之间切换 | 选中块用 `layoutId="nav-pill"` + `layout="position"`（`Sidebar.tsx:94-111`）；「减少动效」下立即到位 | 源码契约 | P2 |
| C-012 | 样张视图侧栏收敛 | 切到样张视图 | 看侧栏 | 侧栏收成图标条（宽度令牌变化），详情面板不渲染（`App.tsx:1106`） | 源码契约 | P1 |
| C-013 | SNAP-01 快照折叠 | — | 点「快照」标题 | `toggleSection("snapshots")`；状态持久化；`aria-expanded` 同步 | 源码契约 | P2 |
| C-014 | SNAP-02 导入按钮 | 已有一个快照 | 点快照标题右侧导入 | 弹出 3 项菜单（`side.importOnly` / `side.importSwitch` / `side.importMerge`）；菜单由右键菜单宿主渲染 | 源码契约 | P1 |
| C-015 | SNAP-03 仅导入 | — | 选「仅导入」→ 选文件 | `importSnapshots(src,"none")`；当前字体启用状态不变 | 源码契约 | P1 |
| C-016 | SNAP-04 导入并切换 | — | 选「导入并切换」 | `importSnapshots(src,"switch")`；导入后启用态 = 该快照 | 源码契约 | P1 |
| C-017 | SNAP-05 导入并合并 | 当前已有启用项 | 选「导入并合并」 | `importSnapshots(src,"merge")`；结果 = 原启用 ∪ 快照 | 源码契约 | P1 |
| C-018 | SNAP-06 新建按钮 | — | 点快照标题右侧「新建」 | 就地展开命名输入（`side.snapshotPlaceholder`），焦点自动进入输入框 | 源码契约 | P1 |
| C-019 | SNAP-07 提交 | 新建态 | 输入名字 → `Enter` | 调 `save_snapshot`；新快照行出现且计数正确；输入框收起 | 运行期人工 | P0 |
| C-020 | SNAP-07 取消 | 新建态 | 输入名字 → `Esc` | 不落盘、不出现新行，焦点回到触发按钮 | 源码契约 | P1 |
| C-021 | SNAP-07 上限 5 | 已有 5 个快照 | 点「新建」 | 不再进入新建态而是 toast 上限提示；源码里上限常量与判据在 `Sidebar.tsx:164-200` 段内 | 源码契约 | P2 |
| C-022 | SNAP-08 快照行 | 有快照 | 点快照行 | `setNav({kind:"snapshot",name})`；行上带 `data-nav-kind="snapshot"` + `data-nav-name=<名字>`（供全局 `Delete` 定位） | 源码契约 | P0 |
| C-023 | SNAP-09 右键 6 项 | 有快照 | 右键快照行 | 6 项且顺序固定：切换/合并/重命名/导出/清除所有字体/删除快照（`Sidebar.tsx:727-754`，键依次 `menu.applySwitch`/`menu.applyMerge`/`menu.rename`/`menu.exportSnapshot`/`menu.clearSnapshot`/`menu.deleteSnapshot`） | 源码契约 | P1 |
| C-024 | SNAP-09 清空走确认 | 非空快照 | 右键 →「清除所有字体」 | 走 `requestClearSnapshot`（弹 `DestructiveConfirmDialog`，文案 `confirmDestructive.clear`）；取消后快照内容不变 | 源码契约 | P0 |
| C-025 | SNAP-09 删除无确认 | 有快照 | 右键 →「删除快照」 | 直接 `deleteSnapshot`（无确认框）——**按现状断言**，是否改判见 `X-001`/`X-009` | 源码契约 | P1 |
| C-026 | SNAP-10 空态 | 无快照且未在新建 | 看快照区 | 渲染 `side.firstSnapshot` 可点按钮，点击进入新建态 | 源码契约 | P2 |
| C-027 | COLL-01 分组头部 | — | 点击 / `Enter` / `Space` | 点击与键盘同效切换「固定展开」；只认用户手点的图钉（选中分组不自动撑开，`Sidebar.tsx:374-375`） | 源码契约 | P1 |
| C-028 | COLL-02 当前筛选项 × | 正在某分组视图 | 点头部的 × | `setNav({kind:"library"})`；点击不冒泡到头部（内部 `stopPropagation`）；`aria-label` 取 `tag.filterClear` | 源码契约 | P1 |
| C-029 | COLL-03 分组过滤框 | 有 ≥3 个分组 | 在过滤框输入 | 只保留名字匹配的分组行；聚焦期间面板临时钉住（不因失焦收起）；`aria-label` 取 `side.collectionSearch` | 源码契约 | P1 |
| C-030 | COLL-04 固定按钮 | — | 点固定 | 写 localStorage `zfm.collections.pinned`；文案在 `tag.pin`/`tag.pinned` 间切换；`aria-pressed` 同步 | 源码契约 | P1 |
| C-031 | COLL-05 新建分组 | 过滤框有词 | 点「新建分组」 | 进入新建态**并清空过滤词**（`Sidebar.tsx:846-857`）；`aria-label` 取 `side.newCollection` | 源码契约 | P1 |
| C-032 | COLL-06 提交 | 新建态 | 输入名字 → `Enter` | 调 `set_collection`；新分组行出现；重名 → toast `toast.collectionExists`，不产生重复行 | 运行期人工 | P0 |
| C-033 | COLL-06 取消 | 新建态 | `Esc` | 退出新建态、不落盘、焦点归还 | 源码契约 | P1 |
| C-034 | COLL-07 分组行 | 有分组 | 点击 / `Enter` / `Space` | 三路都 `setNav({kind:"collection",name})`；按压动效与标签行逐字一致（`Sidebar.tsx:886-891`） | 源码契约 | P0 |
| C-035 | COLL-07 F2 重命名 | 焦点在分组行 | 按 `F2` | 切换为该行内重命名输入（`Sidebar.tsx:902-905`）；不是全局重命名 | 源码契约 | P1 |
| C-036 | COLL-08 右键菜单 | 有分组 | 右键分组行 | 7 项：重命名/切换到此分组/合并到当前启用/新建快照/快照 ▸/导出字体清单/删除分组（`Sidebar.tsx:493-537`）；跑批中「切换」「合并」为禁用 | 源码契约 | P1 |
| C-037 | COLL-08 右键钉住 | 分组面板是临时展开 | 在分组行上右键 | 右键按下即钉住面板（`Sidebar.tsx:908-914`），菜单出现后行不消失 | 源码契约 | P1 |
| C-038 | COLL-09 重命名提交 | 重命名态 | 输入新名 → `Enter` | 调 `rename_collection`；`aria-label` 取 `side.renameAria`；撞名按 `set_collection` 合并口径处理 | 运行期人工 | P1 |
| C-039 | COLL-09 取消 | 重命名态 | `Esc` | 名字不变、退出输入态 | 源码契约 | P2 |
| C-040 | COLL-10 分组空态 | 无分组 / 过滤无匹配 | 看分组区 | 两种文案分别取 `side.firstCollection`、`side.noCollectionMatch`；都是纯文本不可点 | 源码契约 | P2 |
| C-041 | NAV-09 在线入口 | `settings.onlineFontsEnabled=false` | 看页脚 | 「在线」行**整行不渲染**；打开开关后出现，点击 `setNav({kind:"online"})` | 源码契约 | P1 |
| C-042 | NAV-10 回收站行 | — | 点该行 | `setNav({kind:"trash"})`；进入即触发 `list_trash`；顶栏动作区对字库无作用（`familyNav()` 为假） | 运行期人工 | P0 |
| C-043 | NAV-11 关于行 | — | 点该行 | `setNav({kind:"about"})`；主区渲染 `AboutView`，顶栏不渲染（`App.tsx:1090-1092` 同源判断） | 源码契约 | P2 |
| C-044 | NAV-12 快捷键按钮 | — | 点页脚「快捷键」 | `setHelpOpen(true)`；按钮内含 `kbd ?` 键帽；`aria-label` 取 `side.shortcuts` | 源码契约 | P2 |
| C-045 | TOP-01 搜索防抖 | — | 连续快速输入 5 个字符 | 输入框值**跟手**即时更新；写 `search` 的筛选动作按 125ms 防抖延后（`TopBar.tsx:804-845` 有两个不同时机的写入口） | 源码契约 | P1 |
| C-046 | TOP-01 外部回填 | 命令面板里改了搜索词 | 关闭命令面板看顶栏 | 搜索框显示同步回来的词（命令面板/别处改 `search` 会回填显示值） | 源码契约 | P2 |
| C-047 | TOP-01 建议触发 | — | 聚焦搜索框 | 聚焦且**有输入**时才出建议下拉；失焦 120ms 后关（`TopBar.tsx:941-951`） | 源码契约 | P1 |
| C-048 | TOP-02 清空按钮 | `searchText.length>0` | 点清空 | 清空显示值与 `search`，退出「只显示不筛选」状态；`searchText` 为空时按钮不渲染 | 源码契约 | P1 |
| C-049 | TOP-03 建议跳转 | 库里有字体/标签/分组/快照 + 1 个插件 | 依次点 5 类建议 | 字体→`jumpToFamily`；标签/分组/快照→`setNav`；插件→弹插件设置（`plugin_invoke`）；5 类都可点 | 源码契约 | P1 |
| C-050 | TOP-03 建议抢焦点 | 建议下拉已开 | 直接点建议项 | 用 `onMouseDown` 抢在输入框 blur 之前（`SearchSuggest.tsx:240-255`）；第一次点击即生效，不需要点两次 | 源码契约 | P1 |
| C-051 | TOP-03 键盘兜底 | 建议下拉已开，键盘聚焦某项 | 按 `Enter` | 走 `click(detail===0)` 兜底路径执行同一动作 | 源码契约 | P2 |
| C-052 | TOP-04 示例文字 | — | 改示例文字 | 全库卡片预览、样张视图、详情大预览三处同步换字；偏好持久化 | 源码契约 | P0 |
| C-053 | TOP-04 字体来源 | 选中一个非默认族 | 看示例文字渲染 | 用当前选中字体的真实字体渲染（`TopBar.tsx:775-793` 有 `fontFamily` 注入），不是界面字体 | 源码契约 | P1 |
| C-054 | TOP-05 列表视图隐藏 | 切到列表视图 | 看顶栏 | 字号滑条不渲染（条件是「列表视图隐藏」）；网格/样张下出现 | 源码契约 | P1 |
| C-055 | TOP-05 档位下限 | 网格视图 | 拖到最左 | 停在 24px（下标 3）；样张视图可一路到 8px（下标 0）；阶梯严格为 `[8,14,18,24,32,48,64,96]`（`fontStore.ts:128`） | 源码契约 | P0 |
| C-056 | TOP-05 无障碍 | — | 聚焦滑条并读屏 | `role="slider"`、`aria-label` 取 `top.sizeAria`、`aria-valuetext` 为当前 px；`↑/↓` 可改档 | 源码契约 | P1 |
| C-057 | TOP-06 筛选按钮 | — | 点筛选 | 开合筛选菜单；角标数字 = 当前生效条件数（0 时不显示角标）；`aria-label` 取 `filter.aria`；`aria-expanded` 同步 | 源码契约 | P0 |
| C-058 | TOP-06 让路登记 | 筛选菜单打开 | 按 `Space`/`F`/`Delete` | 菜单打开期间登记进 `overlayRegistry`，全局快捷键整段让路（`usePopoverMenu.ts:29-33`） | 源码契约 | P0 |
| C-059 | TOP-07 评分任意 | 已勾「至少 3 星」 | 点「任意」 | `setRatingFilter(0)`；主区恢复含 0 星族 | 源码契约 | P1 |
| C-060 | TOP-08 星 1–5 | — | 点第 4 颗 → 再点第 4 颗 | 第一次 `setRatingFilter(4)`（至少 4 星）；再点同值归零；点第 2 颗改 2 | 源码契约 | P1 |
| C-061 | TOP-09 收藏范围项 | 完整界面 | 打开筛选菜单 | 不渲染「收藏」项（条件 `membership=true`，仅速览有）；完整界面走侧栏导航 | 源码契约 | P1 |
| C-062 | TOP-10 标签二级 | 库里有 ≥2 个标签 | 悬停「标签」入口 | 开子面板，每项 `toggleTagFilter`；子面板 `position: fixed` 且挂在菜单**外**（`TopBar.tsx:647-718`，因菜单 `overflow:auto` 会裁切）；移开 240ms 后收且到点复查 hover | 源码契约 | P1 |
| C-063 | TOP-10 子面板多选 | 子面板已开 | 连点 2 个标签 | 两个都进入生效条件、角标计数 +2；再点取消 | 源码契约 | P1 |
| C-064 | TOP-11 分组二级 | 有分组 | 悬停「分组」入口 | 每项 `toggleCollectionFilter`；无分组时该入口不渲染 | 源码契约 | P1 |
| C-065 | TOP-12 快照二级 | 有快照 | 悬停「快照」入口 | 每项 `toggleSnapshotFilter`；无快照时入口不渲染 | 源码契约 | P1 |
| C-066 | TOP-13 来源 3 项 | 先勾了评分+标签 | 依次点「全部/系统/用户」 | 三项互斥；点任一项会**清空其它所有条件**（`fontStore.ts:4980-4999`）；点「全部」= `setShowFilter("all")` | 源码契约 | P0 |
| C-067 | TOP-14 版权 5 项 | — | 勾「免费商用」+「免费个人」 | 多选并存；`paid` 项存在但**新值不可再选**（仅存量兼容）；点击后卡片徽标与筛选结果一致 | 源码契约 | P1 |
| C-068 | TOP-15 语言支持 11 项 | 库里有中文/日文字体各 1 | 勾「中文」 | 11 项齐全（latin/cyrillic/greek/arabic/hebrew/devanagari/thai/han/kana/korean/vietnamese）；勾「中文」不返回只有假名的日文字体（中/日分开筛） | 源码契约 | P1 |
| C-069 | TOP-16 格式 4 项 | — | 勾 `woff2` | 只列含 woff2 字面的族；4 项 otf/ttf/woff/woff2 齐全且多选 | 源码契约 | P1 |
| C-070 | TOP-17 排版特性 6 项 | 库里有带 ss01 的字体 | 勾 `swsh` | 6 项（swsh/salt/dlig/smcp/onum/frac）齐全；结果与 `get_features` 报告的可用特性一致 | 源码契约 | P1 |
| C-071 | TOP-18 包含字符 | — | 输入一个汉字 | 异步调 `fonts_with_char`；结果只列该字符可显示的族；右侧显示 `U+XXXX` | 源码契约 | P0 |
| C-072 | TOP-18 搜索中态 | 慢机器 | 输入后立刻看右侧 | 显示「搜索中…」占位文案，回包后换成 `U+XXXX`；不出现空字符串 | 源码契约 | P2 |
| C-073 | TOP-19 清字符 | 已输入字符 | 点清除 | `setCharFilter("")`；按钮仅在有字符时渲染；`aria-label` 取 `filter.containsCharClear` | 源码契约 | P1 |
| C-074 | TOP-20 变量字体 | 已勾标签筛选 | 点「变量字体」 | `setShowFilter("variable")`；互斥显示项，**清空**标签/评分等其它条件 | 源码契约 | P1 |
| C-075 | TOP-21 隐藏系统锁 | — | 点该行 | `setShowFilter("toggleable")`；结果里不含系统锁字体；同样清空其它条件 | 源码契约 | P1 |
| C-076 | TOP-22 仅损坏 | 库里有 1 个无法预览的字体 | 点该行 | `setShowFilter("incomplete")`；只列损坏/无法预览族 | 源码契约 | P1 |
| C-077 | 筛选组合纯逻辑 | — | `familySearch` 组合参数化 | 多条件为「与」；空条件集合返回全量；字符筛选与文本搜索同时生效；`showFilter` 与其它条件互斥的语义按 `setShowFilter` 实现断言 | 纯逻辑单测 | P0 |
| C-078 | TOP-23 排序按钮 | — | 点排序 | 开合排序菜单；按钮文案 = 当前 `sort.*` 值；打开期间登记 overlay 让路 | 源码契约 | P1 |
| C-079 | TOP-24 排序 6 项 | — | 依次点 6 项 | 6 项 `sort.name/styles/size/glyphs/added/activated`；点后 `setSort(mode)` 并**立即关闭**菜单；主区顺序随之变化 | 源码契约 | P0 |
| C-080 | TOP-24 键盘 | 用键盘打开排序菜单 | 看初始焦点 → 按 `↓`/`↑`/`Enter` | 焦点落在**当前项**上；`listboxKeys` 支持 ↑↓/Home/End（`TopBar.tsx:50-68`）；`Enter` 执行并关闭 | 源码契约 | P1 |
| C-081 | TOP-25 对比按钮三态 | 已选 0 / 1 / 2 族 | 看按钮文案 | 三态文案分别取 `compare.button`（挑字模式入口）/`compare.picking`（挑字中）/`compare.buttonCount`（已选 N）；已选 ≥2 时点击 `openCompare(selection)` | 源码契约 | P0 |
| C-082 | TOP-26/27/28 视图 tab | — | 依次点 3 个 tab | 三 tab 都 `role="tab"`、同一 `tablist`；`setViewMode("grid"/"list"/"specimen")`；roving tabindex（只有当前 tab `tabindex=0`）；`←/→` 切换（`TopBar.tsx:1008-1024`） | 源码契约 | P0 |
| C-083 | 视图指示器 | — | 切换视图 | 指示器用 `--i` 序号绝对定位（`TopBar.tsx:1026-1043`），**不使用** `layoutId`（避免陈旧 box）；`aria-selected` 同步 | 源码契约 | P2 |
| C-084 | 样张视图副作用 | 切到样张 | 看整体 | 侧栏收图标条、详情面板不渲染、字号下限 8px、顶栏仍在（样张不是 `online`/`about`） | 源码契约 | P1 |
| C-085 | CARD-01 语义 | 网格视图 | 读卡片根节点 | `role="button"` + `aria-label` = 族名；`aria-pressed` 反映选中；停用态只有 `opacity: 0.94`（**无 `scale`**，`FamilyCard.tsx:241-258`） | 源码契约 | P0 |
| C-086 | CARD-01 单击 | — | 单击一张卡 | 单选该族；已选其它族被取消 | 源码契约 | P0 |
| C-087 | CARD-01 修饰键 | 已选 A | `Ctrl+`点 B / `Shift+`点 D | `Ctrl`=toggle（B 加入且不清 A）；`Shift`=range（A…D 全选）；修饰键点击不写剪贴板 | 源码契约 | P0 |
| C-088 | CARD-01 挑字模式 | 已进入挑字模式 | 点卡片 | 走 `togglePick`，不改变 `selected` 单选语义 | 源码契约 | P1 |
| C-089 | CARD-02 展开按钮 | 族只有 1 个字面 / 有 3 个字面 | 看按钮 | `scope.total>1` 才渲染；文案在 `card.expandStyles`/`card.collapseStyles` 间切换；角标随「部分启用 / 被容器收窄」变化（`hint.partialStyles`） | 源码契约 | P1 |
| C-090 | CARD-02 事件卫生 | 展开态 | 点展开按钮 | 按钮 `stopPropagation`（不触发整卡压暗/单选）；`aria-expanded` 同步 | 源码契约 | P1 |
| C-091 | CARD-02 高度动画 | 「减少动效」开 | 展开字重 | 直给终态（`FamilyCard.tsx:83-91` 的 `noMotion` 分支），不做 height 过渡；关闭减少动效时有过渡 | 源码契约 | P1 |
| C-092 | CARD-03 版权徽标 | 一个手动设「免费商用」的族 + 一个自动判定的族 | 悬停徽标 | 不可点、无 `<button>` 角色；`data-hint` 说明判定依据（`copyright.*`）；手动设置优先于自动判定 | 源码契约 | P2 |
| C-093 | CARD-04 冲突徽标 | 存在活跃冲突 + 休眠冲突各 1 | 看两个徽标 | 活跃=实心、休眠=淡色；`aria-label`/提示取 `card.conflict`/`card.conflictResolved`；不可点 | 源码契约 | P2 |
| C-094 | CARD-05 星标单击 | 未收藏族 | 单击星标 | 收下并给 **1 星**（一步到位，不是先只收藏）；调 `set_favorite` | 纯逻辑单测 | P0 |
| C-095 | CARD-05 取消收藏 | 已收藏且有 4 星 | 单击星标 | 取消收藏并**清评分**（`card.unfavorite` 语义） | 纯逻辑单测 | P1 |
| C-096 | CARD-06 浮层打分 | 星标浮层已开 | 点第 3 星 | 若未收藏先收藏，再 `setRating(3)`；浮层内 5 项 `role="menuitemradio"`，`aria-label` 取 `card.ratingStar` | 源码契约 | P1 |
| C-097 | CARD-07 清除评分 | 有 3 星 | 点「清除」 | `setRating(family,0)` 且**保留收藏**；按钮只在该族已有评分时渲染（`card.ratingClear`） | 源码契约 | P1 |
| C-098 | CARD-05 浮层时机 | — | 悬停 50ms / 110ms / 移开 220ms | 110ms 才出现；移开 220ms 后关闭；浮层 portal 到 `body`（不被卡片 `overflow`/`transform` 裁切） | 源码契约 | P1 |
| C-099 | CARD-08 启停开关 | 可停用族 / 系统族 | 看开关 | `role="switch"` + `aria-checked`（mixed 用 `aria-checked="mixed"`）；系统族（`deactivatable=false`）不渲染开关，改显示 `card.osManaged`；部分启用显示 mixed | 源码契约 | P0 |
| C-100 | CARD-08 按下不缩放 | — | 长按开关 | `PillToggle` 按下只做滑块 `scaleX 1.25`，**开关本体不缩放**（防热区漂移，`PillToggle.tsx:44-51`） | 源码契约 | P2 |
| C-101 | CARD-10 成员胶囊 | 族属于 1 快照 + 1 分组 | 点胶囊 | 不可点（父级 `stopPropagation`），行上只写序号/短名，全名走 `data-hint` 气泡（`card.inSnapshot`/`card.inCollection`） | 源码契约 | P2 |
| C-102 | CARD-11 预览五分支 | 分别造：缺字/有缩略图/真字体/加载失败/占位 | 看五种卡片 | 五个分支对应文案/结构：缺字走 `card.noScript`、失败走 `card.noPreview`、占位分支存在；分支切换用 `popLayout`（新节点当帧进入，不出现「先灰后黑」空档） | 源码契约 | P1 |
| C-103 | FACE-01 复制字重名 | 卡片展开有字重行 | 点字重名 | 复制「族名 + 样式」；toast + tick 音，就地显示「已复制」；`aria-label` 取 `hint.copyFaceName` | 运行期人工 | P1 |
| C-104 | FACE-01 键位放行 | 焦点在字重名 | 按 `Enter` / `Space` / 按 `F` | `Enter`/`Space` 复制且 `stopPropagation`；其它键**必须放行**到全局 handler（`F` 仍能收藏，`FaceLine.tsx:183-193`） | 源码契约 | P1 |
| C-105 | FACE-02 整行复制 | 字重行已展开 | 点字重行空白区 | 复制字体全名；行内已有自己动作的元素（开关/胶囊）不触发；`aria-label` 取 `copy.done` | 运行期人工 | P1 |
| C-106 | FACE-03 眼睛按钮 | 可单独启停字重 / 不可 | 点眼睛 | 调 `setFaceActive(face.id,!active)` + `set_fonts_active`；`canToggleFace=false` 时禁用；`aria-label` 取 `hint.faceToggleOn`/`hint.faceToggleOff` | 源码契约 | P0 |
| C-107 | FACE-04 右键 | 字重行 | 右键 | 打开字重菜单（§4.3，8 项）；`menu.faceActions` 为入口文案 | 源码契约 | P1 |
| C-108 | FACE-05 缺字标注 | 字重缺字/损坏 | 看标注 | 不可点；三态文案 `card.noScript`/`card.partialScript`/`card.brokenFace` 分别对应 | 源码契约 | P2 |
| C-109 | FACE-06 归属胶囊 | 字重在 2 个容器里 | 看胶囊序号 | 只写序号；序号与侧栏同源（`sortContainers`），与侧栏顺序一致 | 纯逻辑单测 | P2 |
| C-110 | LIST-01 表头 | 列表视图 | 看表头 | 5 列文案取 `list.family/styles/format/size/active`；表头**不可点排序**（无 `onClick`/`button`） | 源码契约 | P2 |
| C-111 | LIST-02 行语义 | 列表视图 | 看行 | 行 `aria-pressed` 反映选中；行高固定 40px；虚拟滚动只挂视口行 | 源码契约 | P1 |
| C-112 | LIST-02 单击 | 已选 A | 单击 B / `Ctrl+`B / `Shift+`C | 与卡片一致：单选 / toggle / range；挑字模式下走 `togglePick` | 源码契约 | P0 |
| C-113 | LIST-03 Enter | 焦点在行本体 | 按 `Enter` | 等同点一下（挑字模式=选中/取消） | 源码契约 | P1 |
| C-114 | LIST-04 Space | 焦点在行本体 | 按 `Space` | 选中该行并 `stopPropagation` ——**按现状断言**，视图间不一致见 `X-010` | 源码契约 | P1 |
| C-115 | LIST-05 行内开关 | 可停用族 | 点行内开关 | `setFamilyActive` + `set_fonts_active`；`deactivatable=false` 不渲染开关（改显示 `card.osManaged`） | 源码契约 | P0 |
| C-116 | LIST-07 右键 | 列表行 | 右键 | 打开字族菜单（§4.1）；菜单定位不越出视口 | 源码契约 | P1 |
| C-117 | LIST-08 成员胶囊 | 行属于容器 | 看胶囊 | 不可点；文案 `card.inSnapshot`/`card.inCollection` | 源码契约 | P2 |
| C-118 | SPEC-01 单击复制 | 样张视图 | 单击一格（无修饰键） | 选中该族 **且** 复制族名到剪贴板 | 运行期人工 | P0 |
| C-119 | SPEC-01 修饰键不复制 | 样张视图 | `Ctrl+`点 / `Shift+`点 | 只做选择（toggle/range），**不写剪贴板** | 源码契约 | P1 |
| C-120 | SPEC-02 字重选择 | 单字重族 / 多字重族 | 点该按钮 | 多字重：开菜单；单字重：`aria-disabled="true"` 且不出菜单 —— 用 `aria-disabled` 而非 `disabled`（`disabled` 会连提示都弹不出，`SpecimenView.tsx:190-197`） | 源码契约 | P1 |
| C-121 | SPEC-03 字重菜单 | 多字重族 | 选一个非默认字重 | 该格改显示该字重并持久化 localStorage `zfm.specimen.faces`；菜单 label 与按钮同口径（都 trim） | 源码契约 | P1 |
| C-122 | SPEC-04/05/06/07 | 样张视图（含 1 个系统族） | 点星标 / 点开关 / 看系统标记 / 右键 | 星标同 CARD-05；开关 `setFamilyActive`（`deactivatable` 条件）；系统族显示 `card.osManagedShort` 且无开关；右键出字族菜单 | 源码契约 | P1 |
| C-123 | SPEC-08 行高与字号无关 | 样张视图，记录滚动位置 | 把字号从 32px 拖到 96px | 行高恒为「视口行区/4」，**不随字号变化**；按钮不上下跳；`scrollTop` 按比例补偿（`SpecimenView.tsx:390-445`） | 源码契约 | P1 |
| C-124 | 空态按钮 | 库为空（`families.length===0`） | 看主区 | 空态渲染引导按钮组（导入文件夹/重扫/打开设置等，键在 `App.tsx:96-220` 区间），每个按钮都有可执行动作，无死按钮 | 源码契约 | P1 |
| C-125 | 骨架屏错峰 | 冷启动 | 看骨架屏 | 6 片卡片 + `0.08s` 逐片错峰（`App.tsx:81-94` 对应的 CSS）；CSS 侧有 `prefers-reduced-motion` 分支 | 源码契约 | P2 |
| C-126 | Space 启停 | 卡片视图，选中一个可停用族 | 按 `Space` | 该族启用态翻转（`setFamilyActive`）；焦点在 `button/a[href]/select/contenteditable` 上时让路（`spaceTakenByTarget`）；非字族视图不生效 | 源码契约 | P0 |
| C-127 | Ctrl+A 全选 | 库就绪 | 按 `Ctrl+A` | 全选当前**可见**字族；`phase!=="ready"`（种子阶段）静默忽略；对比/设置/帮助/命令面板开着时忽略 | 源码契约 | P1 |
| C-128 | 方向键移动 | 已选第 2 个 | 按 `→` / `↓` / `←` / `Home` / `End` | 移动选中项；`Home`=第一个、`End`=最后一个；可见顺序为空时不动；`Shift+`方向键扩选区间 | 源码契约 | P1 |
| C-129 | C / F 键 | 已选 1 族 / 已选 ≥2 族 | 按 `F` → 按 `C` | `F`=收藏/取消收藏（无修饰键才生效）；`C`=已选 ≥2 时开对比、<2 时不动；带 `Ctrl/⌘/Alt` 时不生效 | 源码契约 | P1 |
| C-130 | Delete 上下文 | 字族视图选中 1 族 | 按 `Delete` | 移到回收站（`uninstall_fonts`）；回收站/关于/在线视图一律不碰字库；分组/快照视图语义为「移出成员」 | 源码契约 | P0 |
| C-131 | Shift+Delete | 分组视图选中成员 | 按 `Shift+Delete` | 逃出口语义：真移到回收站（不按视图语义移出）；≥阈值走 `TrashConfirmDialog` | 源码契约 | P0 |
| C-132 | Shift+F10 / Menu 键 | 有选中族 | 按 `Shift+F10` | 在选中族上打开右键菜单并定位到卡片中部；输入框内不生效 | 源码契约 | P1 |
| C-133 | Ctrl+滚轮 | 网格视图 | `Ctrl+`滚一下 | 改 `sizeIndex`（样张视图改 `specimenSizeIndex`）；同时吃掉 WebView2 整页缩放（页面缩放不变）；顶层弹层打开时让路 | 源码契约 | P1 |
| C-134 | `/` 与 `?` 与 Esc | 焦点不在输入框 | 按 `/` → `Esc` → `?` | `/` 聚焦全局搜索框；`Esc` 在搜索框内有内容时清空、否则失焦，其它位置退出挑字模式并取消选择；`?` 开合快捷键面板（焦点在输入框内不开） | 源码契约 | P1 |
| C-135 | SYS-12 滚动条变粗 | — | 指针进任意滚动容器右缘 14px | 该容器挂 `.scroll-hot`，thumb 由 1px 过渡到 6px；离开即移除；不误挂到非滚动容器 | 源码契约 | P2 |

---

## 4. 批次 D — 详情面板 + 标签 + 评分 + 版权 + 导出 + 对比（84 条）

范围：`DetailPanel.tsx`（43 个元素逐个覆盖）、`TagDock.tsx`（22）、`CompareOverlay.tsx`（3）、`rating.ts` / `tagExpiry.ts` / `tagLabels.ts` / `familyCopyright` 等纯逻辑、导出链路（`export_font` / `export_fonts` / `export_font_folder` / `export_specimen`）。

| ID | 覆盖元素 | 前置条件 | 操作步骤 | 期望结果（可判定） | 判定方式 | 优先级 |
|---|---|---|---|---|---|---|
| D-001 | DET-01 拖宽度 | 选中一族，面板已开 | 拖左边缘 | `panelWidth` 随拖动改变；拖动时宽度过渡 `duration:0`（`DetailPanel.tsx:1415-1421`）；`aria-label` 取 `detail.resize` | 源码契约 | P1 |
| D-002 | DET-01 双击复位 | 宽度被改成 520 | 双击左边缘 | 复位到 **348**（`DetailPanel.tsx:1422-1431`） | 源码契约 | P2 |
| D-003 | DET-01 监听清理 | 拖到一半 | 拖出窗口 / 松手在窗外 | `pointercancel` 与 `lostpointercapture` 都收监听（`DetailPanel.tsx:1179-1194`），不残留 up 监听 | 源码契约 | P1 |
| D-004 | DET-02 复制族名 | 面板已开 | 点标题 | 复制**显示名**（随界面语言，族名键不变）；就地「已复制」；`aria-label` 取 `detail.copyNameHint` | 运行期人工 | P1 |
| D-005 | DET-03 星标 | — | 点标题右侧星标 | 与 CARD-05 同一套语义（单击=收藏+1 星；已收藏有评分=取消并清评分）；浮层 5 星 + 清除 | 纯逻辑单测 | P1 |
| D-006 | DET-04 关闭 | 面板已开 | 点 × | `select(null)` 收起面板；`aria-label` 取 `detail.close`，提示取 `hint.closeDetail` | 源码契约 | P0 |
| D-007 | DET-05 启用开关 | 全启用 / 全停用 / 部分启用 | 看开关文案 | 三态文案：`detail.active` / `detail.inactive` / `detail.partial`（含 `x/y` 数字）；系统族禁用并显示保护说明 | 源码契约 | P0 |
| D-008 | DET-06 快照开关行 | 库里有 2 个快照 | 点某一行的勾 | `toggleFamilyInSnapshot`；勾=「整族**所有**字面都在该快照」；文案 `detail.snapshotToggle`/`snapAdd`/`snapRemove` 三态 | 源码契约 | P1 |
| D-009 | DET-07 变量轴 | 选中一个变量字体 | 拖动某个轴的滑杆 | 预览 `fontVariationSettings` 实时变化；**不改字体文件、不持久化**（切走再回来轴值复位）；`aria-label` 取 `detail.axisAria` | 源码契约 | P1 |
| D-010 | DET-08 轴重置 | 有轴被改过 | 点重置 | 清空所有轴覆盖；按钮只在有改动时渲染（`detail.reset` / `hint.axisReset`） | 源码契约 | P2 |
| D-011 | DET-09 特性芯片 | 字体报告了 ss01 + liga | 逐个点芯片 | 切换 `featureOverrides` 并改预览 `fontFeatureSettings`；`liga`/`calt` **默认开启**（`DetailPanel.tsx:174`）；只渲染该字体报告的特性 | 源码契约 | P1 |
| D-012 | DET-10 特性重置 | 有覆盖 | 点重置 | 清空覆盖回到默认（`liga`/`calt` 开）；`hint.featReset` | 源码契约 | P2 |
| D-013 | DET-11 PostScript 复制 | 字体有 PostScript 名 | 点该值 | 复制 PostScript 名；无该名时整行不渲染；`detail.copyNameHint` | 源码契约 | P1 |
| D-014 | DET-12 打开版权文件 | 目录里有 `OFL.txt` | 点该文件按钮 | 调 `open_local_file`；**点开前再校验存在性**（文件已被删则 toast 而非报错弹窗） | 运行期人工 | P1 |
| D-015 | DET-13 搜索许可证 | 有可写目录 | 点「搜索许可证」 | 调 `font_license_fetch`；只接受「族名 + PostScript 名」双严格命中，否则不写文件并 toast 说明；三态文案 `detail.licenseSearch`/`licenseSearching`/`licenseSearchHint` | 源码契约 | P1 |
| D-016 | DET-13 在途作废 | 搜索进行中 | 立刻切到另一个族 | 在途请求作废、结果不写到新族上（`DetailPanel.tsx:1302-1317`） | 源码契约 | P1 |
| D-017 | DET-14 位置 | 选中库内字体 | 点「位置」 | `reveal_in_folder` 打开所在目录并选中该文件；系统字体虚拟目录退化为打开父目录（不报错） | 运行期人工 | P1 |
| D-018 | DET-15 全部导出 | 族在库子目录里 | 点「全部导出」 | 选路径后 `export_font_folder` 打包该字族**所在文件夹**（含许可证）；`detail.exportAll` + `hint.exportFace` | 运行期人工 | P0 |
| D-019 | DET-15 退化路径 | 族在库根或系统目录 | 点「全部导出」 | 退化为「只打包本字族」并 toast 说明（`src/lib/menus.tsx:35-83`），不打包整个库根 | 源码契约 | P1 |
| D-020 | DET-16 样式行 | 3 个字面 | 依次点 3 行 | 切换 `styleId`；大预览/字形图/特性芯片三处同时改为该字面；`aria-pressed` 同步；只选中一个 | 源码契约 | P0 |
| D-021 | DET-17 导出该字重 | — | 点某行的导出 | `export_font(src,dest)`；成功后有 toast；`detail.exportFace` | 源码契约 | P1 |
| D-022 | DET-18 字重菜单 | — | 点行尾 ⋯ / 键盘 `Enter` | 打开§4.3 字重菜单；`Enter`/`Space` 同效；`aria-label` 取 `menu.faceActions` | 源码契约 | P1 |
| D-023 | DET-19 冲突路径 | 该族有同名冲突文件 | 点冲突卡片里的路径 | `reveal_in_folder`；文案为文件基名 | 源码契约 | P1 |
| D-024 | DET-20 文件级启停 | 冲突区有 2 个文件 | 点其中一个开关 | `setFontFileActive(path,on)`（文件级，不是族级）；系统文件显示保护说明且开关禁用（`detail.active`/`detail.inactive`） | 源码契约 | P0 |
| D-025 | DET-21 冲突区移回收站 | 非系统文件 | 点该按钮 | `uninstall_font(path)`；`detail.conflictTrash`；系统文件不渲染该按钮 | 运行期人工 | P0 |
| D-026 | DET-22 字形格复制 | 有 cmap | 点某字符格 | 复制该字符；被点格显示 `glyph.copied`；`aria-label` 取 `glyph.copyAria`；首屏最多 **512** 格，字符集缓存上限 100（`DetailPanel.tsx:305-311`） | 运行期人工 | P1 |
| D-027 | DET-23 显示全部 | 总码位 >512 | 点「显示全部」 | 展开全部码位；按钮仅在 >512 时渲染（`glyph.showAll` / `hint.glyphMore`） | 源码契约 | P2 |
| D-028 | DET-24 版权原文 | 字体带 copyright | 看该段 | 纯展示不可点；键 `detail.copyright`；字体无该字段时整段不渲染 | 源码契约 | P2 |
| D-029 | DET-25 版权 4 选项 | — | 逐个点 4 个选项 | 4 个 `role="radio"`；`copyright.auto`/`free_commercial`/`free_personal`/`timelimitedChip`；**`paid` 不可新选**（`DetailPanel.tsx:412-418`）；选中即 `setCopyrightStatus` + `sync_family_copyright`；方向键组内 roving | 源码契约 | P0 |
| D-030 | DET-25 目录名同步 | 选「免费商用」 | 看字体目录名 | 库目录名同步改（`sync_family_copyright` 落盘后目录名带版权前缀）；刷新后仍一致 | 运行期人工 | P1 |
| D-031 | DET-26 到期日 | 选「限时」 | 设一个过去日期 | 显示 `copyright.expired`；日期控件文案 `copyright.expiryDate`；「永久」选项 `copyright.expiryForever` | 源码契约 | P1 |
| D-032 | DET-27 清除到期日 | 已有日期 | 点清除 | 日期清空并落盘；按钮仅在有日期时渲染（`copyright.clearExpiry`） | 源码契约 | P2 |
| D-033 | DET-28 许可证外链 | 有 `licenseUrl` | 点外链 | `open_url` 用系统浏览器打开；无 `licenseUrl` 时按钮不渲染（`license.openPage`） | 运行期人工 | P2 |
| D-034 | DET-29 展开全文 | 许可证文本 >180 字 | 点展开 → 再点收起 | 文案在 `license.more`/`license.less` 间切换；文本 ≤180 字时该按钮不渲染 | 源码契约 | P2 |
| D-035 | DET-30 加标签输入 | 已有 2 个标签 | 输入 `  Song  ` → `Enter` | 落库为 `song`（`trim().toLowerCase()`，`DetailPanel.tsx:772-779`）；调 `set_tags`；新 chip 出现 | 源码契约 | P0 |
| D-036 | DET-30 空输入禁用 | 输入框为空 | 看 ✓ 按钮 | `disabled` 为真；`tag.addAria` 为 aria-label；有内容后可点 | 源码契约 | P1 |
| D-037 | DET-31 移除 chip | 该族有 2 个标签，另一族共用其中 1 个 | 点某 chip 的 × | 只从**本族**移除，另一族仍保留该标签；`set_tags`；`tag.removeAria` | 源码契约 | P0 |
| D-038 | DET-31 chip 动画 | — | 增删标签 | chip **不加** `layout` 属性（会与 scale 入场互相干扰，`DetailPanel.tsx:800-808`） | 源码契约 | P2 |
| D-039 | DET-32 设到期日入口 | 手工标签 | 点日历按钮 | 展开日期行；自动标签不渲染该按钮（`canSetExpiry=false`，因为到期后会被推导回来） | 源码契约 | P1 |
| D-040 | DET-33 波及警告 | 标签被 ≥2 族共用且从未定过日期 | 点日历按钮 | 先弹「继续/取消」（`tag.expiryWarnOk`/`tag.expiryWarnCancel`）；继续→展开日期行；取消→收起；**每次点都问，不记忆**（`DetailPanel.tsx:840-853`） | 源码契约 | P1 |
| D-041 | DET-34 日期落盘 | 日期行已开 | 设日期 → 保存 | `setTagExpiry` + `set_prefs` 落盘；到期后由 `sweepExpiredTags` 从**所有**带该标签的族移除 | 纯逻辑单测 | P1 |
| D-042 | DET-35 挑标签入口 | 已有 3 个标签，本色用了 1 个 | 点「挑」 | 角标 = 还能加几个（`addable` 计数）；`tag.pickAria`/`tag.pickOpen` | 源码契约 | P1 |
| D-043 | DET-36 面板搜索 | 挑标签面板已开 | 输入过滤词 → `Enter` | 只留匹配候选；`Enter` 提交已勾项；`tag.pickSearch`；打开时面板自动滚到完整可见（`fitPicker`，`DetailPanel.tsx:671-702`） | 源码契约 | P1 |
| D-044 | DET-37 面板关闭 | 面板已开，勾了 2 项 | 点关闭 | 关闭**并清空勾选**（再开时无残留）；`tag.pickClose`；点外部/`Esc` 同效 | 源码契约 | P1 |
| D-045 | DET-38 已应用项 | 本色已有标签 `a` | 打开面板看 `a` | 列出且**显示勾 + 禁用**（不隐藏）；文案 `tag.pickApplied` | 源码契约 | P1 |
| D-046 | DET-38 空态两态 | 库有标签但本色无 / 搜索无匹配 | 看面板 | 两态文案 `tag.pickEmpty`（还没加过）与 `tag.pickNoMatch`（搜不到）不混用 | 源码契约 | P2 |
| D-047 | DET-39 添加按钮 | 勾了 1 项未应用的 | 点添加 | 批量 `setFamilyTags`；按钮 `disabled` 判据为「勾选数=0」——见 `X-023` 复核其宽严 | 源码契约 | P1 |
| D-048 | DET-40 自动标签否决 | 自动标签开关开且有建议 | 点某自动标签的 × | `denyAutoTag(family,tag)` 写 `set_prefs` 否决名单；该标签立刻消失且刷新后不再出现；`tag.rejectAuto` | 源码契约 | P1 |
| D-049 | DET-41 恢复否决 | 有被否决项 | 点恢复 | `clearAutoTagDenials(family)`；被否决的自动标签重新出现；`tag.restoreAuto` | 源码契约 | P2 |
| D-050 | DET-42 备注 | — | 输入文字 → 失焦 | 有变化才调 `set_note`；无变化不写盘（可用 IPC 调用次数验证）；`note.placeholder`/`note.aria` | 源码契约 | P1 |
| D-051 | DET-43 移到回收站 | 该族有非系统字面 | 点底部按钮 | `uninstall_fonts`；整族进回收站；`detail.moveToTrash` + `hint.uninstall`；全是系统字面时按钮不渲染 | 运行期人工 | P0 |
| D-052 | DET-05/07/09 状态隔离 | 族 A 调了轴、开了特性 | 切到族 B 再切回 A | 轴值与特性覆盖**不跨族残留**（不持久化）；族 A 回来后轴复位、特性回默认 | 源码契约 | P1 |
| D-053 | TAG-01 头部固定 | 标签面板 | 点击头部 / `Enter` / `Space` | 切换固定；只认手点图钉，选中标签不自动撑开（`TagDock.tsx:168-173`）；`tag.pinHint`/`tag.pinnedHint` | 源码契约 | P1 |
| D-054 | TAG-02 当前标签 × | 正在按标签筛 | 点 × | `setNav({kind:"library"})`；`tag.filterClear` | 源码契约 | P1 |
| D-055 | TAG-03 过滤框 | 标签总数 >8 | 看工具条 | 过滤框只在 `total>8` 时渲染；输入只留匹配行；聚焦期间临时钉住（`TagDock.tsx:119-127`） | 源码契约 | P1 |
| D-056 | TAG-04 固定 | — | 点固定 | 写 localStorage `zfm.tags.pinned`；`tag.pin`/`tag.pinned` 切换 | 源码契约 | P1 |
| D-057 | TAG-05 + 标签 | 无选中、详情也无选中 | 点「+标签」 | toast 提示需要先选字体（不打开空框）；有选中时对「选中集合」开批量打标签框；`tag.addAria` | 源码契约 | P1 |
| D-058 | TAG-06 标签行筛选 | 有手工标签 `a` | 点 `a` → 再点 `a` | 第一次按 `a` 筛选（`setNav({kind:"tag"})`）；再点取消回字体库；`role="option"` + `aria-selected` | 源码契约 | P0 |
| D-059 | TAG-06 键盘 | 焦点在标签行 | `Enter` / `Space` / `F2` | 前两个同点击；`F2` 打开编辑卡；自动标签行**不可** F2（`TagDock.tsx:389-394`） | 源码契约 | P1 |
| D-060 | TAG-07 ⋯ | 手工标签行 | 点 ⋯ | 打开编辑卡；`tag.moreAria`/`tag.edit` | 源码契约 | P1 |
| D-061 | TAG-08 右键 3–4 项 | 手工标签 / 自动标签 | 分别右键 | 手工：只看该标签（或清除筛选）+ 编辑标签 + 移除该标签；自动：无「编辑」项，危险项文案改 `tag.deny` | 源码契约 | P1 |
| D-062 | TAG-08 右键钉住 | 面板临时展开 | 在标签行右键 | 右键按下即钉住（`TagDock.tsx:396-406`），菜单出现时行不消失 | 源码契约 | P1 |
| D-063 | TAG-09 分组折叠 | 有 2 个标签分组 | 点分组标题 → 重启 | 折叠/展开；状态持久化 `zfm.tags.groups.closed`；计数不受折叠影响 | 源码契约 | P2 |
| D-064 | TAG-10/11 分组 ⋯ 与右键 | 有分组 | 点 ⋯ / 右键标题 | ⋯ 开分组编辑卡（`tag.groupEdit`）；右键 2 项：编辑分组 / 解散分组（`tag.groupDissolve`，`tag_group_delete`） | 源码契约 | P1 |
| D-065 | TAG-12 空白右键 | 面板空白处 | 右键 | 只有 1 项「新建标签分组…」（`tag.newGroup`，`TagDock.tsx:305-315`） | 源码契约 | P2 |
| D-066 | TAG-13 新建分组 | 新建态 | 输入 → `Enter` / `Esc` | `Enter` 调 `tag_group_new` 并出现分组；`Esc` 取消；`tag.newGroupPlaceholder` | 源码契约 | P1 |
| D-067 | TAG-14 自动标签区 | 自动标签开关开 | 点区标题 | 开合自动区；按命名空间分节；`tag.autoSection`/`tag.autoSectionHint` | 源码契约 | P2 |
| D-068 | TAG-15 自动标签行 | 有自动标签 | 点一下 / 右键 | 点=按该自动标签筛选；右键=「不再建议」（`set_prefs`）；自动标签**不落库**（`TagDock.tsx:224-250`） | 源码契约 | P1 |
| D-069 | TAG-16 编辑卡改名 | 编辑卡已开，目标名已存在 | 改成已存在的名字 → `Enter` | 撞名=**合并**（不报错、不产生两条）；`tag_rename`/`tag_group_rename`；改完卡片内部用 `current` 而非 `target.name`（`TagDock.tsx:717-726`） | 源码契约 | P1 |
| D-070 | TAG-17 颜色 | 编辑卡已开 | 点第 4 个色点 → 再点同一色点 | 第一次 `setTagColor`（`tag_set_color`）；再点同色=清除；10 个色点齐全；**只存语义色键不存色值**（`TagDock.tsx:32-48`） | 源码契约 | P1 |
| D-071 | TAG-18/19 归组 | 有 2 个分组 | 点「未分组」→ 点某分组 | `setTagGroup(current,null)` / `setTagGroup(current,group)`，`tag_set_group`；两态互斥（同组 `aria-checked` 唯一） | 源码契约 | P1 |
| D-072 | TAG-20 编辑卡新建分组 | 编辑卡已开 | 点新建 → 输入 → `Enter` | `setTagGroup(current,新名)` 并同时建组；标签行出现在新组下 | 源码契约 | P1 |
| D-073 | TAG-21 删除标签/解散分组 | 有标签被 3 族使用 | 点删除 | `purgeTag` 从**所有**字体移除该标签并关闭卡片；无二次确认（现状，见 `X-009`）；`tag.delete`/`tag.groupDissolve` | 运行期人工 | P0 |
| D-074 | TAG-22 完成 | 编辑卡已开 | 改色 → 点完成 | 改动**已即时生效**（无「保存」语义），卡片关闭；`tag.done` | 源码契约 | P1 |
| D-075 | 编辑卡外部关闭 | 编辑卡已开 | 点卡片外 / `Esc` | capture 阶段关闭；改动保留（即时生效）；焦点归还所在行 | 源码契约 | P2 |
| D-076 | CMP-01 关闭对比 | 对比面板已开 | 点关闭 / `Esc` / 点遮罩 | 三路都 `closeCompare()`；`Esc` 仅栈顶吃（`CompareOverlay.tsx:72-84`）；`compare.close` | 源码契约 | P1 |
| D-077 | CMP-02 移除列 | 对比 3 列 | 点某列移除 | 该列消失；剩 1 列时直接关面板；每列一个移除按钮（`compare.remove`） | 源码契约 | P1 |
| D-078 | CMP-03 列内容与上限 | 选了 6 个族 | 打开对比 | 列数最多 **4**（`openCompare` 内截断，`fontStore.ts:4542`）；列内容含 `detail.stylesCount` + 格式；三档字号 14/24/40px + `Aa` | 源码契约 | P1 |
| D-079 | 对比真机 | 4 个族 | 打开对比截图 | 4 列等宽不重叠；长族名不撑破；`Esc` 关闭后回原视图且选中保留 | 运行期人工 | P1 |
| D-080 | 评分纯逻辑 | — | `rating.ts` 参数化 | 1–5 合法、0 表示无评分、越界值被夹；收藏与评分两个字段互不覆盖（取消收藏清评分、清评分保留收藏） | 纯逻辑单测 | P0 |
| D-081 | 版权判定纯逻辑 | — | `copyrightBadgeModel` 参数化 | 手动设置优先于自动判定；`paid` 只读不写；`timelimited` 过期后徽标文案变 `copyright.expired` | 纯逻辑单测 | P1 |
| D-082 | 标签派生纯逻辑 | — | `derivedTags` / `isAutoTagId` / `tagLabels` 参数化 | 自动标签 id 带命名空间前缀；派生标签不落库；`tagLabel()` 与原始 id 的映射对 9 语言都返回非空 | 纯逻辑单测 | P1 |
| D-083 | 标签到期纯逻辑 | — | `parseTagExpiry` / `isTagExpired` / `sweepTagResult` 参数化 | 日期解析容错（空/非法→不设期限）；到期边界（当天 00:00）判定与运行时区一致；sweep 只返回应移除项不修改输入 | 纯逻辑单测 | P1 |
| D-084 | 详情面板真机 | 选中一个有 4 字面 + 变量轴 + 冲突的族 | 截图整栏并滚到底 | 12 段内容都在、无重叠、无横向滚动条；面板宽 348 时最窄控件不被裁 | 运行期人工 | P1 |

---

## 5. 批次 E — 设置面板全部元素 + 更新 + 插件中心 + API/MCP + 运行时（88 条）

范围：`SettingsOverlay.tsx`（SET-01…SET-78 逐个覆盖）、`UpdateSection.tsx`、`PluginCenterAutoUpdate.tsx`、`FrameGlowPicker.tsx`、`LanguageSelect.tsx`、`LabelResyncDialog.tsx`、`RuntimeManager.tsx`、API/MCP 开关与安全边界。
**本批另需跑 G1/G2/G3 + `G4 cargo check` + `G5 cargo test --lib`**（设置页涉及的 prefs/命令都在 Rust 侧有单测）。

| ID | 覆盖元素 | 前置条件 | 操作步骤 | 期望结果（可判定） | 判定方式 | 优先级 |
|---|---|---|---|---|---|---|
| E-001 | SET-01 遮罩关闭 | 设置已开 | 点遮罩空白处 | 关闭设置；面板内点击不冒泡关闭（面板根有 `stopPropagation`） | 源码契约 | P0 |
| E-002 | SET-02 Esc 栈顶 | 设置 + 背后有选择 | 按 `Esc` | 只关设置；用 `stopImmediatePropagation` 防同一次 Esc 清掉背后选择（`SettingsOverlay.tsx:705-721`） | 源码契约 | P0 |
| E-003 | SET-02 录制时 Esc | 正在录制速览快捷键 | 按 `Esc` | **不关设置**（交给录制监听当作「取消录制」） | 源码契约 | P1 |
| E-004 | SET-03 导航搜索 | 设置已开 | 输入 `去重` | 过滤左导航 + 二级命中行（扫已渲染 DOM 的 `.settings-label`）；`settings.searchPlaceholder` | 源码契约 | P1 |
| E-005 | SET-03 不做边打边跳 | — | 输入过程中看主区 | 主区**不自动跳页**（`SettingsOverlay.tsx:1037-1039` 注释所示行为），只有点二级命中才跳 | 源码契约 | P2 |
| E-006 | SET-03 中英双搜 | 界面语言=中文 | 输入 `dedupe` | 仍能命中（关键词表支持中英双搜，`SettingsOverlay.tsx:74-117`） | 源码契约 | P2 |
| E-007 | SET-04 清空搜索 | 有搜索词 | 点清空 | 清空并恢复完整导航；`settings.searchClear` | 源码契约 | P2 |
| E-008 | SET-05 六分区 | — | 依次点 6 个分区 | 6 项 `settings.navGeneral`/`library`/`navIntegrations`/`libraryData`/`appearance`/`navUpdate` 全在；切换分区**并清空搜索**；当前项 `aria-current="page"` | 源码契约 | P0 |
| E-009 | SET-06 二级命中跳转 | 搜索有命中 | 点某二级命中行 | 跳分区并滚动到该行 + **1.1s 高亮**（时长常量在 `SettingsOverlay.tsx:1164-1180` 段）；高亮结束后不影响正常样式 | 源码契约 | P2 |
| E-010 | SET-07 关闭按钮 | — | 点右上 × | 关闭设置；`settings.close` | 源码契约 | P0 |
| E-011 | SET-08 语言下拉 | 设置已开 | 点语言控件 → `↑↓`/`Home`/`End`/`Enter`/`Esc` | 组合框语义（`role="combobox"` + `aria-expanded`）；5 个键都可用；菜单 portal 到 body 并按空间上下翻转（`LanguageSelect.tsx:145-243`） | 源码契约 | P1 |
| E-012 | SET-08 热切换 | — | 选 `日本語` | 界面文案立刻切（不重启）；持久化（`set_prefs`）；切回后所有面板文案无残留英文 | 源码契约 | P0 |
| E-013 | SET-09 翻译指南 | — | 点该按钮 | `open_url` 指向本项目仓库的 `docs/TRANSLATING.md`（链接固定，`SettingsOverlay.tsx:34-42`）；`settings.translateGuide` | 运行期人工 | P2 |
| E-014 | SET-10 申请语言 | — | 点该按钮 | `open_url` 打开本项目 issue 新建页；`settings.requestLanguage` | 运行期人工 | P2 |
| E-015 | SET-11 关闭到托盘 | — | 开/关该开关 | `setCloseToTray` + `set_prefs`；开=关窗收托盘、关=关窗退出（与 A-017 联动） | 源码契约 | P0 |
| E-016 | SET-12 开机自启 | Windows | 开 → 关 | `ipc.setAutostart`；失败时**回填真实状态**并 toast（`SettingsOverlay.tsx:1262-1295`）；读写串行化 + 读取代次防旧值覆盖 | 运行期人工 | P0 |
| E-017 | SET-12 真机 | Windows | 开自启 → 查任务计划/注册表 → 关 | 系统侧真出现/消失；UI 与系统一致 | 运行期人工 | P1 |
| E-018 | SET-13 启动最小化 | — | 开该开关 → 重启 | 启动页交接后主窗**不 show**（`App.tsx:601`）；托盘图标存在；点托盘可唤出 | 源码契约 | P1 |
| E-019 | SET-14 启动恢复 | 上次启用了 2 族 | 开开关 → 重启 | 启动时 `set_fonts_active` 且 `record=false`（恢复不算用户意图，不续台账，PRD §6） | 源码契约 | P1 |
| E-020 | SET-15 录制快捷键 | — | 点录制 → 按 `Ctrl+Shift+F1` | 显示 `settings.quickbarHotkeyRecording` 文案；组合键被 `capture` 拦截不触发其它功能；松手后 `set_quickbar_hotkey` 落盘并生效 | 源码契约 | P0 |
| E-021 | SET-15 取消录制 | 录制中 | 按 `Esc` | 取消录制，快捷键不变 | 源码契约 | P1 |
| E-022 | SET-15 关面板退录制 | 录制中 | 点遮罩关设置 | 录制态退出（`SettingsOverlay.tsx:723-727`），下次进设置不残留「正在录制」 | 源码契约 | P1 |
| E-023 | SET-16 快捷键复位 | 快捷键非默认且未录制 | 点复位 | 恢复 `DEFAULT_HOTKEY`；按钮只在「非默认且未录制」时渲染；`settings.quickbarHotkeyReset` | 源码契约 | P2 |
| E-024 | SET-17 热键唤出范围 | — | 关掉该开关 → 在完整界面按热键 | 完整界面**不响应**热键（只在速览内展开/收起，`App.tsx:710`）；开关名 `settings.quickbarHotkeyOpens` | 源码契约 | P1 |
| E-025 | SET-18 监视文件夹 | — | 开/关 | `updateSettings({watchEnabled})` + `set_settings`；关掉后新落盘字体不再自动入库 | 源码契约 | P1 |
| E-026 | SET-19 导入后自动启用 | 导入 65 个 | 开该开关后导入 | >64 个**不自动启用**（`settings.autoActivate` 文案已说明）；≤64 个自动启用 | 源码契约 | P2 |
| E-027 | SET-20 移除监视目录 | 有 2 个额外目录 | 点 × | 只从 `extraDirs` 移除、**不删文件**；`settings.removeFolder` + `hint.removeFolder` | 运行期人工 | P0 |
| E-028 | SET-21 添加监视目录 | 扫描中 | 看按钮 | `disabled` 为真（扫描中禁用）；非扫描态选目录后追加；**重复目录静默忽略**（`SettingsOverlay.tsx:749-753`） | 源码契约 | P1 |
| E-029 | SET-22 默认库路径 | — | 点该按钮 | `open_folder`（**不是** `reveal_in_folder`，否则会落到桌面，`SettingsOverlay.tsx:428-433` 的 ipc 注释）；`settings.libraryDefault` | 运行期人工 | P1 |
| E-030 | SET-23 自定义文件夹 | — | 关该开关 | `setCustomDirEnabled`；关掉后整段加 `settings-dim`（视觉降级但不清数据） | 源码契约 | P1 |
| E-031 | SET-24 添加库 | 已有 3 个库 | 看按钮 | `disabled` 为真（上限 3，与后端 `MAX_LIBRARY_DIRS` 一致）；未满时选目录后追加并切到新库；`settings.libraryAddFolder` | 运行期人工 | P0 |
| E-032 | SET-25 库地址行改指 | 有 2 个库 | 点某行改指到另一库的目录 | 选到列表里已有的 → 直接切过去并 toast（不新增重复项）；`settings.libraryChangeHint` | 源码契约 | P1 |
| E-033 | SET-26 切换库 | 有 2 个库，当前是第 1 个 | 点第 2 个的切换 | `set_settings` + 重扫；非当前库按钮才可点（当前库不重复触发）；`settings.librarySwitch`/`librarySwitchHint` | 运行期人工 | P0 |
| E-034 | SET-27 打开库文件夹 | — | 点该按钮 | `open_folder(dir)`；`settings.libraryReveal` | 源码契约 | P2 |
| E-035 | SET-28 移除库 | 3 个库，移除当前库 | 点移除 | 只移除清单不删文件；**当前库被移除则顺延第一个**；`settings.libraryRemove` | 运行期人工 | P0 |
| E-036 | SET-29 本地 API 开关 | — | 开 | `api_set_enabled` 后**回读** `api_status`；成功 toast 带端口；文案 `settings.apiOn`/`apiOff`；默认关 | 运行期人工 | P0 |
| E-037 | SET-30 端口输入 | API 已开 | 清空 → `Enter` | 空值 = 自动（0）；`settings.apiPortAuto`；非法值 toast 并**回填**原值 | 源码契约 | P1 |
| E-038 | SET-30 端口被占用 | 端口被占 | 设该端口 | `api_set_port` 回退随机端口并显示 `settings.apiPortFallback` + 实际端口号（`SettingsOverlay.tsx:525-526`、`:1560-1564`） | 源码契约 | P1 |
| E-039 | SET-31 令牌掩码 | API 开且有令牌 | 看默认态 → 点显示 | 默认**掩码**（防录屏，`SettingsOverlay.tsx:394-395`）；点后明文，再点回掩码；`settings.apiReveal`/`apiHide` | 源码契约 | P1 |
| E-040 | SET-32 复制令牌 | 同上 | 点复制 | 剪贴板得到**真实令牌**（非掩码）+ toast；`settings.apiCopy` | 运行期人工 | P0 |
| E-041 | SET-33 重置令牌 | 有令牌 | 点重置 | `api_reset_token`；旧令牌立即失效（用旧令牌 curl 返回 401）；`settings.apiResetToken` | 运行期人工 | P0 |
| E-042 | SET-34 危险操作总闸 | API 开 | 开「允许危险操作」 | `api_set_dangerous`；`settings.apiDangerous`；与「谁可以做」是**两道闸（与关系）**：只开总闸但不在允许清单里的客户端仍被拒 | 源码契约 | P0 |
| E-043 | SET-35 危险客户端清单 | 危险操作开 + 装了 2 个插件 | 看清单 | 清单 = `api` + `mcp` + 每个插件名 + 已存在的具名客户端；勾/取消调 `api_set_dangerous_allow`；文案 `settings.apiDangerousAllow`/`apiClientApi`/`apiClientMcp` | 源码契约 | P1 |
| E-044 | SET-36 具名客户端 | 危险操作开 | 输入 `foo` → 提交；再输入 `api:foo` | 第一次被拒（不符合 `^(api 或 mcp):name$` 形式，toast `settings.apiClientAddBad`）；第二次加入清单并落盘；`api_set_dangerous_allow` | 源码契约 | P1 |
| E-045 | API 只监听本机 | API 已开 | 从同网段另一台机器访问端 | 连接被拒（只监听 `127.0.0.1`）；本机 curl 正常 | 运行期人工 | P0 |
| E-046 | MCP 端点 | API 已开 | 用 MCP 客户端连一次 | 握手成功、列举工具可用；未开 API 时连接被拒 | 运行期人工 | P1 |
| E-047 | SET-37 从 ZIP 安装插件 | 有插件 zip | 选 zip | `plugin_install_zip` → 刷 `plugins_list` → toast；**更新只覆盖代码，config/secret/state 保留**（可对比安装前后这三类文件） | 运行期人工 | P1 |
| E-048 | SET-38 重新扫描 | 无插件 | 点重新扫描 | 刷清单并提示「暂无插件」（必须有反馈，否则像没反应，`SettingsOverlay.tsx:645-652`） | 源码契约 | P2 |
| E-049 | SET-39 打开插件目录 | — | 点该按钮 | `plugins_open_dir`；`settings.pluginsOpenDir` | 运行期人工 | P2 |
| E-050 | SET-40 插件启停 | 2 个插件 | 关掉 1 个 | `plugin_set_enabled` → 刷清单 + toast；失败也 toast **且最终必刷清单**（不能停在中间态）；每插件一行一个开关 | 运行期人工 | P0 |
| E-051 | SET-41 插件行右键 | 插件声明了 `on:"plugin"` 菜单项 | 右键该行 | 打开插件菜单 = 插件声明的项 + 「打开插件文件夹」；`plugin_invoke(hook="context-menu")` 且 payload 带 `source:"plugin-row"`；`settings.pluginsRowHint` | 源码契约 | P1 |
| E-052 | SET-42 打开日志 | 某插件出错 | 点该按钮 | 仅出错时渲染；`log_file_path` → `open_file`；失败 toast；`settings.pluginsOpenLog` | 源码契约 | P2 |
| E-053 | SET-43 插件设置齿轮 | 插件声明了 settings 但未运行 | 看齿轮 | `disabled` 为真 + `settings.pluginsSettingsOff` 说明；运行中点击走 `plugin_invoke`；`settings.pluginsSettings` | 源码契约 | P1 |
| E-054 | SET-44 打开该插件文件夹 | — | 点该按钮 | `open_folder(p.dir)`；每行都有；`settings.pluginsOpenOne` | 运行期人工 | P2 |
| E-055 | SET-45 下载面板 | 未安装面板 | 点下载 → 观察进度 | `workshop_panel_download`；进度来自 `workshop:progress` 且**夹在 0–100**（`SettingsOverlay.tsx:1870-1884`）；下载中按钮禁用并显示 `...DownloadingShort` 文案 | 源码契约 | P1 |
| E-056 | SET-46 打开面板 | 已安装 | 点打开 | 与标题栏同一入口：只 `dispatch(OPEN_WORKSHOP_EVENT)`；`settings.pluginCenterOpen` | 源码契约 | P1 |
| E-057 | SET-47 卸载面板 | 已安装 | 下载中点卸载，再在空闲时点 | 下载中 `disabled`；空闲时 `workshop_panel_uninstall` + 公告侧栏刷新；`settings.pluginCenterUninstall` | 源码契约 | P1 |
| E-058 | SET-48 面板自动更新 | prefs 读成功 | 看默认值 → 关掉 | 默认**开**；关掉后 `setPrefs({pluginCenterAutoUpdate})` 且**一次请求都不发**；失败回滚；`settings.pluginCenterAutoUpdate` | 源码契约 | P1 |
| E-059 | SET-49/50 亲和 | 非 Linux | 开启用 → 开退出停用 | `updateSettings({affinityEnabled})` 后刷新连接状态；`affinityDeactivateOnQuit`；Linux 上这两项不渲染 | 源码契约 | P2 |
| E-060 | SET-51 连接状态行 | 非 Linux，自启亲和 | 看该行 10s | 每 2 秒轮询 `affinity_link`；文案 `settings.affinityConnection` + 在线/离线/已停用三态；独立子组件订阅（不引起整面板重渲染） | 源码契约 | P2 |
| E-061 | SET-52 在线字体开关 | 已开在线并浏览过 | 关掉 | `updateSettings({onlineFontsEnabled})`；清空在线缓存与在线详情；侧栏「在线」入口消失；此后**不发任何网络请求**；`settings.onlineEnable` | 运行期人工 | P0 |
| E-062 | SET-53 连字体导出勾选 | — | 勾上 | 写 localStorage `zfm.exportFonts`（本机习惯，不进 `state.json`）；勾上后显示「上次打包日期」`settings.lastPackAt` | 源码契约 | P1 |
| E-063 | SET-54 导出（两种包） | 勾/不勾「连字体」 | 各导出一次 | 勾了 → 打包 `.P-FontManager`（**先关设置**让进度条露出来）；没勾 → `.D-FontManager`；`export_library_pack`/`export_library_data` | 运行期人工 | P0 |
| E-064 | SET-54 分卷与时间戳 | 整包 >2GB | 导出整包 | 自动分卷；**只有整包才记**「上次导出时间」（纯数据包不记） | 源码契约 | P2 |
| E-065 | SET-55 导入内容嗅探 | 有 P/S/D/L/json 各一份 | 依次导入 | 按**内容**嗅探分发（后缀只作过滤器）；S/P 包先关设置露出进度条；`import_library_file` | 运行期人工 | P0 |
| E-066 | SET-56 去重预览 | 库里有 0 个重复 | 点预览 | `dedupe_font_library(dry=true)` 只统计；0 个时 info toast（附两类跳过原因）；`settings.dedupePreview` + `hint.dedupePreview` | 源码契约 | P1 |
| E-067 | SET-57 去重执行 | 有 N 个重复 | 点执行 | 真移动到 `_重复字体/`（**只移动不删除**）；成功后 `rescan()`；同名不同内容保留；`settings.dedupeRun` | 运行期人工 | P0 |
| E-068 | SET-58 去重还原 | 已去重过 | 先占用原位文件名 → 点还原 | `restore_deduped_fonts()` + 重扫；**原位被占用则跳过**该条（不覆盖）；`settings.dedupeRestore` | 运行期人工 | P1 |
| E-069 | SET-59 注册表预览 | 0 个 orphan | 点预览 | `registry_repair(dry=true)` 只读；0 个时 info「无需修复」；`settings.registryRepairPreview` | 源码契约 | P1 |
| E-070 | SET-60 注册表修复两步 | 有 orphan | 点一次 → 等 9s → 再点一次 | 第一次只「武装」（文案变 `registryRepairRunArmed` + 8s 自动复位 + toast 说明），**不写注册表**；第二次才写（先备份）；不复用 `DestructiveConfirmDialog`（该组件只认删除类 kind） | 运行期人工 | P0 |
| E-071 | SET-61 目录名重算入口 | 扫描中 | 看按钮 | `disabled` 为真；正常时打开对话框（默认**只预演**）；`settings.labelResyncOpen` | 源码契约 | P1 |
| E-072 | SET-62 主题 | — | 点 3 个选项 + 方向键 | `theme.light`/`dark`/`system` 单选；roving tabindex + 方向键（`SettingsOverlay.tsx:200-213`）；`setThemePref` 落盘并立即生效 | 源码契约 | P0 |
| E-073 | SET-63 主窗边框色 | — | 点 5 档，其中选「无边框」 | `settings.glowAccent/glowInk/glowPaper/glowGray/glowNone`；5 档互斥；「无边框」= `--frame-border-w-main: 0px`（宽度归零，**不是透明色**，DWM 会把透明填白） | 源码契约 | P1 |
| E-074 | SET-64 速览边框色 | — | 只改速览边框 | 只写 `--frame-border-quick`，主窗边框不变（两边分开记） | 源码契约 | P1 |
| E-075 | SET-65 动效偏好 | — | 选「减少动效」 | `setMotionPref`；`MotionConfig` 变 `reducedMotion="always"` 且 4 处显式接管生效（与 A-025/A-026 同一条链路） | 源码契约 | P0 |
| E-076 | SET-66 减少透明度 | — | 开 | `setTransparencyPref("reduced")`；玻璃面板改实心（背景变量切换，非 `backdrop-filter` 残留） | 源码契约 | P2 |
| E-077 | SET-67 界面缩放 | 100% | 依次选 6 档 + 自动档 | `setUiScale(step)` → `set_ui_scale`；6 档齐全；自动档显示**当前实际百分比**（`settings.uiScaleAutoSub`） | 运行期人工 | P0 |
| E-078 | SET-67 真机缩放 | — | 选 150% | 控件与文字整体放大、不出现半像素模糊；速览窗口逻辑宽仍 472（`QUICKBAR_WIDTH * 1.5` 物理像素） | 运行期人工 | P1 |
| E-079 | SET-68 音效 | — | 选 3 档并触发复制 | `sound.off`/`subtle`/`on` 三档；`subtle` 只在关键动作发声；`setSoundPref` + `play_sound` | 源码契约 | P2 |
| E-080 | SET-69 自动标签开关 | 已有自动标签 | 关掉 | `setAutoTagEnabled` + `set_prefs`；统计文案 `settings.autoTagStats` 显示「N 个自动标签覆盖 M 族」；关掉后详情页自动标签区消失、`sweepExpiredTags` 不再派生 | 源码契约 | P1 |
| E-081 | SET-70 更新自动检查 | — | 关掉 | `setPrefs({updateCheck:false})`；关掉后**连版本号都不查**（可核对启动期无 `check_update` 调用） | 源码契约 | P1 |
| E-082 | SET-71 立即检查 | 断网 | 点检查 | 检查中/下载中按钮禁用 + 文案 `updateChecking`；失败 toast（手点失败必须可见）；`check_update(force)` | 源码契约 | P1 |
| E-083 | SET-72 双态安装 | 有新版可自动装 / 不可自动装 | 分别点 | 可自动装 → `update_download` + 校验 + 静默 `update_install`；不可 → `open_url` 发布页；文案 `settings.updateInstallNow`/`updateDownload`；下载中整块隐藏；**一次性锁**防连点下两份（`UpdateSection.tsx:31-53` 6 条硬边界） | 源码契约 | P0 |
| E-084 | SET-73 跳过此版本 | 有新版且未跳过 | 点跳过 | `setPrefs({updateSkipped: latest})`；文案在 `settings.updateSkip`/`updateSkipped` 间切换；下次检查同版本不再提示（依赖后端 `skipped` 字段，见 `X-022`） | 源码契约 | P2 |
| E-085 | SET-74 版本行 + SET-75/76 底栏 | — | 看底栏并点两个按钮 | 版本行 `settings.updateCurrent` 纯展示；「重播导览」=关设置 + `startTour()`；「完成」=关设置；**全面板无「保存/应用」按钮**（`SettingsOverlay.tsx:1121-1123`、`:2298-2305`） | 源码契约 | P1 |
| E-086 | SET-77/78 目录名重算对话框 | 有可改项 | 点关闭 / 点重命名 | 执行中关闭按钮禁用；重命名 `resync_library_labels(false)` 成功后关窗并重扫；**有失败项则留在面板并 toast 部分成功**；`labelResync.close`/`apply` | 源码契约 | P1 |
| E-087 | 运行时管理 | 打开运行时面板 | 点删除运行时 | 走 `RuntimeManager`；当前用 `window.confirm`/`window.alert`（`RuntimeManager.tsx:98-108`）——真机确认是否恒返回 false（见 `X-008`）；`runtime_delete`/`runtime_download`/`runtimes_status` 名正确 | 运行期人工 | P1 |
| E-088 | 设置门禁 | — | 跑门禁并贴输出 | `G1 pnpm i18n:check` = `OK` + 8 语言 `complete`；`G2 pnpm build` 出现 `✓ built in`；`G3 pnpm test` `fail 0` 且测试数不低于 529；`G4 cargo check --locked --all-targets` `Finished`；`G5 cargo test --lib` 全绿 | 门禁 | P0 |

---

## 6. 批次 F — 回收站 + 分组/快照 + 批量选择条 + 对话框 + 导入导出 + 拖放 + 文件关联（64 条）

范围：`TrashView.tsx`、`SelectionBar.tsx`、`DropZone.tsx`、`DuplicateDialog`/`TrashConfirmDialog`/`ResumeBatchDialog`/`DestructiveConfirmDialog`/`BulkTagPrompt`、`ApplyProgress`/`PackProgress`/`PluginProgress`/`LoadProgress`（底部状态条）、`FontList`/`Sidebar` 的容器右键菜单（§4.4/§4.5/§4.9）、右键菜单公共行为（§4.11）、导入导出与单实例文件关联。

| ID | 覆盖元素 | 前置条件 | 操作步骤 | 期望结果（可判定） | 判定方式 | 优先级 |
|---|---|---|---|---|---|---|
| F-001 | SEL-01 出现条件 | 已选 2 族 | 看底栏 | 选择条出现；已选 <2 且非挑字模式时不出现；**对比打开时隐藏**；`aria-label` 取 `sel.aria` | 源码契约 | P1 |
| F-002 | SEL-02 对比按钮 | 挑字模式，已选 1 族 | 看按钮 → 选够 2 族再看 | 不足 2 项 `disabled`；够了可点并 `openCompare`；挑字模式且够了有呼吸强调动画（`SelectionBar.tsx:49-65`）；带 `kbd C` 键帽；文案 `compare.buttonCount`/`compare.button` | 源码契约 | P0 |
| F-003 | SEL-03 关闭清空 | 挑字模式已选 3 族 | 点关闭 | 退出挑字模式 + `select(null)`；文案 `sel.cancelCompare`/`sel.clear` 两态 | 源码契约 | P1 |
| F-004 | SEL-04 提示四态 | 0/1/2 族、分组视图右键 | 看提示文案 | 四态分别取 `sel.pickHint`（挑字模式）/`sel.pickMore`（还差几个）/`sel.ready`（够了）/`sel.rightClick`（右键入口）；纯展示不可点 | 源码契约 | P2 |
| F-005 | TRS-01 清空回收站 | 回收站有 3 条 | 点「清空回收站」 | 直接 `empty_trash` **无二次确认**（现状，见 `X-002`）；清空后显示空态 | 源码契约 | P0 |
| F-006 | TRS-02 还原 | 回收站有 1 条 | 点还原 | `restore_from_trash(entry.id)`；条目消失、字体回库并可被扫描到；`trash.restore` + `hint.trashRestore` | 运行期人工 | P0 |
| F-007 | TRS-03 永久删除 | 回收站有 1 条 | 点删除 | `delete_trash_entry(entry.id)` **无二次确认**（现状，见 `X-002`）；文件从磁盘消失 | 运行期人工 | P0 |
| F-008 | TRS-04 条目右键 | 回收站有 1 条 | 右键条目 | 2 项：还原 / 永久删除（`trash.restore` + `trash.deletePermanently`，`TrashView.tsx:56-66`） | 源码契约 | P1 |
| F-009 | TRS-05 空态 | 回收站为空 | 看主区 | `trash.emptyTitle` + `trash.emptyBody` 纯展示；没有「清空」按钮 | 源码契约 | P2 |
| F-010 | 回收站视图边界 | 在回收站 | 按 `Space` / `Delete` / `Ctrl+A` | 一律**不碰字库**（`familyNav()` 为假，`App.tsx:250-252`）；不出现「已启用/已停用」等对字库有副作用的动作 | 源码契约 | P0 |
| F-011 | DLG-01 重复报告关闭 | 导入产生重复 | 等 6.5s / 点遮罩 / 把焦点移进控件再等 | 6.5s 自动关闭；点遮罩关闭；**焦点进入控件后倒计时暂停**（`DuplicateDialog.tsx:23-34`、`:70-76`） | 源码契约 | P1 |
| F-012 | DLG-02 Esc | 报告打开 | 按 `Esc` | 栈顶才关；不误关背后弹层 | 源码契约 | P2 |
| F-013 | DLG-03 批量移回收站取消 | 已选 30 族按 `Delete` 触发确认 | 点取消 | `cancelTrash()`；一个字都没动（选中仍在） | 源码契约 | P0 |
| F-014 | DLG-04 确认 | 同上 | 点确认 | `confirmTrash()` 一次 IPC 批量（`uninstall_fonts` 一次调用，不是 N 次）；点后按钮锁定防连点（`TrashConfirmDialog.tsx:30-31`）；文案 `trashConfirm.confirm`/`working` | 运行期人工 | P0 |
| F-015 | DLG-05 放弃续做 | 启动时有断点 | 点放弃 | `dismissPendingResume()` 清断点；`batch_checkpoint` 相关文件被清；`resumeBatch.discard` | 源码契约 | P1 |
| F-016 | DLG-06 继续续做 | 同上 | 点继续 | `resumePendingBatch(cp)` 只跑剩余清单（已完成的批次不重做）；**绝不自动动注册表**（必须用户点）；`resumeBatch.continue` | 运行期人工 | P0 |
| F-017 | DLG-07 破坏性取消 | 删非空分组触发确认 | 点取消 | `cancelPendingDestructive()`；分组仍在 | 源码契约 | P0 |
| F-018 | DLG-08 破坏性确认 | 删分组 / 清快照各一次 | 点确认 | 双态文案 `confirmDestructive.delete`（删分组）/`confirmDestructive.clear`（清快照）；只清元数据、**不动字体文件**；IPC 分别 `delete_collection`/`save_snapshot` | 源码契约 | P0 |
| F-019 | DLG-09 批量打标签输入 | 已选 3 族 | 打开框 → 输入 → `Enter`；再 `Esc` | `Enter` 提交 `set_tags`；`Esc` 关闭；输入框内 `Esc` 只关框不取消选中；`bulk.placeholder`/`bulk.tagNameAria` | 源码契约 | P1 |
| F-020 | DLG-10 候选标签 | 库里有 5 个手工标签 + 若干自动标签 | 看候选 | 最多 24 项且**只取手工标签**（自动标签挂不上去）；点一下直接套用并关框；`bulk.candidatesAria` | 源码契约 | P1 |
| F-021 | DLG-11 套用 | 输入非空 | 点套用 | `applyTagToFamilies(tag,families)`；三个族都获得该标签；输入为空时按钮禁用；`bulk.apply` | 源码契约 | P0 |
| F-022 | DLG-12 关闭 | 框已开 | 点关闭 / 点遮罩 | 两路都关；`bulk.cancel` | 源码契约 | P2 |
| F-023 | DND-01 拖入显示 | 完整界面 | 从资源管理器拖 2 个字体文件进窗口 | 出现左右两块选择面板；`drop.sub` 为副标题；**速览界面不接拖放**（`QuickBar.tsx:591-598` 挂空监听吃掉事件，`DropZone.tsx:66-69` 再判一次） | 源码契约 | P1 |
| F-024 | DND-02 左半加入字库 | 拖拽中 | 指针停在左半 → 松手 | `installPaths(paths,"link")`（只登记路径、不复制）；源文件仍在原处；`drop.linkTitle`/`drop.linkSub` | 运行期人工 | P0 |
| F-025 | DND-03 右半复制 | 拖拽中 | 指针停在右半 → 松手 | `installPaths(paths,"move")`（删原件）；跨盘时降级为「复制 + 原件进回收站」；`drop.moveTitle`/`drop.moveTitleDefault`/`drop.moveSub`；目标路径随 `libraryDirEnabled` 变化 | 运行期人工 | P0 |
| F-026 | DND-04 zip 分流 | 有字体 zip + 插件 zip 各一 | 分别拖入 | 先 `plugin_probe_zip`：插件包 → `plugin_install_zip`（toast `toast.pluginZipInstalled`）；非插件 → 当字体包 `install_fonts`；失败 toast `toast.pluginZipFailed`；**混多字族的包整包拒绝**并提示 | 运行期人工 | P1 |
| F-027 | DND-05 安装进度条 | 拖入 50 个字体 | 看浮条 | `install:progress` 驱动；每批结束 **900ms** 后自动消失；新进度会**取消上一批的收尾定时器**（`DropZone.tsx:22-34`）；`drop.installing` | 源码契约 | P1 |
| F-028 | BAR-01 读库进度 | 冷启动 | 看底栏 | 读库中或刚完成 320ms 内显示；闸门避免快扫闪一下（`LoadProgress.tsx:104-107`）；悬停给 `hint.loadProgress` 解释口径 | 源码契约 | P1 |
| F-029 | BAR-02 读库降级重试 | `phase=error` 且已有种子 | 点重试 | `rescan()`；**不清空现有列表**（ADR-07）；`load.retry` | 运行期人工 | P0 |
| F-030 | BAR-03 应用进度取消 | 应用快照进行中 | 点取消 | `cancelApply()`：已完成批次保留，未做的跳退原值；**撤销过程本身不再给取消**（`ApplyProgress.tsx:69`）；`snap.cancel`/`snap.cancelTip` | 运行期人工 | P0 |
| F-031 | BAR-04 撤销取消结果 | 出现取消通知 | 点撤销 | `undoLastApply()` + `set_fonts_active`；常驻条（不是 6s toast，眼睛在列表上也来得及点）；`snap.cancelUndo`/`snap.cancelUndoTip` | 源码契约 | P1 |
| F-032 | BAR-05 关闭通知 | 同上 | 点关闭 | `dismissApplyNotice()`；通知消失且不再回来；`snap.noticeClose` | 源码契约 | P2 |
| F-033 | BAR-06 打包取消 | 整包导出中 | 点取消 | `cancel_export_pack()`（只置标志，清理在后端循环里做）；**仅导出**有取消，导入不支持中途停止；`pack.cancel`/`pack.cancelHint` | 源码契约 | P1 |
| F-034 | BAR-07 插件进度 | 装卸插件中 | 看底栏 | 由 `plugin:*` 事件驱动；纯展示不可点 | 源码契约 | P2 |
| F-035 | §4.4 分组右键 7 项 | 有 1 个非空分组 | 右键分组行 | 7 项且顺序 = 重命名/切换到此分组/合并到当前启用/新建快照/快照 ▸/导出字体清单/删除分组（`Sidebar.tsx:479-538`） | 源码契约 | P1 |
| F-036 | §4.4 跑批中禁用 | 应用快照进行中 | 右键分组行 | 「切换到此分组」「合并到当前启用」为 `disabled`；其余仍可用 | 源码契约 | P1 |
| F-037 | §4.4 快照子菜单 | 无快照 | 右键分组 → 快照 ▸ | 显示**禁用的**「暂无快照」占位，不是空子菜单 | 源码契约 | P2 |
| F-038 | §4.5 快照右键 6 项 | 有快照 | 右键快照行 | 6 项顺序 = 切换/合并/重命名/导出/清除所有字体/删除快照 | 源码契约 | P1 |
| F-039 | §4.1 字族菜单 17 项 | 选中一个库内族 | 右键卡片 | 17 项齐全且顺序固定（`menus.tsx:515-786`）；条件项（启用至关闭/应用×3/复制本地化名/移出容器/插件）按条件出现 | 源码契约 | P0 |
| F-040 | §4.1 系统族差异 | 系统字体 | 右键 | **不出现**「移到回收站」「启用至关闭」；「启用/停用」禁用；`menu.moveToTrash` 不渲染 | 源码契约 | P1 |
| F-041 | §4.1 容器子菜单勾选 | 族在分组 A、快照 S | 打开 分组 ▸ / 快照 ▸ | 分组 A 显示 ✓、其它空；快照 S 显示 ✓（整族全在才勾）；点击切换后 ✓ 立即变 | 源码契约 | P1 |
| F-042 | §4.1 插件子菜单 | 2 个插件各声明 1 项 | 打开 插件 ▸ | 每插件一项；**多插件时加插件名灰标题**；多插件时 payload 正常（`plugin_invoke` hook=`context-menu`） | 源码契约 | P2 |
| F-043 | §4.2 批量菜单 10 项 | 已选 3 族 | 右键卡片 | 顺序 = 灰标题「已选 3 个」/对比 N 个/启用 N 个/停用 N 个/分组 ▸/快照 ▸/标签 ▸/导出 N 个/导出字体清单/（容器内才有）移出 N 个/将 N 个移到回收站；对比项 <2 时禁用；文案键均带 `Count` 变体 | 源码契约 | P0 |
| F-044 | §4.2 批量危险项 | 已选 30 族 | 点「将 N 个移到回收站」 | 走 `requestTrash` → 超阈值先弹确认（不是直接执行） | 源码契约 | P0 |
| F-045 | §4.3 字重菜单 8 项 | 展开字重行 | 右键字重 | 灰标题（字体全名）+ 启用/停用该字重 / 分组 ▸ / 快照 ▸ / 应用×3 / 复制字体名 / 复制 PostScript 名 / 复制文件路径 / 在文件管理器中显示 | 源码契约 | P1 |
| F-046 | §4.3 缺 PostScript 名 | 字面无 PostScript 名 | 打开字重菜单 | 「应用」项**不禁用**（2.5.4 起后端可用族名兜底）；真失败时后端回 `font-not-found` 并 toast 解释（`menus.tsx:469-475`） | 源码契约 | P1 |
| F-047 | §4.11 Esc 两段 | 菜单搜索态且有关键词 | 按 `Esc` 两次 | 第一次只清搜索词（菜单仍在）、第二次才关；必须在 **capture** 阶段压住 App 的全局 Esc（`ContextMenu.tsx:670-693`） | 源码契约 | P1 |
| F-048 | §4.11 滚轮规则 | 菜单打开 | 在菜单外滚 → 在菜单内滚到底 | 菜单外滚 → 关闭；菜单内命中列表可滚，滚到底也**不关** | 源码契约 | P2 |
| F-049 | §4.11 关闭与焦点 | 菜单打开 | 点遮罩 / 窗口 resize / 关闭后继续按 `Tab` | 遮罩透明但拦截点击并关闭；resize 关闭；关闭后焦点**归还触发元素**（不掉回 body，`ContextMenu.tsx:82-95`） | 源码契约 | P1 |
| F-050 | §4.11 退出动画守卫 | 菜单刚开始退出 | 120ms 内按 `Delete` | 退出动画期间仍算「开着」，`Delete` 不穿透打到背后卡片（`ContextMenu.tsx:44-63`、`:99-102`） | 源码契约 | P0 |
| F-051 | §4.11 子菜单几何 | 窗口很窄 | 打开二级子菜单 | 优先压窄右侧子面板、**不翻到左侧**盖住父菜单（`ContextMenu.tsx:186-205`）；hover/点击/`→` 展开、`←` 收起 | 源码契约 | P2 |
| F-052 | 菜单打字即搜 | 菜单打开 | 按 `a`、`b`；再按 `Tab` | 进入菜单内「打字即搜」；`Tab` 切换搜索范围（已启用 ↔ 全部）；**输入法合成中不劫持**（`ContextMenu.tsx:522-531`、`:538-546`） | 源码契约 | P2 |
| F-053 | §4.6/4.7/4.8/4.9 菜单项数 | — | 四个菜单各右键一次 | 标签行 3 项（自动标签无「编辑」）/标签分组 2 项/面板空白 1 项/回收站条目 2 项；键名与清单 §4.6–4.9 完全一致 | 源码契约 | P1 |
| F-054 | 导出包命名与目录 | — | 分别执行 4 种导出 | 族导出 `.zip`、整包 `.P-FontManager`、数据 `.D-FontManager`、快照 `.S-FontManager`、清单 `.md`；后缀与实际内容类型一致（`export_font_folder`/`export_font`/`export_library_pack`/`export_library_data`/`exportFontList`） | 运行期人工 | P1 |
| F-055 | 导入按内容嗅探 | 把 `.P-FontManager` 改名成 `.zip` | 导入改名的文件 | 仍按**内容**识别为整包并正确导入（后缀只作过滤器） | 运行期人工 | P1 |
| F-056 | 文件关联双击 | 已关联 `.S-FontManager` | 关掉应用 → 双击一个 `.S` 包 | 启动应用并自动导入该包（`app://open-file` + `take_pending_open_file`）；导入完不弹「选择文件」框 | 运行期人工 | P1 |
| F-057 | 单实例·二次启动 | 应用已开且在速览 | 再点桌面图标 | 走 `app://activate`：还原速览 → unminimize → show → focus（`App.tsx:611-635`）；不出现第二个窗口/进程 | 运行期人工 | P0 |
| F-058 | 快照创建与应用 | 库里有 8 族启用了 3 族 | 新建快照 → 全启用 → 切回该快照 | 快照只记启用集；应用后启用态 = 快照（`applySnapshot("switch")`）；进度条走完；结果与快照内容逐族一致 | 运行期人工 | P0 |
| F-059 | 快照合并与撤销 | 有快照 S | 应用 S（合并）→ 撤销 | 合并 = 原启用 ∪ S；撤销回到应用前状态（`undoLastApply`）；两向都写 `set_fonts_active` | 纯逻辑单测 | P0 |
| F-060 | 快照上限与命名 | 已有 5 个快照 | 再新建 / 新建同名 | 超上限 toast；同名按实现合并或拒绝（以源码为准），不产生两条同名快照 | 源码契约 | P1 |
| F-061 | 分组导出清单 | 非空分组 | 右键 → 导出字体清单 | 生成 `.md`，内容含成员族名/样式数/格式；空分组时该项禁用 | 源码契约 | P2 |
| F-062 | 容器 IPC 名核对 | — | 读 `src/lib/ipc.ts:653-664` | 分组 4 个（`get_collections`/`set_collection`/`delete_collection`/`rename_collection`）+ 快照 4 个（`get_snapshots`/`save_snapshot`/`delete_snapshot`/`rename_snapshot`）名与后端一致，`G4` 编译通过 | 门禁 | P1 |
| F-063 | 应用台账纯逻辑 | — | `applyPlan`/`applyActive` 参数化 | 计划 = 目标集与当前集的差集；`record=false`（启动恢复）不写台账；跑批中断后断点内容 = 剩余清单 | 纯逻辑单测 | P0 |
| F-064 | 容器移出纯逻辑 | — | `containerRemove`/`collectionScope`/`familyMembership` 参数化 | 从分组/快照移出只影响成员关系，不动启用态；视图内 `Delete` 语义 = 移出成员（不是删字体） | 纯逻辑单测 | P0 |

---

## 7. 批次 G — 在线字体 + 托盘 + 全局热键 + i18n 九语言 + 命令面板 + 快捷键面板 + 导览（68 条）

范围：`OnlineView.tsx`（19 个元素）、`src/tray.ts` + 原生托盘菜单（8）、`SYS-01/02/06/07/08/09/10`、i18n 九语言（G1 门禁 + 键引用核对）、`CommandPalette.tsx`（13）、`ShortcutsOverlay.tsx`（4）、`Onboarding.tsx`（18 步 / 8 个元素）。

| ID | 覆盖元素 | 前置条件 | 操作步骤 | 期望结果（可判定） | 判定方式 | 优先级 |
|---|---|---|---|---|---|---|
| G-001 | ONL-01 未开启引导 | `onlineFontsEnabled=false` | 点「打开设置」 | `setSettingsOpen(true)`；引导页写明「联网前不联系任何服务器」；`online.openSettings` | 源码契约 | P1 |
| G-002 | ONL-02 报错重试 | 断网 | 点重试 | `loadOnlineCatalogue(true)` + `online_catalogue`；加载中按钮禁用；`online.retry` | 源码契约 | P1 |
| G-003 | ONL-03 搜索防抖 | — | 快速输入 4 字符 | `onlineQuery` 写入口按 300ms 防抖；输入框跟手；`online.searchPlaceholder` | 源码契约 | P1 |
| G-004 | ONL-04 清空 | 有输入 | 点清空 | 清空查询；按钮仅在 `onlineQuery.length>0` 时渲染；`top.searchClear` | 源码契约 | P2 |
| G-005 | ONL-05 分类 chips | — | 点 `serif` → 再点 `serif` | 单选切换（再点取消回全量）；6 项 `online.cat.*`（sans-serif/serif/display/handwriting/monospace/icons）齐全；选中项 `aria-pressed="true"` | 源码契约 | P1 |
| G-006 | ONL-06 许可证 chips | — | 点 OFL | 3 项（OFL/Apache/UFL）；单选；`online.licences` 为组标题 | 源码契约 | P1 |
| G-007 | ONL-07 变量字体 | — | 开 | `setOnlineVariableOnly`；只列含变量轴的族；`online.variableOnly` | 源码契约 | P2 |
| G-008 | ONL-08 刷新目录 | 加载中 | 看按钮；加载完再点 | 加载中 `disabled`；点击强制刷新（`loadOnlineCatalogue(true)`）；`online.refresh` | 源码契约 | P1 |
| G-009 | ONL-09 来源 chips | 目录含 2 个来源 | 点其中一个 | 每来源一个 chip，文案含主机名；只显示「该来源存在族」的来源；选/取消筛选生效 | 源码契约 | P2 |
| G-010 | ONL-10 来源打开 | — | 点链接 | `open_url` 用系统浏览器打开；`online.sourcesOpen` | 运行期人工 | P2 |
| G-011 | ONL-11 子集 chips | 来源支持子集 | 点 `latin` | 按 unicode-range 子集筛选；无子集支持时不渲染该组；`online.subsetsLabel` | 源码契约 | P2 |
| G-012 | ONL-12 卡片键盘 | 有卡片 | `Enter` / `Space` 两次 | 两者都打开详情；`Space` 自行消费防冒泡成「启停选中字体」（`OnlineView.tsx:631-639`）；卡片可 Tab 到 | 源码契约 | P1 |
| G-013 | ONL-13 超限提示 | 命中 >400 | 看页面 | 显示 `online.narrowDown` + 剩余数量；纯展示不可点 | 源码契约 | P2 |
| G-014 | ONL-12 渲染上限 | 命中 900 | 数已渲染卡片 | 最多渲染 **400** 张（`OnlineView.tsx:442-451`）；滚动不追加（与完整界面虚拟滚动不同） | 源码契约 | P2 |
| G-015 | ONL-14 关闭详情 | 详情已开 / 下载中 | 点关闭；再在下载中试 `Esc` 与点遮罩 | 非下载中：关闭、`Esc`（栈顶）关闭、点遮罩关闭；**下载中**：按钮禁用、点遮罩不关、`Esc` 不关（`OnlineView.tsx:97-112`） | 源码契约 | P0 |
| G-016 | ONL-15 许可证全文 | 有 licenseUrl | 点该按钮 | `open_url` 打开许可证页；`online.fullText` | 运行期人工 | P2 |
| G-017 | ONL-16 三态文案 | 覆盖状态 = missing / partial / licenseOnly | 看按钮文案 | 三态分别取 `online.addToLibrary`/`online.fillMissing`/`online.fillLicense`；下载中显示 `online.downloading` + `online.downloadingProgress` 百分比 | 源码契约 | P0 |
| G-018 | ONL-16 增量下载 | 已装 2/4 个字重 | 点加入字库 | `online_download` 只下缺的 2 个；`install_online_family` 只写缺的文件；已有的不重下 | 源码契约 | P0 |
| G-019 | ONL-16 只缺许可证 | 字重全齐、许可证缺 | 点按钮 | 只下载许可证、**不下载字体文件**（可核对 `online_download` 参数） | 源码契约 | P1 |
| G-020 | ONL-17 两步重新下载 | 有本地副本 | 点一次 → 等 5s → 再点一次 | 第一次只「武装」（文案 `online.confirmRedownload`，4s 自动复位）；第二次`uninstall_fonts` + `online_download`；`online.redownloadHint` | 源码契约 | P1 |
| G-021 | ONL-18/19 展示项 | 全部齐全不可移除 / 有自渲染失败族 | 看页面 | `online.systemLocked` 纯展示；`online.selfFontFailed` 显示失败族数量（回退界面字体但不静默） | 源码契约 | P2 |
| G-022 | 在线覆盖纯逻辑 | — | `onlineCoverage`/`onlineFamilyFont`/`onlineSources` 参数化 | 覆盖状态机（missing/partial/licenseOnly/complete）四态判定正确；缺文件清单不含已有文件；来源筛选与子集筛选为「与」 | 纯逻辑单测 | P1 |
| G-023 | TRAY-01 菜单顺序 | 托盘图标可见 | 点击托盘图标 | 顺序固定：打开主界面 → 插件中心 → 设置 → 切换字体库 ▸ → 切换语言 ▸ → 检查更新 → 分隔线 → 退出（`tray.ts:412-420`）；每次显示重建菜单（语言/库变化即时反映） | 源码契约 | P1 |
| G-024 | TRAY-02 插件中心项 | 已装面板 | 点该项 | `tray_open_main` target=`pluginCenter` → 前端 dispatch 开面板；**未装面板时前端 toast 报错**而不是静默（`App.tsx:769-773`） | 源码契约 | P1 |
| G-025 | TRAY-03 设置项 | 当前在速览 | 点该项 | `tray_open_main` target=`settings`；**先还原完整界面**（`App.tsx:763-768`）再开设置 | 源码契约 | P1 |
| G-026 | TRAY-04 切换字体库 | 只有 1 个库 / 有 3 个库 | 看菜单 | 单库时二级菜单**不渲染**；多库时每库一行且当前库带 ✓；点击 `tray_switch_library` → 写盘 + `tray://library-changed` → 前端重拉设置并 `rescan` | 源码契约 | P1 |
| G-027 | TRAY-05 切换语言 | — | 打开二级菜单并选一个 | 9 语言 + system 全在；点击 `tray_set_locale` → 前端热切；语言白名单与前端 `LOCALES` 一致（后端 `lib.rs:4492` 有单测） | 门禁 | P1 |
| G-028 | TRAY-06 检查更新 | 有新版 | 点「检查更新」 | 只读版本号（`check_update(force=true)`），**绝不触发下载**（`tray.ts:22` 文件头约束）；结果**就地改这一行文字**（`updateChecking`/`updateUpToDate`/`updateFound`/`updateFailed`） | 源码契约 | P1 |
| G-029 | TRAY-07 退出 | — | 点「Quit」 | `tray_quit`；进程退出（不受 `closeToTray` 影响） | 运行期人工 | P0 |
| G-030 | TRAY-08 托盘 Esc | 托盘菜单显示中 | 按 `Esc` | `tray_menu_hide` 隐藏菜单；点别处由失焦 hide 兜底 | 运行期人工 | P2 |
| G-031 | SYS-01 热键矩阵 | 三态：完整界面 × `quickbarHotkeyOpens` 开/关、速览内 | 各按一次 `Alt+`` | 完整界面+开 → 进速览并展开；完整界面+关 → 无反应；速览内 → 展开/收起（三个分支都在 `App.tsx:700-731` 内可辨） | 源码契约 | P0 |
| G-032 | SYS-06 自动检查更新 | 距上次检查 <24h / >24h | 启动两次 | 24h 内不发请求；>24h 才查一次；失败**静默**（不弹 toast）；有新版弹带「查看」按钮的 toast（`App.tsx:330-374`） | 源码契约 | P1 |
| G-033 | SYS-07 面板自动更新 | 面板已装 + 开关开 | 启动等 12s | 12s 后查一次 `workshop_panel_autoupdate`；更新后 toast + 广播；开关关时一次都不查 | 源码契约 | P2 |
| G-034 | SYS-08 标签到期清扫 | 有 1 个今天到期的标签 | 等 10 分钟（或触发定时器） | `sweepExpiredTags()` 移除并 toast；被移除的标签从所有族消失且落盘 `set_tags`/`set_prefs` | 源码契约 | P1 |
| G-035 | SYS-09 插件变更广播 | 面板里装/卸一个插件 | 听 `plugins:changed` | 右键菜单缓存、搜索建议、设置页三处同时刷新（不需要重启） | 源码契约 | P1 |
| G-036 | SYS-10 插件常驻提示 | 插件发 hint | 发两条 | 速览元信息行换成该句、到点消失；新 hint 覆盖旧的且不叠加计时器（`QuickBar.tsx:552-581`） | 源码契约 | P2 |
| G-037 | i18n 九语言门禁 | — | 跑 `pnpm i18n:check` | 输出 `OK`，8 个语言 `complete`；各语言键数以脚本输出为准（de 1351 / es 1368 / fr 1368 / pt-BR 1368 / ru 1385 / ja·zh-CN·zh-TW 1334） | 门禁 | P0 |
| G-038 | i18n 键基线 | — | 数 `en.json` 叶子键 | 叶子键总数 = **1366**（与清单 §0.1 一致）；本方案引用的每个键都能在 `en.json` 找到（可写成一条断言遍历方案内反引号键名） | 源码契约 | P1 |
| G-039 | i18n 无死键 | — | 交叉 search 引用 | `L-11` 列的废弃键（`card.noCjk`、`drop.title`、`quickbar.autoHideOff/On`、`settings.pluginsMaster*` 等）在 `src/` 内引用计数为 0；非废弃键引用计数 ≥1 | 源码契约 | P2 |
| G-040 | i18n 热切完整 | 界面语言=en | 切到 `zh-CN` 后走一遍主界面+设置+命令面板 | 无残留英文、无 `undefined`、无键名直接外露（形如 `side.library`）；日期/数字格式随之变化 | 运行期人工 | P1 |
| G-041 | CMD-01 开合 | — | `Ctrl+K` → 再按 `Ctrl+K` | 第一次开、第二次关（允许用同一组合键关自己，`App.tsx:858-867`）；已开着别的顶层弹层时**不再打开** | 源码契约 | P0 |
| G-042 | CMD-02 查询行为 | 打开面板 | 空查询 → 输入 1 字 → 输入 2 字 | 空查询只列**前 9 条**命令（`CommandPalette.tsx:236-237`）；1 字不出字体结果；≥2 字才出字体结果；`palette.placeholder`/`palette.searchAria` | 源码契约 | P1 |
| G-043 | CMD-03 面板键盘 | 面板已开 | `↑`/`↓`/`Enter`/`Esc` | 四项都可用；`Enter` 执行并关面板；`Esc` 关；选中项 `aria-selected` 唯一（`CommandPalette.tsx:278-300`） | 源码契约 | P0 |
| G-044 | CMD-04 导航 9 项 | — | 搜索 `go` 逐项执行 | 9 项齐全：library/favorites/lastImported/activated/session/deactivated/system/trash/about；每项 `setNav` 到对应 kind | 源码契约 | P1 |
| G-045 | CMD-05 打开分组 | 有 3 个分组 | 搜索分组名 | 动态生成 3 条 `palette.openCollection`；执行后 `setNav({collection})`；无分组时该组命令不出现 | 源码契约 | P1 |
| G-046 | CMD-06/07 视图与主题 | — | 执行 3 个视图命令 + 3 个主题命令 | `setViewMode` / `setThemePref` 各 3 项；文案 `palette.viewGrid`/`viewList`/`viewSpecimen`、`palette.theme`；主题切换即时生效 | 源码契约 | P1 |
| G-047 | CMD-08 语言 10 项 | — | 数语言命令 | 10 项 = system + 9 语言；执行后 `setLocalePref` 并落盘；当前语言项有勾选标记 | 源码契约 | P2 |
| G-048 | CMD-09 应用 3 项 | `adobeAvailable=true`，选中 1 族 | 执行「在 Photoshop 中应用」 | `applyFamilyInApp` + `apply_font_in_app`；CorelDRAW 项**仅 Windows** 出现（`ipc.ts:210-218`）；`adobeAvailable=false` 时该项组不出现 | 源码契约 | P1 |
| G-049 | CMD-10/11/12 动作项 | 有未选项 / 已选 ≥2 | 依次执行 | 全选 `palette.selectAll`（无未选项时该项不出现）；对比 `palette.compareSelected`（<2 时禁用）；重扫/设置/快捷键/关于 4 项各就位（重扫走 `scan_fonts`） | 源码契约 | P1 |
| G-050 | CMD-13 字体结果 | 输入 2 个字的族名片段 | 看结果并点一条 | 最多 6 条（`CommandPalette.tsx:245-263`）；显示族名 + 样式数；点击关面板 → 回字体库并选中该族 | 源码契约 | P1 |
| G-051 | SCP-01 触发 | 焦点在主界面 | 按 `?` → 再按 `?` | 第一次开、第二次关（`?` 是纯全局键，按钮**不消费**它）；焦点在输入框/文本域/contenteditable/`role=textbox` 内时**不开**（`App.tsx:869-879`） | 源码契约 | P1 |
| G-052 | SCP-02 关闭 | 面板已开 | 点 Esc 键帽 / 按 `Esc` / 点遮罩 | 三路都 `setHelpOpen(false)`；`Esc` 仅栈顶生效（`ShortcutsOverlay.tsx:110-122`）；`shortcuts.close` | 源码契约 | P1 |
| G-053 | SCP-03 内容对账 | — | 把面板内容与清单 §3 表逐行比 | 4 组 / 27 行与 §3 全局快捷键表逐行一致（键位、行为、条件）；多一行或少一行即 FAIL 并列出差异行；组标题 `sc.navigate`/`select`/`act`/`quickview`/`help` | 源码契约 | P0 |
| G-054 | SCP-04 页脚 | — | 看页脚 | `shortcuts.footer` 存在且不可点 | 源码契约 | P2 |
| G-055 | TUR-01 开始导览 | 未导览过、库非空、`phase=ready` | 在回收站/关于/在线视图点「开始」 | 先切回字体库再 `startTour()`（`tourStep=0`）；**开始不落盘**（`fontStore.ts:4826-4830`）；`tour.take` | 源码契约 | P1 |
| G-056 | TUR-02 跳过邀请 | 同上 | 点跳过 | `endTour()`：清 `tourStep`、置 `onboarded=true`、清选择，并 `persistPrefs`（**只有结束路径才落盘**，`fontStore.ts:4831-4835`）；`tour.skipAria` | 源码契约 | P1 |
| G-057 | TUR-03/04/05 卡片按钮 | 导览中 | 跳过 / 上一步 / 下一步→完成 | `tour.skip` / `tour.back`（第一步时禁用或不渲染）/ `tour.next`（最后一步变 `tour.finish`）；`aria-label` 齐全 | 源码契约 | P1 |
| G-058 | TUR-06 键盘 | 导览中（栈顶） | `→`/`Enter`/`←`/`Esc`/`Tab` | 四键行为正确；`Tab` 锁在卡片内循环；用 `stopImmediatePropagation` 压住速览自己的 Esc 监听（`Onboarding.tsx:379-427`） | 源码契约 | P1 |
| G-059 | TUR-07 第 15 步切窗口 | 导览走到第 15 步 | 观察窗口 | 真把窗口切进速览并在速览里讲（`set_quickbar_mode` + `tourQuickbar`）；失败则退回指入口按钮；进出由相位机收敛（不重入） | 源码契约 | P1 |
| G-060 | TUR-08 步进与跳步 | 靶子不存在（如未装面板/无分组） | 走到该步 | 自动跳步（`Onboarding.tsx:372-377`）；18 步文案键 `tour.*.title/body` 全部存在且 9 语言齐 | 源码契约 | P1 |
| G-061 | 导览聚光动效 | — | 逐步走 | 聚光 `x/y/width/height` 弹簧；「减少动效」下整块瞬移（`duration:0`，**不能先跳后胀**，`Onboarding.tsx:507-537`） | 源码契约 | P2 |
| G-062 | 导览不落盘的边界 | 开始导览 → 中途关应用 → 重启 | 重启后看主界面 | 因为「开始」不落盘，重启后仍会看到首次邀请卡（未 `onboarded`）；只有走完或跳过才不再出现 | 源码契约 | P2 |
| G-063 | 快捷键表实现一致性 | — | 对照 `App.tsx:832-1033` | §3 表 20 条键位都有实现分支（`Ctrl+K`/`?`/`Esc`/`/`/`Ctrl+A`/方向键/`Shift`+方向/`Home`/`End`/`Space`/`C`/`F`/`Delete`/`Shift+Delete`/`Shift+F10`/`Alt+``/`Ctrl+滚轮`/`Tab`/速览 `Esc`）；缺一条即 FAIL | 源码契约 | P0 |
| G-064 | 快捷键面板 ↔ 实现 | — | 把 SCP-03 的 27 行与 G-063 的 20 条机械比对 | 面板宣称的每条键都能在实现里找到对应分支；实现里有而面板漏写的也要列出（不静默） | 源码契约 | P1 |
| G-065 | 热键纯逻辑 | — | `hotkey.ts` 参数化 | 组合键规范化（大小写/顺序/修饰键别名）、默认值 = `Alt+``、非法组合被拒；跨平台修饰键显示（⌘ vs Ctrl）正确 | 纯逻辑单测 | P1 |
| G-066 | 在线/托盘/热键真机 | — | 逐项走一遍 | 托盘图标在资源管理器重启后仍可用；托盘菜单项点击有响应；全局热键在应用失焦时仍生效；在线目录能拉取并渲染 | 运行期人工 | P1 |
| G-067 | 门禁总闸 | — | 跑 `pnpm build` + `pnpm test` | `✓ built in …`；`fail 0`；测试数 ≥ 529（单调性，手册 M7） | 门禁 | P0 |
| G-068 | 静态检查门禁 | — | 跑 M6 / M2-M3 / G6 / G7 / M10 / M11 | `check-deps` = `PASS`；`check-silent-errors` = `PASS`；`check-silent-paths` = `FAIL 0`；`route-c --assert-on` = `on`；`wc -l AGENTS.md` < 150；`check-doc-freshness` = `无失效引用`（本方案新增文件后必须仍无失效引用） | 门禁 | P0 |

---

## 8. 批次 X — §7 潜在缺陷线索复核（28 条）

> 编号规则：`X-001` 起，逐条对应清单 §7 的 `L-01`…`L-26`（`X-027`/`X-028` 为追加复核）。
> **每条都以「当前源码行为」为断言对象**：先钉住现状（回归基线），再判定「这是缺陷」。凡结论为「确认缺陷」→ 该用例 **FAIL**，进 Engineer 修复队列（不在本方案里改代码）。
> 判级口径：①`真缺陷` → FAIL；②`设计约束` → 断言「就该这样」，不 FAIL，但要在清单里标注；③`待验证` → 必须先跑 `运行期人工` 才能给结论。

| ID | 覆盖元素 | 前置条件 | 操作步骤 | 期望结果（可判定） | 判定方式 | 优先级 |
|---|---|---|---|---|---|---|
| X-001 | L-01 `SnapshotBar` 末位按钮 | 有 1 个非空快照 | 进快照视图，看顶部条最后一个按钮的 `data-hint`、文案键、点击结果 | 现状：`data-hint="hint.clearSnapshot"`（「清空快照内所有字体」）+ 文案 `menu.deleteSnapshot`（「删除快照」）+ 动作 `deleteSnapshot(name)` 且无确认（`SnapshotBar.tsx:105-112`）。**若确认则 FAIL**（三个信号互相矛盾，且与 `requestClearSnapshot` 的确认路径不一致）；修好后期望：文案/提示/动作三者一致且走确认框 | 源码契约 | P0 |
| X-002 | L-02 回收站两处不可逆操作 | 回收站有 3 条 | 点「清空回收站」；再对单条点「删除」 | 现状：`empty_trash` 与 `delete_trash_entry` 都**无二次确认**（`TrashView.tsx:36-43`、`:82-91`）。**若确认则 FAIL**（全站其它不可逆操作都有确认框）；修好后期望：两处都先弹 `DestructiveConfirmDialog` 或等效两步确认 | 源码契约 | P0 |
| X-003 | L-03 `tag.emptyHint` 宣称「按 T」 | 库里有标签时才显示该文案 / 库为空时显示 | 看标签面板空态文案；再在选中字体后按 `T` | 现状：文案含「press T to tag it」（`en.json:809`，使用点 `TagDock.tsx:653`），但 `App.tsx:832-1033` 无 `T` 键分支、全仓无其它 T 快捷键。**若确认则 FAIL**（9 份语言包都写了这句）；修好后期望：要么实现 `T` 键打开批量打标签框，要么把 9 语言文案里的按键提示删掉 | 源码契约 | P0 |
| X-004 | L-04 插件总开关缺失 | — | 搜 `settings.pluginsMaster`/`pluginsMasterSub`/`toast.pluginsMasterOn/Off` 的引用；看设置页「插件」分区；读导览文案 | 现状：4 个键全仓 **0 引用**、设置页无总开关；导览 `tour.plugins.body`（`en.json:1094`）却宣称有 master switch。**若确认则 FAIL**（导览失实 + 无法一键关全部插件）；修好后期望：键有 UI 或被删 + 导览文案与实际一致 | 源码契约 | P1 |
| X-005 | L-05 标签建议口径 | 界面=中文，有 `cn:song` 标签 | 在搜索框输入「宋体」看标签建议；再在筛选菜单标签子面板输入「宋体」 | 现状：`SearchSuggest.tsx:158-163` 只用原始 id `includes` 匹配（不用 `tagLabel()`）→ 建议里搜不到；`TopBar.tsx:673` 用 `tagLabel` → 筛选里搜得到。**若确认则 FAIL**（两处口径不一致）；修好后期望：两处都用 `tagLabel()`，同一关键词在两处命中同一集合 | 源码契约 | P1 |
| X-006 | L-06「把当前启用的都加进分组」无入口 | 有分组 + 有启用族 | 在分组视图/分组右键/详情里找该动作 | 现状：`addActiveToCollection`（`fontStore.ts:629`）、`hint.collAddActive`（`en.json:54`）、`menu.addAllToCollection`（`:323`）都在，但**无任何 UI 入口**。**若确认则 FAIL（功能缺口/死代码）**；修好后期望：要么有入口，要么 action + 2 个键一并删除 | 源码契约 | P2 |
| X-007 | L-07「认可自动标签」无入口 | 自动标签开关开 | 在详情页自动标签区找「认可」按钮 | 现状：`allowAutoTag`（`fontStore.ts:611`）+ `tag.acceptAuto`（`en.json:778`）在，UI 无入口（`DetailPanel.tsx:897-904` 注释说明按钮已删）。**若确认则 FAIL（死代码）**；修好后期望：action + 键删除，或补入口 | 源码契约 | P2 |
| X-008 | L-08 `window.confirm`/`alert` | 打开运行时面板，有可删除运行时 | 点删除；再造一次下载失败 | 现状：删除用 `window.confirm`、失败用 `window.alert`（`RuntimeManager.tsx:98-108`、`:107`/`:119`）。**待验证**：WebView2/TAO 未实现脚本对话框时 `confirm` 恒 false（点了没反应）、`alert` 不出现（失败静默）→ **若确认则 FAIL**；修好后期望：改用应用内确认框 + toast | 运行期人工 | P1 |
| X-009 | L-09 危险动作确认口径 | 有被 3 族共用的标签 + 1 个标签分组 | 删标签 / 解散分组 / 删快照 / 清空回收站 | 现状：`TagDock.tsx:869-878` 删标签与解散分组**无确认**；`deleteSnapshot` 无确认；回收站两处无确认（与 `DestructiveConfirmDialog`/`TrashConfirmDialog` 的口径不一致）。**若确认则 FAIL**（同一类风险两套标准）；修好后期望：四类操作全部走同一个确认组件，文案键统一 | 源码契约 | P1 |
| X-010 | L-10 列表视图 Space 失效 | 列表视图，选中一个可停用族 | 焦点在行上按 `Space`；切到网格视图再按 `Space` | 现状：`FontList.tsx:184-190` 行消费 `Space` 且 `stopPropagation` → 列表里**不能启停**；网格视图可以。**若确认则 FAIL（行为不一致）**；修好后期望：两视图同键同效，或显式在快捷键面板写明差异 | 源码契约 | P1 |
| X-011 | L-11 废弃 i18n 键 | — | 逐个搜 §7 L-11 列出的键在 `src/` 的引用计数 | 现状：`card.noCjk`、`card.noCjkTitle`、`card.previewUnavailable`、`card.previewing`、`card.structural`、`drop.title`、`filter.classification`、`about.pluginRepo`、`menu.tagAll`、`menu.applySnapshot`、`snap.applyMergeTip`、`snap.applySwitchTip`、`snap.applyDone`、`quickbar.autoHideOff/On`、`hint.collectionsSection`、`hint.newCollection`、`waterfall.emptyTitle/Body`、`tag.acceptAuto`、`settings.pluginsMaster*`、`toast.pluginsMaster*`、`lang.name` 引用计数为 0。**若确认则 FAIL（死键）**；其中 `drop.title` 缺失导致拖放浮层**只有副标题没有主标题**（`DropZone.tsx:140`）→ 单独判 FAIL | 源码契约 | P2 |
| X-012 | L-12 速览自动收起无文字状态 | 速览展开态 | 看 Pin 按钮能否读出「开/关」 | 现状：只有图标 + `aria-label`（`quickbar.autoHide`），`quickbar.autoHideOff/On` 两句写好了但未用（`QuickBar.tsx:1056-1064`）。**若确认则 FAIL（可发现性）**；修好后期望：按钮有可见文字状态或 `aria-pressed` + 提示句 | 源码契约 | P2 |
| X-013 | L-13 插件右键提示挂载条件 | 插件清单为空 | 把指针放在「插件清单」标题上 | 现状：提示 `settings.pluginsRowHint` 只在 `plugins.length>0` 时挂（`SettingsOverlay.tsx:1694`），但每行**始终**可右键（`:1755`）。**非缺陷但不对称**：断言「空清单时无提示」为真（记录），不 FAIL；若产品要求可发现性则改判 | 源码契约 | P2 |
| X-014 | L-14「部分启用」三处口径 | 一个族 3 个面里启用 2 个 | 分别看卡片角标 / 列表行 / 详情面板 | 现状：卡片 `x/y on`（`card.stylesPartial`）、列表只有 mixed 开关无文字、详情「部分启用 · x/y」（`detail.partial`）。**按此表判定文案一致性**：三处都必须给出数字 `x/y`，缺数字的那处判 FAIL（当前：列表视图缺，属记录项，需产品确认） | 源码契约 | P2 |
| X-015 | L-15 `Delete` 判定顺序 | 分组视图，焦点在侧栏分组行，同时有残留选中族 | 按 `Delete` | 现状：**先判选中** → 移出成员而不是删分组（`App.tsx:979-1012`），源码注释说明是刻意顺序（`:972-976`）。**设计约束，不 FAIL**：断言「有选中时按内容语义执行」为真，并在清单标注 | 源码契约 | P2 |
| X-016 | L-16 收起态单击被吃掉 | 速览收起（贴顶），dock sensor 未生效（可用 `set_dock_sensor(false)` 模拟） | **单击**收起态提示条 | 现状：`onPointerDown={dragWindow}` 把单击当拖起点（`QuickBar.tsx:942-982`），只有 `Enter`/`Space` 或悬停能展开。**待验证**：dock sensor 被系统拒绝时会出现「点了没反应」→ **若确认则 FAIL**；修好后期望：位移小于阈值时按点击处理 | 运行期人工 | P1 |
| X-017 | L-17 插件中心入口静默消失 | 未装面板 | 看标题栏动作区 + 设置页插件分区 | 现状：标题栏入口整块不渲染、无「下载面板」引导（`Titlebar.tsx:164-184`），设置页才有下载入口。**若确认则 FAIL（可发现性）**；修好后期望：入口常驻、未装时点击给出下载指引 | 源码契约 | P2 |
| X-018 | L-18 在线 400 上限 | 在线目录命中 900 | 看列表底部 | 现状：硬上限 400 + 「还有 N 个」提示（`OnlineView.tsx:442-455`）。**记录用，不 FAIL**（与完整界面虚拟滚动不同是有意取舍）；断言 400 与提示文案存在 | 源码契约 | P2 |
| X-019 | L-19 面板 Esc 在 iframe 内 | 打开插件中心面板 | 点 iframe 内部使其获焦 → 按 `Esc` | 现状：焦点在 iframe 内时收不到 Esc（`PanelHost.tsx:97-107` 自称已知限制）。**记录用（已知限制），不 FAIL**；断言点遮罩与 X 都能关 | 运行期人工 | P2 |
| X-020 | L-20 设置搜索漏项 | — | 在设置搜索框输入「去重」 | 现状：二级项只扫 `.settings-row` 内的 `.settings-label`（`SettingsOverlay.tsx:1052-1073`）→ 只存在于按钮文案里的三项（`settings.dedupePreview/Run/Restore`）搜不到。**若确认则 FAIL（搜索一致性）**；修好后期望：输入「去重」能命中并跳到「数据」分区 | 源码契约 | P2 |
| X-021 | L-21 命令面板能力缺口 | 已选 1 族 | 在命令面板搜索「启用」「标签」「导出」 | 现状：无这三类动作命令（`CommandPalette.tsx:79-234`），与快捷键面板宣称的「Act on selection」不对等。**若确认则 FAIL（能力缺口）**；修好后期望：至少「启用/停用选中」「打标签」两条命令 | 源码契约 | P2 |
| X-022 | L-22 跳过版本生效链 | 有新版 v2.9.1 | 点「跳过此版本」→ 再手动检查 | 现状：前端写 `updateSkipped`，生效依赖后端 `check_update` 回报 `skipped` 且 `App.tsx:354-355` 读 `info.skipped`。**待验证**：字段缺失则跳过无效 → **若确认则 FAIL**；修好后期望：跳过后再检查不再提示同一版本 | 运行期人工 | P2 |
| X-023 | L-23 挑标签「添加」按钮 disabled 过宽 | 本色 3 个标签都已应用，全选它们 | 看「添加」按钮是否可点 | 现状：`disabled` 只判 `picked.length===0`（`DetailPanel.tsx:1039-1047`），不看 `addable`（`:641-644`）→ 点下去无实际写入。**若确认则 FAIL（假可用）**；修好后期望：`addable===0` 时禁用 | 源码契约 | P2 |
| X-024 | L-24 冲突徽标无详情入口 | 有命名冲突的族 | 点卡片上的冲突徽标 | 现状：只有图标 + `aria-label`，不可点（`FamilyCard.tsx:317-335`），要看是哪个文件冲突必须进详情。**记录用（体验）**：断言「不可点」为真；若产品要求可点则改判 | 源码契约 | P2 |
| X-025 | L-25 `setShowFilter` 清空其它条件 | 先勾了评分 4 星 + 2 个标签 | 点「变量字体」 | 现状：`setShowFilter` 会清空标签/分组/快照/评分（`fontStore.ts:4980-4999`，2026-11-25 刻意决策）。**设计约束，不 FAIL**：断言「清空行为存在」为真；但必须验证「重置后筛选角标数字同步归位」（若角标残留 → FAIL） | 源码契约 | P1 |
| X-026 | L-26 系统字体许可证按钮 | 选中系统字体 | 看版权文件区 | 现状：系统字体目录被排除，永远显示「系统字体目录」而不是「未找到」（`DetailPanel.tsx:1725-1733`、`:1319-1352`）。**设计约束，不 FAIL**：断言该文案存在且按钮不渲染；QA 不得判成「按钮缺失」 | 源码契约 | P2 |
| X-027 | 追加·清单↔源码漂移 | — | 对本方案引用的每个 `file:line` 抽查 20 条 | 打点行号必须落在对应元素/绑定的 ±10 行内；漂移超过 10 行的条目要回写清单并记一条「文档失真」。**若确认则 FAIL（基线失真）** | 源码契约 | P1 |
| X-028 | 追加·L-02 的第二维度 | 回收站有 3 条 | 清空后立刻撤销（无撤销入口时记录） | 现状：`empty_trash` 无撤销、无确认；断言「无撤销入口」为真。**若 L-02 修成确认框则本条转为「确认框取消后条目仍在」**；仍无确认则与 X-002 合并判 FAIL | 源码契约 | P1 |

---

## 9. 统计

（数字由脚本按表格实际行数统计：只数 `| ID |` 行，重跑脚本可复现）

| 维度 | 数量 |
|---|---|
| **用例总数** | **547** |
| A 窗口框架与标题栏 | 34 |
| B 速览 QuickBar | 46 |
| C 侧栏 + 顶栏 + 主区 | 135 |
| D 详情面板 + 标签 + 评分 + 版权 + 导出 + 对比 | 84 |
| E 设置 + 更新 + 插件中心 + API/MCP + 运行时 | 88 |
| F 回收站 + 容器 + 弹层 + 导入导出 + 拖放 | 64 |
| G 在线 + 托盘 + i18n + 命令面板 + 导览 | 68 |
| X 缺陷线索复核（覆盖 L-01…L-26 全部 26 条） | 28 |
| 优先级 P0 | 131 |
| 优先级 P1 | 302 |
| 优先级 P2 | 114 |
| 判定方式·源码契约 | 437 |
| 判定方式·纯逻辑单测 | 20 |
| 判定方式·门禁 | 6 |
| 判定方式·运行期人工 | 84 |
| **预计可自动化比例** | **84.6%**（463/547） |
| 其中必须真机人工 | 15.4%（84 条，**不可**用源码契约替代） |

### 9.1 关于「84.6% 可自动化」的口径（别虚报）

- `源码契约` 只证明**接线正确**（键名/aria/disabled 判据/IPC 名/CSS 令牌/行号区间），**不证明运行期真的发生了**。例如 `C-019` 断言「提交按钮绑定了 `save_snapshot`」，不等于「快照真的落盘了」。
- 因此：**P0 中判定方式为 `源码契约` 的 82 条，报告中仍必须各附一次真机抽检结果**（截图或 IPC 回包），抽检记录写进批次报告，不计入本方案条数。
- 反过来，`运行期人工` 的 84 条**不许**为了凑自动化改写成源码契约。判据：结论依赖几何/像素、DWM、焦点跨进程、输入法、系统热键、磁盘真实变化、剪贴板内容、外部程序被打开——命中任一即人工。

### 9.2 覆盖对账

- 清单 §8「界面元素小计 364 + 右键菜单 57 + 快捷键 20 ≈ 441」→ 本方案逐元素映射：`TTL-*`/`TOP-*`/`NAV-*`/`SNAP-*`/`COLL-*`/`CARD-*`/`FACE-*`/`LIST-*`/`SPEC-*`/`DET-*`/`TAG-*`/`SEL-*`/`CMP-*`/`QB-*`/`SET-*`/`ONL-*`/`TRS-*`/`ABT-*`/`CMD-*`/`SCP-*`/`TUR-*`/`DLG-*`/`DND-*`/`BAR-*`/`TRAY-*`/`SYS-*` 全部至少被一条用例点名（用例「覆盖元素」列即对账凭据）。
- 右键菜单：§4.1–§4.11 由 `F-035…F-053` + `C-023/C-036/C-059/C-061` 覆盖。
- 快捷键：§3 表 20 条由 `G-063`（实现一致性）+ `G-053`（面板内容）双端对账。
- 未做成元素级用例的两项（按清单 §0.3 声明）：`splash.html` 窗口本身、MCP/本地 HTTP API 的**协议面**——只在 `A-033/A-034`、`E-045/E-046` 做入口与安全边界验证，不做协议逐字段测试。

### 9.3 已知不自动化的部分（报告里必须显式写「人工已跑 / 未跑」）

DWM 圆角与阴影、最大化后屏幕边缘透出、托盘菜单交互、全局热键在失焦时生效、单实例唤起、双击文件关联、拖放的真实 OLE 事件、输入法候选窗与标签面板的互斥、`window.confirm` 在 WebView2 的真实行为、150% 缩放下的像素对齐、剪贴板真实内容、外部程序/资源管理器被真的打开。

### 9.4 跨批次专项覆盖索引（评审按这张表验收「四个专项」是否齐全）

| 专项 | 覆盖用例 |
|---|---|
| 动效（时长/缓动/弹簧令牌、reduced-motion 双通道） | `A-023`～`A-027`、`C-011`、`C-083`、`C-091`、`C-123`、`C-125`、`D-003`、`F-002`、`G-061`、`E-075` |
| 边框与圆角（`--frame-inset` / `--qb-radius` / 最大化去圆角） | `A-013`～`A-016`、`E-073`、`E-074` |
| 速览显示（472 逻辑像素、无裁切、行高 96–120） | `B-001`～`B-006`、`E-078` |
| 交互（Esc 让路、弹层互斥、焦点陷阱、键盘可达性） | `A-028`～`A-031`、`B-037`、`B-038`、`B-046`、`F-049`、`G-043`、`G-051`、`G-058` |

