## Feature: 发版 2.8.6 —— 速览展开/收起动画「不再每帧改窗口尺寸」（裁切框动画）+ 修掉展开闪一下

- Problem: 用户 2026-11-28 20:4x 反馈速览动画「一卡一卡，过程越快越好」。2.8.4（换曲线）与 2.8.5（首帧起表）两轮都只改了「这一帧怎么算」，没改「这一帧要付多少代价」。动画期间每帧发一次 `setSize` 到宿主线程、让 WebView2 重建呈现目标并整页重新合成；用户机器是 2560×1600@165Hz，每帧预算只有 6.1ms，这一下必然超支，帧被拉长且间隔不均匀 —— 曲线怎么调都治不好。此外 2.8.5 装好后用户又报「刚展开会闪一下：全部展开 → 又收起 → 又展开」，根因是 React 在收起态把 `height` 写进过 `.qb-frame` 的行内样式，展开时那次提交把它清空、外壳回落到满高窗口。两处修复均已在 `2026-11-28-quickbar-dock-clip-anim` 卡收口（判级 fast，5 文件/301 行，QA 独立复核「通过」），本 spec 只负责把它们发出去。
- Success Metrics: 动画期间每帧窗口 IPC 次数 = 0（改前每帧 1 次）；单次展开/收起墙钟 325ms → 180ms（本机约 30 帧，改前约 19 帧）；展开起点 0px；动画期间 `.qb-frame` 行内高度恒有值（不会出现空值那一帧）；落点精确（`t=1` 那帧写终态）；圆角不变量（窗口高度 ≥ 内容高度）结构上恒成立；收起节奏不变（满高 → 34px 提示条 → 约 1s → 细线）。
- Acceptance Criteria: [ ] 五处版本号一致为 `2.8.6`（`package.json` / `src-tauri/tauri.conf.json` / `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock` 的 `fontmanager` 条目 / `CHANGELOG.md` 有 `## [2.8.6]` 段）；[ ] `README.md` 中英两处版本徽章为 `2.8.6`，且中英两处「What's new / 最近更新」首条为 2.8.6；[ ] `cargo check --locked --all-targets` 与 `cargo test --lib` 通过；[ ] 公开侧只含白名单文件（黑名单 grep 输出为空）；[ ] tag `v2.8.6` 推到公开仓且 `release.yml` 跑通、产出 5 个资产；[ ] 公开侧提交**不得**包含 `docs/agents/`、`scripts/`、`AGENTS.md` 等治理文件，公开 tag 不得指向含治理文件的提交；[ ] **unhappy path**：若 `release.yml` 因版本号不一致失败，逐项核对五处后修数据，**不允许**改 `release.yml` 的校验逻辑去迁就
- Non-Goals: 不改动画实现（裁切框方案已定稿并真机验收）；不改 `HINT_HOLD_MS`（用户明确要求收起节奏保持「先收到提示栏、等 1 秒再收起」）；不改门禁脚本与判级规则；不加/不升级依赖；不把本地 `main` 上 workshop 方案 B 那批尚未公开的改动塞进公开仓；不改 `release.yml`；不动 `AGENTS.md`
- Constraints: 公开仓走 `public` 分支（`origin/main` 基线 + 白名单文件），**绝不** `git push origin main`；私有仓收全量；两仓 tag 各自指向自己那侧的提交（公开 tag 不得指向含治理文件的提交）
- Evidence: 五处版本号 grep 原始输出 + G1/G2/G3 原始输出 + G4/G5 原始输出 + G6/G7 原始输出 + M1/M2-M3/M6/M10/M11/M15 输出 + `check-spec.sh` EXIT 0 + 公开侧黑名单 grep（应无输出）+ release 流水线结论与资产清单
- 受影响文件：`package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `CHANGELOG.md`, `README.md`, `STATE.md`, `CHANGELOG-agent.md`, `docs/agents/cards/2026-11-28-release-2-8-6.md`, `.spec/release-2-8-6/spec.md`
- 过期时间：2026-12-28
- 人签：IIEOzo 2026-11-28
