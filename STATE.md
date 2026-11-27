# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-27（v2.8.2 已发布 · 待人工验收签字）

## 目标（本次会话）

按用户 2026-11-27 17:40 指示「公开仓库 release，G3 卡已签」，把公开仓 `main` 上 3 个已合入未发版的提交发成 `v2.8.2`，并处理发版必然撞上的 M6 误报。任务卡 `docs/agents/cards/2026-11-27-release-2-8-2.md`，spec `.spec/release-2-8-2/spec.md`。

1. **修 M6 发版误报**：升 `[package] version` 会让 `Cargo.lock` 里同名条目跟着变，旧判据只比依赖事件 → 每次发版 FAIL，而 M6 在私有仓 CI 的 `m6-deps` job 里
2. **五处版本号 + 徽章** → `2.8.2`
3. **`CHANGELOG.md`** 的 `[未发布]` 收成 `[2.8.2]`，补上漏记的网格估高条目
4. **打 tag `v2.8.2`** 推公开仓，`release.yml` 发 Release

## 现状（一句话）

代码与文档全部就绪、门禁全绿、spec 9/9 人签通过；**质量门的核心是把豁免判据卡到「只有自身包 version 行」**，并由 C16 证明它不能被当后门用。

| 项 | 状态 | 证据 |
|---|---|---|
| M6 发版误报 | ✅ 已修 | 改前 `FAIL 1（疑似间接依赖漂移）` → 改后 `PASS`，输出「仅 workspace 自身包的 version 行变化（发版）」 |
| M6 selftest | ✅ 16/16 | 原 14 例 + C15（发版豁免）+ C16（改版号同时偷换间接依赖 → 仍 FAIL） |
| C15/C16 Revert 验证 | ✅ | 判据临时 `return false` → C15 变红、C16 保持绿；还原后 16/16，`grep -c TEMP-REVERT` = 0 |
| M15 triage-selftest | ✅ | `PASS 35 / FAIL 0`（改脚本后必跑） |
| 五处版本号 | ✅ | `package.json` / `tauri.conf.json` / `Cargo.toml` / `Cargo.lock` / `CHANGELOG.md` 全为 `2.8.2` |
| `cargo check --locked` | ✅ | `Finished dev profile ... in 35.00s` |
| `README.md` 徽章 | ✅ | 中英两处均 `Version-2.8.2` |
| G2 `pnpm build` | ✅ | `✓ built in 8.65s` |
| G3 `pnpm test` | ✅ | `tests 529 / pass 528 / fail 0 / skipped 1`（2219ms） |
| `check-spec.sh` | ✅ | 9/9 字段、人签 `IIEOzo 2026-11-27`、承重墙 0、EXIT 0 |
| M1 `check-scope.sh` | ✅ | `通过：11 个改动文件全部在写入范围内` |
| M15 `triage.sh` | ✅ | `slow（S4 依赖 src-tauri/Cargo.lock；S7 规模）`；提交规模实测 13 文件/530 行 |
| S12 双人批准 | — 不适用 | 本卡未改任何治理文件（`AGENTS.md` 一行未动） |
| 私有仓 / 公开仓推送 | ✅ | private `2094a2a`+`f5f488f`；origin `9e40ad1`（6 文件 +21/-7，黑名单 grep 无命中） |
| tag `v2.8.2` | ✅ | 两仓均已推；指向公开侧 `9e40ad1` |
| `Release (Windows)` | ✅ success | 版本校验 / 前端构建 / Rust 单测 / NSIS+MSI / 发布 全 ok；签名 `skipped`（未配 SIGNPATH_TOKEN，预期） |
| `CI (Windows)` / 私有仓 `Agent Gates` | ✅ success | 后者是 M6 修复在真实 CI 上的直接验证 |
| Release 资产 | ✅ 5 个 | setup.exe 9.38 MiB / .msi 9.47 MiB / node-runtime.zip / python-runtime.zip / runtime-meta.json |
| 人工验收签字 | ⏳ | `docs/agents/cards/2026-11-27-release-2-8-2.md` §6 待签 |

**S4 命中的性质（避免被读成「偷加依赖」）**：`Cargo.lock` 的增删行只有 `fontmanager` 自身 `version` 那一行，依赖区段与 `Cargo.toml` 依赖表一个字节未动，**不涉及白名单**。

## 已做决策

1. **判据卡到最窄，宁可漏放不可错放**：只放行「锁文件里仅 workspace 自身包那一条的 version 行不同」；非自身包的块要求**逐字节相同**；取不到 `[package] name` 一律 `return false` 退回严格判定。C16 专门验证「改版号同时偷换 `serde` 版本」仍 FAIL。
2. **验证载体用 selftest 而不是单测**：M6 既有验证是 `check-deps-selftest.sh`（14 例），项目里没有 `node --test` 测 `.mjs` 脚本的先例，脚本末尾直接 `main()`、无导出，强加单测要改结构、风险大于收益。
3. **不动 `AGENTS.md`**：M6 行的「最后实测」写的是「用例数以脚本输出为准」，没有硬编码用例总数，加 C15/C16 后该格仍准确。因此本卡不进 S12，**不需要双人批准**（双人批准是 S12 专属条件，不是所有 slow 卡的通用条件）。
4. **`CHANGELOG.md` 补记网格估高条目**：`[未发布]` 段此前只记了插件清单那条，`2b95694`（估高 + 换字空档）漏记；发版说明不能漏用户可感知的修复。

## 下一步（离开本会话前的交接）

1. **人工验收签字**：`docs/agents/cards/2026-11-27-release-2-8-2.md` §6 —— 推送、tag、release 均已完成，只剩这一步。
2. **尾巴二（静默安装）根因仍未定**：`setup.exe /S` 退出 0 但零落盘；`/S /D=<目录>` 两次挂死到 150s 超时；手点图形向导能装。最可能是 `both` 模式的 `MULTIUSER_EXECUTIONLEVEL Highest` 在非交互环境等 UAC，未验证。**这台机器别再试静默安装。**
3. **另案（照旧）**：① 位置地标（外部方案 5.4，中文族名取不出拼音首字母、排序键 `name` ≠ 显示名，约 1.5~2 人日）；② 存量 189 处吞错清理；③ M1 真实 PR 接线；④ 期 2 / 期 3 spec 仍待人签。

## 约束（本卡）

- 禁止 `git push origin main`（公开仓必须走 `public` 分支）
- 公开仓黑名单：`AGENTS.md` / `DECISIONS.md` / `STATE.md` / `CHANGELOG-agent.md` / `CODEOWNERS` / `docs/agents/` / `docs/qa/` / `scripts/` / `.spec/` / `.workbuddy/` / `.github/workflows/agent-gates.yml`
- 不许改 `release.yml` 的校验逻辑去迁就版本号不一致；不许改 M6 selftest 用例去迁就脚本
- 五处版本号漏改任何一处 = 白跑一次流水线

## 上下文健康度

本卡工作已完成并全绿，未完成事务只有**提交 / 打 tag / 发 Release**和**尾巴二根因定位**。接手顺序：`AGENTS.md` → `DECISIONS.md` → 本文件 → `docs/agents/cards/2026-11-27-release-2-8-2.md`。
