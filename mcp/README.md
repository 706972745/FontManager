# FontManager MCP Server

把 FontManager 的本地 API 包装成 MCP 工具，让 Agent（WorkBuddy / Claude / Cursor / 任何支持 MCP 的客户端）
在对话里直接查字体、启停、建快照、评分。零依赖，只要机器上有 Node.js。

## 前置条件

1. FontManager 在运行；
2. FontManager → 设置 → 本地 API，开关打开（端口自动即可）；
3. 服务器自己找 `api.json` 拿端口和令牌，**不需要你手动填**。2.1.5 起它默认在
   `<安装目录>\data\api.json`（NSIS 默认装在 `%LOCALAPPDATA%\FontManager`，所以
   常见位置是 `%LOCALAPPDATA%\FontManager\data\api.json`）；MCP 会依次找
   `%LOCALAPPDATA%\FontManager\data\`、`%APPDATA%\FontManager\`。装在自定义目录时
   用环境变量 `ZFM_API_JSON` 指向实际文件即可。
   （重置令牌后不用改配置 —— api.json 会更新，MCP 下次调用自动用新的。）

## 接入方法

在 MCP 客户端的配置里加一项（路径换成自己的绝对路径）：

```json
{
  "mcpServers": {
    "fontmanager": {
      "command": "node",
      "args": ["C:\\path\\to\\fontmanager-mcp\\index.mjs"]
    }
  }
}
```

- WorkBuddy：连接器管理 → 自定义 MCP → 粘贴上面的配置 → 点「信任」启用。

### 同时接多个 MCP 客户端？

主程序 1.9.26 起可以**按实例**授权危险操作。在各自的配置里加一个环境变量，
名字会出现在请求头 `x-zfm-client: mcp:<名字>` 里：

```json
{ "mcpServers": { "fontmanager": {
    "command": "node",
    "args": ["<index.mjs 绝对路径>"],
    "env": { "ZFM_CLIENT_NAME": "claude" }
} } }
```

设置 → 本地 API →「允许谁做重大操作」里就能分别勾选 `mcp:claude` / `mcp:cursor`。
不设这个变量 = 通用 `mcp`（勾了 `mcp` 就等于允许所有 MCP）。
- Claude Desktop：`claude_desktop_config.json` 同上。
- Cursor：MCP 设置页同上。

## 提供的工具（11 个）

| 工具 | 作用 |
|---|---|
| `api_health` | 探活：版本、端口、字面/字族数、当前令牌的权限、重大操作是否开启 |
| `list_fonts` | 查字体库：`query` / `family` / `license` / `limit` / `offset` |
| `list_families` | 全部字族名（去重）。想知道准确名字时先用它 |
| `fonts_by_license` | 按版权分类列字族（free / paid / timelimited / unknown），自动翻页拉全量 |
| `activate_fonts` | 启用字族（写注册表，立刻在别的软件里可用） |
| `deactivate_fonts` | 停用字族（系统字体改不动，会跳过并在结果里说明） |
| `list_snapshots` | 快照列表（名字、创建时间、条目数） |
| `take_snapshot` | 新建快照：不传 `families` = 收录当前已启用的字体 |
| `apply_snapshot` | 应用快照：该启的启、该停的停 |
| `delete_snapshot` | 删除快照（试用 / 测试后收尾用） |
| `rate_font` | 打 1~5 星（自动收进收藏），传 0 清除评分 |

### 分页与体积约定

- `list_fonts` 默认 `limit=50`，**上限 200**。超过会直接报错而不是静默截断 —— 一次 2000 条 ≈ 3.4MB，会把会话上下文撑爆。
- 要更多就翻页：`limit=200&offset=200`。返回里若还有下一页，会带 `hasMore: true` 与 `nextOffset`。
- `fonts_by_license` 自己翻页（页大小 2000，最多 20 页）；只有撞到安全上限时 `truncated` 才为 `true`，并附 `note` 说明拉到哪了。

### 参数校验（比 API 更严，故意的）

| 参数 | 规则 | 为什么 |
|---|---|---|
| `rate_font.stars` | 整数 `0..5`，缺省直接报错 | 服务端对 `>5` 的处理是**删掉**已有评分还回 200；缺省被当 0 同样是删除 |
| `rate_font.family` | 必须已存在于库中 | 服务端不查库，给个不存在的名字也会成功，凭空产生幽灵评分 |
| `license` | 只认 `free/paid/timelimited/unknown` | 非法值服务端会静默返回空集合，看起来像「这个分类没有字体」 |
| `limit` / `offset` | 整数，`limit ≥ 1` 且 `≤ 200`，`offset ≥ 0` | 服务端会把 `abc` 静默当成默认值 |
| `families` / `name` | 非空字符串 / 非空数组 | 空数组过去会发出去，结果毫无意义 |

## 已知限制（2026-11-30 实测，服务端待修）

1. **`apply_snapshot` 会给同名重复副本多启用一份**：如果库里存在与已启用字体 PostScript 名相同的副本文件（例如 `54.library\images\*.info\` 里那些），应用快照时这些副本也会被写进注册表，注册表里出现 `(2)` 同名项。根因在服务端 `services/snapshot.rs::apply`（按 PostScript 名判「在不在快照里」，同键的所有副本都算在册）。**在修复前不要把它当成「还原到某个状态」的可靠手段。**
2. **`list_fonts` 的 `active` 字段可能是旧值**：它来自「最近一次扫描」的内存快照，API 启停字体后不会刷新，要等下次扫描。想确认启停是否生效，看 `activate_fonts` / `deactivate_fonts` 的返回与系统字体列表，别只信 `active`。
3. `rate_font` 的越界校验只做在 MCP 层：直接用 HTTP 调 `/curation/rating` 传 `stars=6` 仍会删评分。
4. **`rate_font {stars: 0}` 只清评分，不动收藏**：打分时会自动收进收藏，但清除评分不会撤收藏（服务端行为如此），目前也没有「取消收藏」的工具。清完想撤收藏，暂时只能去界面里点。

## 能玩出什么（几个例子）

工具只有「查、启、停、记」这几个动词，但配合 Agent 自身的能力（看图、读文件、定时任务），
可以玩出很多花样：

- **以图搜字**：把海报 / logo / 截图发进对话，Agent 观察字形特征后用 `list_fonts`
  翻库比对，再用 `family` 精确取到该族的全部字面与文件路径、直接渲染样张核对——
  「我库里有没有和图里一样的字体？叫什么？」答案是验证过的，不是猜的
- **缺字自愈**：把文档要用的字体清单交给 Agent，库里缺的报给你，有的直接 `activate_fonts`
- **规模化整理**：「给上周导入的字体打“待审”标签」「评分低于 3 星的全停用」——
  批量操作一句话
- **定时巡检**：给 Agent 排定时任务，每天扫新字体、套快照、汇报库状态

> 以图搜字需要客户端支持发图（WorkBuddy、Claude Desktop 都可以）。

## 安全说明

MCP 用的是 FontManager 签发的**主令牌**（全权限），所以它能在你机器上启用/停用字体。
不想让它动系统，就在 FontManager 设置里把「本地 API」关掉 —— api.json 会被清掉，MCP 自然失效。
