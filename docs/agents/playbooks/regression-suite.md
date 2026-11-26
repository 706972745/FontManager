# 各模块回归清单（regression-suite）

> 手册 1.1 要求：**每项必须挂 CI job 或测试选择器，挂不上 = 无效项**。
> 现状：前端 65 个测试文件已按模块分组（下表，2026-11-26 实测 `ls tests/*.test.ts | wc -l` = 65），
> 全量套件由 `package.json` 的 `test` 脚本执行 = `node --test "tests/**/*.test.ts"`；
> CI 侧由 `.github/workflows/ci.yml` 的「前端单测」步骤执行同一命令。
> **本文件当前的诚实状态**：分组已落地，但"逐项挂 CI job / 选择器"仅完成全量套件一级，模块级选择器仍为「待逐项挂 CI」。

## 用法

1. 影响分析（`impact-analysis.md`）里每个回归项，必须能从下表**指名到文件**，并给出可复制执行的选择器。
2. 选择器一律用相对仓库根的路径，Git Bash / ubuntu 通用。
3. 挂不上执行者的项，直接删掉——留着等于假兜底。

## 选择器模板

```bash
# 单个文件
node --test tests/bootBoundary.test.ts
# 一个模块（本节各表的分组）
node --test tests/quickbarAnim.test.ts tests/dockHint.test.ts tests/hintTiming.test.ts
# 全量（回归兜底，也是 G3 门禁本体）
node --test "tests/**/*.test.ts"
```

---

## 模块 1 · 启动链与渲染兜底（boot）

对应承重墙：**LB-01**（启动兜底 / 渲染守卫链）、**LB-10**（启动页收工信号 + 超时兜底）。
业务规则：`docs/agents/rules/render-guard.md`。

| 测试文件 | 保护什么 | CI 挂载 |
|---|---|---|
| `bootBoundary.test.ts` | 根组件必须被兜底组件包住；兜底必须结束启动页 + 写日志；window 级兜底只记日志 | 全量套件（待逐项挂 CI） |
| `fullScanWiring.test.ts` | 全量扫描的接线与触发时序 | 全量套件（待逐项挂 CI） |

## 模块 2 · 速览与窗口交互（quickbar）

对应承重墙：**LB-02**（速览状态机 + 全局并发闸）、**LB-08**（窗口圆角与原生对齐链）。
注意：LB-02/LB-08 的核心不变量**没有独立单测**，改动一律 slow lane + 三问，本表只覆盖其外圈交互。

| 测试文件 | 保护什么 | CI 挂载 |
|---|---|---|
| `quickbarAnim.test.ts` | 速览进入/退出的动效编排与时长令牌 | 全量套件（待逐项挂 CI） |
| `dockHint.test.ts` | 贴顶提示条的显隐与文案 | 全量套件（待逐项挂 CI） |
| `hintTiming.test.ts` | 提示条的计时与丢事件自愈 | 全量套件（待逐项挂 CI） |
| `momentumScroll.test.ts` | 惯性滚动参数与边界 | 全量套件（待逐项挂 CI） |
| `dragSnap.test.ts` | 拖拽吸附判定 | 全量套件（待逐项挂 CI） |
| `previewWheel.test.ts` | 预览区滚轮行为 | 全量套件（待逐项挂 CI） |
| `prefetchWindow.test.ts` | 预览预取窗口的取数范围 | 全量套件（待逐项挂 CI） |
| `popoverOutside.test.ts` | 浮层点外关闭 | 全量套件（待逐项挂 CI） |
| `toasterPlacement.test.ts` | Toast 定位避让 | 全量套件（待逐项挂 CI） |

## 模块 3 · 状态机与持久化（store）

对应承重墙：**LB-02**（部分）、**LB-03**（state.json 损坏恢复链 + 数据根）。
注意：`src/state/fontStore.ts`、`src-tauri/src/store.rs` 的核心链路**没有对应前端单测**，改动走 slow lane。

| 测试文件 | 保护什么 | CI 挂载 |
|---|---|---|
| `fontNames.test.ts` | 字体名的展示/归一化口径 | 全量套件（待逐项挂 CI） |
| `familyState.test.ts` | 族状态机 | 全量套件（待逐项挂 CI） |
| `familyClassification.test.ts` | 族分类判定 | 全量套件（待逐项挂 CI） |
| `familyMembership.test.ts` | 成员归属判定 | 全量套件（待逐项挂 CI） |
| `familySearch.test.ts` | 检索键与排序口径（对应 LB-09 的"检索键算一次"约束前端侧） | 全量套件（待逐项挂 CI） |
| `collectionScope.test.ts` | 集合作用域（per-library 存储） | 全量套件（待逐项挂 CI） |
| `autoTagPersistence.test.ts` | 自动标签的持久化 | 全量套件（待逐项挂 CI） |
| `derivedTags.test.ts` | 派生标签规则 | 全量套件（待逐项挂 CI） |
| `tagExpiry.test.ts` | 标签过期判定 | 全量套件（待逐项挂 CI） |
| `tagIconRule.test.ts` | 标签图标选取规则 | 全量套件（待逐项挂 CI） |
| `tagLabels.test.ts` | 标签文案 | 全量套件（待逐项挂 CI） |
| `seedOverrides.test.ts` | 种子数据的覆盖语义 | 全量套件（待逐项挂 CI） |
| `themePref.test.ts` | 主题偏好的读写 | 全量套件（待逐项挂 CI） |
| `boundedMap.test.ts` | 有界缓存的淘汰行为（LB-09 的"不整快照 clone"同一类内存纪律） | 全量套件（待逐项挂 CI） |

## 模块 4 · 字体解析与库数据（parser / library）

对应承重墙：**LB-04**（name 表多编码解析）、**LB-09**（字体内存快照）。

| 测试文件 | 保护什么 | CI 挂载 |
|---|---|---|
| `faceName.test.ts` | face 名解析口径 | 全量套件（待逐项挂 CI） |
| `faceContainers.test.ts` | 容器/集合内的 face 归组 | 全量套件（待逐项挂 CI） |
| `faceLru.test.ts` | face 注册表 LRU 行为 | 全量套件（待逐项挂 CI） |
| `os2Class.test.ts` | OS/2 分类字段解析 | 全量套件（待逐项挂 CI） |
| `license.test.ts` | 授权信息解析 | 全量套件（待逐项挂 CI） |
| `familyCopyright.test.ts` | 版权信息归族 | 全量套件（待逐项挂 CI） |
| `listChars.test.ts` | 字符覆盖列举 | 全量套件（待逐项挂 CI） |
| `libraryData.test.ts` | 库数据与文件种类判定 | 全量套件（待逐项挂 CI） |
| `installDir.test.ts` | 安装目录判定（数据根不可变口径的前端侧） | 全量套件（待逐项挂 CI） |
| `applyPlan.test.ts` | 启停/安装计划生成 | 全量套件（待逐项挂 CI） |
| `applyWithoutPostScriptName.test.ts` | 无 PostScript 名时的套字回退 | 全量套件（待逐项挂 CI） |
| `trashBatch.test.ts` | 批量进回收站的边界 | 全量套件（待逐项挂 CI） |
| `containerRemove.test.ts` | 容器移除的边界 | 全量套件（待逐项挂 CI） |
| `copyNameContract.test.ts` | 复制名的字段契约 | 全量套件（待逐项挂 CI） |

## 模块 5 · 本地 API / IPC 契约（api）

对应承重墙：**LB-05**（权限表 + 路由鉴权闸，机械执行者为 Rust 侧 `every_route_is_gated` 单测，属 `cargo test --lib`）。

| 测试文件 | 保护什么 | CI 挂载 |
|---|---|---|
| `memberBadges.test.ts` | 成员徽标取数契约 | 全量套件（待逐项挂 CI） |
| `onlineCoverage.test.ts` | 在线覆盖率取数契约 | 全量套件（待逐项挂 CI） |
| `snapshot.test.ts` | 快照 IPC 的形状 | 全量套件（待逐项挂 CI） |
| `loaderStats.test.ts` | 加载统计上报 | 全量套件（待逐项挂 CI） |
| `affinity.test.ts` | 设计软件亲和性判定 | 全量套件（待逐项挂 CI） |
| （Rust 侧）`every_route_is_gated` | 每条路由都登记了权限 | **`cd src-tauri && cargo test --lib`（本地必跑，CI 不跑）** |

## 模块 6 · 插件中心（workshop）

对应承重墙：无独立 LB 条目；契约见 `DECISIONS.md` 的插件库与插件中心决议。

| 测试文件 | 保护什么 | CI 挂载 |
|---|---|---|
| `workshop.test.ts` | 插件中心主流程 | 全量套件（待逐项挂 CI） |
| `workshopAuth.test.ts` | 设备码登录与令牌不外泄（**依赖 `pnpm install`**，缺依赖时首先变红） | 全量套件（待逐项挂 CI） |
| `workshopDelete.test.ts` | 非上传者不可删除 | 全量套件（待逐项挂 CI） |
| `workshopFreshness.test.ts` | 清单新鲜度与缓存 | 全量套件（待逐项挂 CI） |
| `workshopPanel.test.ts` | 面板 i18n 与文案 | 全量套件（待逐项挂 CI） |
| `workshopPluginId.test.ts` | `FM-` 前缀与 ID 归一化 | 全量套件（待逐项挂 CI） |
| `workshopSubmissions.test.ts` | 投稿/迭代归属规则 | 全量套件（待逐项挂 CI） |
| `workshopUpdate.test.ts` | 更新判定 | 全量套件（待逐项挂 CI） |
| `workshopUploadUx.test.ts` | 上传交互（zip 支持等） | 全量套件（待逐项挂 CI） |
| `panelHost.test.ts` | 插件面板宿主协议 | 全量套件（待逐项挂 CI） |
| `overlayRegistry.test.ts` | 覆盖层注册表 | 全量套件（待逐项挂 CI） |

## 模块 7 · UI 契约与布局不变量（contract）

这一组是"看起来能改、改了就有感知"的视觉契约：布局对齐、作用域样式、光标、评分、更新闸门。

| 测试文件 | 保护什么 | CI 挂载 |
|---|---|---|
| `bottomBarContract.test.ts` | 底栏结构契约 | 全量套件（待逐项挂 CI） |
| `sidebarRowParity.test.ts` | 侧栏行高/对齐一致性 | 全量套件（待逐项挂 CI） |
| `styleScope.test.ts` | 样式作用域不外溢 | 全量套件（待逐项挂 CI） |
| `blinkCaret.test.ts` | 光标闪烁动画 | 全量套件（待逐项挂 CI） |
| `tagPickerFit.test.ts` | 标签选择器自适应 | 全量套件（待逐项挂 CI） |
| `rating.test.ts` | 评分展示口径 | 全量套件（待逐项挂 CI） |
| `experiment.test.ts` | 实验开关判定 | 全量套件（待逐项挂 CI） |
| `updateGate.test.ts` | 一键更新闸门 | 全量套件（待逐项挂 CI） |
| `updateOfflineHint.test.ts` | 离线更新提示 | 全量套件（待逐项挂 CI） |
| `toastQueue.test.ts` | Toast 队列去重/节流 | 全量套件（待逐项挂 CI） |

## 模块 8 · i18n 与安装器门禁（非前端单测）

| 项 | 执行者 | 现状 |
|---|---|---|
| 九语文案键齐全 | `node check-locales.mjs`（= `pnpm i18n:check`，G1） | 实测 OK，1334/1334；CI 未挂（期 2 起并入） |
| 安装器 `/S` 静默路径 | `node tools/check-silent-paths.mjs src-tauri/windows/installer.nsi`（G6） | ci.yml 已挂 |
| 路线 C 开关 | `node tools/route-c.mjs --assert-on`（G7） | ci.yml 已挂 |
| 规则/文档新鲜度 | `bash scripts/check-doc-freshness.sh`（M11） | 新增 `agent-gates.yml` 待首次推送验证 |

---

## 待办（期 1/期 2 收口）

- [ ] 把上表「全量套件（待逐项挂 CI）」逐项替换为模块级选择器的独立 CI job 或矩阵参数。
- [ ] `pnpm i18n:check` 并入 CI（当前只在本机门禁）。
- [ ] Rust 侧 `cargo test --lib` 评估上 CI 的成本（当前明确"本地必跑"）。
- [ ] 冒烟脚本列入承重墙（期 1，人写或独立会话写 + 人签）。
