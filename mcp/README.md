# FontManager MCP Server

把 FontManager 的本地 API 包装成 MCP 工具，让 Agent（WorkBuddy / Claude / Cursor / 任何支持 MCP 的客户端）
在对话里直接查字体、启停、建快照、评分、管插件。零依赖，只要机器上有 Node.js。

## 前置条件

1. FontManager 在运行；
2. FontManager → 设置 → 本地 API，开关打开（端口自动即可）；
3. 服务器自己找 `api.json` 拿端口和令牌，**不需要你手动填**，装到哪儿都行 ——
   找的顺序见下面「服务发现顺序」。
   （重置令牌后不用改配置 —— api.json 会更新，MCP 下次调用自动用新的。）

### 服务发现顺序

`api.json` 跟着「数据根」走（2.1.5 起默认在 `<安装目录>\data\api.json`），而「安装目录」
由用户决定，所以按「越确定越先」逐个试，第一个能读、`port`/`token` 齐全、且里面的
`pid` 没退出（Windows 上 `EPERM` 算活着，只有 `ESRCH` 才算死了）的就是它：

1. `ZFM_API_JSON`（显式指定，永远第一）；
2. `ZFM_DATA_DIR`/api.json；
3. 注册表「程序和功能」的 `InstallLocation`（HKCU / HKLM / `Wow6432Node`）× `\data\api.json`；
4. `%LOCALAPPDATA%\FontManager\data\api.json`、`%LOCALAPPDATA%\Programs\FontManager\data\api.json`；
5. `%ProgramFiles%\FontManager\data\api.json`、`%ProgramFiles(x86)%\FontManager\data\api.json`；
6. `%APPDATA%\FontManager\api.json`（2.1.5 之前的老位置）；
7. `%USERPROFILE%` 下的 `Desktop` / `Documents` / `Downloads` / 根：`…\FontManager\data\api.json`
   （绿色版、解压到桌面最常见的落点）；
8. 最后是逐盘扫描（C..Z，只试存在的盘）：`X:\FontManager\data\api.json`、
   `X:\Users\<自己>\Desktop\FontManager\data\api.json`、`X:\Users\<自己>\FontManager\data\api.json`
   —— 用户把程序或整个用户目录搬到别的盘时（`%USERPROFILE%` 还指着 C:，实际桌面在 E:，
   这台机器就是），前面几步会全落空，只有这一步找得到。

探测失败一律**不抛**：注册表被安全策略禁用（`reg.exe` 直接 Permission denied）、
盘符不存在、目录没权限，都只往 stderr 记一条然后继续。全都不命中时错误文案里会
逐条列出失败原因（「不存在」只列前 5 条，陈旧 pid / 缺字段这类才全部露出），
并给出下一步：① 开开关；② 设 `ZFM_API_JSON`；③ 设 `ZFM_DATA_DIR`。

两个排障细节（2026-11-30 QA 复核后补的）：

- **stderr 的 `ready, api.json = …` 报的是「真正会用的那份」**，不是「第一个存在的」。
  `ZFM_API_JSON` 指着一份**上次运行残留**的文件（里面的 `pid` 已退出）时会多打一行
  `跳过陈旧 api.json：<path>（pid=N 已退出）`，然后报出实际命中的路径 ——
  照着日志去查，查到的就是正在用的文件。
- **连不上主程序时，错误里带 `base` + `api.json` 实路径 + 底层错误码**，例如
  `连不上 http://127.0.0.1:59999/api/v1（api.json = …\Temp\x\api.json，底层错误：ECONNREFUSED）；主程序可能已退出，或这份 api.json 是上次运行留下的残留…`，
  原始异常挂在 `cause` 上。以前这里只有一句 `fetch failed`，用户完全不知道该看哪儿。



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

## 提供的工具（16 个）

| 工具 | 作用 |
|---|---|
| `api_health` | 探活：版本、端口、字面/字族数、当前令牌的权限、重大操作是否开启 |
| `list_fonts` | 查字体库：`query` / `family` / `license` / `limit` / `offset` / `full`。**默认瘦身**，`full:true` 才给原始字段 |
| `list_families` | 字族名（去重）：`query` / `limit` / `offset` / `full`。**默认只回 200 条并分页**（整表约 88KB / 4215 条）。想知道某个字族的准确名字用 `query` 定位，别翻页 |
| `fonts_by_license` | 按版权分类列字族（free / paid / timelimited / unknown），自动翻页拉全量 |
| `activate_fonts` | 启用字族（写注册表，立刻在别的软件里可用） |
| `deactivate_fonts` | 停用字族（系统字体改不动，会跳过并在结果里说明） |
| `list_snapshots` | 快照列表：默认只给 `name` / `createdAt` / `entries`（条目数），`full:true` 才给 entries 明细 |
| `take_snapshot` | 新建快照：不传 `families` = 收录当前已启用的全部字体（**全量快照**）。返回只给 `{ok,name,entries}` |
| `apply_snapshot` | 应用快照。⚠ **破坏性**：快照之外、当前已启用的库内字体会被停用，见下面「`apply_snapshot` 是破坏性操作」 |
| `delete_snapshot` | 删除快照（试用 / 测试后收尾用） |
| `rate_font` | 打 1~5 星（自动收进收藏），传 0 清除评分 |
| `list_plugins` | 列出已装插件与启停 / 报错状态。**默认瘦身**（`id/name/version/enabled/bundled/interpreter/error/dir/menus`），`full:true` 才给原始全量数据；`query` 按 id / 名字过滤 |
| `set_plugin_enabled` | 启用 / 停用插件（对应插件中心的开关）。`enabled` 省略 = 启用，显式 `false` = 停用。只是**停用**，插件仍留在磁盘上 |
| `uninstall_plugin` | **彻底卸载**插件：先停用再删插件目录。`confirm` 只认 JSON 布尔 `true`；内置插件（`bundled:true`）一律拒删；只删插件根目录下一层。返回体带 `stopped` 说明当时是否先停用过。见下面「`uninstall_plugin` 的 confirm 与路径守卫」 |
| `install_plugin` | 从本地 zip 包安装或更新插件（`path` 必须是 `.zip` 绝对路径）。装的是正在运行的插件时会自动重启；装完**默认未启用**，返回体带 `hint` 说怎么开 |
| `list_runtimes` | 插件运行时（Python / Node.js）的版本、体积、被谁占用；插件跑不起来时先看它 |

### 分页与体积约定

- `list_fonts` 默认 `limit=50`，**上限 200**。超过会直接报错而不是静默截断 —— 一次 2000 条 ≈ 3.4MB，会把会话上下文撑爆。
- 要更多就翻页：`limit=200&offset=200`。返回里若还有下一页，会带 `hasMore: true` 与 `nextOffset`。
- `list_families` 默认 `limit=200`（默认值就是上限 200，取不到更多）：整表约 88KB / 4215 条
  （`full:true` 实测 **88,202 B**，含 MCP 外层 `total`/`full`/`note` 三个字段；服务端原始响应是 87,959 B）。
  返回体是 `{total, families, hasMore, nextOffset, slim, note}`，默认视图约 3.9KB。
  要某个字族的准确名字请用 `query`（大小写无关子串匹配），**别靠翻页找**；确实要看全表才传 `full:true`。
- `fonts_by_license` 自己翻页（页大小 2000，最多 20 页）；只有撞到安全上限时 `truncated` 才为 `true`，并附 `note` 说明拉到哪了。

### 瘦身约定：默认瘦，全量要显式要（`full: true`）

MCP 的返回体会被 Agent 整段读进上下文，而服务端几个接口的原始响应极大 ——
所以字体类、快照类、插件类三组工具一律「默认投影 + `full:true` 取原始」，并且**返回体里
自带 `note` 说明当前是哪种视图**（agent 不用猜）。

| 工具 | 默认（瘦） | `full: true` | 实测体积 |
|---|---|---|---|
| `list_fonts` | 每个字面只给 `id/family/style/weight/italic/active/path/postscriptName/deactivatable/source` | 服务端原始对象（含 `copyright`/`localizedNames`/`panose`/`previewPath`…） | 50 条：86.6KB → 17.8KB |
| `list_families` | 只回 `limit` 条（默认 200）+ `total`/`hasMore`/`nextOffset`，`query` 先在 MCP 层过滤 | 全部字族名（不做投影，只是不分页） | 默认 3.9KB；`full:true` **88,202 B**（整表 4215 条） |
| `list_snapshots` | `{name, createdAt, entries: <条目数>}` | 带每条的 `family/key/style/system` 明细 | 2 份快照：188KB → 0.5KB |
| `take_snapshot` | `{ok, name, entries: <条目数>}` | 无（本工具不提供 full，要看全表用 `list_snapshots{full:true}`） | 全量快照一次：336KB → 约 0.3KB（按字段估算，没为量体积真去建快照） |
| `list_plugins` | 9 个字段 + `menus` 按挂点分组只留短标签 | manifest 原始字段（`description` 单个上千字） | 单插件 2.9KB → 1.1KB |

> `list_fonts` 默认视图剩下的 10 个字段里，`id` 与 `path` 是长路径（本机一条 ≈ 120 字节），
> 所以 50 条仍有 17.8KB。还想更省就 `limit` 小一点、用 `family` 精确查，或按 `offset` 分页。

### `apply_snapshot` 是破坏性操作

`apply_snapshot` 的语义是「**快照即全集**」，不是增量合并：它会把「当前已启用、
但不在快照里」的库内字体**全部停用**（系统字体不动）。实测一份单字族快照能把约 960 个
字面一次停掉，而当时的工具描述只写了「该启的启、该停的停」，用户完全看不出这是破坏性的。

所以：

- 想「还原到某个状态」→ 只能用**全量快照**（`take_snapshot` 不传 `families`）；
- 应用任何快照前 → 先 `take_snapshot` 建一份当前状态的全量快照当退路；
- 返回体里 `report.deactivated > 0` 时会追加 `warning`（停了多少个）与 `hint`（怎么恢复）。

### `uninstall_plugin` 的 confirm 与路径守卫

本地 API 没有 uninstall 路由（插件相关只有 `GET /plugins`、`POST /plugins/{id}/enable`、
`POST /plugins/install`、`GET /runtimes`），所以卸载只能在 MCP 层删目录。这是整个服务里
唯一会 `rm -rf` 的地方，因此：

- **`confirm` 只认 JSON 布尔 `true`**（严格全等，不做任何宽容转换）。缺省 / `false` / 字符串 `"true"` /
  `"yes"` / 数字 `1` 一律只报错，连 `GET /plugins` 都不发（`calls` 为 0）。
  1.3.0 及以前这里复用 `parseBool()`，于是 `confirm:"yes"`、`confirm:1`、`"true"` 都会被当成「同意」
  并**真的把插件目录删掉**（实测 `ok:true`、目录消失）——「说句话确认一下」不能变成删库。
  文案区分两种情形：「没传 `confirm`」与「`confirm` 只接受布尔 true，收到的是 …」，都给出下一步。
- **内置插件（`bundled:true`）一律拒删**：它们随程序安装、由程序自己维护，删了升级也补不回来。
  这条守卫在路径守卫**之前**判定（这类插件根本没资格走到「这个路径能不能删」），也没法靠给一个
  合法路径绕过。文案会说清「只能 `set_plugin_enabled{id,enabled:false}` 停用，目录留着」。
- 流程固定：`GET /plugins` 查 id（查不到就报错并列出已有 id）→ `bundled` 守卫 → 路径守卫 →
  若还在启用就先 `set_plugin_enabled{enabled:false}` → `fs.rmSync(dir, {recursive:true})`。
  **先校验路径再停用**：路径不合法时不该把好好的插件停了却删不掉。
- 路径守卫（任何一条不满足都拒删并说明原因，不做任何解析/兜底）：
  - `dir` 非空、是绝对路径；
  - 不含 `..`；
  - 父目录的 basename 必须等于 `plugins`（即只删 `…\FontManager\plugins\<一层>`）；
  - 父目录真实存在且是目录。
- 删失败（文件被占用 / 没权限）会明确报「已停用 / 未在运行，但删目录失败」并给下一步，不会假装成功。
- 成功后返回 `{ok, id, stopped, removed, note}`：
  - `stopped: true` = 插件当时**在运行**，已先发 `enable{enabled:false}` 再删目录，`note` 里写明
    「该插件当时在运行，已先停用（enabled:false）再删除目录，进程随之退出」；
  - `stopped: false` = 本来就没启用，没有额外停用动作，`note` 也照实说。
    1.3.0 及以前停用是「静默发生」的，Agent 不知道自己刚停了一个正在跑的插件。
- 插件中心可能仍显示它，重扫后消失；要重新装就再用 `install_plugin`。

### 参数校验（比 API 更严，故意的）

| 参数 | 规则 | 为什么 |
|---|---|---|
| `rate_font.stars` | 整数 `0..5`，缺省直接报错 | 服务端对 `>5` 的处理是**删掉**已有评分还回 200；缺省被当 0 同样是删除 |
| `rate_font.family` | 必须已存在于库中 | 服务端不查库，给个不存在的名字也会成功，凭空产生幽灵评分 |
| `license` | 只认 `free/paid/timelimited/unknown` | 非法值服务端会静默返回空集合，看起来像「这个分类没有字体」 |
| `limit` / `offset` | 整数，`limit ≥ 1` 且 `≤ 200`，`offset ≥ 0`（`list_fonts` / `list_families` 同口径） | 服务端会把 `abc` 静默当成默认值 |
| `families` / `name` | 非空字符串 / 非空数组 | 空数组过去会发出去，结果毫无意义 |
| `list_families.query` | 字符串，大小写无关子串匹配；无命中返回 `total:0` + 空数组，**不是**错误 | 整表 4215 条，靠翻页找名字既慢又费上下文 |
| `set_plugin_enabled.id` | 非空，且必须能在 `GET /plugins` 里查到 | 服务端 `disable` 用 `let _ = …` 吞掉错误，**不存在的 id 也回 `ok:true`**；`enable` 则会甩出内部目录路径 |
| `enabled` / `full` | 布尔（也接受 `"true"/"false"/1/0`） | 服务端是强类型 serde，字符串 `"false"` 会变成 HTTP 422，连错误字段都没有 |
| `install_plugin.path` | 非空、绝对路径、`.zip` 结尾、是存在的文件 | 服务端把三种错混成一个 HTTP 400，Agent 不知道要改什么 |
| `uninstall_plugin.confirm` | **只认 JSON 布尔 `true`**（严格全等；`"true"` / `"yes"` / `1` / 缺省 / `false` 全部拒绝且不发请求） | 不可撤销的删除，唯一不能有任何宽容转换的参数。1.3.0 复用 `parseBool` 导致字符串确认也会真删（N1） |
| `uninstall_plugin` 的 `bundled` | `bundled:true` 一律拒删（早于路径守卫判定） | 内置插件随程序安装，删了升级补不回来（N4） |
| `uninstall_plugin` 的 `dir` | 非空、绝对、不含 `..`、父目录 basename = `plugins` | 唯一读 `fs.rmSync` 的地方；服务端没有 uninstall 路由，路径只能自己守卫 |

## 已知限制（2026-11-30 实测，服务端待修）

1. **`apply_snapshot` 会给同名重复副本多启用一份**：如果库里存在与已启用字体 PostScript 名相同的副本文件（例如 `54.library\images\*.info\` 里那些），应用快照时这些副本也会被写进注册表，注册表里出现 `(2)` 同名项。根因在服务端 `services/snapshot.rs::apply`（按 PostScript 名判「在不在快照里」，同键的所有副本都算在册）。**在修复前不要把它当成「还原到某个状态」的可靠手段。**
2. **`list_fonts` 的 `active` 字段可能是旧值**：它来自「最近一次扫描」的内存快照，API 启停字体后不会刷新，要等下次扫描。想确认启停是否生效，看 `activate_fonts` / `deactivate_fonts` 的返回与系统字体列表，别只信 `active`。
3. `rate_font` 的越界校验只做在 MCP 层：直接用 HTTP 调 `/curation/rating` 传 `stars=6` 仍会删评分。
4. **`rate_font {stars: 0}` 只清评分，不动收藏**：打分时会自动收进收藏，但清除评分不会撤收藏（服务端行为如此），目前也没有「取消收藏」的工具。清完想撤收藏，暂时只能去界面里点。
5. **`uninstall_plugin` 是 MCP 层替服务端「代劳」**：本地 API 只有 `GET /plugins`、`POST /plugins/{id}/enable`、`POST /plugins/install`、`GET /runtimes` 这几条插件路由（`src-tauri/src/api.rs`），**没有 uninstall / remove**。所以卸载 = 先 `set_plugin_enabled{enabled:false}` 再删目录，删完插件中心可能还显示它，重扫后消失；如果服务端以后加了 uninstall 路由，这个工具应改成走服务端。
6. **`set_plugin_enabled` 的「启用」不是重启**：如果插件是 `enabled: true` 但进程已经退了（`running: false`），再调一次「启用」不会把它拉起来（服务端会回「这个插件已经在运行」），MCP 这边识别到状态一致就直接返回 `changed: false` 并给出提示 —— 真需要重启就先 `enabled: false` 再 `true`。
7. **服务端错误文案是「翻译」过的**：`call()` 在抛错前会把 `/api/v1/...` 路由换成工具名（`humanizeServerError`）。如果服务端以后加新路由，记得同步 `toolForRoute` 的表，否则那条路由会原样露出来。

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
