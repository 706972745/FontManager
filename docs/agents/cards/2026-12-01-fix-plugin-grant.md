# 任务卡：修复「无法单独给插件授权」（判权大小写不一致）

> 来源：用户 2026-12-01 报「设置 → 插件与集成 → 本地 API → 允许谁做重大操作」无法单独给某个插件授权，
> 勾选后复选框立刻变回未勾、插件请求仍 403；同日指令「修复完成后覆盖 2.9.0 上传 GitHub」。
- 通道：fast（单点判权比较 + 一处前端勾选态；无 schema / DTO / 数据迁移；不碰渲染守卫与动效令牌）
- 写入范围: `src-tauri/src/api.rs`, `src/components/SettingsOverlay.tsx`, `.gitattributes`, `tests/apiAllowCaseInsensitive.test.ts`, `docs/agents/cards/2026-12-01-fix-plugin-grant.md`, `docs/qa/round2/verify-allow-fix.md`
- 允许新增: `tests/apiAllowCaseInsensitive.test.ts`, `docs/agents/cards/2026-12-01-fix-plugin-grant.md`, `docs/qa/round2/verify-allow-fix.md`
- S8=否
- 验收标准：
  1. 插件令牌（`scope.name` 为大写 id，如 `FM-ADOBE-FONT`）在 allow 含小写 `fm-adobe-font` 时放行；反方向（allow 大写、请求小写）也放行。
  2. 类级别语义不变：`mcp` / `mcp:*` 放行全部 `mcp:xxx`，`api` / `api:*` 同理；allow 为空时一律拒绝。
  3. 设置页勾选态大小写不敏感，勾选后保持勾上；插件行仍显示原始 `p.id` / `p.name`。
  4. 新增 Rust 单测与前端契约测试；两处均在回退修复后变红（Revert 验证）。
  5. 工作区行尾统一 LF（`.gitattributes` 锁 `*.ts/*.tsx/*.css/*.json/*.rs/*.mjs`），`batchDE_contract` 的 E-003 / E-008 不再假红。
- 证据要求：`cargo test --lib`（含新用例）、`node --test tests/apiAllowCaseInsensitive.test.ts`、全量 `npm test`、`npm run build`、M1/M2-M3/M6 原始输出。
- 禁止：改 DTO / schema / 依赖 / 版本号 / 动效令牌；改判权的**语义**（只改大小写比较）；动 `docs/agents/` 下除本卡外的治理文件；任何未列文件。
- 越界后果：任务整体打回（M1 机械检查）。

## 根因摘要

1. **写**：`src-tauri/src/lib.rs:3541` 的 `api_set_dangerous_allow` 把 client 转小写存 → prefs 里是 `fm-adobe-font`。
2. **读身份**：`api.rs::client_name` 对插件令牌直接返回 `scope.name`（原样大写），只有 `app` 作用域走 `normalize_client`。
3. **判权**：`api.rs::client_allowed` 用 `cfg.allow.contains(who)`，严格区分大小写 → 大写 who 永远匹配不到小写 allow。
4. **前端**：`SettingsOverlay.tsx` 的 `includes(c.id)` 同样严格，而 `apiStatus()` 返回小写 → 勾选后立刻显示未勾。

四处口径必须一起改成「小写存储 + 大小写不敏感比较」，只改一处仍然失效。
