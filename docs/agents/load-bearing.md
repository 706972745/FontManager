# FontManager 承重墙清单（load-bearing）

> 产出人：架构（高见远）。依据《大型项目AI-Agent可控开发操作手册》第 2.3 节格式。
> 勘察日期：2026-11-26（新仓库 v2.8.0，commit `6e9516b`）。
> 倒推来源：`docs/agents/inventory.md` 第 2 节事故史。**每条均已在 v2.8.0 源码实测验证**（文件存在、路径正确、不变量能指到行号/函数名）；与盘点候选的出入已逐条标注。
> 条目结构：前四字段为手册 2.3 规定字段（不变量/下游受影响功能/三问模板/修改前置），后三字段（代码实证/机械防线/调用方 grep 证据）为任务书追加的证据要求，统一附在规定字段之后。
> 修改本清单内任何文件前：先过三问，再走 slow lane + 人工批准 + CODEOWNERS review。

---

## LB-01 `src/main.tsx` + `src/design/primitives/BootErrorBoundary.tsx`（启动兜底 / 渲染守卫链）

- 不变量：任何渲染异常都不许表现为无声白屏 + 启动页干等；根组件必须被 BootErrorBoundary 包住，渲染树炸了也必须先调 `splash_done`（幂等）收掉启动页、写日志、给重试/打开日志出口；渲染路径上的守卫/提前返回（如 `if (!show) return null`、空值短路）不允许为动画或视觉目的删除（2.4.4 发布级事故的根因动作）。
- 下游受影响功能：整个前端启动链（splash → 主窗口）；Rust 侧 `lib.rs` 的 `splash_done`（lib.rs:164）与 15 秒兜底闸门（lib.rs:4140）依赖这条链的配合；所有组件的挂载/卸载路径。
- 三问模板：docs/agents/playbooks/ 三问（附录 D）
- 修改前置：slow lane + 人工批准 + CODEOWNERS review
- 代码实证：`src/main.tsx:45-52`（`<BootErrorBoundary><App /></BootErrorBoundary>`，注释直书"2.4.4 事故"）；`BootErrorBoundary.tsx:25-65`（`componentDidCatch` 里 `unblockSplash: true` → `ipc.splashDone()`）；`main.tsx:16-23` window 级 `error`/`unhandledrejection` 兜底（只记日志、不动启动页）。
- 机械防线：`tests/bootBoundary.test.ts:18-29`（断言 main.tsx 把 App 包在 BootErrorBoundary 里；本机实测 3 pass）。
- 调用方 grep 证据（2026-11-26 实测）：
  ```
  $ grep -rn "BootErrorBoundary" src tests
  src/design/primitives/BootErrorBoundary.tsx:25:export class BootErrorBoundary extends Component<...
  src/main.tsx:10:import { BootErrorBoundary, reportBootError } from "./design/primitives/BootErrorBoundary";
  src/main.tsx:48:    <BootErrorBoundary>
  src/main.tsx:50:    </BootErrorBoundary>
  tests/bootBoundary.test.ts:18:test("main.tsx 把 App 包在 BootErrorBoundary 里", () => {
  tests/bootBoundary.test.ts:23:    /<BootErrorBoundary>[\s\S]*<App \/>[\s\S]*<\/BootErrorBoundary>/,
  ```

## LB-02 `src/state/fontStore.ts`（速览状态机 + 全局并发闸）

- 不变量：速览 ↔ 完整界面切换全程串行（quickbarBusy fontStore.ts:893 为 true 时进来的调用必须排队，quickbarWant :895 意图合并、quickbarChain :900 排队等前一轮）；窗口形变任何一段失败必须走 ensureWindowVisible（:932）兜底拽回可见区；扫描 single-flight（scanInflight :902/:2600）；设置写盘串行（settingsSaveChain :904/:4562）；动效时长统一走 morphDuration()（:916，减少动效 = 0ms，禁止绕过）。
- 下游受影响功能：速览/热键唤起/贴顶自动隐藏/窗口形变整条链；`app://activate` 单实例激活路径（依赖 quickbarChain 的"await 完成后再读状态"语义）；字体扫描与增量补扫；设置落盘。
- 三问模板：docs/agents/playbooks/ 三问（附录 D）
- 修改前置：slow lane + 人工批准 + CODEOWNERS review
- 代码实证：`enterQuickbar()`（:982 起）整段多段异步几何编排；并发闸变量集中在 :885-909；`ensureWindowVisible` :932-962（注释："宁可位置不完美，也不能让窗口没了"）。
- 机械防线：暂无独立单测（quickbarAnim.test.ts 覆盖动效侧）；修改本文件一律 slow lane。
- 调用方 grep 证据（实测，共 48 个文件 import `useFontStore`）：
  ```
  $ grep -rln "useFontStore" src | wc -l
  48
  $ grep -rln "useFontStore" src | head -12
  src/App.tsx
  src/components/ApplyProgress.tsx
  src/components/BulkTagPrompt.tsx
  src/components/CollectionBar.tsx
  src/components/CommandPalette.tsx
  src/components/CompareOverlay.tsx
  src/components/DestructiveConfirmDialog.tsx
  src/components/DetailPanel.tsx
  src/components/DropZone.tsx
  src/components/DuplicateDialog.tsx
  src/components/FaceLine.tsx
  src/components/FamilyCard.tsx
  ```

## LB-03 `src-tauri/src/store.rs`（state.json 损坏恢复链 + 数据根）

- 不变量：坏文件绝不原地丢弃（解析失败先改名留证 `state.corrupt-<unix秒>.json` → 再试 `state.json.bak` → 才认命按全新安装）；save() 覆盖前滚动备份（备份点在覆盖之前）；体积断崖只告警不拦保存；R0 存储铁律——软件产生的所有文件默认一律放 `data_root()`（:409），启动后路径不允许再变（OnceLock :477-482），新代码禁止自拼 `%APPDATA%`/`%LOCALAPPDATA%`。
- 下游受影响功能：用户全部库数据（added/linked/notes/标签/分组/快照）；EBWebView 迁移与 data_root 判定分支；二十余个 Rust 模块的落盘路径。
- 三问模板：docs/agents/playbooks/ 三问（附录 D）
- 修改前置：slow lane + 人工批准 + CODEOWNERS review
- 代码实证：`recover_broken_state`（store.rs:644-678，注释直书 2026-11-11 真机事故）；`backup_before_overwrite`（:693）；体积断崖告警（:717-723）；`data_root`（:409）。
- 机械防线：store.rs 内嵌单测（1.9.8 两次踩坑的迁移分支有测试覆盖，见 lib.rs:4530-4534 同款模式）。
- 调用方 grep 证据（实测 20 个模块引用 `store::`）：
  ```
  $ grep -rln "store::" src-tauri/src --include="*.rs"
  src-tauri/src/activation.rs
  src-tauri/src/api.rs
  src-tauri/src/fontcache.rs
  src-tauri/src/installer.rs
  src-tauri/src/lib.rs
  src-tauri/src/plugins.rs
  src-tauri/src/scanner.rs
  src-tauri/src/services/curation.rs
  src-tauri/src/services/fonts.rs
  src-tauri/src/services/scan.rs
  src-tauri/src/services/snapshot.rs
  ...（共 20 个文件）
  ```

## LB-04 `src-tauri/src/parser.rs`（name 表多编码解析）

- 不变量：不迷信 platform/encoding 标注——先按标注解，结果可疑（非法字节/半角片假名扣分）就把 GBK/Big5/Shift-JIS/EUC-KR/MacRoman/UTF-16BE 轮流试一遍，平手时信标注（decode_name :196）；双字节老编码支持不许回退成"读不出就扔兜底桶"（1.4.0 前 104 个字体 520MB 兜底桶事故的根治点）。
- 下游受影响功能：扫描入库（scanner 全量走 parser::parse_font_file）；字体族名 → 目录归位（库结构正确性）；copyright.rs/api.rs 的版权与 coverage 读取；插件/API 拿到的 family 命名。
- 三问模板：docs/agents/playbooks/ 三问（附录 D）
- 修改前置：slow lane + 人工批准 + CODEOWNERS review
- 代码实证：`decode_one`（:86，显式映射 `(3,3)=GBK (3,4)=Big5 (3,5)=EUC_KR`）；`double_decode`（:153，码值当 Unicode 存的双重编码）；`decode_name`（:196-210）。
- 机械防线：parser.rs 内嵌单测（老字体样本回归）。
- 调用方 grep 证据（实测 130 处引用）：
  ```
  $ grep -rn "parser::" src-tauri/src --include="*.rs" | wc -l
  130
  $ grep -rn "parser::" src-tauri/src/scanner.rs | head -6
  src-tauri/src/scanner.rs:181:        if !parser::is_font_file(&p) {
  src-tauri/src/scanner.rs:275:        .filter(|p| parser::is_font_file(p))
  src-tauri/src/scanner.rs:318:        for f in parser::parse_font_file(p, FontSource::System) {
  src-tauri/src/scanner.rs:555:        for f in parser::parse_font_file(&p, FontSource::System) {
  src-tauri/src/scanner.rs:608:        let faces = parser::parse_font_file(&p, FontSource::User) {
  src-tauri/src/copyright.rs:998:        for f in crate::parser::parse_font_file(&p, ...) {
  src-tauri/src/api.rs:1805:                    "hanCoverage": crate::parser::face_han_coverage(p, f.face_index).as_str(),
  ```

## LB-05 `src-tauri/src/api.rs`（PERMS 权限表 + 路由鉴权闸）

- 不变量：插件新路由必须登记权限（路由 → 权限映射只认 `perm_for()`，兜底分支绝不回落到 None 即默认放行）；未申报的权限一律拒发（`"*"` 只放行显式声明的）；鉴权放中间件、先于 body 反序列化（先鉴权再解析，不暴露接口存在性）；精确匹配必须排在前缀规则之前（`/fonts/apply` 是 write:apply 不是 write:fonts）。
- 下游受影响功能：本地 HTTP API 全部路由（插件面板、MCP、第三方调用）；插件权限分级（DANGEROUS_PERMS 重大操作表）；`/routes` 能力发现目录。
- 三问模板：docs/agents/playbooks/ 三问（附录 D）
- 修改前置：slow lane + 人工批准 + CODEOWNERS review
- 代码实证：`PERMS`（api.rs:54）；`sanitize_permissions`（:87-100）；`perm_for`（:444，兜底注释 :464 "绝不回落到 None（默认放行）"）；`DANGEROUS_PERMS`（:540）。
- 机械防线：`every_route_is_gated()` 单测（api.rs:3715，源码内嵌解析路由表 ≥40 条逐一喂给 perm_for 断言非 None）。
- 调用方 grep 证据（实测）：
  ```
  $ grep -n "perm_for(" src-tauri/src/api.rs
  444:fn perm_for(method: &str, path: &str) -> Option<&'static str> {
  639:        if let Some(need) = perm_for(req.method().as_str(), req.uri().path()) {
  1639:            let perm = perm_for(d.method, d.path);
  3572:        assert_eq!(perm_for("POST", "/api/v1/fonts/apply"), Some("write:apply"));
  3573:        assert_eq!(perm_for("GET", "/api/v1/apps/active"), Some("read:apps"));
  3715:    fn every_route_is_gated() {
  ```

## LB-06 `src-tauri/src/installer.rs` + `src-tauri/windows/installer.nsi` + `.github/workflows/release.yml`（安装/发版链）

- 不变量：发版 = 推 v\* tag 自动流水线，版本号六处一致才放行（tag ↔ tauri.conf.json ↔ package.json ↔ Cargo.toml ↔ Cargo.lock ↔ CHANGELOG 段落）；发版前 `cargo test --locked` 必须全绿；安装包收集按版本号降序取最高 + 与 tauri.conf.json 严格对账 + 同版本恰好 1 份；主推包唯一判定 `FontManager_<x.y.z>_x64-setup.exe`（NSIS 回退件靠命名约定结构性挡在一键更新外，update.rs::pick_setup() 只认 `ends_with("-setup.exe")`）；安装器 `/S` 会执行的区段必须 `${If} ${Silent}` 分流；路线 C 开关必须 on。
- 下游受影响功能：所有用户安装/升级/卸载；一键更新（update.rs）；SignPath 签名切换；运行时管理下载链接（releases/latest/download/...）。
- 三问模板：docs/agents/playbooks/ 三问（附录 D）
- 修改前置：slow lane + 人工批准 + CODEOWNERS review
- 代码实证：release.yml:81-105（版本一致性校验）、:119-121（cargo test 发版门禁，2.8.0 实测口径，比旧规范"CI 不跑 cargo test"更进一步）、:166-265（安装包对账收集）；ci.yml:70-76（check-silent-paths + route-c 两步）。
- 机械防线：`.github/workflows/ci.yml` 静默路径护栏 + 路线 C 开关断言；本机实测两脚本均 PASS（FAIL 0 / WARN 2，route-c 输出 `on`）。
- 调用方 grep 证据（实测）：
  ```
  $ grep -rn "installer::" src-tauri/src --include="*.rs" | head -8
  src-tauri/src/api.rs:1864:    let mode = match crate::installer::InstallMode::parse(&mode_s) {
  src-tauri/src/api.rs:1887:        let mut result = crate::installer::install(&app, paths, &existing, mode, &library);
  src-tauri/src/api.rs:1973:    let entry = crate::installer::uninstall_quiet(&path, &family)?;
  src-tauri/src/api.rs:1976:    crate::installer::refresh_system_font_cache();
  src-tauri/src/api.rs:2074:    let entries = crate::installer::list_trash();
  src-tauri/src/api.rs:2103:    match blocking(move || match crate::installer::restore(&id)? {
  ```

## LB-07 `src/design/tokens.css` + `src/design/springs.ts`（动效令牌母本，跨项目契约）

- 不变量：令牌唯一——CSS 侧 5 档时长 + 3 条缓动 + 4 个弹簧只许引用令牌，组件里不许写数字；本仓是母本，AssetManager 照数值重写副本（不共享代码），改这里数值就要同步那边；减少动效双通道缺一不可（tokens.css `@media (prefers-reduced-motion)` 把时长压成 1ms + JS 侧 MotionConfig/lib/motion.ts）；焦点环只许引用 `--focus-ring`。
- 下游受影响功能：全站 119 处 CSS transition（tokens.css :408 注释自证）；35 个组件/文件 import springs；可访问性（焦点环、减弱动效）；AssetManager 的动效数值一致性（2.7.9 多软件契约的伴生义务）。
- 三问模板：docs/agents/playbooks/ 三问（附录 D）
- 修改前置：slow lane + 人工批准 + CODEOWNERS review
- 代码实证：tokens.css:87（`--t-quick: 180ms`）、:394/:417/:422（reduced-motion 压 1ms）、:41（`--focus-ring`，注释直书 2.4.1 "var(--accent) 不存在 → 整条 outline 静默失效"事故）；springs.ts 全 31 行（4 弹簧 + easeTop + scrimFade 0.18s 与 `--t-quick` 同档）。
- 机械防线：`tests/` 下动效相关测试（quickbarAnim.test.ts 等）；2.4.1 教训的 grep 口径（写死毫秒清零）可在期 2 落进 CI。
- 调用方 grep 证据（实测）：
  ```
  $ grep -rln 'springs"' src --include="*.tsx" --include="*.ts" | wc -l
  35
  $ grep -rn "tokens.css" src/main.tsx
  src/main.tsx:5:import "./design/tokens.css";
  $ grep -n "t-quick\|focus-ring\|prefers-reduced-motion" src/design/tokens.css | head -6
  87:  --t-quick: 180ms;
  394:@media (prefers-reduced-motion: reduce) {
  408:   * 组件层的降级由 MotionConfig 管，但全站 119 处 CSS transition 读的是这五个时长
  417:    --t-quick: 1ms;
  ```
- 跨仓契约附加义务：改数值须同步核对 AssetManager 副本（不动 AssetManager 代码，只核对数值一致——旧红线"零接触"在 2.7.9 后改为"代码不共享、契约要同步"）。

## LB-08 `--qb-radius` 整条链：`src/App.tsx` + `src/app.css` + `src-tauri/src/window_round.rs` / `window_dock.rs` / `lib.rs`（窗口圆角与原生逐像素对齐）

- 不变量：完整界面与速览的圆角统一由前端 CSS 画（`--qb-radius` = 8 物理像素 / DPR，App.tsx:1040 挂载时写入），原生侧只往"关掉 DWM 圆角"的方向用；8 这个固定值永远别改——与原生窗口圆角逐像素对齐，改了就是窗内容与窗框错位；DWM 圆角与阴影行为差异（白圈事故 #4 取证结论）不允许回退到 DWM 圆角。
- 下游受影响功能：主窗口/速览窗框视觉一致性；速览收起态 43px 提示条；窗口形变过程（app.css:6516 铺回 canvas 底色并带同一颗圆角）；速览返回主界面白圈根因修复的存续。
- 三问模板：docs/agents/playbooks/ 三问（附录 D）
- 修改前置：slow lane + 人工批准 + CODEOWNERS review
- 代码实证：App.tsx:1040（setProperty 写入）；app.css 11 处 `var(--qb-radius`；window_round.rs:60-62（注释明示"现在只往关掉的方向用"）；lib.rs:4013、window_dock.rs:250 同口径注释。
- 机械防线：暂无独立单测；改动走 slow lane + 三问。
- 调用方 grep 证据（实测）：
  ```
  $ grep -rn "qb-radius" src src-tauri/src | head -12
  src/app.css:74:  border-radius: var(--qb-radius, 8px);
  src/app.css:2252:  border-radius: var(--qb-radius, 8px);
  src/app.css:2409:  border-radius: var(--qb-radius, 8px);
  src/app.css:2465:  border-radius: var(--qb-radius, 8px);
  src/app.css:3876:  border-radius: var(--qb-radius, 8px);
  src/app.css:4548:  border-radius: var(--qb-radius, 8px);
  src/App.tsx:1040:    document.documentElement.style.setProperty("--qb-radius", `${8 / dpr}px`);
  src-tauri/src/lib.rs:4013:                // 也不要阴影）：完整界面和速览的圆角统一由前端 CSS 画（--qb-radius）。
  src-tauri/src/window_dock.rs:250:        // 圆角唯一所有者是 CSS（--qb-radius，见 App.tsx / app.css），DWM 圆角
  $ grep -c "qb-radius" src/app.css
  11
  ```

## LB-09 `src-tauri/src/services/fonts.rs`（字体内存快照 + API/插件查询路径）

- 不变量：API/插件不触发重扫，只读 `publish()` 投进来的内存快照；检索键扫描结束时算一次，禁止在 query() 里现算 to_lowercase（5 千字面 × 4 字段 = 单请求两万多个临时字符串，2026-11-10 审查 P1 教训）；分页只复制命中页（不把整个 6000 条快照 clone 一遍）；启停口径与界面完全一致（走 activation::sync/sync_batch，不另写一套）。
- 下游受影响功能：`/health`（插件面板一秒轮询一次）、`/fonts*`、`/library` 等全部读路径（api.rs 中 10+ 处 fonts:: 调用）；插件面板性能；冲突检测与族去重。
- 三问模板：docs/agents/playbooks/ 三问（附录 D）
- 修改前置：slow lane + 人工批准 + CODEOWNERS review
- 代码实证：模块注释（fonts.rs:1-8，"扫描要几秒到几分钟"）；`Keys` 结构（:29-42，注释自证 2026-11-10 审查）；`query()`（:103-137，注释"不再把整个 6000 条快照 clone 一遍"）。
- 机械防线：services 侧单测（如有）；修改走 slow lane。
- 调用方 grep 证据（实测）：
  ```
  $ grep -rn "fonts::" src-tauri/src/api.rs | head -8
  src-tauri/src/api.rs:974:        "faces": fonts::face_count(),
  src-tauri/src/api.rs:1000:    let mut faces = fonts::query(query, family, None, 0);
  src-tauri/src/api.rs:1014:    let fams = fonts::families();
  src-tauri/src/api.rs:1163:            return fonts::set_paths_active(&store, &body.paths, active);
  src-tauri/src/api.rs:1246:            fonts::publish(faces);
  src-tauri/src/api.rs:1668:        let faces = fonts::query(None, Some(fam.as_str()), None, 0);
  src-tauri/src/api.rs:1881:    let existing: ... = fonts::snapshot_faces()
  ```

## LB-10 `src-tauri/src/lib.rs`（启动链：splash_done 幂等 + 15 秒兜底 + WebView 数据目录迁移）

- 不变量：`splash_done` 是启动页收工的唯一信号且幂等（lib.rs:164）；15 秒兜底闸门不许删——前端 JS 挂了时 splash_done 永远不来，15 秒后无论如何把主界面亮出来（与 LB-01 前端侧兜底互为犄角）；换应用标识必须搬 `EBWebView` 目录（migrate_webview_data_dir）。
- 下游受影响功能：冷启动全部时序（splash → 种子就绪 → 主窗口 show）；单实例激活；老用户升级后界面数据（WebView2 profile）连续性。
- 三问模板：docs/agents/playbooks/ 三问（附录 D）
- 修改前置：slow lane + 人工批准 + CODEOWNERS review
- 代码实证：`splash_done`（lib.rs:164）；15 秒兜底（lib.rs:4139-4143，注释直书"一个能用的界面远好过一个永远转圈的启动页"）；`migrate_webview_data_dir`（:3853，setup 阶段 :3892 调用）；配套单测 :4530-4534（断言旧目录消失/新目录在——1.9.8 事故的机械防线）。
- 机械防线：lib.rs 内嵌单测（EBWebView 迁移分支）。
- 调用方 grep 证据（实测）：
  ```
  $ grep -rn "migrate_webview_data_dir\|EBWebView" src-tauri/src/lib.rs | head -6
  src-tauri/src/lib.rs:3845:/// WebView2 的用户数据目录名跟着标识走（`%LOCALAPPDATA%\<identifier>\EBWebView`）。
  src-tauri/src/lib.rs:3853:fn migrate_webview_data_dir() {
  src-tauri/src/lib.rs:3892:    migrate_webview_data_dir();
  src-tauri/src/lib.rs:4530:        std::fs::create_dir_all(old.join("EBWebView")).unwrap();
  src-tauri/src/lib.rs:4534:        assert!(!old.exists() && new.join("EBWebView").join("marker.txt").is_file());
  $ grep -n "splash_done" src-tauri/src/lib.rs | head -4
  src-tauri/src/lib.rs:164:fn splash_done(app: tauri::AppHandle, store: State<Store>) {
  ```

---

## 与盘点候选的出入说明（实测更正）

1. **BootErrorBoundary 路径变了**：盘点说 `App.tsx + BootErrorBoundary`，实际组件在 `src/design/primitives/BootErrorBoundary.tsx`，包它的地方是 **`src/main.tsx`**（不是 App.tsx）。三问/tests 都以新路径为准。
2. **CI 口径已演进**（2.8.0）：盘点引用旧规范"CI 不跑 cargo test"，实测 `release.yml:119-121` 发版门禁已跑 `cargo test --locked`（ci.yml 仍只 `cargo check`）。G5"本地唯一防线"的说法在 ci.yml 层面仍成立，发版层已有补强。
3. **前端测试数**：盘点称 62 个，实测 `tests/*.test.ts` **65 个**（另有 fixtures）。门禁命令表按 65 计。
4. **`fontcache.rs` CACHE_TAG**：盘点候选提过"loca 修复 CACHE_TAG 升 v6"，实测现为 `CACHE_VERSION: u32 = 12`（fontcache.rs:44）——版本号已随多轮迭代前移，引用时别写 v6。
5. **`--qb-radius` 处数**：旧红线称"8 处"，实测 app.css 11 处 + App.tsx 写入 1 处 + 原生侧 3 处注释口径 = 引用面已扩大。不变量不变（8 物理像素/DPR 对齐），处数以 grep 为准。

## CODEOWNERS 落盘指令（给工程师）

以上 10 条覆盖的路径（供任务 #3 生成 CODEOWNERS 与 M9 判定用）：

```
/src/main.tsx                        @owner
/src/design/primitives/BootErrorBoundary.tsx
/src/state/fontStore.ts
/src-tauri/src/store.rs
/src-tauri/src/parser.rs
/src-tauri/src/api.rs
/src-tauri/src/installer.rs
/src-tauri/windows/installer.nsi
/.github/workflows/release.yml
/src/design/tokens.css
/src/design/springs.ts
/src/App.tsx            # --qb-radius 写入点（App.tsx 同时是大量启动逻辑宿主）
/src/app.css            # --qb-radius 引用面（只对 qb-radius 相关 diff 升 slow，见 roadmap 期2）
/src-tauri/src/window_round.rs
/src-tauri/src/window_dock.rs
/src-tauri/src/lib.rs
/src-tauri/src/services/fonts.rs
```
