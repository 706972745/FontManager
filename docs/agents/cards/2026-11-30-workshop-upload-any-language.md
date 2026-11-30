# 任务卡：插件中心放开随包文件类型（任何语言写的插件都能上传）

> 来源：用户 2026-11-30「插件中心的上传和软件的插件系统，非 exe/dll 文件也要能上传和使用，但插件 ID 仍必须是 `FM-XXX-XXX`；支持的后缀、语言与命名要写进公开仓的说明文档」。随包文件策略由用户选定「黑名单：几乎全放开」。

- 通道：slow（人工升级：改的是**公开 registry 的审核闸门**，且面板与 registry 两份拷贝必须同口径；判级留痕见下）
- 写入范围：`src/workshop/upload.ts`, `src/workshop/UploadDialog.tsx`, `src/workshop/i18n.ts`, `docs/PLUGINS.md`, `docs/多软件共用插件库.md`, `docs/agents/cards/2026-11-30-workshop-upload-any-language.md`, `CHANGELOG-agent.md`, `STATE.md`
- 允许新增：`tests/workshopUploadLang.test.ts`, `.spec/workshop-upload-any-language/spec.md`
- S8=否
- 验收标准：见 `.spec/workshop-upload-any-language/spec.md` 的 Acceptance Criteria（6 条 + unhappy path）与 Non-Goals（5 条），**逐条复制**如下：
  1. `validate_plugins.py` 的 `ALLOWED_EXT` 改为 `DENIED_EXT`（6 类），体积/登记/目录名/权限/作者归属规则不变；
  2. `selftest.py` 原「.bat 被拒」用例改为「.lnk 被拒」，并新增「.pyd/.zip 放行」正例，全绿；
  3. 面板 `upload.ts` 与 registry 同口径，`ENTRY_EXT` 不变，新增单测覆盖放行与拒绝两侧；
  4. `docs/PLUGINS.md` 新增「支持的语言与文件类型」章节，registry `README.md` 规则表与 `多软件共用插件库.md` 同步；
  5. 面板重新构建发布为 1.4.8（zip 先传、meta 后改）；
  6. G1–G7/M1/M2-M3/M6/M10/M11/M15/spec 全过；类型被拒时必须点名文件与后缀，不许静默跳过。
- 证据要求：两侧 grep（`ALLOWED_EXT` 残留 0 / `DENIED_EXT` 命中）+ registry `selftest.py` 原始输出 + `node --test tests/workshopUploadLang.test.ts` 与 `pnpm test` 原始输出 + G1–G7 原始输出 + 面板 zip/meta 的 sha256 与线上资产核对 + 公开文档 diff。
- 禁止：改主程序插件运行时（不加新解释器、不把 `.dll` 设为入口）、改体积上限、重算已有插件目录、改 index 聚合、给未申报权限开洞、动 `api.rs` 的 `PERMS`。
- 越界后果：任务整体打回（M1 机械检查）。

## 判级留痕

- 本卡实际改动：6 个已跟踪文件 + 2 个新增文件（面板 3 + 文档 2 + 治理 2 + 测试 1），未命中 S1–S12 的路径/内容口径（`upload.ts` 里确有 `PERMS` 常量，但本轮不碰那一行）。
- 人工升级理由：改动落在**公开 registry 的审核闸门**（`validate_plugins.py` 的拒绝名单）与「面板 / registry 两份拷贝的一致性」上；规则放宽后 CI 的拦截力取决于登记与人工审核，属规则级取舍，不由 Agent 单判。
- M15 原始输出见下方「门禁原始输出」。

## 门禁原始输出

（收工前逐条粘贴，见 CHANGELOG-agent.md 同日条目）

## 跨仓改动（不在本仓 M1 范围）

`Manager-Workshop`：`.github/scripts/validate_plugins.py`、`.github/scripts/selftest.py`、`README.md`、`panel-fm-meta.json`（面板版本 1.4.7 → 1.4.8，先传 zip 再改 meta）。
