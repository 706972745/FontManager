# 任务卡：MCP 第五轮 —— license 对齐服务端真值 + 运行中安装插件不再留半更新（B1/B2 + B3/B4/B6/B7/B8）

> 来源：同事 2026-11-30 15:03 全量实测（`spaces/2026-11-30-15-03-14/_fm_test/MCP测试报告.md`，140 条判定 134 PASS / 6 FAIL，P1 ×2 + P2 ×6）。
> 用户 15:40 指示：「看完后修复需要修复的内容，修复完成后上传。」
> spec：`.spec/mcp-fifth-round/spec.md`（`check-spec.sh` 通过，人签 IIEOzo 2026-11-30）。

- 通道：slow（S5 契约 `mcp/index.mjs` + `mcp/README.md` 有增删；S7 规模见判级留痕）
- 写入范围：`mcp/index.mjs`, `mcp/README.md`, `mcp/package.json`, `tests/mcpTools.test.ts`, `README.md`, `CHANGELOG.md`, `CHANGELOG-agent.md`, `STATE.md`
- 允许新增：`.spec/mcp-fifth-round/spec.md`, `docs/agents/cards/2026-11-30-mcp-fifth-round.md`
- S8=否
- 验收标准：逐条复制自 `spec.md` 的 Acceptance Criteria（12 条），Non-Goals 同样照抄。
- 证据要求：`node --experimental-strip-types --test tests/mcpTools.test.ts` 原始输出（点名 ≥8 条新增）+ G1–G7 + M1/M2-M3/M6/M10/M11/M15 + `check-spec.sh` + 真机四类 license 实返（含 `free` 聚合与 `coverage` 不变量）+ 安装重试链路原始响应 + 回退变红记录
- 禁止：改 `src-tauri/` 任何文件；新增 MCP 工具；加依赖；改 2.8.7 五处版本号；重打 tag / 重跑 release；动 `_fm_test/` 与 `.zfm-mcp-test/` 证据目录
- 越界后果：任务整体打回（M1 机械检查）

---

## 1. 主理人独立复核（不是转述报告）

| 项 | 命令 / 方式 | 实测 |
|---|---|---|
| 服务端 license 真值 | 直连 `GET /fonts?license=…&limit=1`（Bearer + `x-zfm-client: mcp:leadcheck`） | `free` → **0**；`free_commercial` → **957**；`free_personal` → **184**；`paid` → **38**；`timelimited` → **0**；`unknown` → **5391**；`FREE_COMMERCIAL` → **957**（大小写不敏感） |
| 未分类字面数 | `GET /fonts?limit=1` → 6895；6570+325 | **325 条** `copyrightClass` 为 null，四类都查不到（报告说 1466 是「差 1466」= 1141 free + 325 null） |
| 面对象字段 | `faces[0].copyrightClass` | `"free_commercial"`（而 `face.license` 是授权原文，不是分类名 —— 分类过滤走 `copyrightClass`） |
| 插件运行态 | `GET /plugins` | `FM-ADOBE-FONT`：`enabled:true, running:true, version:"0.4.0"` → `running` 字段真实存在 |
| `mcp/package.json` | `cat` | `"version": "1.3.0"`，与 `SERVER_INFO 1.4.0` 不一致 |

结论：报告的两条 P1 与 B3/B8 事实成立，可直接修。

## 2. 判级留痕

`bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-30-mcp-fifth-round.md`
→ `判级：slow（S5 契约 mcp 面 mcp/README.md（共 3 处…）；S7 规模 8 文件/1484 行；base=HEAD；rules=S-1.3）`。
EXIT **1** = 脚本的慢通道语义（`scripts/triage.sh:657`：命中即 exit 1，fast 才 0），不是失败。
判 slow → 走 spec（已人签 + `check-spec.sh` 通过）+ 全量门禁。

## 3. 收口记录

### 3.1 修复（`mcp/index.mjs` 1.4.0 → **1.5.0**，2419 行）

| 编号 | 修法 | 关键位置 |
|---|---|---|
| B1 license | `LICENSE_CLASSES` = 服务端四真值；`free` 保留为聚合别名；`timelimited` 发请求前拒绝；`fonts_by_license` 给 `breakdown` + `coverage{faces,classified,unclassified}` | `:102` `:115` `:122` `:665` `:897` `:938` `:968` `:2050` |
| B2 运行中安装 | 命中占用特征 → 从文案取插件目录 → `GET /plugins` 匹配 id → 停用 → **轮询 `running === false`**（10×300ms，stopped/gone/timeout 三态）→ 只重试一次 → 恢复启用；三类失败文案均含「正在运行 / 先停用 / 半更新警告」 | `:1153` `:1171` `:1204` `:1247` `:1361` |
| B7 装完复核 | `GET /plugins` 复核 `enabled/running/version`，`verified:true`，版本不一致给 `warning`；`running` 没给报 `null` + `runningKnown:false` | `:1307` `:1337` |
| B3 | `projectPlugin()` 补 `running`（10 字段） | `:833` |
| B6 | `take_snapshot{families}` note 补「未启用字面也会被收录、应用时一并启用」 | `:1997` |
| B4 | `apply_snapshot` 描述补「数百字面可达数分钟（730 → 250 秒），超时别立刻重试」 | `:1693` |
| B8 | `mcp/package.json` 与 `SERVER_INFO` 同步 1.5.0 | `:82` + `package.json:3` |
| QA P3-1 | **判「已停」的条件收严成 `running === false`**（初版是 `!== true`，漏报 `running` 时 66ms 内就重试安装）；超时文案分「进程没退干净」/「无法确认」两支，两支都不重试 | `:1267` `:1425` `:1435` |

### 3.2 门禁与证据（QA 独立重跑 + 主理人复核）

- 单测 `tests/mcpTools.test.ts`：**57 / pass 57 / fail 0**（42 → 54 → 55(QA 补超时) → 57）
- 全仓 `tests/**`：**611 / pass 610 / fail 0 / skip 1**（skip = `workshop.test.ts` 既有）
- G1 `OK`｜G2 `✓ built in 6.66s`｜G3 611-610-0-1｜G4 `Finished 15.56s`（13 warnings 既有）｜G5 `348 passed / 16 ignored`｜G6 `FAIL 0 · WARN 2`（既有）｜G7 `on`
- M6 `PASS`｜M2/M3 `PASS`（未跟踪新文件 0）｜M10 `81`｜M11 `92 条引用 0 失效`｜spec `通过`（9/9、人签 IIEOzo）
- 真机协议层（真 stdio）：`serverInfo 1.5.0`、16 工具；`fonts_by_license{free}` → 1141 面 / 242 族 / `breakdown{957,184}`；五类 `coverage` 全为 `6895 = 6570 + 325`；`list_fonts{free,query:"Noto"}` → 113（license+query 不丢 filter）；`timelimited` → `isError:true` 且指向 `license:"free"`
- 隔离假 API（不动 `FM-ADOBE-FONT`）：**D1** 自动修复 69ms（install 2 / enable 2 / GET 3，`retried/stoppedForInstall/restarted/verified` 全 true）；**D2** 超时 2859ms、`install=1`、走「仍是 true」支；**D3** 无目录 50ms、`enable=0`；**D4** 复核 enabled:true → 无「未启用」hint；**D5** 版本不一致 → `warning` 且 `still` 已改「仍」；**D6**（漏报 `running`）2845ms、`install=1`、`enable` 仅 false、走「无法确认」支
- 反向验证：`isFileLockError` 改恒 false → 红 4 条；删 `projectPlugin.running` → 红 1 条；`timeout` 改 `stopped` → 原 54 条全绿（新用例 P1-2e 变红）；`=== false` 改回 `!== true` → P3-1 红；复核改回 `=== true` → P3-2 红（`false !== null`）
- **最终签收（QA 原话）**：`md5 41ef36f… / mcp-README 54b4b65… / tests 57 / full 611 —— 全绿，可签收`，路由 **NoOne**
- 环境还原：`FM-ADOBE-FONT` `enabled:true / running:true / 0.4.0`；快照 `fthth(1220)` / `852(4)`；评分 `{"_evol":5}`；`plugins/` 无测试残留；假 API 无残留监听

### 3.3 范围核对

`bash scripts/check-scope.sh docs/agents/cards/2026-11-30-mcp-fifth-round.md --base HEAD`
→ `通过：9 个改动文件全部在写入范围内`，EXIT **0**。

### 3.4 未做（有意）

- **B5 覆盖缺口**（`font_detail` / 收藏 / 标签 / 回收站 / 扫库 / 套字等 66 条路由只包了 16 个工具）：属**新增工具**，本轮 Non-Goals 明确排除，另开卡。
- **B4 根因**（apply 0.34 s/字面，客户端 120s 超时）：需服务端改后台 job，MCP 侧只能先如实警告。
- **B1 的数据侧**（325 面 `copyrightClass` 为空）：在 Rust 侧，MCP 只能如实报缺口。

