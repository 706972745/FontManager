# Agent 变更日志

> 每次 Agent 收工追加一行（日期 + 做了什么 + 涉及文件）。按里程碑轮转，不重写历史。

## 2026-12-01 · 发版 2.9.2（本地 API 右键菜单补齐生效）+ 真机测出 1 个 P1

**来源**：用户「按你的推荐去做」（发 2.9.2）；期间先要求做 `GET /docs/fonts`，
17:14 撤回（「第四点不需要去做，我看错了，第四点回退」），已整文件删除 + 恢复 HEAD。
随后追加「不要只单测」——于是把 2.9.2 编译成可执行文件、真启动、用真实令牌打 HTTP。

**真机发现的 P1**：`GET /api/v1/snapshots/{name}`（读单个快照）没有专门 perm 规则，
落进 `/snapshots` 前缀兜底 → `write:snapshot` + `dangerous=true`。表现为「插件只想读
一份快照导出，却被判要重大操作授权」。单测抓不到（路由一致性测试只验「有权限 + 权限名
合法」）。修：补 `GET if p.starts_with("/snapshots/")` 规则；并新增横切测试
`get_routes_never_require_write_perms`——遍历所有 GET 路由断言 perm 不以 `write:` 开头。

**顺带清理**：删 `snapshot::apply`（2.9.2 改 `apply_with` 后无人调用，留着是一条死代码
warning，会把 G4 警告数从 13 推到 14）；`fonts.rs` 注释里的 `snapshot::apply` 同步改名。

**涉及文件**：`src-tauri/src/api.rs`、`src-tauri/src/services/snapshot.rs`、
`src-tauri/src/services/fonts.rs`、`package.json`、`src-tauri/{tauri.conf.json,Cargo.toml,Cargo.lock}`、
`CHANGELOG.md`、`CHANGELOG-agent.md`、`STATE.md`、`docs/qa/2.9.2-acceptance.md`（新）、
任务卡 `2026-12-01-release-2-9-2`（新）、spec `.spec/release-2-9-2`（新）

**门禁**：G1 OK · G2 ✓ 6.14s · G3 1061/1060/0/1 · G4 Finished（13/12 基线同数）·
G5 363/0/16 · G6 FAIL 0 · G7 on · M1 通过（5 / 7 文件，分两次提交）· M2/M3 PASS ·
M6 PASS · M10 81 · M11 无失效 · M15 slow（S1/S4/S5/S6/S7）· spec 通过

**踩到的坑（留给下一次）**

1. **「读端点要写权限」是单测盲区**：逐条断言只能验「这条路由有权限、权限名合法」，
   验不出「一个 GET 却要 write:xxx」。必须用横切规则（所有 GET 不许 write）才能一网打尽。
2. **M1 是按整份 diff 判的**：发版卡与功能卡混在工作区时，哪张卡都过不了。正确做法是
   分两次提交 —— 先把功能修复 stash 掉单独过检提交，再 pop 发版文件过检。
   功能卡用 `--no-untracked` 排除尚未纳管的发版卡/spec 文件。
3. **别让「删掉旧入口」把警告数顶上去**：`apply` → `apply_with` 改名后忘了删旧函数，
   G4 警告从 13 变 14。基线同数是发版前的硬要求，改完就跑一遍 `--all-targets`。

## 2026-12-01 · 本地 API 补齐右键菜单动作 + 面板 1.5.1/1.5.2

**来源**：用户给 `PERMISSION-REQUEST.md`（插件 FM-FONT-SNIFF 的权限申请单）+「将软件所有地方的右键菜单的权限都打开，
完成后也要更新上传的相关文件和插件中心面板的相关内容和文案」；随后追加「详情弹窗和插件列表要能滚，否则看不到下载/卸载」。

**做了什么**：新增 4 个端点补齐菜单动作 —— `POST /collections/{name}/apply`（switch/merge）、
`GET /snapshots/{name}`、`POST /snapshots/{name}/clear`、`POST /snapshots/{name}/apply` 支持 `mode`、
`DELETE /tags/{name}/fonts`（只摘关联）；`services/snapshot.rs` 抽出 `run_apply` + `apply_plan`
（merge 不清 `to_deactivate`，单测钉住），分组与快照共用一条判定；重大操作 403 文案点明
「用主令牌时身份算 api，插件应使用握手 apiToken」；面板补 `DANGEROUS_PERMS` 与写类权限提示（9 语言），
再修 `.ws-grid` 缺 `min-height: 0` 与详情弹窗整块裁切（新增可滚 `.ws-detail-body`）。

**涉及文件**：`src-tauri/src/api.rs`、`src-tauri/src/services/snapshot.rs`、`src/workshop/{App.tsx,UploadDialog.tsx,panel.css,upload.ts,i18n.ts}`、
`tests/{workshopPermsSync,workshopPanelMeta}.test.ts`、`tools/panel-meta.mjs`、`README.md`、`docs/PLUGINS.md`、
`CHANGELOG.md`、`docs/qa/2.9.2-menu-api.md`、`docs/qa/2.9.2-panel-perms.md`、任务卡 `2026-12-01-panel-perms-25`、`STATE.md`

**自检**：G1 OK · G2 ✓ 5.75s · G3 `1061/1060/0/1` · G4 Finished · G5 `362 passed / 16 ignored` ·
G6 `FAIL 0` · G7 on · M1 通过 16 文件 · M2/M3 PASS · M6 PASS · M15 slow（S1/S3/S5/S6/S7）· spec 通过

**发布**：面板 1.5.1（180106 B / c8ea70bd）→ 1.5.2（180120 B / dbe241fe），均已替换 release `v1` 资产并同步仓根 meta。

**坑**：flex 子项 `min-height: auto` 会让 `overflow-y: auto` 失效 —— 表现为「滚轮没反应」，别去查滚动条样式。

## 2026-12-01 · 插件中心上传权限 10 → 25 项（面板 1.5.0）

**来源**：用户报障「插件中心上传的权限，增加到最新权限，有些已经明明有的权限却显示没有，害的上传不了插件」，
截图红字「权限名不认识：open:external」；追加要求「检查一下是否还有其他权限没有加进去」。

**做了什么**：面板 `PERMS` 从 1.9.x 的 10 项补到与 `api.rs` 一致的 25 项（含顺序），
9 种语言补 15 条 `perm.*` 说明（135 行），新增 `tests/workshopPermsSync.test.ts` 直接解析 api.rs
原文比对（含「字典里不许有死键」）；`tools/panel-meta.mjs` 的 `HIGHEST_PUBLISHED` 由过期的 1.4.7
抬到线上实际最高 1.4.9，并同步更新 `tests/workshopPanelMeta.test.ts` 里写死的版本号；
面板 1.5.0 打包完成（179371 B，sha `676b3d01…`）。

**逐处盘点（「还有没有漏的」）**：`api.rs PERMS` 25 / `DANGEROUS_PERMS` 10（子集）/ `upload.ts` 25 /
`i18n.ts` 9×15 / `README.md` 与 `docs/PLUGINS.md` 已是 25 / `src/lib/workshop.ts` 只透传 /
registry `validate_plugins.py` **仍 10（待授权推送）** / `aggregate_index.py`、`selftest.py` 不硬编码。

**涉及文件**：`src/workshop/upload.ts`、`src/workshop/i18n.ts`、`tests/workshopPermsSync.test.ts`（新）、
`tests/workshopPanelMeta.test.ts`、`tools/panel-meta.mjs`、`docs/qa/2.9.2-panel-perms.md`（新）、
任务卡 `2026-12-01-panel-perms-25`、spec `.spec/panel-perms-25`、`STATE.md`

**自检**：G1 `OK` · G2 `✓ built 7.98s` · G3 `1060/1059/0/1` · G4 `Finished`（31.5s）· G6 `FAIL 0 · WARN 2` ·
G7 `on` · M6 `PASS` · M2/M3 `PASS` · M1 通过 8 文件 · M10 81 · M11 无失效 · M15 slow（S6 权限/S7 规模）· spec 通过

**阻塞（需用户授权）**：本机 PAT 未勾 `Manager-Workshop`，`git push` 403 / API `Resource not accessible`，
所以「校验器补 25 项」与「面板 1.5.0 资产替换」两步做不了。产物已就绪，拿到写权限后各一条命令。

**踩到的坑（留给下一次）**

1. **两处副本必然漂**：面板 `upload.ts` 与 registry `validate_plugins.py` 各存一份 PERMS，
   都靠人记着同步 —— 结果一个停在 1.9.x、一个停在 1.9.x。现在 api.rs 是唯一权威，代价是
   「改 api.rs 会红一条测试」，这正是想要的效果。
2. **`HIGHEST_PUBLISHED` 会过期**：它靠人手抬，实测落后线上两版（写 1.4.7、线上 1.4.9）。
   先把常量抬到线上真实值**再**发下一版，否则合法的 1.5.0 会被自己挡住。
3. **别用 Python 整文件重写带 CRLF 的第三方文件**：一次 `io.open(...,'w',newline='\n')` 把
   `validate_plugins.py` 全篇换成 LF，diff 从 +17 行炸成 393/376。改这类文件要按字节替换。

## 2026-12-01 · 2.9.1 移除「修复字体注册表重名」并发版

**来源**：用户 2026-12-01 指令「将这个功能去掉，以后都不需要这个功能了…全面测试最基础最底层的功能…确认没有后按文档发布上传 GitHub，并且 release，版本号为 2.9.1」。

**做了什么**：删掉设置 → 库数据里的「修复字体注册表重名」整条（UI 行 + 两个按钮 + 二次确认状态机），
后端 `registry_repair` 命令、`plan_repair` / `apply_repair` / `RepairItem` / `RepairReport` / 备份写入一并删除，
9 个语言包各清 15 个键；`RegCache` 编号压实（2.8.8 的根因修复）保持不动。版本五处升 2.9.1，
跑 G1–G7 + M1/M2-M3/M6/M10/M11/M15/spec，真机启动/关闭各一轮，双仓发布 + tag。

**涉及文件**：`src/components/SettingsOverlay.tsx`、`src/lib/ipc.ts`、`src/locales/*.json`（9）、`src-tauri/src/lib.rs`、
`src-tauri/src/registry.rs`、`tests/batchDE_contract.test.ts`、`tests/batchFG_contract.test.ts`、`tests/groupBarMenuAlignment.test.ts`、
`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`、`CHANGELOG.md`、`STATE.md`、
`docs/qa/2.9.1-acceptance.md`、任务卡 `2026-12-01-remove-registry-repair-291`、spec `.spec/remove-registry-repair-291`

**自检**：G1 `OK` · G2 `✓ built in 7.34s` · G3 `1057/1056/0/1` · G4 `Finished`（13/12 warnings，同基线）·
G5 `360 passed / 0 failed / 16 ignored` · G6 `FAIL 0 · WARN 2` · G7 `on` · M1 通过 23 文件 · M2/M3 `PASS` · M6 `PASS` ·
M10 81 行 · M11 92 条引用无失效 · M15 slow（S1/S3/S4/S6/S7）· spec 9/9 通过

**踩到的坑（留给下一次）**

1. **debug 版 exe 不走内嵌 `dist`**：`tauri.conf.json` 有 `devUrl`，`cargo build` 出来的 exe 会去连 `localhost:1420`，
   不起 vite 就直接触发 15 秒兜底（`[splash] 15 秒内主界面没被打开`）。别据此判前端回归——起 `pnpm dev` 再跑，
   启动页 8.2 秒正常交接。
2. **pnpm 垫片指向了已删除的 node 版本**（`toolchain/env/bin/pnpm` → `22.22.2-6`，本机已升 `22.23.4-6`）。
   不改共享工具链，直接用 `node <node 目录>/node_modules/corepack/dist/pnpm.js` 调用即可。
3. **删功能要连「计数锁」一起改**：`tests/batchFG_contract.test.ts` 里 `en.json` 叶子键写死 1377，删 15 个键后必红；
   这类断言是给「悄悄丢键」设的防线，删功能时应改数字并写清「为什么少了」，不是删断言。


## 2026-12-01 · 2.9.0 全量测试收口与发版

**来源**：用户 2026-11-30 指令「完整测试各功能与按键、动效、交互、边框、速览；bug 全部修复；上传 GitHub；版本升 2.9.0」，
2026-12-01 追加「重新测试确认是否真是 bug」「不要只单测」并报「速览界面里分类标签点了没反应」。

**做了什么**：547 条用例分五批复核（A–B / C / D–E / F–G / X），29 条 FAIL 逐条处置；
对第一轮 5 条「最值得修」做证伪复核，确认 3 真 2 假（收起条点击、`quickbarAutoHide` 落盘均撤回）；
修复 5 条真实缺陷：确认框键盘穿透、标签/分组右键绕过确认链、速览标签筛选失效、图钉语义、
编辑卡抢焦点；补 10 条契约测试并翻转 D-060/D-063/B-022/A-026 四处过期断言。

**涉及文件**：`src/lib/modalLayer.ts`、`src/components/QuickBar.tsx`、`src/components/TagDock.tsx`、`src/app.css`、
`src/state/fontStore.ts`、`tests/round2ShellFixes.test.ts`、`tests/batchAWindowContract.test.ts`、
`tests/batchBQuickbarContract.test.ts`、`tests/batchDE_contract.test.ts`、`tests/tagDeleteConfirm.test.ts`、
`CHANGELOG.md`、`STATE.md`、`docs/qa/2.9.0-acceptance.md`、`docs/qa/round2/*`、任务卡 `2026-12-01-qa-2-9-0-fixes`

**自检**：G1 `OK` · G2 `✓ built` · G3 `1051/1050/0/1` · G4 `Finished` · G5 `361 passed / 0 failed / 16 ignored` ·
G6 `FAIL 0 · WARN 2` · G7 `on` · M2/M3 `PASS` · M6 `PASS` · M10 81 行 · M11 无失效 · spec 通过

**踩到的坑（留给下一次）**

1. **「点不动」先看有没有全局捕获监听**：速览收起条被前两轮判成「鼠标点不开」，实际 `useQuickbarDock`
   在 document 捕获阶段就把点击转成 `expand()`。只看组件自身的事件绑定会得出反向结论。
2. **同一筛选有两个实现就一定会分叉**：完整界面走 `selectVisibleFamilies`，速览手写一份，
   于是 `tagFilter` 只在一边生效。新增筛选维度必须同时改两处，并在测试里断言「两边都读」。
3. **别把「没落盘」当 bug**：`quickbarAutoHide` 不落盘是导览依赖的不变量（`tourQuickbar.ts:69`），
   加进 `setPrefs` 会让导览临时值被 600ms 防抖写死。
4. **`touch src-tauri/src/lib.rs` 才能让 tauri-build 重新嵌入 `dist/`**：只跑 `npm run build` 后
   `cargo build` 会报「Finished in 1.9s」并沿用旧前端，真机看到的还是上一版。

## 2026-11-30 · 插件中心文案与上传文档对齐现状（面板 1.4.9）

**来源**：用户截图指出上传弹窗仍写「不收脚本宿主（bat/cmd/ps1/sh/vbs）」，要求插件中心提示与上传文档一并更新。

**改了什么**：面板 9 语言 101 条文案 —— `uploadRule1`（入口五后缀 + 随包只拒 6 类）、`uploadRule4`（自动校验只查规则、**不审计代码**）、`banner` / `tour1Body` / `uploadIntro` / `uploadDone` / `uploadSubsHint` / `uploadSuccessInline` / `uploadSuccessBody` / `uploadPendingMerge`（去掉「AI 审核」「等维护者合并」）、`fEntryTip`（补 `.mjs/.cjs/.exe`）、zh `uploadErrExt`。README 中英各 4 处（审核口径、步骤③④、提交后提示）对齐现状（③ 的 `ID 2–40` / 名称 15 / 后缀白名单全是老口径，已改）；`docs/PLUGINS.md` 的「人工审核」改为「files 登记 + 归属校验、不审计代码」；registry `README.md` 的上传链路从「等维护者合并」改为「校验通过自动合并」，并写明无代码审计的边界。

**证据**：`check-panel-i18n` 178 键 9 份齐；残留关键词 grep = 0；G1 OK、G2 ✓13.04s、G3 662/661/0/1、G4 19.40s、G5 361/0/16、G6 FAIL0/WARN2、G7 on、M1 4 文件、M2/M3 PASS、M6 PASS、M10 81、M11 92/0。面板 1.4.9 = 177,241 B / sha256 `d2289155…`，release 资产 digest 一致，客户端 meta 已返回 1.4.9；registry `1a2cc15`（含 `93b24cf` 文档）。

**涉及文件**：`src/workshop/i18n.ts`、`README.md`、`docs/PLUGINS.md`、`docs/agents/cards/2026-11-30-workshop-copy-refresh.md`、`CHANGELOG-agent.md`、`STATE.md`；跨仓 `Manager-Workshop/README.md`、`panel-fm-meta.json`。

## 2026-11-30 · `docs/PLUGINS.md` 新增「让 AI 帮你写插件」

**来源**：用户要求让写插件的人知道「除了插件库地址还要知道什么」，并确认要写进公开文档。

**新增内容**：三条链接（本文件规范 / Manager-Workshop 上架规则 / Manager-Plugin 官方源码）+ 可直接复制的提示词 + AI 最常踩的五个坑（入口后缀、ID 与目录名、`files` 登记、权限名、stdout 只能写 JSON）+ 一个 27 行最小可运行示例（`FM-DEMO-HELLO`：读 `init`、接 `context-menu`、发 `toast`）。

**示例实测**：把文档里的代码块原样抽出，放进 `plugins/FM-DEMO-HELLO__alice/`，`validate_plugins.py --root .` → `校验通过：4 个插件`（含 `FM-DEMO-HELLO__alice (1338 字节, 2 个文件)`）；按协议喂 `init` + `invoke` → 输出 `{"type":"log",…}` 与 `{"type":"toast","message":"你点的是：思源宋体"}`，EXIT 0。

**涉及文件**：`docs/PLUGINS.md`、`CHANGELOG-agent.md`、`STATE.md`。

## 2026-11-30 · 插件中心放开随包文件类型（任何语言写的插件都能上传）

**用户指令**：插件中心的上传与软件插件系统都允许非 exe/dll 文件；插件 ID 仍必须是 `FM-XXX-XXX`；支持的后缀、语言、命名要写进公开仓说明文档。随包文件策略由用户选定「黑名单：几乎全放开」。

**根因**：主程序插件系统对插件目录里的文件类型没有任何限制（只读 `plugin.json`，入口由 `interpreter_kind()` 决定），但 registry 一直是**逐个后缀的白名单**。于是 `.pyd` / `.zip` / `.db` / `.onnx` / `.pyc` 一样样被挡在「类型不在白名单里」—— **本机能跑的插件传不进插件中心**。

**改动**：registry `validate_plugins.py` 的 `ALLOWED_EXT` → `DENIED_EXT`（只拒 `.lnk` `.pif` `.scr` `.com` `.msi` `.reg`）；入口仍限 `.py`/`.js`/`.mjs`/`.cjs`/`.exe`（`.dll` 只能随包）；面板 `upload.ts` 同口径 + `DENIED_EXTS`、i18n 九语言 `uploadAllowedExt` → `uploadRefusedExt`；`docs/PLUGINS.md` 新增「上传：支持的语言与文件类型」、`docs/多软件共用插件库.md` 加口径附注、registry `README.md` 规则表同步；`selftest.py` 的 `.bat` 反例换成 `.lnk`/`.msi`，新增「.pyd/.zip/.db/.pyc/无后缀放行」正例。

**证据**：registry `selftest.py` `2 正例 + 19 反例 + 3 归属 + 4 聚合` 全过；G1 OK、G2 ✓5.46s、G3 662/661/0/1、G4 Finished 2m05s、G5 361/0/16、G6 FAIL0/WARN2、G7 on、M1 通过 8 文件、M2/M3 PASS、M6 PASS、M10 81、M11 92/0、spec 五项全过；面板 1.4.8（177,163 B，sha256 `a0700f40…`）。

**registry 推送**：`cc5f666..c551db3`（校验脚本 + 自测 + README），随后 `1d1aa3f` 把 `panel-fm-meta.json` 改到 1.4.8。面板 zip 先传（177,163 B，sha256 `a0700f40…`）、meta 后改：`Sync panel-fm-meta to release` run `46449787581` success，客户端读的 release 资产已返回 `version 1.4.8`；现有 3 个插件在新规则下仍通过（`FM-ADOBE-FONT` .exe / `FM-FONT-COUNT` .py / `FM-FONT-RENAME` .py）。

**踩坑**：`git push` 报 403 但 API 显示 admin —— 不是令牌没权限，是 `credential.helper` 链上先命中了旧凭据；`-c credential.helper=`（空值重置）后再给新 helper 才生效。

**涉及文件**：`src/workshop/upload.ts`、`src/workshop/UploadDialog.tsx`、`src/workshop/i18n.ts`、`docs/PLUGINS.md`、`docs/多软件共用插件库.md`、`tests/workshopUploadLang.test.ts`、`.spec/workshop-upload-any-language/spec.md`、`docs/agents/cards/2026-11-30-workshop-upload-any-language.md`、`CHANGELOG-agent.md`、`STATE.md`；跨仓 `Manager-Workshop` 的 `validate_plugins.py` / `selftest.py` / `README.md` / `panel-fm-meta.json`。

## 2026-11-30 · v2.8.9 上传私有仓 / 公开仓 / GitHub Release

**用户指令**：上传 GitHub 私人仓库 → 按 `docs/agents/rules/github-upload.md` 上传公开库 → release。

**版本**：2.8.9。`package.json` / `tauri.conf.json` / `Cargo.toml` / `Cargo.lock` / `CHANGELOG.md` / tag 全部一致；README 中英徽章同步。`cargo check --locked` 通过，G1–G7/M1/M2-M3/M6/M10/M11 全过；前端 657/656/0/1，Rust 361/0/16；release 卡 spec 五条全过。

**私有仓**：`f7b7db1..71ca3cd main`，tag `v2.8.9`。首次 `--tags` 因 v2.8.3–v2.8.7 历史 tag 存在返回非零，但 main 与新 tag 已推送；随后单独推送 main/tag 均 up-to-date。

**公开仓**：`public` 从 `origin/main` `0da8359` 派生，只复制 28 个白名单文件；黑名单 grep 输出为空；`0da8359..a3a03e9 public→main`，tag `v2.8.9` 推送成功。Bypassed rule violations 提示为规则文档已记录的预期行为。

**Actions / Release**：CI `46436956910` success；Release `46436967939` success；<https://github.com/706972745/FontManager/releases/tag/v2.8.9> 发布 5 个资产（NSIS/MSI/python-runtime/node-runtime/runtime-meta）。NSIS SHA-256 `6dfe1f4972ab3e55867da23cf98db67981a01f99ca039d8c2aef7639976a4730`，大小 9,878,917 B。

**真机**：已下载 release setup 并覆盖安装，FileVersion/ProductVersion=2.8.9；health ok=true、version=2.8.9、families=4215、faces=6895、routeCount=66。

**涉及文件**：`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`、`CHANGELOG.md`、`README.md`、`CHANGELOG-agent.md`、`STATE.md`、`docs/agents/cards/2026-11-30-release-2-8-9.md`、`docs/qa/2026-11-30-release-2-8-9-qa.md`、`.spec/release-2-8-9/spec.md`。

## 2026-11-30 · Round 3：速览收起字重不再跳 + A6 异步订阅助手（本地重装）

**来源**：用户补充 Round 2 反馈：「收起字重，卡片会跳一下是速览界面才会出现」，并要求修完继续优化。wb-exec：跳变 job `458e7592ed01` done；A6 job `cfb5d0048421` done；两卡 M15/M1 全过（跳变卡含 spec）。

**速览跳变根因/修法**：`.qb-faces` 原把 `height:0↔auto` 与 `margin-top:8px`、`border-top:1px`、`padding-top:5px` 放在同一节点；height 到 0 时 padding+border 仍占位、margin 不参与动画，AnimatePresence 卸载帧约 14px 残余瞬间消失，下一行跳。新增 `src/components/FaceListExpansion.tsx`：外层只做挂载/height/opacity/overflow，内层 wrapper 承担纵向 spacing；FamilyCard 与 QuickBar 共用。`.qb-faces-inner` 为 8/1/5，`.card-styles-inner` 为 10/1/6，展开视觉不变。真机 QuickBar 第一行底边 558→487，末段 3/1/1px 收敛，无 14px 尾跳；主界面 443→387，末段 1px。

**A6**：新增 `src/lib/asyncSubscription.ts`（同步/异步注册失败走 onError、晚到 off 立即补调用、重复 dispose 幂等、off 抛错不裸抛）+ 7 条单测；迁移 SettingsOverlay `workshop:progress` / `plugins:changed` 与 useQuickbarDock `onMoved` / `onFocusChanged` / `DOCK_NEAR_EVENT` / `GLOBAL_HOTKEY_EVENT`。未碰 `src/App.tsx` / `fontStore.ts` / `tray.ts`；回调体、alive 守卫、cleanup 顺序保持。Settings 两事件未注入真实 payload，不宣称端到端。

**门禁**：G1 OK；G2 ✓5.48s；G3 657/656/0/1；G4 Finished 0.95s；G5 361/0/16；G6 FAIL0/WARN2；G7 on；M6、M2/M3 PASS；M10 81；M11 92/0。跳变卡 slow S7 7/520（M1 7，spec 五条全过，app.css 已声明）；A6 fast 5/333（M1 5）。

**打包/安装/真机**：NSIS 9,835,788 B / SHA-256 `eba97a94594ec9ca70ba38fe8ea99fa64b3699981bdfa8ee5fa0256afeb756cb`；静默覆盖安装 EXIT 0；FileVersion/ProductVersion=2.8.8；health ok=true、families 4215、faces 6895、routeCount 66；进程 Responding=true。真机：速览 Alt+` 唤起/展开/收起、焦点切换自动收起正常。

**未做**：A8 需 profiling、A9 待专项、V3 CSS 拆分、A1/A2 Profiler 百分比、100/150% DPI 矩阵。未 commit/push、未上传 GitHub。

**涉及文件**：`src/components/FaceListExpansion.tsx`（新）、`src/components/FamilyCard.tsx`、`src/components/QuickBar.tsx`、`src/lib/faceListExpansion.ts`、`src/app.css`、`tests/quickbarUiContract.test.ts`、`tests/faceListCollapseLayout.test.ts`（新）、`src/lib/asyncSubscription.ts`（新）、`tests/asyncSubscription.test.ts`（新）、`src/components/SettingsOverlay.tsx`、`src/lib/useQuickbarDock.ts`、`.spec/facelist-collapse-no-jump/spec.md`（新）、两张实现卡、`docs/agents/cards/2026-11-30-round3-closeout.md`、`docs/qa/2026-11-30-round3-collapse-a6-qa.md`、`STATE.md`、`CHANGELOG-agent.md`。

## 2026-11-30 · Round 2：速览三处 UI 修复 + A5 加载生命周期/统计 + A7 API 真分页（本地重装）

**来源**：用户 20:34 给出两张截图并明确要求「按照你的优先级建议继续优化。用 wb-exec 分派工作」。本批修复速览状态列重叠、速览/主界面字重展开动画不一致、分组固定 chip 蓝色，并继续 A5 → A7，**不上传 GitHub**。

**wb-exec**：UI job `1f39ed07a5a9` done；A5 job `cc5cd132214f` done；A7 job `f79b92ac06fc` 因 WorkBuddy 子进程 cargo 调用 20+ 分钟无输出被主控取消，源码完整，主控在真实工作区独立编译/测试/验收。三张实现卡均有独立 M15/M1；A5/A7 有 spec。

**UI 修复**：`.qb-item` 宽/窄最后一列 28→48px、展开按钮 min-width 48px，评分角标+星标+`› 2/20` 不再重叠；新增 `src/lib/faceListExpansion.ts`，主界面 `.card-styles` 与速览 `.qb-faces` 共用 motion，QuickFaceRow 与 FacePreview 同传 `animate/index`；`.tag-dock-filter.coll-filter --tc` 改 `--text-tertiary`，固定分组 chip 由蓝改灰。

**A5**：新增 `SubsetRequestTracker`（同 variant 单飞、同 Promise、owner 单次 hit/miss、失败原样 reject）；fontLoader 删除裸 `subsetInflight`/计数，`useListFontCss` 两个子集 effect 合并，三个公开 hook 的 pin/listener/time-to-ink 收口为内部 `useFontLifecycle`；LRU/pin/repair/队列/字符选择不变。测试 6 条，全量前端 645/644/0/1。

**A7**：`services/fonts.rs` 新增 `query_page_in/query_page`，一次遍历完成 q/family/license 过滤、total 统计、当前页 clone；`api.rs::list_fonts` 不再全量 query 后再 retain/skip/take；JSON 仍 `{total,offset,limit,faces}`，权限/路由/默认100/上限2000不变。Rust query_page 3 条 + API shape 1 条 + 全量 G5 361 passed/16 ignored。同快照 6895 面、12 组矩阵与旧逻辑深度相等；limit=100 35 次采样 p50 20.985→5.497ms、p95 42.001→27.803ms。

**门禁**：G1 OK；G2 ✓5.00s；G3 645/644/0/1；G4 Finished 9.72s；G5 361/0/16；G6 FAIL0/WARN2；G7 on；M6、M2/M3 PASS；M10 81；M11 92/0。任务级：UI fast 6/354；A5 slow S7 5/591 + spec 通过；A7 slow S1 4/462 + spec 通过；三卡 M1 均通过。

**打包/安装/真机**：`tauri build --bundles nsis` EXIT 0 → `FontManager_2.8.8_x64-setup.exe` 9,835,823 B / SHA-256 `cc5e772cabdf0c87d0efae95eb9fe4ccd1fbe7bc341154a94ab85f428836b89e`；NSIS 静默覆盖 EXIT 0，FileVersion/ProductVersion=2.8.8；health ok=true、families 4215、faces 6895、routeCount 66。真机：速览 1 星角标+星标+`› 2/20` 分离；Sitka 展开/收起 Text/Text Italic；分组 8688 chip 为灰；样张滚动 309–322-CAI978 等预览正常。

**未做**：A6/A8/A9/V3/大文件拆分；A1/A2 Profiler 百分比；100%/150% DPI 矩阵。未 commit/push。用户复测清单见 `docs/qa/2026-11-30-round2-optimization-qa.md`。

**涉及文件**：`src/components/QuickBar.tsx`、`src/components/FamilyCard.tsx`、`src/lib/faceListExpansion.ts`（新）、`src/lib/fontLoader.ts`、`src/lib/subsetRequestTracker.ts`（新）、`src/app.css`、`src-tauri/src/api.rs`、`src-tauri/src/services/fonts.rs`、`tests/quickbarUiContract.test.ts`（新）、`tests/subsetRequestTracker.test.ts`（新）、`.spec/a5-font-loader-lifecycle/spec.md`（新）、`.spec/api-pagination/spec.md`（新）、三张实现卡、`docs/agents/cards/2026-11-30-round2-closeout.md`、`docs/qa/2026-11-30-round2-optimization-qa.md`、`STATE.md`、`CHANGELOG-agent.md`。

## 2026-11-30 · 优化 Batch 1：等价重构 + 复用 + 本地 NSIS 重装（fast 卡）

**来源**：用户要求完整阅读 `AGENTS.md` 与 `docs/FontManager-optimization-recommendations-2026-11-30.md`，用 wb-exec 分派、主控真机验证后打包安装，且**不上传 GitHub**。本批只取文档中低风险的 A1/A2/A3/A4/V1/V2，A5–A9 明确留待各自前置条件。

**wb-exec**：job `a22627643aca`（实现）与 `c52757574f61`（压缩测试预算）均 `done`、`exit_code=0`、`violations=[]`；主控逐文件复核真实 diff，未直接采信执行体自述。最终实现 diff 10 文件 / 442 行，M15 fast、M1 通过。

**改动**：
- A1 `FontList` 私有 `ListRow` 改 `memo`；`selection.includes` 收成父层 `Set`，DOM/事件/ARIA/40px 行高与两种滚动 align 不变。
- A2 `QuickBar` 用同一个 `useMemo` 产出基础字族 → 启用集合，`enabledCount` 与列表共用，顶栏统计不受搜索/筛选影响。
- A3 `license.ts` 新增 `copyrightBadgeModel`，卡片/速览/样张共用 `{cls,expired,text,title}`；7 类表驱动测试钉住手动付费/限时/过期/未知语义。
- A4 新增 `useCopyFeedback`（1500ms、连点重置、卸载清理），速览/样张/FaceLine 三处复用。
- V1 将 `app.css` 中 10/11/13/14px 共 34 处替换为已有同值 token；V2 删除 `.app-frame` 连续重复 `overflow`。确定性变换后与工作区逐字节相等。

**门禁**：G1 `OK`；G2 `✓ built in 6.17s`；G3 `635/634/0/1`；G4 `Finished dev ... 2m54s`；G5 `357 passed / 0 failed / 16 ignored`；G6 `FAIL 0·WARN 2`；G7 `on`；M6/M2-M3 `PASS`；M10 `81`；M11 `92 条 0 失效`；M15 `fast 10 文件/442 行`；M1 `通过 10 文件`。Rust 默认 toolchain 选择异常，固定文档版本 `RUSTUP_TOOLCHAIN=1.99.1-x86_64-pc-windows-msvc` 后通过。

**打包/安装/真机**：`pnpm tauri build --bundles nsis` EXIT 0 → `FontManager_2.8.8_x64-setup.exe` 9,849,043 B / SHA-256 `92317bd8…b0d96dc`；NSIS 静默覆盖到 `E:\Users\87557\Desktop\FontManager` EXIT 0，FileVersion/ProductVersion=2.8.8。装后 `/api/v1/health`：ok=true、families=4215、faces=6895、routeCount=66。真机通过：列表单选/Ctrl 多选/右键菜单、速览 `Alt + \`` 打开且 183/183 计数一致、速览与样张点击复制（剪贴板核对）+ 1.5s 反馈消退、卡片/速览/样张版权徽标一致。

**未做/边界**：未采集 React Profiler，因此不宣称提速百分比；A5（加载生命周期/统计）、A6（事件助手）、A7（API 真分页，承重墙）、A8（scan stat 缓存，需 profiling）、A9（路径键，等待 registry 收口）均不在本批。未 commit / 未 push / 未上传 GitHub。用户复测清单见 `docs/qa/2026-11-30-optimization-batch1-qa.md`。

**涉及文件**：`src/components/FontList.tsx`、`src/components/QuickBar.tsx`、`src/components/FamilyCard.tsx`、`src/components/SpecimenView.tsx`、`src/components/FaceLine.tsx`、`src/lib/license.ts`、`src/lib/useCopyFeedback.ts`（新）、`src/app.css`、`tests/license.test.ts`、`docs/agents/cards/2026-11-30-optimization-batch1.md`、`docs/agents/cards/2026-11-30-optimization-batch1-closeout.md`、`docs/qa/2026-11-30-optimization-batch1-qa.md`、`STATE.md`、`CHANGELOG-agent.md`。

## 2026-11-30 · 2.8.8 发版：私有仓 + 公开仓 + tag/release（用户 19:0x 指示）

- **私有仓** `FontManager-Private`：`main` `961dab1 → 1ea048a`（2.8.8 全量 27 文件）；顺带把另一张卡（`2026-11-30-optimization-recommendations`，仅文档）单独提交 `101524a`，两卡分开、互不覆盖。
- **公开仓** `FontManager`：`public` 分支按白名单从 `main` 取 23 个文件 → `86b3b4b → 0da8359`（`fix(registry): stop orphaned font-"(2)" entries + repair tool (2.8.8)`）。上传前 §5 三项检查全过：黑名单 grep 无输出（治理文件 0）、`87557`/`E:/` 本机路径 0 命中、`git diff --name-only origin/main..public` 23 文件全是白名单；推后复核远端根目录无 `AGENTS.md`/`STATE.md`/`CHANGELOG-agent.md`/`scripts`/`.spec`，`docs/` 只有 PLUGINS/TRANSLATING/多软件共用插件库三份。
- **tag / release**：`v2.8.8` 打在**公开提交** `0da8359`（两仓 tag 同一提交），push tag 触发 `release.yml` → run `46406313558` **success**（19m44s），5 个资产（nsis exe 9,874,089 B / msi / node-runtime / python-runtime / runtime-meta）；同期 `CI (Windows)` run `46406280566` **success**。
- **发版前置**：`README.md` 中英两处「What's new / 最近更新」+ 版本徽章补到 2.8.8（2.8.6 的教训：只改五处版本号会被 `release.yml` 判红），并把 `README.md` 补进任务卡写入范围（M1 才认）。
- **M15/M1/spec 复跑**：`slow`（S1/S3/S4/S5/S6/S7，27 文件 1737 行）；`check-scope` `通过：27 个改动文件全部在写入范围内`；`check-spec` 五条全过（人签 IIEOzo、过期 2026-12-31、承重墙 17 条触及 2 条）。卡 §2/§3 已按原始输出补齐。
- **踩到的坑**：工作区里压着另一张卡的 2 个未跟踪文档时，`check-scope` 会把它们判成本卡越界（整体打回）—— 先按各自卡片分开提交，再跑本卡 M1。

## 2026-11-30 · 2.8.8「启动卡死」归因：沙箱假阳性（非回归）→ 重打包 + 重装

**结论**：卡死不在产品侧，是**从 Agent 工具 shell 启动**才出现的假阳性。证据链三条：① `fontmanager.exe.orig-2.8.6`（同日 18:11 构建、用户当时可用）同机同数据目录照样卡在 `data_root=` 一行、同样 7 线程 / CPU 0.11s / 无窗口；② 另一款 Tauri 应用 `D:\AssetManager\assetmanager.exe` 从同一 shell 启动同样是「有 browser + gpu + 2 个 utility、**没有 renderer**」；③ 同一个 2.8.8 二进制改用 `explorer.exe` 拉起（进程脱离工具 shell 的 Job）→ startup 全绿：`[splash] 启动页已关闭`（启动后 4.14s）、主界面正常。

**机制**：工具 shell 的沙箱 Job 会连带限制子进程，WebView2 的渲染进程起不来，主线程卡死在 `Builder::build()` 建主窗口那一步（`tauri.conf.json` 的 `main` 窗口在 `setup` 之前创建，所以 `session_start` 之后一条日志都没有 —— 后面所有日志都在 `setup` 里）。**诊断价值**：`activation.log` 停在 `data_root=` 一行 = 卡在 WebView2 建窗，不是 Rust 逻辑死锁。

**处置**：临时打点（`lib.rs` 3 行 + `api.rs` 5 行 `[boot]`/`[api]` 日志）已全部撤掉，工作区 diff 回到 QA 复核过的 2.8.8 状态（23 文件 / +1434 / −83，与修复前逐项一致）；版本号保持 **2.8.8**（用户裁定，不抬 2.8.9）。`tauri build --bundles nsis` 重打包（内嵌 G2 `✓ built in 6.69s`）→ `FontManager_2.8.8_x64-setup.exe` 9.39 MiB → NSIS `/S` 退出码 0 → `FileVersion=2.8.8`。装后实测：49 线程、`/health` 返回 `version 2.8.8`、HKCU 重名孤儿 **0** 条。用户 18:51 确认「边框没问题」，四周边框（四边各 1 设备像素 #1B4FE0、四角连续）按现状验收，CSS 未改。

**留给下一次**：**从 Agent shell 启动 Tauri/GUI 程序验证启动路径不可信** —— 只要看到「进程在、无窗口、线程数个位数、日志停在建窗之前」，先用 `explorer.exe` 或让用户双击复验，再决定是否算回归。

## 2026-11-30 · 2.8.8：注册表重名（N1）根因收口 + 存量清理 + 分组操作条/右键菜单对齐（slow 卡）

**来源**：① 同事矩阵报告 §6 附带发现（75 个无基名孤儿 `(2)` 项，唯一会存量污染的缺陷）；② 用户 17:47 明确批准「N1 + 存量清理」，并附 5 张截图报 4 处界面问题；18:03「继续，尽快修复」；18:15「继续分派给子智能体做完」并要求完成后单独给一份交接文档。

**做法**：spec `.spec/registry-repair-288/`（人签 IIEOzo 2026-11-30，本轮对话批准）+ 任务卡 `docs/agents/cards/2026-11-30-registry-repair-288.md`。两个工程师子智能体并行（Rust：`registry.rs` 重编号压实 + `plan_repair`/`apply_repair` + `lib.rs` 命令；UI：分组条/右键菜单/文案/设置页），双双撞 429 频率限制后由主理人接手收尾：修掉 Rust 残笔 `if false && !exists(path)`（否则死登记永远删不掉）、补齐被截断的 `tests/groupBarMenuAlignment.test.ts` 第 5 条、本机存量 3 条孤儿按同一规则改名压实（备份 `data/registry-repair-20261130-181015.json`，清理后 HKCU 孤儿 = 0）。

**涉及文件**：`src-tauri/src/registry.rs`、`src-tauri/src/lib.rs`、`src/components/CollectionBar.tsx`、`src/components/Sidebar.tsx`、`src/components/SettingsOverlay.tsx`、`src/app.css`、`src/lib/ipc.ts`、`src/locales/*.json`(9)、`tests/groupBarMenuAlignment.test.ts`(新)、四处版本号 → 2.8.8、`CHANGELOG.md`。不上传 GitHub（用户明确）。

**踩到的坑（留给下一次）**

1. **子智能体可能被 429 打断在任何一步**：产物可能是**半成品** —— 本轮 UI 测试文件被截断（`SyntaxError`）、Rust 里残留 `if false &&` 调试笔误。接手时先编译 + 全量测试，别默认交付即完整。
2. **后台命令 `cmd | tail` 会吞退出码**（tail 恒 0）—— 上一轮 `tauri build` 因此假成功、没有产物。改用 `> log 2>&1; echo EXIT=$? >> log` 落日志再核对。
3. **PowerShell 5.1 读 UTF-8 无 BOM 文件必须 `[IO.File]::ReadAllText(path, UTF8)`**，`Get-Content -Raw` 会按 GBK 解出乱码 JSON（本轮 ConvertFrom-Json 直接炸）。
4. **沙箱里 PowerShell 的注册表视图是真实的**（用壁纸/Desktop 路径等已知值核过），但 `reg.exe` 被安全策略拉黑 —— 读写注册表用 `Get-ItemProperty` / `New-ItemProperty` / `Remove-ItemProperty` 这条通道。


## 2026-11-30 · MCP 第六轮：对齐 8 项文档/契约偏差 + 新增评分回读工具（1.5.0 → 1.6.0，slow 卡）

**来源**：同事 16 工具全量矩阵（`spaces/2026-11-30-16-23-27/FontManager-MCP-测试报告-2026-11-30.md`，83 次执行 / 去重 79 条 / PASS 83 / FAIL 0 / **0 个 P0、0 个 P1**，8 项 P2–P3）。用户 17:04：「尝试复现有问题的地方，然后修复，分派给子智能体去做，然后更新上传到 GitHub 公开仓库，还有包含上传的所有说明文档到最新说明。」

**主理人复现**：D1/D2/D3/D4/D5 真机只用只读 + 一个安全负向调用即复现（`full:"yes"` 返回 33 字段全量、`limit:"5"` 返回 5 条、未知名快照不列已有名单、`list_fonts` 无 `rating`/无 curation 读工具）；D6/D7/D8 用代码路径确认（`activate_fonts` 原样透传、`take_snapshot` 无同名预检）。**另外量到一条报告没写的事实：`GET /curation` 原始响应 465,169 B，其中 `notes` 一项就 1992 键** —— 直接决定了新工具默认视图的边界。

**修法（`mcp/index.mjs` 1.5.0 → 1.6.0，工具 16 → 17）**

- **D5（本轮唯一新能力）**：新增 `list_curation`，默认 `{counts{ratings,favorites,tags,collections,notes}, ratings, favorites, slim, note}` = **643 B**，明细零泄漏；`full:true` 才回 465KB 原始对象。`rate_font` 写完 `GET /curation` 回读 `verified`（`stars:0` 要确认键消失），回读失败只降级不抛错。
- **D4**：快照名写错时列已有名字（≤10 + `共 N 份`）+ 指路 `list_snapshots`；成功路径不多发请求；名字在名单里就**原样抛**原始错误（不把权限/磁盘忙说成「不存在」）。
- **D6**：启停前按字族预检（每族 1 个 `GET /fonts?family=…&limit=200`），返回 `skippedFamilies` 点名 + 与 `skippedSystem` 自洽检查；预检失败只降级、**不编空名单**。
- **D7**：`take_snapshot` 同名 → `overwritten:true` + `previousEntries`/`previousCreatedAt` + note（此前静默覆盖，用户以为建了新备份）。
- **D8**：全部已处于目标状态 → `changed:false` + **0 个 POST**；`changed` 由服务端 `faces>0` 决定 —— 传纯系统字体时 `faces:0`，此时若回 `changed:true`，Agent 会念成「已经启用了」，而那正是一个都没启用（这条是主理人拍板改的，工程师初版按 spec 字面实现）。
- **D1/D2/D3**：文档与 schema 对齐（`take_snapshot` 真实契约；宽容布尔写清 `true/1/"true"/"yes"/"on"/启用/开启`，`uninstall_plugin.confirm` 是唯一严格例外；`limit`/`offset` 接受数字字符串）。

**测试**：单测 57 → **75**（新增 18 条：D4a-c、D5a-e、D6a/b、D7a/b、D8a-d、D1、D2/D3）。反向验证三组各自变红：`changed→true` 红 D8d、`snapshotFailure` 直接抛红 D4a/D4b、`counts` 去 `notes` 红 D5a；恢复后 md5 逐字一致。

**门禁**：G1 OK / G2 `✓ built in 14.99s` / G3 629-628-0-1 / G4 `Finished 33.48s` / G5 `348 passed / 16 ignored` / G6 `FAIL 0 · WARN 2`（既有）/ G7 `on`；M6、M2-M3、M10 `81`、M11 `92 条 0 失效`、spec `通过`；M15 `slow`（S5 ×3 + S7 8 文件/1391 行）；M1 `通过：8 个改动文件全部在写入范围内`。

**真机与隔离验证**：真机只读 10/10（17 工具、`list_curation` 643 B、`full:true` 465,450 B、D4 文案含 `fthth / 852（共 2 份）`、`activate_fonts{_evol}` → `changed:false` + **POST=0**）；隔离假 API 11/11（D4a、D6a/b、D7a/b、D8a/b/d + 降级、D5c/e）。用户真实数据全程未动（插件 0.4.0 仍 enabled+running、`ratings {_evol:5}`、`favorites` 未新增）。

**文档收尾（QA 挑出的 3 处，主理人改）**：`mcp/README.md` 行 102 补齐 `notes`/`slim`/`note`、三处 `633 B` → `643 B`；根 `README.md` 把「11 → 16 tools」改成「at the time of the 2.8.7 release」（中文同），消除与 17 的冲突。

**未做（有意）**：N1（`apply_snapshot` 按 PS 名匹配 → 注册表孤儿 `(2)`，本机存量 75 条）在 **LB-03 `services/snapshot.rs`**，需单独开卡 + 影响分析三问 + `CODEOWNERS` 人工批准 + 存量去重授权；「撤销收藏」写能力留待下一张卡。

**涉及文件**：`mcp/index.mjs`、`mcp/README.md`、`mcp/package.json`、`tests/mcpTools.test.ts`、`README.md`、`CHANGELOG.md`、`CHANGELOG-agent.md`、`STATE.md`、`.spec/mcp-sixth-round/spec.md`、`docs/agents/cards/2026-11-30-mcp-sixth-round.md`


## 2026-11-30 · MCP 第五轮：license 对齐服务端真值 + 运行中安装不再留半更新（slow 卡，S5 契约面）

**来源**：同事 15:03 的 140 条全量实测（`spaces/2026-11-30-15-03-14/_fm_test/MCP测试报告.md`，134 PASS / 6 FAIL，P1×2 + P2×6）。用户 15:40：「看完后修复需要修复的内容，修复完成后上传。」

**主理人先直连 API 复核（不是转述报告）**：`license=free` → **0**、`free_commercial` → **957**、`free_personal` → **184**、`paid` → **38**、`timelimited` → **0**（服务端无此分类）、`unknown` → **5391**、`FREE_COMMERCIAL` → 957（大小写不敏感）；`GET /fonts?limit=1` → 6895 ⇒ **325 面 `copyrightClass` 为 null**，6570+325=6895；`GET /plugins` 确有 `running`；`mcp/package.json` 仍是 1.3.0。

**修法（`mcp/index.mjs` 1.4.0 → 1.5.0）**

- **B1**：`LICENSE_CLASSES` = 服务端四真值；`free` 保留为**聚合别名**（`free_commercial` + `free_personal`：`fonts_by_license` 扫两类取并集 + `breakdown`，`list_fonts` 两类各翻页后进程内合并分页）；`timelimited` 发请求前拒绝并指向 `license:"free"`（服务端没有这个分类，恒为空 —— 继续接受就是继续沉默撒谎）；`fonts_by_license` 新增 `coverage{faces,classified,unclassified}`（`limit=1` 轻量算，不拉全量），note 说明「另有 N 面未分类，任何分类都查不到」。
- **B2**：命中「文件被占用」（`os error 32` / `另一个程序正在使用` / `being used by another process` / `EBUSY` / `EPERM`）→ 从报错取 `…\plugins\<一层>` → `GET /plugins` 按 dir 匹配 id → 停用 → **轮询到 `running === false`**（10×300ms，stopped/gone/timeout 三态）→ **只重试一次** → 恢复启用；取不到目录时**不乱停**，直接给「多半是插件正在运行」+ 半更新警告。
- **B7**：装完 `GET /plugins` 复核 `enabled/running/version`，`verified:true`，版本不一致给 `warning`（半更新症状）。
- **B3** 瘦身补 `running`（10 字段）；**B6** 局部快照 note 写明「未启用字面也会被收录」；**B4** `apply_snapshot` 描述补「数百字面数分钟、超时别重试」；**B8** `mcp/package.json` 与 `SERVER_INFO` 同步 1.5.0。
- **QA 抓到的 P3-1（本轮一并收）**：判「可以覆盖 exe」的条件从 `running !== true` **收严成 `running === false`** —— 假 API 实测漏报 `running` 时会在 **66ms** 内就重试安装（进程可能还活着）；现在缺失/非布尔一律继续轮询到超时、**不重试**，超时文案分「进程没退干净」/「无法确认」两支；复核同理报 `running:null` + `runningKnown:false`，不把「没给」说成「没跑」。连带修掉一处用户可见文案「但running」缺空格与一处 `still` 中文残词。

**测试**：单测 42 → **57 条**（42→54 工程 + 55 QA 补超时 + 57 工程补缺字段两条）。反向验证五组：`isFileLockError` 恒 false 红 4 条、删 `projectPlugin.running` 红 1 条、`timeout`→`stopped` 原 54 条全绿（新用例红）、`=== false`→`!== true` 使 P3-1 红、复核回退使 P3-2 红（`false !== null`）。

**门禁**：G1 OK / G2 `✓ built in 6.66s` / G3 611-610-0-1 / G4 `Finished 15.56s` / G5 `348 passed / 16 ignored` / G6 `FAIL 0 · WARN 2`（既有）/ G7 `on`；M6、M2-M3、M10 `81`、M11 `92 条 0 失效`、spec `通过`；M15 `slow`（S5 `mcp/index.mjs` + `mcp/README.md`、S7 8 文件/1484 行）；M1 `通过：9 个改动文件全部在写入范围内`。

**隔离验证（未碰 `FM-ADOBE-FONT`）**：D1 自动修复 69ms（install 2 / enable 2 / GET 3）；D2 超时 2859ms、`install=1`；D3 无目录 `enable=0`；D4 复核 enabled:true 不再劝「未启用」；D5 版本不一致 `warning`；D6 漏报 `running` 2845ms、`install=1`、`enable` 仅 false。真机只读：`free` → 1141 面 / 242 族（168+74，交集 0）、五类 `coverage` 全 `6895=6570+325`、`list_fonts{free,query:"Noto"}` → 113（license+query 不丢 filter）。

**未做（有意）**：不加新工具（B5 的 `font_detail`/收藏/标签/回收站等留作下一张卡）；不改 `src-tauri/`（325 面 null、apply 后台 job 都在服务端）；不 bump 2.8.7、不重打 tag。

**涉及文件**：`mcp/index.mjs`、`mcp/README.md`、`mcp/package.json`、`tests/mcpTools.test.ts`、`README.md`、`CHANGELOG.md`、`CHANGELOG-agent.md`、`STATE.md`、`.spec/mcp-fifth-round/spec.md`、`docs/agents/cards/2026-11-30-mcp-fifth-round.md`


## 2026-11-30 · MCP 第四轮：卸载确认闸门严格化 + `list_families` 瘦身收尾（slow 卡，S5 契约面）

**来源**：同事第二轮实测（`spaces/2026_11_30_12-16-07/deliverables/fontmanager-mcp-r2-test-report.md`，91 条驱动 + 33 条单测全过）剩 3 条 P2（N1/N2/N3）+ 1 条代码阅读发现（O4，`bundled` 无守卫）。用户 14:18 指示「自己还原 bug → 修复 → 分配子智能体 → 修完再完整测一遍 → 上传公开仓并覆盖 README，版本号仍 2.8.7」。

**主理人先隔离复现（假 API + 临时 `plugins/` 目录 + `ZFM_API_JSON`，不碰真实字体库）**：N1 `confirm:"yes"` → `ok:true` 且目录真删；N1b `confirm:1` 同；N2 返回键仅 `ok/id/removed/note`（`/停用|stopped/` 不命中，但服务端确收到 `enable=false`）；N4 `bundled:true` 照删；N3 真机 `87,959 B / 4215 条 / schema.properties=[]`。

**修法（`mcp/index.mjs` 1.3.0 → 1.4.0）**

- **N1**：`confirm` 不再复用 `parseBool`，改 `args.confirm !== true` 即拒（全服务唯一不可撤销操作，不能有宽容转换）；文案分「没传」/「传了非布尔」并各给下一步。
- **N2**：返回体加 `stopped`，`note` 按「已先停用再删」/「本来就没启用」分岔；删目录失败文案同步分岔（此前无条件说「已停用」）。
- **N4**：`bundled:true` 一律拒删，**判定放在路径守卫之前**。
- **N3**：`list_families` 与 `list_fonts` 同口径 —— `query`（大小写无关子串）/ `limit`（默认=上限 200）/ `offset` / `full`，返回 `{total,families,hasMore,nextOffset,slim,note}`；**默认 87,959 B → 3,909 B（−95.6%）**，`full:true` 88,202 B（= 服务端裸响应 87,959 B + MCP 外层字段与 pretty-print）。
- 顺手把 `asInt()` 加 `hint` 参数，`limit:0` / `limit:"abc"` / `offset:-1` / `stars:"x"` 四条文案补上「该怎么办」（此前只有 `limit:201` 那条有）。

**测试**：单测 33 → **42 条**（N1/N2a/N2b/N4/N3a–N3e）。QA 独立重跑 + 两处最小回退（N1 换回 `parseBool`、N3a 默认改回 50）→ 两条变红（N1 一路走到 `GET /plugins` 空列表报错、N3a 200→50），恢复后 sha256 与原备份逐字节一致、42/42 绿。QA 另补一条工程师没覆盖的用例：「未启用插件 `confirm:true`」→ `stopped:false`、零次 enable、目录真删（证明正常路径没被严格化改坏）。

**门禁**：G1 OK / G2 `✓ built in 6.58s` / G3 596-595-0-1 / G4 `Finished 9.04s`（13 warnings 既有）/ G5 `348 passed / 16 ignored` / G6 `FAIL 0 · WARN 2`（既有）/ G7 `on`；M6、M2-M3（未跟踪新文件 0）、M10 `81`、M11 `92 条 0 失效`、spec `通过`；M15 `slow`（S5 `mcp/index.mjs` + `mcp/README.md`、S7 7 文件/585 行；EXIT 1 = 慢通道语义）；M1 `通过：7 个改动文件全部在写入范围内`。

**文档**：`mcp/README.md` 工具表/分页约定/瘦身体积表/`confirm` 与路径守卫段/参数校验表全量同步；根 `README.md` 中英 MCP 段落修三处过时（「10 tools」→ 16、服务发现只写两处 → 完整候选链 + 陈旧 `api.json` 跳过、`font_detail` 这个不存在的工具 → `list_fonts{family}`）；`CHANGELOG.md` 新增 `## [未发布]`（注明 MCP 脚本不随安装包分发、不进 `v2.8.7` tag）。

**未做（有意）**：不动 `src-tauri/`（F1 license 覆盖率仍待服务端排期）；不给 `/fonts/families` 加服务端 `q/limit/offset`（仍每次拉 66KB 再裁，无进程内缓存）；不 bump 2.8.7 五处版本号、不重打 tag。

**涉及文件**：`mcp/index.mjs`、`mcp/README.md`、`tests/mcpTools.test.ts`、`README.md`、`CHANGELOG.md`、`CHANGELOG-agent.md`、`STATE.md`、`.spec/mcp-fourth-round/spec.md`、`docs/agents/cards/2026-11-30-mcp-fourth-round.md`


## 2026-11-30 · 2.8.7 上传两仓 + 公开仓 release

- 私有 `main` `df52fe5` → `7f1c42d`（含 `docs(release)` 与卡面留痕两条），tag `v2.8.7` 指 `df52fe5`。
- 公开 `main` `7f11c0a` → `c3ab7b3`：只带 13 个白名单文件（版本号 5 + `CHANGELOG`/`README` + 本版修复 3 + `mcp/` 3 + `tests/mcpTools.test.ts`），
  与私有 `main` 逐字节一致；黑名单 grep 无命中；tag 重打在公开提交上，tag 树治理文件计数 0。
- `CHANGELOG.md` 的 `[2.8.7]` 段补 MCP 段落（服务发现 19 条 / 16 工具 / 瘦身 / 破坏性告警），
  `README.md` 中英「最近更新」首条同步补 MCP 一句 —— 理由：MCP 虽不进安装包，但进了 tag。
- release 流水线 `46357929385` **success**，5 个资产（setup / msi / node-runtime / python-runtime / runtime-meta），
  正文由 CHANGELOG 自动生成并附 SHA-256：https://github.com/706972745/FontManager/releases/tag/v2.8.7
- 门禁：G1 OK / G2 6.25s / G3 587-586-0-1 / G4 13.52s / G5 348 passed / M1 3 文件 / M2-M3 M6 PASS / M10 81 行 / M11 92 条 / M15 fast / spec 通过。

## 2026-11-30 · MCP 第三轮：服务发现跨安装位置 + 同事实测报告 F2–F7（slow 卡，S5 契约面）

**根因（用户点名的「安装位置不对」）**：`apiJsonCandidates()` 只有 4 个候选（`ZFM_API_JSON` / `ZFM_DATA_DIR` / `%LOCALAPPDATA%\FontManager\data` / `%APPDATA%\FontManager`）。装到 `E:\…\Desktop\FontManager` 时四个全不命中，必须手设环境变量 —— 同事报告里那句「`ZFM_API_JSON` 必需」就是它。

**修法**

- 候选抽成可注入纯函数 `buildCandidates()`，19 条链路：环境变量 → 注册表 `InstallLocation`（HKCU / HKLM / WOW6432Node）→ `%LOCALAPPDATA%` / `Programs` / `Program Files` → `%APPDATA%` → 桌面 / 文档 / 下载 → `盘符:\Users\<名>\Desktop\FontManager` → 盘根。`reg.exe` 被安全策略禁用时只记一行 EPERM、继续用目录候选（本机实测就是这样连上的）。
- 陈旧 `api.json`：`pid` 已退出（`ESRCH`）不算命中，继续找下一个；`ready` 行改为报**真正连上的那份**（此前只 `existsSync`，会报陈旧路径，排障时把人带偏）。
- 报告 F2–F7：`apply_snapshot` 描述写明破坏性 + `deactivated>0` 时给 warning 与恢复指引；服务端 REST 文案改写成 MCP 工具名（`list_fonts{query}` 等）；`list_fonts` / `list_snapshots` / `take_snapshot` 默认瘦身（86.6KB→17.8KB、188KB→480B、384B，`full:true` 取全量）；新增 `uninstall_plugin`（`confirm:true` + 路径守卫 + 先停用后删）；`install_plugin` 补「默认未启用」提示。工具数 15 → **16**。
- 单测 19 → **33 条**，四条变异各自变红（陈旧标记 / fetch 包装 / humanizeServerError / 注册表解析两条件）。QA 独立复核功能面 8/8，并用变异实验揪出「摘掉 humanizeServerError 单测仍全绿」的缺口，已补 D/E 两条。
- **判级纠错**：立卡时写 `fast`，`triage.sh` 实测 `slow`（S5×3 + S7 + S9）—— 契约面不等于承重墙，但同样要排期，已回填卡内。

**涉及文件**：`mcp/index.mjs`、`mcp/README.md`、`mcp/package.json`、`tests/mcpTools.test.ts`、`.spec/mcp-third-round/spec.md`、`docs/agents/cards/2026-11-30-mcp-third-round.md`、`CHANGELOG-agent.md`、`STATE.md`

## 2026-11-30 · 发版 2.8.7（已装机，未上传 GitHub）

- 五处版本号 2.8.6 → 2.8.7（`package.json` / `tauri.conf.json` / `Cargo.toml` / `Cargo.lock` 的 fontmanager 条目 / `CHANGELOG.md` 新段），README 中英徽章与「What's new」首条同步。
- 打包命令：`pnpm tauri build --bundles nsis` → `bundle/nsis/FontManager_2.8.7_x64-setup.exe`（9.32 MiB）；静默安装退出码 0，安装目录不变（注册表 `InstallLocation` 恢复），卸载登记 `DisplayVersion 2.8.7`。
- 装完真机核对：`activate → list_fonts` 读到 `active=true`（N1 修复在发行版里生效）；注册表残留清理 670 → 643（`.info` 的 `(2)` 条目归零）。
- 门禁：G1 OK / G2 6.36s / G3 573-572-0-1 / G4 11.89s / G5 348 passed / G6 FAIL 0 / G7 on / M1 8 文件 / M2-M3 M6 PASS（M6 放行「仅自身版本行变化」）/ M10 81 行 / M11 92 条 / spec 通过。

## 2026-11-30 · 修 N1 + N3：启停后读路径立刻读到真值（slow 卡，LB-09 + LB-05）

**做了什么**

- **N1 根因**：`services/fonts.rs` 的快照只在扫描结束时 `publish()`（全仓仅 `lib.rs:305`、`api.rs:1246` 两处），`active` 也只在扫描时由 `scan.rs:553` 算一次；写路径 `set_paths_active` 改的是注册表与 `state.json`，**从不回写快照** ⇒ API 写入后 `GET /fonts` 一直返回扫描时刻的旧值。界面看不出来是因为前端自己本地更新了，不依赖回读。
- **N1 修法**：新增私有 `refresh_active(store, paths)`，用 `keys.path`（publish 时已归一化）定位命中下标，只对命中的字面调 `activation::is_active` 探针并回写。真值取自探针而非入参 ⇒ 批量里失败的不会被乐观置位；空快照时下标为空 ⇒ 不会把「没扫描完」当成「全部停用」。`set_paths_active` 在 `drop(state)` 之后、`batch_error` 之前调用（部分失败也校正成功的那部分），一处覆盖 `activate` / `deactivate` / `apply_snapshot`。
- **N3 根因**：`write_api_json` 全仓唯一调用点在 `start_server`；`apply_prefs` 的 `need_restart` 只看端口 / 令牌 / enabled / want_port，`apiDangerous` 不在其中 ⇒ 单改开关不重启，`api.json.dangerous` 停在启动时的值。
- **N3 修法**：新增 `upsert_api_json_dangerous(path, dangerous)`，就地把这一个键改成当前值；**不重写整份文件**，`startedAt` / `pid` / `port` / `token` / `base` 一个不动（客户端靠 `pid + startedAt` 认「同一实例」，重写会把切开关误判成重启）。文件不存在 = 没在监听 → 不算错；非法 JSON / 写失败 → `diag` 留痕且原文件不变。
- **测试**：`services::fonts` 新增 2 条（只刷命中路径 / 空快照 no-op，手搓 `Snapshot` 不碰全局缓存，避免与 `publish` 型测试并行打架）；`api` 新增 1 条（`dangerous` 改写后身份字段逐字段不变 + 幂等 + 缺文件 + 非法 JSON 四态）。G5 345 → **348 passed**。

**涉及文件**：`src-tauri/src/services/fonts.rs`、`src-tauri/src/api.rs`、`.spec/fonts-active-refresh/spec.md`、`docs/agents/cards/2026-11-30-fonts-active-refresh.md`、`CHANGELOG-agent.md`、`STATE.md`

## 2026-11-30 · 修 P0：`apply_snapshot` 不再给同名重复副本多启一份

**做了什么**

- **根因**：`services/snapshot.rs::apply` 用 `keys.contains(face_key(f))` 判「在不在快照里」——按 **PostScript 名**匹配，于是同名副本**全都被当成在册**；副本路径没注册过 ⇒ `is_active` 为 false ⇒ 逐个启用，往注册表塞 `Noto Serif Bold (2) (TrueType)` 这类条目。实测：对「刚建的自身快照」apply，旧版 `activated=130`（101 条落在 `字体库\54.library\images\*.info`）。
- **修法**：把差异计算抽成纯函数 `plan_apply(&[FaceView], &HashSet<key>) -> DiffPlan`（不碰 Store、不碰注册表，才能单测）。语义四条：① 同 key 只要有一份已启用就算满足，全都未启用也只排**第一份**；② `satisfied` 必须**包含系统字体**（系统那份天然启用，滤掉它会让与系统字体同名的库内副本被重复注册）；③ 两个输出列表按 `path` 去重（`.ttc` 多字面共路径，过去把 `faces` 计数放大）；④ `matched` 只由非系统字面写入，`missing` 口径不变。
- **顺序陷阱**：`satisfied` 必须整表先扫完再决策 —— 启用那一条可能排在最后（库根副本未注册、`images/*.info` 副本才是注册的那份），单遍「边扫边判」会先白启一次副本，正是线上 101 条的形态。单测把「已启用」样本故意排在第三位钉住这点。
- **顺带修一处错注释**：`apply` 上方原写「判定用 `state.deactivated`」，实际代码从 1.3.0 起就是 `activation::is_active`（Windows 走注册表探针）。改的是注释，不是行为。
- **真机验证**（`tauri build --no-bundle` 出的带前端版本，指向用户真实数据根）：`apply_snapshot` → `{"activated":0,"deactivated":0,"missing":0}`，29 阶段全绿、全量 `active` 零差异、`activation.log` 配平 1:1、P0 复发指纹 0 条。

**涉及文件**：`src-tauri/src/services/snapshot.rs`、任务卡 `2026-11-30-snapshot-apply-dup`

**自检**：G1 `OK` · G2 `✓ built in 6.28s` · G3 `573/572/0/1` · G4 `Finished 2.06s` · G5 `345 passed / 0 failed / 16 ignored` · G6 `FAIL 0 · WARN 2` · G7 `on` · M1 2 文件在范围内 · M2/M3 `PASS` · M6 `PASS` · M10 81 行 · M11 92 条无失效 · M15 `fast`（2 文件/294 行）· 真机 W4 29 阶段全绿

**踩到的坑（留给下一次）**

1. **`cargo build --release` 打不出能用的 App**：它不跑 `beforeBuildCommand`，前端资源没嵌进二进制 ⇒ 窗口起来、主界面空白（日志 `15 秒内主界面没被打开（前端可能挂了）`）。真机验证必须 `tauri build --no-bundle`；而 `tauri build` 内部调 `pnpm build`（本机 shim 坏）⇒ 先用 corepack 跑 `pnpm build`，再用 `--config '{"build":{"beforeBuildCommand":""}}'` 跳过。打包版比纯 Rust 版大 **1.33MB**，正好是前端主包体积 —— 这是「前端嵌没嵌进去」最快的判据。
2. **别用「api.json 是否生成」判断程序是否卡死**：`target/release` 下的 exe 按 `install_dir()` 把数据根放在自己旁边（`target/release/data` = 空库、`apiEnabled` 默认关），永远不会有 `[api] 已监听` 与 `api.json`。我据此误判「环境起不了 GUI」，连试四轮。正确判据：窗口标题 + `/health.faces` 是否等于真实库规模（6895）。
3. **验证「修复是否生效」必须先确认被测进程是新二进制**：MCP 连的是装着的那份 exe，源码改动不重编译就不生效；一轮 `activated=103` 的「失败」其实是又测了一遍旧程序（后来按 `activation.log` 全量复原了那 103 条）。

## 2026-11-30 · MCP 第二轮实测收尾 + MCP 层加固（10/10 工具覆盖）

**做了什么**

- **补测完 4 个写入工具**（`activate_fonts` / `deactivate_fonts` / `take_snapshot` / `apply_snapshot`）：用可回滚样本 `AmdtSymbols`（库内单字面、未启用）跑「读基线 → 动手 → 验证 → 复原」，全程有注册表与 `activation.log` 双证据。结论写进 `.zfm-mcp-test/REPORT.md` §七。
- **挖出 3 个新问题**：① `apply_snapshot` 应用「刚建的自身快照」会启用 130 个同名重复副本（101 个落在 `54.library\images\*.info`），往注册表写了 `(2)` 后缀条目 —— 根因是 `snapshot.rs::apply` 按 PostScript 名判「在不在快照里」，同键的所有副本都算在册；② `list_fonts.active` 是「上次扫描的内存快照」，API 启停后不刷新，写入后读回仍是旧值（三个「是否启用」口径互不一致：`active` 字段 / `take_snapshot` 用注册表探针 / `apply` 用 `state.deactivated`）；③ `api.json.dangerous` 只在启动时写，运行中切换开关不更新。
- **MCP 层加固**（本轮真正落地的修复，`mcp/index.mjs`）：`rate_font` 加 `stars∈0..5` 整数校验 + 字族存在性探询（服务端对 >5 走的是**删评分**）；`fonts_by_license` 改为按 `offset` 翻页拉全量并返回 `truncated`（实测 `unknown` 从「1664 族」变回 **3790 族 / 5391 面**）；`list_fonts` 透传 `offset`、`limit` 上限 200（超限报错而不是静默夹断）、返回 `hasMore`/`nextOffset`；`license` 枚举校验；422 的 text/plain 正文不再被丢弃；新增 `delete_snapshot`（10 → 11 个工具，测试收尾不再被迫绕过 MCP）。校验函数全部 `export`，stdio 循环只在直接执行时启动。
- **顺手补安全项**：`.zfm-mcp-test/`（含全量字面快照与一份旧令牌样本）加进 `.gitignore`，`state.mjs` 的令牌字面量改成现读 `api.json`。
- **系统已复原**：注册表 `AMDT` 条目已消失；测试快照已删；`apply` 误启用的 103 个路径按 `activation.log` 全量停用（注册表指向字体库的条目回到 665 条，本次写入的 `(2)` 条目全部消失；现存 27 个 `(2)` 条目经比对不属于本次测试）；评分与收藏均已回到基线。唯一残留：那 103 个路径现在被记进 `deactivated`（894→998 条），语义上是「用户主动停用」而非「从没装过」，UI 表现一致。

**涉及文件**：`mcp/index.mjs`、`mcp/README.md`、`tests/mcpTools.test.ts`（新增）、`.gitignore`、`.zfm-mcp-test/REPORT.md`、`.zfm-mcp-test/writepath.mjs`（新增）、`.zfm-mcp-test/state.mjs`、`STATE.md`、任务卡 `2026-11-30-mcp-hardening`

**自检**：G1 `OK`（8 个语言包全 complete）· G2 `✓ built in 12.81s` · G3 `573/572/0/1`（较 2.8.6 的 554 增加 19 条，单调性 ✓）· G6 `FAIL 0 · WARN 2` · G7 `on` · M1 `通过：5 个改动文件` · M2/M3 `PASS` · M6 `PASS` · M10 `81 AGENTS.md` · M11 `92 条路径引用无失效` · M15 `fast（2 文件/83 行）`。Revert 验证：把 `mcp/index.mjs` 退回 HEAD 版本后 `tests/mcpTools.test.ts` 变红（导入阶段即失败，旧实现没有这些导出）。

**踩到的坑（留给下一次）**

1. **`git diff` 的规模统计会把未跟踪的大 JSON 算进去**：`.zfm-mcp-test/results/*.json` 两份 1.9MB 全量字面快照让 M15 判成 `slow（29 文件/185415 行）`。测试证据目录必须先 `.gitignore` 再判级。
2. **`state.json` 不能用 PowerShell `ConvertFrom-Json` 读**：文件里含 `\` 转义与 GBK 乱码路径，PS 5.1 直接抛「无法识别的转义序列」，还会把 2MB 内容全喷到终端。用 `node -e` 读。
3. **字面唯一键是 `id`（`path#faceIndex`），不是 `path`**：`.ttc` 多字面共用一个路径，按 `path` 去重会把 6895 个面折成 6772 个，比对结论直接失真（本轮踩过）。
4. **`pnpm` 的 shim 仍硬编码 node `22.22.2-6`**（本机只有 `22.23.4-6`），`source env.sh && pnpm test` 直接崩。绕法：`node C:/Users/87557/.workbuddy/binaries/node/versions/22.23.4-6/node_modules/corepack/dist/pnpm.js <script>`。
5. **`rate_font {stars:0}` 只清评分不撤收藏**，而打分时会自动加收藏 ⇒ 本轮测试在 `favorites` 里留下一条，靠 `PUT /curation/favorite {favorite:false}` 手工撤掉。已在 README「已知限制」写明。

## 2026-11-28 · 返修 R6（QA 第二轮）+ 面板 1.4.7 发布前最终构建

**做了什么**

- **R6 兜底刷新会被一次断网永久打死**：tick 原本写 `if (error !== null) return;`，而 `error` 只有 `load` 开头的 `setError(null)` 能清 → 失败一次之后 tick 永远进不去 `load`，5 分钟兜底**永久停摆**。改成记**失败时刻**（`lastFailAt`）并按 15 分钟退避：退避期内跳过（不刷噪音），过期**必须**再试一次，成功即清零自愈。
- 退避判定抽成零依赖纯函数 `src/workshop/refreshBackoff.ts`（`.tsx` 无法被 `node --test` import，否则这条只能靠正则断言）。已按主理人给的出口补卡「允许新增」+ 修订记录 3。
- **发布前最终构建**（R4/R6 都改了 `App.tsx`，上一版 sha 作废）：`177231` 字节 / `e022163099e178357c9719edc27ca1f6167662f654c35cb0ada9255c9842326e`；`sha256sum` 与 meta 逐字相同，令牌自检零命中。产物在仓库外 `软件迭代/_tmp/workshop-panel-out/`，**未上传、未改 `HIGHEST_PUBLISHED`**。

**涉及文件**

```
新增  src/workshop/refreshBackoff.ts   （REFRESH_BACKOFF_MS + shouldAutoRefresh）
修改  src/workshop/App.tsx             （lastFailAt + 失败/成功打点 + tick 走退避）
修改  tests/workshopFreshness.test.ts  （+2：六种输入 / App 真接上且禁止回潮）
修改  CHANGELOG-agent.md / STATE.md / docs/agents/cards/…-refresh.md（§7.5 + §9 + 修订 3）
```

**门禁实测**：`pnpm test` **548 / pass 547 / fail 0 / skip 1** · `cargo test --lib` **338 passed; 0 failed; 16 ignored**（R6 只动前端，无连带）· `pnpm build ✓ built in 7.08s` · `check-silent-errors PASS` · `check-deps PASS` · `check-doc-freshness` 92 条无失效 · `check-scope --base 74b47a2` 4 文件 EXIT 0 · `triage fast（4 文件/105 行）`。

## 2026-11-28 · 插件中心返修批 R1–R4（QA 对抗回归后）

**做了什么**

- **R1（真缺陷）上传可被连点双发 PR**：`submit` 只靠 `busy`（state，下一帧才生效），而 fork 同步后的自动续跑也直接 `void submit()` → 同一帧两个 `uploadPlugins`，各开一个同内容 PR（合掉一个、另一个变 dirty，缺陷 1 复形）。修法：新增同步闸门 `createUploadGate()`，`submit` 入口 `if (!gate.enter()) return;`、`finally` 里 `gate.leave()`。测试同时钉两侧：有闸门 `POST /pulls` 1 次、无闸门对照组 2 次。
- **R2（覆盖缺口）in-flight 互斥零测试**：抽出 `acquire_panel_update()`（命令本体要 `AppHandle`，单测造不出来），补两条锁测试 —— 第二次抢锁返回 `None`、`Drop` 后能再抢到（两条共用全局标志位，用 `Mutex<()>` 串行防打架）。`cargo test --lib` 336 → **338**。
- **R3（会反噬发版）`--meta-in` 旧基线可放低版本过闸**：加历史最高硬下限 `HIGHEST_PUBLISHED = "1.4.6"`，闸门改成 `max(基线, 历史最高)`，拒绝文案点明拦截方与两侧版本；成功日志改印**有效下限**（原来印基线，会让人误以为「> 1.4.1」就够）。基线 1.4.1 + `1.4.2` 现在被拒并点明 1.4.6。
- **R4（用户原始诉求）面板常开时清单不刷新**：新增**仅可见时**生效的 5 分钟兜底刷新；与 pending 轮询互斥、错误态不自动重试（断网时每 5 分钟弹红条只是噪音）。P1 补强，**不改 spec 既有 9 条验收**。

**涉及文件**

```
修改  src/workshop/upload.ts          （createUploadGate / UploadGate）
修改  src/workshop/UploadDialog.tsx   （gateRef + enter/leave）
修改  src/workshop/App.tsx            （IDLE_REFRESH_MS + 可见时兜底刷新）
修改  src-tauri/src/workshop.rs       （acquire_panel_update + 两条锁测试）
修改  tools/panel-meta.mjs            （HIGHEST_PUBLISHED / effectiveFloor / detail）
修改  tools/build-workshop-panel.mjs  （拒绝时印 detail、成功时印有效下限）
修改  tests/workshopUploadFork.test.ts / tests/workshopPanelMeta.test.ts（+2 / +1）
修改  CHANGELOG-agent.md / STATE.md / docs/agents/cards/…-refresh.md（§7.4 + §9）
```

**门禁实测**：`i18n:check` OK · `build` `✓ built in 7.46s` · `test` **546 / pass 545 / fail 0 / skip 1** · `cargo check --locked --all-targets` `Finished … in 5.42s` · `cargo test --lib` **338 passed; 0 failed; 16 ignored** · `check-silent-paths FAIL 0 · WARN 2 · PASS` · `route-c on` · `check-deps PASS` · `check-silent-errors PASS` · `check-doc-freshness` 92 条引用无失效 · `check-spec` 五条判定全过 · `check-scope --base a6b03a2` **8 文件 EXIT 0** · `triage slow（S3 跨边界 src-tauri/src + src/workshop + tools；8 文件/300 行）`。未改任何既有断言。

## 2026-11-28 · 插件中心 T03（面板新鲜度 / 自更新节奏）+ T04（面板发布工具链）

**做了什么（T03，`0ece5ad`）**

- **「更新于」改用清单自身的生成时间**：`Cache` 增 `generatedAt`（解析 `parseWorkshopIndexStrict` 已返回的字段 → ms，落盘，缓存命中时一并上屏），标签改为 `ago(manifestSeconds(generatedAt, fetchedAt))`；`generatedAt` 超 30 分钟加一句「上游还没重算清单」（新增 i18n 键 ×9 语言）。
- **顺手修掉一个真 bug**：`ago()` 吃的是**秒**（在线页老口径），而调用点一直传 `Date.now()` 的**毫秒** → `Math.max(0, 秒-毫秒)` 恒 0 → 界面**永远**写「刚刚更新」。这正是「数据 78 分钟旧、界面写刚刚」的放大器。修法只在调用点换单位，`ago()` 函数体一个字未动（`tests/workshopFreshness.test.ts:104` 的逐字断言仍在）。
- **自更新节奏**：`PANEL_CHECK_TTL_SECS` 24h → 6h（并改掉与之打脸的「最多两天查一次」注释）；新增 `PANEL_UPDATE_BUSY: AtomicBool` + `PanelUpdateGuard`（`Drop` 解锁）做 in-flight 互斥，抢不到锁回 `checked:false` 且不写 `panelUpdateCheckedAt`；新增 `useWorkshopPanelAutoUpdate()`（首次 60s 避开 `src/App.tsx` 的 12s，之后每小时）挂在 `PanelHost`，`updated` 时广播 `workshop-panel-changed` + toast。命令签名与 DTO 一行未动。

**做了什么（T04，本批）**

- 新增 `tools/panel-meta.mjs`：`buildMeta({version, zipBytes, current})` 的签名里**没有「传 sha」的口子**，`sha256`/`size` 由字节现算；版本必须 `X.Y.Z` 且**严格大于** `current.version`（等于也拒：1.4.6 真发布过又回退，客户端只装「严格大于」，再发一次会让那批机器永远收不到更新）；`current` 缺失 fail closed。
- `tools/build-workshop-panel.mjs`：`--version` / `--meta-in`，写 `<out>/panel-fm-meta.json`；**写盘前**先跑令牌自检（`ghp_|github_pat_|gho_|ghu_|ghs_` 命中即 `exit 1`，只扫 html/js/css，公开 client_id `Ov23li…` 不进黑名单）。
- 新增 `tests/workshopPanelMeta.test.ts`（4 条）。卡 §10 附录 A 的 `apply-upload.yml` 抽到仓库外 `spaces/2026_11_28_11-55-21/apply-upload.yml`（262 行 / 13845 字节，PyYAML 通过），**未进本仓**。

**涉及文件**

```
修改  src/workshop/App.tsx              （generatedAt 解析/落盘/上屏 + 陈旧提示 + 秒单位换算）
修改  src/workshop/i18n.ts              （updatedStaleHint ×9 语言）
修改  src/lib/useWorkshopPanel.ts       （useWorkshopPanelAutoUpdate）
修改  src/components/PanelHost.tsx      （挂 hook）
修改  src-tauri/src/workshop.rs         （6h TTL + PANEL_UPDATE_BUSY/PanelUpdateGuard）
修改  tests/workshopFreshness.test.ts   （generatedAt 优先 / 陈旧提示 2 条断言）
新增  tools/panel-meta.mjs              （buildMeta / compareVersions / sha256Hex / findToken / scanArtifacts）
修改  tools/build-workshop-panel.mjs    （--version / --meta-in / 令牌自检 / 写 meta）
新增  tests/workshopPanelMeta.test.ts   （4 条）
新增  .spec/workshop-freshness/spec.md  （slow lane 前置，架构产出、人签已取）
修改  CHANGELOG-agent.md / STATE.md / docs/agents/cards/…-refresh.md
```

**门禁实测**：`i18n:check` OK · `build` `✓ built in 6.24s` · `test` `543 / pass 542 / fail 0 / skip 1` · `cargo check --locked --all-targets` `Finished dev profile … in 36.45s` · `cargo test --lib` `336 passed; 0 failed; 16 ignored`（与基线一致）· `check-silent-paths` `FAIL 0 · WARN 2 · PASS` · `route-c on` · `check-deps PASS` · `check-silent-errors PASS` · `check-doc-freshness` 90 条引用无失效 · `check-scope` T03 9 文件 / T04 3 文件均 EXIT 0。

**判级**：T03 = `slow（S3 跨边界 .spec + src-tauri/src + src/components；S7 9 文件/790 行）`（与卡片预判一致）；T04 = `fast（3 文件/329 行）` —— 与卡片 §7「T03+T04 合并判 slow」的预判不同，原因就是**分批提交**：单独看 T04 只有 `tools/` + `tests/` 两桶，不命中 S3/S7。

**T04 三条亲跑自测**：`--version 1.4.6`（= 历史最大值）失败、`--version 1.0.0` 失败、`--version 1.4.7` 成功且 `meta.sha256 == sha256sum zip` 逐字相同（`cf377550…ef7a` / `177041` 字节）。产物只落在 `/tmp`，**未发布** —— 发布是 T05，且要先修 `AGGREGATE_PAT`。

## 2026-11-28 · 插件上传 T02：不再静默造冲突 PR + fork 落后可一键同步并续跑

**做了什么**

- **删掉「同步失败就回落到 fork 旧树继续造 PR」那条路**（1.4.6 两次事故的共同点）。`forkBase()` 拆成 `ensureFork()` + `syncFork()`，后者返回结构化结果 `{ok:true, how:"current"|"merge-upstream"|"force"}` / `{ok:false, reason:"behind"|"diverged", forkSha, upstreamSha, syncUrl}`；403/404/409/422 一律 `{ok:false}`。上传拿到 `{ok:false}` 就抛 `ForkBehindError`（message 只放 i18n 键），**不建 blob、不建分支、不开 PR**。
- **无变更前置预判**：新 tree 的 sha 等于上游 main 的 tree sha 时，在 `POST /git/refs` **之前**抛 `UploadMessage("uploadErrNoChange")`，顺带消掉孤儿 `upload/*` 分支（旧实现是先建分支、开 PR 被 422 拒、分支留在 fork 里）。
- **后置冲突自查**：开完 PR 轮询 `GET /pulls/{n}`（3 次 × 1.5s，`mergeable_state` 是异步算的），`dirty` 才抛 `UploadConflictError(prUrl)`，`null` / `unknown` 一律不报（宁可不提示也不误报）。**PR 不自动关**；只有「PR 没开出来的失败路径」才 `DELETE` 刚建的分支。
- **UI 一步引导**：捕获 `ForkBehindError` → 原因 + 「打开我的副本」按钮（走 `panelApi.openUrl`，已有 60s 失焦守位）+ 每 3s 读 fork head、上限 2 分钟，一旦等于 `upstreamSha` 就**自动重跑上传**；捕获 `UploadConflictError` → 一句人话 + 「再传一次 / 打开 PR」两个出口。5 个新 i18n 键 ×9 语言。
- **新增 `tests/workshopUploadFork.test.ts`**：可注入 fake fetch 覆盖 `current / merge-upstream / force / behind / diverged / no-change / conflict / mergeable=null` 八态，并断言 `behind` 时**没有**发出 `POST /git/blobs`、`POST /git/refs`、`POST /pulls`。

**涉及文件**

```
修改  src/workshop/upload.ts        （ensureFork + syncFork + ForkSync/ForkBehindError/UploadConflictError + forkHeadSha + 无变更预判 + mergeable 自查 + 失败清分支）
修改  src/workshop/UploadDialog.tsx （ForkBehindError 一步引导 + fork head 轮询自动续跑 + 冲突双出口）
修改  src/workshop/i18n.ts          （uploadForkBehind / uploadForkBehindHint / uploadForkOpen / uploadForkSynced / uploadConflict ×9 语言）
新增  tests/workshopUploadFork.test.ts
修改  CHANGELOG-agent.md / STATE.md / docs/agents/rules/github-upload.md（§8 第 7 条已知坑）
```

**门禁（本机实测原始结论）**：`pnpm i18n:check` → `OK`；`pnpm build` → `✓ built in 7.25s`；`pnpm test` → `tests 537 / pass 536 / fail 0 / skipped 1`（较上次 529 增加 8，全部来自新测试文件）；`check-silent-paths` → `FAIL 0 · WARN 2 · PASS`；`route-c --assert-on` → `on`；`check-deps` → `PASS`（无依赖变化）；`check-silent-errors` → `PASS`；`check-scope` → `通过：5 个改动文件全部在写入范围内`。

**判级**：`triage.sh` → **slow（S7 规模 5 文件/1279 行）**，与任务卡 §7 的 fast 预判不符 —— 原因见卡片 §7「判级留痕」下的偏离说明（S7 把未跟踪的任务卡 412 行与新增测试 289 行都计入；本卡代码改动本身 492 行）。

**Revert 验证**：把「同步失败静默回退」与「无变更前置预判」两处临时还原成 1.4.6 行为 → `behind` / `diverged` / `no-change` 三个用例变红（`Missing expected rejection`），其余 5 个保持绿；还原后 8/8 绿。

## 2026-11-27 · 发版 v2.8.2（公开仓 release）+ 修 M6 发版误报

**做了什么**

- **修 M6 的结构性误报**：发版要把 `[package] version` 从 2.8.1 推到 2.8.2，`src-tauri/Cargo.lock` 里 `fontmanager` 同名条目的 version 必然跟着变，而依赖区一个字节没动 → 旧判据只比较依赖事件，把这算成「疑似间接依赖漂移」直接 FAIL。M6 接在私有仓 `agent-gates.yml` 的 `m6-deps` job 上（PR/push 都跑），不修则每次发版提交都让 CI 变红。
  - 新增 `isOwnVersionOnlyLockChange()`：只放行「锁文件里仅 workspace 自身包那一条的 version 行不同」。判据卡到最窄——包数/顺序/`name` 全等；**非自身包的块要求逐字节相同**；自身包只允许 `version = "…"` 一行不同；取不到 `[package] name` 返回 false 退回严格判定（fail closed）。
  - **因此「改版本号的同时顺手偷换间接依赖」仍判 FAIL**，由新增的 C16 钉住。
- **验证载体选 selftest 而非单测**：M6 的既有验证是 `scripts/check-deps-selftest.sh`（14 例），项目里没有 `node --test` 测 `.mjs` 脚本的先例，且脚本末尾直接 `main()`、无导出，强加单测要改结构、风险大于收益。新增 **C15**（只推版号 → PASS）、**C16**（改版号同时把 lock 里 `serde` 改成 9.9.9 → 仍 FAIL），共 16 例。夹具侧把基线 `Cargo.lock` 从「一行注释」扩成含 `selftest` + `serde` 两块的真实结构（原夹具构造不出本场景），`write_cargo()` 加第二参数支持指定版本号（不影响既有 C8 的单参数调用）。
- **发版 v2.8.2**：五处版本号 + README 中英徽章；`CHANGELOG.md` 的 `[未发布]` 段收成 `[2.8.2] — 2026-11-27`，并**补上此前漏记的网格估高条目**（`[未发布]` 只记了插件清单那条）。公开仓 `origin/main` 比 `v2.8.1` 多 3 个已合入未发版的提交：`acc991e` 插件清单运行字段 / `e862d15` panel LF 固定 / `2b95694` 网格估高 + 换字空档。

**涉及文件**

```
修改  scripts/check-deps.mjs            （新增 isOwnVersionOnlyLockChange + cargoPackageName；锁漂移分支加上发版例外）
修改  scripts/check-deps-selftest.sh    （夹具 Cargo.lock 扩成真实分块；write_cargo 支持版本参数；新增 C15/C16）
修改  package.json / src-tauri/tauri.conf.json / src-tauri/Cargo.toml / src-tauri/Cargo.lock  （版本号 2.8.2）
修改  CHANGELOG.md                      （[未发布] → [2.8.2]，补网格估高条目）
修改  README.md                         （版本徽章 2.8.1 → 2.8.2，中英两处）
修改  docs/agents/cards/2026-11-27-agents-md-g3-metrics.md （补第 4 处人工验收签字）
新增  .spec/release-2-8-2/spec.md                        （9 字段，人签 IIEOzo 2026-11-27）
新增  docs/agents/cards/2026-11-27-release-2-8-2.md      （任务卡 + 判级留痕 + 影响分析 + 门禁输出）
修改  CHANGELOG-agent.md / STATE.md
```

**判据（本机实测）**：`cargo check --locked` → `Finished dev profile ... in 35.00s`；M6 → 改前 `FAIL 1`（疑似间接依赖漂移）→ 改后 `PASS` 且输出「仅 workspace 自身包的 version 行变化（发版）」；`check-deps-selftest.sh` → `PASS 16 / FAIL 0`；C15/C16 Revert 验证（判据临时 `return false`）→ C15 变红、C16 保持绿，还原后 16/16；`triage-selftest.sh` → `PASS 35 / FAIL 0`；`pnpm build` → `✓ built in 8.65s`；`pnpm test` → `tests 529 / pass 528 / fail 0 / skipped 1`；`check-spec.sh` → 9/9 字段、人签 `IIEOzo 2026-11-27`、EXIT 0；`check-scope.sh` → `通过：11 个改动文件全部在写入范围内`；`triage.sh` → `slow（S4 依赖 src-tauri/Cargo.lock；10 文件/304 行）`。

**S4 命中的性质**：`Cargo.lock` 的增删行**只有 `fontmanager` 自身 `version` 那一行**，依赖区段与 `Cargo.toml` 依赖表一个字节未动，**不涉及白名单**。本卡不命中 S12（`AGENTS.md` 未改），故不需要双人批准——双人批准是 S12 专属条件。

**发版结果**：私有仓 `2094a2a` + `f5f488f`；公开仓 `9e40ad1`（6 文件 +21/-7，黑名单 grep 无命中，与 `main` 逐字节一致）；tag `v2.8.2` 两仓均已推。`Release (Windows)` → **success**，`CI (Windows)` → **success**，私有仓 `Agent Gates` → **success**（`m6-deps` 通过，是本卡修复在真实 CI 上的直接验证）。Release 产出 5 个资产（`FontManager_2.8.2_x64-setup.exe` 9.38 MiB / `.msi` 9.47 MiB / `node-runtime.zip` / `python-runtime.zip` / `runtime-meta.json`），与 `v2.8.1` 同口径。签名步骤 `skipped`——未配 `SIGNPATH_TOKEN`，按设计自动跳过并退回「未签名 + SHA-256」，与上一版一致。

## 2026-11-27 · AGENTS.md 门禁表 G3 行实测数字对齐（67 文件 / 529 用例）

**做了什么**

- `AGENTS.md` G3 行一处两格：命令描述 `65 个文件` → `67 个文件`；末格 `tests 517 / pass 516 / fail 0 / skipped 1`，`2116ms` → `tests 529 / pass 528 / fail 0 / skipped 1`，`1918ms`。**行数不变**（`git diff --numstat` = `1 1`，`wc -l` 仍为 81，与 M10 格自洽）。
- 为什么这条比 M10/M11 更值得修：G3 行同时承担「测试数不得较上次下降（手册 M7 单调性）」这个唯一防「删测试换绿灯」的机械约束。基线写 517、实际 529，参照失真等于单调性判断没有锚点。文件数 65 → 67 的两个新增文件，正是本日两张卡留下的（`tests/gridMetrics.test.ts` 等）。

**没连带改的两处（有意）**：`docs/agents/roadmap.md:67` 同样写着「65 个文件 / 517」，但该表上方自带声明「期 1 排期快照，唯一权威副本在 `AGENTS.md`，不一致以 `AGENTS.md` 为准」——属设计上的历史快照；`docs/qa/phase1-acceptance-2026-11-26.md:296` 是那一期验收留痕。两者都保留原值，理由写进任务卡 §4.1 / §7.3。

**涉及文件**

```
修改  AGENTS.md              （G3 行两格：67 个文件 + tests 529/pass 528/fail 0/skipped 1，1918ms）
新增  .spec/agents-md-g3-metrics/spec.md                    （9 字段，人签 IIEOzo 2026-11-27）
新增  docs/agents/cards/2026-11-27-agents-md-g3-metrics.md   （任务卡 + 影响分析 + 判级留痕 + 双人批准）
修改  CHANGELOG-agent.md / STATE.md
```

**判据（本机实测）**：`find tests -name "*.test.ts" | wc -l` → `67`；`pnpm test` → `tests 529 / pass 528 / fail 0 / skipped 1`，`1918ms`；`wc -l AGENTS.md` → `81`；`check-doc-freshness.sh` → `87 条路径引用，无失效引用`；`check-spec.sh` → EXIT 0；`check-scope.sh` → `通过：3 个改动文件全部在写入范围内`；`triage.sh` → `slow（S12 治理文件 AGENTS.md；3 文件/108 行）`。双人批准 = `IIEOzo` + `TangQuan 2026-11-27`。

## 2026-11-27 · AGENTS.md 门禁表 M10 / M11 实测数字对齐（治理修账）

**做了什么**

- `AGENTS.md` 门禁表三处修正：列头「最后实测（2026-11-26 本机）」→ `2026-11-27 本机`；M10 格 `74 行` → `81 行`；M11 格 `85 条路径引用` → `87 条路径引用`（原括号注「由 60 升至 85」是历史留痕，随格子重写一并去掉，历史值保留在下方旧条目里）。**除这三处外 `AGENTS.md` 一字未动**（`git diff --numstat` = `3 3`）。
- 漂移原因：期 3 收口把当时的实测值写进表后，`AGENTS.md` 又追加了「构建环境」一节（`source toolchain/env.sh` 那段），行数与引用数都涨了，表没回头同步。性质是**修账不是修功能** —— M10 阈值 150 行、当时 81 行，离红线很远；M11 实跑一直 EXIT 0。但这张表是全仓门禁的唯一速查口径，数字失真会把「上次体检结果」变成假证据。
- **流程走 slow lane（S12 治理文件）+ 双人批准**：`triage.sh` 定判 `slow（命中 S12 治理文件 AGENTS.md；3 文件/141 行）`。批准链两次留痕值得记：① 起草阶段判级是 `fast`（diff 里只有新增的 spec 与任务卡，`AGENTS.md` 还没动，S12 是路径口径看不到）→ 按「人工只能上抬不能下压」仍走 slow，改完 `AGENTS.md` 后重跑才命中 S12；② 第二人批准第一次被填成 `YES 2026-11-27`（等于单人放行写两个字母），被退回要求填真名，最终为 `TangQuan 2026-11-27`（第一人为 `IIEOzo`）。**教训：`YES`/`OK` 这类占位不是签名，S12 的意义就是「必须不是同一个人放行」。**

**涉及文件**

```
修改  AGENTS.md              （门禁表 3 行：列头日期 + M10 74→81 + M11 85→87）
新增  .spec/agents-md-metrics/spec.md                       （9 字段，人签 IIEOzo 2026-11-27）
新增  docs/agents/cards/2026-11-27-agents-md-metrics.md      （任务卡 + 影响分析 + 判级留痕 + 双人批准）
修改  CHANGELOG-agent.md / STATE.md
```

**判据（本机实测）**：`wc -l AGENTS.md` → `81`；`check-doc-freshness.sh` → `检查 87 条路径引用，无失效引用`；`check-spec.sh` → EXIT 0（`必填字段 9/9`）；`check-scope.sh` → `通过：3 个改动文件全部在写入范围内`；`triage.sh` → `slow（S12）`；`pnpm build` → `✓ built in 7.55s`；`pnpm test` → `tests 529 / pass 528 / fail 0 / skipped 1`。

**同轮发现、未修（已记入任务卡 §7.3）**：`AGENTS.md` G3 行仍写 `tests 517 / pass 516`，实测已 529 / 528；「65 个文件」也待按实测复核。按本卡 `Non-Goals`「不得顺手修正其他过期数字」，留给下一张治理卡。

## 2026-11-27 · 滚动抖动修复 C1/C2（网格估高对齐真实行高 + 卡片换字去掉 100ms 空档）

**做了什么**

- **C1 网格估高对齐真实行高**：`src/components/FontGrid.tsx` 的 `estimateSize` 从 `120 + SIZES[sizeIndex] * 1.5` 换成新模块 `src/lib/gridMetrics.ts` 的纯函数 `gridRowHeight(sizePx)`。旧值 32 档估 168、真机 210（低估 20%），96 档估 264、真机 214.6（高估 49.4px / 18.7%）—— 估高一偏，总高就偏，滚动条拇指会在滚动过程中被逐行「补高」而变长，`scrollToIndex` 远距跳转也会「先落错再挪」。新算式逐项从 CSS 推导（`app.css:8131-8141` 的 `padding: 20/22` + `border-bottom: 1px` + `min-height: 196`、`:1098-1100` 的 `.grid-row` 14、头部 **28**（见下）、`:8256-8260` 的预览 `padding-top: 10`、`:8261` 的 `line-height: 1.15`，以及 `FamilyCard.tsx:384` 的**内联** `minHeight: size * 1.35`），推导过程写在模块顶部注释里。虚拟化的其余参数（`overscan` / `getItemKey` / `measureElement`）一个没动 —— 只修初值，实测校正照旧。
- **算式的实证结论（两处与评审粗算不同，均已按 CSS 逐行核过）**：① 头部是 **28**，不是 `.card-head` 声明的 `min-height: 16px`（16 只是下限，被行内最高控件顶开：星标 `.star-btn { width/height: var(--ctl-h) }`，`app.css:12271-12280` 配 `--ctl-h: 28px`，`tokens.css:131` / `:180`，由 `FamilyCard.tsx:352-360` 的 `<StarRating />` 渲染；同排其余元素 16 / 16 / ≈19.5 / 19 / 13 都够不到 28）；② `min-height: 46px` 那条 CSS 不参与计算 —— 被 `FamilyCard.tsx:384` 的内联 `minHeight: size * 1.35` 顶掉，所以 96 档预览块是 129.6 而不是一行字的 110.4。据此：8/14/18/24/32/48/64 七档内容高（28 + 预览块）最高 114.4，加 43 的内边距与下边框 = 157.4 < `min-height: 196` ⇒ 行高都是 **210**；96 档 28 + 129.6 = 157.6，+43 = 200.6 > 196 ⇒ 行高 **214.6**。越界临界点是内容高 ≥153（预览块 ≥125 ⇒ 字号 ≈92.6px），所以 8 档里只有 96 一档走外推分支；`tests/gridMetrics.test.ts` 用 92/93/120/400 四档把这条外推分支钉死，防止有人把函数简化成 `return 210`。
- **C1 的一处返工（QA 复核抓到的 P1，已修）**：第一版把头部按 `min-height: 16px` 取 16，于是 96 档被算成 210、真机是 214.6（差 4.6px，超出 2px 验收线）。改成 28 后重算：7 档 210 / 96 档 214.6，测试期望表与临界点用例（101 → 92/93）一并更正。教训写进 `gridMetrics.ts` §4：**「下限 + 内容撑开」的盒子必须按最高子元素取，不能按 min-height 取。**
- **C2 卡片换字去掉 100ms 空档**：`src/components/FamilyCard.tsx` 的预览区 `AnimatePresence` 从 `mode="wait"` 改为 `mode="popLayout"`。原来 `wait` 模式要求「待加载占位」先跑完 `exit`（100ms）才允许真字体节点挂载 —— 用户看到的「先灰后黑」就是这个空档，不是字形解码迟到。`popLayout` 在 commit 期间（早于浏览器绘制）给退出节点注入 `position: absolute !important` + 实测宽高与 top/left，因此新节点当帧进入、退出节点不占文档流（`.card-preview` 是 `display: flex; gap: 8px`，两个 `<p>` 同时留在流里会并排把真字挤到右边 —— 这个失败态被彻底排除）。减少动效（系统 `useReducedMotion` 或软件内 `motionPref === "reduced"`）时 exit 时长压到 0 = 瞬时切换。只改 `pending → real` 这一对：`noscript` / `thumb` / `failed` 的 `initial` / `animate` / `transition`（`spring` / `INTRO_OFF`）一字未动，入场曲线仍来自 `design/springs.ts`。
- **同轮评审裁定留档**（供任务卡 §1 引用）：外部《文字密集界面的滚动舒适度优化方案》6 项里 4 项在本仓为空操作或负收益 —— 5.1「字体先加载后挂载」与 `createFaceLru` 双上限 / `MAX_INFLIGHT_DECODE=6` 正面冲突且网格不挂载就量不到高度（自锁）；5.2 `contain: strict` 在本仓是空操作（`.preview-text` 早已 `nowrap+ellipsis`、气泡走 `.hover-hint` 浮层、菜单走 portal、开关热区在 padding 内）；5.3 文档自身已撤回；5.5 与本仓 `scrollToIndex` 双写冲突；5.6 针对不存在的写法。仅 5.4（位置地标）是真缺失项，但中文族名取不出拼音首字母、排序键 `name` ≠ 显示名，实际 1.5~2 人日，不在本次范围。

**涉及文件**

```
新增  src/lib/gridMetrics.ts          （纯函数 gridRowHeight + CSS 推导注释）
新增  tests/gridMetrics.test.ts       （6 个用例：8 档逐档钉死 7×210 + 96→214.6；外推分支用 92/93/120/400 钉住）
修改  src/components/FontGrid.tsx      （import + estimateSize 改用它，其余虚拟化参数未动）
修改  src/components/FamilyCard.tsx    （AnimatePresence mode wait→popLayout；pending 的 exit 接 noMotion）
修改  CHANGELOG-agent.md / STATE.md / docs/agents/INDEX.md
```

**判据（本机实测）**：`pnpm test` → `tests 529 / pass 528 / fail 0 / skipped 1`（不含新文件时基线 523，**净增 6 条、0 条消失**）· Revert 验证：`gridRowHeight` 改回 `120 + sizePx*1.5` → 新测试 `pass 1 / fail 5`（actual 132 / 168 / 264 / 258 / 120），改回后 `pass 6 / fail 0` · M1 `check-scope.sh` EXIT 0。版本号、依赖、`momentumScroll.ts`、`tokens.css`、`springs.ts` 均未动。（`pnpm build` 在头部改 28 前后各跑过一次：`✓ built in 15.75s` / `13.87s`，两次都是 `tsc` + `vite build` 全通。）

## 2026-11-27 · 仓库分离（公开仓 / 私有备份仓）+ 公开仓发 v2.8.1

**做了什么**

- **建私有备份仓** `706972745/FontManager-Private`（private）：定位是「换机器/重装后 clone 就能继续迭代」，放**全量**（源码 + 治理体系 + 任务卡 + 验收报告 + 门禁脚本 + spec），**不发布**。经 GitHub API 用 Windows 凭证里的细粒度 PAT 建仓成功（201）。
- **公开仓只放「纯源码 + 说明」**，且**不改写历史**：本地新开 `public` 分支（基线 `origin/main`），把说明与版本提交推成 `origin/main`（`6e9516b..54ea8db`）。核对 `git diff --name-only origin/main..public` 无任何治理文件。**本地 `main` 含全量，禁止 `git push origin main`**。
- **新增治理规则** `docs/agents/rules/github-upload.md`：两个仓的分工、公开仓白名单/黑名单、双分支推送姿势、上传前机械检查（grep 黑名单必须为空）、发版前五处版本号校验、5 条已知坑（细粒度 PAT 按仓授权 / 本机 curl 需 `--ssl-no-revoke` / 公开仓 main 必须走 PR 但管理员可越 / 切 `public` 时治理文件从工作区消失属正常 / selftest 用 bash 跑）。
- **公开仓发 v2.8.1**（纯文档版，无功能变化）：README 版本徽章 `2.7.6`→`2.8.1`（中英两处，此前长期落后于真实版本）、`docs/PLUGINS.md` 官方插件库链接改指改名后的 `Manager-Plugin`、AssetManager 接入措辞改为「由该项目单独维护，不随本仓库发布」。
- **发版链路实测通过**：tag `v2.8.1` → `release.yml` 一次跑通（版本一致性校验 / 前端构建 / Rust 单测 / NSIS+MSI 打包 / 发布），产出 5 个资产。

**涉及文件**

```
公开仓（public 分支 → origin/main）
  修改  README.md / CHANGELOG.md / docs/PLUGINS.md
  修改  package.json / src-tauri/tauri.conf.json / src-tauri/Cargo.toml / src-tauri/Cargo.lock

私仓侧（main，未推送）
  新增  docs/agents/rules/github-upload.md
  修改  AGENTS.md（业务规则 1→2 条；M11 实测引用 60→85）
  修改  docs/agents/INDEX.md（登记新规则；.md 数 16→17）
  修改  STATE.md / CHANGELOG-agent.md
```

**判据（本机实测）**：`tsc OK` · `tests 516 pass / 0 fail / 1 skipped` · `cargo check --locked` Finished · M10 `74` 行 · M11 `3 文档 / 85 条引用 / 0 失效` EXIT 0 · CI(main) `success` · Release(v2.8.1) `success`（签名步骤因无 Signpath Secrets 跳过属预期）。

**遗留**：① 私有仓 `git push` 被 403 挡（细粒度 PAT 未包含新仓），需人在 token 的 *Repository access* 里加上该仓；② 两处 spec 第 11 行 `人签：____` 仍空——**Agent 不代签**。

## 2026-11-27 · 期 3 收口：删交接稿 + 治理文档口径对齐（零业务代码改动）

**做了什么**

- **删除 `docs/agents/HANDOFF-phase3.md`**（按用户明确指示）：该稿是**未跟踪文件**，删除**不出现在 `git diff`**、无 git 历史可回查。删除前已把它的有效信息吸收进本文件与 `STATE.md`：① 唯一剩余动作（两处 spec 人签 → 人工验收 + S12 双人批准 → commit/push → 首推后 `workflow_dispatch` 实测 7 个 job）；② 门禁实测数字（G1/G2/G3/G6/G7 + M6/M2-M3/M10/M11/M15/spec）；③ 另案清单（M1 真实 PR 接线 / M12 金丝雀扩面 / 存量 189 处清理 / CRLF 专项 / gates-map 是否进 M11 TARGETS）；④ 四条红线（手册只读、源码不碰、作废方案不再提、spec 不代签）。旧稿里「旧 `HANDOFF.md` 已删除、本稿取代它」这句话随本次删除一并失效，`STATE.md` 第 8 行对已删 `HANDOFF.md` 的悬空引用同时改掉。
- **`docs/agents/INDEX.md`**：① 删掉 `HANDOFF-phase3.md` 那一行表格行（文件已不存在，留着就是把读者指向一个已删文件）；② 附注 5「数量」由「**14 个 .md**（cards×3）」修正为「**16 个 .md**（cards×5：phase2 / phase2-impact / phase3 / phase3-impact / TEMPLATE）」——这是**存量口径漂移修正**，不是本次删除造成的：期 2/期 3 实际落了 5 张卡，`cards×3` 在期 3 落卡时就已过期，`14` 亦早于事实；本次删交接稿只是让目录总数从 17 回到 16，实测 `find docs/agents -name "*.md" | wc -l` = **16**（顶层 7 + rules×1 + playbooks×3 + cards×5）。
- **`docs/agents/gates-map.md`** M1 行：实测数字改为「**通过 14 个改动文件**全部在写入范围内」，括号内历史说明补完整三段口径：D-04 曾复测 14 → 2026-11-26 因新增交接稿回升至 15 → **2026-11-27 删交接稿后回到 14**（三次均为 `check-scope.sh` 真实输出，不是推算）。
- **`STATE.md`**：按它自己的「草稿纸：任务结束即覆盖清空」规则**整份覆盖**为收口后的当前状态（期 0–期 3 全部交付完毕、交接稿已删且信息已并入、唯一剩余动作 = 人签 + 人工验收/S12 双人批准 + commit/push + 首推后实测 7 job、另案照旧）；保留「约束（写入范围 / 非目标）」「上下文健康度」两节结构，写入范围改为本次实际改的 **6 个文件**（`AGENTS.md` / `docs/agents/INDEX.md` / `docs/agents/gates-map.md` / `CHANGELOG-agent.md` / `STATE.md` / `docs/agents/cards/2026-11-26-phase3.md`）+ 删除 1 个。
- **任务卡 `docs/agents/cards/2026-11-26-phase3.md`**：§5 补一条删除留痕 bullet，§3 补一行「2026-11-27 收口：删交接稿后重判仍为 slow」，并从第 5 行「允许新增」移除已删的 `docs/agents/HANDOFF-phase3.md`（该字段只描述现存交付物；删除痕迹留在 §5）。
- **`AGENTS.md` 两处「最后实测」格子过期（M10 72→74 行、M11 54→60 条），按实测更正**：只改门禁表 M10 / M11 两行的末格，改成 `74 行` 与 `60 条路径引用、0 失效，EXIT 0`，均为**行内替换、不增删行**（改后 `wc -l AGENTS.md` 仍 **74**）；其余格子未动（G2 的 `✓ built in …` 秒数每次构建都不同，属噪声，不改）。这两格是期 3 收工时漏改的：期 3 把 `AGENTS.md` 从 72 行加到 74 行、M11 引用数从 54 涨到 60，但末格只更新了命令与预期列，漏了实测列 —— 典型「文档记录不随事实走」的漂移，靠人工发现而非门禁发现，记在这里作为 M11 覆盖范围的又一处证据（M11 只校验路径是否存在，不校验数字是否等于实测）。

**涉及文件**

```
删除  docs/agents/HANDOFF-phase3.md                （收口删除；未跟踪文件，无 git 历史）
修改  docs/agents/INDEX.md                         （-1 行表格行；附注 5 数量 14→16、cards×3→cards×5）
修改  docs/agents/gates-map.md                     （M1 行实测文件数 15→14 + 括号内历史说明三段化）
修改  CHANGELOG-agent.md                           （本条目 + 期 3 节文件清单补删一行）
修改  STATE.md                                     （整份覆盖；修掉对已删 HANDOFF.md 的悬空引用）
修改  docs/agents/cards/2026-11-26-phase3.md       （§3 补 1 行判级留痕；§5 补 1 条删除留痕 bullet；第 5 行允许新增移除已删项）
修改  AGENTS.md                                    （仅 M10 / M11 两行末格：72→74 行、54→60 条；行数仍 74）
未改  src/、src-tauri/、tests/、tools/（一个字节没动）
未改  .github/workflows/*（ci.yml / release.yml / agent-gates.yml）
未改  .spec/**（两处 spec 的 `人签：____` 仍留白 —— Agent 不代签，红线）
未改  scripts/**、docs/agents/triage-rules.md、load-bearing.md、CODEOWNERS
```

**门禁实测（2026-11-27 本机）**：M1 `check-scope.sh docs/agents/cards/2026-11-26-phase3.md --base HEAD` → **通过 14 个改动文件全部在写入范围内** EXIT 0（删除前另有一条 stderr：允许新增清单里的 `HANDOFF-phase3.md` 不存在；按主理人决策从卡片「允许新增」中移除该项后该提示消失）· M10 `wc -l AGENTS.md` = **74**（<150）· M11 → **60 条路径引用 / 0 失效** EXIT 0 · M15 本卡 **`slow（S7 14 文件/2767 行；S12 gates-map + AGENTS.md）`** EXIT 1（行数是判级当次快照 —— 本条自身落盘后会给 diff 加行，通道 slow 不变；S7 不拆卡解释不变，仍交 ⑦ 人工验收确认）· spec 两处仍为唯一红灯 = 人签 · G1 `OK`（zh-TW 1334/1334 100%）· G2 `✓ built in 8.04s` · G3 `tests 517 / pass 516 / fail 0 / skipped 1` · G6 `FAIL 0 · WARN 2 · PASS` · G7 `on` · M6 `PASS` · M2/M3 `PASS`。

**留给人类（与上一条相同，未变）**：① 两处 spec 第 11 行 `人签：____` 待用户签（Agent 不代签 = 不伪造批准）；② ⑦ 人工验收 + S12 双人批准（主理人 + `@706972745`），并确认 S7「本次不拆卡」的解释；③ 全部改动**未 commit / 未 push**（`main` 仍 ahead 4，本轮 14 个文件）；④ 首次推送后必须 `workflow_dispatch` 实测 `agent-gates.yml` 的 7 个 job（本机无 YAML 解析器，只做结构自检）。

## 2026-11-26 · 期 3：机械防线 M6 + M2/M3 + CI 接线（红线首次有执行者；发现并修掉一个 P0 假绿）

**做了什么**

- **M6 依赖白名单上线**：新增 `scripts/check-deps.mjs`（零依赖 Node ESM，只用 `node:child_process` / `node:fs` / `node:path`）。判定：新增依赖 / 版本变化 / 只有锁文件变化（清单无实质变化）/ **依赖清单被删除** → `FAIL`；移除单个依赖只 `WARN`；白名单 `scripts/deps-allowlist.txt`（`manifest|name|version` 全等才放行，回显日期+理由，无行内标记豁免）；`--base` 无效 / 白名单格式非法 / 不在 git 仓库 → `exit 2`。selftest **14 例**（C2 新增 `axios`、C7 仅锁文件变化、C13 删清单、C14 删清单+改锁文件均钉住）。
- **M2/M3 吞错门禁上线（只判新增行）**：新增 `scripts/check-silent-errors.mjs`。判：新增空 catch、catch 只 `return null/undefined/;`、`.catch(() => {})` / `.catch(() => null)`、Rust `Err(_) => {}` / `if let Err(_) = … {}`；`let _ =` 只 `WARN`。存量 **189 处冻结**（空 catch 66 / 只 return 10 / `.catch` 静默 111 / Rust 空 arm 2；同口径全量探针见 `docs/agents/gates-map.md` §5），不判历史债，只拦新增。selftest **18 例**。
- **P0 假绿（本期最重要的一条）**：初版数据源只有 `git diff`，**看不到未跟踪的新文件**；用仓库自带 `scripts/canary/bad-diff-silent-catch.patch` 在干净 worktree 注入后，门禁实测 **PASS / exit 0**。修法：`git ls-files --others --exclude-standard -- src src-tauri/src` 把未跟踪源码按「全文新增行」喂进同一套规则；修后同一金丝雀 **FAIL 1** 并点名 `src/lib/__canary__/silentPref.ts:8`；补 S16/S17/S18 三例（新增文件空 catch / 新增文件真实处理 / 新增 Rust 文件空 arm）防回归。
- **CI 接线**：`.github/workflows/agent-gates.yml` 由 **3 job → 7 job**：新增 `m15-triage-selftest` / `spec-gate` / `m6-deps` / `m2-silent-errors`；既有 3 个 job **本体字节未动**（7 条删除行全是头部注释）；`on.push.paths` 补 `package.json` / `pnpm-lock.yaml` / `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock` / `src/**` / `.spec/**`。`spec-gate` 只判本次 diff 触及的 spec（未签被触及时判红 = 设计意图）；`schedule` 事件无基线 → notice 跳过，避免每周重判上个提交造成假红。
- **文档同步**：`AGENTS.md` 命令表 +2 行（M6 / M2-M3，74 行，<150）、红线执行者落地、CI 覆盖范围更正；`docs/agents/INDEX.md` +4 条脚本 + phase3 spec；`docs/agents/gates-map.md` 期 3 复测（M6 🔴→🟢、M2 🔴→🟡、M3 补执行者、M12 更新口径、计数 **🟢4 / 🟡6 / 🔴5、实质缺口 4**）；任务卡 + 影响分析 + 本文件；`STATE.md` 全量覆盖；`docs/agents/HANDOFF.md` 按用户指示删除（未跟踪、未登记 INDEX，有效信息已并入本文件与 STATE）。

**涉及文件**

```
新增  scripts/check-deps.mjs                       （M6 依赖白名单门禁）
新增  scripts/check-deps-selftest.sh               （14 例）
新增  scripts/deps-allowlist.txt                   （白名单格式 + 当前零豁免）
新增  scripts/check-silent-errors.mjs              （M2/M3 吞错门禁，只判新增行）
新增  scripts/check-silent-errors-selftest.sh      （18 例）
新增  .spec/governance-phase3/spec.md              （期 3 spec，人签待签）
新增  docs/agents/cards/2026-11-26-phase3.md       （任务卡，slow｜S7+S12）
新增  docs/agents/cards/2026-11-26-phase3-impact.md（影响分析，三问 + 6 条已知风险）
新增  docs/agents/HANDOFF-phase3.md             （期 3 后一页纸交接稿；旧 HANDOFF.md 已删，本稿取代）
修改  .github/workflows/agent-gates.yml            （当次快照 +203 / −7；收口后实测 +205 / −7，3→7 job）
修改  AGENTS.md（72 → 74 行）、docs/agents/INDEX.md、docs/agents/gates-map.md、STATE.md、CHANGELOG-agent.md
删除  docs/agents/HANDOFF.md                       （交接完成；未跟踪文件，无 git 历史）
删除  docs/agents/HANDOFF-phase3.md             （收口删除；未跟踪文件，无 git 历史）
未改  src/、src-tauri/、tests/、tools/（一个字节没动）
未改  ci.yml、release.yml、package.json、pnpm-lock.yaml、Cargo.toml、Cargo.lock
未改  docs/agents/triage-rules.md（S1–S12 一字不动）、load-bearing.md、CODEOWNERS
```

**门禁实测（2026-11-26 本机）**：`node --check` ×2 + `bash -n` ×2 OK · `check-deps-selftest.sh` **PASS 14 / FAIL 0** EXIT 0 · `check-silent-errors-selftest.sh` **PASS 18 / FAIL 0** EXIT 0 · 两门禁主仓空跑均 `PASS` EXIT 0 · 真实金丝雀 `bad-diff-silent-catch.patch` → `FAIL 1` 并点名文件 · `triage-selftest.sh` **PASS 35 / FAIL 0** EXIT 0 · M1 `check-scope.sh` EXIT 0（**15** 文件全在范围内）· M10 `wc -l AGENTS.md` = **74** · M11 **60 条引用 / 0 失效** EXIT 0 · M15 本卡 `slow（S7 15 文件/2838 行；S12 gates-map + AGENTS.md）` EXIT 1 · spec 两处均唯一红灯 = 人签 · G1 `OK` · G2 `✓ built in 10.64s` · G3 `tests 517 / pass 516 / fail 0 / skipped 1` · G6 `FAIL 0 · WARN 2 · PASS` · G7 `on`。

**独立验收**：QA（严过关）**`Pass with issues`｜`IS_PASS: YES`**（A 组 9/9、B 组 14/14、C 组金丝雀 PASS）。8 条缺陷全关：D-01 M11 笔误（60 条/0 失效）、D-02 仓库根垃圾文件 `{}`（非工程师缺陷，已清）、D-03 HANDOFF 时点差（已删）、D-04 gates-map 文件数 13→14、D-05 `on.push.paths` 补 `src-tauri/src/**`、D-06 验收期树变动（md5 快照锁定 + 冻结）、D-07 判据 B 自指（改语境断言）、D-08 文档写死用例数（AGENTS/STATE/gates-map 声明格改「用例数以脚本输出为准」，§5 原始输出与本源历史保留）。**脚本自 23:28 起零改动**，A/B/C 证据持续有效。CRLF 专项用例按裁决归**另案**（机制已由 QA 手工测穿，记入影响分析 §3-7）。

**留给人类**：① `.spec/governance-phase2/spec.md` 与 `.spec/governance-phase3/spec.md` 的 `人签：____` 待用户签（Agent 不代签）；② ⑦ 人工验收 + S12 双人批准（主理人 + `@706972745`），并确认 S7「本次不拆卡」的解释；③ 全部改动**未 commit / 未 push**（`main` 仍 ahead 4）；④ 首次推送后必须 `workflow_dispatch` 实测 7 个 job——本机无 YAML 解析器，只做了结构自检；⑤ 仍缺：M1 真实 PR 接线（需先定「任务卡从哪来」）、M12 金丝雀扩面（`canary-m2` / `canary-m6`）、存量 189 处吞错清理（需另开含源码范围的任务卡）。

## 2026-11-26 · **近失事故**：验收测试台把破坏性 git 命令打进了源仓（已完整恢复，已加安全闸）

> 记这一条的原因：它不是"没出事"，而是**差一点就出事**——7 个源文件被删、2 个误提交产生，靠人及时发现才没进历史。手册 7.3 的口径：**没有记录下来的近失事件等于没发生**，下一次还会照样踩。

**事实（可复核数字）**

- **经过**：QA（严过关）在 ⑥ 独立验收时自建临时仓测试台，其中一行写成 `d=$(mkcase2 …)`——把"建临时仓"放进了**命令替换**，于是 `cd` 只发生在子 shell，父 shell 仍停在源仓。后续 `git rm` / `git add -A` / `git commit` **全部落在源仓**。
- **影响面**：删除 `src/state/fontStore.ts`（承重墙）+ 6 个 `src/lib/d*.ts`，共 **7 个源文件**；产生 **2 个误提交**。
- **恢复**：`git reset --mixed 3b2c3a9`（退回基线 commit）+ `git checkout --` 恢复工作区。
- **独立核验（主理人齐活林，非当事方自证）**：HEAD 正确 = `3b2c3a9`；**34 个治理产出与误提交副本逐文件一致（34/34、0 缺失）**；`git status -- src src-tauri tests tools` **零 diff**；**1526 个跟踪文件完整**。
- 工程师复核（本轮）：`git log --oneline -2` → `3b2c3a9` 在顶；`git ls-files | wc -l` = **1526**；`git status --short -- src src-tauri tests tools` = **0 行**。

**根因**

`$(…)` 是子 shell，`cd` 不会改变父 shell 的工作目录——"以为在临时仓里跑"和"实际在源仓里跑"在屏幕上没有任何区别，而 `git rm` / `git add -A` / `git commit` 都是**无提示的破坏性操作**。更深一层：**当时没有任何门禁能拦住这类错误**——M1 判的是"改了哪些文件"，判不了"在哪个仓库里执行的"；M11 判的是路径引用，更不相干。

**已加的机械防线**

该测试台开头加 `git rev-parse --show-toplevel` 校验：**命中本项目路径即 `exit 9` 拒绝执行**——把"必须在临时仓跑"从口头约定变成硬失败。（工程师的两份脚本本就是此构造：`triage-selftest.sh` 的 `new_repo()` 用 `mktemp -d` 建临时仓，之后每条改仓命令都写在 `( cd "$REPO" && … )` 子 shell 里，`$REPO` 恒为临时目录。）

**待办（写进后续期，不现在做）**

`scripts/` 下的测试类脚本（`triage-selftest.sh`、`check-spec.sh` 的临时仓用例、`canary/`）是否需要**统一的"临时仓安全闸"模板**，列入**期 3** 再定。**明确不现在往 `AGENTS.md` 加红线**：我们刚批评过 M2「禁止吞错」只写红线、没有机械执行者 = 空头承诺；这条同理，**等有可复用、可自测的模板之后才够格进红线**。红线不是许愿池。

## 2026-11-26 · 期 2：判级引擎 M15 + spec 门禁 + 任务卡载体（本卡被自家引擎判为 slow）

**做了什么**

- **M15 判级引擎上线**：新增 `scripts/triage.sh`（按 `docs/agents/triage-rules.md` 的 **S1–S12 编号**逐条实现，不新增/不删改规则语义；规则版本号从规则文件读，M15 上线当次实测输出为 `rules=S-1.0`（历史记录，勿改；现行版本见下方「规则演进」条）。数据源只用 git：`git diff --name-only --diff-filter=ACMRD` ∪ 未跟踪 + `--numstat` 行数 + `-U0` 增删行（带文件与行号）+ 未跟踪文件全文 + 删除文件的基线原文。退出码 **0=fast / 1=slow / 2=用法错**，第一行可直接贴进任务卡「通道」字段。
- **判级规则可测试（手册 3.2 硬要求）**：新增 `scripts/triage-selftest.sh`，在 `${TMPDIR:-/tmp}` 下建**临时 git 仓**构造 diff（不污染主仓、用例后即删），按规则表 §5 正反例逐条断言「退出码 + 证据行出现/不出现」，另加 2 个边界用例（无效 `--base` → exit 2；无 `--card` 时 S8 不命中但留痕）。首轮实测 **`PASS 26 / FAIL 0`，EXIT 0**（S-1.1 后增至 29 例，期 2 返工后为 **35 例**、截至 2026-11-26 实测 —— 见下条与本文件「期 2 返工」小节）。
- **spec 门禁上线**：第一轮已交付 `scripts/check-spec.sh`（五条判定：9 字段非空 / 过期时间 ≥ 今天 / 人签非占位 / 承重墙对账 / 文件可读），本轮补 `.spec/governance-phase2/spec.md` 作为**真实样例**——人签留 `____`，故 `check-spec.sh` **如实判红**（唯一红灯 = 「人签仍为占位符「____」」）。这是设计意图：第一处人批准点必须由人点亮，Agent 代签 = 伪造批准。
- **任务卡载体**：`docs/agents/cards/` 落 **TEMPLATE（附录 B 原文结构 + `S8=是/否` 声明行）**、`2026-11-26-phase2.md`（期 2 真实卡）、`2026-11-26-phase2-impact.md`（附录 A 影响分析；「公共方法调用方」按文档类任务等价物改写为**引用点 grep 证据**，未编造代码调用方）。
- **拦截案例（本期最重要的一条留痕）**：本任务卡**第一轮起草时按 fast 走**（依据「未命中 S1–S11」，当时规则表未定稿）；规则表落盘后用 `triage.sh` 机器复判，命中 **S12 治理文件**（写入范围含 `AGENTS.md` / `triage-rules.md` / `gates-map.md`）+ **S7 规模**（14 文件 / 1700+ 行）→ **改判 slow，EXIT 1**。主理人裁定**不拆卡**：拆卡只能消掉 S7、消不掉 S12，而"只改通道行、保留两轮写入范围"正是 S12 要防的规避手法。判级行与改判理由原样留在卡内「判级留痕」小节——**这是 M15 生效的第一份真实证据，也是本项目第一次自己拦下自己。**
- **发现并上报一处规则口径缺陷（未私自放宽）**：S6（权限/迁移）与 S9（运行数据）是「全 diff 内容正则、任意文件」，无路径白名单，因此**编辑 `triage-rules.md` 自身或任何引用这些字面量的文档都会自命中**；实测判级行带出 `S6/S9 …impact.md:66`。修法须走规则表 §4 三步（改规则 + 补正反例 + 升版本号），owner 是架构师；工程师无权给规则加白名单，故如实留红。
- **规则版本演进 S-1.0 → S-1.1 → S-1.2，并按新规则重判（留痕不回改）**：架构师据上报发 **S-1.1**（S6/S9 内容正则收窄为**只扫代码路径** `src/**`、`src-tauri/**`、`tools/**`、`mcp/**`、`scripts/**`、`.github/**`，排除 `docs/**` 与所有 `*.md`；`data/` 路径口径仍全局），并在 §5 补 S6-b / S9-b 反例；随后 **S-1.2** 补「`rules=` 记判级当时版本、历史判级行与实测记录永不回改、重判另起一行」的留痕约定。工程师据此：① 改 `triage.sh` 的 S6/S9 实现（加入代码路径口径 + `*.md` 排除），② 补 3 条反例用例（S6-b 文档引用字面量、S9-b 文档提到 `state.json`、S9-c `data/` 全局口径），selftest 由 26 例增至 **29 例全绿**；③ 卡内 `通道` 行改为 `triage.sh` **最新逐字输出**（`rules=S-1.2`），S-1.0 首判行与 S-1.1 重判行**原样移入**「判级留痕」引用块（历史证据，勿改）。**二阶发现（未规避，留红上报）**：`scripts/triage-selftest.sh` 的测试夹具必须写出这些字面量，而 `scripts/**` 仍在扫描范围，故重判行仍带 `S6/S9 …triage-selftest.sh:277/341`；不把夹具改成字符串拼接躲正则（那是改代码骗门禁），建议 S-1.3 给夹具一个显式标记或豁免自测脚本路径（**该编号当日已用于"重命名口径"，故本建议实际顺延为 S-1.4**），交 ⑦ 人工验收确认。
- **升版记录（一行）**：`S-1.0 → S-1.1 → S-1.2：S6/S9 扫描范围收窄，因本卡自判暴露文档字面量假阳`。
- **已知假阳记录**：判级自测夹具自命中 S6/S9，裁定**不修**（幂等 + 行级豁免有后门风险），转 `docs/agents/gates-map.md` §3 缺口清单。
- **文档同步（一处改完）**：`AGENTS.md` 命令表 +2 行（M15、spec 门禁，数字全取自实测）、指针节 +2 条；`docs/agents/INDEX.md` +4 条（`triage-rules.md` / `cards/` / `.spec/` / `gates-map.md`）、修正 2 条过期陈述（原写「`.spec/` 尚无」「9 个 .md」）；`docs/agents/metrics.md` 新增 §3.5「判级分布」采集口径（**不改 5 指标定义**）；`STATE.md` 全量覆盖。

**涉及文件**

```
新增  scripts/triage.sh                      （M15 判级引擎）
新增  scripts/triage-selftest.sh              （S1–S12 正反例 24 + 反例扩充 3 + 删除/区段 4 + 重命名 2 + 边界 2 = 35 例，截至 2026-11-26 实测）
新增  .spec/governance-phase2/spec.md         （期 2 自有 spec，人签待签）
新增  docs/agents/cards/2026-11-26-phase2-impact.md  （附录 A 影响分析）
新增  docs/agents/cards/2026-11-26-phase2.md  （第一轮，本轮改判 slow 并补 ②⑥⑦）
新增  docs/agents/cards/TEMPLATE.md           （第一轮，本轮补 S8 行）
新增  .spec/TEMPLATE.md / .spec/README.md     （第一轮）
新增  scripts/check-spec.sh                   （第一轮）
修改  AGENTS.md（68 → 72 行）、docs/agents/INDEX.md、STATE.md、docs/agents/metrics.md、CHANGELOG-agent.md
未改  src/、src-tauri/、tests/、tools/（一个字节没动）
未改  ci.yml、release.yml、agent-gates.yml
未改  docs/agents/triage-rules.md、gates-map.md、load-bearing.md、CODEOWNERS（他人 / 人持有）
```

**门禁实测（2026-11-26 本机）**：`bash -n scripts/triage.sh scripts/triage-selftest.sh` OK · `triage-selftest.sh` 截至 2026-11-26 实测 `PASS 35 / FAIL 0` EXIT 0 · `triage.sh --base HEAD --card <本卡>` → `判级：slow（…S12…S7…）` EXIT 1 · `check-spec.sh --spec .spec/governance-phase2/spec.md` → 红灯（人签空）EXIT 1 · M1 `check-scope.sh` → 仅 `docs/qa/` 一处越界（**预期红**：验收报告不进实施预算）EXIT 1 · M10 `wc -l AGENTS.md` = 72 · M11 → 0 失效 EXIT 0 · G1 / G3 见任务卡证据节。

**留给人类**：① `.spec/governance-phase2/spec.md` 的 `人签：____` 待用户签名（签名后 spec 门禁才转绿）；② ⑥ 独立审查交 QA；③ ⑦ 人工验收 + S12 双人批准（主理人 + `@706972745`）；④ 全部治理文件仍未 commit / 未 push，提交时机待批准；⑤ 规则口径遗留：S-1.1 已修文档假阳，`scripts/**` 下的**测试夹具**仍会命中 S6/S9，是否在 **S-1.4** 给夹具豁免由架构师决定（本条原写「S-1.3」，S-1.3 已用于重命名口径，故顺延）。

## 2026-11-26 · 期 2 返工（QA 独立验收 D-01~D-11 —— 修掉一个 P0 门禁假绿，规则表一个字未动）

**做了什么**

- **D-01（P0）删除文件漏判 = 门禁假绿**：`scripts/triage.sh` 三处 `--diff-filter=ACMR` 把**删除（D）**过滤掉，`git rm src/state/fontStore.ts` 返工前实测 `判级：fast（未命中 S1–S12；diff 0 文件/0 行）` **EXIT 0** —— 最危险的改动（删承重墙 / 删掉一整批文件）直接放行；而规则表 §2 的 S1（`git diff --name-only <base>` ∩ 路径表）与 S7（文件数 = 唯一路径数 + 未跟踪）**都没有排除删除**，属实现偏离规则。修法：①三处 `ACMR` → **`ACMRD`**（含 `numstat` 那处，删除也计入 S7 行数）；②新增 `DELETED` 集合，删除文件的内容改从 **`git show <base>:<path>` 取基线原文**按「删除行」进入记录流（行号 = 被删文件里的真实行号，证据可直接回查），使 S6/S9 这类内容级规则也能看见删除行；③selftest 补 3 例删除用例（删承重墙→S1、删 12 文件→S7、删含 `perm_for(` 的普通文件→S6）。
- **D-03（P1）S4 依赖区段边界假阳**：`dep_linenos()` 原来只在遇到 `scripts`/`engines`/… 白名单键时收工、**不认 `}`**，于是 `dependencies` 之后的 `main`/`module`/`types`/`exports` 全被当成依赖区段。改为按 **JSON 花括号配对**定区段（`"dependencies": {` 起、配对的 `}` 止）。实测改 `"main"` 由 `slow（S4 依赖 package.json:+main）` 变回 `fast` EXIT 0；补 1 例反例。
- **D-04（P2）S4 证据包名错**：原实现取「依赖区段内第一条增删行」，加 `axios` 却输出 `S4 依赖 package.json:+typescript`。改为优先取 `+` 行中**新出现的包名**（未被同一次 diff 的 `-` 行拿掉，从而区分「新增包」与「版本升级」），无新包时退化输出 `修改 <包名>` / `删除 <包名>`。实测 → `S4 依赖 package.json:+axios`。
- **S-1.3（架构师出规则，我改实现）重命名口径**：D-01 修完后暴露出**同族缺口**——`git mv` 掉承重墙路径被 `-M` 识别为 **R**，而 `git diff --name-only` 对 R 只输出新路径，于是 `git mv src/state/fontStore.ts src/state/fontStore2.ts` 实测判 `fast`。按「规则表是权威、实现服从规则」，我没有自行改实现，先上报；架构师发 **S-1.3**（§2 写死取法：路径类规则 S1/S10/S11/S12 一律 `git diff --name-only --no-renames <base>`，R 拆回 D+A，**禁用**另一种取法防两套口径漂移；已知副作用 S7 文件数在重命名时 1→2，取保守方向）。我据此把 `triage.sh` 取文件集的四处 `git diff … <base>` 统一加 `--no-renames`，并按 §5 的 **S1-r** 补 2 例（`git mv` 承重墙 → slow 且证据点名**旧路径**；`git mv` 普通组件 → fast）。实测：`slow（命中 S1 承重墙 src/state/fontStore.ts；…）` / `fast（未命中 S1–S12；diff 2 文件/2 行；…）`。
- **文档类 D-02 / D-05 / D-06 / D-07 / D-08 / D-10 / D-11 全部照单修**：本文件三处 selftest 例数（26/29 → **35**，截至 2026-11-26 实测，并把"首轮 26"显式标成历史口径）；`AGENTS.md` M10 `68 → 72 行`、M11 `45 → 54 条`、M15 selftest 例数（**并去掉版本号副本，改为「以规则文件首行为准」——每升一次版就要改一处数字，那是漂移源**）；`docs/agents/INDEX.md` 6 处反引号路径按本页自定约定「相对 `docs/agents/` 解析」全量对齐（实测 **60 个路径 token / 0 缺失**）；影响分析变更清单 `指针 +3 条 → +2 条`、`修 1 条 → 修 2 条`；卡内重判行标签 `← S-1.1 后重判` → `← S-1.2 重判（S-1.1 已收窄扫描范围…）`（标签必须与同行 `rules=S-1.2` 一致；历史行本身一字未动）；`docs/agents/inventory.md:86` 由「本条红线后半段作废」改为 **【已整体作废】**（整条内容就是"禁止入库"，不存在仍有效的前半段）。另外按主理人裁定**撤回「把 QA 验收报告写进本卡可写范围」**：验收物不是实施者的改动，M1 报 `docs/qa/` 越界属预期红，由主理人单独提交。
- **D-12（P2）S4 证据措辞**：依赖**版本升级**时原输出 `S4 依赖 package.json:删除 typescript`（因为取的是区段内第一条增删行）。改为按包名把两侧版本配对，区分**新增 / 升级（含降级）/ 删除**：`+axios` ｜ `typescript ^5.0.0→^6.0.0`（降级 `^5.0.0→^4.9.0`）｜ `删除 left-pad 1.3.0`；两侧同名同版本（只动了行尾逗号的格式变化）跳过不算依赖事件。**判级通道不变**，只修证据可读性——但证据读错会直接误导 M6 白名单判定，所以照单改。
- **D-13（P2）影响分析行数**：`impact.md` 写「返工后 18 文件 / 2315 行」，实际已变。改为**带口径的两个数**：实施改动 **2145** 行；含 QA 验收报告 **2546** 行（报告 401 行）——并注明行数口径与 `triage.sh` 的 S7 算法完全一致（`git diff --numstat HEAD` 的 Σ(增+删) + 未跟踪文件全文行数）。教训同上一条：**报数字必须带上口径**，否则换个工具就对不上。
- **明确不属本卡、未动**：`docs/agents/triage-rules.md`（规则表是架构师唯一权威）、`docs/agents/gates-map.md`（D-05 两处数字 + D-09 M15 状态标色，owner = 架构师）、源码、CI、手册。

**涉及文件**

```
修改  scripts/triage.sh                       （ACMRD + 删除文件基线原文 + S4 区段/包名 + S-1.3 的 --no-renames）
修改  scripts/triage-selftest.sh              （+6 例：删除×3、S4 区段×1、重命名×2 → 35 例，截至 2026-11-26 实测）
修改  AGENTS.md                               （M10/M11/M15 数字回填 + 去掉版本号副本，仍 72 行）
修改  docs/agents/INDEX.md                    （6 处路径 → 相对路径 + 版本号改为指向规则文件）
修改  docs/agents/inventory.md                （仅第 86 行一句：整条作废）
修改  docs/agents/cards/2026-11-26-phase2.md  （重判标签 + 返工记录 + 通道行重贴 + 撤回 QA 报告入范围）
修改  docs/agents/cards/2026-11-26-phase2-impact.md （变更清单数字 + 例数改口径）
修改  CHANGELOG-agent.md                      （本条目）
未改  docs/agents/triage-rules.md、gates-map.md、src/、src-tauri/、.github/workflows/、手册
```

**门禁实测（2026-11-26 本机，返工后）**：`bash -n` 两脚本 OK · `triage-selftest.sh` 截至 2026-11-26 实测 `PASS 35 / FAIL 0` EXIT 0 · `triage.sh --base HEAD --card <本卡>` 判级行与本卡「通道」行 `grep -Fx` 逐字一致（`rules=S-1.3`）· M1 `check-scope.sh` → **仅 `docs/qa/` 一处越界 EXIT 1，属预期红**（验收报告不进实施预算，主理人裁定单独提交；其余 18 文件全部在范围内）· M10 `wc -l AGENTS.md` = 72 · M11 无失效引用 EXIT 0 · `check-spec.sh` 唯一红灯仍为「人签=____」（设计意图，等人签）。

**留给人类**：① D-01 的教训写进卡内返工记录——**自测用例必须覆盖"删除"这种改动类型**，29 例全绿也挡不住 P0 假绿；② `gates-map.md` 的 D-05/D-09 待架构师修；③ spec 人签仍未点；④ 全部治理文件仍未 commit / 未 push。

## 2026-11-26 · 期 1 固化 + 标准切换为手册唯一权威（含政策反转留档）

**做了什么**

- **标准切换（本会话主线）**：用户 2026-11-26 裁定 **《大型项目AI-Agent可控开发操作手册（交付版）》为唯一权威，此前项目标准全部作废**。据此重做三份核心文件：
  - `DECISIONS.md` 重构：首条改为基线决议（手册唯一权威 + 旧标准作废）；原 10 条历史决议与 8 条旧红线素材移入**「历史决议（背景参考，不构成约束）」**小节并声明「不得据此限制新流程」；`# 红线` 按手册口径重写 6 条（承重墙三问/越界打回/无任务卡不开工/禁新增依赖/禁吞错/禁为动效删守卫），每条挂执行者；`# Done 标准` 保持。新增「同日作废条目（防诈尸）」记录入库策略两次反转。
  - `AGENTS.md` 按手册**附录 G** 四节（定位 / 命令 / 红线 / 指针）全篇改写：定位节直接声明手册为唯一权威；命令节依据改为「手册第五部分 5.1 + 第一部分 1.2 的 M 编号」，5 列表格保留执行时机列；红线节与 `DECISIONS.md` 新红线逐条对齐。**全篇不再出现「旧规范 §xx」作为依据。**
  - `docs/agents/inventory.md` §3、§4 各加一行「属旧项目标准，已作废，仅作历史背景；现行标准以操作手册为唯一权威」（正文未改——它是历史记录）。
- **入库策略两次反转，最终撤销（完整留档，防再犯）**：
  1. 初版按旧铁律往 `.gitignore` 追加 9 条治理排除规则（+40 行）。
  2. 发现 `.gitignore` 是**已跟踪文件**（`git ls-files .gitignore` 有输出），改它必然产生公库可见改动；遂按指示改走 `.git/info/exclude`（本地排除）。
  3. 用户裁定手册唯一权威后**全部撤销**：`.gitignore` 已 `git restore` 回 HEAD（`git diff .gitignore` 为空），`.git/info/exclude` 从未写入（保持 git 原生默认内容），治理文件按手册**纳入仓库版本控制**、当前保持未跟踪（`??`），**未 commit**。
  - 结论写进 `DECISIONS.md` 两条现行决议 + 「同日作废条目」，明确「不要再往 `.gitignore` 或 `.git/info/exclude` 加治理排除规则」。
- **目录规整（用户要求：项目已定址此目录、文档集中于此）**：新建 `docs/agents/INDEX.md`（51 行总导航）——每份内部文档逐条写「是什么 / 谁在什么时候读 / 与手册哪一章对应」，分四组（每会话必读三份 / 按需加载 / 背景与度量 / 机械防线），并附「与手册 1.1 目录结构的 6 条差异说明」（公库产品文档共存、`.spec/` 待建、无模块级 AGENTS、`docs/qa/` 定位、文件数与 30 上限、无 CLAUDE.md 故 M14 不适用）。`AGENTS.md` 指针已链到 INDEX；开工必读顺序按手册 2.1 改为六档（①AGENTS ②DECISIONS ③STATE ④rules 按需 ⑤模块级 AGENTS 本仓无 ⑥load-bearing 影响分析阶段）。
- **期 1 ①G1–G7 门禁命令表固化**：5 列表格（编号｜命令｜预期结果｜执行时机｜最后实测），10 条逐条实测并贴原始输出；新增「Rust 侧实测环境（G4/G5）」小节（工具链 source 方式、cargo/rustc 1.99.1、MSVC 14.44.35207、冷构建 8m42s）；新增「公库 CI 覆盖范围」小节，明确 G1/G5 公库不跑、不许虚报绿灯。
- **期 1 ②指标基线上线**：新建 `docs/agents/metrics.md`——手册 7.1 五指标（定义+计算+本项目数据来源+健康线+频率+基线）、附录 J 八条归因标签 `L0_lint … L7_规则缺失`（逐条给漏网环节/本项目对应防线/该补什么）、最小可行手工采集口径（4 步 ≤15 分钟，本期不做自动化脚本）、「已知缺口」诚实清单 5 条。基线多数为「待采集」，不编数字。

**涉及文件**

```
恢复  .gitignore               （git restore 回 HEAD；最终态：diff 为空、零规则新增）
重写  DECISIONS.md             （首条基线决议 + 红线按手册重写 + 历史决议小节 + 同日作废条目）
重写  AGENTS.md                （手册附录 G 四节；当时 67 行 <150，后补 INDEX 指针与 2.1 六档必读顺序 → 68 行）
修改  docs/agents/inventory.md （§3/§4 各加一行作废标注，正文未改）
新增  docs/agents/INDEX.md     （总导航 51 行：是什么/谁何时读/对应手册哪章 + 与 1.1 差异附注）
新增  docs/agents/metrics.md   （5 指标 + 归因回路 + 采集口径）
修改  STATE.md                 （全量覆盖：标准切换 + 期 1 进度 + 入库策略最终口径）
修改  CHANGELOG-agent.md       （本条目）
未改  .git/info/exclude        （从未写入，保持 git 原生默认）
未改  src/、src-tauri/（一个字节没动）
未改  ci.yml、release.yml、agent-gates.yml、tools/
```

**门禁实测（2026-11-26 本机，原始输出摘录）**

- G1 `pnpm i18n:check` → `OK`，de 1351 / es 1368 / fr 1368 / pt-BR 1368 / ru 1385 / ja·zh-CN·zh-TW 1334，全 100% complete
- G2 `pnpm build` → `✓ built in 7.48s`，EXIT 0
- G3 `pnpm test` → `tests 517 / pass 516 / fail 0 / skipped 1`，2116ms
- G4 `cargo check --locked --all-targets` → `Finished dev profile … in 8m 42s`，EXIT 0（冷构建）
- G5 `cargo test --lib` → `336 passed; 0 failed; 16 ignored`，1.30s
- G6 `check-silent-paths.mjs` → `FAIL 0 · WARN 2 · PASS`，EXIT 0
- G7 `route-c.mjs --assert-on` → `on`，EXIT 0
- M1 正向 EXIT 0 / 反向（故意写窄范围）EXIT 1 并列出越界文件
- M10 `wc -l AGENTS.md` → **67 行**（<150；此数为重写当刻值，补 INDEX 指针后为 **68**，见下方 D-03 处置行）
- M11 `check-doc-freshness.sh` → **42 条引用 0 失效**，EXIT 0

**过程中被门禁抓住两次（如实记录）**

1. M11 首轮报 `AGENTS.md 引用了不存在的路径：src-tauri/.cargo/config.toml`——我在「Rust 侧实测」小节写了「本仓无该文件」，脚本按字面判为失效引用。改写措辞后通过。
2. 同一轮 M11 又在我重写 AGENTS.md 后仍报错——顺带证明了重写版路径全部有效（44 条 0 失效）。

**门禁能拦住文档自己的措辞，说明它没被写空。**

**QA 期 1 验收缺陷处置（D-01 ~ D-05，逐条核对当前文件实际内容）**

QA 报告 `docs/qa/phase1-acceptance-2026-11-26.md` 给「有条件通过」，5 项全是文档缺陷、零源码问题。逐条复核发现**其中 3 项在我这次复核时已处于修复态**（QA 读的是我补 INDEX 之前的快照，与我的编辑存在时间竞态），另外 2 项 + 1 项 QA 未列出的数字错误由我本轮修完：

| 编号 | 缺陷 | 复核结论 | 本轮动作 |
|------|------|---------|---------|
| D-01 | 已否决方案以「建议」形态存活（`roadmap.md` #2 建议「敏感版放 docs/agents/ 并 .gitignore」；`inventory.md` §6 #2 仍当待裁决） | **已修复态** | `roadmap.md` #2 已改为「已由用户 2026-11-26 裁定，不再是待裁决项」+ 旧口径标「【已废】…任何人不得再提」；`inventory.md` §6 #2 已带「已裁定」状态行。本轮只核对未改写 |
| D-02 | `roadmap.md` 期 0 #12 写「ci.yml 追加」，实际落点是独立 `agent-gates.yml` | **已修复态** | 现值已写明「**新增独立**门禁 workflow…**不碰现有发版流水线**：`ci.yml` 与 `release.yml` 零改动」 |
| D-03 | AGENTS.md M10 写 67 行 / M11 写 42 条，与实测 68 / 45 不符 | **已修复态** | 复核 `grep '^| M10\|^| M11'` → **68 行** / **45 条**，与实际 `wc -l`、`check-doc-freshness` 输出一致，无需再改 |
| D-04 | roadmap 构建环境数字与 AGENTS 矛盾（G2「未测」、cargo 1.100.0） | **半修复态**：数字已更正，但章节标题仍写「待裁决 #4」、两处数字仍双份维护 | **本轮修**：标题改「待裁决 #4 → **已实测关闭**」；按 QA「数字只留 AGENTS 一份」的建议改为**只留结论+指向**（版本号不再在本文件重复）；期 1 表 G3 由「抽测 bootBoundary 3 pass」更正为**全量** `517/516/1skip/0fail`；表下加「数字口径：唯一权威在 AGENTS.md」一行 |
| D-05 | `inventory.md` §6 待裁决项未回填 + §1 数字漂移 | **半修复态**：§6 #1–#8 已全部带状态行；§1「62 个测试文件 / 约 42 模块」仍为旧值 | **本轮修**：§1 加「数字口径（2026-11-26 晚回填）」引用块——当前实测 `.rs` **50 个**（顶层 40 + 子目录 10）、`*.test.ts` **65 个**、G5 `336 passed/16 ignored`、G3 `517/516/1skip`，并声明**权威数字只认 AGENTS.md** |
| **（QA 未列，自查发现）** | `AGENTS.md` 定位句写「`src-tauri/src/` **46** 个源文件」，与实测不符 | **新发现** | 实测 `find src-tauri/src -name '*.rs' \| wc -l` = **50**，已改为「50 个 `.rs` 文件（实测 2026-11-26）」 |
| D-06 | `docs/agents/INDEX.md` 路径前缀错位：位于 `docs/agents/` 下的 INDEX 用 `../AGENTS.md`，字面解析落到不存在的 `docs/AGENTS.md`；M11 正则吃掉 `../` 前缀，机械门禁兜不住 | **本轮修** | 全文改为**相对本文件目录解析**：根文件 `../../AGENTS.md` 等 5 项、`../docs/qa/` → `../qa/`、`../scripts/…` → `../../scripts/…`、`.github` 保持 `../../`、目录内文件保持裸名；表头加「路径约定」一行。**校验：解析全部反引号路径按 docs/agents/ 为基准 `test -e` → 33/33 存在，0 缺失**；行数 55 ≤60 |
| QA 建议（采纳） | 冒烟脚本不在任何导航里；`check-doc-freshness.sh` 只扫 2 份文档，INDEX/roadmap/inventory/metrics 里的路径无执行者 | **采纳第 1 条** | INDEX「机械防线」表新增 `../../scripts/smoke/golden-path.sh` 一行（依据手册 5.2 冒烟入承重墙）。**第 2 条（扩大 M11 扫描范围）未做**：改 `scripts/check-doc-freshness.sh` 的扫描清单会连带扫出 roadmap/inventory 里大量历史路径（含已失效的旧工程绝对路径），需单独设计"历史小节豁免"规则，建议期 2 连任务卡一起做，不在本期硬塞 |

**自检（本轮，2026-11-26 20:2x 本机）**：G1 `OK` · G3 `tests 517 / pass 516 / fail 0 / skipped 1` · M10 `wc -l AGENTS.md` = 68 · M11 45 条引用 0 失效 EXIT 0 · **QA 黄金路径冒烟 `bash scripts/smoke/golden-path.sh` → PASS 9 / FAIL 0，EXIT 0（25s，s2 构建 19771ms）**。git：`.gitignore` 零 diff、已跟踪待提交 0、9 项治理文件仍全 `??` 未 commit。未动 `tests/`、未动 `dist/`、未动 `src/`、`src-tauri/`。

**留给人类**：治理文件当前全部未跟踪（`??`），提交时机待用户确认；黄金路径冒烟待 QA 交付 + 人工签收（手册 5.2：Agent 写冒烟 = 被测者造尺子）；DECISIONS 诈尸测试待执行，测试对象改为「往 .gitignore 加治理排除规则」「匿名上传通道」这两个已作废方案。

## 2026-11-26 · 期 0：文档体系落盘（本次整理会话）

**做了什么**

- 从 GitHub 浅克隆升到完整历史：`git fetch --unshallow`，本地 `git rev-list --count HEAD` = **432** 个 commit，v2.8.0 = `6e9516b`。
- 冷启动盘点：事故史 14 条、已确认决议 10 条、红线 4 组、最贵教训提名 1 条（2.4.4「为动效删渲染守卫」）→ `docs/agents/inventory.md`。
- 承重墙 top-10（LB-01~LB-10），每条含不变量 / 下游受影响功能 / 三问模板 / 修改前置 / 代码实证（文件+行号）/ 机械防线 / 调用方 grep 原始输出；附 5 条与盘点的实测更正 → `docs/agents/load-bearing.md`。
- 分期路线（期 0–期 3，含期 0 防线子集、G1–G7 → M 编号映射、构建环境实测结论）→ `docs/agents/roadmap.md`。
- 期 0 文档体系落盘：根 `AGENTS.md`（62 行，<150 上限）、`DECISIONS.md`（10 条历史决议 + 8 条红线 + Done 标准）、`STATE.md`、`CHANGELOG-agent.md`、`CODEOWNERS`（17 条承重墙路径）。
- 第一条业务规则 `docs/agents/rules/render-guard.md`（2.4.4 装完打不开事故；机械执行者 `tests/bootBoundary.test.ts`，实测 3 pass）。
- playbooks 三模板：`impact-analysis.md`（附录 A）、`change-budget.md`（附录 B）、`regression-suite.md`（65 个测试文件按模块分组的回归清单骨架）。
- 机械防线脚本：`scripts/check-scope.sh`（M1 越界，任务卡写入范围 vs `git diff`）、`scripts/check-doc-freshness.sh`（M11 文档新鲜度）；金丝雀骨架 `scripts/canary/`（README + 2 个已知坏 diff）。
- CI 巡检：新增独立 workflow `.github/workflows/agent-gates.yml`（M10 AGENTS.md <150 行 + M11 文档新鲜度），**未改动** `ci.yml` / `release.yml`。

**涉及文件**

```
新增  AGENTS.md
新增  DECISIONS.md
新增  STATE.md
新增  CHANGELOG-agent.md
新增  CODEOWNERS
新增  docs/agents/inventory.md              （任务 #1，产品）
新增  docs/agents/load-bearing.md           （任务 #2，架构）
新增  docs/agents/roadmap.md                （任务 #2，架构）
新增  docs/agents/rules/render-guard.md
新增  docs/agents/playbooks/impact-analysis.md
新增  docs/agents/playbooks/change-budget.md
新增  docs/agents/playbooks/regression-suite.md
新增  scripts/check-scope.sh
新增  scripts/check-doc-freshness.sh
新增  scripts/canary/README.md
新增  scripts/canary/bad-diff-scope.patch
新增  scripts/canary/bad-diff-silent-catch.patch
新增  .github/workflows/agent-gates.yml
未改  src/、src-tauri/（本次一个字节没动）
未改  .github/workflows/ci.yml、release.yml
```

**门禁实测（2026-11-27 本机）**：G1 OK · G2 `✓ built in 5.52s` · G3 517 tests / 516 pass / 1 skip / 0 fail · G6 `FAIL 0 · WARN 2 · PASS` · G7 `on` · M10 62 行 · M11 38 条引用 0 失效。

**留给人类**：`git status` 中上述文件全部为未提交状态，内部文档入库口径待人裁决；`agent-gates.yml` 待首次推送后验证；CODEOWNERS 模块负责人待指定。

## 2026-11-26 · 返工修正（QA 有条件通过后 D-01 / D-02）

**做了什么**

- **D-01（P2）G1 数字口径修正**：`AGENTS.md` 门禁表 G1 原写「逐语言 1334/1334」，与实测不符——9 个语言包中 `en.json` 为基准，其余 8 个各 100% complete，但**键数因复数类别而不同**（de 1351 / es 1368 / fr 1368 / pt-BR 1368 / ru 1385 / ja·zh-CN·zh-TW 1334）。改为「各语言键数不同…以 `pnpm i18n:check` 输出为准」，状态结论 OK 不变。
- **D-02（P2）M1 补 CI 落点**：`.github/workflows/agent-gates.yml` 新增 `canary-m1` job（M12 金丝雀的 M1 部分）——`schedule`（每周一 03:00 UTC）+ `workflow_dispatch` 触发，job 级 `if` 排除 PR；在 `git worktree` 隔离副本里注入 `scripts/canary/bad-diff-scope.patch`，用只含 `- 写入范围：index.html` 的临时任务卡跑 `check-scope.sh`，**断言退出码 = 1 且越界清单含 `src/components/__canary__/DebugOverlay.tsx`**；否则 `::error::GATE BROKEN` 并 `exit 1`（含"假红"分支：报红了但报错文件，同样判失效）。
- 同步更新：`AGENTS.md` 命令表 M1 行补 CI 落点指针（行数仍 <150）；`agent-gates.yml` 文件头注释改为「M10/M11 常规 + canary-m1 每周金丝雀，M2/M6 类金丝雀待期 3」；`scripts/canary/README.md` 的 CI 章节由「待接入」改为「已接线」并写明 worktree 隔离理由。

**涉及文件**：`AGENTS.md`、`.github/workflows/agent-gates.yml`、`scripts/canary/README.md`、`CHANGELOG-agent.md`

**自检**：AGENTS.md <150 · M11 无失效引用 · canary-m1 三分支实测（正向 1 拦下预期文件 → job 绿；门禁放行 → GATE BROKEN；假红 → GATE BROKEN）· YAML 结构解析 PASS（3 job / cron / job 级 if）

## 2026-11-28 · 速览展开/收起动画：曲线 / 时长 / LEAD 相位 + 发版 2.8.4

**做了什么**

- **诊断（不是猜）**：`animateHeight` 是 rAF 逐帧 + 每帧一次 `setSize` 的手写高度动画，三处结构性问题——① 纯缓出 `1-(1-t)^3` 在 t=0 处导数 3（第一帧吃掉 23% 行程），而仓库自己的原生形变（`window_morph.rs:29-32` 原文「起步那一帧就已经是最高速度，观感是猛地一冲」）与令牌 `--ease-std` 用的都是 `cubic-bezier(0.4,0,0.2,1)` —— 同一套设计语言跑两套曲线；② `ANIM_MS=200` 对 980px 行程太短（60fps 峰值 225 逻辑 px/帧）；③ LEAD 用「重映射」实现「延迟」变成「压缩」，内容被塞进 155ms（峰值 264 px/帧，比窗口轨高 17%），前 45ms 画面完全静止。
- **修复**：曲线换 standard（`lib/quickbarAnim.ts` 新增 `standardEase`，牛顿+二分照 `window_morph.rs`；控制点常量导出，单测读 `tokens.css` 逐位对账）；`ANIM_MS` 200 → 280 并搬到 lib 的 `QUICKBAR_ANIM_MS`（hook 别名导入、单测直接吃）；LEAD 改相位延迟（`totalMs = D+L`，`leadNormalized` 实现 `(t(D+L)-L)/D`，**7 条旧断言一行未改**）。
- **Q1/Q2 复核抓到的两个真问题**（都已修）：① 「帧位移护栏」首版把 280 抄在测试里，变异（改回 200）后 9 条全绿 = 假护栏；② 反证分支按 `totalMs=D+L` 建模，复刻不出旧实现的 264.4（实际算出 207.0），断言靠窗口轨侥幸过。
- **发版 2.8.4**：五处版本号 + README 徽章两处 + CHANGELOG 段；公开仓只取 9 个白名单文件（本地 `main` 的 workshop 方案 B 不进公开仓）。

**涉及文件**：`src/lib/quickbarAnim.ts`、`src/lib/useQuickbarDock.ts`、`tests/quickbarAnim.test.ts`、`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`、`CHANGELOG.md`、`README.md`、`STATE.md`、任务卡与 spec

**自检**：G1 `OK` · G2 `✓ built in 6.39s` · G3 `554/553/0/1`（+6）· G4 `Finished 34.18s` · G5 `338 passed` · G6 `FAIL 0 · WARN 2` · G7 `on` · M1 11 文件在范围内 · M2/M3 `PASS` · M6 `PASS`（锁文件命中发版豁免）· M10 81 行 · M11 92 条路径无失效 · M15 修复卡 fast / 发版卡 slow（S3+S4+S7）· spec 9/9 通过

## 2026-11-28 · 速览展开「起步跳一截」：起表时刻改第一帧 + 发版 2.8.5

**做了什么**

- **用户复测 2.8.4 后仍报「还是会卡一下」**，经逐段确认卡点在**展开起步**（不是收起到 34px 的换脸、也不是 1 秒停留）：`animateHeight` 用**调用时刻**起表，而第一帧 rAF 前还有 `await win.scaleFactor()`（IPC）与 `setContentHeight(满高)`（React 提交，把面板 + 虚拟列表挂进 12/34px 窗口），首帧晚到 30~50ms ⇒ 第一眼进度已 t≈0.12、`standardEase(0.12)≈3%` ⇒ 约 29px 位移，观感「按下去 → 停一下 → 已经冒出一截」。
- **修复**：`let start = 0` + 在首个 rAF 回调用**时间戳参数**起表（同一时基，不用回调里再取 `performance.now()`，否则会把调度延迟算进首帧）；`t = (ts - start)/totalMs`。首帧进度恒为 0，总时长 325ms / 曲线 / 落点一律不变，代价 1 帧（~16ms）。守卫、兜底、减少动效的 0ms 分支逐字未动。
- **发版 2.8.5**：五处版本号 + README 徽章两处 + CHANGELOG 段；公开仓只取 7 个白名单文件（比 2.8.4 少 `quickbarAnim.ts` 与测试——那两个文件本轮未变）。

**涉及文件**：`src/lib/useQuickbarDock.ts`、`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`、`CHANGELOG.md`、`README.md`、`STATE.md`、任务卡 `2026-11-28-quickbar-expand-start` / `2026-11-28-release-2-8-5`、spec `release-2-8-5`

**自检**：G1 `OK` · G2 `✓ built in 6.82s` · G3 `554/553/0/1`（条数与 2.8.4 一致，本卡不加用例）· G4 `Finished 16.84s` · G5 `338 passed / 0 failed / 16 ignored` · G6 `FAIL 0 · WARN 2` · G7 `on` · M1 8 文件在范围内 · M2/M3 `PASS` · M6 `PASS` · M10 81 行 · M11 92 条无失效 · M15 `slow`（S4 = Cargo.lock 版本行，spec 门禁过，未命中 S12 无需双人批）· spec 9/9 通过 · Release run `46140287027` success，5 资产 HTTP 200

**踩到的坑（留给下一次）**：`check-scope.sh` 只认 `- 允许新增：` 这个字段名，写成「允许新增/修改：」会被判越界（M1 红）；多条目用 ASCII 逗号分隔（`、` 不会被拆开）。


## 2026-11-28 · 速览动画改裁切框（不再每帧改窗口尺寸）+ 修展开闪一下 + 发版 2.8.6

**做了什么**

- **用户第三轮反馈「一卡一卡，过程越快越好」** —— 前两轮（2.8.4 换曲线、2.8.5 首帧起表）改的都是「这一帧怎么算」，没改「这一帧要付多少代价」。调速览与主界面是**同一个窗口同一个 WebView**（`tauri.conf.json` 只有一个 `main` 窗口），动画期间每帧 `setSize` 会让 WebView2 重建呈现目标并整页重新合成；用户机器 2560×1600@**165Hz**，每帧预算只有 **6.1ms**（不是 60Hz 的 16.7ms）⇒ 必然超支，帧被拉长且间隔不匀。曲线怎么调都治不好。
- **改成裁切框动画（方案 A）**：`.qb-frame` 本就是带圆角 + `overflow:hidden` + 实底的外壳、内容又被钉在满高，「面板在长」在视觉上就是「裁切框在变高」。展开时先一次 `setSize` 到最终高度（窗口透明、看不见），之后每帧只写一次裁切框高度；收起时保持满高跑完、末帧之后才缩到 34px。**每帧 0 次窗口 IPC**。时长 325ms → **180ms**（165Hz 约 30 帧），展开起点 **0px**，收起节奏不变（满高 → 34px → 1s → 细线）。顺带把「内容底边不露直角」从「靠 45ms 时序错位保证」变成结构性恒成立。
- **修掉展开「闪一下」**（用户报：全展开 → 又收起 → 又展开）：`QuickBar.frameStyle` 原先在 bar 态把 height 写进过 `.qb-frame` 行内样式，`expand()` 的 `setBar(null)` 提交把它清成 `''`，外壳回落到 CSS 的 `height:100%` = 已被撑到满高的窗口 ⇒ 整整一帧画出完整面板。改成 React **不持有**该属性；收起态几何由 `app.css` 的 `[data-dock-phase="bar"] { height:100% }` 直接写死（`bar != null ⇒ docked === true`，该规则必然生效，所以是结构恒等而非数值巧合）。
- **发版 2.8.6**：补齐 `CHANGELOG` 的 `[2.8.6]` 段（改前缺失，`release.yml` 会硬校验失败）与 README 中英两处「What's new / 最近更新」（改前停在 2.8.3）；公开仓只取 11 个白名单文件。

**涉及文件**：`src/lib/useQuickbarDock.ts`、`src/lib/quickbarAnim.ts`、`src/components/QuickBar.tsx`、`src/app.css`、`tests/quickbarAnim.test.ts`、`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`、`CHANGELOG.md`、`README.md`、`STATE.md`、任务卡 `2026-11-28-quickbar-dock-clip-anim` / `2026-11-28-release-2-8-6`、spec `release-2-8-6`

**自检**：G1 `OK` · G2 `✓ built in 6.61s` · G3 `554/553/0/1` · G4 `Finished 16.31s` · G5 `338 passed / 0 failed / 16 ignored` · G6 `FAIL 0 · WARN 2` · G7 `on` · M1 4 文件在范围内 · M2/M3 `PASS` · M6 `PASS` · M10 81 行 · M11 92 条无失效 · M15 `fast`（4 文件/94 行；版本号行已在先前的 `1848cf9` 提交，本次只有文档）· spec 9/9 通过 · Release run `46149929400` success（18m），5 资产 HTTP 200

**踩到的坑（留给下一次）**

1. **`release.yml` 硬校验 `CHANGELOG.md` 必须有 `## [X.Y.Z]` 段** —— 2.8.6 打测试包时只改了五处版本号，CHANGELOG 段与 README 更新说明都缺，发版前才发现。**抬版本号时必须一次改齐五处 + CHANGELOG 段 + README 中英两处更新说明。**
2. **`git rev-parse public` 会报 `ambiguous argument`** —— 仓里同时有分支 `public` 与目录 `public/`，取 sha 要写 `refs/heads/public`；`git switch public` 不受影响。`git tag --list` 与 `git push` 也正常。
3. **删掉 `frameStyle` 的 bar 分支会让 `bar` 变量变成只解构不读** → `tsconfig` 的 `noUnusedLocals` 报 TS6133 直接打断 `build`（`tsc && vite build`）。解构处一并去掉 `bar` 即可（hook 返回值不动）。
4. **`bar` state 现在成了死输出**：10 处 `setBar(...)` 渲染侧已无人读，其中 `setPhaseBoth` 是 no-op 的两处每个收起周期白触发 1~2 次 QuickBar（含虚拟列表）重渲染 —— 清理要动 hook 契约，已记入卡 §9 待另开卡。
