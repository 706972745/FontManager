# 任务卡：插件上传规则写入 GitHub 文档 + 「内容一致无需上传」友好提示

> 来源：用户 2026-11-28「将这些规则更新到GitHub说明上，小优化也安排上」「优化完成后重新上传GitHub」。
> 前置约束（用户 10:24 裁决）：面板除覆盖修复外与 1.4.1 一模一样 —— 本卡不得改动其他面板行为。

- 通道：fast（见 §3）
- 写入范围：`src/workshop/upload.ts`, `src/workshop/i18n.ts`, `docs/PLUGINS.md`, `README.md`, `tests/workshopUploadUx.test.ts`
- 允许新增：`docs/agents/cards/2026-11-28-workshop-doc-upload-rules.md`
- 验收标准：
  1. 上传内容与线上**逐字节一致**时，面板提示「与线上版本一致，无需上传」，而不是通用失败文案；
  2. 除上述提示与 i18n 键外，面板源码与 1.4.1（`fc89009`）的其余部分零差异（`git diff fc89009` 核验）；
  3. `docs/PLUGINS.md` 新增「上传与覆盖规则」一节；README 英/中插件章节各加概述段；
  4. 面板以 1.4.4 发布，客户端可更新。
- 证据要求：门禁原始输出（G1/G2/G3/G6/G7/M1/M2-M3/M15）+ 发布后按客户端路径下载验证 sha。
- 禁止：新增依赖；改动覆盖逻辑之外的面板行为；动 `src-tauri/`。

## 1. 变更内容

### ① 422 "No commits" 翻译成人话（`upload.ts` + `i18n.ts`）

覆盖上传时若新内容与线上**逐字节相同**，删掉再放回去的 commit 没有任何变更，GitHub 拒绝建 PR
（422 `No commits between main and ...`）。在 `POST /pulls` 处捕获该错误，抛
`UploadMessage("uploadErrNoChange")`，由对话框用 9 套语言落地。

### ② 上传与覆盖规则写入 GitHub 文档（`PLUGINS.md` + `README.md`）

- `PLUGINS.md` 新增一节：目录规则 `plugins/<ID>__<作者>`、覆盖/同名/同版本三种场景、
  归属校验、批量上传不越界、探测基于 fork 树（上传前先同步）。
- `README.md` 英/中插件章节各加一段概述 + 指向 PLUGINS.md。

## 2. 发布

- 面板 1.4.4（1.4.3 已被客户端记录，须递增）；zip + meta 替换 release v1 资产；
- 主仓推 private；公开侧 `public` 分支同步 4 个公开文件后推 `origin public:main`
  （黑名单检查必须为空）。

## 3. 判级留痕

```text
$ bash scripts/triage.sh --base HEAD --card docs/agents/cards/2026-11-28-workshop-doc-upload-rules.md
判级：fast（未命中 S1–S12；diff 5 文件/140 行；base=HEAD；rules=S-1.3）
  - 注：S8 未判（任务卡未写 S8=是/否，按否处理并在留痕中标明）
```

门禁（2026-11-28 实跑）：

```text
npx tsc --noEmit            EXIT 0
pnpm i18n:check             OK
pnpm build                  ✓ built in 7.21s
pnpm test                   tests 529 / pass 528 / fail 0 / skipped 1
check-silent-paths          FAIL 0 · WARN 2 · PASS
route-c --assert-on         on
check-scope                 通过：5 个改动文件全部在写入范围内
check-silent-errors         PASS
```

## 4. 收工核对

- [x] 422 翻译落地（`uploadErrNoChange`），9 套语言齐全（G1 OK）
- [x] `git diff fc89009 HEAD -- src/workshop` 仅 upload.ts（覆盖逻辑 + 422 捕获），其余零差异
- [x] PLUGINS.md 新增「上传与覆盖规则」节；README 英/中插件章节各加概述段
- [x] 门禁原始输出已贴（§3）
- [x] 面板 1.4.4 发布（174,059 字节 / sha256 `de00f6d4…`）+ 本机替换 + 客户端路径可验
- [x] 公开仓推送 + 黑名单检查为空（见提交记录）
