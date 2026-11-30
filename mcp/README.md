# FontManager MCP Server

把 FontManager 的本地 API 包装成 MCP 工具，让 Agent（WorkBuddy / Claude / Cursor / 任何支持 MCP 的客户端）
在对话里直接查字体、启停、建快照、评分、管插件。零依赖，只要机器上有 Node.js。

## 前置条件

1. **把本目录的 `index.mjs` 取到本地**：安装包里**不含** `mcp/`，MCP 客户端配置里的路径
   必须指向你自己放 `index.mjs` 的位置（零依赖，只要机器上有 Node.js）；
2. FontManager 在运行；
3. FontManager 设置 → 本地 API，开关打开（端口自动即可）；
4. 服务器自己找 `api.json` 拿端口和令牌，**不需要你手动填**，装到哪儿都行 ——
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

## 提供的工具（17 个）

| 工具 | 作用 |
|---|---|
| `api_health` | 探活：版本、端口、字面/字族数、当前令牌的权限、重大操作是否开启 |
| `list_fonts` | 查字体库：`query` / `family` / `license` / `limit` / `offset` / `full`。**默认瘦身**，`full:true` 才给原始字段 |
| `list_families` | 字族名（去重）：`query` / `limit` / `offset` / `full`。**默认只回 200 条并分页**（整表约 88KB / 4215 条）。想知道某个字族的准确名字用 `query` 定位，别翻页 |
| `fonts_by_license` | 按版权分类列字族：`free` / `free_commercial` / `free_personal` / `paid` / `unknown`，自动翻页拉全量。`free` 是**聚合别名**（= `free_commercial` + `free_personal`，实测 957+184=1141 面），返回体多 `breakdown`；另带 `coverage{faces,classified,unclassified}` 说明有多少面任何分类都查不到。详见下面「`license` 的取值与 `coverage`」 |
| `activate_fonts` | 启用字族（写注册表，立刻在别的软件里可用）。返回体带 `changed` —— **只有真有字面被改动（`faces>0`）才为 `true`**：请求的字族**全部已启用**时 `changed:false` 且**一个写请求都不发**（`alreadyActive` 列出它们）；全是系统字体时也是 `changed:false` + `skippedFamilies` 点名。见下面「启停的 `changed` / `skippedFamilies` / `alreadyActive`」 |
| `deactivate_fonts` | 停用字族（系统字体改不动，会在 `skippedFamilies` 里**点名**）。全部已停用时 `changed:false` + `alreadyInactive`，同样不发写请求；发过写请求但 `faces:0` 时也是 `changed:false` |
| `list_snapshots` | 快照列表：默认只给 `name` / `createdAt` / `entries`（条目数），`full:true` 才给 entries 明细 |
| `take_snapshot` | 新建快照：不传 `families` = 收录当前已启用的全部字体（**全量快照**）。传 `families` = **局部快照**，收录这些字族的**全部**字面（含当前未启用的，应用时会一并启用）。返回 `{ok, name, entries, slim, note}`；同名快照会**覆盖**，命中时另带 `overwritten:true` + `previousEntries` / `previousCreatedAt`。见下面「`take_snapshot` 会覆盖同名快照」 |
| `apply_snapshot` | 应用快照。⚠ **破坏性**：快照之外、当前已启用的库内字体会被停用，见下面「`apply_snapshot` 是破坏性操作」。快照名不存在时会列出**现有哪几份** |
| `delete_snapshot` | 删除快照（试用 / 测试后收尾用）。名字不存在时同样会列出**现有哪几份**（最多 10 个 + 共 N 份） |
| `rate_font` | 打 1~5 星（自动收进收藏），传 0 清除评分。写完**回读** `GET /curation` 校验，返回 `verified`；不一致给 `warning` |
| `list_curation` | **整理数据只读**：哪些字族打了星、收藏了哪些、有哪些标签与分组。默认 `{counts{ratings,favorites,tags,collections,notes}, ratings, favorites, slim, note}`，`full:true` 才给 `tags` / `collections` / `notes` 明细。`rate_font` 写完的回读就用它 |
| `list_plugins` | 列出已装插件与启停 / 报错状态。**默认瘦身**（10 个字段：`id/name/version/enabled/running/bundled/interpreter/error/dir/menus`），`full:true` 才给原始全量数据；`query` 按 id / 名字过滤。`enabled` 是开关，`running` 是进程是否真的活着 —— 两个是两件事（服务端若没给 `running`，这份投影按 `false` 处理；`install_plugin` 的复核则如实报 `null` + `runningKnown:false`，不替服务端下结论） |
| `set_plugin_enabled` | 启用 / 停用插件（对应插件中心的开关）。`enabled` 省略 = 启用，显式 `false` = 停用。只是**停用**，插件仍留在磁盘上 |
| `uninstall_plugin` | **彻底卸载**插件：先停用再删插件目录。`confirm` 只认 JSON 布尔 `true`；内置插件（`bundled:true`）一律拒删；只删插件根目录下一层。返回体带 `stopped` 说明当时是否先停用过。见下面「`uninstall_plugin` 的 confirm 与路径守卫」 |
| `install_plugin` | 从本地 zip 包安装或更新插件（`path` 必须是 `.zip` 绝对路径）。装的是正在运行的插件时会自动重启；**撞上「插件正在运行 → 二进制被占用」会自动修复**（停用 → 轮询到 `running === false` → 重试一次 → 恢复启用；`running` 缺失时按「未确认」继续轮询），装完再复核一次真实状态。装完**默认未启用**，返回体带 `hint` 说怎么开。见下面「`install_plugin` 撞上「插件正在运行」」 |
| `list_runtimes` | 插件运行时（Python / Node.js）的版本、体积、被谁占用；插件跑不起来时先看它 |

### 分页与体积约定

- `list_fonts` 默认 `limit=50`，**上限 200**。超过会直接报错而不是静默截断 —— 一次 2000 条 ≈ 3.4MB，会把会话上下文撑爆。
- 要更多就翻页：`limit=200&offset=200`。返回里若还有下一页，会带 `hasMore: true` 与 `nextOffset`。
- `list_families` 默认 `limit=200`（默认值就是上限 200，取不到更多）：整表约 88KB / 4215 条
  （`full:true` 实测 **88,202 B**，含 MCP 外层 `total`/`full`/`note` 三个字段；服务端原始响应是 87,959 B）。
  返回体是 `{total, families, hasMore, nextOffset, slim, note}`，默认视图约 3.9KB。
  要某个字族的准确名字请用 `query`（大小写无关子串匹配），**别靠翻页找**；确实要看全表才传 `full:true`。
- `fonts_by_license` 自己翻页（页大小 2000，最多 20 页）；只有撞到安全上限时 `truncated` 才为 `true`，并附 `note` 说明拉到哪了。
  它另外会打 5 个 `limit=1` 的轻量请求算 `coverage`（全库 total + 四个分类 total），所以一次调用大约 2~8 个请求。
- `list_curation` 默认视图 **643 B**（五个计数 + `ratings` + `favorites`）；`full:true` **465KB** ——
  绝大部分是 `notes`（本机 1992 个字族备注）。**默认视图绝不搬 tags / collections / notes 明细**，
  否则一次调用比瘦身前的 `list_families`（88KB）还大 5 倍。

### `license` 的取值与 `coverage`

服务端（2.8.7）的版权分类字段是 `copyrightClass`，**只有四个真值**：
`free_commercial`（实测 **957** 面）、`free_personal`（**184**）、`paid`（**38**）、
`unknown`（**5391**）。全库 6895 面里，这四个分类合计只覆盖 **6570** 面 ——
**另有 325 面的 `copyrightClass` 是空的**，任何 `license` 都查不到。

所以 MCP 的取值是：

| 取值 | 含义 | 实测 |
|---|---|---|
| `free` | **聚合别名**（不是服务端分类）= `free_commercial` + `free_personal`。`fonts_by_license` 会两类各扫一遍、`families` 取并集、`totalFaces` 相加并给 `breakdown`；`list_fonts{license:"free"}` 会把两类都拉下来再按 `offset/limit` 切片 | 1141 面 |
| `free_commercial` | 可免费商用 | 957 面 |
| `free_personal` | 仅限个人使用 | 184 面 |
| `paid` | 付费 | 38 面 |
| `unknown` | 未判定 / 未知 | 5391 面 |

1.4.0 及以前的白名单是 `free / paid / timelimited / unknown`，与服务端**完全对不上**：
`license=free` 恒返回 `total:0`、`timelimited` 也是 0，而服务端对不认识的分类不报错、
只回空集合 —— 于是「空」看起来和「真的没有」一模一样，Agent 会答「你库里没有免费商用字体」。
现在 `timelimited` 会被**明确拒绝**（文案说清「服务端没有这个分类」并指路 `free`），
其余非法值也报错并列出全部可取值。

`fonts_by_license` 的返回体多一个 `coverage`：

```json
{ "license": "free", "totalFaces": 1141, "totalFamilies": 242,
  "breakdown": { "free_commercial": 957, "free_personal": 184 },
  "coverage": { "faces": 6895, "classified": 6570, "unclassified": 325 },
  "note": "…；另有 325 个字面未分类（copyrightClass 为空），任何分类都查不到 —— 用 list_fonts{query} 或全库清点…" }
```

`coverage.classified + coverage.unclassified === coverage.faces` 恒成立。报「未分类」时
别把它算进任何一类：**说「paid 38 面」是对的，说「全库只有 6570 面」就错了**。
要找那 325 面只能靠 `list_fonts{query}` 或全库清点 —— 服务端没有「未分类」这个分类。

### 瘦身约定：默认瘦，全量要显式要（`full: true`）

MCP 的返回体会被 Agent 整段读进上下文，而服务端几个接口的原始响应极大 ——
所以字体类、快照类、插件类三组工具一律「默认投影 + `full:true` 取原始」，并且**返回体里
自带 `note` 说明当前是哪种视图**（agent 不用猜）。

| 工具 | 默认（瘦） | `full: true` | 实测体积 |
|---|---|---|---|
| `list_fonts` | 每个字面只给 `id/family/style/weight/italic/active/path/postscriptName/deactivatable/source` | 服务端原始对象（含 `copyright`/`localizedNames`/`panose`/`previewPath`…） | 50 条：86.6KB → 17.8KB |
| `list_families` | 只回 `limit` 条（默认 200）+ `total`/`hasMore`/`nextOffset`，`query` 先在 MCP 层过滤 | 全部字族名（不做投影，只是不分页） | 默认 3.9KB；`full:true` **88,202 B**（整表 4215 条） |
| `list_snapshots` | `{name, createdAt, entries: <条目数>}` | 带每条的 `family/key/style/system` 明细 | 2 份快照：188KB → 0.5KB |
| `take_snapshot` | `{ok, name, entries: <条目数>, slim, overwritten}`（覆盖时另带 `previousEntries` / `previousCreatedAt`） | 无（本工具不提供 full，要看全表用 `list_snapshots{full:true}`） | 全量快照一次：336KB → 约 0.3KB（按字段估算，没为量体积真去建快照） |
| `list_plugins` | 10 个字段（含 `running`）+ `menus` 按挂点分组只留短标签 | manifest 原始字段（`description` 单个上千字） | 单插件 2.9KB → 1.1KB |
| `list_curation` | `counts{ratings,favorites,tags,collections,notes}` + `ratings` + `favorites` | 整个 `GET /curation` 对象（`tags` / `collections` / `notes` 明细） | 默认 **643 B** vs `full:true` **465KB**（几乎全是 `notes`：本机 1992 个字族备注） |

> `list_fonts` 默认视图剩下的 10 个字段里，`id` 与 `path` 是长路径（本机一条 ≈ 120 字节），
> 所以 50 条仍有 17.8KB。还想更省就 `limit` 小一点、用 `family` 精确查，或按 `offset` 分页。

### 参数宽容度：开关走「宽容布尔」，数字可以传字符串（D2 / D3）

这两条**是有意为之**的兼容，不是漏校验 —— 以前只是从没写在 Agent 能看到的地方，
于是 Agent 会以为「只能传严格布尔 / 只能传数字」，白白多试一轮。

**宽容布尔**（`full` / `enabled` 这类开关）：`true` / `1` / `"true"` / `"yes"` / `"on"` /
`启用` / `开启` 都算 `true`；`false` / `0` / `"false"` / `"no"` / `"off"` / `停用` / `禁用` /
`关闭` 都算 `false`（大小写无关，前后空格忽略）。为什么要宽容：MCP 客户端经常把
`"false"` 当字符串塞进来，而服务端是强类型 serde —— 收到字符串会直接变成 **HTTP 422
（`text/plain`，连 `error` 字段都没有）**，Agent 最后只看到「HTTP 422」，不知道是类型错了。

**唯一例外是 `uninstall_plugin.confirm`**：只认严格布尔 `true`，`"true"` / `"yes"` / `1`
一律当「没确认」拒掉，而且一个请求都不发（它是全服务唯一不可撤销的操作，见下面
「`uninstall_plugin` 的 confirm 与路径守卫」）。

**数字字符串**：`limit` / `offset` 接受数字字符串（`"5"` → `5`、`"200"` → `200`）；
**非数字（`"abc"`）与小数（`1.5`）报错**，不会静默变成默认值 —— 服务端对 `limit=abc`
的处理是当成默认值，Agent 会以为「只有这么多字体」。

### `list_curation`：评分 / 收藏 / 标签 / 分组 / 备注（只读）

`rate_font` 能把星打进去，但 1.6.0 之前 **16 个工具里没有任何一个能读回来** ——
Agent 想确认「刚打的 5 星在不在」，只能再打一次。而 `GET /api/v1/curation` 本来就是只读的，
所以补了这个工具（第 17 个）。

**先说体积**：`GET /curation` 的原始响应实测 **465,169 B**，体积几乎全在 `notes` 上
（字族备注，本机 **1992 个键**）—— 比瘦身前的 `list_families`（88KB）还大 5 倍。
所以默认视图**只给五个计数 + `ratings` + `favorites`**，明细一律留在 `full:true` 后面：

```json
// 默认（瘦身，真机实测 643 B）
{ "counts": { "ratings": 1, "favorites": 5, "tags": 4, "collections": 7, "notes": 1992 },
  "ratings": { "…": 5 },
  "favorites": ["…"],
  "slim": true,
  "note": "已瘦身：counts 是五个计数（…）；ratings 是「字族 → 1~5 星」、favorites 是字族名数组……要看传 full:true。" }
```

- `ratings` 是「字族 → 1~5 星」、`favorites` 是字族名数组 —— 两个通常都很小，所以**原样给**；
- 默认视图的字段是**完整这五个**：`{counts, ratings, favorites, slim, note}` —— `slim:true`
  是「当前是瘦身视图」的标记（跟 `list_fonts` / `list_families` / `list_snapshots` 同一约定）；
- `counts` 五个键都用 `Object.keys(x).length` / `array.length` 算，**不把任何明细拷进默认视图**
  （`tags` 数的是「有标签的字族数」，`collections` 数的是分组数，`notes` 数的是有备注的字族数）；
- `tags` / `collections` / `notes` **明细只在 `full:true` 时返回**：那时是「**原样 + `full:true` + `note`**」，
  **不塞 `counts`、不塞 `slim`**（`note` 写明「约 465KB，主要是 notes」）；
- 典型问法：「哪些字体打了 5 星」「我收藏了哪些」「有几个标签 / 分组 / 备注」——
  用一句话就能答，不必逐族 `list_fonts` 再逐族 `rate_font` 试。

**`rate_font` 写完会回读校验**（D5）：`PUT /curation/rating` 之后立刻 `GET /curation`，

- `stars >= 1` 时要求 `ratings[family] === stars`；
- `stars === 0` 时要求 `ratings` 里**这个键不存在**（清除评分）；
- 一致 → `verified:true` + `note`；不一致 → `verified:false` + `warning`，**同时给出实际值与期望值**；
- 回读要拉整份 465KB（主要是 notes），但**只取 `ratings[family]` 一个值做比较，绝不透传给调用方**
  —— 这是可接受的内部开销，不能让 465KB 变成返回体；
- 回读**失败**（只读请求挂了）**不当作写入失败**：`PUT` 已经 200 了，返回 `verified:false` +
  `note` 说「写入请求已成功，但回读失败」，下一步用 `list_curation` 复核。

### 启停的 `changed` / `skippedFamilies` / `alreadyActive`（D6 / D8）

服务端 `POST /fonts/activate` 只回 `{ok, active, faces, skippedSystem}` —— 全是数字：

- `skippedSystem: 1` 不说是**哪个**字族（系统字体改不动，`deactivatable:false`）；
- 「启用一个已经启用的字族」和「真的刚启用」返回体一模一样，看不出其实什么都没做。

所以两个启停工具都会先做**预检**（每个字族一次 `GET /fonts?family=<名字>`），再决定：

| 情况 | 返回 |
|---|---|
| 请求的字族**全部已是目标状态** | `{ok:true, changed:false, alreadyActive\|alreadyInactive:[…], note:"本来就是启用/停用状态，没有重复操作"}` —— **一个写请求都不发**（测试会断言 `calls` 里没有 POST） |
| 真有字面被改动（服务端 `faces > 0`） | 照常调用服务端，返回体带 `changed:true` + `alreadyActive` / `alreadyInactive` 名单 + `skippedFamilies`（被跳过的系统字体字族）+ `note` |
| 发过写请求但**服务端 `faces:0`**（全是系统字体，容器里改不动） | `changed:false` + `skippedFamilies` 点名 + `note:"服务端没有改动任何字面（faces:0，skippedSystem=N）—— 没有任何字面被改动…"` |
| 预检**失败** | 降级：照原样调用服务端，`note` 说「预检失败，无法点名被跳过的字族」—— **不让预检把用户真正想做的启停搞失败** |

`changed` 的**唯一口径是「真有字面被改动」**（由服务端真值 `data.faces > 0` 决定，不是「发过写请求」）：

- 「启用一个已经启用的字族」→ `changed:false`（预检短路，连 POST 都不发）；
- 「停用一个纯系统字体」→ 预检发现它不是「已停用」，所以**照常 POST**，但服务端回 `faces:0`，
  于是 `changed:false` + `skippedFamilies:["Bradley Hand ITC"]` + note 说清「什么都没变」。
  **别把 `changed:false` 念成「已经停用了」，也别把 `ok:true` 念成「改动了」** —— 这时
  `faces` 才是「真改动了几个字面」。

> **调用开销**：一次调用会按字族数发 **n 个只读预检请求**（每族一个 `GET /fonts?family=…&limit=200`），
> 批量 100 个族约 100 个 GET（每个都很小，单族通常只有 1~2 个字面）。这是「点名 / changed 说真话」
> 的必然代价；预检本身失败只会降级，不会让启停失败。

自洽检查：服务端的 `skippedSystem` 是**字面数**，预检也算了一遍系统字体的字面数；
两边不一致时 `note` 会写「服务端计数 skippedSystem=N，MCP 预检判定为系统字体的字面 M 个
（K 个字族）—— 多半是扫描快照旧了，要准确点名请先重扫字体库」。

### 快照名写错时，会告诉你现有哪几份（D4）

`delete_snapshot` / `apply_snapshot` 在快照**不存在**时，服务端只回
`HTTP 400：没有名为「X」的快照` —— 不说**有哪些**。Agent 只能让用户自己去看，
或者瞎猜一个名字再试一次（每次都失败）。现在会先 `GET /snapshots`，把名单拼进错误：

```
没有名为「qa-no-such-snapshot-xyz」的快照，什么都没删；
现有 fthth / 852（共 2 份）；先 list_snapshots 看名单 —— 名字必须完全一致（别把空格、全角括号、大小写抄错）
```

- 最多列 10 个名字（再多只是把会话拖长），超出用 `…` 收尾并给 `共 N 份`；
- 一份都没有时说「当前一份快照都没有」并建议先 `take_snapshot` 建一份全量快照；
- 名字**在**名单里、失败另有原因（权限 / 磁盘忙）时**原样抛出原始错误**，
  不会把别的原因说成「快照不存在」；
- 连名单都读不到时，在原始错误后面补一句「读名单也失败了」，不假装自己知道。

### `take_snapshot` 会覆盖同名快照（D7）

服务端 `POST /snapshots` 是**upsert**：同名再建一次会直接覆盖，`createdAt` 被改写，
旧的那份连一句招呼都没有 —— 而快照是用户「还原到某个状态」的唯一退路。

现在建之前会先 `GET /snapshots` 查一遍同名：

- 命中 → `overwritten:true` + `previousEntries`（原条目数）+ `previousCreatedAt`（原建立时间，
  毫秒），`note` 说「已覆盖同名快照（原来那份 N 条，建立于 2026-11-30 14:05）—— 想保留旧的就换个名字」；
- 没命中 → `overwritten:false`（该字段**恒在**，不会是 `undefined`）；
- 查同名那次读失败 → 仍然照常建，`overwritten:false`，但 `note` 会写清「查同名的请求失败了，
  所以 `overwritten:false` 只是没查到，不保证没有覆盖」。

### `apply_snapshot` 是破坏性操作

`apply_snapshot` 的语义是「**快照即全集**」，不是增量合并：它会把「当前已启用、
但不在快照里」的库内字体**全部停用**（系统字体不动）。实测一份单字族快照能把约 960 个
字面一次停掉，而当时的工具描述只写了「该启的启、该停的停」，用户完全看不出这是破坏性的。

所以：

- 想「还原到某个状态」→ 只能用**全量快照**（`take_snapshot` 不传 `families`）；
- 应用任何快照前 → 先 `take_snapshot` 建一份当前状态的全量快照当退路；
- 返回体里 `report.deactivated > 0` 时会追加 `warning`（停了多少个）与 `hint`（怎么恢复）。

#### 它可能跑好几分钟（客户端超时别立刻重试）

大批量实测可达数分钟：**停用 730 个字面用了 250 秒**。MCP 客户端（或 Agent 自己的
工具超时）可能在服务端还在干活时就先报「超时」—— 这时候**不要立刻重试**：

1. 先 `list_snapshots` 看快照还在不在、`list_fonts` 看当前 `active` 分布；
2. 很可能它已经在跑（重试会让两次「快照即全集」互相踩），或者其实已经做完了；
3. 真需要中止就等这一轮跑完再说 —— 半途重试是最容易把库搞成一半新一半旧的做法。

### 局部快照收的是「这个字族的全部字面」

`take_snapshot{families:[…]}` 不是「记下这些字族里**已启用**的那几个」，而是
「记下这些字族的**全部**字面」—— 包括当前没启用的。应用它会把这些字面**一并启用**。

实测：库里 718 个已启用字族，按这些字族建局部快照得到 **1706 条** entry，而当时
活跃字面只有 **966** 个。也就是说应用这份快照会额外启用约 740 个字面，同时把快照
之外的库内字体全部停用。建之前想清楚，或者干脆用全量快照。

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

### `install_plugin` 撞上「插件正在运行」

服务端 `POST /plugins/install` 是**先在原地覆盖文件**。插件正在跑的时候，Windows 不允许
覆盖它自己的可执行文件，于是服务端回：

```
HTTP 400：写 E:\…\plugins\FM-ADOBE-FONT__helloooooseff\adobe-font.exe 失败：
另一个程序正在使用此文件，进程无法访问。 (os error 32)
```

1.4.0 及以前 MCP 把这句话原样甩给用户就结束了 —— 而那一刻 **`plugin.json` 已经被覆盖成
新版本、可执行文件还是旧的**，`list_plugins` 还报 `error:null`。插件就这么坏在半路上，
用户只知道「写文件失败」。

现在 MCP 会自己修（顺带把这条路径的事件都写进返回体）：

1. 只在文案命中占用特征（`os error 32` / 「另一个程序正在使用」/ `being used by another
   process` / `EBUSY` / `EPERM`）时才动手；包坏了、没权限这类失败照原样抛，不拿停用当万能药；
2. 从文案里取出目标插件目录（`…\plugins\<一层>`），`GET /plugins` 按 `dir`（大小写不敏感）
   匹配出 `id` 与 `enabled`；
3. 若 `enabled: true` → `set_plugin_enabled{enabled:false}`，然后**轮询** `GET /plugins`
   （最多 10 次、每次 300 ms）直到服务端**明确**回 `running === false`、或插件已不在列表里 ——
   不盲等固定时长就动手，那等于再撞一次同一堵墙。判定是严格三态的：
   - `running === false` → 才认为进程已退，可以覆盖；
   - `running === true` → 还在跑，继续等；
   - `running` **缺失 / `null` / 非布尔** → 服务端没给出可判定的值，**同样继续等**（当「未确认」处理）。
     这条 1.5.0 初版写成 `running !== true` 就当已停，结果服务端一旦漏报 `running`，
     第 1 次轮询就会判「已停」并立刻重装 —— 而那正是进程可能还活着、覆盖 exe 要撞 `os error 32` 的场景；
4. `POST /plugins/install` **只重试一次**；
5. 成功 → 原来启用的就恢复启用，返回 `{…, retried:true, stoppedForInstall:true,
   restarted:<bool>, note:"…"}`；仍失败 → 抛错，文案必须含三件事：
   ① 插件当时**正在运行**；② 下一步 `set_plugin_enabled{id,enabled:false}` 后重装；
   ③ ⚠ **上一次安装可能已把 `plugin.json` 覆盖成新版本、而可执行文件仍是旧的**，
   请用 `list_plugins` 核对 `version`，必要时从备份还原。

取不到插件目录、或轮询到超时，就**不做**盲目覆盖。超时分开两支说，因为下一步完全不同：

- **进程没退干净**（最后观察到的 `running === true`）：「…轮询了 10 次（每次 300 ms）等它的进程退出，
  但 running 仍是 true（进程没退干净），**没有**再重试安装 —— 此时再覆盖一次只会把半更新弄得更乱。」
- **无法确认**（服务端始终没返回 `running`）：「…但服务端始终没返回 running（无法确认进程是否已退出），
  **没有**再重试安装 —— 在无法确认的情况下覆盖 exe，很可能又是一次 os error 32 和新的半更新。」

两支都保留「没有再重试安装」+ 恢复开关（`set_plugin_enabled{id,enabled:true}`）+ 半更新警告。
取不到目录时文案点明「多半是插件正在运行」，同样给下一步和恢复开关的名字。

### 装完的那次复核（`verified`）

服务端 install 响应只有 `{ok, id, name, version, restarted}` —— 里面**没有 `enabled`**。
1.4.0 的做法是「响应里没有就当 false」，于是每次装完都劝用户「插件未启用」，哪怕它其实
正开着（装正在运行的插件时服务端会 `restart_if_running`）。

现在装完会再 `GET /plugins` 一次，按**真值**给 `hint`，并让返回体带上：

| 字段 | 含义 |
|---|---|
| `verified` | `true` = 复核过（在 `list_plugins` 里找到了这个插件）；`false` = 没找到，`hint` 会教怎么确认 |
| `enabled` | 复核到的真实开关（布尔） |
| `running` | 复核到的进程状态：`true` / `false`，或 **`null`** = 服务端这次**没返回** `running`、无法确认（没报就是没报，不会替服务端说成 `false`） |
| `runningKnown` | 服务端这次到底有没有给 `running`（布尔）。`false` 时 `running` 必为 `null`，`hint` 说「无法确认进程状态」而不是「进程没在跑」 |
| `version` | 复核到的版本（优先于安装响应里的 `version`） |
| `warning` | 仅当「安装响应说的版本 ≠ 复核到的版本」时出现 —— 那正是「旧二进制还在跑」或「新文件没写进去」的症状 |

`enabled:true` 时不再有「未启用」的 hint；`enabled:true` 且 `running:false` 会明确说
「服务端「再启用一次」不会把它拉起来，要重启请先 `enabled:false` 再 `true`」；
`enabled:true` 但 `runningKnown:false`（服务端没报 `running`）则说「无法确认进程状态，
去插件中心看或稍后再 `list_plugins`，别再重复安装」—— 不把「没给」说成「没跑」。

### 参数校验（比 API 更严，故意的）

| 参数 | 规则 | 为什么 |
|---|---|---|
| `rate_font.stars` | 整数 `0..5`，缺省直接报错 | 服务端对 `>5` 的处理是**删掉**已有评分还回 200；缺省被当 0 同样是删除 |
| `rate_font.family` | 必须已存在于库中 | 服务端不查库，给个不存在的名字也会成功，凭空产生幽灵评分 |
| `license` | 只认 `free / free_commercial / free_personal / paid / unknown`（`free` 是前两类的聚合别名）；`timelimited` 明确拒绝 | 非法值服务端会静默返回空集合，看起来像「这个分类没有字体」；`timelimited` 在服务端根本不存在、恒为空 |
| `limit` / `offset` | 整数，`limit ≥ 1` 且 `≤ 200`，`offset ≥ 0`（`list_fonts` / `list_families` 同口径）；**接受数字字符串**（`"5"` → 5），非数字（`"abc"`）与小数（`1.5`）报错 | 服务端会把 `abc` 静默当成默认值 |
| `families` / `name` | 非空字符串 / 非空数组 | 空数组过去会发出去，结果毫无意义 |
| `list_families.query` | 字符串，大小写无关子串匹配；无命中返回 `total:0` + 空数组，**不是**错误 | 整表 4215 条，靠翻页找名字既慢又费上下文 |
| `set_plugin_enabled.id` | 非空，且必须能在 `GET /plugins` 里查到 | 服务端 `disable` 用 `let _ = …` 吞掉错误，**不存在的 id 也回 `ok:true`**；`enable` 则会甩出内部目录路径 |
| `enabled` / `full` | **宽容布尔**：`true/1/"true"/"yes"/"on"/启用/开启` 与反向都接受 | 服务端是强类型 serde，字符串 `"false"` 会变成 HTTP 422，连错误字段都没有。这条宽容是**有意保留**的，唯一例外见下一行 |
| `install_plugin.path` | 非空、绝对路径、`.zip` 结尾、是存在的文件 | 服务端把三种错混成一个 HTTP 400，Agent 不知道要改什么 |
| `uninstall_plugin.confirm` | **只认 JSON 布尔 `true`**（严格全等；`"true"` / `"yes"` / `1` / 缺省 / `false` 全部拒绝且不发请求）—— **全服务唯一不做宽容转换的参数** | 不可撤销的删除，唯一不能有任何宽容转换的参数。1.3.0 复用 `parseBool` 导致字符串确认也会真删（N1） |
| `uninstall_plugin` 的 `bundled` | `bundled:true` 一律拒删（早于路径守卫判定） | 内置插件随程序安装，删了升级补不回来（N4） |
| `uninstall_plugin` 的 `dir` | 非空、绝对、不含 `..`、父目录 basename = `plugins` | 唯一读 `fs.rmSync` 的地方；服务端没有 uninstall 路由，路径只能自己守卫 |

## 已知限制（2026-11-30 实测，服务端待修）

1. **`apply_snapshot` 会给同名重复副本多启用一份**：如果库里存在与已启用字体 PostScript 名相同的副本文件（例如 `54.library\images\*.info\` 里那些），应用快照时这些副本也会被写进注册表，注册表里出现 `(2)` 同名项。根因在服务端 `services/snapshot.rs::apply`（按 PostScript 名判「在不在快照里」，同键的所有副本都算在册）。**在修复前不要把它当成「还原到某个状态」的可靠手段。**
2. **`list_fonts` 的 `active` 字段可能是旧值**：它来自「最近一次扫描」的内存快照，API 启停字体后不会刷新，要等下次扫描。想确认启停是否生效，看 `activate_fonts` / `deactivate_fonts` 的返回与系统字体列表，别只信 `active`。
3. `rate_font` 的越界校验只做在 MCP 层：直接用 HTTP 调 `/curation/rating` 传 `stars=6` 仍会删评分。
4. **`rate_font {stars: 0}` 只清评分，不动收藏**：打分时会自动收进收藏，但清除评分不会撤收藏（服务端行为如此）。「取消收藏」**MCP 仍未暴露**（服务端有 `PUT /api/v1/curation/favorite`，只是没做成工具 —— 1.6.0 只加了**只读**的 `list_curation`，工具数 16 → 17，没收任何写能力）。清完想撤收藏，暂时只能去界面里点；想知道还剩哪些收藏，用 `list_curation` 看 `favorites`。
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
