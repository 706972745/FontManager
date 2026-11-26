# 规则：往 GitHub 上传什么（公开仓 / 私有备份仓）

> 版本：R-1.0（2026-11-27）｜适用：本项目任何一次 `git push`，无论谁推（人 / Agent / 同事）
> 一句话：**两个仓，一套源码。** 公开仓只放「能构建 + 能看懂」的东西；私有仓放全部，用来换机器后接着做。

## 1. 两个仓

| 仓 | 可见性 | 放什么 | 不放什么 |
|---|---|---|---|
| `706972745/FontManager` | **公开** | 源码、构建配置、测试、`README` / `CHANGELOG` / `LICENSE` / `CONTRIBUTING` / `CODE_SIGNING_POLICY`、`docs/` 三份说明、`mcp/`、README 用截图 | 治理体系（§3 黑名单）、本机绝对路径、凭据、内部交接材料 |
| `706972745/FontManager-Private` | **私有** | 公开仓的全部 **+** 治理体系（`AGENTS.md` / `DECISIONS.md` / `STATE.md` / `CHANGELOG-agent.md` / `CODEOWNERS` / `docs/agents/` / `docs/qa/` / `scripts/` / `.spec/` / `agent-gates.yml`） | `.workbuddy/`、构建产物、`node_modules/`（走 `.gitignore`） |

**为什么要分**：治理体系回答的是「怎么开发」（红线、门禁、判级、任务卡），不是「产品是什么」。它含本机路径与内部协作细节，且对使用者无意义；但它**必须跟着仓库走**——只留在某台机器上，换机器/重新 clone 后 AI 会话就读不到规则，等于治理体系不存在。

## 2. 公开仓允许的内容（白名单）

**说明类**：`README.md`、`CHANGELOG.md`、`CONTRIBUTING.md`、`LICENSE`、`CODE_SIGNING_POLICY.md`、
`docs/PLUGINS.md`、`docs/TRANSLATING.md`、`docs/多软件共用插件库.md`、`mcp/README.md`

**构建必需**：`package.json`、`pnpm-lock.yaml`、`index.html`、`vite.config.ts`、`tsconfig.json`、`tsconfig.node.json`、
`check-locales.mjs`、`src/`、`src-tauri/`、`tests/`、`tools/`、`public/`、根目录 `*.html`（Tauri 窗口）、
根目录 `*.png`（README 截图）、`.gitignore`、`.npmrc`、
`.github/workflows/ci.yml`、`.github/workflows/release.yml`

## 3. 公开仓禁止的内容（黑名单）

```
AGENTS.md  DECISIONS.md  STATE.md  CHANGELOG-agent.md  CODEOWNERS
docs/agents/  docs/qa/  scripts/  .spec/  .workbuddy/
.github/workflows/agent-gates.yml
```

理由逐条：前五个是「开发规则与项目记忆」；`docs/agents/`、`docs/qa/`、`scripts/`、`.spec/` 是过程与门禁产物；
`agent-gates.yml` 是治理专用 CI（跑了只会红，因为 spec 未人签）；`.workbuddy/` 是本机会话日志。

## 4. 分支与推送流程（唯一正确姿势）

| 分支（本地） | 内容 | 推到哪 | 命令 |
|---|---|---|---|
| `main` | 全量：源码 + 治理体系 | **只推私有仓** | `git push private main --tags` |
| `public` | 以 `origin/main` 为基线 + 可公开的提交 | 公开仓 `main` | `git push origin public:main` |

- **绝不** `git push origin main` —— 那会把治理文件推上公开仓（本地 `main` 含全量）。
- 新开一个可公开的提交：`git switch public`（它已经在 `origin/main` 上）→ 改 → 提交 → 推。
  公开侧的提交要回流到 `main`：`git switch main && git cherry-pick <public 的提交>`。
- 发版：`git tag -a vX.Y.Z -m "…"` → `git push origin vX.Y.Z`（`release.yml` 由 `v*` tag 触发）。

## 5. 上传前检查（照抄执行，输出必须为空）

```bash
git switch public
git log --oneline origin/main..public          # 这次都要发什么
git diff --name-only origin/main..public | grep -E '^(AGENTS\.md|DECISIONS\.md|STATE\.md|CHANGELOG-agent\.md|CODEOWNERS|docs/agents/|docs/qa/|scripts/|\.spec/|\.workbuddy/|\.github/workflows/agent-gates\.yml)'
```

第二条**有输出就停下**：说明有治理文件混进公开侧，先把它们从提交里摘出去，别推。

## 6. 发版前的版本号硬校验

`release.yml` 会硬校验，不一致直接让流水线失败：

1. `package.json` 的 `version`
2. `src-tauri/tauri.conf.json` 的 `version`
3. `src-tauri/Cargo.toml` 里 `[package]` 的 `version`
4. `src-tauri/Cargo.lock` 里 `name = "fontmanager"` 那一条的 `version`
5. `CHANGELOG.md` 必须有 `## [X.Y.Z]` 段落
6. tag 名 = `vX.Y.Z`

改完 1–4 后跑一次 `cargo check --locked`（不一致会直接报 lock 过期）。**五处版本号漏改任何一处 = 白跑一次 8 分钟流水线。**

## 7. 私有仓同步时机

- 每次收工前、换机器前、重装系统前；
- `.workbuddy/`（本机会话日志）**不随仓备份**；真要带走就手工拷目录；
- 私有仓也要 `--tags`，否则新机器上没有版本号锚点。

## 8. 已知坑（都踩过）

1. **细粒度 PAT 是按仓库授权的**：新建私有仓后，必须去 token 的 *Repository access* 把它加进去（并确认 *Contents: Read and write*），否则 `git push` 报 `403 / Write access to repository not granted`。
2. **本机 `curl` 走 Windows schannel**：调 GitHub API 必须加 `--ssl-no-revoke`，否则报 `CRYPT_E_NO_REVOCATION_CHECK (0x80092012)`。`git push` 不受影响。
3. **公开仓 `main` 有「必须走 PR」的保护规则**：管理员直推会打印 `Bypassed rule violations for refs/heads/main`，推送仍成功，属预期。
4. **切到 `public` 分支时治理文件会从工作区消失**（它们在 `main` 上跟踪、`public` 上没有）——不是丢失，`git switch main` 就回来。
5. **`scripts/*-selftest.sh` 是 bash 脚本**，用 `bash` 跑；用 `node` 跑会 `ERR_UNKNOWN_FILE_EXTENSION`。
