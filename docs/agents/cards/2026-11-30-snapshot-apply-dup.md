# 任务卡：`apply_snapshot` 不再启用同名重复副本（P0）

> 来源：`.zfm-mcp-test/REPORT.md` §七 N2 —— 2026-11-30 实测：对「刚建的自身快照」执行 `apply_snapshot`，返回 `{"activated":130,...}`，`activation.log` 里 130 条 `activate ok`，其中 101 条落在 `字体库\54.library\images\*.info\`，注册表出现 `(2)` 后缀同名项。
> 这是上一张卡（`2026-11-30-mcp-hardening`）§5 转来的第 1 条，用户 2026-11-30 指示继续修复。

- 通道：fast（见 §4）
- 写入范围：`src-tauri/src/services/snapshot.rs`, `CHANGELOG-agent.md`, `STATE.md`
- 允许新增：`docs/agents/cards/2026-11-30-snapshot-apply-dup.md`
- S8=否
- 验收标准：
  1. 对「当前启用集合」新建的快照立刻应用，`activated` 与 `deactivated` 均为 **0**，`activation.log` 不新增 `activate ok` 行。
  2. 同一 PostScript 名（`face_key` 相同）的多份副本里，只要已有一份处于启用状态，其余副本**不得**被启用。
  3. `missing` 语义不变：快照里系统字体不算缺失，找不到的非系统字体照旧计数。
  4. 真正的差异仍要执行：快照里有、当前全都没启用的字族会被启用（一份，不是每份副本各一次）。
  5. 同一次应用里同一个 `path` 只会出现在 `to_activate` / `to_deactivate` 各至多一次（`.ttc` 多字面共路径，过去会把 `faces` 计数放大）。
  6. 既有行为不变：系统字体一律跳过；库内不在快照里的字体照旧停用。
- 证据要求：G4 `cargo check --locked --all-targets`、G5 `cargo test --lib`（新增单测必须出现且绿）、G3 `pnpm test`、G2 `pnpm build`、M1 `check-scope.sh`、M2/M3、M6、M15；另有**真机复跑**：`node .zfm-mcp-test/writepath.mjs` 的 apply 段必须给出 `activated=0`。
- 禁止：改 `api.rs`（LB-05）/`services/fonts.rs`（LB-09）/前端；改快照落盘格式；加依赖；顺带重构 `activation.rs`。

## 1. 现象与根因

`services/snapshot.rs::create` 用 `fonts::face_key(f)`（PostScript 名优先）**去重**，同名的多份副本只留先出现的那一份进 `entries`；而 `apply` 判断「在不在快照里」用的是

```rust
let in_snap = keys.contains(&key);
```

—— 按**键**匹配，于是所有同键副本都被当成「在快照里」，再看「当前是否启用」（注册表探针）就得出「它该启但没启」⇒ 逐个激活。副本本来就不该单独启用（同样的 PostScript 名，系统只认一份），激活只会往注册表里塞 `(2)` 条目。

## 2. 修法

`apply` 里引入「每个 key 只处理一次」的闸：同键已经有一份处于启用状态、或本轮已经排了要启用，就跳过其余副本。落点建议：

- 把「按 key 判差异」抽成纯函数（输入 = `(key, path, is_system, is_active)` 视图 + 快照键集合），`apply` 只负责取视图、拿注册表真值、拼报告；
- 纯函数内维护 `matched` / `activate_queued` / `deactivate_queued`，两个输出列表都按 `path` 去重；
- 纯函数加 `#[cfg(test)]` 单测：同键三副本（一份已启用）→ 只 0 条启用；同键两副本（都未启用）→ 1 条启用；不同键 → 各按需启用/停用；系统字体不出现；`missing` 计数正确。

为什么抽纯函数：`apply` 本体要 `Store` + 真注册表，没法在单测里跑；抽出来才能用「机械防线」钉住这条回归。

## 3. 影响分析（fast lane 轻量版）

- 直接影响：`apply_snapshot`（HTTP/插件/MCP）与界面「应用快照」共用同一函数 ⇒ GUI 行为同步变化（更正确）。
- 不变量：快照条目仍只记可移植键（PostScript 优先）；系统字体仍跳过；`ApplyReport` 字段不变（`snapshot/activated/deactivated/missing`）。
- 数据与落盘：不改 `state.json` 结构；本轮不手动改任何用户数据。
- 回归项：建快照 → 列表 → 应用（幂等）→ 删除；对一个真实差异快照应用一次再反向应用一次。

## 4. 判级留痕

```
$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-30-snapshot-apply-dup.md
判级：fast（未命中 S1–S12；diff 1 文件/62 行；base=HEAD；rules=S-1.3）
```

第一次跑判出 `slow（S5 契约 mcp 面 + S7 8 文件/1086 行）`，原因是上一张卡（`2026-11-30-mcp-hardening`）的改动还没提交、被算进同一份 diff。按「一个提交只做一件事」先把上一张卡提交（`8c09060`），重跑即 `fast`。

## 5. 本轮不做

1. N1（`list_fonts.active` 写入后不刷新）——落点 `services/fonts.rs`（LB-09）/`api.rs`（LB-05），需三问 + 人签。
2. N3（`api.json.dangerous` 滞后）——`api.rs`（LB-05）。
3. `rate_font` 服务端校验——`api.rs`（LB-05）。

## 6. 收工核对

- [x] 验收 6 条逐条自查（见下）
- [x] 门禁原始输出贴回本卡
- [x] 真机复跑 `writepath.mjs` 默认模式 → `activated=0 / deactivated=0 / missing=0`
- [x] 未动 LB 文件、未加依赖

### 验收自查

| # | 验收项 | 证据 |
|---|---|---|
| 1 | 自身快照立刻应用 → 0/0 | 真机：`{"activated":0,"deactivated":0,"missing":0}`，29 阶段全绿，全量 `active` 零差异 |
| 2 | 同键已有一份启用 ⇒ 其余副本不得启用 | 单测 `same_key_one_copy_active_activates_nothing`（把「已启用」那条故意排在第三位，单遍扫描实现会红） |
| 3 | `missing` 语义不变 | `matched` 只由非系统字面写入，系统 key 仍走 `system_keys` 扣除；单测 `matched_covers_every_resolvable_snapshot_key` |
| 4 | 真差异仍执行、只启一份 | 单测 `same_key_all_inactive_activates_first_copy_only` |
| 5 | 同 path 两个列表各至多一次 | 单测 `different_keys_activate_and_deactivate_dedup_by_path`（`.ttc` 双字面） |
| 6 | 系统字体跳过、库内不在快照里的照旧停用 | 单测 `system_faces_are_never_touched` + `system_copy_of_same_key_satisfies_library_duplicate` |

### 真机 W4 原始输出（29 阶段，摘关键行）

```
OK   preflight: /health — v2.8.6 faces=6895 dangerous=true
OK   preflight: 连接目标（api.json 现读） — pid=38752 port=50589
OK   W1 activate_fonts — faces=1 skippedSystem=0 active=true
OK   W2 deactivate_fonts — faces=1 skippedSystem=0
OK   W3 take_snapshot — name=mcp-wp-mx2px8wr scope=全部已启用
OK   W4 apply_snapshot — report={"activated":0,"deactivated":0,"missing":0,...}
OK   W4 判据：apply 未新增任何启用（P0 签名必须为 0） — 0 条新增启用
OK   W4 结论：P0 复发指纹（新增启用 且 未在 10:20:43 残留清单里） — 0 条
OK   清理：快照列表已复原 — ["fthth","852"] → ["fthth","852"]
OK   终检：全量启用状态零残留 — 0 处差异
OK   终检②：activation.log 无净启用残留 — activate=1 / deactivate=1
```

对照：旧版（2.8.6 安装包）对同一操作是 `activated=130`（101 条落在 `54.library\images\*.info`）。

### 门禁原始输出

```
G1 i18n:check                 OK
G2 pnpm build                 ✓ built in 6.28s
G3 pnpm test                  # tests 573 / pass 572 / fail 0 / skipped 1
G4 cargo check --locked --all-targets   Finished dev profile in 2.06s
G5 cargo test --lib           ok. 345 passed; 0 failed; 16 ignored
G6 check-silent-paths         FAIL 0 · WARN 2 · PASS
G7 route-c --assert-on        on
M2/M3 check-silent-errors     PASS
M6 check-deps                 PASS
M10 wc -l AGENTS.md           81
M11 check-doc-freshness       92 条路径引用，无失效引用
M15 triage                    fast（1 文件/62 行 → 实现后 2 文件/294 行仍在 fast 阈值内）
```

### 本轮踩到的两个坑（写进 CHANGELOG「陷阱」段）

1. **`cargo build --release` 打不出能用的 App**：它不跑 `beforeBuildCommand`，前端资源没嵌进二进制 ⇒ 窗口起来但主界面空白（日志 `15 秒内主界面没被打开（前端可能挂了），已强制显示`）。要真机验证必须用 `tauri build --no-bundle`；而 `tauri build` 又会调用 `pnpm build`（本机 shim 坏）⇒ 先用 corepack 跑 `pnpm build`，再用 `--config '{"build":{"beforeBuildCommand":""}}'` 跳过。
2. **不能用「api.json 是否生成」判断程序是否卡死**：`target/release` 下的 exe 按 `install_dir()` 把数据根放在自己旁边（`target/release/data`），那是个空库、`apiEnabled` 默认关 ⇒ 永远不会有 `[api] 已监听` 与 `api.json`。我据此误判为「环境起不了 GUI」，浪费了两轮。正确判据是「窗口标题 + `/health.faces` 是否等于真实库规模」。

### 遗留（不在本卡）

1. `mcp/README.md` 的「已知限制 1」（apply 会给重复副本多启一份）**仍准确** —— 指的是已发布 2.8.6 的行为；等含本修复的版本发出去后要同步删掉那条。
2. `.ttc` 只收部分字面的快照仍非幂等（第一轮停整条 path、第二轮又启回来），已钉成已知限制用例 `ttc_partial_snapshot_known_limitation_deactivates_shared_path`，收口需先改卡内验收第 6 条。
3. 注册表 27 条 `.info` 存量 `(2)` 残留未清（建议下一张卡专门处理，且要用软件自己的停用流程，不许手删 HKCU 值）。
