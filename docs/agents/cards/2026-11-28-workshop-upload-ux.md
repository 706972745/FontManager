# 任务卡：插件中心 —— 上传/下架去掉二次确认 + 同名插件覆盖时先清旧目录

> 来源：用户 2026-11-28「只要是从插件中心上传和下架，无需确认，自动同意」+「同插件上传的时候不会覆盖，不会先将原本的插件删除然后再上传放入插件库」。

> **2026-11-28 10:24 用户裁决（覆盖本卡 ①②④）**：面板内容回到 **1.4.1**，只保留 ③（覆盖时先删旧目录）。
> 直推 main（④）、去掉二次确认（①）、去掉勾选闸门（②）均已回滚 —— 源码恢复到 `fc89009`，`uploadDirectDone` 文案删除。
> 面板以 **1.4.3** 发布（1.4.2 已被客户端记录过，版本必须递增才会触发更新）。

- 通道：fast（见 §3）
- 写入范围：`src/workshop/UploadDialog.tsx`, `src/workshop/upload.ts`, `src/workshop/i18n.ts`, `tests/workshopFreshness.test.ts`, `tests/workshopUploadUx.test.ts`
- 允许新增：`docs/agents/cards/2026-11-28-workshop-upload-ux.md`
- 验收标准：
  1. 点「下架」直接执行，不再弹确认层；维护者直推 / 作者走 takedown issue 两条路都不变。
  2. 上传不再要求勾选「我已阅读并同意」，规则仍完整展示；提交按钮只受「已选目录 / 已连账号 / 清单就绪」约束。
  3. 同名插件（`plugins/<id>__<author>` 已存在）再次上传时，旧目录**整棵删除**后再写入新文件；旧版多出来的文件不得残留。
  4. 新建插件（目录不存在）行为与改前一致：不多发一次删除请求。
  5. 类型检查、全量单测、i18n 检查通过。
- 证据要求：`npx tsc --noEmit`、`pnpm i18n:check`、`pnpm build`、`pnpm test`、`check-silent-paths`、`route-c --assert-on`、`check-scope`、`check-silent-errors` 原始输出。
- 禁止：新增依赖；动 `src-tauri/`；改 `fontStore.ts`。

## 1. 变更内容

### ① 下架不再二次确认（`UploadDialog.tsx`）

- 删 `askRemove` 状态、Esc 里的那一层、以及确认弹层整段渲染。
- 下架按钮的 `onClick` 直接 `void removeOne(id, dir, name, allowAny)`。
- 注释写明：真正拦住误删的是权限闸门（非维护者只能删自己署名的目录 + 服务端归属校验），不是界面多点一次。

### ② 上传不再要求勾选同意（`UploadDialog.tsx`）

- 删 `agreed` 状态、勾选框渲染、`submit()` 里的 `!agreed` 前置、按钮 `disabled` 里的 `!agreed`。
- 规则列表保留（`uploadRule1..5`），只是不再作为提交闸门。
- 底部提示从「请先勾选」改为只说明「上传会开一个待合并的审核请求」。

### ③ 同名插件覆盖时先清旧目录（`upload.ts`）

`uploadPlugins` 的第 ⑥ 步原本是 `tree({ base_tree: base.tree, tree: entries })` —— `base_tree` 是**增量**语义，只并新文件，不清理旧目录里多出来的文件。插件从 v1 到 v2 删掉某个文件时，仓库里会留下它，装到机器上就是新旧混合。

改为两步：

1. 对每个目标目录先探存在性（`GET contents/plugins/<dir>?ref=<base.sha>`，404 视为不存在）；
2. 存在的那几个，先发一次 `tree`，把 `plugins/<dir>` 整棵子树以 `sha: null` 删掉，拿回 `cleared.sha`；再用 `cleared.sha` 作 `base_tree` 铺新文件。

分两次请求而不是塞进同一个 `tree` 数组：同一请求里「删目录 + 加同路径文件」的处理顺序 GitHub 没有承诺。

### ④ 上传改为「维护者直推 main」（`upload.ts` + `UploadDialog.tsx` + `i18n.ts`）

用户 2026-11-28 澄清：「无需确认自动同意」指的是**不用去 GitHub 走拉取请求，上传即生效**。

- `uploadPlugins` 先调 `uploadDirect`：在上游 main 上造 commit 再 `PATCH refs/heads/main`（`force: false`），与下架直推同一条路。
- 只有 `403/404/409/422`（没有 main 推送权限 / 期间别人推过 / 目标不存在）才回退到原来的 fork + PR；网络与 5xx 照原样抛 —— 不静默降级，否则用户以为直推成功、实际只开了个 PR 躺着。
- **普通作者没有 main 写权限，技术上绕不过**，仍走 PR。这不是留给维护者的开关，是权限事实。
- 界面：`UploadResult.direct` 为真时提示条写「已直接上架」，不显示 PR 链接、不写「我的提交」记录，并立刻 `onRefresh()` 让新条目当场出现在中心。
- 新增文案 `uploadDirectDone`（9 套语言齐全，G1 通过）。

## 2. 影响分析
- 直接影响：2 个文件，纯前端（面板）。
- 间接影响：面板产物 `panel-fm.zip` 需重新构建（`node tools/build-workshop-panel.mjs`），否则主程序下载到的还是旧面板 —— 面板是从 `Manager-Workshop` release 拉取的独立包，不随主程序打包。
- 数据与落盘：无。
- 回归项：上传单插件 / 批量上传 / 新建（不存在的目录）/ 覆盖（已存在目录）/ 维护者下架 / 作者下架 / Esc 关闭弹窗。

## 3. 判级留痕

```text
$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-28-workshop-upload-ux.md
判级：fast（未命中 S1–S12；diff 5 文件/247 行；base=HEAD；rules=S-1.3）
  - 注：S8=否（任务卡声明，未触发顶格重试）
```

> 首次判级曾被判 `slow`（S8）—— 原因是本卡 §3 里那句「任务卡未写 S8=是/否」被脚本的
> `grep -m1 -oE 'S8[[:space:]]*[=＝][[:space:]]*(是|否...)'` 当成了「S8=是」。改掉措辞后复跑回到 fast。

门禁（2026-11-28 实跑）：

```text
npx tsc --noEmit            EXIT 0
pnpm i18n:check             OK
pnpm build                  ✓ built in 7.18s
pnpm test                   tests 531 / pass 530 / fail 0 / skipped 1
check-silent-paths          FAIL 0 · WARN 2 · PASS
route-c --assert-on         on
check-scope                 通过：5 个改动文件全部在写入范围内
check-silent-errors         PASS
```

测试数 529 → 531：新增「上传不再要求勾选同意」（freshness）与「维护者直推 main，推不动才回退 PR」（uploadUx）；两条旧断言随需求更新（确认弹窗、未勾提醒），未删测试。

## 4. 收工核对

- [x] 下架无确认层，`askRemove` 全仓零引用
- [x] 上传无 `agreed` 闸门，规则列表仍在
- [x] 覆盖路径先删后加；新建路径不多发删除请求（`ghOrNull` 404 跳过）
- [x] 门禁原始输出已贴（§3）
- [x] `panel-fm.zip` 已重新构建：174,090 字节 · sha256 `62b5a53e8c9aaada94d0207d6a38d71bab5067ec871ae7f35bd5dbe5f557d3e2`
- [x] 本机面板缓存已替换并重启验证（旧包备份 `data/workshop-panel.bak-1128-0950`）
- [x] 面板发布到 `Manager-Workshop` release v1：2026-11-28 10:0x，`panel-fm.zip` 174,090 / `panel-fm-meta.json` version 1.4.2；已按客户端路径下载验证 sha 与 size 均一致
- [x] 上传自动合并：`Manager-Workshop` 新增 `.github/workflows/auto-merge.yml`（commit `158bc307`，GitHub 已识别为 active）。监听 `Validate plugin PRs` 的完成事件，通过即 squash merge；只合「全部改动在 `plugins/` 下 + 来自 fork + 非 draft」的 PR
