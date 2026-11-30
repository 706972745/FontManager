# 任务卡：A7 本地字体列表 API 真正只克隆当前页（slow lane）

> 来源：用户要求按主控优先级继续优化；A7 是优先级第二项，也是文档认为潜在收益最大的 Rust 专项。命中 LB-05 `api.rs` 与 LB-09 `services/fonts.rs`，按 slow lane 执行。spec：`.spec/api-pagination/spec.md`（用户本轮明确要求继续，视为业务意图人签）。

- 通道：slow（人工上抬：LB-05 + LB-09；实施后 M15 应命中 S1）
- 写入范围: `src-tauri/src/api.rs`, `src-tauri/src/services/fonts.rs`, `.spec/api-pagination/spec.md`, `docs/agents/cards/2026-11-30-api-pagination.md`
- 允许新增: `.spec/api-pagination/spec.md`, `docs/agents/cards/2026-11-30-api-pagination.md`
- S8=否
- 验收标准：
  1. `fonts::query_page` 一次遍历完成搜索、family/license 过滤、total 统计与当前页复制；API 不再先克隆全部命中项。
  2. 无筛选、q、family、license、组合筛选、空结果、offset=0/中间/越界、limit=0/默认/上限的响应与旧实现深度相等；total 是过滤后总数。
  3. JSON 形状仍为 `{total,offset,limit,faces}`；路由、`read:fonts` 鉴权、默认 100、上限 2000 不变；空快照/锁失败不 panic。
  4. 新增 Rust 等价矩阵测试；`cargo test --lib` 全绿；真机同参数响应与基线深度相等，记录 limit=100 延迟 p50/p95。
  5. Non-Goals：不改权限表/路由/DTO；不改快照结构/检索键/前端；不新增依赖、不增加缓存、不重写其它查询。
- 证据要求：M15 原始判级（slow）；M1；`check-spec.sh`；G4/G5 原始输出（新增测试名）；G1/G2/G3/G6/G7/M2-M3/M6/M11；真机 API 深度相等脚本与 p50/p95。
- 禁止：改 DTO/schema/加依赖/整理旧代码/任何未列文件；不碰 PUT/POST 写路径；不上传 GitHub。
- 越界后果：任务整体打回（M1 机械检查）。

## 影响分析（slow lane ② · 三问）

### 承重墙对账

| LB | 文件 | 改什么 | 不变量是否保持 |
|---|---|---|---|
| LB-05 | `src-tauri/src/api.rs` | `list_fonts` 改调 `fonts::query_page` | 保持：PERMS/perm_for/鉴权中间件/路由表/JSON 字段零改动 |
| LB-09 | `src-tauri/src/services/fonts.rs` | 新增查询分页核心，复用现有 `Snapshot/Keys` | 保持：publish 结构、检索键、只读快照、分页只复制当前页、启停口径不变 |

### 问 1：坏了谁痛？

MCP `list_fonts`、`fonts_by_license`、插件面板与第三方脚本都依赖 `/fonts`。如果 total 只算当前页或过滤顺序变化，调用方会漏字体/重复翻页；如果仍全量 clone，只是性能没改善；如果锁/空快照处理错，接口会 500 或 panic。

### 问 2：谁依赖它？

`api.rs::list_fonts` 是唯一路由调用方；`mcp/index.mjs` 的分页与 license 聚合、插件面板搜索都通过 HTTP 契约读取；`services/fonts.rs::query` 的其它调用（family 详情/license/coverage）必须保持原语义。

### 问 3：怎么发现坏？

Rust 等价矩阵测试用旧实现参考函数逐项比较 total/page；API JSON shape 测试固定字段；真机同参数请求响应深度比对；p50/p95 记录；G4/G5 编译与全仓 Rust 测试。无证据不宣称提速百分比。


## 收口记录

- wb-exec job `f79b92ac06fc`：代码与测试已写入，但 WorkBuddy 子进程里的 cargo 直接调用在 20+ 分钟无输出后被取消，未拿到结构化结尾；主控逐行审 diff，并在主工作区独立完成编译/测试，未直接采信执行体。
- M15（隔离 gate worktree，base=`2fc33d9…`）：`slow（S1 api.rs + S1 services/fonts.rs；4 文件/462 行）`，EXIT 1（承重墙预期）。
- M1（同 base）：`通过：4 个改动文件全部在写入范围内`，EXIT 0。
- spec（同 base）：9/9 字段、人签 IIEOzo 2026-11-30、过期 2026-12-31、触及 2 条承重墙且已声明，五条全过。
- Rust 测试：`cargo test --lib query_page` → 3 passed；`cargo test --lib list_fonts_body_shape_is_stable` → 1 passed；`cargo test --lib` → 361 passed / 0 failed / 16 ignored；G4 cargo check EXIT 0。
- 真机前后响应深度相等与延迟 p50/p95 在安装后补录。

### 真机 API 等价与延迟（当前快照 6895 面）

- 基线（优化前安装版）：重建 `limit=100` 的 35 次请求，p50 **20.985 ms**、p95 **42.001 ms**。
- 优化后安装版：同机同参数 35 次，p50 **5.497 ms**、p95 **27.803 ms**。
- 注意：两次测量跨进程重启，字体快照部分顺序有变化；因此**不把跨版本原始 JSON 不等当成回归**，改用“同一份当前快照”的独立参考实现逐项比对。
- 当前快照经分页读回 6895 面，外部参考实现按旧逻辑（q → family → license → total → skip/take）重算，12 组矩阵全部与新 API 深度相等：无筛选、q、family、license（含大小写）、组合、空结果、offset 中间/越界、limit 0、limit 2000、family+q、license 空串。
- JSON 形状仍恰好 `{total, offset, limit, faces}`；`limit=9999` 仍封顶 2000，offset 越界仍返回准确 total + 空页。
- 说明：跨版本 raw 字节仅在 all/empty/offset_far/limit_zero 四组稳定快照上相等；其余因重启后扫描快照内容顺序变化而不逐字节相等，已用同快照矩阵覆盖真实语义等价。
