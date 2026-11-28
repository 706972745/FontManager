# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-28（T02 已提交 `94418db`、T03 已提交 `0ece5ad`、T04 本批提交 · **T05 未开工**）

## 目标（本次会话）

按任务卡 `docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md` 与主理人派单，修插件中心两个缺陷：
① 同名插件重复上传撞三方冲突（T02，**已交付**）；② 插件信息/面板自身不自动更新（T03 面板新鲜度 + 自更新节奏、T04 发布工具链，**均已交付**）。
T05（跨仓收口 + 发 1.4.7）不在本次范围。

## 现状（一句话）

T02/T03/T04 三批全部提交、门禁全绿（前端 543 用例 / Rust 336 + 16 ignored）；**T05 需要的跨仓条件（`AGGREGATE_PAT` 或 ruleset 路径条件）仍未就绪**，1.4.7 尚未发布。

| 项 | 状态 | 证据 |
|---|---|---|
| T02 上传链路 | ✅ 已提交 `94418db` | 见该 commit 与卡片 §7.1 |
| T03 清单生成时间上屏 | ✅ 已提交 `0ece5ad` | `ago(manifestSeconds(generatedAt, fetchedAt))`；`Cache.generatedAt` 解析→落盘→上屏三处齐 |
| T03 顺手修的秒/毫秒 bug | ✅ | `ago()` 吃秒而调用点传毫秒 → 恒「刚刚更新」；只改调用点，函数体未动 |
| T03 陈旧提示 | ✅ | `STALE_HINT_MS = 30 分钟` + `updatedStaleHint` ×9 语言 |
| T03 自更新节奏 | ✅ | `PANEL_CHECK_TTL_SECS = 6*3600`；`PANEL_UPDATE_BUSY` + `PanelUpdateGuard`；`useWorkshopPanelAutoUpdate` 首次 60s / 每小时 |
| T03 Rust 契约 | ✅ 未动 | `PanelUpdateOutcome` 字段与 `#[tauri::command]` 签名一行未改（不碰 S5） |
| T04 `tools/panel-meta.mjs` | ✅ | `buildMeta` 无「传 sha」口子；版本严格递增；`current` 缺失 fail closed |
| T04 构建脚本 | ✅ | `--version` / `--meta-in` / 写 meta / 令牌自检（写盘前，命中即 exit 1） |
| T04 三条自测 | ✅ | 1.4.6 失败 · 1.0.0 失败 · 1.4.7 成功（`meta.sha256 == sha256sum` = `cf377550…ef7a`，177041 字节） |
| G1 `pnpm i18n:check` | ✅ | `OK` |
| G2 `pnpm build` | ✅ | `✓ built in 6.24s` |
| G3 `pnpm test` | ✅ | `tests 548 / pass 547 / fail 0 / skipped 1`（R6 +2） |
| G4 `cargo check --locked --all-targets` | ✅ | `Finished dev profile [unoptimized + debuginfo] target(s) in 5.42s` |
| G5 `cargo test --lib` | ✅ | `338 passed; 0 failed; 16 ignored`（336 → 338 = R2 的两条锁测试） |
| G6 `check-silent-paths` | ✅ | `FAIL 0 · WARN 2 · PASS`（存量） |
| G7 `route-c --assert-on` | ✅ | `on` |
| M1 `check-scope` | ✅ | T03 `通过：9 个改动文件` / T04 `通过：3 个改动文件`，均 EXIT 0 |
| M2 `check-deps` | ✅ | `PASS`（无依赖变化） |
| M3 `check-silent-errors` | ✅ | `PASS` |
| M15 `triage` | ✅ | T03 `slow（S3 跨边界 + S7 9 文件/790 行）`；T04 `fast（3 文件/329 行）` |
| `check-doc-freshness` | ✅ | 90 条路径引用，无失效 |
| `apply-upload.yml` 抽出 | ✅ 仓库外 | `spaces/2026_11_28_11-55-21/apply-upload.yml`，262 行 / 13845 字节，PyYAML 通过，**未进本仓** |
| T05（AGGREGATE_PAT / ruleset / 发 1.4.7） | ⛔ 未开工 | 需维护者授权与跨仓操作 |
| 返修批 R1–R4（QA 对抗回归后） | ✅ 已修 | R1 连点双发 → `createUploadGate()`；R2 互斥补两条锁测试（336→338）；R3 加 `HIGHEST_PUBLISHED=1.4.6` 硬下限；R4 可见时 5 分钟兜底刷新 |
| 返修 R6（QA 第二轮） | ✅ 已修 | 兜底刷新按失败时刻退避 15 分钟（`refreshBackoff.ts`），不再被一次断网永久打死 |
| 面板 1.4.7 发布前构建 | ✅ 产物就绪 | `177231` 字节 / `e0221630…2326e`，`sha256sum` 与 meta 逐字相同，令牌零命中；产物在仓库外 `软件迭代/_tmp/workshop-panel-out/`，**未上传** |

## 已做决策

1. **T04 单独成批判级为 fast**（卡片 §7 预判 slow 是按「T03+T04 合并」估的 S3 五桶）。分批提交后 T04 只有 `tools/` + `tests/`，不命中 S3/S7 —— 这是纪律的收益，不是判级变松。
2. **面板版本闸门「等于也拒」**：1.4.6 真发布过又回退，客户端只装「严格大于本机」（`workshop.rs` 的 `remote > local`），再发 1.4.6 会让那批机器**永远**收不到更新。下一次发布只能 ≥ 1.4.7。
3. **旧缓存 `generatedAt` 缺失 → `null`**，界面回落 `fetchedAt`（向后兼容，不报错不白屏）；主程序那份 index 缓存**不扩 IPC 契约**（避 S5），所以从它恢复时 `generatedAt` 记为 `null`，等下一轮网络回来就有了。
4. **令牌自检只扫 html/js/css**：字体/图片里的 `ghp_` 字节巧合会造成随机假红；公开 `GITHUB_CLIENT_ID`（`Ov23li…`）**不进**黑名单。
5. **in-flight 互斥用 RAII guard**：`PanelUpdateGuard` 的 `Drop` 解锁，任何提前 `return`（TTL 命中 / 取元数据失败 / 装失败）都不会留下一个永远为 `true` 的锁把自动更新彻底卡死。

## 下一步（离开本会话前的交接）

1. **T05 的前置仍缺**：`AGGREGATE_PAT` 是否 admin 身份、ruleset 是否支持 file path 条件 —— 两者都只能在网页上确认（卡片 §8 第 1/2 条）。没有它，清单仍会卡在 `chore(index):` PR 上等人点。
2. **发 1.4.7 的顺序不能反**：先 `gh release upload panel-fm.zip` 再传 `panel-fm-meta.json`（反了会被 `sync-panel-meta.yml` 的 sha 校验判红）；随后把仓库根 `panel-fm-meta.json` 更新成逐字节相同那份。
3. **`apply-upload.yml` 落地**：文件已在仓库外备好（262 行），落进 `Manager-Workshop/.github/workflows/` 需要能绕 ruleset 的管理员 PAT —— 与上一条是同一个 secret。

## 约束（本卡）

- 不碰 `src/App.tsx`（LB-08）、`fontStore.ts`、`api.rs`、`installer.nsi`、`.github/workflows/*`、registry 仓
- 禁止新增/升级依赖；禁止空 catch；不许为绿改既有断言（`tests/workshopFreshness.test.ts:104` 的 `ago()` 逐字断言仍在）
- 面板产物不得含令牌；`GITHUB_CLIENT_ID` 不算令牌

## 上下文健康度

T02/T03/T04 全部交付且全绿，未完成事务只有 **T05（跨仓 + 发布 1.4.7）**，且它卡在维护者侧的两个网页确认上。
接手顺序：`AGENTS.md` → `STATE.md`（本文件）→ 任务卡 `docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md` §7.1 / §7.3（判级与门禁原始输出）。
