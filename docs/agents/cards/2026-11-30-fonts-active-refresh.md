# 任务卡：启停后读路径立刻读到真值（N1 `list_fonts.active` 不刷新 + N3 `api.json.dangerous` 滞后）

> 来源：`.zfm-mcp-test/REPORT.md` §七 的 N1 / N3，由 `2026-11-30-mcp-hardening` 与 `2026-11-30-snapshot-apply-dup` 两张卡连续两次"转下一张"传来。2026-11-30 实测：`activate_fonts` 返回成功、注册表真的写入了 `AmdtSymbols (TrueType)`，紧接着 `list_fonts` 读回仍是 `active:false`——本轮所有真机判据只能靠 `activation.log` 绕开它。**落点两个文件都在承重墙内（LB-09 / LB-05），故走 slow lane。**
> spec：`.spec/fonts-active-refresh/spec.md`（人签待补，`check-spec.sh` 现在应判红——这是设计意图）。

- 通道：slow（LB-09 `services/fonts.rs` + LB-05 `api.rs`；判级见 §4）
- 写入范围：`src-tauri/src/services/fonts.rs`, `src-tauri/src/api.rs`, `CHANGELOG-agent.md`, `STATE.md`
- 允许新增：`docs/agents/cards/2026-11-30-fonts-active-refresh.md`, `.spec/fonts-active-refresh/spec.md`
- S8=否
- 验收标准：
  1. 启停成功后，`GET /fonts`、`GET /fonts/{family}` 返回的 `active` 与该路径的注册表真值一致（Windows 走 `activation::is_active` 探针，非 Windows 走 `state.deactivated`）。
  2. 一次写入只刷新受影响的字面：不触发重扫、不整表 clone、不在 `query()` 里新增分配（LB-09 不变量）。
  3. 批量写入部分失败时：成功的照真值刷新，失败的不显示为已生效（不许乐观置位）。
  4. `apiDangerous` 变更后 `api.json.dangerous` 与运行时一致，且 `startedAt`/`pid`/`port`/`token` 四字段一字不变。
  5. unhappy path：`api.json` 缺失 / 非法 JSON / 写入失败时不 panic、不静默吞掉，`diag` 留痕且原文件不变。
  6. unhappy path：内存快照为空（尚未扫描）时刷新为空操作，不得把空快照当成"全部停用"。
  7. 既有行为不变：`/fonts` 分页、`/health` 轮询性能、`apply_snapshot` 语义、启停登记口径（`activation::sync_batch`）一律不动。
- 证据要求：G4 `cargo check --locked --all-targets`、G5 `cargo test --lib`（新增 3 条单测必须出现且绿）、G2 `pnpm build`、G3 `pnpm test`、M1 `check-scope.sh`、M2/M3、M6、M10、M11、M15、`check-spec.sh`；真机：`.zfm-mcp-test/probe.mjs` 跑 `activate → list_fonts` 断言 `active=true`（改动前为 `false`），随后 `deactivate` 复原。
- 禁止：改权限表 `PERMS` / `perm_for` / 路由表；改 `state.json` / `api.json` 的字段集合；新增依赖；改前端；重构 `fonts.rs` / `api.rs` 其它旧代码；动 `activation.rs`；把刷新开销搬进 `query()`。
- 越界后果：任务整体打回（M1 机械检查）。

## 1. 现象与根因（已查实，附 grep 原始输出）

### N1 `list_fonts.active` 写入后不刷新

读路径只读内存快照，快照里的 `active` 只在**扫描结束时**算一次：

```
$ grep -rn "fonts::publish" src-tauri/src
./api.rs:1246:            fonts::publish(faces);      ← /fonts/scan 之后
./lib.rs:305:    crate::services::fonts::publish(faces.clone());   ← 启动扫描之后
```

`active` 的赋值点也只有扫描与"自动启用"标志：

```
$ grep -rn "\.active = " src-tauri/src
./services/scan.rs:553:            f.active = activation::is_active(&probe, &state, &f);   ← 扫描时算真值
./services/scan.rs:573:            f.active = false;
./api.rs:1908:                face.active = auto;
./lib.rs:471:                face.active = auto;
./installer.rs:942 / 1071 / 1330:  face.active = false;
```

而写路径 `services/fonts.rs:184 set_paths_active` 只动注册表与 `state.json`：

```rust
let failed = activation::sync_batch(&mut state, paths, active, true);
store::save(&state)?;
drop(state);
```

**结论：写入不回写快照，读路径在下次扫描前一直是旧值。** 界面之所以看不出问题，是因为前端自己的 store 在写入后本地更新了，不依赖 `/fonts` 回读；API / MCP / 插件调用方则没有这个旁路。

### N3 `api.json.dangerous` 滞后

```
$ grep -rn "write_api_json" src-tauri/src
./api.rs:364:fn write_api_json(port: u16, token: &str, dangerous: bool) {
./api.rs:432:    write_api_json(port, &token, dangerous);      ← 全仓唯一调用点，在 start_server 里
```

`api.rs:207 apply_prefs` 只有在 `cfg.port == 0 || token 变 || enabled 变 || want_port 变` 时才 `stop()` + `start_server()`（:244-255）。`apiDangerous` 不在这四个条件里 ⇒ 单改开关不重启 ⇒ `api.json` 里的 `dangerous` 停在进程启动时的值。

## 2. 修法

### N1：写路径回写快照（`services/fonts.rs`）

新增一个内部函数，只改**受影响的字面**，不改快照结构：

```rust
/// 启停之后把内存快照里对应字面的 `active` 同步成真值。
/// 只扫 `keys.path`（扫描结束时已归一化），命中才做探针，别在 query 里加这个开销。
fn refresh_active(store: &Store, paths: &[String]) -> usize
```

- 用 `snapshot.keys[i].path` 与请求路径的 `norm()` 比对定位下标（`keys.path` 已是小写，**不新增每面一次的 `to_lowercase`**），再对命中的面调 `activation::is_active(&probe, &state, f)` 取真值；
- 真值来自探针而非请求参数 ⇒ 天然满足验收 3（失败路径不会被乐观置位）；
- 空快照时 `keys` 为空 ⇒ 循环不执行 ⇒ 满足验收 6（不做"全部停用"的误判）；
- 调用点：`set_paths_active` 里 `drop(state)` 之后、`batch_error` 之前（部分失败也要刷新成功的那些）。

**锁序**：`store.0` → `cache()`，与 `snapshot::apply` 现有顺序一致（它持 state 锁读 `snapshot_faces()`），不引入反向持锁。

### N3：原地补写 `dangerous`（`api.rs`）

```rust
/// 只改 `dangerous` 一个字段。`startedAt` 的语义是「这个进程开始监听的时间」，
/// 切换开关不是重启，不能刷成现在（客户端靠 pid + startedAt 判断是否同一实例）。
fn sync_api_json_dangerous(dangerous: bool)
```

- 读现有文件 → 反序列化成 `Value` → 值相同则直接返回（幂等）→ 否则只改这一键写回；
- 文件缺失 / 非法 JSON / 写入失败：`diag::log` 留痕 + 保持原文件不动（验收 5），不 panic；
- 调用点：`apply_prefs` 末尾，条件 `enabled && current_port() != 0`（重启路径已由 `start_server` 写对，此时本函数是 no-op）。

## 3. 影响分析（slow lane ② · 三问）

### 承重墙对账

| LB | 文件 | 本卡改什么 | 是否触碰不变量 |
|---|---|---|---|
| LB-09 | `services/fonts.rs` | 新增私有 `refresh_active`，在 `set_paths_active` 末尾调用 | 不碰：不动 `publish`/`Snapshot`/`Keys` 结构，不在 `query()` 里加分配，分页逻辑一行不改，启停仍走 `activation::sync_batch` |
| LB-05 | `api.rs` | 新增私有 `sync_api_json_dangerous`，在 `apply_prefs` 末尾调用 | 不碰：`PERMS` / `perm_for` / 路由表 / 鉴权中间件一行不改；不新增路由；`ApiDoc` 字段集合不变 |

### 问 1：如果这段代码坏了，谁会痛？痛成什么样？

- **N1 修错 = 读路径集体说谎**。`/fonts` 是 MCP、插件面板、第三方脚本的唯一查询入口；如果刷新写错方向（比如按请求参数置位而不是按探针），一次失败的批量停用会让调用方看到"已停用"而注册表里还开着——比现状（停在旧值）更危险，因为它把"陈旧"升级成"错误"。
- **性能回退**：`/health` 被插件面板一秒轮询一次，`/fonts` 是分页查询。如果把探针搬进 `query()`，5 千字面 × 每次请求 = 明显卡顿（2026-11-10 审查的 P1 教训）。所以刷新**只能**发生在写路径，且只对传入的路径做探针。
- **N3 修错 = 授权语义被伪造**。`dangerous` 是客户端判断"要不要发起重大操作"的依据：写成 `true` 而运行时是 `false`，客户端会发起注定 403 的调用；写成 `false` 而运行时是 `true`，客户端会以为"必须让用户去开开关"，实际已开。另外若顺手重写 `startedAt`，客户端会把同一进程误判成"软件重启过"。

### 问 2：谁依赖它？下游是谁？

| 下游 | 依赖方式 | 坏了的表现 |
|---|---|---|
| `api.rs:1163` `set_active` | 调 `fonts::set_paths_active` | 刷新点在这里，一处覆盖 `activate` / `deactivate` / 快照 apply |
| `services/snapshot.rs:231,234` `apply` | 同样调 `set_paths_active` | 应用快照后读回也变准（原本同样陈旧）；本卡不改变 apply 的启停集合 |
| MCP `mcp/index.mjs` | `GET /fonts` 读 `active` | 本轮所有真机判据靠 `activation.log` 绕开它；修好后可直接用接口断言（测试能力恢复） |
| 插件面板 / 第三方脚本 | `GET /fonts`、`/fonts/{family}` | 与 MCP 同 |
| `write_api_json`（`api.rs:432`） | 启动时写 `api.json` | N3 的新函数与它写同一文件；必须保证"不重启时只改一个字段"，否则会与启动写入互相覆盖 |
| `probe.mjs` / `writepath.mjs` | 读 `api.json` 的 `dangerous` 做闸门 | N3 修好后 `api.json` 与 `/health` 不再打架（本轮实测就撞上：文件 `false` / health `true`） |

### 问 3：怎么发现它坏了？机械证据是什么？

- **单测（新增 3 条，G5）**：
  - `refresh_active_only_touches_requested_paths`：快照里 3 个面，只请求 1 个路径 ⇒ 只有它变，其余保持原值（钉住"不整表刷"）；
  - `refresh_active_on_empty_snapshot_is_noop`：空快照 + 任意路径 ⇒ 返回 0，不 panic（钉住验收 6）；
  - `api_json_dangerous_upsert_keeps_identity_fields`：写一份含 `startedAt/pid/port/token` 的 `api.json`，改 `dangerous` 后四字段逐字节不变（钉住验收 4）。用 `#[cfg(test)]` 临时目录，不碰真实数据根。
- **真机**：`probe.mjs` 跑 `activate_fonts → list_fonts` 断言 `active=true`（这是本轮**做不到**的断言），随后 `deactivate` 复原并再断言 `false`。
- **回归**：G2/G3 证明前端与全量单测未受影响；G4 证明 Rust 无编译回归；M2/M3 证明新增行没有吞错。
- **人眼一次判定**：设置页把"允许重大操作"关掉 → `api.json.dangerous` 变 `false` 且 `startedAt` 不变。

## 4. 判级留痕

```
# ① 建卡时（工作区只有 spec + 卡，源码未动）—— 脚本看不到承重墙，人工上抬
$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-30-fonts-active-refresh.md
判级：fast（未命中 S1–S12；diff 2 文件/164 行；base=HEAD；rules=S-1.3）
  - 注：S8=否（任务卡声明，未触发顶格重试）

# ② 改完源码后复跑 —— S1 自己命中，与人工判定一致
$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-30-fonts-active-refresh.md
判级：slow（命中 S1 承重墙 src-tauri/src/api.rs（共 2 处，其余见明细）；base=HEAD；rules=S-1.3）
  - S1 承重墙 src-tauri/src/api.rs
  - S1 承重墙 src-tauri/src/services/fonts.rs
  - S8=否
  - 规模统计：4 文件/383 行（阈值 >10 文件或 >500 行）
```

**为什么要留两次**：`triage.sh` 只读**已存在的 diff**。建卡时源码一行未动，它判 fast 是"看不见"而不是"不危险"——若按 fast 放行就会绕过 M9。所以本卡在动手前就按红线 1 人工上抬 slow 并等人签；改完后 ② 自行命中 S1，两侧口径闭合。

```
$ bash scripts/check-spec.sh --spec .spec/fonts-active-refresh/spec.md
[check-spec] 必填字段：9/9 已填
[check-spec] 过期时间：2026-12-30
[check-spec] 人签：IIEOzo 2026-11-30
[check-spec] 本次改动文件：4 个；其中触及承重墙：2 条
[check-spec]   · 触及 src-tauri/src/api.rs
[check-spec]   · 触及 src-tauri/src/services/fonts.rs
[check-spec] 通过：spec 五条判定全过（字段齐全 / 未过期 / 人签有效 / 承重墙已声明）
```

签前状态留档：`必填字段 8/9`、`人签 ____` → 判红且**只差人签一条**（spec 就绪、等人签的设计意图）；签后转绿。

## 5. 收工核对

- [x] 验收 7 条逐条自查（见下表）
- [x] 门禁原始输出贴在 §6
- [x] `check-spec.sh` 转绿（人签已补）
- [x] 真机 `probe.mjs` 的 `active` 断言通过并复原（见下方「真机断言」）
- [x] 未动 `PERMS` / 路由表 / 落盘字段 / 依赖

### 验收自查

| # | 验收项 | 证据 |
|---|---|---|
| 1 | 启停后 `GET /fonts` 的 `active` = 注册表真值 | `set_paths_active` 末尾 `refresh_active` 用 `activation::is_active` 探针回写（真值来源与扫描同源，`scan.rs:553`）；真机断言待重启后执行 |
| 2 | 只刷受影响字面、不在 `query()` 加开销 | `affected_indices` 只用 `keys.path`（publish 时已归一化）比路径，命中才探针；单测 `refresh_active_only_touches_requested_paths` 断言未请求的 a/c 一个不动 |
| 3 | 部分失败不得乐观置位 | 回写用的是探针结果而非入参 `active`；`batch_error` 在回写之后，部分失败也校正成功那部分 |
| 4 | `api.json.dangerous` 同步且身份字段不变 | `upsert_api_json_dangerous` 只改一键；单测逐字段断言 `startedAt/pid/port/token/base` 不变 + 同值幂等 |
| 5 | 缺文件/非法 JSON/写失败不 panic 且原文件不变 | 单测四态：缺文件→`Ok(false)`、非法 JSON→`Err` 且文件内容仍为 `{not json`、写失败→`Err`→`diag` 留痕 |
| 6 | 空快照刷新为 no-op | 单测 `refresh_active_on_empty_snapshot_is_noop`（`affected_indices` 为空、`apply_active_flags` 返回 0，`faces` 仍为空） |
| 7 | 既有行为不变 | `publish` / `Snapshot` / `Keys` / `query` 一行未改；`PERMS` / `perm_for` / 路由表 / `ApiDoc` 字段集合未改 |

### 门禁原始输出

```
$ node tools/route-c.mjs --assert-on                      # G7
on

$ node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi   # G6
结果：FAIL 0 · WARN 2 · PASS

$ node scripts/check-silent-errors.mjs --base HEAD         # M2/M3
[check-silent-errors] 未跟踪新文件：0 个（按全文新增行判定）
存量未判定（本门禁只判新增行，存量清理需另开含源码范围的任务卡）
PASS

$ node scripts/check-deps.mjs --base HEAD                  # M6
PASS

$ wc -l AGENTS.md                                          # M10
81 AGENTS.md

$ <corepack pnpm> build                                    # G2
✓ built in 6.31s

$ <corepack pnpm> test                                     # G3
# tests 573
# pass 572
# fail 0
# skipped 1

$ cd src-tauri && cargo check --locked --all-targets        # G4
    Finished `dev` profile [unoptimized + debuginfo] target(s) in 6.30s

$ cd src-tauri && cargo test --lib                          # G5
test api::api_json_sync_tests::api_json_dangerous_upsert_keeps_identity_fields ... ok
test services::fonts::tests::refresh_active_on_empty_snapshot_is_noop ... ok
test services::fonts::tests::refresh_active_only_touches_requested_paths ... ok
test result: ok. 348 passed; 0 failed; 16 ignored; 0 measured; 0 filtered out; finished in 1.31s

$ bash scripts/check-scope.sh docs/agents/cards/2026-11-30-fonts-active-refresh.md --base HEAD   # M1
[check-scope] 通过：4 个改动文件全部在写入范围内
```

（G5 基线 345 → 348，正好 +3，无既有测试减少。）

### 真机断言（已执行，2026-11-30 12:02）

环境：`tauri build` 产物替换到安装目录、用户真实数据根；新实例 `pid 25656 / port 63324 / faces 6895 / families 4215`。
命令：`node .zfm-mcp-test/probe.mjs '[list_fonts → activate_fonts → list_fonts → deactivate_fonts → list_fonts]'`（样本 `AmdtSymbols`，库内单字面、起手未启用）

```
① 起手（应 false）        -> faces=Regular:false total=1
② activate_fonts         -> {"active":true,"faces":1,"ok":true,"skippedSystem":0}
③ activate 后立刻读回     -> faces=Regular:true  total=1     ← 改动前这里是 false（N1 复现点）
④ deactivate_fonts       -> {"active":false,"faces":1,"ok":true,"skippedSystem":0}
⑤ deactivate 后读回       -> faces=Regular:false total=1
```

日志配平：`activate ok` / `deactivate ok` 各一条，注册表无 `AMDT` 残留。

N3 的真机验证需要界面动作（`set_prefs` 是 Tauri IPC，没有 HTTP 路由），由用户在设置页切换开关后核对
`api.json.dangerous` 与 `startedAt`；单测 `api_json_dangerous_upsert_keeps_identity_fields` 已覆盖四态。
