# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-30 15:10（MCP 第四轮修复完成、门禁全绿、两仓待推）

## 目标（本次会话）

同事第二轮 MCP 实测报告（N1/N2/N3 + O4）→ 用户 14:18 指示：自己还原 bug → 修复 → 分给子智能体 → 修完再完整测一遍 → 上传公开仓并覆盖 README（版本号仍 2.8.7）→ 装最新版。

## 现状（一句话）

四条缺陷全部修复（`mcp/index.mjs` 1.3.0 → 1.4.0），单测 33 → 42 条全绿、全仓 596 条 pass 595 / fail 0 / skip 1（既有）、G1–G7 + M 系列全 PASS，M1 范围核对通过；两仓提交与公开仓 README 覆盖完成后待推送。

| 项 | 状态 | 证据 |
|---|---|---|
| N1 `confirm` 严格布尔 | ✅ | 回退即红（走到 `GET /plugins` 空列表报错）；`"yes"`/`1`/`"true"` 全拒且目录不动 |
| N2 `stopped` 字段 | ✅ | 有/无启用两态；QA 补测「未启用」→ `stopped:false`、零次 enable |
| N4 `bundled` 守卫 | ✅ | 早于路径守卫，`confirm:true` 也拒 |
| N3 `list_families` 分页 | ✅ | 87,959 B → 3,909 B（−95.6%）；第 2 页重叠 0；`full:true` 88,202 B |
| 文档 | ✅ | `mcp/README.md` 全量同步；根 README 中英修三处过时；`CHANGELOG.md` 加 `[未发布]` |
| 装机 | ✅（核实） | 已装 `fontmanager.exe` FileVersion/ProductVersion 均为 **2.8.7**（12:10 构建），用户选定「只确认已装的是最新 2.8.7」，不重装 |

## 已做决策

1. **确认闸门不许宽容**：`uninstall_plugin.confirm` 只认 JSON 布尔 `true`；`parseBool` 的宽容语义保留给 `enabled`/`full`（服务端强类型 serde 会回裸 422，那里宽容是优点）。
2. **`bundled` 守卫放在路径守卫之前**：内置插件没有资格走到「这个路径能不能删」。
3. **`list_families` 与 `list_fonts` 同口径**：默认 200（默认值即上限）、`query` 优先、`full:true` 才回全集 —— 不给服务端加参数（不动 LB-05 面）。
4. **MCP 脚本不随安装包分发**：`tauri.conf.json` 无 `resources`、`installer.nsi` 无 `mcp/`，所以本轮是「源码级」交付，安装包仍是 2.8.7；`CHANGELOG.md` 的 `[未发布]` 段已写明这一点，避免读者以为 2.8.7 安装包带上了这版 MCP。
5. **公开仓只推白名单 5 个文件**：`mcp/index.mjs`、`mcp/README.md`、`tests/mcpTools.test.ts`、`README.md`、`CHANGELOG.md`；`.spec/`、`docs/agents/cards/`、`STATE.md`、`CHANGELOG-agent.md` 留私有仓。

## 下一步（交接）

1. `/fonts/families` 的服务端 `?q=&limit=&offset=`：现在每次仍拉 66KB 再裁，无进程内缓存（加缓存要处理失效）。属服务端改动，另开卡。
2. F1 `license` 覆盖率（free=0 / 1466 面 `null`）：MCP 层无解，需服务端补推断。
3. `rate_font` 的服务端校验（`api.rs`，LB-05）：MCP 层已拦，直连 HTTP 仍会越界删评分。
4. `.ttc` 部分字面在册时 `apply_snapshot` 非幂等（README 已列已知限制）。
5. `apiJsonPath()` 接线仍无单测（只有真机证据）。

## 约束

- 不碰 LB-01~LB-10；MCP 保持零依赖（只用 `node:` 内置）。
- 2.8.7 五处版本号不动，不重打 tag、不重跑 release。
- 公开仓一律 `git push origin public:main`，绝不 `push origin main`。

## 上下文健康度

五段闭环：报告 → 复现留痕（卡 §1）→ 门禁证据（卡 §3.2）→ 变更日志 → 两仓提交。下一轮开工先读「下一步」1、2。
