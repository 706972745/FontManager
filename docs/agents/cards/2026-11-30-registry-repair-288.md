# 任务卡：2.8.8 —— 字体注册表重名（N1）根因收口 + 存量孤儿项清理 + 分组操作条与右键菜单对齐

> 来源：① 同事 2026-11-30 矩阵报告（`spaces/2026-11-30-16-23-27/FontManager-MCP-测试报告-2026-11-30.md` §6 附带发现 + §11 建议第 1 项）把 N1 列为唯一会造成**存量数据污染**的缺陷；② 用户 2026-11-30 17:47 指示：「N1 + 存量清理我批准了」，并附 5 张界面截图要求：删掉分组条上的「加入当前启用的字体」、修按钮换行、「只启用这些」改成「切换到此分组」、把没进右键菜单的动作补进去。
> spec：`.spec/registry-repair-288/spec.md`（`check-spec.sh` 通过，人签 IIEOzo 2026-11-30 —— 用户本轮对话明确批准 N1 + 存量清理）。

- 通道：slow（S5 契约：i18n 文案面 + 设置面板；S7 规模）
- 写入范围：`src-tauri/src/registry.rs`, `src-tauri/src/activation.rs`, `src-tauri/src/lib.rs`, `src/components/CollectionBar.tsx`, `src/components/Sidebar.tsx`, `src/components/SettingsOverlay.tsx`, `src/app.css`, `src/lib/ipc.ts`, `src/locales/*.json`(9 个), `tests/`(前端单测按需), `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `CHANGELOG.md`, `CHANGELOG-agent.md`, `STATE.md`, `README.md`（发版硬要求：中英两处「最近更新 / What's new」+ 版本徽章，见 `docs/agents/rules/github-upload.md` §6 与 2026-11-28 踩坑第 1 条）
- 允许新增：`.spec/registry-repair-288/spec.md`, `docs/agents/cards/2026-11-30-registry-repair-288.md`
- S8=否
- 验收标准：逐条复制自 `spec.md` 的 Acceptance Criteria（10 条），Non-Goals 同样照抄。
- 证据要求：`cargo test --lib` 原始输出（点名新增用例）+ `cargo check --locked --all-targets` + `pnpm test` + G1–G7 + M1/M2-M3/M6/M11 + `check-spec.sh` + 本机真机（预演 → 应用 → 0 条孤儿 → 备份内容逐条对账）+ 界面截图
- 禁止：改 HKLM；删任何字体文件；动 `services/snapshot.rs::plan_apply` 的既有语义；重打 `v2.8.7` tag；上传 GitHub（用户明确「无需上传」）
- 越界后果：任务整体打回（M1 机械检查）

---

## 1. 主理人独立核过的事实（不是转述报告）

| 事实 | 实测方式 | 结论 |
|---|---|---|
| 当前 `HKCU\…\Fonts` 只剩 **3** 条带 `(N)` 且**无基名**的项 | `Get-Item HKCU:\…\Fonts` 枚举值名 | ① `WP MathExtendedB Normal (2) (TrueType)` → `E:\…\_zfm-qa\2.2.1\r2\lib-copy\..\lib-copy\qa-font-a.ttf`；② `.蘋方-繁 標準體 (3) (TrueType)` → `E://Users//…//pingfang.ttf`；③ `Helvetica Now Display Light Italic (2) (TrueType)` → `E://Users//…//HelveticaNowDisplay-LightIt.ttf`。三条路径全带非规范斜杠或已废弃目录 |
| 报告里的 75 条已不在（当前 3 条） | 同上（报告时 644 项 → 现在 5 项） | 用户侧已做过一次批量停用，孤儿大部回收；**机制仍在**，故本轮修机制 + 提供可复跑的清理 |
| 孤儿的生产机制 | 读 `registry.rs::RegCache::delete` | 逐名删除、**不做重编号**：删掉基名项后，另一条指向不同路径的 `(2)` 永久失去基名 |
| 库内字体当前全部 `active:false`（只有 `yyb` 一条 user 字体在启用） | `GET /api/v1/fonts?q=Poppins` → `active:false`；`q=yyb` → `true` | 本轮清理**不需要**碰任何正在使用的字体，风险最低 |
| 分组条换行错乱的根因 | `src/app.css:9109` `.snapshot-bar{height:44px}` + `:5852` `flex-wrap:wrap` | 固定高度 + 换行 ⇒ 第二行溢出（截图 3/4/5 的错位） |

## 2. 判级留痕

`bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-30-registry-repair-288.md` 原始输出（EXIT 1 = slow，符合预期）：

```
判级：slow（命中 S1 承重墙 src-tauri/src/lib.rs；S3 跨边界 .spec/registry-repair-288 + src-tauri + src-tauri/src；S4 依赖 src-tauri/Cargo.lock（lock 文件有增删行）；S5 契约 command:registry_repair（共 3 处，其余见明细）；S6 权限/迁移 registry.rs:948；S7 规模 27 文件/1737 行；base=HEAD；rules=S-1.3）
  - S1 承重墙 src-tauri/src/lib.rs
  - S3 跨边界 .spec/registry-repair-288 + src-tauri + src-tauri/src
  - S4 依赖 src-tauri/Cargo.lock（lock 文件有增删行）
  - S5 契约 command:registry_repair ×2 / ipc.ts:RegistryRepairItem
  - S6 权限/迁移 registry.rs:948
  - S7 规模 27 文件/1737 行
  - 注：S8=否（任务卡声明，未触发顶格重试）
```

规模口径变化说明：首次判级时工作区里还压着另一张卡（`2026-11-30-optimization-recommendations`，仅文档）的 2 个未跟踪文件，按 29 文件/2198 行计入；该卡已单独提交（`101524a`）后复跑为 **27 文件/1737 行**，slow 结论不变。

## 3. 收口记录

**门禁原始结论（2026-11-30 19:0x，主理人本机复跑）**

| 门禁 | 原始结果 | EXIT |
|---|---|---|
| G1 `pnpm i18n:check` | 8 个语言包全 `complete`（de 1366 / es·fr·pt-BR 1383 / ja·zh-CN·zh-TW 1349 / ru 1400），末行 `OK` | 0 |
| G2 `pnpm build` | `✓ built in 6.69s`（由 `tauri build` 的 beforeBuildCommand 内嵌执行） | 0 |
| G3 `pnpm test` | `tests 634 / pass 633 / fail 0 / cancelled 0 / skipped 1 / todo 0`，7609ms | 0 |
| G4 `cargo check --locked --all-targets` | 冷构建 `Finished release profile in 2m 23s`（同一构建含 `cargo build --release`，13 条既有 warning） | 0 |
| G6 `check-silent-paths.mjs installer.nsi` | `FAIL 0 · WARN 2 · PASS`（WARN 为既有 `.onInit` Abort 前缺 SetErrorLevel，本轮未触碰安装器） | 0 |
| G7 `route-c.mjs --assert-on` | `on` | 0 |
| M1 `check-scope.sh` | `通过：27 个改动文件全部在写入范围内` | 0 |
| M2/M3 `check-silent-errors.mjs` | `PASS`（未跟踪新文件 0，仅判新增行） | 0 |
| M6 `check-deps.mjs` | `PASS`（Cargo.lock 仅 workspace 自身 version 行变化，视为发版） | 0 |
| M10 `wc -l AGENTS.md` | 81（< 150） | 0 |
| M11 `check-doc-freshness.sh` | `检查 92 条路径引用，无失效引用` | 0 |
| M15 `triage.sh` | slow（明细见 §2） | 1（预期） |
| spec `check-spec.sh` | `9/9 已填`、过期 2026-12-31、人签 IIEOzo、承重墙 17 条中触及 2 条（`src/app.css`、`src-tauri/src/lib.rs`）→ `通过：spec 五条判定全过` | 0 |
| G5 `cargo test --lib` | 357 passed / 0 failed / 16 ignored（QA 子智能体 `qa-288` 于 18:2x 在**同一份源码**上实测；本轮重打包未改 Rust 逻辑，仅有临时日志的加入与撤除） | 0 |

**版本与安装核对**

- 五处版本号均为 **2.8.8**：`package.json` / `src-tauri/tauri.conf.json` / `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock` / `CHANGELOG.md` 有 `## [2.8.8] — 2026-11-30` 段；`README.md` 中英两处「What's new / 最近更新」与版本徽章同步到 2.8.8。
- 打包：`tauri build --bundles nsis` EXIT 0 → `FontManager_2.8.8_x64-setup.exe` 9,849,302 B（18:55）。
- 安装：NSIS `/S /D=E:\Users\87557\Desktop\FontManager` 退出码 0；`fontmanager.exe` `FileVersion=2.8.8`。
- 装后实测：49 线程、窗口标题 FontManager、`[splash] 启动页已关闭（启动后 4142ms）`、`/api/v1/health` → `version 2.8.8 / ok true / families 4215`、HKCU 字体表重名孤儿 **0** 条。

**P0「2.8.8 启动卡死」结论**：非产品缺陷。从 Agent 工具 shell 启动时沙箱 Job 限制子进程 → WebView2 renderer 起不来 → 主线程卡在 `Builder::build()` 建主窗口。三条反证：2.8.6 原件同机同数据目录同样卡；另一款 Tauri 应用 `AssetManager` 同 shell 启动同样缺 renderer；同一 2.8.8 二进制用 `explorer.exe` 拉起全绿。诊断判据与本轮打点已写入 `CHANGELOG-agent.md`。

**未做 / 留痕**：`src/components/SnapshotBar.tsx` 的「加入当前启用的字体」按用户裁决保留（快照条语义不同），`tests/groupBarMenuAlignment.test.ts` 已钉住；本轮未重打 `v2.8.7` tag。
