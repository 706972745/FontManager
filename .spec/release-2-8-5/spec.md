## Feature: 发版 2.8.5 —— 速览展开「起步跳一截」修复（惰性起表）

- Problem: 用户 2026-11-28 19:19 反馈 2.8.4 装好后「还是会卡一下」。经逐段确认，卡点在**展开起步那一下**：`expand()` 在进入动画前还要 `await win.scaleFactor()`（一次 IPC）并 `setContentHeight(满高)`（一次 React 提交，把面板 + 虚拟列表挂进 12px / 34px 的窗口），而 `animateHeight` 用的是**调用时刻**起表，第一帧 rAF 晚到 30~50ms，于是第一眼看到的面板进度已是 t≈0.12、按 325ms 算出已长出去约 29px —— 观感「按下去 → 停一下 → 已经出来一小截」。上一张卡把曲线换成 standard 已把该处位移从 33% 压到 3%，但根因（起表时刻）未动。修复已在 `2026-11-28-quickbar-expand-start` 卡落地（判级 fast，G2/G3/M1/M2-M3/M6 绿，本机安装验证通过），本 spec 只负责把它发出去。
- Success Metrics: 展开第一帧的动画进度恒为 0（面板第一眼仍是 `fromH`，位移 0px，改前约 29px）；总时长仍 325ms、落点仍精确（`t=1` 那帧写终态）；单帧峰值维持 153.7 / 155.4 逻辑 px（不因起表改动回退）；圆角不变量（窗口高度 ≥ 内容高度）全程成立。
- Acceptance Criteria: [ ] 五处版本号一致为 `2.8.5`（`package.json` / `src-tauri/tauri.conf.json` / `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock` 的 `fontmanager` 条目 / `CHANGELOG.md` 有 `## [2.8.5]` 段）；[ ] `README.md` 中英两处版本徽章为 `2.8.5`；[ ] `cargo check --locked --all-targets` 与 `cargo test --lib` 通过；[ ] 公开侧只含白名单文件（黑名单 grep 输出为空）；[ ] tag `v2.8.5` 推到公开仓且 `release.yml` 跑通、产出 5 个资产；[ ] 公开侧提交**不得**包含 `docs/agents/`、`scripts/`、`AGENTS.md` 等治理文件，公开 tag 不得指向含治理文件的提交；[ ] **unhappy path**：若 `release.yml` 因版本号不一致失败，逐项核对五处后修数据，**不允许**改 `release.yml` 的校验逻辑去迁就
- Non-Goals: 不改动画实现（曲线/时长/LEAD 已定稿，本次只发惰性起表那一处）；不改门禁脚本与判级规则；不加/不升级依赖；不把本地 `main` 上 workshop 方案 B 那批尚未公开的改动塞进公开仓；不改 `release.yml`；不动 `AGENTS.md`
- Constraints: 公开仓走 `public` 分支（`origin/main` 基线 + 白名单文件），**绝不** `git push origin main`；私有仓收全量；两仓 tag 各自指向自己那侧的提交（公开 tag 不得指向含治理文件的提交）
- Evidence: 五处版本号 grep 原始输出 + G1/G2/G3 原始输出 + G4/G5 原始输出 + G6/G7 原始输出 + M1/M2-M3/M6/M10/M11/M15 输出 + `check-spec.sh` EXIT 0 + 公开侧黑名单 grep（应无输出）+ release 流水线结论与资产清单
- 受影响文件：`package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `CHANGELOG.md`, `README.md`, `STATE.md`, `CHANGELOG-agent.md`, `docs/agents/cards/2026-11-28-release-2-8-5.md`, `.spec/release-2-8-5/spec.md`
- 过期时间：2026-12-28
- 人签：IIEOzo 2026-11-28
