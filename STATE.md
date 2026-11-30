# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-30 23:20（插件中心随包文件类型放开，registry 侧待推送）

## 任务

用户要求：插件中心上传与软件插件系统都允许非 exe/dll 文件（任何语言写的插件都能上传），插件 ID 仍必须 `FM-XXX-XXX`，并把支持的后缀 / 语言 / 命名规则写进公开仓说明文档。随包文件策略由用户选定「黑名单：几乎全放开」。

## 现状

- 本仓改动完成并过门禁，已推私有仓 `f6b3da8`、公开仓 `7834632`（`public→main`）。
- registry 仓（`Manager-Workshop`）改动已在本地完成并自测通过（克隆在 `E:/Users/87557/文档/wordbuddy/软件迭代/_tmp/workshop-registry`），**未推送**。
- 阻塞点：本机 PAT 只授权 FontManager 两仓。`git push` 到 `Manager-Workshop` → `Permission to 706972745/Manager-Workshop.git denied`；删 release 资产 → 403 `Resource not accessible by personal access token`。
- 面板 1.4.8 已构建（177,163 B，sha256 `a0700f405908984549c66f427d8abb48ae79da01c9a6ee27a1e5628d01ac3dbc`），zip 待传 release `v1`，meta 待改。
- 顺带发现：公开仓 `src/workshop/*` 长期停在 `8670ab8`（fork 同步 / 上传闸门等后续提交从未镜像），本次已随公开提交追上 main。

## 已完成

| 项 | 状态 | 证据 |
|---|---|---|
| registry 校验规则改拒绝名单 | ✅ 本地 | `validate_plugins.py` `DENIED_EXT` 6 类；`ALLOWED_EXT` 残留 0 |
| registry 自测 | ✅ | `2 正例 + 19 反例 + 3 归属 + 4 聚合`，EXIT 0 |
| 面板同口径 | ✅ | `DENIED_EXTS` + `uploadRefusedExt`（9 语言 178 键齐） |
| 单测 | ✅ | `tests/workshopUploadLang.test.ts` 5/5 |
| 文档 | ✅ | `docs/PLUGINS.md` 新章 + 共用库口径 + registry README 规则表 |
| 门禁 | ✅ | G1 OK；G2 ✓5.46s；G3 662/661/0/1；G4 2m05s；G5 361/0/16；G6 FAIL0/WARN2；G7 on；M1 8 文件；M2/M3 PASS；M6 PASS；M10 81；M11 92/0；spec 五条全过 |

## 已做决策

1. 随包文件由「白名单」翻成「拒绝名单」，只拒 6 类（快捷方式 / 安装器 / 注册表脚本）；理由是 `.exe` 早已允许，再按后缀拦数据文件只剩误伤。
2. 入口不放宽：仍只认主程序能启动的 `.py` / `.js` / `.mjs` / `.cjs` / `.exe`；`.dll` 只能随包。
3. 面板版本 1.4.8（> 1.4.7，客户端按 version 比较才会更新）。

## 待办

1. **拿到一把能写 `Manager-Workshop` 的令牌**（Contents: Read and write）。用户 2026-11-30 23:35 给的那把经 `GET /user` 验证返回 `401 Bad credentials`，**无效**，需重新生成（不要复用）。拿到后：① 推 registry 改动（本地克隆已改好并自测通过）；② 传 `panel-fm.zip` 到 release `v1`（先删旧资产）；③ 改 `panel-fm-meta.json` 并推（`sync-panel-meta.yml` 会同步 meta 资产）。**顺序不能反**：registry 先上，面板后发，否则新面板放行 `.pyd` 而 CI 照旧拒。没有权限时用 `E:/Users/87557/文档/wordbuddy/软件迭代/_tmp/workshop-registry-upload-rules.patch` 手工打（`git apply`，含 3 文件）。
2. ~~推送本仓~~ ✅ 私有 `f6b3da8`；公开 `7834632`（`public→main`，黑名单 0 命中）。
3. 机器陷阱：`core.quotepath` 需为 `false`，否则 `check-scope.sh`（M1）把中文路径输出成八进制转义 → 误判越界（已在 `docs/多软件共用插件库.md` 这种中文名下实测踩到）。
