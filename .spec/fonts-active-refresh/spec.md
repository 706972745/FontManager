## Feature: 启停后读路径立刻读到真值（N1 + N3）

- Problem: 本地 API 的写入与读取口径不一致。① `POST /fonts/activate|deactivate` 成功返回后，紧接着 `GET /fonts` 读到的 `active` 仍是**上次扫描时**的值（内存快照不回写），调用方（MCP / 插件 / 第三方）无法确认写入结果；② 设置页切换「允许重大操作」后 `data/api.json` 的 `dangerous` 字段仍是**进程启动时**的值，客户端据文件判断会误判成「危险操作未开启」。
- Success Metrics: 同一进程内 `POST /fonts/activate` → `GET /fonts?family=X` 返回 `active=true`（旧版为 `false`），`deactivate` 同理回 `false`；`apiDangerous` 从 `true` 改 `false` 后 `api.json.dangerous` 在 1 秒内变 `false`，且 `startedAt` / `pid` / `port` / `token` 四个字段**一字不变**。
- Acceptance Criteria: 7 条（逐条见下）。核心 4 条：启停后 `GET /fonts` 的 `active` = 注册表真值；只刷受影响字面、不在 `query()` 加开销；部分失败不得乐观置位；`api.json.dangerous` 与运行时一致且 `startedAt/pid/port/token` 不变。unhappy path：`api.json` 缺失/非法/写失败不 panic 且原文件不变；空快照刷新为 no-op。
  - [ ] 启停成功后，`GET /fonts`、`GET /fonts/{family}` 返回的 `active` 与该路径的注册表真值一致（Windows 走 `activation::is_active` 探针，非 Windows 走 `state.deactivated`）。
  - [ ] 一次写入只刷新受影响的字面：不得触发重扫、不得整表 clone、不得在 `query()` 里新增分配（LB-09 不变量）。
  - [ ] 批量写入中部分路径失败时，成功的照真值刷新、失败的不显示为已生效（不许乐观置位）。
  - [ ] `apiDangerous` 变更后 `api.json.dangerous` 与运行时一致；`startedAt`/`pid`/`port`/`token` 保持不变（切换开关不是重启）。
  - [ ] unhappy path：`api.json` 不存在 / 内容不是合法 JSON / 写入失败时，不 panic、不静默吞掉，走 `diag` 留痕并保持原文件内容不变。
  - [ ] unhappy path：内存快照为空（尚未扫描）时刷新为空操作，不得把空快照当成「全部停用」。
  - [ ] 既有行为不变：`/fonts` 分页、`/health` 轮询性能、`apply_snapshot` 语义、启停登记口径（`activation::sync_batch`）一律不动。
- Non-Goals: 不改任何落盘格式（`state.json` / `api.json` 字段集合不变）；不新增 API 路由；不新增依赖；不改前端；不整理 `fonts.rs` / `api.rs` 其它旧代码；不动 `activation.rs`。
- Constraints: 权限点与路由鉴权表不动（LB-05 的 `PERMS` / `perm_for` 一行不改）；刷新只在写路径发生，禁止把开销搬进 `query()`；日志不得记录令牌；失败必须可见（`diag` 或 `Err`，不许空 catch）。
- Evidence: G4 `cargo check --locked --all-targets` + G5 `cargo test --lib`（新增单测必须出现且绿）：`refresh_active_only_touches_requested_paths`、`refresh_active_on_empty_snapshot_is_noop`、`api_json_dangerous_upsert_keeps_identity_fields`；G2 `pnpm build`、G3 `pnpm test`、M1 `check-scope.sh`、M2/M3、M6、M15；真机：复用 `.zfm-mcp-test/probe.mjs` 断言 `activate → list_fonts.active=true`（旧版为 false）。
- 受影响文件：`src-tauri/src/services/fonts.rs`, `src-tauri/src/api.rs`, `CHANGELOG-agent.md`, `STATE.md`
- 过期时间：2026-12-30
- 人签：IIEOzo 2026-11-30
