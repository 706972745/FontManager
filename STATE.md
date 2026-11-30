# 当前任务状态

> 草稿纸：任务结束即覆盖清空，不累积。手册附录 F 格式。
> 最后更新：2026-11-30 22:50（v2.8.9 私有/公开仓上传 + GitHub Release 完成）

## 任务

用户要求上传 GitHub 私人仓库，完成后按文档上传公开库，并 release。已完成 v2.8.9 版本收口、私有仓推送、公开仓白名单同步、tag 与 GitHub Release。

## 现状

- 私有仓 `FontManager-Private/main`：`71ca3cd`；tag `v2.8.9` 已推送。
- 公开仓 `FontManager/main`：`a3a03e9`；tag `v2.8.9` 已推送。
- Release：<https://github.com/706972745/FontManager/releases/tag/v2.8.9>，5 个资产，工作流 success。
- 本机已下载 release setup 并覆盖安装，当前版本 2.8.9，健康检查正常。

## 已完成

| 项 | 状态 | 证据 |
|---|---|---|
| 版本 2.8.9 | ✅ | 五处版本 + CHANGELOG + README 两徽章 |
| 私有仓上传 | ✅ | `f7b7db1..71ca3cd`，tag `v2.8.9` |
| 公开仓上传 | ✅ | `0da8359..a3a03e9 public→main`，黑名单 grep 空 |
| CI | ✅ | run `46436956910` success |
| Release workflow | ✅ | run `46436967939` success |
| Release assets | ✅ | setup 9,878,917 B；MSI + 2 runtime zip + meta，共 5 |
| 发布包安装 | ✅ | FileVersion/ProductVersion=2.8.9；health version=2.8.9 |

## 已做决策

1. 版本号定为 **2.8.9**（v2.8.8 已存在于公开 release）。
2. 公开分支只从 `origin/main` 复制白名单 delta，不把私有 main 的历史分歧整体覆盖公开。
3. 不改 `release.yml` 校验；未签名发布按现有策略执行（SignPath skipped 预期）。

## 待办

1. 用户可在 release 页下载 2.8.9，按 QA 报告复测速览收起/字体预览/API 分页。
2. 下一批优化按文档继续：A8 需 profiling、A9 路径键、V3 CSS 拆分；A1/A2 Profiler 百分比可补。
3. 后续发版沿用：私有 main + public 白名单提交 + tag + release workflow；不要 `git push origin main`。

## 上下文健康度

上传/发版闭环完整：版本→门禁→私有 push→公开白名单→CI/Release→资产 digest→下载/安装/health。无凭据入库；公开仓无治理文件。
