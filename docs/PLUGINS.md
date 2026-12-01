# 插件开发指南（plugin.json 规范）

> 只想**用**插件、不想开发？跳到 [官方插件库](https://github.com/706972745/Manager-Plugin)：
> 下载 ZIP → 解压 → 设置 → 插件 →「打开插件目录」放进去 → 打开开关 → 右键「插件 ›」。
> 插件需要的解释器不用自己装：设置 → 插件 → 运行时管理 里一键下载（见下文）。
>
> **插件行本身也是入口**（1.3.7 起）：设置 → 插件 里每个插件那一行，右侧的**齿轮**打开
> 插件自己的设置面板（插件声明了才有），在**行内任意位置右键**能看到该插件不需要选中字体
> 的功能（打开报告目录、清缓存之类）。

FontManager 的插件是**进程外程序**：主程序绝不把插件代码加载进自己，插件崩了不影响软件。
通信只有两条：stdin/stdout 上的 JSON 行（握手 + 调用），以及本地 HTTP API（受限令牌）。

插件目录（1.3.8 起）：**`<软件安装目录>\plugins\<插件目录>\plugin.json`** —— 跟着安装目录走，
整个文件夹拷走就是一套完整的软件。安装目录不可写（MSI 装到 `C:\Program Files`）或调试构建时，
回退到 `%APPDATA%\FontManager\plugins`；**老用户原位置有插件就继续用原位置**，不搬家。
不确定在哪？设置 → 插件 →「打开插件目录」会直接打开当前生效的那个目录。

## 让 AI 帮你写插件（最快的上手路）

**不需要读主程序的源码**。把下面三样丢给任意 AI（Claude / GPT / DeepSeek / 本机的都行），再说清你要什么功能，它就能产出一个能直接上传的插件目录：

| 给它什么 | 为什么 |
|---|---|
| **本文件** <https://github.com/706972745/FontManager/blob/main/docs/PLUGINS.md> | 开发规范：`plugin.json` 字段、stdio 协议、本地 API 与权限、设置面板、日志 |
| <https://github.com/706972745/Manager-Workshop> | 上架规则：ID 格式、目录名、`files` 登记、体积、随包文件、校验后自动合并 |
| <https://github.com/706972745/Manager-Plugin> | 官方插件源码，照结构抄最快（`FM-FONT-SPEC/main.py` 是带设置面板的完整例子） |

### 可直接复制的提示词

```
按 https://github.com/706972745/FontManager/blob/main/docs/PLUGINS.md 的规范，
写一个 FontManager 插件，功能是：<在这里写你的需求>。

约束：
1. 用 Python，只依赖标准库；入口 main.py，解释器声明 "python"
2. 插件 ID 用 FM-<两段字母数字>（如 FM-MY-TOOL），目录名 FM-MY-TOOL__<我的 GitHub 登录名>
3. plugin.json 写全 id / name / version / apiLevel / entry / interpreter /
   brief / detail / permissions / hooks / menus
4. 权限只从 PLUGINS.md 的权限表里挑，按最小够用原则；不要用 "*"
5. stdout 只写 JSON 行（{"type":"log"} / toast / progress / open-url），
   调试输出一律走 stderr，绝对不要裸 print
6. 最后输出一份 files 清单（相对路径），我要直接放到插件目录里试
```

### 它最常踩的五个坑（写进提示词更稳）

1. **入口后缀**：只有 `.py` / `.js` / `.mjs` / `.cjs` / `.exe`。写 `.ts`、`.sh`、`.bat` 当入口，主程序起不来。
2. **ID 与目录名**：ID 必须是 `FM-XXX-XXX`（大写 FM + 两段字母数字，≤ 40）；放进去的目录名必须是 `<id>__<你的 GitHub 登录名>`，否则上传时归属校验过不了。
3. **`files` 要逐条登记**：包里每个文件都得出现在 `plugin.json` 的 `files` 里（上传面板会自动列，手工改包最容易漏）；漏一个、或者目录里藏一个没登记的，直接拒。
4. **权限名不能自造**：`read:fonts` / `write:curation` / `export` … 只有权限表里那些；写了表外的名字，运行时被静默丢掉，插件报 403 还找不到原因。
5. **stdout 就是协议**：一行一个 JSON。裸 `print("debug")` 会让主程序解析失败 —— 调试信息写 `sys.stderr`，或发 `{"type":"log","message":"…"}`。

### 最小可运行示例（复制即跑）

`FM-DEMO-HELLO/plugin.json`：

```json
{
  "id": "FM-DEMO-HELLO",
  "name": "示例：打个招呼",
  "version": "1.0.0",
  "apiLevel": 1,
  "entry": "main.py",
  "interpreter": "python",
  "brief": "右键任意字族，弹一条提示",
  "detail": "最小示例：读 init、接 context-menu、往 stdout 发一条 toast。没有任何权限。",
  "permissions": [],
  "hooks": ["init", "context-menu"],
  "menus": [{ "title": "打个招呼", "on": "family" }]
}
```

`FM-DEMO-HELLO/main.py`：

```python
import json
import sys


def send(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def main():
    for line in sys.stdin:            # 主程序按行写 JSON，一直读到进程结束
        line = line.strip()
        if not line:
            continue
        msg = json.loads(line)
        kind = msg.get("type")
        if kind == "init":            # 握手：apiBase / apiToken 都在这条里
            send({"type": "log", "message": "hello 插件已就绪"})
        elif kind == "invoke":
            payload = msg.get("payload") or {}
            family = payload.get("family")
            if family:                # 字族右键才有 family
                send({"type": "toast", "message": f"你点的是：{family}"})


if __name__ == "__main__":
    main()
```

放到 `<软件安装目录>\plugins\FM-DEMO-HELLO\`（设置 → 插件 →「打开插件目录」能直接打开那个位置），
打开开关，然后在任意字族上右键 →「插件 › 打个招呼」。

上传时面板会自动补 `author` 和 `files`，`brief` / `detail` 上面已经写进清单了，再选这个文件夹就能提交。

## plugin.json 完整示例

```json
{
  "id": "FM-EXAMPLE-DEMO",
  "name": "我的插件",
  "version": "1.0.0",
  "apiLevel": 1,
  "entry": "main.py",
  "interpreter": "python",
  "permissions": ["read:fonts", "write:curation"],
  "hooks": ["init", "context-menu", "settings"],
  "menus": [
    { "title": "对我的字族做点什么", "on": "family" },
    { "title": "打开报告目录", "on": "plugin" }
  ],
  "settings": { "title": "我的插件 · 设置", "hook": "settings" }
}
```

| 字段 | 说明 |
|---|---|
| `id` | 全局唯一 ID，**插件中心收录的插件必须写成 `FM-XXX-XXX`**（大写 `FM` + 两段字母或数字，如 `FM-ADOBE-FONT`；≤ 40 位）。启用状态记忆按它来，装上以后改名等于换一个插件 |
| `entry` | 入口文件：`main.py` / `index.mjs` / 直接一个 `.exe` |
| `interpreter` | `python` / `node` / 留空（entry 是 exe 时留空即可） |
| `interpreterPath` | **自带解释器**：相对插件目录的路径（如 `"runtime/python.exe"`）。写了它就不做系统探测——插件自己背环境，用户机器上什么都不用装 |
| `requirements` | **运行环境自述（1.5.4 起，强烈建议写）**：`runtime`（如 `"Python 3.10+"`）、`libraries`（如 `["Pillow 13"]`）、`system`（如 `["Windows PowerShell"]`）、`platforms`、`note`。软件会在插件清单每一行标出「自带 / 需要 Python / 无需环境 / 缺少运行时」并在悬停里给出完整清单，发布页也会生成「运行环境」列。不写时软件按 `interpreter` + `interpreterPath` 推断 |
| `permissions` | 申请的权限：`read:fonts` / `read:curation` / `write:curation` / `import` 等；令牌按这个列表过滤，没申请的路由返回 403 |
| `menus` | 右键菜单项：`title` 显示文本，`on` 挂载对象 —— `family`（字族右键，默认）/ `plugin`（**插件自己那一行**的右键，1.3.7 起） |
| `settings` | **有设置面板就写这一项**（1.3.7 起）：`title` 是齿轮的悬停文字，`hook` 是要调的钩子名（默认 `settings`）。不写 = 没有设置，界面上不显示齿轮 |

## 插件中心收录规则：ID 必须是 `FM-XXX-XXX`（2026-11-26 起）

插件仓库是**跨软件共用**的：FontManager、AssetManager 共用同一个 registry，各自用自己的前缀
（`FM` = FontManager、`AM` = AssetManager）。所以插件中心对 ID 只有一条硬规则：

```
FM-XXX-XXX
```

- 前缀 `FM` **必须大写**，它就是 FontManager 的编号（AssetManager 的是 `AM`）；
- 后面两段各自是**任意长度的字母或数字**（大小写随意）：`FM-ADOBE-FONT`、`FM-FONT-SYNC`、`FM-001-abc` 都行；
- 整串 ≤ 40 个字符（安装目录名是 `<id>__<作者>`，太长会在 Windows 上撞 255）；
- 只允许字母、数字和这两条短横线 —— 不允许点号、下划线、空格。

**这条规则是闸门，不是建议**：

| 环节 | 行为 |
|---|---|
| 插件中心列表 | 客户端只拉 `by-app/fm.json`（按前缀切好的分片），别的软件、不合规的条目根本不会进来；再按 `isPluginId()` 过滤一次兜住缓存 |
| 上传弹窗 | 弹窗顶部常驻说明；ID 不合规时本地就报错，**提交按钮点不动**，不会等 CI 打回 |
| 仓库 CI | `validate_plugins.py` 用同一条正则再挡一次（`^(FM\|AM)-[A-Za-z0-9]+-[A-Za-z0-9]+$`，总长 ≤ 40） |

> **老 ID 怎么升**：`com.fontmanager.font-sync` 这类目录还留在用户机器上，
> 主程序安装新 ID 时会按 `LEGACY_ID_ALIASES` 认领老目录并**原地覆盖**（config / state 保留），
> 不会装出第二份；装完会把老 ID 的运行实例停掉。凭据名、`%APPDATA%` 子目录这些
> **存储键不跟着改**，所以令牌、同步状态都还在，不用重新登录。
>
> 完整契约（前缀表、切片、面板资产命名、上线顺序）见
> [`多软件共用插件库.md`](./多软件共用插件库.md)。AssetManager 的接入步骤由该项目单独维护
> （涉及权限白名单分组、旧 ID 迁移等注意事项），不随本仓库发布。

## 上传：支持的语言与文件类型（2026-11-30 起）

### 入口 `entry`：只有这五种后缀

`entry` 是插件的启动入口，主程序**按后缀**决定怎么跑它 —— 别的后缀写进 `entry` 直接起不来，
上传时面板和仓库 CI 都会拒：

| 后缀 | 语言 / 形态 | 主程序怎么跑 | 运行时要求 |
|---|---|---|---|
| `.py` | Python 3.10+ | 找 Python 解释器 | 内置运行时 / 系统 Python / 插件自带 `interpreterPath` |
| `.js` `.mjs` `.cjs` | Node.js | 找 Node | 内置运行时 / 系统 Node / 插件自带 `interpreterPath` |
| `.exe` | 任意编译型语言（Go / Rust / C# / C++ / Zig …） | 直接起进程 | 自带，不需要解释器（`interpreter` 留空） |

- **C# / C++ / Go / Rust 写插件**：编译成一个 `.exe` 当 entry，依赖库（`.dll`）与数据文件随包。
- `.dll` **不能**当 entry：主程序起的是独立进程，不往自己进程里加载动态库。`"entry": "native.dll"` 在上传和启动两步都会被拒。
- `.ts` / `.tsx` 也不行：主程序不跑 TypeScript，先编译成 `.js` 再当 entry。

### 随包文件：不限后缀，只拒 6 类

入口之外的文件（依赖库、数据、模板、图片、文档、面板资源、编译产物）**随便放**：
`.pyd` `.so` `.dll` `.zip` `.db` `.sqlite` `.onnx` `.wasm` `.pyc` `.bat` `.ps1`、
无后缀的数据文件都收。

只有这 6 类会被拒 —— 它们在插件目录里没有正当用途，且双击即执行或直接改系统配置：

| 拒绝 | 是什么 | 为什么拒 |
|---|---|---|
| `.lnk` `.pif` | 快捷方式 | 指向盘外任意目标，双击即执行别的东西 |
| `.scr` `.com` | 实质是可执行文件 | 伪装成屏保 / 无关文件 |
| `.msi` | 安装器 | 插件应当自包含，装系统不是插件该做的事 |
| `.reg` | 注册表脚本 | 双击即改本机配置 |

> 以前这里是**逐个后缀的白名单**。2026-11-30 改成拒绝名单：主程序对插件目录里的文件类型
> 本来就没有限制（只读 `plugin.json`，入口由清单决定），白名单只会让「本机能用的插件传不上去」——
> Python 插件带 `.pyd`、带本地数据的带 `.db`、跑过一次就多出 `.pyc`，一样样都被挡在
> 「类型不在白名单里」。真正的兜底不是后缀，而是 **`files` 逐条登记**（目录里藏未登记的文件
> 直接拒）+ **目录名必须带自己的 GitHub 登录名**（别人的目录改不了），**代码内容不做审计**。

### 三条硬约束（与后缀无关）

| 约束 | 数值 / 规则 | 说明 |
|---|---|---|
| 单文件 | ≤ 10 MB | 超了上传前就报错 |
| 整包 | ≤ 20 MB | 同上；带大模型的插件请自己控制体积 |
| 逐条登记 | 目录里**每个**文件都要出现在 `plugin.json` 的 `files` 里 | 面板会自动登记你选中的文件；手工改包最容易漏 |

带二进制的插件（`.exe` / `.dll` / `.pyd` / 打包数据）请在 `detail` 里**写清它是干什么的** ——
自动校验和用户都只看得到这份声明。藏未登记文件、把行为塞进看不出来的地方，会被直接拒收；
代码内容本身不做审计，装不装要自己判断。

## 上传与覆盖规则：同名插件怎么判定（面板 1.4.3 起）

插件在仓库里的位置是 **`plugins/<插件ID>__<你的GitHub登录名>/`**，「是不是同一个插件」
按**这条路径**判定 —— 不按文件内容，也不按 `plugin.json` 里的版本号：

| 场景 | 结果 |
|---|---|
| 同 ID + 同作者，重新上传 | **覆盖**：先把旧目录整棵删掉，再写入新文件。旧版本里多出来的文件会被清掉，不会出现「新旧混合」 |
| 同 ID + 不同作者 | **互不影响**：`FM-X__alice` 与 `FM-X__bob` 是两个独立目录，谁也删不了谁；插件中心会出现两份同名插件 |
| 不同 ID | 各自独立目录 |
| 同 ID + 同作者 + 内容与线上一字不差 | GitHub 不接受「没有变更」的 PR（422 `No commits`），面板会提示「与线上版本一致，无需上传」—— 这不是故障 |

几点补充：

- **插件 ID 是主键**：上传前就强制 `FM-XXX-XXX` 格式（见上一节），所以覆盖判定是精确的
  路径匹配，不存在「按内容相似度猜测」；
- **批量上传不越界**：一次 PR 可以带多个插件，但每个插件只动它自己 ID 对应的目录，
  仓库里其余插件（包括别人的）不在删除名单里；
- **只能删自己的**：面板按登录名过滤「我的插件」，仓库 CI 的 `validate_plugins.py`
  还会再校验一次「发起人 == 目录署名者」，别人的目录谁也动不了；
- **覆盖探测基于你 fork 的树**：上传前会先把 fork 同步到上游最新（能同步就同步，
  同步失败才跳过），所以覆盖是干净的。

> **维护者例外**：能推 `main` 的账号（仓库 admin）上传会直接落到 main，不开 PR —— 上传即生效；
> 普通作者没有 main 写权限，仍走 fork + PR，由 `validate.yml` 校验，**校验通过后自动合并上架**
> （2026-11-28 起不用等人点合并，也不必等回复）。

## 运行环境：看得见、按需下载、可删除（1.4.11 起）

**安装包不再内置解释器**（1.4.11 之前内置过 Python；1.4.10 短暂内置过 Node）——
安装包瘦回 ~19 MB，需要什么解释器由**用户自己决定**下载。找它们的地方：
**设置 → 插件 → 「插件运行时」** 两行（Python / Node.js）：

- **看得见**：每行显示安装状态（版本号、占用 MB）、系统里另外探测到的解释器版本、
  哪些插件在用。没装的一目了然，装没装、缺不缺用户说了算；
- **一键下载**：没装的行有下载按钮 —— 从 GitHub 官方 release 拉 zip 装进软件目录
  （Python ~19 MB，Node ~32 MB），有实时进度条；下载的运行时在离线机器上也能用；
- **可删除**：不写插件也不用插件了，删掉运行时立刻省下几十 MB。有插件正在运行时
  会先被拦（Windows 锁着运行中的 exe），关掉插件开关就能删；
- **随时补回**：删了之后随时一键重新下载，不用重装软件。

解析顺序（哪层找到用哪层）：

1. `interpreterPath` —— 插件**自带**的解释器（重依赖插件推荐随插件分发便携版运行时）；
2. **软件目录里的运行时**（上一步下载的）—— `python-runtime/`（Python 3.13 + Pillow +
   fontTools）、`node-runtime/`（Node.js 22 LTS）；
3. 用户在 设置 → 插件 里手动指定的路径（隐藏兜底，prefs `pluginRuntime`）；
4. 系统自动探测（PATH 与常见安装目录，逐个探活，跳过 Windows 商店的下载引导桩）。

离线环境：到 [release 页](https://github.com/706972745/FontManager/releases/latest)
手动下载 `python-runtime.zip` / `node-runtime.zip`，解压到软件安装目录即可。

`entry` 直接写 `.exe`（`interpreter` 留空）的插件天然自包含，什么都不依赖。

### 插件作者怎么选运行时

| 插件形态 | 建议 |
|---|---|
| 只用标准库（如 font-sync） | 什么都不带 —— 用户下载一次运行时即可，插件 zip 最小 |
| 需要 Pillow / fontTools 等第三方库 | 自带 `runtime/` + `interpreterPath`（参考 font-stats/specimen-export），环境自己背，主程序不做适配 |
| Node 插件，只用 Node 标准库 | `interpreter: "node"`，什么都不带 |
| Node 插件，要 npm 依赖 | 把 `node_modules/` 一起打进插件 zip，或自带便携 Node |
| 自包含程序 | `entry` 直接指向 `.exe`，`interpreter` 留空 |

### 用户侧排障：提示「没找到可用的 Python / Node.js 解释器」

1. **设置 → 插件 → 运行时管理 → 点下载**（十几 MB，几秒钟的事）；
2. 或安装 [Python 3.10+](https://www.python.org/downloads/) /
   [Node.js LTS](https://nodejs.org/)（Python 勾选 **Add python.exe to PATH**）；
3. 或改用自带运行时的插件版本（插件 Releases 里的 full 包）；
4. 仍不行：日志（设置 → 诊断）里搜 `解释器` 能看到每级探测的结论。

## 通信协议

主程序启动插件后往 **stdin** 写 JSON 行：

```json
{ "type": "init", "pluginId": "...", "apiLevel": 1, "apiBase": "http://127.0.0.1:PORT/api/v1", "apiToken": "plugin-..." }
{ "type": "invoke", "hook": "context-menu", "payload": { "family": "字族名", "menu": "用户点的菜单项标题" } }
{ "type": "invoke", "hook": "context-menu", "payload": { "menu": "打开导出文件夹", "source": "plugin-row" } }
{ "type": "invoke", "hook": "settings",      "payload": { "source": "settings" } }
{ "type": "invoke", "hook": "snapshot-missing",
  "payload": { "families": ["思源宋体", "霞鹜文楷"], "missing": 42, "total": 320, "snapshots": ["全量-2026-11"] } }
```

`hooks` 里列出自己会处理的钩子名（`init` / `context-menu` / `settings` / `snapshot-missing`），
只是给自己做文档，主程序不强制校验；但**`snapshot-missing` 是唯一一个由主程序主动挑人发的钩子** ——
只有声明了它、且正在运行的插件才会收到（见下）。

### `snapshot-missing`：快照缺字体的联动（主程序 1.8.3+）

快照只存字体清单、不存字体文件。用户在新机器上导入快照后，往往有一批条目本机没有。
主程序不自己下载任何东西，而是在提示条上给一个动作按钮，点击后**广播**给所有声明了
`"hooks": ["snapshot-missing"]` 的插件：

| 字段 | 含义 |
|---|---|
| `families` | 缺失字族名（已去重、已过滤空值），插件可以直接拿去比对远端包 |
| `missing` | 缺失的**条目**数（同族多字重会算多条，>= `families.length`） |
| `total` | 这批快照的条目总数 |
| `snapshots` | 涉及的快照名（用户一次可能导入多个） |

约定：

- **只被调用一次、不保证响应**：插件该做的是把用户带到自己的补全界面并预演（列出会拉哪些），
  **不要直接开始大批量下载** —— 用户还没确认要补什么；
- 没有插件声明这条 hook 时按钮不出现，提示文案与以前完全一致（所以老插件不会看到空按钮）；
- 主程序不认识任何具体插件，别在这里假设「只有 font-sync 会接」。

插件往 **stdout** 写 JSON 行（每行一个，UTF-8）：

```json
{ "type": "log", "message": "进日志" }
{ "type": "toast", "message": "弹提示" }
{ "type": "open-url", "url": "https://…", "title": "窗口标题（可选）" }
{ "type": "progress", "text": "正在同步 3/10…", "percent": 30, "running": true }
```

- `open-url`（1.4.5+）：主程序按安全规则处理——指向插件自己面板的本地回环地址开**应用内窗口**，
  外部 https 链接开**系统浏览器**，其余拒绝。插件别自己 `os.startfile`，走这条才不会被安全策略拦。
- `progress`（1.4.8+）：长任务的实时进度。主程序把它投到**主窗口底部进度条**（和扫描/打包进度同一位置）：
  `percent` 给 0–100；没给就画流动的不确定条；`running: false` 表示结束，`text` 写结果
  （「完成：…」或「失败：…」），结束文字停留 5 秒后收起。主程序 <1.4.8 会忽略这条，
  所以**配合 `toast` 一起发**，老版本至少还有开始/结束的弹窗提示。

注意：中文 Windows 上 Python 默认按 GBK 写管道，主程序按 UTF-8 解析——插件侧请用 UTF-8 输出
（Python 可设 `PYTHONUTF8=1`，主程序拉起 python 插件时已自动带上）。

## 设置面板（`settings` 字段 + `settings` 钩子）

插件是独立进程，主程序**从不替插件画界面**。所以「插件设置」的约定是：

1. `plugin.json` 写 `"settings": { "title": "…", "hook": "settings" }`；
2. 设置 → 插件 → 该插件那一行右侧出现一个**齿轮**（没写 `settings` 就没有齿轮，避免点了没反应）；
3. 用户点齿轮（插件在运行时），主程序往插件 stdin 发：

```json
{ "type": "invoke", "hook": "settings", "payload": { "source": "settings" } }
```

4. 插件收到后**自己**弹面板 —— Tk 小窗口、Win32 对话框、开浏览器指向本地页面……都行。
   面板里改的配置由插件自己持久化（放插件目录里的 `config.json` 最省事）；
5. 插件没在运行时齿轮是灰的，悬停会提示先打开开关（主程序不会替你拉起插件）。

**两个坑**：

- **不要在插件主线程里 `mainloop()`**。面板开着的时候 stdin 还会来别的调用（右键菜单、
  再点一次齿轮），主线程被 `mainloop` 占住就等于插件卡死 —— 另起一个 daemon 线程跑 UI。
- 没有图形库的运行时（精简版 Python 没有 `tkinter`）要有降级路径，例如退化成系统
  文件夹选择框；直接崩掉会让用户看到「插件启动 1 秒内就退出」。

参考实现：官方件 `FM-FONT-SPEC`（`Manager-Plugin` 仓的 `FM-FONT-SPEC/main.py`）里的 `open_settings_panel()`。

## 插件行右键菜单（`"on": "plugin"`）

`menus` 里 `"on": "plugin"` 的项不再挂到字族右键，而是挂在**设置 → 插件 → 该插件那一行**上：
在那一行任意位置右键就能看到一个菜单，里面是这些项，加上主程序自带的两条
（`打开插件设置`、`打开插件目录`）。

```json
"menus": [
  { "title": "导出示例图（PNG）", "on": "family" },
  { "title": "设置导出位置…",      "on": "plugin" },
  { "title": "打开导出文件夹",      "on": "plugin" }
]
```

点击时照旧走 `context-menu` 钩子，payload 里没有 `family`，但多一个 `source`：

```json
{ "type": "invoke", "hook": "context-menu",
  "payload": { "menu": "打开导出文件夹", "source": "plugin-row" } }
```

什么时候该用 `plugin` 而不是 `family`：**功能不需要选中某个字族**的时候 ——
打开报告目录、清缓存、重新扫描、改导出位置这类。硬挂在字族右键里，用户得先找一款
字体才能点到，很别扭。

插件按 `menu` 标题分派即可（标题就是用户点的那一行文字）：

```python
def handle_invoke(hook, payload):
    payload = payload or {}
    if hook == "settings":                 # 齿轮
        open_settings_panel()
        return
    if hook != "context-menu":
        return
    menu = payload.get("menu") or ""
    if menu.startswith("打开导出文件夹"):     # 插件行右键
        open_export_folder()
        return
    family = payload.get("family") or ""    # 字族右键才有
    if family:
        export_family(family)
```

## 本地 API（受限令牌）

每个启用的插件拿到一枚**只含其声明权限**的令牌。常用端点：

```
GET  /api/v1/health
GET  /api/v1/fonts?q=&family=&limit=&offset=
POST /api/v1/fonts/activate       { "paths": [...] }
POST /api/v1/fonts/deactivate     { "paths": [...] }
GET  /api/v1/curation
PUT  /api/v1/curation/note        { "family": "...", "note": "..." }
PUT  /api/v1/curation/rating      { "family": "...", "stars": 3 }   ← 字段名是 stars，不是 rating
PUT  /api/v1/curation/favorite    { "family": "...", "favorite": true }
PUT  /api/v1/curation/tags        { "family": "...", "tags": ["衬线", "标题"] }
PUT  /api/v1/curation/collection  { "name": "分组名", "families": ["族1", "族2"] }  ← 1.9.24+；整份名单，空数组 = 删掉分组
```

### 端点 / 权限 / 是否「重大操作」（1.9.25 起）

| 端点 | 方法 | 权限 | 重大操作 |
|---|---|---|---|
| `/health` | GET | 只要令牌 | — |
| `/routes` | GET | 只要令牌 | — |
| `/fonts`、`/fonts/families` | GET | `read:fonts` | — |
| `/fonts/{family}`、`/fonts/{family}/license`、`/fonts/{family}/coverage` | GET | `read:fonts` | — |
| `/fonts/activate`、`/fonts/deactivate`、`/fonts/scan` | POST | `write:fonts` | ✅ |
| `/fonts/apply` | POST | `write:apply` | — |
| `/fonts/install`、`/fonts/uninstall` | POST | `write:library` | ✅ |
| `/apps/active` | GET | `read:apps` | — |
| `/library` | GET | `read:library` | — |
| `/library/dedupe`、`/library/restore-deduped` | POST | `write:library` | ✅ |
| `/trash` | GET | `read:trash` | — |
| `/trash/restore`、`DELETE /trash`、`DELETE /trash/{id}` | POST / DELETE | `write:trash` | ✅ |
| `/tags`、`/tag-groups`、`/collections` | GET | `read:curation` | — |
| `/tags/{name}`、`/tag-groups[/{name}]`、`/collections[/{name}]` | PUT / DELETE / POST | `write:curation` | — |
| `/snapshots` | GET | `read:snapshot` | — |
| `/snapshots`、`/snapshots/{name}` | POST / DELETE | `write:snapshot` | ✅ |
| `/snapshots/{name}/apply` | POST | `write:snapshot` | ✅ |
| `/snapshots/{name}` | GET | `read:snapshot` | — |
| `/snapshots/{name}/clear` | POST | `write:snapshot` | ✅ |
| `/collections/{name}/apply` | POST | `write:fonts` | ✅ |
| `/tags/{name}/fonts` | DELETE | `write:curation` | — |
| `/curation` | GET | `read:curation` | — |
| `/curation/{rating,favorite,tags,note,collection}` | PUT | `write:curation` | — |
| `/online/catalogue`、`/online/families/{id}`、`/online/hosts` | GET | `read:online` | — |
| `/online/download` | POST | `write:online` | ✅ |
| `/settings`、`/features`、`/system/paths` | GET | `read:settings` | — |
| `/settings` | PUT | `write:settings` | ✅ |
| `/system/open` | POST | `open:external` | — |
| `/plugins` | GET | `read:plugins` | — |
| `/plugins/{id}/enable`、`/plugins/install` | POST | `write:plugins` | ✅ |
| `/runtimes` | GET | `read:runtimes` | — |
| `/runtimes/{kind}/download` | POST | `write:runtimes` | ✅ |
| `/runtimes/{kind}` | DELETE | `write:runtimes` | ✅ |
| `/update/check` | GET | `read:update` | — |
| `/update/download`、`/update/install` | POST | `write:update` | ✅ |
| `/export/pack`、`/export/fonts`、`/export/folder`、`/export/cancel` | POST | `export` | — |
| `/jobs/{id}` | GET | `export` | — |
| `/import` | POST | `import` | ✅ |

> 标签 / 标签分组 / 字体分组属于「整理数据」，复用现有的 `read:curation` / `write:curation`，
> 没有另开 `read:tags` 之类的碎权限。


> 端口默认自动挑一个空闲的（`api.json` 里的 `port`），也可以在 设置 → 本地 API 里固定；
> 只监听 `127.0.0.1`。

### 接口目录：`GET /routes`（2.5 起）

不想在插件里硬编码端点表？先读一次 `/routes`（只要令牌，不需要额外权限）：

```json
{
  "routes": [
    { "method": "GET",  "path": "/api/v1/fonts",         "perm": "read:fonts",   "dangerous": false, "summary": "分页查询字面…" },
    { "method": "POST", "path": "/api/v1/fonts/install", "perm": "write:library","dangerous": true,  "summary": "安装字体到字体库…" },
    { "method": "GET",  "path": "/api/v1/health",        "perm": null,           "dangerous": false, "summary": "探活…" }
  ]
}
```

- `perm` 就是中间件真正会查的那一项（`null` = 只要令牌）；`dangerous` 表示是否还要过
  「重大操作」两道闸。插件可以据此在启动时自检「我这枚令牌能调哪些端点」。
- `/routes` 与 `routes()` 由单测钉住，**不会**出现「表里有、实际没有」或反过来的情况。
- `/health` 也带 `apiVersion`（当前为 `"1"`）与 `routeCount`，可以先看这两个再决定要不要拉目录。

**「重大操作」要过两道闸（1.9.25）**：会改字体库或系统字体状态的操作（上表 ✅ 的那些），

1. 设置 → 本地 API 的**「允许危险操作」总开关**必须打开，否则一律 403；
2. 还要在**「允许谁做重大操作」**里单独勾上这个客户端。

客户端标识：`api`（本地 API 脚本，用主令牌）、`mcp`（MCP，请求头带 `x-zfm-client: mcp`）、
插件就是它的 **plugin id**（插件令牌的名字，客户端改不了）。
总开关关着时，单独授权怎么勾都无效 —— 两道闸是「与」的关系。

**多个 MCP / 多个脚本怎么办（1.9.26）**：标识可以带名字 —— 请求头写
`x-zfm-client: mcp:claude`、`x-zfm-client: api:backup`，就能按实例单独授权。
MCP 端不用改代码，在客户端配置里加一个环境变量即可：

```json
{ "mcpServers": { "fontmanager": {
    "command": "node",
    "args": ["<index.mjs 绝对路径>"],
    "env": { "ZFM_CLIENT_NAME": "claude" }
} } }
```

授权规则（`api` / `mcp` 勾上 = **这一类全部允许**，含带名字的）：

| 勾了 | `mcp` | `mcp:claude` | `api:backup` |
|---|---|---|---|
| `mcp` | ✅ | ✅ | ❌ |
| `mcp:claude` | ❌ | ✅ | ❌ |
| `mcp:*` | ✅ | ✅ | ❌ |
| `api:*` | ❌ | ❌ | ✅ |

插件 id 只认精确匹配（没有类级别）。

带 `Authorization: Bearer <apiToken>`。完整示例见 `examples/plugin-specimen-export/`
（右键字族导出示例图 PNG，启动时自动跑一遍 API/权限自检）。

### 套用字体到 PS / AI / CDR（1.9.11 起）

`POST /api/v1/fonts/apply` —— 需要 `write:apply`。

**为什么要开这个端点**：套用这件事主程序里已经有一整套引擎（`adobe.rs`：启用检查、
CJK 提醒、CorelDRAW 常驻 COM 宿主、9 种 outcome）。插件自己写 COM / JSX / PowerShell
等于把它复制一遍，两边必然跑偏 —— 主程序修好的问题插件里还在。所以插件只负责
「选字体、认目标、翻提示」，套用一律走这里。

```json
POST /api/v1/fonts/apply
{
  "app": "photoshop",
  "postscriptName": "SourceHanSansSC-Regular",
  "label": "思源黑体 Regular",
  "family": "思源黑体",
  "aliases": ["思源黑体 CN"]
}
```

- `app`：`photoshop` / `illustrator` / `coreldraw`（其它值 → **400**）
- `postscriptName` / `family` 必填且非空（缺了 → **400**）
- `label` 只用于提示文案，可省；省了 / 空串时回退成 `family`
- `aliases` 是本地化族名候选（CorelDRAW 认中文名，只给英文名会成片找不到），可省

成功返回 `200 {"outcome": "applied:1"}`，`outcome` **原样透传**引擎的返回值：

| outcome | 含义 |
|---|---|
| `applied:N` | 应用到 N 个图层 / 文本框 |
| `created` | 目标软件里没有选中文字，新建了一个文本框写进去 |
| `no-text-selected` | 选中的对象不是文字 |
| `font-not-found` | 目标软件里没这个字体（多半没启用 / 装完没重启软件） |
| `no-document` | 目标软件没打开文档 |
| `not-running` | 目标软件没在运行 |
| `app-no-response` | 有窗口但不响应（弹着对话框 / 正在渲染） |
| `launch-timeout` | 尝试拉起软件但超时 |
| `ps-error:…` | 脚本层报错，冒号后是原文 |

调用方要留足超时：PS / AI 最多 30 秒，CorelDRAW 最多 60 秒（内部会起 PowerShell 并轮询）。
建议 `timeout=90`。

### 最近在用的设计软件（1.9.11 起）

`GET /api/v1/apps/active` —— 需要 `read:apps`。给插件的「自动」项用：

```json
{"app": "photoshop", "exe": "photoshop.exe"}
{"app": null, "exe": ""}
```

判定规则：先看前台窗口；前台是 FontManager 自己、或任务栏 / 桌面（`explorer.exe`）时，
沿 Z 序往下最多翻 30 个窗口，跳过不可见 / 最小化 / 带 owner 的窗口，第一个属于
PS/AI/CDR 的就是答案。前台是别的软件时直接返回 `null` —— 那种情况下用户确实不在用设计软件。

没有目标时**也是 200**（`{"app":null,"exe":""}`），这是正常状态，不是错误。

## 2.5 新增端点（字体库 / 回收站 / 标签 / 在线库 / 设置 / 插件 / 更新 / 导出）

所有路径都在 `/api/v1` 下，请求体与响应一律 **camelCase**，业务错误一律 **400 +
`{"error": "人话"}`**。下面是每个域最常用的形状；完整清单以 `/routes` 为准。

> 安装 / 卸载 / 归置 / 还原这些动作只改磁盘与 state，**不会**立刻重扫字体列表。
> 需要最新字面清单时，动作完成后调一次 `POST /fonts/scan`（注意 30 秒节流）。

### 字体详情（`read:fonts`）

```
GET /fonts/{family}              → { family, faceCount, faces[], dirs[], licenses[] }
GET /fonts/{family}/license      → { family, class, note, dirs[], files[], faces[] }
GET /fonts/{family}/coverage     → { family, faces[{ id, path, style, hanCoverage, charset }] }
```

- `class` 是 `free_commercial` / `free_personal` / `paid` / `timelimited` / `unknown`。
- `coverage` 的 `hanCoverage` 是 `none` / `sparse` / `full`，`charset` 是码位统计对象。
- 字族名按 URL 段传；含空格 / 中文时记得 percent-encode。查不到字族 → 400。

### 字体安装 / 卸载（`write:library`，重大操作）

```
POST /fonts/install   { "paths": ["D:\\Fonts\\思源黑体"], "mode": "copy" }
POST /fonts/uninstall { "path": "<字体库>/思源黑体/SourceHanSans-Regular.otf", "family": "思源黑体" }
```

- `mode`：`copy`（默认，源文件保留）/ `move`（搬进库）/ `link`（库外链接）。
- `paths` 里每一项必须存在；一次最多 256 项，批量请分批。
- **安装写不到库外**：落点永远是当前字体库（zip 解包也在数据根下的 staging），
  调用方指定不了目标路径。**卸载只允许字体库目录内的文件**（`..`、符号链接、8.3 短名
  都会先 `canonicalize` 再判）；库外链接字体请引导用户在界面里「移除链接」——
  那里会一并处理注册表别名。
- 安装成功返回 `{ ok, result: { installed[], errors[], duplicates[], … } }`；
  `ok=false` 时逐条看 `errors`。

### 字体库（`read:library` / `write:library`）

```
GET  /library                  → { library, libraryDirs[], libraryDirEnabled, extraDirs[], faceCount, familyCount, linked }
POST /library/dedupe           { "dryRun": true }   → { ok, dryRun, report: { moved, failed, bytes, samples[] } }
POST /library/restore-deduped                       → { ok, report }
```

`dedupe` 会把与系统已装字体重复的文件归置到 `<库>/_重复字体/`；先 `dryRun: true` 看数量。

### 回收站（`read:trash` / `write:trash`）

```
GET    /trash                → { total, entries[{ id, originalPath, trashedPath, family, trashedAt }] }
POST   /trash/restore        { "id": "…" }
DELETE /trash/{id}           永久删除单条
DELETE /trash                清空
```

`restore` 若原路径是「库外链接字体」，返回 `{ ok, relinked: true, path }`，同时把该路径登记回链接表。

### 标签 / 标签分组 / 字体分组（`read:curation` / `write:curation`）

```
GET    /tags                 → { tags: { 字族: [标签…] }, tagMeta: { 标签: { color, group } } }
PUT    /tags/{name}          { "color": "blue", "group": "客户", "name": "新标签名" }
DELETE /tags/{name}          → { ok, removed }

GET    /tag-groups           → { groups: [{ name, color }] }
POST   /tag-groups           { "name": "客户", "color": "teal" }
PUT    /tag-groups/{name}    { "name": "新组名", "color": "amber" }
DELETE /tag-groups/{name}    → { ok, freed }

GET    /collections          → { collections: { 分组名: [字族…] } }
POST   /collections          { "name": "项目 A", "families": ["族1", "族2"] }
PUT    /collections/{name}   { "families": ["族1"], "name": "新分组名" }
DELETE /collections/{name}
POST   /collections/{name}/apply  { "mode": "switch" | "merge" }   ← 右键菜单「切换 / 合并」
```

- 标签颜色只认语义键（`gray` / `red` / `orange` / `amber` / `green` / `teal` / `blue` /
  `indigo` / `violet` / `pink`）；`color: ""` 表示清除颜色。
- `group: ""` 表示移出标签分组；分组名不存在时会**顺手建出来**（与界面上的行为一致）。
- `PUT /tags/{name}` 的 `name` 是「改成新名字」，与已有标签重名 = 合并。
- 字体分组的成员名单是**整份覆盖**（不传 `families` = 不动成员）。

### 在线库（`read:online` / `write:online`，下载是重大操作）

```
GET  /online/catalogue?force=true   → { fetchedAt, fromCache, families[] }
GET  /online/families/{id}          → 字族详情（授权、文件清单、许可证原文）
GET  /online/hosts                  → { hosts: ["github.com", …] }
POST /online/download  { "id": "noto-sans-sc", "files": ["NotoSansSC-Regular.otf"], "license": true }
                                    → 下载到暂存区，返回 { family, paths[], licensePath, source }
```

`/online/download` 只负责下载；要真正入库，再调 `POST /fonts/install`（暂存区路径就在
`paths` 里）。`files` 省略 = 该字族全部字重。在线字体开关关着时返回 400。

### 设置 / 系统（`read:settings` / `write:settings` / `open:external`）

```
GET /settings   → 应用设置 + prefs（白名单）+ api{ enabled, port, dangerous, tokenName }
PUT /settings   { "watchEnabled": true, "autoActivateImports": false,
                  "affinityDeactivateOnQuit": true, "onlineFontsEnabled": true,
                  "updateCheck": true }
GET /features   → { apiVersion, features{…}, permissions[], installKind, platform }
GET /system/paths → { dataRoot, library, libraryDirs[], plugins, online, trash }
POST /system/open { "path": "<数据根或字体库内的路径>" }  或  { "url": "https://…" }
```

- **`GET /settings` 绝不返回令牌 / 密钥**：`prefs` 只放白名单键，
  `prefsRedacted` 只报被滤掉的键**数量**（不报名）。
- `PUT /settings` 只接受上面那五个键；`libraryDir` 涉及整套换库流程（旧库登记退场、
  业务数据搬迁、目录图标迁移），**故意不开放**，传了会 400 并说明原因。
- `POST /system/open` 的路径必须先 `canonicalize`，且落在**数据根或字体库**里；
  URL 只接受 `http(s)://`、不含空白 / 控制字符、长度 ≤ 2048。它不会启动任意 exe。

### 插件 / 运行时（`read:plugins` / `read:runtimes` / 写操作是重大操作）

```
GET  /plugins                     → { total, plugins[] }（不含任何令牌）
POST /plugins/{id}/enable         { "enabled": true }   默认 true；false = 停用
POST /plugins/install             { "path": "D:\\x\\plugin.zip" }
GET  /runtimes                    → { total, runtimes[{ kind, bundledVersion, systemVersion, pluginsUsing[] }] }
POST /runtimes/{kind}/download     kind = python | node
DELETE /runtimes/{kind}
```

- 插件安装只接受 `.zip`；更新时只覆盖代码，`config` / `secret` / `state` 原样保留，
  装完若插件在跑会自动重启。
- 启用/停用会写进 prefs（下次启动照此恢复），与界面开关同一套记忆。
- 删除运行时前会拦「有插件正在使用 / 正在运行」的情况，错误里会点名。

### 更新（`read:update` / `write:update`，写是重大操作）

```
GET  /update/check?force=true    → { ok, update: { latest, url, notes, setupUrl, sha256, … } }
POST /update/download { "url": "…", "name": "FontManager-2.5.0-setup.exe", "sha256": "…", "assetId": 0 }
POST /update/install  { "path": "<刚下载的 setup.exe>", "sha256": "…", "version": "2.5.0" }
```

- 下载强制要求 SHA-256；对不上会删文件并报错，**绝不执行**。
- `install` 会起一段等待脚本并让主程序退出（Windows 不允许覆盖运行中的 exe）。
  调用方要把「连接会被断开」当成正常结果，别重试。

### 导出（`export`）

```
POST /export/fonts  { "paths": ["<库内或系统字体路径>"], "destDir": "D:\\导出" }
POST /export/folder { "fontPath": "<字族里的一个字体>", "dest": "D:\\导出\\思源黑体.zip",
                      "familyPaths": ["…"] }
POST /export/cancel → { ok, cancelled }     取消正在跑的整库打包
```

- `/export/fonts` 只复制文件；`destDir` 必须已存在。
- 导出源只允许**字体库或系统字体目录**里的文件。
- `/export/folder` 会把该字族所在文件夹整体压成 zip（含授权书 / 说明文档）；字体直接躺在
  库根时只打包本字族。

## 权限：403 到底是谁拦的

插件跑在独立进程里，**所有能力都通过本地 API 走 HTTP**，所以「权限」不是一句口号，
而是每个请求都要过的一道闸。理解这三步，403 就不再是玄学：

```
请求 ──▶ auth 中间件 ──▶ require_perm 中间件 ──▶ handler
         （认令牌）      （查这张表放不放行）    （真正干活）
         401 在这拦       403 在这拦
```

1. **`auth`**：看 `Authorization: Bearer <apiToken>`。没有 / 令牌不存在 → **401**
   （`缺少 Authorization: Bearer <token>`）。
2. **`require_perm`**：拿 `方法 + 路径` 去权限表里查这一条要什么权限，
   再看令牌有没有 → 没有就 **403**（正文会写明缺哪一项）。
3. **handler**：这时候才解析 body、才可能因为字段不对返回 **422**。

> 关键点：权限检查是**中间件**，跑在 body 解析之前。所以**同一件事缺权限一定是 403，不会先报 422**
> —— 如果你看到 422，那说明权限是够的，问题在请求体格式。

### 权限名单

令牌的权限**就是** `plugin.json` 里 `permissions` 那一串，但要先过一遍白名单
（签发处：`plugins.rs` 调 `api::sanitize_plugin_perms`）：只发 `PERMS` 里登记过的名字，
其余一律丢掉并写一行日志。可用权限名单定义在 `src-tauri/src/api.rs` 的 `PERMS`：

| 权限 | 能做什么 | 对应端点 |
|---|---|---|
| `read:fonts` | 读字体 / 字族清单、启用状态、字族详情 / 授权 / 覆盖 | `GET /fonts`、`/fonts/families`、`/fonts/{family}`、`/fonts/{family}/license`、`/fonts/{family}/coverage` |
| `write:fonts` | **启用 / 停用 / 重扫**（改的是系统级状态） | `POST /fonts/activate`、`/deactivate`、`/scan` |
| `read:library` | 看字体库根目录、库清单、字面 / 字族数 | `GET /library` |
| `write:library` | **安装 / 卸载字体、归置重复字体**（动的是库里的文件） | `POST /fonts/install`、`/fonts/uninstall`、`/library/dedupe`、`/library/restore-deduped` |
| `read:trash` | 看回收站条目 | `GET /trash` |
| `write:trash` | **还原 / 永久删除 / 清空回收站** | `POST /trash/restore`、`DELETE /trash/{id}`、`DELETE /trash` |
| `read:online` | 读在线字体目录 / 详情 / 允许的主机 | `GET /online/catalogue`、`/online/families/{id}`、`/online/hosts` |
| `write:online` | **下载在线字族**（写暂存区、走网络） | `POST /online/download` |
| `read:settings` | 读设置（敏感项已滤除）、能力清单、系统路径 | `GET /settings`、`/features`、`/system/paths` |
| `write:settings` | **改白名单设置项** | `PUT /settings` |
| `read:plugins` | 看插件清单与运行状态 | `GET /plugins` |
| `write:plugins` | **启用 / 停用 / 安装插件**（会拉起进程） | `POST /plugins/{id}/enable`、`/plugins/install` |
| `read:runtimes` | 看插件运行时状态 | `GET /runtimes` |
| `write:runtimes` | **下载 / 删除插件运行时** | `POST /runtimes/{kind}/download`、`DELETE /runtimes/{kind}` |
| `read:update` | 检查更新 | `GET /update/check` |
| `write:update` | **下载 / 静默安装更新**（install 会让程序退出） | `POST /update/download`、`/update/install` |
| `open:external` | 用系统程序打开**数据根 / 字体库内**的路径或 http(s) URL | `POST /system/open` |
| `read:snapshot` | 看方案快照列表 | `GET /snapshots` |
| `write:snapshot` | 建 / 删 / 应用 / 清空快照 | `POST /snapshots`、`DELETE /snapshots/{name}`、`POST /snapshots/{name}/apply`（`mode=switch\|merge`）、`POST /snapshots/{name}/clear` |
| `read:snapshot`（读单个） | 导出 / 复制一份快照的完整条目 | `GET /snapshots/{name}` |
| `read:curation` | 读标签 / 备注 / 评分 / 收藏 / 标签分组 / 字体分组 | `GET /curation`、`/tags`、`/tag-groups`、`/collections` |
| `write:curation` | 改上面这些 | `PUT /curation/{note,rating,favorite,tags}`、`PUT / DELETE /tags/{name}`、`DELETE /tags/{name}/fonts`（只摘关联、标签保留）、`POST / PUT / DELETE /tag-groups[/{name}]`、`POST / PUT / DELETE /collections[/{name}]` |
| `export` | 打包导出、单文件导出、导出进度、取消 | `POST /export/pack`、`/export/fonts`、`/export/folder`、`/export/cancel`、`GET /jobs/{id}` |
| `import` | 导入字体包 | `POST /import` |
| `write:apply` | **把字体套用到 Photoshop / Illustrator / CorelDRAW**（会去驱动别人的软件） | `POST /fonts/apply` |
| `read:apps` | 问「现在最近在用的是哪个设计软件」 | `GET /apps/active` |

**`*` 不等于全权，插件写了也拿不到**（1.9.2 起）：签发时按上表白名单过滤，`*` 和拼错的
权限名会被直接丢掉，`activation.log` 里留一行「申报了不受支持的权限 […]，已忽略」。
想用某个端点就把表里对应的名字写上；写错了的表现是「接口 403 + 日志里有告警」，
而不是悄悄拿到更多权限。设置页插件卡上显示的是**实际生效**的权限，不是 manifest 原文。

### 少了权限怎么办

改**插件自己**的 `plugin.json`，把它加到 `permissions` 里，然后设置 → 插件 →
「重新扫描」（或关掉开关再打开）——令牌是启用时签发的，改完不重启不会变：

```json
{
  "permissions": ["read:fonts", "write:fonts"]
}
```

**不需要改 FontManager**。权限表是主程序的固定白名单，只要表里有这一项、你申报了，就能用。

### 怎么自查

`GET /api/v1/health` 返回的 `permissions` 是**当前这枚令牌**的真实权限，
`tokenName` 是令牌名，`allPermissions` 才是全部可用权限的清单。插件启动时打一行日志对比一下，
比猜快得多：

```python
health = api_get("/health")
log(f"我是「{health['tokenName']}」，权限：{health['permissions']}")
```

### 给主程序加新接口的规矩（改 FontManager 的人看）

新增一个 API 要**成套**改这几处，漏了第 2 步那道口子就对所有已登录令牌**默认放行**：

1. `api.rs::routes()` 里注册路径（`.route("/api/v1/…", get(...))`）；
2. `api.rs::perm_for()` 里加一行 `方法 + 路径 → 权限名`；
3. `PERMS` 里没有合适的权限名，就新增一个，并同步这张表；
4. 写操作还要判断是否进 `DANGEROUS_PERMS`（要过「重大操作」两道闸的写进，只读 / 可逆的不进）；
5. `api.rs::ROUTE_DOCS` 里补一条 `{ method, path, summary }`（`/routes` 的数据源与
   单测的比对基准）；
6. 本文件上面的权限表与端点表补一行。

`perm_for` 是个 `match`，**从上往下取第一条命中的**，顺序很要紧：`GET /snapshots` 必须写在
`_ if p.starts_with("/snapshots")` 之前，否则「查快照」会被「写快照」那条吃掉。
`POST /fonts/apply` 同理 —— 它必须写在 `POST if p.starts_with("/fonts/")` 之前，
否则会拿到 `write:fonts`（能改系统字体表的权限）而不是 `write:apply`。
2.5 的 `/fonts/install`、`/fonts/uninstall` 也一样：它们必须是 `write:library`，
不能被字体前缀规则吃掉。

默认分支 `_ => None` 是**不校验**，只在 `/health`、`/routes` 这种明确无害的端点上留口子。
钉住这些约定的单测（都在 `api.rs` 的 `tests` 里）：

| 单测 | 钉住什么 |
|---|---|
| `every_route_is_gated` | 每条静态路由都要有权限，或显式进 `EXEMPT` |
| `new_route_perms_are_precise` | 2.5 新端点的权限精确命中，不被前缀规则吃掉 |
| `dangerous_perms_include_new_writes` | 新增写权限都在 `DANGEROUS_PERMS` 里 |
| `route_docs_cover_every_static_route` | `ROUTE_DOCS` 与 `routes()` 一一对应（不多不少） |
| `routes_endpoint_matches_gate_table` | `/routes` 每条记录的 `perm` / `dangerous` 与闸门一致；`/health` 带 `apiVersion` / `routeCount` |

> 加端点时**不要**顺手开放「任意路径读写 / 执行」类能力：`read_text_file` /
> `write_text_file` / `write_binary_file` / `plugin_invoke` / 任意 exe 启动都不属于插件 API
> 的范围。需要打开文件就走 `POST /system/open`（有数据根 / 字体库的路径闸门）。


## 调试

- 插件 stdout / stderr 全部进 `%APPDATA%\FontManager\activation.log`（`[plugin:<id>]` 前缀）；
- 启用后 1 秒的存活体检也会写日志，「刚启用就退出」多半能在里面看到退出码；
- 装好后设置 → 插件 →「重新扫描」刷新清单与右键菜单。
