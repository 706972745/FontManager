## Feature: 发版 2.8.4 —— 速览展开/收起动画（曲线 + 时长 + LEAD 相位）

- Problem: 用户 2026-11-28 反馈「速览界面的展开动画和收起动画在视觉上看起来并不是很流畅」。诊断定位到三处结构性原因：① `animateHeight` 用纯缓出 `1-(1-t)^3`（t=0 处导数 3，第一帧即吃掉 23% 行程），而仓库自己的原生形变（`window_morph.rs`）与设计令牌（`tokens.css` 的 `--ease-std`）用的都是 `cubic-bezier(0.4,0,0.2,1)` —— 同一套设计语言跑着两套曲线；② 时长 200ms 对 980 逻辑像素的行程太短，60fps 下峰值 225 逻辑 px/帧；③ LEAD 用「重映射」实现「延迟」变成了「压缩」，内容被塞进 155ms，峰值 264 px/帧（比窗口轨还高 17%）且前 45ms 画面完全静止，观感是「先停一下，再窜出去」。修复已在 `2026-11-28-quickbar-anim-easing` 卡落地（判级 fast，六门禁绿，用户 2026-11-28 18:38 真机验收通过），本 spec 只负责把它发出去。
- Success Metrics: 60fps 下单帧最大位移从 225.2/264.4 降到 153.7/155.4（窗口轨/内容轨）；第一帧位移从 225px 降到 8.2px；45ms 处「透明却吃鼠标」的空档从 523.8px 降到 76px；落点仍精确、圆角不变量（窗口高度 ≥ 内容高度）全程成立。
- Acceptance Criteria: [ ] 五处版本号一致为 `2.8.4`（`package.json` / `src-tauri/tauri.conf.json` / `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock` 的 `fontmanager` 条目 / `CHANGELOG.md` 有 `## [2.8.4]` 段）；[ ] `README.md` 中英两处版本徽章为 `2.8.4`；[ ] `cargo check --locked` 通过；[ ] 公开侧只含白名单文件（黑名单 grep 输出为空）；[ ] tag `v2.8.4` 推到公开仓且 `release.yml` 跑通、产出资产；[ ] 公开侧提交**不得**包含 `docs/agents/`、`scripts/`、`AGENTS.md` 等治理文件；[ ] **unhappy path**：若 `release.yml` 因版本号不一致失败，逐项核对五处后修数据，**不允许**改 `release.yml` 的校验逻辑去迁就
- Non-Goals: 不改动画实现（已在上一张卡收口，本卡只发版）；不改门禁脚本与判级规则；不加/不升级依赖；不把本地 `main` 上 workshop 方案 B 那批尚未公开的改动塞进公开仓；不改 `release.yml`；不动 `AGENTS.md`
- Constraints: 公开仓走 `public` 分支（`origin/main` 基线 + 白名单文件），**绝不** `git push origin main`；私有仓收全量；两仓 tag 各自指向自己那侧的提交（公开 tag 不得指向含治理文件的提交）
- Evidence: 五处版本号 grep 原始输出 + `cargo check --locked` 输出 + G1/G2/G3 原始输出 + M1/M2-M3/M6/M10/M11/M15 输出 + `check-spec.sh` EXIT 0 + 公开侧黑名单 grep（应无输出）+ `gh run list` 的 release 结论与资产清单
- 受影响文件：`package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `CHANGELOG.md`, `README.md`, `STATE.md`, `CHANGELOG-agent.md`, `src/lib/quickbarAnim.ts`, `src/lib/useQuickbarDock.ts`, `tests/quickbarAnim.test.ts`
- 过期时间：2026-12-28
- 人签：IIEOzo 2026-11-28
