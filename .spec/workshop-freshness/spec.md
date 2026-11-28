# spec（slow lane ① 人批准点）

> 依据：`《大型项目AI-Agent可控开发操作手册（交付版）》` 附录 E；本仓扩展字段 `受影响文件` / `人签` 见 `.spec/TEMPLATE.md`。
> 对账对象：任务卡 `docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md`。
> 判定命令：`bash scripts/check-spec.sh --spec .spec/workshop-freshness/spec.md`（EXIT 0 才放行 slow lane ②）。

## Feature: workshop-freshness（插件中心：上传落地 + 清单新鲜度 + 面板自更新）

- Problem: ①作者再次上传同名插件时，面板在 PR 上撞出 `plugin.json` both-modified 冲突（实测 PR #43/#44/#45 全部 `mergeable_state="dirty"`），PR 卡在「等待冲突解决」，插件永远进不了中心；②插件中心把 78 分钟前的清单当最新展示（「更新于」用的是本机拉取时间），卡片版本号与「更新」按钮不更新，面板自身也停在旧版本（只有启动后 12 秒查一次 + 24 小时 TTL），根因是清单落地必须有人手动合并 `chore(index):` PR 且面板发布缺版本落点（仓库根 meta 1.4.1 vs 线上资产 1.4.5）。
- Success Metrics: ①同名插件连续上传 2 次，第 2 次要么同步成功并开出 `mergeable_state != "dirty"` 的 PR，要么上传阶段即给出可执行提示——线上 `mergeable_state="dirty"` 的 `[upload]` PR 数从 3/3 降到 0；②面板显示的"更新于"与 `by-app/fm.json` 的 `generatedAt` 相差 < 60 秒；③发布新面板后最迟 6 小时内自动装机（`prefs.workshopPanelVersion` 从 N 变 N+1，无需重启）；④`build-workshop-panel.mjs --version` 产出的 meta.sha256 与 zip 实算值逐字节一致，且旧版本号一律退出码 1。
- Acceptance Criteria: [ ] 1 作者在 fork 落后/分叉时上传同名插件，不再生成必冲突的 PR（同步成功则正常开 PR；否则上传阶段给出「去浏览器点一次 Sync fork，回来自动继续」并可自动续跑）；[ ] 2 开 PR 后自查 `mergeable_state`，为 `dirty` 时给一句人话 + 明确出口，不允许把用户留在「等待冲突解决」；[ ] 3 内容与线上逐字节相同时，在造分支之前就判定「无需更新」，不产生孤儿分支与 422；[ ] 4 面板「更新于」显示清单自身 `generatedAt`，不是本机拉取时间；[ ] 5 面板自更新节奏改为「启动一次 + 每小时一次，TTL 6 小时」，不再需要重启才有机会；[ ] 6 `node tools/build-workshop-panel.mjs --version X.Y.Z` 一次产出 zip + meta（sha256/size 由写出的字节现算）且拒绝非递增版本；[ ] 7 面板产物不含任何令牌（构建自检 `ghp_|github_pat_|gho_|ghu_|ghs_` 零命中）；[ ] 8 门禁 G1–G7 + M1 + M2/M3 + M6 全绿并贴原始输出；[ ] 9 unhappy path 明确定义：同步被 GitHub 拒（403/404/409/422）→ 明确失败不静默降级；`mergeable_state` 异步为 null → 不误报冲突；清单 `generatedAt` 缺失 → 回落本机时间不白屏；聚合 PR 无人合并 → 界面把「清单陈旧」显示出来而不是谎称「刚刚」。
- Non-Goals: 不改 schema、不动 DTO、不加新依赖、不整理旧代码；不改 `src/App.tsx`（LB-08）、`fontStore.ts`、`api.rs`、`installer.nsi`、`.github/workflows/*`；不代改 registry 仓 `706972745/Manager-Workshop`（方案 B 与 AGGREGATE_PAT 只出规格，由维护者在另一仓落地）；不开"允许面板降级"的口子；不做面板自动化 CI 打包。
- Constraints: 日志与错误信息不得记录令牌；面板产物与提交内容绝不含令牌（安全红线）；不新增全局状态（`Cache.generatedAt` 复用既有模块级 cache + localStorage + prefs 三层）；失败必须可见（禁止空 catch / catch 只 return null，`scripts/check-silent-errors.mjs` 只判新增行）；不允许为了让门禁变绿去改既有断言（`tests/workshopFreshness.test.ts` / `tests/workshopDelete.test.ts` 有逐字断言）。
- Evidence: 门禁 G1 `pnpm i18n:check`（5 个新键 ×9 语言）、G2 `pnpm build` 见 `✓ built in …`、G3 `pnpm test`（新增 `tests/workshopUploadFork.test.ts` 八态 + `tests/workshopPanelMeta.test.ts` 三条 + `tests/workshopFreshness.test.ts` 补 `generatedAt` 断言，且回退后变红）、G4 `cargo check --locked --all-targets`、G5 `cargo test --lib`（`PANEL_CHECK_TTL_SECS` 与 in-flight 互斥）、G6 `check-silent-paths`、G7 `route-c --assert-on`；M1 `check-scope`、M2/M3 `check-silent-errors`、M6 `check-deps`、M15 `triage.sh`；面板发布后附「release 资产 meta.sha256 == 本机 zip 实算 sha == 仓库根 meta」三处对账原始输出。
- 受影响文件：`src/workshop/upload.ts`, `src/workshop/UploadDialog.tsx`, `src/workshop/i18n.ts`, `src/workshop/App.tsx`, `src/lib/useWorkshopPanel.ts`, `src/components/PanelHost.tsx`, `src-tauri/src/workshop.rs`, `tools/build-workshop-panel.mjs`, `tools/panel-meta.mjs`, `tests/workshopUploadFork.test.ts`, `tests/workshopPanelMeta.test.ts`, `tests/workshopFreshness.test.ts`, `CHANGELOG-agent.md`, `STATE.md`, `docs/agents/rules/github-upload.md`
- 过期时间：2026-12-28
- 人签：用户（2026-11-28 会话确认："我签，按卡执行"——由主理人转记，待用户过目）

---

## 承重墙对账（结论：0 命中，逐条给依据）

`CODEOWNERS` 共 17 条路径（LB-01~LB-10）。本 spec 的受影响清单与本轮 T02 已落地改动，**没有一条**命中：

1. **`src/App.tsx` 是承重墙（LB-08 `--qb-radius` 写入点），`src/workshop/App.tsx` 不是。**
   两个是不同文件：前者是主程序界面宿主，后者是插件中心面板的独立产物入口（`workshop.html` 的入口，走 vite 多入口单独打包，随面板 zip 独立发布）。`scripts/triage.sh` 的 `S1_PATHS`（`scripts/triage.sh:238-257`）与 `CODEOWNERS` 都是**整路径精确匹配**，`src/workshop/App.tsx` 不匹配 `/src/App.tsx`。
   这也是本设计**故意不动 `src/App.tsx`** 的原因：面板自更新的新节奏落在 `src/lib/useWorkshopPanel.ts` + `src/components/PanelHost.tsx`（`PanelHost` 在 `src/App.tsx:1114` 常驻挂载），原有 12 秒单次调用原样保留，靠后端 TTL + in-flight 互斥保证不重复下载。
2. **`src-tauri/src/workshop.rs` 不在承重墙内**（LB 清单只收 `store.rs` / `parser.rs` / `api.rs` / `installer.rs` / `window_round.rs` / `window_dock.rs` / `lib.rs` / `services/fonts.rs`）。本轮只改常量 `PANEL_CHECK_TTL_SECS` 与新增一个 `AtomicBool` 互斥，**不改任何 `#[tauri::command]` 签名**（避开 S5）。
3. **`tools/` / `tests/` / `src/workshop/` / `src/lib/` / `src/components/` 均不在 CODEOWNERS 清单内。**

机械复核命令（与 `check-spec.sh` 同一口径）：

```text
$ bash scripts/check-spec.sh --spec .spec/workshop-freshness/spec.md --base HEAD
（原始输出见任务卡 §7.2）
```

## 人签的性质（转记，不是代签）

**本行 `人签` 是主理人代录的用户会话原话，属于「转记」，不等于「代签」。** 按手册第四部分 ⑧.1，slow lane 的唯一常规人批准点只签「业务意图真伪」，不审实现；用户已在 2026-11-28 会话中明确表示「我签，按卡执行」，故此处如实转记并保留原话，**待用户过目确认**。若用户过目后要求改写或撤回，应直接改本行（改完必须重跑 `check-spec.sh`），不得以"已经转记过"为由拒绝。

## 范围边界（哪一半在 spec 内、哪一半不在）

| 范围 | 内容 | 是否本 spec 覆盖 |
|---|---|---|
| T02（已落地 `94418db`） | 上传不再静默造冲突 PR、fork 落后引导 + 自动续跑、无变更预判、PR `mergeable_state` 自查 | ✅ 覆盖（回验既有行为，不再改动） |
| T03 | 清单 `generatedAt` 落盘与上屏、陈旧提示、TTL 6h + in-flight 互斥、`useWorkshopPanelAutoUpdate` | ✅ 覆盖 |
| T04 | `tools/panel-meta.mjs` + build 脚本 `--version` + 版本递增闸门 + 令牌自检 | ✅ 覆盖 |
| 方案 B（`apply-upload.yml`） | 零点击落地：registry 侧以当前 main 为基重建插件目录 | ❌ **不在本仓实现**（规格见任务卡 §10，落地在 `Manager-Workshop`，需维护者授权） |
| `AGGREGATE_PAT` / ruleset | 清单侧自动化前置 | ❌ **不在本仓实现**（用户自行修，最小权限与验证方法见任务卡 §11） |
| 面板 1.4.7 发布 | 构建 → 传 release v1 → 同步仓库根 meta → 三处 sha 对账 | ⚠️ 部分覆盖（T04 产出 meta；发布操作按任务卡 §6 执行，属发版动作） |

> 换句话说：**本 spec 只为人能改的那一半签字**。跨仓那一半（方案 B / PAT）需要维护者在另一仓另行批准 —— 那里是本仓门禁管不到的地方，不能借本 spec 的人签偷渡。
