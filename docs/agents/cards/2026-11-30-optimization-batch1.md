# 任务卡：FontManager 低风险等价优化 Batch 1（A1/A2/A3/A4/V1/V2）

> 来源：用户 2026-11-30 指示，依据 `docs/FontManager-optimization-recommendations-2026-11-30.md` 实施；先做可证明等价、无 DTO/路由/数据/视觉数值变化的第一批。当前工作区另有 2.8.8 未提交改动；本任务目标文件与 HEAD 逐字节一致，开发与 M15/M1 在独立 worktree 中执行，避免把 2.8.8 改动计入本卡。

- 通道：判级：fast（未命中 S1–S12；diff 10 文件/442 行；base=HEAD；rules=S-<unreadable>；规则文档首行权威版本 S-1.3——本机 grep -E 对多字节方括号 `[：:]` 返回 unreadable，是既有门禁环境问题，非本任务改动）
- 写入范围: `src/components/FontList.tsx`, `src/components/QuickBar.tsx`, `src/components/FamilyCard.tsx`, `src/components/SpecimenView.tsx`, `src/components/FaceLine.tsx`, `src/lib/license.ts`, `src/lib/useCopyFeedback.ts`, `src/app.css`, `tests/license.test.ts`, `docs/agents/cards/2026-11-30-optimization-batch1.md`
- 允许新增: `src/lib/useCopyFeedback.ts`, `docs/agents/cards/2026-11-30-optimization-batch1.md`
- S8=否（本任务未发生门禁失败后顶格重试）
- 验收标准：
  1. A1：`FontList.ListRow` 用 `memo` 建立重渲染边界；选中判断由逐行 `selection.includes` 改为一处 `Set`；DOM、类名、事件、ARIA、40px 行高以及 `align:"auto"`/`align:"center"` 两种滚动语义全部不变。
  2. A2：`QuickBar` 每次派生只在同一个 `useMemo` 中展开一次 `familiesFor(fonts,tags)`，启用集合同时供顶栏 `enabledCount` 与当前列表筛选使用；顶栏口径仍是“全部已启用字族”，搜索/筛选只影响列表。
  3. A3：自动版权、手动付费、限时有日期、限时无日期、已过期、未知六类展示模型的类别/文案/title 与旧实现逐项一致；手动覆盖优先、`timelimited` 不冒充“已购买”的文案规则不变；三个入口继续使用各自 DOM/CSS。
  4. A4：复制族名/字重名的 1500ms 就地反馈抽成内部 hook；首次、连续点击重置、卸载清理、现有 aria/class/全局 toast 行为不变；完整界面双击仍只复制，速览双击套字不变。
  5. V1/V2：仅把 `src/app.css` 中数值和语义完全等价的 `font-size: 10px/11px/13px/14px` 替换为已有 `--fs-10/--fs-11/--fs-13/--fs-14`；删除 `.app-frame` 连续重复的一条 `overflow: hidden`；不改任何像素值、圆角、阴影、布局、选择器顺序或动效。
  6. Non-Goals：不改 DTO/JSON/路由/权限/后端/Rust/安装器；不加依赖；不改 `src/state/fontStore.ts`、`src/App.tsx`、`src-tauri/src/api.rs`、`src-tauri/src/services/fonts.rs` 等承重墙；不实施 A5/A6/A7/A8/A9（A5 需先补并发统计测试，A7 需独立 slow-lane 与人工批准，A8 需 profiling 热点，A9 与 2.8.8 registry 改动冲突）；不提交/推送。
- 证据要求：本卡 M15 原始判级；隔离 worktree M1 原始输出；目标测试与全量 `node --test "tests/**/*.test.ts"` 原始输出；`git diff --check`；字段级 diff 复核（只允许上述等价变化）；主工作区合并后跑 G1/G2/G3/G6/G7/M6/M2-M3 原始输出；生产构建、NSIS 打包、静默安装、安装版启动与交互回归（列表单选/多选/键盘/右键/两种滚动定位、速览计数/筛选/复制反馈、卡片/速览/样张三类版权徽标、CSS computed style 抽查、150%/100% 缩放截图）。
- 禁止：改 DTO/schema/加依赖/整理旧代码/任何未列文件；不把 2.8.8 既有改动当成本任务成果；不上传 GitHub；不 commit/push。
- 越界后果：任务整体打回（M1 机械检查）。

## 改动设计（供执行与审查）

- A3 在 `src/lib/license.ts` 增加纯展示模型，输出 `{cls, expired, text, title}`，输入现有 `faces/override/expiry/translate`；三视图只替换重复推导，不合并 DOM。
- A4 新增 `src/lib/useCopyFeedback.ts`，唯一负责 `copied` 状态与 1500ms 定时器；QuickBar、SpecimenView、FaceLine 只保留复制业务。
- A1 保持 `ListRow` 本文件私有，改用 `memo(function ListRow...)`，父层只加 `selectedSet`。
- A2 只在 `QuickBar` 内收口派生，不修改 `familiesFor` 缓存或 store。

## 收口记录

- M15（隔离 worktree，base=HEAD）：`判级：fast（未命中 S1–S12；diff 10 文件/442 行；base=HEAD；rules=S-<unreadable>）`，EXIT 0；S8=否。`rules` 的 unreadable 来自本机 grep 对 `规则版本[：:]S-x.y` 多字节方括号的既有环境问题；`docs/agents/triage-rules.md` 首行权威版本为 **S-1.3**，未改规则。
- M1（隔离 worktree，base=HEAD）：`[check-scope] 通过：10 个改动文件全部在写入范围内`，EXIT 0。
- 测试：`node --test tests/license.test.ts tests/familyCopyright.test.ts tests/copyNameContract.test.ts` → 22/22 pass；全量 `node --test "tests/**/*.test.ts"` → 635 tests / 634 pass / 0 fail / 1 skipped；`tsc --noEmit` EXIT 0；`git diff --check` EXIT 0。
- wb-exec：job `a22627643aca`（实现）与 `c52757574f61`（压缩测试使总 diff 落在 fast 预算内）均 `status=done`、`exit_code=0`、`violations=[]`；主控逐文件审 diff，未直接采信执行体自述。
- 主工作区 2.8.8 未提交改动未进入本隔离任务的判级/测试；合并时只取本卡 10 个文件。



## 最终验收补充（2026-11-30 20:20）

- **实际工作区复核**：外部提交 `f7b7db1`（2.8.8 发版留痕）落地后，主工作区 M15 仍为 `fast 10 文件/442 行`，M1 仍 `通过：10 个改动文件全部在写入范围内`。
- **G4/G5**：`cargo check --locked --all-targets` EXIT 0（Finished dev 2m54s，13 条既有 warning）；`cargo test --lib` EXIT 0（357 passed / 0 failed / 16 ignored）。固定 `RUSTUP_TOOLCHAIN=1.99.1-x86_64-pc-windows-msvc`。
- **打包**：`pnpm tauri build --bundles nsis` EXIT 0；`FontManager_2.8.8_x64-setup.exe` 9,849,043 B，SHA-256 `92317bd84381477bdb95120a8fa1563fff498ff2a37f066cdf632402fb0d96dc`。
- **安装**：NSIS `/S /D=E:\Users\87557\Desktop\FontManager` EXIT 0；FileVersion/ProductVersion=2.8.8；安装版 `/api/v1/health` ok=true、families=4215、faces=6895、routeCount=66。
- **真机交互**：列表单选 + Ctrl 多选 + 右键菜单；速览 183/183 计数、点击复制 `細明體-ExtB`、反馈 1.5s 后消退；样张点击复制 `_evol` + 反馈；三视图版权徽标一致。截图与完整清单见 `docs/qa/2026-11-30-optimization-batch1-qa.md`。
- **未做**：React Profiler 百分比、100%/150% 缩放自动矩阵；已作为用户复测项，不冒充通过。
