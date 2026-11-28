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
6. **`~/.gitconfig` 里给 github.com 单独配过凭据助手**：曾有一条指向 `…\env\gh\bin\gh.exe`（该目录不存在）的 per-host helper，表现是 API 报 `401 Bad credentials`、git 报 `could not read Username`——**不是 token 坏了，是凭据链被指到空路径**。排查命令：
   `git config --list --show-origin | grep -i credential`；修法：`git config --global --unset-all "credential.https://github.com.helper"`（回落系统默认 `manager`）。
7. **OAuth 令牌缺 `workflow` scope 时，只要上游改过 `.github/workflows`，fork 就永远无法被程序同步**：`merge-upstream` 与 `PATCH ref {force:true}` 都会被 GitHub 判 422（实测上游 6 个 workflow 文件、fork 4 个即触发，2026-11-28）。**所以别再用「对齐 fork」的思路修上传冲突**——这是权限与产品选择的硬约束（`src-tauri/src/workshop.rs` 的 `GITHUB_SCOPE = "public_repo"` 是当年明确否掉 `workflow` scope 的决议），不是实现 bug。正确方向见 `docs/agents/cards/2026-11-28-workshop-upload-conflict-and-refresh.md` §4.1 方案 A：同步不上就**停手上传**（不建 blob / 分支 / PR），把「点一次 Sync fork」交回浏览器，并把「PR 必冲突」变成可判定的 `mergeable_state`；终极解是让 fork 完全不参与合并（registry 侧按当前 main 重建目录，方案 B）。
8. **面板类的时间显示必须统一单位**：`src/workshop/App.tsx` 的 `ago()` 吃的是**秒**（在线页老口径：`Math.floor(Date.now()/1000) - t`），而调用点一直传 `Date.now()` 的**毫秒** → 差值恒为负 → `Math.max(0, …)` 恒 0 → 界面**永远**写「刚刚更新」。这条 bug 让「清单陈旧」长期不可见（数据 78 分钟旧、界面写刚刚，2026-11-28 取证）。**口径：改调用点换单位（`ago(manifestSeconds(generatedAt, fetchedAt))`），不改 `ago()` 函数体** —— 理由不是懒，而是 `tests/workshopFreshness.test.ts:104` 对函数体那行 `if (secs < 45) return panelT(locale, "updatedJustNow")` 有逐字断言，改它等于把防线改掉。另外「更新于」该显示**数据自身的生成时间**（清单的 `generatedAt`），不是本机拉取时间 —— 后者永远是「刚刚」，等于给陈旧数据打掩护。

## 9. 凭据与权限最小化（每次用完就收口）

**推荐形态：细粒度 PAT，而不是经典 PAT。** 经典 PAT 的 `repo` scope = **名下所有仓库的读写全权**（含其它私有仓），面太大。

| 用途 | 需要的权限 | 何时加 |
|---|---|---|
| `git push` / `git clone` 两个仓 | 细粒度：Repository access 只选 `FontManager` + `FontManager-Private`，**Contents = Read and write** | 常驻 |
| 触发/读取 `agent-gates.yml` 等流水线 | **Actions = Read and write** | 需要时临时加，用完删 |
| 改 `.github/workflows/*` 本身 | **Workflows = Read and write** | 同上 |
| gist | —— | **永远不需要**（踩过的坑：早期 token 带 `gist` 纯属多余） |

**用完收口三件事**（缺一件都等于没关）：

```bash
# ① GitHub 上删掉本次用的 token（经典 PAT 直接 Delete；细粒度点 Delete）
# ② 清本机凭据管理器里的残留
printf 'protocol=https\nhost=github.com\n\n' | git credential reject
# ③ 复查：应取不到密码（长度 0），说明本机已无凭据
printf 'protocol=https\nhost=github.com\n\n' | git credential fill 2>/dev/null | sed -n 's/^password=//p' | wc -c
```

**判断「这个 scope 该不该留」的唯一标准**：如果过去 30 天没有一条命令用到它，就删。留着的每一个 scope 都是「这条 token 一旦泄漏，攻击者能做的事」。
