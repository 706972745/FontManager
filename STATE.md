# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-30 16:20（MCP 1.5.0 第五轮修复完成，门禁全绿，两仓待推）

## 目标（本次会话）

同事 15:03 的 140 条 MCP 全量实测（`spaces/2026-11-30-15-03-14/_fm_test/`，134 PASS / 6 FAIL，P1×2 + P2×6）→ 用户 15:40 指示：「看完后修复需要修复的内容，修复完成后上传。」

## 现状（一句话）

两条 P1（license 白名单、运行中安装留半更新）与四条 P2/文档项全部修复，`mcp/index.mjs` 1.4.0 → **1.5.0**；单测 42 → **57** 条全绿、全仓 **611** 条（pass 610 / fail 0 / skip 1 既有）、G1–G7 + M 系列全 PASS；两仓提交与推送待收口。

| 项 | 状态 | 证据 |
|---|---|---|
| B1 license 对齐真值 | ✅ | 真机 `free` → 1141 面 / 242 族（168+74，交集 0）、`breakdown{957,184}`、`coverage{6895,6570,325}` |
| B2 运行中安装 | ✅ | 隔离假 API：D1 停用→轮询→重试→恢复（install 2 次）；D2 超时 2843ms / install **1** 次；D3 无目录时 enable **0** 次 |
| B7 装完复核 | ✅ | 返回 `verified:true`，版本不一致给 `warning`（`still` → 仍，已改） |
| B3/B6/B4 | ✅ | 瘦身 10 字段含 `running`；局部快照口径；apply 耗时警告 |
| B8 版本一致 | ✅ | `mcp/package.json` 与 `SERVER_INFO` 都 1.5.0 |
| running 漏报闸门（QA P3-1） | ✅ | 三态 `=== false` 才算停；漏报 → 轮询到 timeout、**不重试**（回退即红） |

## 已做决策

1. **`free` 保留为聚合别名**（= `free_commercial` + `free_personal`），不直接删：老文档/老 Prompt 全在用 `free`，删掉等于把「沉默的空」换成「突然失败」。
2. **`timelimited` 直接拒绝**：服务端没有这个分类（恒为空），继续接受就是继续沉默撒谎。
3. **`fonts_by_license` 必须报 `coverage`**：四类合计 ≠ 全库时（6895 vs 6570），调用方要知道「还有 325 面查不到」，而不是以为分类完整。
4. **安装重试只做一次**，且必须**轮询到 `running === false`** 才覆盖；`running` 缺失**不算**已停（QA 实测 `!== true` 会在 66ms 内重试，进程还活着）。
5. **复核不许替服务端猜**：`running` 没给就报 `null` + `runningKnown:false`，不说「没在跑」。
6. **不加新工具**：B5 列的 `font_detail` / 收藏 / 标签 / 回收站等缺口留作下一张卡（工具数保持 16）。

## 下一步（交接）

1. **B5 覆盖面**：66 条路由只包了 16 个工具；优先补 `font_detail`（`GET /fonts/{family}`）与 `favorite_font`（`PUT /curation/favorite`，服务端已有、MCP 未暴露）。
2. **B4 根因**：`apply_snapshot` 大批量 0.34 s/字面，客户端 120 s 超时会掐在中间 —— 需服务端改成后台 job（`GET /jobs/{id}` 机制已有），MCP 侧改轮询。
3. **服务端 `license` 数据**：325 面 `copyrightClass` 为空；`free_commercial/free_personal` 的推断逻辑在 Rust 侧，MCP 只能如实报缺口。
4. **`/fonts/families` 加 `?q=&limit=&offset=`**：现在每次仍拉 66KB 再裁。
5. **`rate_font` 服务端校验**（`api.rs`，LB-05）：直连 HTTP `stars=6` 仍会删评分。

## 约束

- 不碰 `src-tauri/`（本轮全部是 MCP 层）；MCP 零依赖，只用 `node:` 内置。
- 2.8.7 五处版本号不动，不重打 tag、不重跑 release；MCP 脚本不随安装包分发，`CHANGELOG.md` 的 `[未发布]` 段已注明。
- 公开仓只推 `mcp/index.mjs`、`mcp/README.md`、`mcp/package.json`、`tests/mcpTools.test.ts`、`README.md`、`CHANGELOG.md`；`.spec/`、`docs/agents/cards/`、`STATE.md`、`CHANGELOG-agent.md` 留私有仓。

## 上下文健康度

五段闭环：报告 → 复现（卡 §1 主理人直连核对）→ 门禁（卡 §3）→ 变更日志 → 两仓提交。下一轮开工先读「下一步」1、2。
