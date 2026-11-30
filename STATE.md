# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-30 13:30（2.8.7 已推两仓 + 公开仓 release 发布成功、5 资产）

## 目标（本次会话）

用户先给 `.zfm-mcp-test/REPORT.md`（测试 + 修复）→ 修 MCP 层与 P0 → 打包 2.8.7 并安装 → 同事的 MCP 实测报告（修 F2–F7 +「安装位置不对」）→ **上传私有仓 + 按 `docs/agents/rules/github-upload.md` 上传公开仓并 release、更新 README**。全部落地。

## 现状（一句话）

2.8.7 已发：私有 `main` = `7f1c42d`、公开 `main` = `c3ab7b3`（13 个白名单文件）、`v2.8.7` 两仓各自指向自己那侧；release 流水线 `46357929385` **success**，5 个资产已发布。

| 项 | 状态 | 证据 |
|---|---|---|
| MCP 层加固（第二轮） | ✅ | `8c09060`；19 条单测 |
| P0 快照多启副本 | ✅ | `b35a75b`；真机 `activated=0`（旧版 130） |
| N1/N3 读路径/开关 | ✅ | `853a803`；真机 `activate → list_fonts` 读到 `active=true` |
| 2.8.7 打包 + 装机 | ✅ | 安装包 9.32 MiB、卸载登记 2.8.7 |
| MCP 第三轮（服务发现 + F2–F7） | ✅ | `66e93af`；16 工具；单测 19 → 33 |
| 私有仓推送 | ✅ | `df52fe5` → `7f1c42d`；tag `v2.8.7` 指私有提交 |
| 公开仓 + release | ✅ | `c3ab7b3`；run `46357929385` success；5 资产 |

## 已做决策

1. **服务发现不能靠单一位置**：环境变量 → 注册表 `InstallLocation` → 常见目录 → 盘根，共 19 条；`reg.exe` 被禁用时只记 EPERM、不阻断。
2. **陈旧 api.json 必须跳过**：`pid` 已退出（ESRCH）不算命中，`ready` 行只报真正连上的那份。
3. **字体类默认瘦身、`full:true` 取全量**：`list_fonts` 86.6KB→17.8KB、`list_snapshots` 188KB→480B。
4. **`apply_snapshot` 是破坏性的**：描述与返回值都要说清（快照即全集）。
5. **`uninstall_plugin` 必须 confirm + 路径守卫**（只删插件根下一层，先停用后删）。
6. **公开仓只放白名单**：本次 13 个文件（版本号 5 + 说明 2 + 本版修复 3 + MCP 3 + 测试 1），
   治理文件与 workshop 方案 B 一律不带；公开 tag 必须重打在公开提交上。
7. **tag 会包含的东西就要写进 CHANGELOG**：MCP 第三轮虽不进安装包，但进了 tag，据实补段。

## 下一步（交接）

1. `list_families` 仍 87.9KB（4215 个名字），要治需另开卡加分页。
2. 服务端 `rate_font` 校验（`api.rs`，LB-05）——MCP 层已拦，直连 HTTP 仍会越界删评分。
3. `.ttc` 部分字面在册时 apply 非幂等（需先改验收口径）。
4. 注册表另 3 条来源不明的双斜杠路径（`E://Users//…`、`lib-copy\..\lib-copy`）——归一化历史 bug，未动。
5. `apiJsonPath()` 接线无单测（只有真机证据）——要钉住得导出或让 `start()` 走 `resolveApi().path`。

## 约束

- 不碰 LB-01~LB-10 的其它文件；`.zfm-mcp-test/` 是只读证据目录（已 gitignore，公开侧不带）。
- MCP 服务保持零依赖（只用 `node:` 内置模块）。
- 用户真实数据根的 `.bak-before-w4` 四份备份保留（10:23）。
- 安装目录 exe 备份链：`fontmanager.exe.orig-2.8.6` → `.prev-p0` → `.prev-n1` → 现 2.8.7。
- 公开仓一律 `git push origin public:main`，绝不 `push origin main`。

## 上下文健康度

五段闭环。报告 / 五张卡 / 变更日志口径一致。下一轮开工先读「下一步」1、2。
