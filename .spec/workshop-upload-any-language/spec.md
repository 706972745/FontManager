## Feature: 插件中心放开随包文件类型 —— 任何语言写的插件都能上传

- Problem: 主程序插件系统对插件目录里的文件类型没有任何限制（`plugin.json` 决定 entry，`interpreter_kind()` 按后缀推断 py/node/exe），本机能跑的插件却常被 registry 的**逐个后缀白名单**挡在上传之外：`.pyd` / `.so` / `.zip` / `.db` / `.onnx` / `.wasm` / `.pyc` 一律报「类型不在白名单里」。结果是「在软件里能用的插件，传不到插件中心」，与「降低写插件的门槛」的目标相反。
- Success Metrics: 任意后缀的随包文件都能通过 `validate_plugins.py` 与面板 `validatePlugin()`（仅 `.lnk/.pif/.scr/.com/.msi/.reg` 六类被拒）；入口仍严格限定 `.py/.js/.mjs/.cjs/.exe`（主程序真实能启动的四种）；插件 ID 规则 `FM-XXX-XXX` 在面板、CI、公开文档三处口径一致；面板旧版本用户刷新后拿到新规则。
- Acceptance Criteria: [ ] `validate_plugins.py` 的 `ALLOWED_EXT` 改为 `DENIED_EXT`（6 类），体积/登记/目录名/权限/作者归属规则不变；[ ] `selftest.py` 原「.bat 被拒」用例改为「.lnk 被拒」，并新增「.pyd/.zip 放行」正例，全绿；[ ] 面板 `upload.ts` 与 registry 同口径，`ENTRY_EXT` 不变，新增单测覆盖放行与拒绝两侧；[ ] `docs/PLUGINS.md` 新增「支持的语言与文件类型」章节（入口表 + 随包规则 + ID 规则 + 体积），`docs/多软件共用插件库.md` 与 registry `README.md` 规则表同步；[ ] 面板重新构建发布为 1.4.8（zip 先传、meta 后改）；[ ] G1–G7/M1/M2-M3/M6/M10/M11/M15/spec 全过；[ ] unhappy path：类型被拒时必须点名文件与后缀，不许静默跳过。
- Non-Goals: 不改主程序插件运行时（不加 lua/php/ts 解释器、不把 .dll 设为可执行入口）；不改体积上限；不重算/重写已有插件目录；不改 index 聚合逻辑；不给未申报权限开洞。
- Constraints: 面板与 registry 是两份拷贝，必须同一次改动同口径；`.lnk/.pif/.scr/.com/.msi/.reg` 的拒绝理由必须写进文档（无正当用途 + 双击即执行/改系统）；面板令牌仍由主程序按需下发，不落盘。
- Evidence: 两侧 grep（`ALLOWED_EXT` 残留 0 / `DENIED_EXT` 命中）+ registry `selftest.py` 原始输出 + `pnpm test` 原始输出 + G1–G7 原始输出 + 面板 zip/meta 的 sha256 与线上资产核对 + 公开文档 diff。
- 受影响文件: `src/workshop/upload.ts`, `src/workshop/UploadDialog.tsx`, `src/workshop/i18n.ts`, `docs/PLUGINS.md`, `docs/多软件共用插件库.md`, `tests/workshopUploadLang.test.ts`, `.spec/workshop-upload-any-language/spec.md`, `docs/agents/cards/2026-11-30-workshop-upload-any-language.md`, `CHANGELOG-agent.md`, `STATE.md`；跨仓（不在本仓 M1 范围）：`Manager-Workshop` 的 `.github/scripts/validate_plugins.py`、`.github/scripts/selftest.py`、`README.md`、`panel-fm-meta.json`
- 过期时间: 2026-12-31
- 人签: IIEOzo 2026-11-30（用户明确指示：非 exe/dll 文件也要能上传，ID 仍须 `FM-XXX-XXX`，规则写进公开仓说明文档；随包文件策略用户选定「黑名单：几乎全放开」）
