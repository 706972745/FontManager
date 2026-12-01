## 影响分析：2.9.0 全量测试驱动的缺陷修复（危险操作确认 / 交互一致性 / 无障碍）

> 手册附录 A（slow lane ②）。起草：主理人（齐活林）代工程师初稿；人审见文末。
> 核对日期：2026-12-01，基线 commit `52fc086`（2.8.9）。
> 本任务触及承重墙 `src/state/fontStore.ts`（LB-02）与 `src/App.tsx` / `src/app.css`（LB-08），按 slow lane 处理。

### 直接影响

- 修改（16 个源码/样式）：`src/state/fontStore.ts`、`src/App.tsx`、`src/app.css`、`src/components/{SnapshotBar,Sidebar,DestructiveConfirmDialog,TrashView,DetailPanel,SearchSuggest,FontList,SettingsOverlay,QuickBar,TopBar,StarRating,TagDock}.tsx`
- 修改（9 个语言包）：`src/locales/{en,zh-CN,zh-TW,ja,de,es,fr,pt-BR,ru}.json`，新增 7 个键 × 9 份（`hint.deleteSnapshot`、`confirmDestructive.snapshotDelete*`、`confirmDestructive.trashEmpty*`、`confirmDestructive.trashEntry*`）
- 新增（1 源码 + 8 测试 + 3 文档）：`src/lib/destructiveCopy.ts`；`tests/{destructiveConfirm,quickbarSizeFloor,listSpaceContract,settingsSearchIndex,tagSuggestMatch,tagShortcutContract,listHeaderAlign,a11ySemantics}.test.ts`；`.spec/qa-2-9-0-fixes/spec.md`、`docs/agents/cards/2026-12-01-qa-2-9-0-fixes.md`、本文件、`docs/qa/2.9.0-fixes.md`
- 预计规模：30+ 文件 / 约 600–900 行（含 9 份语言包与 8 个测试文件），触发 S7（>10 文件）→ slow lane + 变更预算逐项列出，不夹带重构。

### 间接影响

- **LB-02 `fontStore.ts`**：只扩展 `pendingDestructive` 的 kind 联合（新增 `snapshotDelete` / `trashEmpty` / `trashEntry`）并新增三个 `request*` action 与确认分支；**不触碰**速览状态机（`quickbarBusy/quickbarWant/quickbarChain`）、扫描 single-flight、设置写盘串行、`morphDuration()`。
- **LB-08 `App.tsx` / `app.css`**：`App.tsx` 只改全局 keydown（新增 T 分支）与 `TopBar` 的渲染条件（`about` 页不渲染），**不触碰** `--qb-radius` 写入（`:1040` 附近）与窗口形变逻辑；`app.css` 只加列表表头对齐规则，**diff 内不出现 `qb-radius`**（S2 不命中）。
- **数据与落盘**：不改变 `data/` 任何文件格式 / 位置 / 写入时序；`pendingDestructive` 是纯 UI 状态，不持久化。回收站与快照的底层 IPC（`empty_trash` / `delete_trash_entry` / `delete_snapshot`）签名不变，只是在调用前多一道确认。
- **跨项目契约**：不改动效令牌（`tokens.css` / `springs.ts` 零 diff），不涉插件库契约。

### 公共方法调用方（必须贴 grep 原始输出）

```bash
$ grep -rn "deleteSnapshot(" src --include=*.tsx --include=*.ts
src/App.tsx:1011:          void st.deleteSnapshot(container);
src/components/Sidebar.tsx:751:                      action: () => void deleteSnapshot(name),
src/components/SnapshotBar.tsx:108:        onClick={() => void deleteSnapshot(name)}
src/state/fontStore.ts:3793:      await ipc.deleteSnapshot(name);
```
→ 三个 UI 入口 + 一个底层实现。改法：三个入口改为 `requestDeleteSnapshot(name)`，`deleteSnapshot` 仅由确认分支调用（行为不变）。

```bash
$ grep -rn "pendingDestructive" src --include=*.tsx --include=*.ts
src/components/DestructiveConfirmDialog.tsx:27
src/components/SettingsOverlay.tsx:951（仅注释）
src/state/fontStore.ts:548,663,2177,3559,4075,4080,4082,4090
```
→ 唯一消费者是 `DestructiveConfirmDialog`；`SettingsOverlay` 仅在注释里引用「只认两种 kind」，实现扩展后需同步该注释（不改逻辑）。

```bash
$ grep -rn "emptyTrash\|deleteTrashEntry" src --include=*.tsx --include=*.ts
src/components/TrashView.tsx:12,13,38,63,85
src/lib/ipc.ts:542,543
src/state/fontStore.ts:588,589,3178,3187
```
→ 三个 UI 入口（清空按钮、行内删除、右键永久删除）+ 两个 IPC 包装。改法：UI 入口改为 `request*`，确认分支调原 action。

```bash
$ grep -n "sizeIndex\|MIN_PREVIEW_SIZE_INDEX" src/components/QuickBar.tsx
（多处渲染与滑条；改动只引入 `sizeIdx = Math.max(MIN_PREVIEW_SIZE_INDEX, sizeIndex)` 一处派生值）
```
→ 速览字号下限修复集中在 QuickBar 的派生值与 `setSizeIndex` 的夹取条件（增加 `quickbar` 分支），不影响 TopBar/样张的既有夹取口径。

### 权限与数据隔离风险

- 权限点：无新增/修改（不动 `api.rs` 的 `PERMS`，`ipc.ts` 签名零变化）。
- 运行数据隔离：不触碰数据根、不读写用户字体库真身；确认框只拦 UI 调用，底层删除逻辑与失败回滚原样复用。
- 数据迁移：无。

### 回归测试项（每项挂选择器或 CI job）

- [ ] 快照/回收站确认链路 → 新增 `tests/destructiveConfirm.test.ts`
- [ ] 列表 Space 语义 → 新增 `tests/listSpaceContract.test.ts`
- [ ] 标签搜索 / T 键 / 设置搜索 / 表头对齐 / 无障碍 → 各自新增测试文件
- [ ] 速览字号下限 → 新增 `tests/quickbarSizeFloor.test.ts`
- [ ] 前端全量 → `node --test "tests/**/*.test.ts"`（G3）
- [ ] 构建 → `pnpm build`（G2）
- [ ] Rust 侧 → `cd src-tauri && cargo check --locked --all-targets` + `cargo test --lib`（G4/G5，本地）
- [ ] 安装器静默路径 / 路线 C → G6 / G7

人审：用户 2026-11-30 会话指令「完整测试…bug 全部修复…上传 GitHub，无需我的确认」；本清单由 Agent 代填并附原始 grep，合并后用户可复核。
