## Feature: 本地字体列表 API 真正只克隆当前页

- Problem: `GET /api/v1/fonts` 当前先 `fonts::query(query, family, None, 0)` 把全部命中字面从内存快照克隆出来，再在 API 层做 license 过滤、统计 total、`skip(offset).take(limit)`。大命中集即便只请求 100 条也会先复制整个结果集，增加临时分配与峰值内存；且 license 过滤在 API 层重复遍历已克隆数组。
- Success Metrics: 同一快照、同一筛选条件下响应 JSON 的 `total/offset/limit/faces` 深度相等；`limit=100`、offset 中段/越界时只克隆至多当前页数量（代码级不变量）；本机 6895 字面快照上 `limit=100` 的延迟 p50/p95 不高于基线（记录原始数值，不承诺固定百分比）。
- Acceptance Criteria: [ ] 新增 `fonts::query_page(q, family, license, limit, offset) -> { total, faces }`，一次遍历完成搜索、family/license 过滤、总数统计和当前页克隆；[ ] 无筛选 / q / family / license / 组合筛选的 `total` 与 page 深度等于旧实现的参考函数；[ ] `total` 始终是过滤后的总数，不是当前页；空结果为 0；offset=0/中间/超过 total、limit=0/默认 100/边界 2000 语义不变；[ ] license 大小写不敏感、精确分类匹配；null/unknown 不被误算；[ ] 路由、`read:fonts` 权限、JSON 字段形状、默认值、上限全部不变；[ ] 空快照/锁失败返回空页而不 panic；[ ] 新增 Rust 单测并由 `cargo test --lib` 覆盖，真机同参数响应与基线深度相等；[ ] 门禁 G1–G7 + M1/M2-M3/M6/M11 + spec 全过。
- Non-Goals: 不改权限表/路由/鉴权中间件；不改 DTO/JSON 字段；不改快照 publish 结构、检索键、前端；不新增依赖；不增加缓存；不做异步索引或倒排；不改其它 fonts 查询调用方语义。
- Constraints: 保持 LB-05 权限/路由不变量与 LB-09 内存快照/检索键不变量；查询必须持有锁一次完成，只 clone 当前页；不得在 query 内重新 to_lowercase 每面字段；不得吞错；不得改变 license 过滤顺序对结果集的影响。
- Evidence: G1–G7、M1、M2/M3、M6、M11、M15；`cargo test --lib` 原始输出点名 query_page 等价矩阵与 API JSON shape；真机 `/api/v1/fonts` 同参数前后响应 JSON 深度相等；记录 `limit=100` p50/p95。
- 受影响文件: `src-tauri/src/api.rs`, `src-tauri/src/services/fonts.rs`, `.spec/api-pagination/spec.md`, `docs/agents/cards/2026-11-30-api-pagination.md`
- 过期时间：2026-12-31
- 人签：IIEOzo 2026-11-30（用户 20:34 明确要求按主控优先级继续优化；该优先级把 A7 列为 A5 之后第二项，视为对本承重墙专项实施意图的批准）
