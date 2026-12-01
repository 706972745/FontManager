//! 本地 HTTP API：只监听 127.0.0.1，Bearer 令牌鉴权，默认关闭。
//!
//! 设计要点（与路线图 §3 阶段 ② 一致）：
//! - **只绑回环**：局域网 / 外网看不见；端口由系统随机分配，写进
//!   `api.json`（含端口 + 令牌），外部程序读它发现服务。2.1.5 起这个文件在
//!   「数据根」下（默认 `<安装目录>\data\api.json`，路径只从 `store::api_json_path` 拼）。
//! - **默认关闭**：设置页开关关掉就根本不起监听（`netstat` 查不到）。
//! - **令牌**：主令牌在设置页可看 / 可重置；插件拿到的是**受限令牌**（按 permissions 过滤路由）。
//! - **危险写**（卸载 / 清空 / 覆盖导入）默认拒绝，需在设置里单独勾选。
//! - 所有业务逻辑都走 `crate::services`，不在这里重写一遍。

use crate::adobe;
use crate::services::{self, fonts, snapshot};
use crate::store::{self, Store};
use axum::{
    extract::{DefaultBodyLimit, Extension, Path as AxPath, Query, Request, State},
    http::{HeaderMap, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post, put},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::net::{Ipv4Addr, SocketAddr, TcpListener};
use std::sync::{Arc, Mutex, OnceLock};

// ───────────────────────────── 共享状态 ─────────────────────────────

#[derive(Clone, Debug)]
pub struct Scope {
    pub name: String,
    /// `*` = 全权；其余是细粒度权限，见 [`PERMS`]
    pub perms: Vec<String>,
}

impl Scope {
    pub fn full(name: &str) -> Self {
        Self {
            name: name.into(),
            perms: vec!["*".into()],
        }
    }
    pub fn allow(&self, need: &str) -> bool {
        self.perms.iter().any(|p| p == "*" || p == need)
    }
}

/// API 版本。写进 `/health` 与 `/routes`，客户端据此判断宿主支持哪些能力。
pub const API_VERSION: &str = "1";

/// 权限名单（插件 manifest 里写这些字符串）
pub const PERMS: &[&str] = &[
    "read:fonts",
    "write:fonts",
    "read:snapshot",
    "write:snapshot",
    "read:curation",
    "write:curation",
    "export",
    "import",
    // 1.9.11：把字体套用到 PS / AI / CDR（会去驱动别人的软件，单列一项）
    "write:apply",
    // 1.9.11：问「现在最近在用的是哪个设计软件」，给插件的「自动」项用
    "read:apps",
    // ── 2.5：插件需要的字体库 / 回收站 / 在线库 / 设置 / 插件 / 运行时 / 更新 ──
    "read:library",
    "write:library",
    "read:trash",
    "write:trash",
    "read:online",
    "write:online",
    "read:settings",
    "write:settings",
    "read:plugins",
    "write:plugins",
    "read:runtimes",
    "write:runtimes",
    "read:update",
    "write:update",
    // 用系统程序打开「数据根 / 字体库内」的路径或 http(s) URL。
    // 有路径闸门，不动字体、不改系统状态，所以不算重大操作。
    "open:external",
];

/// 插件 manifest 申报的权限 → 实际签发的权限（保留项, 被丢掉的原样）。
///
/// 为什么必须过这一道：[`Scope::allow`] 认 `*` 通配（主令牌用它表示全权），而插件令牌
/// 原本是 `manifest.permissions` 原样照抄的 —— 插件在 `plugin.json` 里写
/// `"permissions": ["*"]` 就能拿到整张权限表，分级形同虚设。这里只放行 [`PERMS`]
/// 登记过的名字：`*` 与拼错的名字一律丢掉并回报，由调用方记日志。
///
/// 顺带做去重与 trim，免得 `" read:fonts"` 这种手写空格被当成未知权限。
pub fn sanitize_plugin_perms(declared: &[String]) -> (Vec<String>, Vec<String>) {
    let mut keep: Vec<String> = Vec::new();
    let mut dropped: Vec<String> = Vec::new();
    for raw in declared {
        let p = raw.trim();
        if p == "*" || !PERMS.contains(&p) {
            dropped.push(raw.clone());
            continue;
        }
        if !keep.iter().any(|k| k == p) {
            keep.push(p.to_string());
        }
    }
    (keep, dropped)
}

#[derive(Debug, Clone, Default)]
pub struct Cfg {
    pub enabled: bool,
    pub port: u16,
    /// 用户指定的端口；0 = 自动挑一个空闲端口
    pub want_port: u16,
    pub token: String,
    pub dangerous: bool,
    /// 被单独授权做「重大操作」的客户端：`api`（本地脚本）/ `mcp` / 插件 id。
    /// 总开关 `dangerous` 关着时这里一律无效 —— 两道闸是「与」的关系。
    pub allow: std::collections::HashSet<String>,
}

pub struct Hub {
    pub store: Store,
    pub cfg: Mutex<Cfg>,
    pub tokens: Mutex<HashMap<String, Scope>>,
    task: Mutex<Option<tauri::async_runtime::JoinHandle<()>>>,
    scan_lock: Mutex<bool>,
}

fn hub_cell() -> &'static OnceLock<Arc<Hub>> {
    static HUB: OnceLock<Arc<Hub>> = OnceLock::new();
    &HUB
}

pub fn hub() -> Option<Arc<Hub>> {
    hub_cell().get().cloned()
}

/// 应用启动时调一次（幂等）：建 Hub、登记主令牌，然后按 prefs 决定要不要起服务。
pub fn init(store: Store) {
    if hub_cell().set(Arc::new(Hub {
        store,
        cfg: Mutex::new(Cfg::default()),
        tokens: Mutex::new(HashMap::new()),
        task: Mutex::new(None),
        scan_lock: Mutex::new(false),
    })).is_err() {
        return;
    }
    apply_prefs();
}

fn prefs_of(hub: &Hub) -> Value {
    hub.store
        .0
        .lock()
        .map(|s| s.prefs.clone())
        .unwrap_or(Value::Null)
}

fn prefs_bool(prefs: &Value, key: &str) -> bool {
    prefs.get(key).and_then(|v| v.as_bool()).unwrap_or(false)
}

/// 端口口径：0 或缺失 = 自动；超出 1024..=65535 的一律当自动（1024 以下要提权，别答应）
pub fn normalize_port(v: Option<i64>) -> u16 {
    match v {
        Some(n) if (1024..=65535).contains(&n) => n as u16,
        _ => 0,
    }
}

fn prefs_port(prefs: &Value, key: &str) -> u16 {
    normalize_port(prefs.get(key).and_then(|v| v.as_i64()))
}

fn prefs_str(prefs: &Value, key: &str) -> Option<String> {
    prefs
        .get(key)
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

/// 读 prefs 决定：起 / 停 / 用新令牌重起。设置页改完、启动时都走这里。
/// 清掉上一个进程留下的 `api.json`。
///
/// 正常退出会走 `RunEvent::Exit` → `stop()` → 删文件；但任务管理器强杀、蓝屏、
/// 断电都走不到那里，文件会带着端口和令牌一直留在数据目录里。下一个进程
/// 要是没开 API，这份残留就再没人管了，客户端照着它连只会得到「拒绝连接」。
fn cleanup_stale() {
    let path = api_json_path();
    let Ok(text) = std::fs::read_to_string(&path) else { return };
    let stale = match serde_json::from_str::<serde_json::Value>(&text) {
        Ok(v) => v.get("pid").and_then(|p| p.as_u64()) != Some(std::process::id() as u64),
        // 文件坏了也算残留
        Err(_) => true,
    };
    if stale {
        let _ = std::fs::remove_file(&path);
    }
}

pub fn apply_prefs() {
    cleanup_stale();
    let Some(hub) = hub() else { return };
    let prefs = prefs_of(&hub);
    let enabled = prefs_bool(&prefs, "apiEnabled");
    let dangerous = prefs_bool(&prefs, "apiDangerous");
    let allow: std::collections::HashSet<String> = prefs
        .get("apiDangerousAllow")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|x| x.as_str())
                .map(|x| x.trim().to_ascii_lowercase())
                .filter(|x| !x.is_empty())
                .collect()
        })
        .unwrap_or_default();
    let want_port = prefs_port(&prefs, "apiPort");
    let token = prefs_str(&prefs, "apiToken").unwrap_or_default();
    let token = if token.is_empty() {
        // 第一次开启：生成一个 32 位十六进制令牌并写回 prefs
        let fresh = new_token();
        if let Ok(mut state) = hub.store.0.lock() {
            if let Some(p) = state.prefs.as_object_mut() {
                p.insert("apiToken".into(), json!(fresh));
            }
            // 只动 prefs：别为了一个令牌把 1.7 MB 的字体库数据重写一遍
            let _ = store::save_prefs(&state);
        }
        fresh
    } else {
        token
    };

    {
        let Ok(mut cfg) = hub.cfg.lock() else { return };
        // 令牌换了 / 开关变了 → 重启监听
        let need_restart =
            cfg.port == 0 || cfg.token != token || cfg.enabled != enabled || cfg.want_port != want_port;
        cfg.enabled = enabled;
        cfg.dangerous = dangerous;
        cfg.allow = allow;
        cfg.want_port = want_port;
        if cfg.token != token {
            cfg.token = token.clone();
        }
        drop(cfg);
        if need_restart {
            stop();
            if enabled {
                // 起不来（端口被占 / 路由写错）不能把整个软件带崩：吞掉 panic，退回关闭态
                let hub_for_start = hub.clone();
                let started = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    start_server(&hub_for_start)
                }));
                match started {
                    Ok(Ok(_)) => {}
                    Ok(Err(e)) => {
                        crate::diag::log(&format!("[api] 启动失败：{e}"));
                        if let Ok(mut cfg) = hub.cfg.lock() {
                            cfg.enabled = false;
                            cfg.port = 0;
                        }
                    }
                    Err(_) => {
                        crate::diag::log("[api] 启动时 panic，已停用本地 API");
                        if let Ok(mut cfg) = hub.cfg.lock() {
                            cfg.enabled = false;
                            cfg.port = 0;
                        }
                    }
                }
            }
        }
    }
    // 令牌表：主令牌全权（显式 drop 掉 guard：它借的是 hub，别让它活过函数尾）
    let registered = hub.tokens.lock().map(|mut t| t.insert(token, Scope::full("app")));
    drop(registered);

    // 开关切换不触发重启（上面的 `need_restart` 只看端口 / 令牌 / enabled），
    // 所以危险操作标志得在这里补写进 api.json，否则文件一直停在启动时的值（N3）。
    if enabled && current_port() != 0 {
        sync_api_json_dangerous(dangerous);
    }
}

/// 当前实际监听端口；没在跑就是 0
pub fn current_port() -> u16 {
    hub()
        .and_then(|h| h.cfg.lock().ok().map(|c| c.port))
        .unwrap_or(0)
}

pub fn stop() {
    let Some(hub) = hub() else { return };
    if let Ok(mut task) = hub.task.lock() {
        if let Some(h) = task.take() {
            h.abort();
        }
    }
    if let Ok(mut cfg) = hub.cfg.lock() {
        cfg.port = 0;
    }
    let _ = std::fs::remove_file(api_json_path());
}

pub fn is_running() -> bool {
    hub()
        .and_then(|h| h.cfg.lock().ok().map(|c| c.enabled && c.port != 0))
        .unwrap_or(false)
}

/// 随机令牌。
///
/// **不要用 `DefaultHasher`**：它的 key 是编译期固定的，同样的输入永远得到同样的输出，
/// 攻击者只要知道进程 id 和大致启动时间就能枚举出令牌（2026-11-10 审查发现）。
/// `RandomState` 的 key 由操作系统在进程启动时随机播种（Windows 走 `ProcessPrng`），
/// 拿它做两轮哈希、各取 64 位，本地回环鉴权够用，也不必为此引入 rand。
/// 一次性会话 key / 令牌都从这里来（面板会话也用它 —— 见 workshop.rs）。
pub(crate) fn random_hex() -> String {
    use std::hash::{BuildHasher, Hash, Hasher};
    use std::sync::atomic::{AtomicU64, Ordering};
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let mut out = String::with_capacity(32);
    for _ in 0..2 {
        let mut h = std::collections::hash_map::RandomState::new().build_hasher();
        services::now_ms().hash(&mut h);
        std::process::id().hash(&mut h);
        COUNTER.fetch_add(1, Ordering::Relaxed).hash(&mut h);
        out.push_str(&format!("{:016x}", h.finish()));
    }
    out
}

fn new_token() -> String {
    random_hex()
}

/// 插件专用的受限令牌（由 `plugins` 模块签发，权限来自 manifest）
pub fn new_plugin_token() -> String {
    random_hex()
}

fn api_json_path() -> std::path::PathBuf {
    // 2.1.5：跟着数据根走。插件 / MCP 客户端是靠这个文件发现服务的，
    // 所以设置页与报错文案都必须拿同一个函数的结果去拼，别再手写路径。
    store::data_root().join("api.json")
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ApiDoc<'a> {
    port: u16,
    token: &'a str,
    base: String,
    version: &'a str,
    dangerous: bool,
    started_at: u64,
    /// 写这份文件的进程 id。软件被强杀时 api.json 会留下来，
    /// 客户端（MCP / 插件）可以先对一下 pid 再决定要不要连。
    pid: u32,
}

fn write_api_json(port: u16, token: &str, dangerous: bool) {
    let doc = ApiDoc {
        port,
        token,
        base: format!("http://127.0.0.1:{port}/api/v1"),
        version: env!("CARGO_PKG_VERSION"),
        dangerous,
        started_at: services::now_ms(),
        pid: std::process::id(),
    };
    let _ = std::fs::create_dir_all(store::data_root());
    if let Ok(text) = serde_json::to_string_pretty(&doc) {
        let _ = std::fs::write(api_json_path(), text);
    }
}

/// 只改 `dangerous` 一个字段，返回是否真的改写（幂等）。
///
/// `startedAt` 的语义是「这个进程开始监听的时间」，切换开关**不是**重启，
/// 不能把它刷成现在 —— 客户端靠 `pid` + `startedAt` 判断是不是同一个实例。
/// 所以这里不走 [`write_api_json`]（它会重写整份文件），而是就地补一个键。
fn upsert_api_json_dangerous(path: &std::path::Path, dangerous: bool) -> Result<bool, String> {
    let text = match std::fs::read_to_string(path) {
        Ok(t) => t,
        // 没在监听时 `stop()` 会把文件删掉：不存在 = 无事可做，不是错误
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(e) => return Err(format!("读 {} 失败：{e}", path.display())),
    };
    let mut doc: Value =
        serde_json::from_str(&text).map_err(|e| format!("{} 不是合法 JSON：{e}", path.display()))?;
    if doc.get("dangerous").and_then(Value::as_bool) == Some(dangerous) {
        return Ok(false);
    }
    doc["dangerous"] = Value::Bool(dangerous);
    let out = serde_json::to_string_pretty(&doc).map_err(|e| e.to_string())?;
    std::fs::write(path, out).map_err(|e| format!("写 {} 失败：{e}", path.display()))?;
    Ok(true)
}

fn sync_api_json_dangerous(dangerous: bool) {
    if let Err(e) = upsert_api_json_dangerous(&api_json_path(), dangerous) {
        // 不让「同步一个字段」失败把设置页整个打断，但也不许静默：留痕给排障
        crate::diag::log(&format!("[api] api.json 的 dangerous 未同步：{e}"));
    }
}

// ───────────────────────────── 启停 ─────────────────────────────

fn start_server(hub: &Arc<Hub>) -> Result<u16, String> {
    let (token, dangerous, want_port) = {
        let cfg = hub.cfg.lock().map_err(|e| e.to_string())?;
        (cfg.token.clone(), cfg.dangerous, cfg.want_port)
    };
    // 用户指定了端口就先试那个；被占用（常见：另一个实例、别的开发服务）就退回随机，
    // 宁可端口跟设置里写的不一样，也不能让「开启本地 API」直接失败。
    let bind = |port: u16| TcpListener::bind(SocketAddr::from((Ipv4Addr::LOCALHOST, port)));
    let listener = if want_port > 0 {
        match bind(want_port) {
            Ok(l) => l,
            Err(e) => {
                crate::diag::log(&format!(
                    "[api] 端口 {want_port} 绑定失败（{e}），改用随机端口"
                ));
                bind(0).map_err(|e| format!("绑定 127.0.0.1:0 失败：{e}"))?
            }
        }
    } else {
        bind(0).map_err(|e| format!("绑定 127.0.0.1:0 失败：{e}"))?
    };
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;

    // 后 layer 的更靠外：请求依次经过 auth（认令牌）→ require_perm（查权限）→ handler
    let app = routes()
        .layer(middleware::from_fn(require_perm))
        .layer(middleware::from_fn_with_state(hub.clone(), auth));
    let app = app.with_state(hub.clone());

    let handle = tauri::async_runtime::spawn(async move {
        let listener = match tokio::net::TcpListener::from_std(listener) {
            Ok(l) => l,
            Err(e) => {
                crate::diag::log(&format!("[api] 监听转换失败：{e}"));
                return;
            }
        };
        if let Err(e) = axum::serve(listener, app).await {
            crate::diag::log(&format!("[api] 服务退出：{e}"));
        }
    });

    if let Ok(mut t) = hub.task.lock() {
        *t = Some(handle);
    }
    if let Ok(mut cfg) = hub.cfg.lock() {
        cfg.port = port;
        cfg.enabled = true;
    }
    write_api_json(port, &token, dangerous);
    crate::diag::log(&format!("[api] 已监听 http://127.0.0.1:{port}/api/v1"));
    Ok(port)
}

// ───────────────────────────── 路由 ─────────────────────────────

/// 路径 + 方法 → 这条路由需要的权限（`None` = 只需令牌，不要额外权限）。
///
/// 为什么放在中间件里而不是各 handler 开头：带 `Json<T>` 的 handler，axum 会**先解析
/// body** 再进函数体 —— 没权限的请求会先撞上反序列化错误返回 422，让人以为「参数写错了」，
/// 还会把「接口存在」暴露出去。放在中间件里就是「先鉴权、再解析」。
fn perm_for(method: &str, path: &str) -> Option<&'static str> {
    let p = path.strip_prefix("/api/v1").unwrap_or(path);
    match method {
        // 探活与接口目录：只要令牌。`/routes` 本身只描述「有哪些端点」，
        // 不含任何数据；插件拿它做能力发现，不需要额外权限。
        _ if p == "/health" || p == "/routes" => None,

        // ── 字体 ──
        // 精确匹配必须排在下面那条前缀规则之前：match 是自上而下取第一条命中的，
        // 反过来写的话 /fonts/apply 会被 starts_with("/fonts/") 吃掉，
        // 拿到 write:fonts 而不是 write:apply（两个权限的分量完全不同）。
        "GET" if p == "/fonts" || p == "/fonts/families" => Some("read:fonts"),
        "POST" if p == "/fonts/apply" => Some("write:apply"),
        // 安装 / 卸载动的是字体库里的文件：权限归 write:library（重大操作），
        // 同样必须排在前缀规则前面，否则会被 write:fonts 吃掉。
        "POST" if p == "/fonts/install" || p == "/fonts/uninstall" => Some("write:library"),
        "POST" if p.starts_with("/fonts/") => Some("write:fonts"),
        // `/fonts/{family}` 与 `/fonts/{family}/license|coverage` 的族名是路径参数，
        // 只能按前缀判定；`/fonts/families` 已在上面精确命中。
        "GET" if p.starts_with("/fonts/") => Some("read:fonts"),
        // 兜底：其余方法落到字体写权限，绝不回落到 `None`（默认放行）。
        _ if p.starts_with("/fonts") => Some("write:fonts"),

        "GET" if p == "/apps/active" => Some("read:apps"),

        // ── 字体库 ──
        "GET" if p == "/library" => Some("read:library"),
        _ if p.starts_with("/library") => Some("write:library"),

        // ── 回收站 ──
        "GET" if p == "/trash" => Some("read:trash"),
        _ if p.starts_with("/trash") => Some("write:trash"),

        // ── 标签 / 标签分组 / 字体分组 ──
        // 这三样都是「整理数据」，与 `/curation/*` 同一类，复用 curation 权限，
        // 不再新增 read:tags / write:tags 之类的碎权限。
        "GET" if p == "/tags" => Some("read:curation"),
        _ if p.starts_with("/tags") => Some("write:curation"),
        "GET" if p == "/tag-groups" => Some("read:curation"),
        _ if p.starts_with("/tag-groups") => Some("write:curation"),
        "GET" if p == "/collections" => Some("read:curation"),
        // 分组应用（切换 / 合并）动的是系统字体启用状态：按 write:fonts 算，且属重大操作。
        // 必须排在前缀规则前面，否则会被 write:curation 吃掉 —— 那等于给了插件绕过
        // 「重大操作」两道闸的写系统字体能力。
        "POST" if p.starts_with("/collections/") && p.ends_with("/apply") => Some("write:fonts"),
        _ if p.starts_with("/collections") => Some("write:curation"),

        "GET" if p == "/snapshots" => Some("read:snapshot"),
        // 读单个快照是**读**：2.9.2 加这个端点时漏了这一条，落到下面的兜底变成
        // write:snapshot，于是「只想导出一份快照」也要过「重大操作」授权 ——
        // 实机上表现为勾了插件、用握手令牌仍然 403。GET 必须排在兜底之前。
        "GET" if p.starts_with("/snapshots/") => Some("read:snapshot"),
        _ if p.starts_with("/snapshots") => Some("write:snapshot"),
        "GET" if p == "/curation" => Some("read:curation"),
        _ if p.starts_with("/curation") => Some("write:curation"),

        // ── 在线库 ──
        "GET" if p.starts_with("/online") => Some("read:online"),
        _ if p.starts_with("/online") => Some("write:online"),

        // ── 设置 / 系统 ──
        // `POST /system/open` 要排在 GET 规则之前：它带的不是 read:settings。
        "POST" if p == "/system/open" => Some("open:external"),
        "GET" if p == "/settings" || p == "/features" || p.starts_with("/system/") => {
            Some("read:settings")
        }
        "PUT" if p == "/settings" => Some("write:settings"),
        // 兜底：将来若加了别的 /system/ 或 /settings 写接口，默认按设置写权限拦，
        // 不再静默放行。
        _ if p == "/settings" || p == "/features" || p.starts_with("/system/") => {
            Some("write:settings")
        }

        // ── 插件 / 运行时 ──
        "GET" if p.starts_with("/plugins") => Some("read:plugins"),
        _ if p.starts_with("/plugins") => Some("write:plugins"),
        "GET" if p.starts_with("/runtimes") => Some("read:runtimes"),
        _ if p.starts_with("/runtimes") => Some("write:runtimes"),

        // ── 更新 ──
        "GET" if p == "/update/check" => Some("read:update"),
        _ if p.starts_with("/update") => Some("write:update"),

        // ── 导出 / 导入 ──
        "POST"
            if p == "/export/pack"
                || p == "/export/fonts"
                || p == "/export/folder"
                || p == "/export/cancel" =>
        {
            Some("export")
        }
        "GET" if p.starts_with("/jobs/") => Some("export"),
        "POST" if p == "/import" => Some("import"),
        _ => None,
    }
}

/// 「重大操作」：会改字体库 / 系统字体状态 / 插件运行环境的那些权限。
///
/// 读、导出、套用到设计软件、写标签/评分这些都不算 —— 它们要么只读，
/// 要么可逆、不碰字体文件本身。真正要拦的是：启用/停用/重扫（改系统字体表）、
/// 导入（往库里写文件）、应用快照（批量改启用状态），以及 2.5 起放开的
/// 字体库 / 回收站 / 在线库 / 设置 / 插件 / 运行时 / 更新这些写操作。
pub const DANGEROUS_PERMS: &[&str] = &[
    "write:fonts",
    "import",
    "write:snapshot",
    "write:library",
    "write:trash",
    "write:online",
    "write:plugins",
    "write:runtimes",
    "write:settings",
    "write:update",
];

pub fn is_dangerous(perm: &str) -> bool {
    DANGEROUS_PERMS.contains(&perm)
}

/// 请求是谁发的。
///
/// 插件令牌的名字就是插件 id（签发时写死的，客户端改不了）；
/// 本地 API 脚本和 MCP 共用主令牌，靠 `x-zfm-client: mcp` 这个请求头区分 ——
/// 头可以伪造，但它只影响「单独授权」这一层，总开关仍然拦在前面。
pub fn client_name(scope: &Scope, headers: &axum::http::HeaderMap) -> String {
    if scope.name != "app" {
        // 插件令牌的名字是 `plugin:<id>`（plugins.rs 签发时写死），而设置页「允许谁做重大操作」
        // 与 prefs 里存的是裸 id —— 这里必须剥掉前缀，否则 class 会拆成 `plugin`，永远匹配不上。
        let raw = scope.name.trim();
        let raw = raw.strip_prefix("plugin:").unwrap_or(raw);
        // 插件 id 原样大写（`FM-ADOBE-FONT`），判权与存储统一用小写。
        return raw.to_ascii_lowercase();
    }
    let raw = headers
        .get("x-zfm-client")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    match normalize_client(raw) {
        // 带名字的：`mcp:claude` / `api:backup-script`，可以逐个授权
        Some(name) if name == "mcp" || name.starts_with("mcp:") => name,
        Some(name) if name == "api" || name.starts_with("api:") => name,
        // 没带 / 带了不认识的值：算「本地 API 脚本」
        _ => "api".to_string(),
    }
}

/// 客户端标识只允许小写字母数字与 `- _ . :`，最长 48 —— 它会进 prefs、进日志、进设置页，
/// 不洗一遍就可能带着控制字符或超长串进去。
fn normalize_client(raw: &str) -> Option<String> {
    let s = raw.trim().to_ascii_lowercase();
    if s.is_empty() || s.chars().count() > 48 {
        return None;
    }
    if !s
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ':'))
    {
        return None;
    }
    Some(s)
}

/// 这个客户端被授权了吗。
///
/// - 精确命中：`mcp:claude` 勾了就是它；
/// - **类级别**：勾了 `mcp` 或 `mcp:*` = 允许所有 MCP（含带名字的），
///   这样「好几个 MCP 客户端」默认一个开关全管住，想细分再单独勾名字。
///
/// 比较一律大小写不敏感：插件 id 天生大写（`FM-ADOBE-FONT`），prefs 里存的是小写，
/// 历史 prefs 里还可能留着混合大小写的老值 —— 逐项 `eq_ignore_ascii_case` 把这三代写法兜住。
fn client_allowed(cfg: &Cfg, who: &str) -> bool {
    let who = who.trim().to_ascii_lowercase();
    let has = |want: &str| cfg.allow.iter().any(|x| x.eq_ignore_ascii_case(want));
    if has(&who) {
        return true;
    }
    if let Some((class, _)) = who.split_once(':') {
        return has(class) || has(&format!("{class}:*"));
    }
    false
}

fn dangerous_gate(scope: &Scope, headers: &axum::http::HeaderMap) -> Result<(), Response> {
    let Some(hub) = hub() else {
        return Err(fail(StatusCode::INTERNAL_SERVER_ERROR, "本地 API 还没初始化"));
    };
    let cfg = hub.cfg.lock().map(|c| c.clone()).unwrap_or_default();
    if !cfg.dangerous {
        return Err(fail(
            StatusCode::FORBIDDEN,
            "这是「重大操作」，当前被拦下了：先在 设置 → 本地 API 里打开「允许危险操作」",
        ));
    }
    let who = client_name(scope, headers);
    if client_allowed(&cfg, &who) {
        return Ok(());
    }
    // 用主令牌调进来时身份一律算 `api`：此时「按插件 ID 勾选」永远不会命中 ——
    // 2026-12-01 的真实报障就是「明明勾了 FM-FONT-SNIFF，还是 403，报错里写着 api」。
    // 这条错误必须自己把原因说清，否则用户只会一遍遍重勾同一个插件。
    let hint = if who == "api" {
        "（这次请求用的是主令牌 data/api.json，身份按「api」算；插件应该用启动握手时下发的 apiToken，\
         主令牌只给本机脚本用）"
    } else {
        ""
    };
    Err(fail(
        StatusCode::FORBIDDEN,
        format!(
            "「{who}」没有重大操作授权 —— 到 设置 → 本地 API →「允许谁做重大操作」里单独勾选它{hint}"
        ),
    ))
}

/// 权限闸门：`auth` 之后跑，handler 之前跑
async fn require_perm(req: Request, next: Next) -> Response {
    let Some(scope) = req.extensions().get::<Scope>().cloned() else {
        // 走到这里说明 auth 没挂上（配置问题），当未授权处理而不是放行
        return fail(StatusCode::UNAUTHORIZED, "缺少有效令牌");
    };
    if let Some(need) = perm_for(req.method().as_str(), req.uri().path()) {
        if !scope.allow(need) {
            return fail(
                StatusCode::FORBIDDEN,
                format!(
                    "令牌「{}」没有「{need}」权限。插件要这项能力，就在它的 plugin.json 的 permissions 里加上",
                    scope.name
                ),
            );
        }
        // 重大操作：总开关 + 单独授权，两道闸都要过
        if is_dangerous(need) {
            if let Err(r) = dangerous_gate(&scope, req.headers()) {
                return r;
            }
        }
    }
    next.run(req).await
}

/// `/routes` 的一条静态说明。
///
/// 这张表**只记「方法 + 路径 + 一句话」**，权限与是否危险不在这里手写 ——
/// 出参时现调 [`perm_for`] / [`is_dangerous`]，避免两处各写一份、改了一处忘另一处。
/// 它与 `routes()` 的一致性由单测 `route_docs_cover_every_static_route` 钉住：
/// 新增了路由却没进这张表，测试会立刻变红。
struct RouteDoc {
    method: &'static str,
    path: &'static str,
    summary: &'static str,
}

const ROUTE_DOCS: &[RouteDoc] = &[
    // 探活 / 发现
    RouteDoc { method: "GET", path: "/api/v1/health", summary: "探活：版本、端口、权限、字族数与 routeCount" },
    RouteDoc { method: "GET", path: "/api/v1/routes", summary: "本接口目录（方法 / 路径 / 权限 / 是否重大操作）" },
    // 字体
    RouteDoc { method: "GET", path: "/api/v1/fonts", summary: "分页查询字面（q / family / license / limit / offset）" },
    RouteDoc { method: "GET", path: "/api/v1/fonts/families", summary: "全部字族名" },
    RouteDoc { method: "POST", path: "/api/v1/fonts/activate", summary: "按路径或字族启用" },
    RouteDoc { method: "POST", path: "/api/v1/fonts/deactivate", summary: "按路径或字族停用" },
    RouteDoc { method: "POST", path: "/api/v1/fonts/scan", summary: "重扫字体库（30 秒节流）" },
    RouteDoc { method: "POST", path: "/api/v1/fonts/apply", summary: "把字体套用到 PS / AI / CorelDRAW" },
    RouteDoc { method: "GET", path: "/api/v1/apps/active", summary: "最近在用的设计软件" },
    RouteDoc { method: "GET", path: "/api/v1/fonts/{family}", summary: "字族详情：字面清单 + 目录版权判定" },
    RouteDoc { method: "GET", path: "/api/v1/fonts/{family}/license", summary: "字族授权：分类、判定原文与授权文件" },
    RouteDoc { method: "GET", path: "/api/v1/fonts/{family}/coverage", summary: "字族字符覆盖：汉字档位与码位统计" },
    RouteDoc { method: "POST", path: "/api/v1/fonts/install", summary: "安装字体到字体库（copy / move / link）" },
    RouteDoc { method: "POST", path: "/api/v1/fonts/uninstall", summary: "把字体库内文件移到回收站" },
    // 字体库
    RouteDoc { method: "GET", path: "/api/v1/library", summary: "字体库概览：根目录、库清单、字面/字族数" },
    RouteDoc { method: "POST", path: "/api/v1/library/dedupe", summary: "把与系统重复的字体归置到 _重复字体" },
    RouteDoc { method: "POST", path: "/api/v1/library/restore-deduped", summary: "退回归置过的重复字体" },
    // 回收站
    RouteDoc { method: "GET", path: "/api/v1/trash", summary: "回收站条目列表" },
    RouteDoc { method: "POST", path: "/api/v1/trash/restore", summary: "按 id 还原回收站条目" },
    RouteDoc { method: "DELETE", path: "/api/v1/trash/{id}", summary: "永久删除单个回收站条目" },
    RouteDoc { method: "DELETE", path: "/api/v1/trash", summary: "清空回收站" },
    // 标签 / 标签分组 / 字体分组
    RouteDoc { method: "GET", path: "/api/v1/tags", summary: "字族 → 标签 与标签颜色/分组" },
    RouteDoc { method: "PUT", path: "/api/v1/tags/{name}", summary: "改标签颜色 / 分组 / 改名" },
    RouteDoc { method: "DELETE", path: "/api/v1/tags/{name}", summary: "删除标签（摘掉所有关联）" },
    RouteDoc { method: "DELETE", path: "/api/v1/tags/{name}/fonts", summary: "从所有字体移除该标签（标签本身保留）" },
    RouteDoc { method: "GET", path: "/api/v1/tag-groups", summary: "标签分组列表" },
    RouteDoc { method: "POST", path: "/api/v1/tag-groups", summary: "新建标签分组" },
    RouteDoc { method: "PUT", path: "/api/v1/tag-groups/{name}", summary: "改标签分组：改名 / 颜色" },
    RouteDoc { method: "DELETE", path: "/api/v1/tag-groups/{name}", summary: "解散标签分组" },
    RouteDoc { method: "GET", path: "/api/v1/collections", summary: "字体分组（收藏夹）列表" },
    RouteDoc { method: "POST", path: "/api/v1/collections", summary: "新建 / 整份覆盖字体分组" },
    RouteDoc { method: "PUT", path: "/api/v1/collections/{name}", summary: "改字体分组：成员 / 改名" },
    RouteDoc { method: "DELETE", path: "/api/v1/collections/{name}", summary: "删除字体分组" },
    RouteDoc { method: "POST", path: "/api/v1/collections/{name}/apply", summary: "应用分组：mode=switch 切换 / merge 合并（形同右键菜单）" },
    // 快照 / 整理
    RouteDoc { method: "GET", path: "/api/v1/snapshots", summary: "方案快照列表" },
    RouteDoc { method: "POST", path: "/api/v1/snapshots", summary: "新建方案快照" },
    RouteDoc { method: "GET", path: "/api/v1/snapshots/{name}", summary: "读单个快照的完整条目（导出 / 复制用）" },
    RouteDoc { method: "DELETE", path: "/api/v1/snapshots/{name}", summary: "删除方案快照" },
    RouteDoc { method: "POST", path: "/api/v1/snapshots/{name}/apply", summary: "应用方案快照：mode=switch 切换 / merge 合并" },
    RouteDoc { method: "POST", path: "/api/v1/snapshots/{name}/clear", summary: "清空快照里的字体（快照本身保留）" },
    RouteDoc { method: "GET", path: "/api/v1/curation", summary: "读整理数据（标签/备注/评分/收藏/分组）" },
    RouteDoc { method: "PUT", path: "/api/v1/curation/rating", summary: "设置评分" },
    RouteDoc { method: "PUT", path: "/api/v1/curation/favorite", summary: "设置收藏" },
    RouteDoc { method: "PUT", path: "/api/v1/curation/tags", summary: "设置某字族的标签" },
    RouteDoc { method: "PUT", path: "/api/v1/curation/collection", summary: "写字体分组的完整成员名单" },
    RouteDoc { method: "PUT", path: "/api/v1/curation/note", summary: "设置某字族的备注" },
    // 在线库
    RouteDoc { method: "GET", path: "/api/v1/online/catalogue", summary: "在线字体目录（?force=true 跳过缓存）" },
    RouteDoc { method: "GET", path: "/api/v1/online/families/{id}", summary: "在线字族详情" },
    RouteDoc { method: "GET", path: "/api/v1/online/hosts", summary: "在线源允许访问的主机名单" },
    RouteDoc { method: "POST", path: "/api/v1/online/download", summary: "下载在线字族文件到暂存区" },
    // 设置 / 系统
    RouteDoc { method: "GET", path: "/api/v1/settings", summary: "读设置（令牌 / 密钥等敏感项已滤除）" },
    RouteDoc { method: "PUT", path: "/api/v1/settings", summary: "改白名单设置项" },
    RouteDoc { method: "GET", path: "/api/v1/features", summary: "宿主能力清单" },
    RouteDoc { method: "GET", path: "/api/v1/system/paths", summary: "数据根 / 字体库 / 插件 / 回收站等路径" },
    RouteDoc { method: "POST", path: "/api/v1/system/open", summary: "用系统程序打开库内路径或 http(s) URL" },
    // 插件 / 运行时
    RouteDoc { method: "GET", path: "/api/v1/plugins", summary: "插件清单与运行状态" },
    RouteDoc { method: "POST", path: "/api/v1/plugins/{id}/enable", summary: "启用 / 停用插件" },
    RouteDoc { method: "POST", path: "/api/v1/plugins/install", summary: "从 zip 安装或更新插件" },
    RouteDoc { method: "GET", path: "/api/v1/runtimes", summary: "插件运行时状态（版本 / 占用 / 被谁使用）" },
    RouteDoc { method: "POST", path: "/api/v1/runtimes/{kind}/download", summary: "下载插件运行时（python / node）" },
    RouteDoc { method: "DELETE", path: "/api/v1/runtimes/{kind}", summary: "删除插件运行时" },
    // 更新
    RouteDoc { method: "GET", path: "/api/v1/update/check", summary: "检查更新（?force=true 跳过缓存）" },
    RouteDoc { method: "POST", path: "/api/v1/update/download", summary: "下载更新安装包并校验 SHA-256" },
    RouteDoc { method: "POST", path: "/api/v1/update/install", summary: "静默安装已下载的更新（会重启程序）" },
    // 导出 / 导入
    RouteDoc { method: "POST", path: "/api/v1/export/pack", summary: "整库打包导出（后台任务）" },
    RouteDoc { method: "GET", path: "/api/v1/jobs/{id}", summary: "导出任务进度" },
    RouteDoc { method: "POST", path: "/api/v1/export/fonts", summary: "导出若干字体文件到目录" },
    RouteDoc { method: "POST", path: "/api/v1/export/folder", summary: "把字族文件夹打包成 zip" },
    RouteDoc { method: "POST", path: "/api/v1/export/cancel", summary: "取消正在跑的整库打包" },
    RouteDoc { method: "POST", path: "/api/v1/import", summary: "导入 .P-FontManager 字体包" },
];

fn routes() -> Router<Arc<Hub>> {
    Router::new()
        .route("/api/v1/health", get(health))
        // 接口目录：客户端先读它再决定用哪些端点（只要令牌）
        .route("/api/v1/routes", get(list_routes))
        .route("/api/v1/fonts", get(list_fonts))
        .route("/api/v1/fonts/families", get(list_families))
        .route("/api/v1/fonts/activate", post(activate))
        .route("/api/v1/fonts/deactivate", post(deactivate))
        .route("/api/v1/fonts/scan", post(scan))
        // 1.9.11：把字体套用到 PS / AI / CDR（引擎只有一份，在 adobe.rs）
        .route("/api/v1/fonts/apply", post(apply_font))
        // 2.5：字族详情 / 授权 / 覆盖，以及安装与卸载
        .route("/api/v1/fonts/{family}", get(font_detail))
        .route("/api/v1/fonts/{family}/license", get(font_license))
        .route("/api/v1/fonts/{family}/coverage", get(font_coverage_api))
        .route("/api/v1/fonts/install", post(install_fonts_api))
        .route("/api/v1/fonts/uninstall", post(uninstall_font_api))
        // 1.9.11：最近在用的设计软件，给插件「自动」项用
        .route("/api/v1/apps/active", get(active_app))
        // 2.5：字体库
        .route("/api/v1/library", get(library_info))
        .route("/api/v1/library/dedupe", post(library_dedupe))
        .route("/api/v1/library/restore-deduped", post(library_restore_deduped))
        // 2.5：回收站
        .route("/api/v1/trash", get(list_trash_entries).delete(empty_trash_api))
        .route("/api/v1/trash/restore", post(restore_trash_entry))
        .route("/api/v1/trash/{id}", axum::routing::delete(delete_trash_entry_api))
        // 2.5：标签 / 标签分组 / 字体分组
        .route("/api/v1/tags", get(list_tags))
        .route("/api/v1/tags/{name}", put(update_tag).delete(delete_tag))
        // 2.9.2：右键菜单「从所有字体移除该标签」（标签本身保留）
        .route(
            "/api/v1/tags/{name}/fonts",
            axum::routing::delete(purge_tag_fonts),
        )
        .route("/api/v1/tag-groups", get(list_tag_groups).post(create_tag_group))
        .route("/api/v1/tag-groups/{name}", put(update_tag_group).delete(delete_tag_group))
        .route("/api/v1/collections", get(list_collections).post(create_collection))
        .route("/api/v1/collections/{name}", put(update_collection).delete(delete_collection))
        // 2.9.2：右键菜单「切换到此分组 / 合并到当前」的接口形态（switch / merge）
        .route("/api/v1/collections/{name}/apply", post(apply_collection_api))
        .route(
            "/api/v1/snapshots",
            get(list_snapshots).post(create_snapshot),
        )
        .route(
            "/api/v1/snapshots/{name}",
            get(get_snapshot).delete(delete_snapshot),
        )
        .route("/api/v1/snapshots/{name}/apply", post(apply_snapshot))
        // 2.9.2：右键菜单「清空快照」（保留快照，只清条目）
        .route("/api/v1/snapshots/{name}/clear", post(clear_snapshot))
        .route("/api/v1/curation", get(get_curation))
        .route("/api/v1/curation/rating", put(set_rating))
        .route("/api/v1/curation/favorite", put(set_favorite))
        .route("/api/v1/curation/tags", put(set_tags))
        // 1.9.24：写一个分组的完整成员名单（插件同步分组用；空名单 = 删掉这个分组）
        .route("/api/v1/curation/collection", put(set_collection_api))
        .route("/api/v1/curation/note", put(set_note))
        // 2.5：在线库
        .route("/api/v1/online/catalogue", get(online_catalogue_api))
        .route("/api/v1/online/families/{id}", get(online_family_api))
        .route("/api/v1/online/hosts", get(online_hosts_api))
        .route("/api/v1/online/download", post(online_download_api))
        // 2.5：设置 / 系统
        .route("/api/v1/settings", get(get_settings_api).put(put_settings_api))
        .route("/api/v1/features", get(get_features_api))
        .route("/api/v1/system/paths", get(system_paths))
        .route("/api/v1/system/open", post(system_open))
        // 2.5：插件 / 运行时
        .route("/api/v1/plugins", get(list_plugins_api))
        .route("/api/v1/plugins/{id}/enable", post(enable_plugin_api))
        .route("/api/v1/plugins/install", post(install_plugin_api))
        .route("/api/v1/runtimes", get(list_runtimes_api))
        .route("/api/v1/runtimes/{kind}/download", post(download_runtime_api))
        .route("/api/v1/runtimes/{kind}", axum::routing::delete(remove_runtime_api))
        // 2.5：更新
        .route("/api/v1/update/check", get(check_update_api))
        .route("/api/v1/update/download", post(download_update_api))
        .route("/api/v1/update/install", post(install_update_api))
        // 导出 / 导入
        .route("/api/v1/export/pack", post(export_pack))
        .route("/api/v1/export/fonts", post(export_fonts_api))
        .route("/api/v1/export/folder", post(export_folder_api))
        .route("/api/v1/export/cancel", post(cancel_export_api))
        .route("/api/v1/jobs/{id}", get(job_status))
        .route("/api/v1/import", post(import_pack))
        .layer(DefaultBodyLimit::max(16 * 1024 * 1024))
}

// ───────────────────────────── 鉴权 ─────────────────────────────

fn bearer(headers: &HeaderMap) -> Option<String> {
    let raw = headers.get(axum::http::header::AUTHORIZATION)?.to_str().ok()?;
    raw.strip_prefix("Bearer ")
        .or_else(|| raw.strip_prefix("bearer "))
        .map(|s| s.trim().to_string())
}

/// Host 头白名单：只认回环写法。
///
/// 挡的是 **DNS rebinding**：恶意网页把自己的域名解析到 127.0.0.1，然后
/// `fetch("http://evil.example:端口/api/v1/...")` —— 请求真的会打到本机服务上。
/// 令牌挡住了绝大部分，但「Host 不是本地」这条本来就该先拒掉，不该只靠令牌一道闸。
fn host_allowed(headers: &HeaderMap) -> bool {
    let Some(raw) = headers
        .get(axum::http::header::HOST)
        .and_then(|v| v.to_str().ok())
    else {
        // HTTP/1.0 或手写 socket 的本地客户端可能不带 Host：放行（回环 + 令牌仍是硬门槛）
        return true;
    };
    let host = raw.trim().to_ascii_lowercase();
    // 去掉端口：`127.0.0.1:51482` → `127.0.0.1`，`[::1]:51482` → `[::1]`
    let name = if let Some(end) = host.find(']') {
        host[..=end].to_string()
    } else {
        host.rsplit_once(':')
            .map(|(h, _)| h.to_string())
            .unwrap_or_else(|| host.clone())
    };
    matches!(name.as_str(), "127.0.0.1" | "localhost" | "[::1]")
}

async fn auth(State(hub): State<Arc<Hub>>, mut req: Request, next: Next) -> Response {
    if !host_allowed(req.headers()) {
        return fail(
            StatusCode::FORBIDDEN,
            "只接受来自本机的请求（Host 必须是 127.0.0.1 / localhost）",
        );
    }
    let Some(token) = bearer(req.headers()) else {
        // 2.1.5：路径不能写死。数据根改道后 `api.json` 可能在 `<安装目录>\data` 下，
        // 也可能是 %LOCALAPPDATA% 的回退位置 —— 写死一句 "读 %APPDATA%\FontManager\api.json"
        // 等于让用户按提示去一个空目录里找，排查时间从 1 分钟变成 10 分钟。
        return fail(
            StatusCode::UNAUTHORIZED,
            &format!(
                "缺少 Authorization: Bearer <token>；令牌在设置 → 本地 API 里看（或读 {}）",
                api_json_path().display()
            ),
        );
    };
    let scope = hub.tokens.lock().ok().and_then(|t| t.get(&token).cloned());
    match scope {
        Some(s) => {
            req.extensions_mut().insert(s);
            next.run(req).await
        }
        None => fail(
            StatusCode::UNAUTHORIZED,
            "令牌不对。设置 → 本地 API 里可以查看 / 重置令牌；插件请用自己的受限令牌",
        ),
    }
}

fn fail(code: StatusCode, msg: impl Into<String>) -> Response {
    (code, Json(json!({ "error": msg.into() }))).into_response()
}

/// 这个路径算不算「我们认识的字体」—— 启用/停用只认这一类。
///
/// 三条判据，任一成立即可：
///   ① 落在某个字体库目录（`library_dir` / `library_dirs`）下面；
///   ② 在 `state.linked` 里登记过（链接字体本来就允许放在库外）；
///   ③ 落在系统字体目录里（这些之后会被下游按「系统字体不可改」跳过，不会真的被动手）。
///
/// 比较前一律 `canonicalize`：`..`、符号链接、Windows 8.3 短名都能绕开朴素的前缀判断。
fn path_in_library(store: &Store, path: &str) -> bool {
    let Ok(real) = std::fs::canonicalize(path) else {
        return false;
    };
    let Ok(state) = store.0.lock() else {
        return false;
    };
    if state.linked.iter().any(|l| {
        let lp = std::path::Path::new(l);
        // Windows 的 canonicalize 会加 `\\?\` 前缀，而 state.linked 里存的是普通路径：
        // 两边都 canonicalize 再比，光比字符串会漏掉所有链接字体。
        std::fs::canonicalize(lp).map(|c| c == real).unwrap_or(false)
            || lp == real.as_path()
            || lp
                .to_string_lossy()
                .eq_ignore_ascii_case(real.to_string_lossy().as_ref())
    }) {
        return true;
    }
    let mut roots: Vec<std::path::PathBuf> = state
        .library_dirs
        .iter()
        .map(std::path::PathBuf::from)
        .collect();
    if let Some(d) = state.library_dir.as_deref() {
        roots.push(std::path::PathBuf::from(d));
    }
    roots.extend(crate::scanner::system_font_dirs());
    roots.into_iter().any(|root| {
        std::fs::canonicalize(root)
            .map(|r| real.starts_with(&r))
            .unwrap_or(false)
    })
}

fn need(scope: &Scope, perm: &str) -> Result<(), Response> {
    if scope.allow(perm) {
        Ok(())
    } else {
        Err(fail(
            StatusCode::FORBIDDEN,
            format!("这个令牌没有「{perm}」权限；插件需要在 plugin.json 的 permissions 里声明"),
        ))
    }
}

fn map_err(e: String) -> Response {
    // 业务错误一律 400 + 人话（Agent 会把这句话直接转给用户）
    fail(StatusCode::BAD_REQUEST, e)
}

// ───────────────────────────── 处理器 ─────────────────────────────

async fn health(State(hub): State<Arc<Hub>>, Extension(scope): Extension<Scope>) -> impl IntoResponse {
    let cfg = hub.cfg.lock().map(|c| c.clone()).unwrap_or_default();
    Json(json!({
        "ok": true,
        "version": env!("CARGO_PKG_VERSION"),
        // 接口目录的版本与条目数：客户端（插件 / Agent）先看这两个再决定要不要读 /routes
        "apiVersion": API_VERSION,
        "routeCount": ROUTE_DOCS.len(),
        "port": cfg.port,
        "dangerous": cfg.dangerous,
        "faces": fonts::face_count(),
        // 用缓存的字族数：这个接口会被插件面板高频轮询，现算一次要克隆五千多个字符串
        "families": fonts::family_count(),
        // 当前**这枚令牌**的权限（不是全局清单）：插件据此就知道自己能干什么
        "permissions": scope.perms,
        "tokenName": scope.name,
        "allPermissions": PERMS,
    }))
}

async fn list_fonts(
    Extension(scope): Extension<Scope>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    if let Err(r) = need(&scope, "read:fonts") {
        return r;
    }
    let query = q.get("q").map(String::as_str);
    let family = q.get("family").map(String::as_str);
    let license = q.get("license").map(String::as_str);
    let limit: usize = q
        .get("limit")
        .and_then(|s| s.parse().ok())
        .unwrap_or(100)
        .min(2000);
    let offset: usize = q.get("offset").and_then(|s| s.parse().ok()).unwrap_or(0);
    // 一次遍历完成 q / family / license 过滤、total 统计和当前页复制。
    // 旧路径先 `fonts::query(..., None, 0)` 克隆全部命中面，再在 API 层 retain / skip / take。
    let (total, page) = fonts::query_page(query, family, license, limit, offset);
    list_fonts_body(total, offset, limit, page)
}

/// `/fonts` 的响应体组装（handler 只管读 query params）。
///
/// 形状是 MCP / 插件面板的硬契约：单测 `list_fonts_body_shape_is_stable` 钉住四个键。
fn list_fonts_body(
    total: usize,
    offset: usize,
    limit: usize,
    page: Vec<crate::font_types::FontFace>,
) -> Response {
    Json(json!({ "total": total, "offset": offset, "limit": limit, "faces": page })).into_response()
}

async fn list_families(Extension(scope): Extension<Scope>) -> Response {
    if let Err(r) = need(&scope, "read:fonts") {
        return r;
    }
    let fams = fonts::families();
    Json(json!({ "total": fams.len(), "families": fams })).into_response()
}

// ─────────────────── 1.9.11：套用字体 / 当前设计软件 ───────────────────

/// `POST /api/v1/fonts/apply` 的请求体（camelCase，与整张 API 一个口径）。
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ApplyFontBody {
    /// `photoshop` / `illustrator` / `coreldraw`
    app: String,
    postscript_name: String,
    /// 提示文案用的名字（「族名 字重」）。空则回退成 `family`
    #[serde(default)]
    label: String,
    family: String,
    /// 本地化族名候选（CorelDRAW 认中文名，只给英文名会成片找不到）
    #[serde(default)]
    aliases: Vec<String>,
}

/// 把字体套用到目标软件。
///
/// 为什么要开这个端点：插件的「右键 → 套用到 PS/AI/CDR」如果自己写 COM / JSX，
/// 就等于把 `adobe.rs` 那套（启用检查、CJK 提醒、CorelDRAW 常驻宿主、9 种 outcome）
/// 复制一遍，两边必然跑偏。插件只负责触发，引擎永远只有一份。
async fn apply_font(
    Extension(scope): Extension<Scope>,
    Json(body): Json<ApplyFontBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:apply") {
        return r;
    }
    // 参数校验一律 400 + 人话：插件会把这句话直接转给用户
    let target = match adobe::Target::parse(&body.app) {
        Ok(t) => t,
        Err(_) => {
            return fail(
                StatusCode::BAD_REQUEST,
                format!(
                    "app「{}」不认识，只能是 photoshop / illustrator / coreldraw",
                    body.app
                ),
            )
        }
    };
    let postscript = body.postscript_name.trim().to_string();
    if postscript.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "postscriptName 不能为空");
    }
    let family = body.family.trim().to_string();
    if family.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "family 不能为空");
    }
    // label 只用于提示文案；缺省回退族名，绝不能让它是空串（文案会变成「已应用「」到…」）
    let label = if body.label.trim().is_empty() {
        family.clone()
    } else {
        body.label
    };
    let aliases = body.aliases;

    // 必须 spawn_blocking：apply 内部会起 PowerShell / 常驻宿主进程并轮询等待，
    // PS/AI 最多 30 秒、CorelDRAW 最多 60 秒。直接在 async handler 里跑会把
    // axum 的工作线程占死，整个本地 API 跟着没响应。
    let res = tauri::async_runtime::spawn_blocking(move || {
        adobe::apply(target, &postscript, &label, &family, &aliases)
    })
    .await;
    match res {
        // outcome 原样透传（applied:N / created / no-text-selected / font-not-found /
        // no-document / not-running / app-no-response / launch-timeout / ps-error:…），
        // 翻译成人话是调用方（插件 / Agent）的事 —— 这里翻译就等于多一份口径。
        Ok(Ok(outcome)) => Json(json!({ "outcome": outcome })).into_response(),
        Ok(Err(e)) => map_err(e),
        Err(e) => fail(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

/// `GET /api/v1/apps/active`：最近在用的设计软件（插件「自动」项用）。
///
/// 没有目标时也返回 200 + `{"app":null,"exe":""}`：这是**正常状态**（用户没开 PS），
/// 不是错误 —— 让调用方按 4xx 处理反而要多写一层分支。
async fn active_app(Extension(scope): Extension<Scope>) -> Response {
    if let Err(r) = need(&scope, "read:apps") {
        return r;
    }
    match crate::aim::active_target() {
        Some((app, exe)) => Json(json!({ "app": app, "exe": exe })).into_response(),
        None => Json(json!({ "app": null, "exe": "" })).into_response(),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ActivateBody {
    #[serde(default)]
    families: Vec<String>,
    #[serde(default)]
    paths: Vec<String>,
}

async fn activate(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<ActivateBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:fonts") {
        return r;
    }
    set_active(hub, body, true).await
}

async fn deactivate(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<ActivateBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:fonts") {
        return r;
    }
    set_active(hub, body, false).await
}

async fn set_active(hub: Arc<Hub>, body: ActivateBody, active: bool) -> Response {
    let store = hub.store.clone();
    // paths 来自请求体（插件写的），不能想激活什么就激活什么（2026-11-10 审查）：
    // 只允许「字体库目录里的文件」和「已登记的链接字体」，其余一律拒绝。
    // 否则持有 write:fonts 的插件能把任意路径的文件注册进系统字体表。
    if !body.paths.is_empty() {
        let bad: Vec<String> = body
            .paths
            .iter()
            .filter(|p| !path_in_library(&store, p))
            .cloned()
            .collect();
        if !bad.is_empty() {
            return fail(
                StatusCode::FORBIDDEN,
                format!(
                    "这些路径不在字体库里，不允许启用/停用：{}。字体库之外的字体请走「链接字体」",
                    bad.iter().take(3).cloned().collect::<Vec<_>>().join("、")
                ),
            );
        }
    }
    let work = tokio::task::spawn_blocking(move || {
        if !body.paths.is_empty() {
            return fonts::set_paths_active(&store, &body.paths, active);
        }
        let mut faces = 0usize;
        let mut skipped = 0usize;
        for fam in &body.families {
            let r = fonts::set_family_active(&store, fam, active)?;
            faces += r.faces;
            skipped += r.skipped_system;
        }
        Ok::<_, String>(fonts::ActivateReport {
            faces,
            skipped_system: skipped,
        })
    })
    .await;
    match work {
        Ok(Ok(rep)) => Json(json!({
            "ok": true, "active": active,
            "faces": rep.faces, "skippedSystem": rep.skipped_system
        }))
        .into_response(),
        Ok(Err(e)) => map_err(e),
        Err(e) => fail(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

/// `/fonts/scan` 的最小间隔（2026-11-10 审查）。
///
/// 全盘扫描要几秒到几十秒、吃满一个核。本机任何进程拿到令牌后都能循环调它 ——
/// 界面上的「刷新」按钮本来就有一层防抖，API 这边也该有。
const SCAN_MIN_INTERVAL: std::time::Duration = std::time::Duration::from_secs(30);

fn scan_clock() -> &'static Mutex<Option<std::time::Instant>> {
    static T: OnceLock<Mutex<Option<std::time::Instant>>> = OnceLock::new();
    T.get_or_init(|| Mutex::new(None))
}

async fn scan(State(hub): State<Arc<Hub>>, Extension(scope): Extension<Scope>) -> Response {
    if let Err(r) = need(&scope, "write:fonts") {
        return r;
    }
    {
        // 先看节流，再看「有没有在跑」：两条都过才真的扫
        let Ok(last) = scan_clock().lock() else {
            return fail(StatusCode::INTERNAL_SERVER_ERROR, "扫描计时器坏了，重启软件");
        };
        if let Some(at) = *last {
            let elapsed = at.elapsed();
            if elapsed < SCAN_MIN_INTERVAL {
                let wait = (SCAN_MIN_INTERVAL - elapsed).as_secs() + 1;
                return fail(
                    StatusCode::TOO_MANY_REQUESTS,
                    format!("扫描太频繁了，{wait} 秒后再试（全盘扫描开销很大）"),
                );
            }
        }
    }
    {
        let Ok(mut busy) = hub.scan_lock.lock() else {
            return fail(StatusCode::INTERNAL_SERVER_ERROR, "扫描状态锁坏了，重启软件");
        };
        if *busy {
            return fail(StatusCode::CONFLICT, "已经有一次扫描在跑，等它结束（或用 GET /health 看 faces 数）");
        }
        *busy = true;
    }
    // 计时从「真的开始扫」算起：上面被 409 挡回来的重试不该把节流窗口一起吃掉
    if let Ok(mut last) = scan_clock().lock() {
        *last = Some(std::time::Instant::now());
    }
    struct NullSink;
    impl services::scan::ScanSink for NullSink {
        fn progress(&self, _done: usize, _total: usize) {}
        fn batch(&self, _faces: &[crate::font_types::FontFace]) {}
    }
    let store = hub.store.clone();
    let res = tokio::task::spawn_blocking(move || services::scan::scan_library(&store, &NullSink)).await;
    if let Ok(mut busy) = hub.scan_lock.lock() {
        *busy = false;
    }
    match res {
        Ok(Ok(faces)) => {
            let n = faces.len();
            fonts::publish(faces);
            Json(json!({ "ok": true, "faces": n })).into_response()
        }
        Ok(Err(e)) => map_err(e),
        Err(e) => fail(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn list_snapshots(State(hub): State<Arc<Hub>>, Extension(scope): Extension<Scope>) -> Response {
    if let Err(r) = need(&scope, "read:snapshot") {
        return r;
    }
    match snapshot::list(&hub.store) {
        Ok(list) => Json(json!({ "snapshots": list })).into_response(),
        Err(e) => map_err(e),
    }
}

#[derive(Deserialize)]
struct CreateSnapshotBody {
    name: String,
    #[serde(default)]
    families: Vec<String>,
}

async fn create_snapshot(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<CreateSnapshotBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:snapshot") {
        return r;
    }
    let fams = if body.families.is_empty() {
        None
    } else {
        Some(body.families.as_slice())
    };
    match snapshot::create(&hub.store, &body.name, fams) {
        Ok(list) => Json(json!({ "ok": true, "snapshots": list })).into_response(),
        Err(e) => map_err(e),
    }
}

async fn delete_snapshot(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(name): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "write:snapshot") {
        return r;
    }
    match snapshot::remove(&hub.store, &name) {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(e) => map_err(e),
    }
}

async fn get_snapshot(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(name): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "read:snapshot") {
        return r;
    }
    match snapshot::get(&hub.store, &name) {
        Ok(snap) => Json(json!({ "ok": true, "snapshot": snap })).into_response(),
        Err(e) => map_err(e),
    }
}

/// `POST /snapshots/{name}/apply` 的请求体（可省略）。
///
/// 旧调用方不带 body → 默认 `switch`，与 2.9.1 及以前的行为一字不差；
/// 要「合并到当前」就传 `{"mode":"merge"}`（对应右键菜单的「合并到当前」）。
#[derive(Deserialize, Default)]
struct ApplyBody {
    #[serde(default)]
    mode: Option<snapshot::ApplyMode>,
}

async fn apply_snapshot(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(name): AxPath<String>,
    body: Option<Json<ApplyBody>>,
) -> Response {
    if let Err(r) = need(&scope, "write:snapshot") {
        return r;
    }
    let mode = body.and_then(|b| b.0.mode).unwrap_or_default();
    let store = hub.store.clone();
    let res = tokio::task::spawn_blocking(move || snapshot::apply_with(&store, &name, mode)).await;
    match res {
        Ok(Ok(rep)) => Json(json!({ "ok": true, "report": rep, "mode": mode })).into_response(),
        Ok(Err(e)) => map_err(e),
        Err(e) => fail(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn clear_snapshot(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(name): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "write:snapshot") {
        return r;
    }
    match snapshot::clear(&hub.store, &name) {
        Ok(snap) => Json(json!({ "ok": true, "snapshot": snap })).into_response(),
        Err(e) => map_err(e),
    }
}

/// 分组应用（右键菜单「切换到此分组 / 合并到当前」）。
///
/// 它动的是系统字体启用状态，权限按 `write:fonts` 算（重大操作，两道闸都要过），
/// 不是 `write:curation` —— 见 [`perm_for`] 里那条必须排在前缀规则之前的分支。
async fn apply_collection_api(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(name): AxPath<String>,
    body: Option<Json<ApplyBody>>,
) -> Response {
    if let Err(r) = need(&scope, "write:fonts") {
        return r;
    }
    let mode = body.and_then(|b| b.0.mode).unwrap_or_default();
    let store = hub.store.clone();
    let res =
        tokio::task::spawn_blocking(move || snapshot::apply_collection(&store, &name, mode)).await;
    match res {
        Ok(Ok(rep)) => Json(json!({ "ok": true, "report": rep, "mode": mode })).into_response(),
        Ok(Err(e)) => map_err(e),
        Err(e) => fail(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn get_curation(State(hub): State<Arc<Hub>>, Extension(scope): Extension<Scope>) -> Response {
    if let Err(r) = need(&scope, "read:curation") {
        return r;
    }
    match services::curation::get(&hub.store) {
        Ok(c) => Json(c).into_response(),
        Err(e) => map_err(e),
    }
}

#[derive(Deserialize)]
struct RatingBody {
    family: String,
    stars: u8,
}

async fn set_rating(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<RatingBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:curation") {
        return r;
    }
    match services::curation::set_rating(&hub.store, &body.family, body.stars) {
        Ok(stars) => Json(json!({ "ok": true, "family": body.family, "stars": stars })).into_response(),
        Err(e) => map_err(e),
    }
}

#[derive(Deserialize)]
struct FavoriteBody {
    family: String,
    favorite: bool,
}

async fn set_favorite(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<FavoriteBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:curation") {
        return r;
    }
    match services::curation::set_favorite(&hub.store, &body.family, body.favorite) {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(e) => map_err(e),
    }
}

#[derive(Deserialize)]
struct TagsBody {
    family: String,
    #[serde(default)]
    tags: Vec<String>,
}

async fn set_tags(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<TagsBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:curation") {
        return r;
    }
    match services::curation::set_tags(&hub.store, &body.family, &body.tags) {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(e) => map_err(e),
    }
}

#[derive(Deserialize)]
struct CollectionBody {
    /// 分组名
    name: String,
    /// 这个分组的**完整**成员名单（空 = 删掉分组）。
    /// 为什么要整份而不是「加一个 / 删一个」：插件那边是「本地 ∪ 远端」算出来的，
    /// 整份写回才不会把别人刚加的成员漏掉；代价是同一分组并发写会后者覆盖前者。
    #[serde(default)]
    families: Vec<String>,
}

async fn set_collection_api(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<CollectionBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:curation") {
        return r;
    }
    match services::curation::set_collection(&hub.store, &body.name, &body.families) {
        Ok(()) => Json(json!({ "ok": true, "name": body.name, "families": body.families.len() }))
            .into_response(),
        Err(e) => map_err(e),
    }
}

#[derive(Deserialize)]
struct NoteBody {
    family: String,
    #[serde(default)]
    note: String,
}

async fn set_note(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<NoteBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:curation") {
        return r;
    }
    match services::curation::set_note(&hub.store, &body.family, &body.note) {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(e) => map_err(e),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportBody {
    /// 目标文件名（`.P-FontManager`）；不传就用时间戳命名落到「文档」
    dest: Option<String>,
    /// 整理数据（前端导出的 JSON 字符串）。不传就只打包字体 + 一份空整理数据
    curation: Option<String>,
}

async fn export_pack(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<ExportBody>,
) -> Response {
    if let Err(r) = need(&scope, "export") {
        return r;
    }
    let dest = body.dest.clone().unwrap_or_else(|| {
        let stamp = chrono_like_stamp();
        dirs::document_dir()
            .unwrap_or_else(|| store::app_data_dir())
            .join(format!("FontManager-{stamp}.P-FontManager"))
            .to_string_lossy()
            .into_owned()
    });
    let curation = body.curation.unwrap_or_else(|| {
        // 没传整理数据时，用服务层现取一份（标签 / 分组 / 收藏 / 备注 / 评分）
        services::curation::get(&hub.store)
            .ok()
            .and_then(|c| serde_json::to_string(&c).ok())
            .unwrap_or_else(|| "null".into())
    });
    let job = services::job_start("pack");
    let job_id = job.clone();
    let job_for_task = job.clone();
    let store = hub.store.clone();
    let dest_for_task = dest.clone();
    tauri::async_runtime::spawn(async move {
        let res = tokio::task::spawn_blocking(move || {
            let created = "".to_string();
            services::pack::export(&store, std::path::Path::new(&dest_for_task), &curation, &created, &|p| {
                if p.total > 0 {
                    let frac = p.done as f64 / p.total as f64;
                    services::job_update(
                        &job_for_task,
                        frac,
                        format!("正在{}：{}/{}", p.phase, p.done, p.total),
                    );
                }
            })
        })
        .await;
        match res {
            Ok(Ok(rep)) => services::job_finish(
                &job,
                rep.paths.first().cloned(),
                None,
            ),
            Ok(Err(e)) => services::job_finish(&job, None, Some(e)),
            Err(e) => services::job_finish(&job, None, Some(e.to_string())),
        }
    });
    Json(json!({ "ok": true, "job": job_id, "dest": dest })).into_response()
}

async fn job_status(
    Extension(scope): Extension<Scope>,
    AxPath(id): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "export") {
        return r;
    }
    match services::job_get(&id) {
        Some(j) => Json(j).into_response(),
        None => fail(StatusCode::NOT_FOUND, format!("没有这个任务：{id}")),
    }
}

#[derive(Deserialize)]
struct ImportBody {
    path: String,
}

async fn import_pack(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<ImportBody>,
) -> Response {
    if let Err(r) = need(&scope, "import") {
        return r;
    }
    if !body.path.is_empty() && !hub.cfg.lock().map(|c| c.dangerous).unwrap_or(false) {
        return fail(
            StatusCode::FORBIDDEN,
            "导入会往字体库里写文件，属于「危险写」。先在设置 → 本地 API 里勾选「允许危险操作」",
        );
    }
    let store = hub.store.clone();
    let src = std::path::PathBuf::from(&body.path);
    let res = tokio::task::spawn_blocking(move || services::pack::import(&store, &src, &|_p| {})).await;
    match res {
        Ok(Ok(rep)) => Json(json!({ "ok": true, "report": rep })).into_response(),
        Ok(Err(e)) => map_err(e),
        Err(e) => fail(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

fn chrono_like_stamp() -> String {
    // 不引 chrono：用系统时间戳够了（文件名只求不重名）
    let secs = services::now_secs();
    format!("{secs}")
}

// ═══════════════════════ 2.5：插件需要的扩展端点 ═══════════════════════
//
// 这一段只做「参数校验 + 组合既有 service」，不重写业务：
//   · 能调 `installer` / `scanner` / `store` / `online` / `plugins` / `update` 的，
//     一律直接调；只有 lib.rs 里才有的私有实现（如字族目录改名）不在这里复制。
//   · 所有可能阻塞的动作（安装 / 归置 / 扫描 / 导出 / 下载 / 更新）都进
//     `tauri::async_runtime::spawn_blocking`，不占 axum 的工作线程。
//   · 业务错误一律 400 + `{"error": "人话"}`；越权路径 403。

/// 在阻塞线程池里跑一段可能耗时的工作。
async fn blocking<T, F>(f: F) -> Result<T, Response>
where
    F: FnOnce() -> Result<T, String> + Send + 'static,
    T: Send + 'static,
{
    match tauri::async_runtime::spawn_blocking(f).await {
        Ok(Ok(v)) => Ok(v),
        Ok(Err(e)) => Err(map_err(e)),
        Err(e) => Err(fail(StatusCode::INTERNAL_SERVER_ERROR, e.to_string())),
    }
}

fn ok_json(v: Value) -> Response {
    Json(v).into_response()
}

fn lock_state(hub: &Hub) -> Result<std::sync::MutexGuard<'_, crate::store::AppState>, Response> {
    hub.store
        .0
        .lock()
        .map_err(|e| fail(StatusCode::INTERNAL_SERVER_ERROR, format!("状态锁坏了：{e}")))
}

fn library_root(hub: &Hub) -> std::path::PathBuf {
    let dir = hub
        .store
        .0
        .lock()
        .ok()
        .and_then(|s| s.active_library_dir().map(|x| x.to_owned()));
    crate::scanner::effective_managed_dir(dir.as_deref())
}

/// 规范化之后判断 `path` 是否真的在 `dir` 里面。
///
/// `canonicalize` 会把 `..`、符号链接、Windows 8.3 短名一起解掉；
/// 只比字符串前缀等于给「`...\字体库2\a.ttf` 冒充 `...\字体库\`」留门。
fn path_under_dir(dir: &std::path::Path, path: &str) -> bool {
    let Ok(real) = std::fs::canonicalize(path) else {
        return false;
    };
    let Ok(root) = std::fs::canonicalize(dir) else {
        return false;
    };
    real.starts_with(&root)
}

fn validate_collection_name(raw: &str) -> Result<String, String> {
    let name = raw.trim();
    if name.is_empty() {
        return Err("分组名不能为空".into());
    }
    if name.chars().count() > 64 {
        return Err("分组名太长了（最多 64 个字符）".into());
    }
    if name.chars().any(|c| c.is_control()) {
        return Err("分组名里不能有控制字符".into());
    }
    Ok(name.to_string())
}

fn query_bool(q: &HashMap<String, String>, key: &str) -> bool {
    q.get(key)
        .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
        .unwrap_or(false)
}

// ───────────────────────────── 发现 ─────────────────────────────

/// `GET /api/v1/routes`：把整张静态路由表连同权限一起交出去。
///
/// 权限是现调 [`perm_for`] 得到的，不手写第二份 —— 免得接口目录说「只要 read:fonts」
/// 而实际闸门要 write:library 这种自相矛盾。
async fn list_routes() -> Response {
    let routes: Vec<Value> = ROUTE_DOCS
        .iter()
        .map(|d| {
            let perm = perm_for(d.method, d.path);
            json!({
                "method": d.method,
                "path": d.path,
                "perm": perm,
                "dangerous": perm.map(is_dangerous).unwrap_or(false),
                "summary": d.summary,
            })
        })
        .collect();
    ok_json(json!({ "routes": routes }))
}

// ───────────────────────────── 字体详情 ─────────────────────────────

async fn font_detail(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(family): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "read:fonts") {
        return r;
    }
    let fam = family.trim().to_string();
    if fam.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "family 不能为空");
    }
    let root = library_root(&hub);
    match blocking(move || {
        let faces = fonts::query(None, Some(fam.as_str()), None, 0);
        if faces.is_empty() {
            return Err(format!(
                "没有这个字族：{fam}；先用 GET /api/v1/fonts/families 查准确名字"
            ));
        }
        let mut dirs = Vec::new();
        let mut licenses = Vec::new();
        for d in crate::copyright::family_dirs_for(&root, &fam) {
            let info = crate::copyright::inspect_dir(&d);
            let dir = d.to_string_lossy().into_owned();
            licenses.push(json!({
                "dir": dir.clone(),
                "class": info.class.as_str(),
                "note": info.note,
            }));
            dirs.push(dir);
        }
        Ok(json!({
            "family": fam,
            "faceCount": faces.len(),
            "faces": faces,
            "dirs": dirs,
            "licenses": licenses,
        }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

async fn font_license(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(family): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "read:fonts") {
        return r;
    }
    let fam = family.trim().to_string();
    if fam.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "family 不能为空");
    }
    let root = library_root(&hub);
    match blocking(move || {
        let faces = fonts::query(None, Some(fam.as_str()), None, 0);
        if faces.is_empty() {
            return Err(format!("没有这个字族：{fam}"));
        }
        let mut class: &'static str = "unknown";
        let mut note: Option<String> = None;
        let mut dirs: Vec<Value> = Vec::new();
        let mut files: Vec<Value> = Vec::new();
        for d in crate::copyright::family_dirs_for(&root, &fam) {
            let info = crate::copyright::inspect_dir(&d);
            if class == "unknown" && info.class.as_str() != "unknown" {
                class = info.class.as_str();
            }
            if note.is_none() {
                note = info.note.clone();
            }
            let dir = d.to_string_lossy().into_owned();
            if let Ok(entries) = std::fs::read_dir(&d) {
                for e in entries.filter_map(|e| e.ok()) {
                    let p = e.path();
                    if !p.is_file() || !crate::installer::is_info_file(&p) {
                        continue;
                    }
                    if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                        files.push(json!({ "dir": dir.clone(), "name": name }));
                    }
                }
            }
            dirs.push(json!({
                "dir": dir,
                "class": info.class.as_str(),
                "note": info.note,
            }));
        }
        let face_docs: Vec<Value> = faces
            .iter()
            .map(|f| {
                json!({
                    "id": f.id,
                    "path": f.path,
                    "style": f.style,
                    "faceIndex": f.face_index,
                    "postscriptName": f.postscript_name,
                    "license": f.license,
                    "licenseUrl": f.license_url,
                    "copyright": f.copyright,
                })
            })
            .collect();
        Ok(json!({
            "family": fam,
            "class": class,
            "note": note,
            "dirs": dirs,
            "files": files,
            "faces": face_docs,
        }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

async fn font_coverage_api(
    Extension(scope): Extension<Scope>,
    AxPath(family): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "read:fonts") {
        return r;
    }
    let fam = family.trim().to_string();
    if fam.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "family 不能为空");
    }
    match blocking(move || {
        let faces = fonts::query(None, Some(fam.as_str()), None, 0);
        if faces.is_empty() {
            return Err(format!("没有这个字族：{fam}"));
        }
        let out: Vec<Value> = faces
            .iter()
            .map(|f| {
                let p = std::path::Path::new(&f.path);
                json!({
                    "id": f.id,
                    "path": f.path,
                    "style": f.style,
                    "faceIndex": f.face_index,
                    "hanCoverage": crate::parser::face_han_coverage(p, f.face_index).as_str(),
                    "charset": crate::parser::face_charset_stats(p, f.face_index),
                })
            })
            .collect();
        Ok(json!({ "family": fam, "faces": out }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

// ───────────────────────── 字体安装 / 卸载 ─────────────────────────

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InstallFontsBody {
    #[serde(default)]
    paths: Vec<String>,
    /// `copy`（默认，源文件保留）/ `move`（搬走）/ `link`（库外链接）
    #[serde(default)]
    mode: Option<String>,
}

async fn install_fonts_api(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<InstallFontsBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:library") {
        return r;
    }
    if body.paths.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "paths 不能为空");
    }
    if body.paths.len() > 256 {
        return fail(
            StatusCode::BAD_REQUEST,
            "一次最多安装 256 个路径；大批量请分批调用",
        );
    }
    let missing: Vec<String> = body
        .paths
        .iter()
        .filter(|p| !std::path::Path::new(p.as_str()).exists())
        .cloned()
        .collect();
    if !missing.is_empty() {
        return fail(
            StatusCode::BAD_REQUEST,
            format!("这些路径不存在：{}", missing.iter().take(3).cloned().collect::<Vec<_>>().join("、")),
        );
    }
    // 安装源允许是任意本地字体（用户就是要把别处的字体导进来），但**落点只有一个**：
    // 下面传给 installer 的 library 就是当前字体库，zip 解包也在数据根下的 staging，
    // 调用方没法指定目标路径——写不到库外去。卸载则相反，只认库内路径（见下）。
    let mode_s = body.mode.clone().unwrap_or_else(|| "copy".into());
    let mode = match crate::installer::InstallMode::parse(&mode_s) {
        Ok(m) => m,
        Err(_) => {
            return fail(
                StatusCode::BAD_REQUEST,
                format!("mode「{mode_s}」不认识，只能是 copy / move / link"),
            )
        }
    };
    let Some(app) = crate::plugins::app_handle() else {
        return fail(
            StatusCode::INTERNAL_SERVER_ERROR,
            "主程序句柄还没就绪，稍后重试（软件刚启动时可能发生）",
        );
    };
    let store = hub.store.clone();
    let library = library_root(&hub);
    let existing: std::collections::HashSet<String> = fonts::snapshot_faces()
        .iter()
        .map(crate::installer::dup_key)
        .collect();
    let paths = body.paths;
    match blocking(move || {
        let mut result = crate::installer::install(&app, paths, &existing, mode, &library);
        let now = services::now_secs();
        if let Ok(mut state) = store.0.lock() {
            // 与 lib.rs 的 install_fonts 保持同一套记账：链接字体登记、入库时间、
            // 「导入后自动启用」的持久意图。
            if matches!(mode, crate::installer::InstallMode::Link) {
                for face in &result.installed {
                    if !std::path::Path::new(&face.path).starts_with(&library) {
                        state.linked.insert(face.path.clone());
                    }
                }
            }
            let auto = state.auto_activate_imports && result.installed.len() < 64;
            for face in &result.installed {
                let _ = crate::activation::sync(&mut state, &face.path, auto, true);
                state.added.insert(face.path.clone(), now);
            }
            if let Err(e) = store::save(&state) {
                result.errors.push(format!("保存状态失败：{e}"));
            }
            for face in &mut result.installed {
                face.active = auto;
                face.added_at = Some(now);
            }
        }
        Ok(json!({ "ok": result.errors.is_empty(), "result": result }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UninstallFontBody {
    path: String,
    #[serde(default)]
    family: String,
}

async fn uninstall_font_api(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<UninstallFontBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:library") {
        return r;
    }
    let path = body.path.trim().to_string();
    if path.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "path 不能为空");
    }
    if !std::path::Path::new(&path).is_file() {
        return fail(
            StatusCode::BAD_REQUEST,
            format!("字体文件不存在：{path}"),
        );
    }
    // 只允许动字体库里的文件：库外路径一律拒绝（链接字体请走界面里的「移除链接」，
    // 它会同时处理注册表别名，比这里硬删安全）。
    if !path_under_dir(&library_root(&hub), &path) {
        return fail(
            StatusCode::FORBIDDEN,
            format!("「{path}」不在字体库里，不允许通过 API 卸载。库外链接字体请在设置界面里移除。"),
        );
    }
    let family = if body.family.trim().is_empty() {
        std::path::Path::new(&path)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_string()
    } else {
        body.family.trim().to_string()
    };
    let store = hub.store.clone();
    match blocking(move || {
        let mut state = store.0.lock().map_err(|e| e.to_string())?;
        // 停用中的字体先恢复启用，否则文件搬走后注册表里会留下一条空路径。
        if state.deactivated.contains(&path) {
            let _ = crate::activation::sync(&mut state, &path, true, false);
        }
        state.linked.remove(&path);
        state.added.remove(&path);
        let entry = crate::installer::uninstall_quiet(&path, &family)?;
        let _ = state.record_activated(&path, false);
        store::save(&state)?;
        crate::installer::refresh_system_font_cache();
        Ok(json!({ "ok": true, "entry": entry }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

// ───────────────────────────── 字体库 ─────────────────────────────

async fn library_info(State(hub): State<Arc<Hub>>, Extension(scope): Extension<Scope>) -> Response {
    if let Err(r) = need(&scope, "read:library") {
        return r;
    }
    let (root, dirs, enabled, extra, linked) = {
        let state = match lock_state(&hub) {
            Ok(s) => s,
            Err(r) => return r,
        };
        (
            crate::scanner::effective_managed_dir(state.active_library_dir())
                .to_string_lossy()
                .into_owned(),
            state.library_dirs.clone(),
            state.library_dir_enabled,
            state.extra_dirs.clone(),
            state.linked.len(),
        )
    };
    ok_json(json!({
        "library": root,
        "libraryDirs": dirs,
        "libraryDirEnabled": enabled,
        "extraDirs": extra,
        "faceCount": fonts::face_count(),
        "familyCount": fonts::family_count(),
        "linked": linked,
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DedupeBody {
    #[serde(default)]
    dry_run: bool,
}

async fn library_dedupe(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<DedupeBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:library") {
        return r;
    }
    let root = library_root(&hub);
    let dry = body.dry_run;
    match blocking(move || {
        let rep = crate::scanner::dedupe_library(&root, dry);
        Ok(json!({ "ok": true, "dryRun": dry, "report": rep }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

async fn library_restore_deduped(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
) -> Response {
    if let Err(r) = need(&scope, "write:library") {
        return r;
    }
    let root = library_root(&hub);
    match blocking(move || {
        let rep = crate::scanner::restore_deduped(&root);
        Ok(json!({ "ok": true, "report": rep }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

// ───────────────────────────── 回收站 ─────────────────────────────

async fn list_trash_entries(
    Extension(scope): Extension<Scope>,
) -> Response {
    if let Err(r) = need(&scope, "read:trash") {
        return r;
    }
    match blocking(move || {
        let entries = crate::installer::list_trash();
        let total = entries.len();
        Ok(json!({ "total": total, "entries": entries }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

#[derive(Deserialize)]
struct TrashRestoreBody {
    id: String,
}

async fn restore_trash_entry(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<TrashRestoreBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:trash") {
        return r;
    }
    let id = body.id.trim().to_string();
    if id.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "id 不能为空");
    }
    let store = hub.store.clone();
    match blocking(move || match crate::installer::restore(&id)? {
        crate::installer::RestoreOutcome::Moved => Ok(json!({ "ok": true, "relinked": false })),
        crate::installer::RestoreOutcome::Relinked(path) => {
            let mut state = store.0.lock().map_err(|e| e.to_string())?;
            state.linked.insert(path.clone());
            store::save(&state)?;
            Ok(json!({ "ok": true, "relinked": true, "path": path }))
        }
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

async fn delete_trash_entry_api(
    Extension(scope): Extension<Scope>,
    AxPath(id): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "write:trash") {
        return r;
    }
    let id = id.trim().to_string();
    if id.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "id 不能为空");
    }
    match blocking(move || {
        crate::installer::delete_trash_entry(&id)?;
        Ok(json!({ "ok": true, "id": id }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

async fn empty_trash_api(Extension(scope): Extension<Scope>) -> Response {
    if let Err(r) = need(&scope, "write:trash") {
        return r;
    }
    match blocking(move || {
        crate::installer::empty_trash()?;
        Ok(json!({ "ok": true }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

// ───────────────────── 标签 / 标签分组 / 字体分组 ─────────────────────

async fn list_tags(State(hub): State<Arc<Hub>>, Extension(scope): Extension<Scope>) -> Response {
    if let Err(r) = need(&scope, "read:curation") {
        return r;
    }
    let state = match lock_state(&hub) {
        Ok(s) => s,
        Err(r) => return r,
    };
    ok_json(json!({
        "tags": state.tags.clone(),
        "tagMeta": state.tag_meta.clone(),
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TagPatchBody {
    /// 空串 = 清除颜色
    #[serde(default)]
    color: Option<String>,
    /// 空串 = 移出分组
    #[serde(default)]
    group: Option<String>,
    /// 改成新名字（与已有标签重名 = 合并）
    #[serde(default)]
    name: Option<String>,
}

async fn update_tag(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(name): AxPath<String>,
    Json(body): Json<TagPatchBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:curation") {
        return r;
    }
    let old = name.trim().to_string();
    if old.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "标签名不能为空");
    }
    // 先把「改成什么」全部校验完再动 state：中途 400 不能留下改了一半的内存状态。
    let new_tag = match body
        .name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(new) => match store::validate_tag_name(new) {
            Ok(n) => Some(n),
            Err(e) => return fail(StatusCode::BAD_REQUEST, e),
        },
        None => None,
    };
    let apply_color: Option<Option<String>> = match body.color {
        None => None,
        Some(c) if c.trim().is_empty() => Some(None),
        Some(c) => {
            let c = c.trim().to_string();
            if let Err(e) = store::validate_tag_color(&Some(c.clone())) {
                return fail(StatusCode::BAD_REQUEST, e);
            }
            Some(Some(c))
        }
    };
    let apply_group: Option<Option<String>> = match body.group {
        None => None,
        Some(g) if g.trim().is_empty() => Some(None),
        Some(g) => match store::validate_group_name(&g) {
            Ok(g) => Some(Some(g)),
            Err(e) => return fail(StatusCode::BAD_REQUEST, e),
        },
    };

    let mut state = match lock_state(&hub) {
        Ok(s) => s,
        Err(r) => return r,
    };
    let tag = match new_tag {
        Some(new) => {
            store::rename_tag_in_state(&mut state, &old, &new);
            new
        }
        None => old,
    };
    if let Some(color) = apply_color {
        match color {
            None => {
                if let Some(meta) = state.tag_meta.get_mut(&tag) {
                    meta.color = None;
                }
            }
            Some(c) => {
                state.tag_meta.entry(tag.clone()).or_default().color = Some(c);
            }
        }
    }
    if let Some(group) = apply_group {
        match group {
            None => {
                if let Some(meta) = state.tag_meta.get_mut(&tag) {
                    meta.group = None;
                }
            }
            Some(g) => {
                if !state.tag_groups.iter().any(|x| x.name == g) {
                    state.tag_groups.push(store::TagGroup {
                        name: g.clone(),
                        color: None,
                    });
                }
                state.tag_meta.entry(tag.clone()).or_default().group = Some(g);
            }
        }
    }
    // 清空之后什么都不表达的条目直接丢掉（与 lib.rs 的 tag_set_color 同口径）
    state
        .tag_meta
        .retain(|_, m| m.color.is_some() || m.group.is_some());
    if let Err(e) = store::save(&state) {
        return map_err(e);
    }
    ok_json(json!({ "ok": true, "tag": tag }))
}

async fn delete_tag(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(name): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "write:curation") {
        return r;
    }
    let tag = name.trim().to_string();
    if tag.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "标签名不能为空");
    }
    let mut state = match lock_state(&hub) {
        Ok(s) => s,
        Err(r) => return r,
    };
    let removed = store::delete_tag_in_state(&mut state, &tag);
    if let Err(e) = store::save(&state) {
        return map_err(e);
    }
    ok_json(json!({ "ok": true, "tag": tag, "removed": removed }))
}

/// `DELETE /tags/{name}/fonts` —— 右键菜单的「从所有字体移除」。
///
/// 与 `DELETE /tags/{name}` 的区别就一条：**标签定义与颜色/分组保留**，只摘掉关联。
/// 界面上这两个是不同按钮（D-063 把两者拆开后一直没给插件出口）。
async fn purge_tag_fonts(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(name): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "write:curation") {
        return r;
    }
    let tag = name.trim().to_string();
    if tag.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "标签名不能为空");
    }
    let mut state = match lock_state(&hub) {
        Ok(s) => s,
        Err(r) => return r,
    };
    if !state.tag_meta.contains_key(&tag) && !state.tags.values().flatten().any(|t| t == &tag) {
        return fail(StatusCode::NOT_FOUND, format!("没有名为「{tag}」的标签"));
    }
    let mut removed = 0usize;
    for list in state.tags.values_mut() {
        let before = list.len();
        list.retain(|t| t != &tag);
        removed += before - list.len();
    }
    if let Err(e) = store::save(&state) {
        return map_err(e);
    }
    ok_json(json!({ "ok": true, "tag": tag, "removed": removed }))
}

async fn list_tag_groups(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
) -> Response {
    if let Err(r) = need(&scope, "read:curation") {
        return r;
    }
    let state = match lock_state(&hub) {
        Ok(s) => s,
        Err(r) => return r,
    };
    ok_json(json!({ "groups": state.tag_groups.clone() }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TagGroupBody {
    name: String,
    #[serde(default)]
    color: Option<String>,
}

async fn create_tag_group(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<TagGroupBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:curation") {
        return r;
    }
    let name = match store::validate_group_name(&body.name) {
        Ok(n) => n,
        Err(e) => return fail(StatusCode::BAD_REQUEST, e),
    };
    let color = match body.color {
        Some(c) if !c.trim().is_empty() => {
            let c = c.trim().to_string();
            if let Err(e) = store::validate_tag_color(&Some(c.clone())) {
                return fail(StatusCode::BAD_REQUEST, e);
            }
            Some(c)
        }
        _ => None,
    };
    let mut state = match lock_state(&hub) {
        Ok(s) => s,
        Err(r) => return r,
    };
    if state.tag_groups.iter().any(|g| g.name == name) {
        return fail(
            StatusCode::BAD_REQUEST,
            format!("这个标签分组已经存在：{name}"),
        );
    }
    state.tag_groups.push(store::TagGroup {
        name: name.clone(),
        color,
    });
    if let Err(e) = store::save(&state) {
        return map_err(e);
    }
    ok_json(json!({ "ok": true, "name": name }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TagGroupPatchBody {
    /// 新名字（可选）
    #[serde(default)]
    name: Option<String>,
    /// 空串 = 清除颜色
    #[serde(default)]
    color: Option<String>,
}

async fn update_tag_group(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(name): AxPath<String>,
    Json(body): Json<TagGroupPatchBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:curation") {
        return r;
    }
    let old = name.trim().to_string();
    if old.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "分组名不能为空");
    }
    let target = match body
        .name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(n) => match store::validate_group_name(n) {
            Ok(n) => n,
            Err(e) => return fail(StatusCode::BAD_REQUEST, e),
        },
        None => old.clone(),
    };
    // 颜色先校验完再动 state
    let apply_color: Option<Option<String>> = match body.color {
        None => None,
        Some(c) if c.trim().is_empty() => Some(None),
        Some(c) => {
            let c = c.trim().to_string();
            if let Err(e) = store::validate_tag_color(&Some(c.clone())) {
                return fail(StatusCode::BAD_REQUEST, e);
            }
            Some(Some(c))
        }
    };
    let mut state = match lock_state(&hub) {
        Ok(s) => s,
        Err(r) => return r,
    };
    if target != old {
        if state.tag_groups.iter().any(|g| g.name == target) {
            return fail(
                StatusCode::BAD_REQUEST,
                format!("已经有一个叫「{target}」的标签分组了"),
            );
        }
        let Some(g) = state.tag_groups.iter_mut().find(|g| g.name == old) else {
            return fail(StatusCode::BAD_REQUEST, format!("没有这个标签分组：{old}"));
        };
        g.name = target.clone();
        for meta in state.tag_meta.values_mut() {
            if meta.group.as_deref() == Some(old.as_str()) {
                meta.group = Some(target.clone());
            }
        }
    }
    if let Some(color) = apply_color {
        let Some(g) = state.tag_groups.iter_mut().find(|g| g.name == target) else {
            return fail(StatusCode::BAD_REQUEST, format!("没有这个标签分组：{target}"));
        };
        g.color = color;
    }
    if let Err(e) = store::save(&state) {
        return map_err(e);
    }
    ok_json(json!({ "ok": true, "name": target }))
}

async fn delete_tag_group(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(name): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "write:curation") {
        return r;
    }
    let name = name.trim().to_string();
    if name.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "分组名不能为空");
    }
    let mut state = match lock_state(&hub) {
        Ok(s) => s,
        Err(r) => return r,
    };
    let freed = store::ungroup_in_state(&mut state, &name);
    state.tag_groups.retain(|g| g.name != name);
    if let Err(e) = store::save(&state) {
        return map_err(e);
    }
    ok_json(json!({ "ok": true, "name": name, "freed": freed }))
}

async fn list_collections(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
) -> Response {
    if let Err(r) = need(&scope, "read:curation") {
        return r;
    }
    let state = match lock_state(&hub) {
        Ok(s) => s,
        Err(r) => return r,
    };
    ok_json(json!({ "collections": state.collections.clone() }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CollectionBodyApi {
    name: String,
    #[serde(default)]
    families: Vec<String>,
}

async fn create_collection(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<CollectionBodyApi>,
) -> Response {
    if let Err(r) = need(&scope, "write:curation") {
        return r;
    }
    let name = match validate_collection_name(&body.name) {
        Ok(n) => n,
        Err(e) => return fail(StatusCode::BAD_REQUEST, e),
    };
    let mut state = match lock_state(&hub) {
        Ok(s) => s,
        Err(r) => return r,
    };
    state.collections.insert(name.clone(), body.families.clone());
    if let Err(e) = store::save(&state) {
        return map_err(e);
    }
    ok_json(json!({ "ok": true, "name": name, "families": body.families.len() }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CollectionPatchBody {
    /// 新名字（可选）
    #[serde(default)]
    name: Option<String>,
    /// 整份成员名单（可选；不传 = 不动成员）
    #[serde(default)]
    families: Option<Vec<String>>,
}

async fn update_collection(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(name): AxPath<String>,
    Json(body): Json<CollectionPatchBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:curation") {
        return r;
    }
    let old = name.trim().to_string();
    if old.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "分组名不能为空");
    }
    let target = match body
        .name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(n) => match validate_collection_name(n) {
            Ok(n) => n,
            Err(e) => return fail(StatusCode::BAD_REQUEST, e),
        },
        None => old.clone(),
    };
    let mut state = match lock_state(&hub) {
        Ok(s) => s,
        Err(r) => return r,
    };
    // 先确认旧分组在，再做任何改动 —— 中途 400 不能把成员名单弄丢。
    let Some(existing) = state.collections.get(&old).cloned() else {
        return fail(StatusCode::BAD_REQUEST, format!("没有这个字体分组：{old}"));
    };
    if target != old && state.collections.contains_key(&target) {
        return fail(
            StatusCode::BAD_REQUEST,
            format!("已经有一个叫「{target}」的字体分组了"),
        );
    }
    let families = body.families.unwrap_or(existing);
    let count = families.len();
    state.collections.remove(&old);
    state.collections.insert(target.clone(), families);
    if let Err(e) = store::save(&state) {
        return map_err(e);
    }
    ok_json(json!({ "ok": true, "name": target, "families": count }))
}

async fn delete_collection(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(name): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "write:curation") {
        return r;
    }
    let name = name.trim().to_string();
    if name.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "分组名不能为空");
    }
    let mut state = match lock_state(&hub) {
        Ok(s) => s,
        Err(r) => return r,
    };
    if state.collections.remove(&name).is_none() {
        return fail(StatusCode::BAD_REQUEST, format!("没有这个字体分组：{name}"));
    }
    if let Err(e) = store::save(&state) {
        return map_err(e);
    }
    ok_json(json!({ "ok": true, "name": name }))
}

// ───────────────────────────── 在线库 ─────────────────────────────

async fn online_catalogue_api(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    if let Err(r) = need(&scope, "read:online") {
        return r;
    }
    let force = query_bool(&q, "force");
    let client = {
        let state = match lock_state(&hub) {
            Ok(s) => s,
            Err(r) => return r,
        };
        crate::net::client(&state)
    };
    let client = match client {
        Ok(c) => c,
        Err(e) => return map_err(e),
    };
    match crate::online::fontsource::catalogue(&client, force).await {
        Ok(cat) => ok_json(serde_json::to_value(&cat).unwrap_or(Value::Null)),
        Err(e) => map_err(e),
    }
}

async fn online_family_api(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(id): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "read:online") {
        return r;
    }
    let id = id.trim().to_string();
    if id.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "id 不能为空");
    }
    let client = {
        let state = match lock_state(&hub) {
            Ok(s) => s,
            Err(r) => return r,
        };
        crate::net::client(&state)
    };
    let client = match client {
        Ok(c) => c,
        Err(e) => return map_err(e),
    };
    match crate::online::github::detail(&client, &id).await {
        Ok(det) => ok_json(serde_json::to_value(&det).unwrap_or(Value::Null)),
        Err(e) => map_err(e),
    }
}

async fn online_hosts_api(Extension(scope): Extension<Scope>) -> Response {
    if let Err(r) = need(&scope, "read:online") {
        return r;
    }
    ok_json(json!({ "hosts": crate::net::ALLOWED_HOSTS }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct OnlineDownloadBody {
    id: String,
    #[serde(default)]
    files: Option<Vec<String>>,
    #[serde(default)]
    license: Option<bool>,
}

async fn online_download_api(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<OnlineDownloadBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:online") {
        return r;
    }
    let id = body.id.trim().to_string();
    if id.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "id 不能为空");
    }
    let Some(app) = crate::plugins::app_handle() else {
        return fail(
            StatusCode::INTERNAL_SERVER_ERROR,
            "主程序句柄还没就绪，稍后重试",
        );
    };
    let client = {
        let state = match lock_state(&hub) {
            Ok(s) => s,
            Err(r) => return r,
        };
        crate::net::client(&state)
    };
    let client = match client {
        Ok(c) => c,
        Err(e) => return map_err(e),
    };
    match crate::online::github::download(
        &app,
        &client,
        &id,
        body.files.as_deref(),
        body.license.unwrap_or(true),
    )
    .await
    {
        Ok(res) => ok_json(serde_json::to_value(&res).unwrap_or(Value::Null)),
        Err(e) => map_err(e),
    }
}

// ───────────────────────────── 设置 / 系统 ─────────────────────────────

/// 允许原样回给客户端的 prefs 键。**白名单**，不是黑名单 ——
/// `prefs` 里混着 `apiToken` 这类密钥，黑名单漏一个就是一次泄漏。
const SAFE_PREF_KEYS: &[&str] = &[
    "updateCheck",
    "updateLastCheck",
    "updateSkipped",
    "apiEnabled",
    "apiPort",
    "apiDangerous",
];

async fn get_settings_api(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
) -> Response {
    if let Err(r) = need(&scope, "read:settings") {
        return r;
    }
    let state = match lock_state(&hub) {
        Ok(s) => s,
        Err(r) => return r,
    };
    let prefs_src = state.prefs.clone();
    let mut prefs = serde_json::Map::new();
    for key in SAFE_PREF_KEYS {
        if let Some(v) = prefs_src.get(*key) {
            prefs.insert((*key).to_string(), v.clone());
        }
    }
    let kept = prefs.len();
    let total = prefs_src.as_object().map(|o| o.len()).unwrap_or(0);
    let cfg = hub.cfg.lock().map(|c| c.clone()).unwrap_or_default();
    ok_json(json!({
        "extraDirs": state.extra_dirs.clone(),
        "watchEnabled": state.watch_enabled,
        "autoActivateImports": state.auto_activate_imports,
        "libraryDir": state.library_dir.clone(),
        "libraryDirs": state.library_dirs.clone(),
        "libraryDirEnabled": state.library_dir_enabled,
        "affinityEnabled": state.affinity_enabled,
        "affinityDeactivateOnQuit": state.affinity_deactivate_on_quit,
        "onlineFontsEnabled": state.online_fonts_enabled,
        "prefs": Value::Object(prefs),
        // 被滤掉的键数（只报数量，不报名字 —— 名字本身就暴露「这里有个密钥」）
        "prefsRedacted": total.saturating_sub(kept),
        "api": {
            "enabled": cfg.enabled,
            "port": cfg.port,
            "dangerous": cfg.dangerous,
            "tokenName": scope.name,
        },
    }))
}

async fn put_settings_api(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<HashMap<String, Value>>,
) -> Response {
    if let Err(r) = need(&scope, "write:settings") {
        return r;
    }
    if body.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "请求体是空的：至少要带一个白名单里的设置键");
    }
    let mut unknown: Vec<String> = Vec::new();
    let mut watch: Option<bool> = None;
    let mut auto_imports: Option<bool> = None;
    let mut affinity_quit: Option<bool> = None;
    let mut online: Option<bool> = None;
    let mut update_check: Option<bool> = None;
    for (k, v) in &body {
        match k.as_str() {
            "watchEnabled" => match v.as_bool() {
                Some(b) => watch = Some(b),
                None => return fail(StatusCode::BAD_REQUEST, "watchEnabled 必须是 true / false"),
            },
            "autoActivateImports" => match v.as_bool() {
                Some(b) => auto_imports = Some(b),
                None => return fail(StatusCode::BAD_REQUEST, "autoActivateImports 必须是 true / false"),
            },
            "affinityDeactivateOnQuit" => match v.as_bool() {
                Some(b) => affinity_quit = Some(b),
                None => {
                    return fail(
                        StatusCode::BAD_REQUEST,
                        "affinityDeactivateOnQuit 必须是 true / false",
                    )
                }
            },
            "onlineFontsEnabled" => match v.as_bool() {
                Some(b) => online = Some(b),
                None => return fail(StatusCode::BAD_REQUEST, "onlineFontsEnabled 必须是 true / false"),
            },
            "updateCheck" => match v.as_bool() {
                Some(b) => update_check = Some(b),
                None => return fail(StatusCode::BAD_REQUEST, "updateCheck 必须是 true / false"),
            },
            other => unknown.push(other.to_string()),
        }
    }
    if !unknown.is_empty() {
        return fail(
            StatusCode::BAD_REQUEST,
            format!(
                "这些设置项不能通过本地 API 修改：{}。字体库地址涉及整套换库流程（旧库登记退场、业务数据搬迁），请用界面切换",
                unknown.join("、")
            ),
        );
    }
    let mut changed: Vec<&str> = Vec::new();
    let mut state = match lock_state(&hub) {
        Ok(s) => s,
        Err(r) => return r,
    };
    if let Some(b) = watch {
        state.watch_enabled = b;
        changed.push("watchEnabled");
    }
    if let Some(b) = auto_imports {
        state.auto_activate_imports = b;
        changed.push("autoActivateImports");
    }
    if let Some(b) = affinity_quit {
        state.affinity_deactivate_on_quit = b;
        changed.push("affinityDeactivateOnQuit");
    }
    if let Some(b) = online {
        state.online_fonts_enabled = b;
        changed.push("onlineFontsEnabled");
    }
    if let Some(b) = update_check {
        if let Some(p) = state.prefs.as_object_mut() {
            p.insert("updateCheck".into(), json!(b));
            changed.push("updateCheck");
        }
    }
    if let Err(e) = store::save(&state) {
        return map_err(e);
    }
    ok_json(json!({ "ok": true, "updated": changed }))
}

async fn get_features_api(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
) -> Response {
    if let Err(r) = need(&scope, "read:settings") {
        return r;
    }
    let online = hub
        .store
        .0
        .lock()
        .map(|s| s.online_fonts_enabled)
        .unwrap_or(false);
    let install_kind = match crate::update::install_kind() {
        crate::update::InstallKind::PerUser => "user",
        crate::update::InstallKind::PerMachine => "system",
        crate::update::InstallKind::Portable => "portable",
    };
    ok_json(json!({
        "apiVersion": API_VERSION,
        "features": {
            "fonts": true,
            "library": true,
            "trash": true,
            "tags": true,
            "collections": true,
            "snapshots": true,
            "curation": true,
            "online": online,
            "plugins": true,
            "runtimes": true,
            "update": true,
            "export": ["pack", "fonts", "folder", "cancel"],
            "import": true,
            "systemOpen": true,
        },
        "permissions": PERMS,
        "installKind": install_kind,
        "platform": std::env::consts::OS,
    }))
}

async fn system_paths(State(hub): State<Arc<Hub>>, Extension(scope): Extension<Scope>) -> Response {
    if let Err(r) = need(&scope, "read:settings") {
        return r;
    }
    let (library, dirs) = {
        let state = match lock_state(&hub) {
            Ok(s) => s,
            Err(r) => return r,
        };
        (
            crate::scanner::effective_managed_dir(state.active_library_dir())
                .to_string_lossy()
                .into_owned(),
            state.library_dirs.clone(),
        )
    };
    ok_json(json!({
        "dataRoot": store::data_root().to_string_lossy().into_owned(),
        "library": library,
        "libraryDirs": dirs,
        "plugins": crate::plugins::plugins_dir().to_string_lossy().into_owned(),
        "online": crate::online::online_dir().to_string_lossy().into_owned(),
        "trash": store::trash_dir().to_string_lossy().into_owned(),
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SystemOpenBody {
    #[serde(default)]
    path: Option<String>,
    #[serde(default)]
    url: Option<String>,
}

async fn system_open(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<SystemOpenBody>,
) -> Response {
    if let Err(r) = need(&scope, "open:external") {
        return r;
    }
    let Some(app) = crate::plugins::app_handle() else {
        return fail(
            StatusCode::INTERNAL_SERVER_ERROR,
            "主程序句柄还没就绪，稍后重试",
        );
    };
    let opener = tauri_plugin_opener::OpenerExt::opener(&app);

    if let Some(url) = body.url.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if !url.starts_with("https://") && !url.starts_with("http://") {
            return fail(
                StatusCode::BAD_REQUEST,
                format!("只允许 http(s) URL，拒绝：{url}"),
            );
        }
        if url.chars().any(|c| c.is_control() || c.is_whitespace()) || url.chars().count() > 2048 {
            return fail(
                StatusCode::BAD_REQUEST,
                "URL 里不能有空白 / 控制字符，且长度不超过 2048",
            );
        }
        return match opener.open_url(url.to_string(), None::<&str>) {
            Ok(()) => ok_json(json!({ "ok": true, "opened": "url" })),
            Err(e) => map_err(e.to_string()),
        };
    }

    let Some(path) = body.path.as_deref().map(str::trim).filter(|s| !s.is_empty()) else {
        return fail(
            StatusCode::BAD_REQUEST,
            "path 与 url 至少给一个（url 只接受 http(s)）",
        );
    };
    let p = std::path::Path::new(path);
    if !p.exists() {
        return fail(StatusCode::BAD_REQUEST, format!("路径不存在：{path}"));
    }
    // 只允许「数据根 / 字体库（含库清单）内」的路径：不给插件当任意文件打开器。
    let mut roots: Vec<std::path::PathBuf> = vec![store::data_root(), library_root(&hub)];
    if let Ok(state) = hub.store.0.lock() {
        roots.extend(
            state
                .library_dirs
                .iter()
                .map(|d| std::path::PathBuf::from(d.as_str())),
        );
    }
    if !roots.iter().any(|r| path_under_dir(r, path)) {
        return fail(
            StatusCode::FORBIDDEN,
            format!("「{path}」不在数据根或字体库里，不允许通过 API 打开"),
        );
    }
    match opener.open_path(path.to_string(), None::<&str>) {
        Ok(()) => ok_json(json!({ "ok": true, "opened": "path" })),
        Err(e) => map_err(e.to_string()),
    }
}

// ───────────────────────────── 插件 / 运行时 ─────────────────────────────

async fn list_plugins_api(
    Extension(scope): Extension<Scope>,
) -> Response {
    if let Err(r) = need(&scope, "read:plugins") {
        return r;
    }
    match blocking(move || {
        let list = crate::plugins::list();
        let total = list.len();
        Ok(json!({ "total": total, "plugins": list }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct EnablePluginBody {
    /// 不传 = true（路由名就是 enable；显式传 false 等于停用）
    #[serde(default)]
    enabled: Option<bool>,
}

async fn enable_plugin_api(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    AxPath(id): AxPath<String>,
    Json(body): Json<EnablePluginBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:plugins") {
        return r;
    }
    let id = id.trim().to_string();
    if id.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "插件 id 不能为空");
    }
    let enabled = body.enabled.unwrap_or(true);
    let store = hub.store.clone();
    match blocking(move || {
        if enabled {
            crate::plugins::enable(&id).map(|_| ())?;
        } else {
            // 插件可能自己先退了：关开关不该报错，用户的本意就是「别再让它开」
            let _ = crate::plugins::disable(&id);
        }
        crate::plugins::remember(&store, &id, enabled);
        let state = store.0.lock().map_err(|e| e.to_string())?;
        store::save_prefs(&state)?;
        Ok(json!({ "ok": true, "id": id, "enabled": enabled }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InstallPluginBody {
    path: String,
}

async fn install_plugin_api(
    Extension(scope): Extension<Scope>,
    Json(body): Json<InstallPluginBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:plugins") {
        return r;
    }
    let path = body.path.trim().to_string();
    if path.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "path 不能为空");
    }
    if !path.to_ascii_lowercase().ends_with(".zip") {
        return fail(
            StatusCode::BAD_REQUEST,
            "只接受插件 zip 包（.zip）；解压后的目录请放进插件目录后重扫",
        );
    }
    if !std::path::Path::new(&path).is_file() {
        return fail(StatusCode::BAD_REQUEST, format!("插件包不存在：{path}"));
    }
    match blocking(move || {
        // 插件数据不可信：任何 panic 都换成错误返回
        let out = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let (id, name, version) = crate::plugins::install_zip(std::path::Path::new(&path))?;
            let restarted = crate::plugins::restart_if_running(&id);
            Ok(json!({
                "ok": true,
                "id": id,
                "name": name,
                "version": version,
                "restarted": restarted,
            }))
        }));
        out.unwrap_or_else(|_| Err("安装插件包时出错了（已拦下，软件继续运行）；详情见日志".into()))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

async fn list_runtimes_api(
    Extension(scope): Extension<Scope>,
) -> Response {
    if let Err(r) = need(&scope, "read:runtimes") {
        return r;
    }
    match blocking(move || {
        let list = crate::plugins::runtimes_status();
        let total = list.len();
        Ok(json!({ "total": total, "runtimes": list }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

async fn download_runtime_api(
    Extension(scope): Extension<Scope>,
    AxPath(kind): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "write:runtimes") {
        return r;
    }
    let kind = kind.trim().to_ascii_lowercase();
    if kind != "python" && kind != "node" {
        return fail(
            StatusCode::BAD_REQUEST,
            format!("未知运行时：{kind}（只能是 python / node）"),
        );
    }
    let Some(app) = crate::plugins::app_handle() else {
        return fail(
            StatusCode::INTERNAL_SERVER_ERROR,
            "主程序句柄还没就绪，稍后重试",
        );
    };
    match blocking(move || {
        // runtime_download 自己起下载线程，立即返回；进度走 runtime:progress 事件。
        crate::plugins::runtime_download(app, &kind)?;
        Ok(json!({ "ok": true, "kind": kind, "started": true }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

async fn remove_runtime_api(
    Extension(scope): Extension<Scope>,
    AxPath(kind): AxPath<String>,
) -> Response {
    if let Err(r) = need(&scope, "write:runtimes") {
        return r;
    }
    let kind = kind.trim().to_ascii_lowercase();
    if kind != "python" && kind != "node" {
        return fail(
            StatusCode::BAD_REQUEST,
            format!("未知运行时：{kind}（只能是 python / node）"),
        );
    }
    match blocking(move || {
        crate::plugins::runtime_delete(&kind)?;
        Ok(json!({ "ok": true, "kind": kind }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

// ───────────────────────────── 更新 ─────────────────────────────

async fn check_update_api(
    Extension(scope): Extension<Scope>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    if let Err(r) = need(&scope, "read:update") {
        return r;
    }
    let force = query_bool(&q, "force");
    match crate::update::check(force).await {
        Ok(info) => ok_json(json!({
            "ok": true,
            "update": serde_json::to_value(&info).unwrap_or(Value::Null),
        })),
        Err(e) => map_err(e),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateDownloadBody {
    url: String,
    name: String,
    sha256: String,
    #[serde(default)]
    asset_id: u64,
}

async fn download_update_api(
    Extension(scope): Extension<Scope>,
    Json(body): Json<UpdateDownloadBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:update") {
        return r;
    }
    let url = body.url.trim().to_string();
    let name = body.name.trim().to_string();
    let sha = body.sha256.trim().to_ascii_lowercase();
    if url.is_empty() || name.is_empty() || sha.is_empty() {
        return fail(
            StatusCode::BAD_REQUEST,
            "url / name / sha256 都不能为空（没有 SHA-256 一律不下载）",
        );
    }
    let Some(app) = crate::plugins::app_handle() else {
        return fail(
            StatusCode::INTERNAL_SERVER_ERROR,
            "主程序句柄还没就绪，稍后重试",
        );
    };
    let asset_id = body.asset_id;
    match blocking(move || {
        let path = crate::update::download_setup(&app, &url, &name, &sha, asset_id)?;
        Ok(json!({ "ok": true, "path": path }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateInstallBody {
    path: String,
    sha256: String,
    #[serde(default)]
    version: String,
}

async fn install_update_api(
    Extension(scope): Extension<Scope>,
    Json(body): Json<UpdateInstallBody>,
) -> Response {
    if let Err(r) = need(&scope, "write:update") {
        return r;
    }
    let path = body.path.trim().to_string();
    let sha = body.sha256.trim().to_ascii_lowercase();
    if path.is_empty() || sha.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "path / sha256 都不能为空");
    }
    if !std::path::Path::new(&path).is_file() {
        return fail(StatusCode::BAD_REQUEST, format!("安装包不存在：{path}"));
    }
    let Some(app) = crate::plugins::app_handle() else {
        return fail(
            StatusCode::INTERNAL_SERVER_ERROR,
            "主程序句柄还没就绪，稍后重试",
        );
    };
    let version = body.version;
    match blocking(move || {
        let out = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            crate::update::install_setup(&app, &path, &sha, version.as_str())
        }));
        match out {
            // 正常返回表示「已交给等待脚本」，程序会在约 1.2 秒后退出并静默安装。
            Ok(Ok(())) => Ok(json!({ "ok": true, "restarting": true })),
            Ok(Err(e)) => Err(e),
            Err(_) => Err("安装出错（已拦下，软件继续运行）；详情见日志".into()),
        }
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

// ───────────────────────────── 导出 ─────────────────────────────

/// 导出源允许的两类位置：字体库里，或系统字体目录里。
fn export_source_allowed(hub: &Hub, path: &str) -> bool {
    if path_under_dir(&library_root(hub), path) {
        return true;
    }
    crate::scanner::system_font_dirs()
        .iter()
        .any(|d| path_under_dir(d, path))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportFontsBody {
    paths: Vec<String>,
    dest_dir: String,
}

async fn export_fonts_api(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<ExportFontsBody>,
) -> Response {
    if let Err(r) = need(&scope, "export") {
        return r;
    }
    if body.paths.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "paths 不能为空");
    }
    let dest_dir = body.dest_dir.trim().to_string();
    if !std::path::Path::new(&dest_dir).is_dir() {
        return fail(
            StatusCode::BAD_REQUEST,
            format!("目标目录不存在：{dest_dir}"),
        );
    }
    let bad: Vec<String> = body
        .paths
        .iter()
        .filter(|p| !export_source_allowed(&hub, p.as_str()))
        .cloned()
        .collect();
    if !bad.is_empty() {
        return fail(
            StatusCode::FORBIDDEN,
            format!(
                "只允许导出字体库或系统字体目录里的文件：{}",
                bad.iter().take(3).cloned().collect::<Vec<_>>().join("、")
            ),
        );
    }
    let paths = body.paths;
    match blocking(move || {
        let dir = std::path::Path::new(&dest_dir);
        let mut copied = 0usize;
        for p in &paths {
            let src = std::path::Path::new(p);
            if !src.is_file() {
                return Err(format!("不是字体文件：{p}"));
            }
            let name = src
                .file_name()
                .ok_or_else(|| format!("取不到文件名：{p}"))?;
            std::fs::copy(src, dir.join(name)).map_err(|e| format!("复制失败 {p}：{e}"))?;
            copied += 1;
        }
        Ok(json!({ "ok": true, "count": copied, "destDir": dest_dir }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportFolderBody {
    font_path: String,
    dest: String,
    #[serde(default)]
    family_paths: Vec<String>,
}

async fn export_folder_api(
    State(hub): State<Arc<Hub>>,
    Extension(scope): Extension<Scope>,
    Json(body): Json<ExportFolderBody>,
) -> Response {
    if let Err(r) = need(&scope, "export") {
        return r;
    }
    let font_path = body.font_path.trim().to_string();
    let dest = body.dest.trim().to_string();
    if font_path.is_empty() || dest.is_empty() {
        return fail(StatusCode::BAD_REQUEST, "fontPath / dest 都不能为空");
    }
    if !std::path::Path::new(&font_path).is_file() {
        return fail(
            StatusCode::BAD_REQUEST,
            format!("字体文件不存在：{font_path}"),
        );
    }
    if !export_source_allowed(&hub, &font_path) {
        return fail(
            StatusCode::FORBIDDEN,
            format!("「{font_path}」不在字体库或系统字体目录里，不允许导出"),
        );
    }
    let family_paths = body.family_paths;
    match blocking(move || {
        let rep = crate::folder_export::export_folder(
            std::path::Path::new(&font_path),
            std::path::Path::new(&dest),
            &family_paths,
        )?;
        Ok(json!({ "ok": true, "report": rep }))
    })
    .await
    {
        Ok(v) => ok_json(v),
        Err(r) => r,
    }
}

async fn cancel_export_api(Extension(scope): Extension<Scope>) -> Response {
    if let Err(r) = need(&scope, "export") {
        return r;
    }
    crate::library_pack::request_pack_cancel();
    ok_json(json!({ "ok": true, "cancelled": true }))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 端口口径：0 / 缺失 / 越界一律当自动，1024..=65535 原样保留
    #[test]
    fn port_normalization_bounds() {
        assert_eq!(normalize_port(None), 0);
        assert_eq!(normalize_port(Some(0)), 0);
        assert_eq!(normalize_port(Some(80)), 0, "1024 以下要提权，不接受");
        assert_eq!(normalize_port(Some(1023)), 0);
        assert_eq!(normalize_port(Some(1024)), 1024);
        assert_eq!(normalize_port(Some(51482)), 51482);
        assert_eq!(normalize_port(Some(65535)), 65535);
        assert_eq!(normalize_port(Some(65536)), 0);
        assert_eq!(normalize_port(Some(-1)), 0);
    }

    /// 激活接口的路径闸门：库内放行、库外拒绝、显式登记的链接字体放行（S8）
    #[test]
    fn activation_path_gate() {
        let root = std::env::temp_dir().join(format!("zfm-api-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("lib")).unwrap();
        let inside = root.join("lib").join("A.ttf");
        let outside = root.join("B.ttf");
        let linked = root.join("C.ttf");
        for p in [&inside, &outside, &linked] {
            std::fs::write(p, b"x").unwrap();
        }
        let mut st = crate::store::AppState::default();
        st.library_dir = Some(root.join("lib").to_string_lossy().into_owned());
        st.linked.insert(linked.to_string_lossy().into_owned());
        let store = Store(std::sync::Arc::new(std::sync::Mutex::new(st)));

        let p = |x: &std::path::Path| x.to_string_lossy().into_owned();
        assert!(path_in_library(&store, &p(&inside)), "库内字体必须放行");
        assert!(!path_in_library(&store, &p(&outside)), "库外任意文件必须拒绝");
        assert!(path_in_library(&store, &p(&linked)), "链接字体在库外也要放行");
        assert!(!path_in_library(&store, &p(&root.join("missing.ttf"))), "不存在的路径拒绝");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// Host 白名单：只认回环写法，挡住 DNS rebinding（S3）
    #[test]
    fn host_gate_rejects_remote_hosts() {
        let mut h = HeaderMap::new();
        h.insert(axum::http::header::HOST, "127.0.0.1:51482".parse().unwrap());
        assert!(host_allowed(&h));
        h.insert(axum::http::header::HOST, "localhost".parse().unwrap());
        assert!(host_allowed(&h));
        h.insert(axum::http::header::HOST, "[::1]:8080".parse().unwrap());
        assert!(host_allowed(&h));
        h.insert(axum::http::header::HOST, "evil.example:51482".parse().unwrap());
        assert!(!host_allowed(&h));
    }

    /// 插件权限收敛：`*` 与拼错的名字必须被丢掉，否则一行 manifest 就能绕过整张权限表
    #[test]
    fn plugin_perms_are_whitelisted() {
        let s = |v: &[&str]| v.iter().map(|x| x.to_string()).collect::<Vec<_>>();

        let (keep, drop) = sanitize_plugin_perms(&s(&["*"]));
        assert!(keep.is_empty(), "`*` 绝不能换来全权，实际 {:?}", keep);
        assert_eq!(drop, s(&["*"]));

        let (keep, drop) = sanitize_plugin_perms(&s(&["read:fonts", "*", "read:font"]));
        assert_eq!(keep, s(&["read:fonts"]));
        assert_eq!(drop, s(&["*", "read:font"]), "未知权限名要回报，插件作者才知道自己拼错了");

        // 去重 + 去空白，但顺序保持申报顺序（日志/界面读起来和 manifest 一致）
        let (keep, drop) = sanitize_plugin_perms(&s(&[" write:curation ", "read:fonts", "write:curation"]));
        assert_eq!(keep, s(&["write:curation", "read:fonts"]));
        assert!(drop.is_empty());

        // 全表都认得
        let all = PERMS.iter().map(|p| p.to_string()).collect::<Vec<_>>();
        let (keep, drop) = sanitize_plugin_perms(&all);
        assert_eq!(keep.len(), PERMS.len());
        assert!(drop.is_empty());
    }

    /// 从源码里抠出 `.route(路径, 方法(...))`：路径 = 第一个字符串字面量，
    /// 方法 = 括号内的 `get(` / `post(` / `put(` / `delete(` / `patch(` 等。
    fn parse_routes(src: &str) -> Vec<(String, String)> {
        // 拼出来是为了让本文件里不出现会被自己匹配到的字面量
        let marker = concat!(".", "route(");
        let bytes = src.as_bytes();
        let mut out = Vec::new();
        let mut i = 0;
        while let Some(pos) = src[i..].find(marker) {
            let start = i + pos + marker.len();
            let mut depth = 1usize;
            let mut j = start;
            while j < bytes.len() {
                match bytes[j] {
                    b'(' => depth += 1,
                    b')' => {
                        depth -= 1;
                        if depth == 0 {
                            break;
                        }
                    }
                    _ => {}
                }
                j += 1;
            }
            let call = &src[start..j];
            i = j;
            let Some(q0) = call.find('"') else { continue };
            let Some(q1) = call[q0 + 1..].find('"').map(|x| x + q0 + 1) else {
                continue;
            };
            let path = &call[q0 + 1..q1];
            for m in ["get", "post", "put", "delete", "patch", "head", "options"] {
                if call[q1..].contains(&format!("{m}(")) {
                    out.push((m.to_uppercase(), path.to_string()));
                }
            }
        }
        out
    }

    /// 1.9.11 的两条新路由：权限必须是精确的那一项，不能被前缀规则吃掉。
    ///
    /// `/fonts/apply` 撞的是 `"POST" if p.starts_with("/fonts/")` 那条 —— match 自上而下
    /// 取第一条命中，顺序写反了它就会拿到 `write:fonts`（能改系统字体表的权限），
    /// 等于把一个「驱动别人软件」的动作混进了「启用/停用」里。这条单测钉住顺序。
    #[test]
    fn apply_and_active_use_their_own_perm() {
        assert_eq!(perm_for("POST", "/api/v1/fonts/apply"), Some("write:apply"));
        assert_eq!(perm_for("GET", "/api/v1/apps/active"), Some("read:apps"));
        // 相邻的既有路由不能被新规则带偏
        assert_eq!(perm_for("POST", "/api/v1/fonts/activate"), Some("write:fonts"));
        assert_eq!(perm_for("POST", "/api/v1/fonts/deactivate"), Some("write:fonts"));
        // 两个新权限本身必须在名单里，否则插件永远申请不到
        assert!(PERMS.contains(&"write:apply"));
        assert!(PERMS.contains(&"read:apps"));
    }

    /// 1.9.11 的两个 handler：不起 HTTP 服务也能验「闸门 + 参数校验 + 响应形状」。
    ///
    /// 为什么不走真 HTTP：那要先开本地 API、拿令牌、还要能起 PowerShell 真去驱动 PS。
    /// 这三条测试都在**进入 adobe::apply 之前**返回，所以跑起来是毫秒级、不碰任何外部软件。
    #[test]
    fn apply_font_gates_and_validates() {
        let body = |app: &str, ps: &str, family: &str| ApplyFontBody {
            app: app.into(),
            postscript_name: ps.into(),
            label: String::new(),
            family: family.into(),
            aliases: Vec::new(),
        };

        // ① 权限不够 → 403，而且必须发生在参数校验之前（中间件口径：先鉴权再解析）
        let weak = Scope {
            name: "p".into(),
            perms: vec!["read:fonts".into()],
        };
        let res = tauri::async_runtime::block_on(apply_font(
            Extension(weak),
            Json(body("notepad", "X-Reg", "X")),
        ));
        assert_eq!(res.status(), StatusCode::FORBIDDEN);

        // ② app 不认识 → 400
        let res = tauri::async_runtime::block_on(apply_font(
            Extension(Scope::full("test")),
            Json(body("notepad", "X-Reg", "X")),
        ));
        assert_eq!(res.status(), StatusCode::BAD_REQUEST);

        // ③ 缺 postscriptName / family → 400
        for (ps, family) in [("", "X"), ("X-Reg", "")] {
            let res = tauri::async_runtime::block_on(apply_font(
                Extension(Scope::full("test")),
                Json(body("photoshop", ps, family)),
            ));
            assert_eq!(res.status(), StatusCode::BAD_REQUEST, "ps={ps:?} family={family:?}");
        }
    }

    /// `/apps/active` 永远 200：没有目标时返回 `{"app":null,"exe":""}` 是**正常状态**，
    /// 不是错误。这条钉住「形状不会变」—— 插件的「自动」项按这个形状解包。
    #[test]
    fn active_app_always_answers_200_with_shape() {
        let res = tauri::async_runtime::block_on(active_app(Extension(Scope::full("test"))));
        assert_eq!(res.status(), StatusCode::OK);
        let bytes = tauri::async_runtime::block_on(axum::body::to_bytes(res.into_body(), 4096))
            .expect("读响应体失败");
        let v: Value = serde_json::from_slice(&bytes).expect("响应不是 JSON");
        assert!(v.get("app").is_some(), "缺 app 字段：{v}");
        assert!(v.get("exe").is_some(), "缺 exe 字段：{v}");
        // app 要么是三个标识之一，要么是 null；不能是别的字符串
        match v.get("app") {
            Some(Value::Null) => {}
            Some(Value::String(s)) => {
                assert!(
                    ["photoshop", "illustrator", "coreldraw"].contains(&s.as_str()),
                    "app 返回了意料外的值：{s}"
                );
            }
            other => panic!("app 字段类型不对：{other:?}"),
        }

        // 权限不够 → 403（同样先于任何窗口探测）
        let weak = Scope {
            name: "p".into(),
            perms: vec!["read:fonts".into()],
        };
        let res = tauri::async_runtime::block_on(active_app(Extension(weak)));
        assert_eq!(res.status(), StatusCode::FORBIDDEN);
    }

    /// 每条路由都必须落在权限表里（或显式豁免名单里）。
    ///
    /// `perm_for` 末尾的 `_ => None` 是**默认放行**：以后加接口忘了登记，就是一条无声的
    /// 越权通道 —— 受限令牌照样能打通。这条单测直接读本文件源码里的路由声明，
    /// 新增端点不写权限会立刻变红，不需要人去记「记得同步权限表」。
    #[test]
    fn dangerous_perms_and_client_names() {
        // 只有「改字体库 / 改系统字体状态」这三类算重大操作
        for perm in ["write:fonts", "import", "write:snapshot"] {
            assert!(is_dangerous(perm), "{perm} 应该是重大操作");
        }
        for perm in ["read:fonts", "write:apply", "read:curation", "write:curation", "export"] {
            assert!(!is_dangerous(perm), "{perm} 不该被拦");
        }

        let mut headers = axum::http::HeaderMap::new();
        // 插件令牌：名字就是插件 id，改不了
        let plugin = Scope { name: "com.example.p".into(), perms: vec!["*".into()] };
        assert_eq!(client_name(&plugin, &headers), "com.example.p");

        // 主令牌：默认算「本地 API 脚本」，带 x-zfm-client: mcp 才算 MCP
        let app = Scope::full("app");
        assert_eq!(client_name(&app, &headers), "api");
        headers.insert("x-zfm-client", "MCP".parse().unwrap());
        assert_eq!(client_name(&app, &headers), "mcp");
        headers.insert("x-zfm-client", "whatever".parse().unwrap());
        assert_eq!(client_name(&app, &headers), "api");

        // 带名字的客户端：多个 MCP / 多个脚本可以分开授权
        headers.insert("x-zfm-client", "mcp:claude".parse().unwrap());
        assert_eq!(client_name(&app, &headers), "mcp:claude");
        headers.insert("x-zfm-client", "API:Backup".parse().unwrap());
        assert_eq!(client_name(&app, &headers), "api:backup");
        // 非法值（空格 / 超长 / 怪字符）一律退回 api
        headers.insert("x-zfm-client", "mcp: bad name".parse().unwrap());
        assert_eq!(client_name(&app, &headers), "api");

        // 类级别授权：勾了 mcp 就等于允许所有 MCP（含 mcp:claude）
        let mut cfg = Cfg::default();
        cfg.allow.insert("mcp".into());
        assert!(client_allowed(&cfg, "mcp"));
        assert!(client_allowed(&cfg, "mcp:claude"));
        assert!(!client_allowed(&cfg, "api"));
        assert!(!client_allowed(&cfg, "api:backup"));

        // 通配符写法同样成立
        let mut cfg2 = Cfg::default();
        cfg2.allow.insert("api:*".into());
        assert!(client_allowed(&cfg2, "api:backup"));
        assert!(!client_allowed(&cfg2, "mcp:claude"));

        // 插件 id 只认精确匹配
        let mut cfg3 = Cfg::default();
        cfg3.allow.insert("com.example.p".into());
        assert!(client_allowed(&cfg3, "com.example.p"));
        assert!(!client_allowed(&cfg3, "com.example.q"));
    }

    /// 插件单项授权曾经完全失效，两层原因叠在一起：
    /// 1. 插件令牌的 `Scope.name` 是 `plugin:<id>`（见 plugins.rs 签发处），而 prefs 里存的是裸 id
    ///    —— 不剥前缀，`client_allowed` 会把 class 拆成 `plugin`，怎么都对不上；
    /// 2. id 原样大写（`FM-ADOBE-FONT`）、prefs 存小写，旧的 `contains` 又区分大小写。
    ///
    /// 这条用例照**生产形状**造 Scope，并把 `client_name` → `client_allowed` 串起来断言，
    /// 而不是只测各自的中间量 —— 上一版就是因为用了生产里不存在的 `Scope{name:"FM-ADOBE-FONT"}`
    /// 才两处一起绿、线上一起错。
    #[test]
    fn client_allowed_is_case_insensitive() {
        let headers = axum::http::HeaderMap::new();

        // ── 身份侧：生产形状是 `plugin:<id>`，必须剥前缀 + 转小写 ──
        let plugin = Scope { name: "plugin:FM-ADOBE-FONT".into(), perms: vec!["*".into()] };
        assert_eq!(
            client_name(&plugin, &headers),
            "fm-adobe-font",
            "`plugin:` 前缀要剥掉，id 要转小写"
        );
        // 防御性：万一以后签发处改成裸 id，也不能带着大写走
        let bare = Scope { name: "FM-ADOBE-FONT".into(), perms: vec!["*".into()] };
        assert_eq!(client_name(&bare, &headers), "fm-adobe-font", "裸 id 也支持");
        // 两端空白顺手洗掉
        let padded = Scope { name: "  plugin:FM-ADOBE-FONT  ".into(), perms: vec!["*".into()] };
        assert_eq!(client_name(&padded, &headers), "fm-adobe-font", "两端空白也要洗掉");

        // ── 端到端：用户点勾选后真正走的那条链 ──
        // prefs 里是 `api_set_dangerous_allow` 写进去的小写裸 id
        let mut allow = Cfg::default();
        allow.allow.insert("fm-adobe-font".into());
        let who = client_name(&plugin, &headers);
        assert!(
            client_allowed(&allow, &who),
            "端到端必须放行：allow={:?} / client_name={who}",
            allow.allow
        );
        // 别的插件不能被顺手放行
        let other = Scope { name: "plugin:FM-OTHER-FONT".into(), perms: vec!["*".into()] };
        assert!(!client_allowed(&allow, &client_name(&other, &headers)), "别的插件不能跟着放行");
        // 没勾的插件（allow 里只有 api / mcp）也不行
        let mut notick = Cfg::default();
        notick.allow.insert("api".into());
        notick.allow.insert("mcp".into());
        assert!(
            !client_allowed(&notick, &client_name(&plugin, &headers)),
            "勾了 api / mcp 不该把插件也带过"
        );

        // ── 判权侧的大小写不敏感（含历史 prefs 里的混合大小写）──
        assert!(client_allowed(&allow, "FM-ADOBE-FONT"), "大写 who 必须命中");
        assert!(client_allowed(&allow, "fm-adobe-font"), "小写当然也命中");
        assert!(client_allowed(&allow, " FM-ADOBE-FONT "), "带空白的 who 也要命中");
        let mut upper = Cfg::default();
        upper.allow.insert("FM-ADOBE-FONT".into());
        assert!(client_allowed(&upper, "fm-adobe-font"), "allow 大写 / who 小写也要命中");

        // ── 类级别：勾 mcp 放行所有 mcp:xxx，且同样大小写不敏感 ──
        let mut class = Cfg::default();
        class.allow.insert("mcp".into());
        assert!(client_allowed(&class, "mcp:claude"), "类级别放行带名字的");
        assert!(client_allowed(&class, "MCP:Claude"), "类级别比较也不区分大小写");
        assert!(!client_allowed(&class, "api:backup"), "不能串到另一类");

        // 只单独授权 mcp:claude 时，别的 MCP 客户端不能被带过
        let mut named = Cfg::default();
        named.allow.insert("mcp:claude".into());
        assert!(client_allowed(&named, "mcp:claude"));
        assert!(!client_allowed(&named, "mcp:other"), "没单独授权的不行");
        assert!(!client_allowed(&named, "mcp"), "具名授权不等于类级别授权");

        // 通配符写法同样大小写不敏感
        let mut star = Cfg::default();
        star.allow.insert("API:*".into());
        assert!(client_allowed(&star, "api:backup"));

        // allow 为空 → 谁都不放行
        let empty = Cfg::default();
        for who in ["api", "mcp", "fm-adobe-font", "mcp:claude"] {
            assert!(!client_allowed(&empty, who), "allow 为空时 {who} 不该被放行");
        }
    }

    #[test]
    fn every_route_is_gated() {
        // 只需令牌、不需要额外权限的路由（探活 + 接口目录）
        const EXEMPT: &[(&str, &str)] = &[
            ("GET", "/api/v1/health"),
            ("GET", "/api/v1/routes"),
        ];

        let routes = parse_routes(include_str!("api.rs"));
        assert!(
            routes.len() >= 40,
            "只解析到 {} 条路由，解析器大概失效了（源码写法变了？）",
            routes.len()
        );
        assert!(
            routes.iter().any(|(_, p)| p == "/api/v1/import"),
            "解析器没抓到 /import，说明它已经不可信了"
        );

        for (method, path) in routes {
            // 路径模板 → 一个具体路径，喂给 perm_for 判断
            let concrete = path
                .replace("{name}", "x")
                .replace("{id}", "1")
                .replace("{family}", "某字族")
                .replace("{kind}", "python");
            let exempt = EXEMPT.iter().any(|(m, p)| *m == method && *p == path);
            match perm_for(&method, &concrete) {
                Some(perm) => assert!(
                    PERMS.contains(&perm),
                    "{method} {path} 要的权限「{perm}」不在 PERMS 名单里，插件永远申请不到它"
                ),
                None => assert!(
                    exempt,
                    "{method} {path} 没有登记权限 —— perm_for 会默认放行，受限令牌也能打通。\
                     要么在 perm_for 里补一条，要么显式加进 EXEMPT"
                ),
            }
        }
    }

    /// 所有 `GET` 路由都不许要写权限。
    ///
    /// 2.9.2 实机踩到的：新加的 `GET /api/v1/snapshots/{name}` 没有专门规则，落进
    /// `/snapshots` 的前缀兜底，拿到 `write:snapshot`。后果是「只想读一份快照导出用」
    /// 也要过「重大操作」授权 —— 用户看到的就是「勾了插件、用握手令牌还是 403」。
    ///
    /// 逐条断言看不出来（每条单独看都「有权限、能跑」），得用横切规则一网打尽：
    /// 读操作要写权限，本身就是错的。
    #[test]
    fn get_routes_never_require_write_perms() {
        for d in ROUTE_DOCS.iter().filter(|d| d.method == "GET") {
            let concrete = d
                .path
                .replace("{name}", "x")
                .replace("{id}", "1")
                .replace("{family}", "某字族")
                .replace("{kind}", "python");
            if let Some(perm) = perm_for("GET", &concrete) {
                assert!(
                    !perm.starts_with("write:"),
                    "GET {} 是读操作，却要写权限「{perm}」—— 会在「重大操作」那道闸上被拦，\
                     表现成「明明有权限却 403」",
                    d.path
                );
            }
        }
    }

    /// 2.5 新增路由的权限必须精确落在「那一条」上，不能被前缀规则吃掉。
    ///
    /// `/fonts/install` 撞的是 `POST if p.starts_with("/fonts/")`；
    /// 顺序写反了它就会拿到 `write:fonts`（改系统字体表）而不是 `write:library`。
    #[test]
    fn new_route_perms_are_precise() {
        // 字体：精确路由 vs 前缀
        assert_eq!(perm_for("POST", "/api/v1/fonts/install"), Some("write:library"));
        assert_eq!(perm_for("POST", "/api/v1/fonts/uninstall"), Some("write:library"));
        assert_eq!(perm_for("POST", "/api/v1/fonts/apply"), Some("write:apply"));
        assert_eq!(perm_for("POST", "/api/v1/fonts/activate"), Some("write:fonts"));
        assert_eq!(perm_for("POST", "/api/v1/fonts/deactivate"), Some("write:fonts"));
        assert_eq!(perm_for("GET", "/api/v1/fonts"), Some("read:fonts"));
        assert_eq!(perm_for("GET", "/api/v1/fonts/families"), Some("read:fonts"));
        assert_eq!(perm_for("GET", "/api/v1/fonts/思源黑体"), Some("read:fonts"));
        assert_eq!(perm_for("GET", "/api/v1/fonts/思源黑体/license"), Some("read:fonts"));
        assert_eq!(perm_for("GET", "/api/v1/fonts/思源黑体/coverage"), Some("read:fonts"));

        // 字体库 / 回收站
        assert_eq!(perm_for("GET", "/api/v1/library"), Some("read:library"));
        assert_eq!(perm_for("POST", "/api/v1/library/dedupe"), Some("write:library"));
        assert_eq!(perm_for("POST", "/api/v1/library/restore-deduped"), Some("write:library"));
        assert_eq!(perm_for("GET", "/api/v1/trash"), Some("read:trash"));
        assert_eq!(perm_for("POST", "/api/v1/trash/restore"), Some("write:trash"));
        assert_eq!(perm_for("DELETE", "/api/v1/trash/abc"), Some("write:trash"));
        assert_eq!(perm_for("DELETE", "/api/v1/trash"), Some("write:trash"));

        // 标签 / 分组（整理数据 → curation 权限）
        assert_eq!(perm_for("GET", "/api/v1/tags"), Some("read:curation"));
        assert_eq!(perm_for("PUT", "/api/v1/tags/衬线"), Some("write:curation"));
        assert_eq!(perm_for("DELETE", "/api/v1/tags/衬线"), Some("write:curation"));
        assert_eq!(perm_for("GET", "/api/v1/tag-groups"), Some("read:curation"));
        assert_eq!(perm_for("POST", "/api/v1/tag-groups"), Some("write:curation"));
        assert_eq!(perm_for("PUT", "/api/v1/tag-groups/客户"), Some("write:curation"));
        assert_eq!(perm_for("DELETE", "/api/v1/tag-groups/客户"), Some("write:curation"));
        assert_eq!(perm_for("GET", "/api/v1/collections"), Some("read:curation"));
        assert_eq!(perm_for("POST", "/api/v1/collections"), Some("write:curation"));
        assert_eq!(perm_for("PUT", "/api/v1/collections/项目"), Some("write:curation"));
        assert_eq!(perm_for("DELETE", "/api/v1/collections/项目"), Some("write:curation"));

        // 在线库
        assert_eq!(perm_for("GET", "/api/v1/online/catalogue"), Some("read:online"));
        assert_eq!(perm_for("GET", "/api/v1/online/families/noto"), Some("read:online"));
        assert_eq!(perm_for("GET", "/api/v1/online/hosts"), Some("read:online"));
        assert_eq!(perm_for("POST", "/api/v1/online/download"), Some("write:online"));

        // 设置 / 系统
        assert_eq!(perm_for("GET", "/api/v1/settings"), Some("read:settings"));
        assert_eq!(perm_for("PUT", "/api/v1/settings"), Some("write:settings"));
        assert_eq!(perm_for("GET", "/api/v1/features"), Some("read:settings"));
        assert_eq!(perm_for("GET", "/api/v1/system/paths"), Some("read:settings"));
        assert_eq!(perm_for("POST", "/api/v1/system/open"), Some("open:external"));

        // 插件 / 运行时
        assert_eq!(perm_for("GET", "/api/v1/plugins"), Some("read:plugins"));
        assert_eq!(perm_for("POST", "/api/v1/plugins/com.example.p/enable"), Some("write:plugins"));
        assert_eq!(perm_for("POST", "/api/v1/plugins/install"), Some("write:plugins"));
        assert_eq!(perm_for("GET", "/api/v1/runtimes"), Some("read:runtimes"));
        assert_eq!(perm_for("POST", "/api/v1/runtimes/python/download"), Some("write:runtimes"));
        assert_eq!(perm_for("DELETE", "/api/v1/runtimes/python"), Some("write:runtimes"));

        // 更新 / 导出
        assert_eq!(perm_for("GET", "/api/v1/update/check"), Some("read:update"));
        assert_eq!(perm_for("POST", "/api/v1/update/download"), Some("write:update"));
        assert_eq!(perm_for("POST", "/api/v1/update/install"), Some("write:update"));
        assert_eq!(perm_for("POST", "/api/v1/export/fonts"), Some("export"));
        assert_eq!(perm_for("POST", "/api/v1/export/folder"), Some("export"));
        assert_eq!(perm_for("POST", "/api/v1/export/cancel"), Some("export"));

        // 发现 / 探活：只需令牌
        assert_eq!(perm_for("GET", "/api/v1/routes"), None);
        assert_eq!(perm_for("GET", "/api/v1/health"), None);

        // 所有新权限名都真的进了 PERMS（否则插件申请不到）
        for perm in [
            "read:library", "write:library",
            "read:trash", "write:trash",
            "read:online", "write:online",
            "read:settings", "write:settings",
            "read:plugins", "write:plugins",
            "read:runtimes", "write:runtimes",
            "read:update", "write:update",
            "open:external",
        ] {
            assert!(PERMS.contains(&perm), "PERMS 少了 {perm}");
        }
    }

    /// 2.5 追加的重大操作清单：写库 / 写回收站 / 写在线库 / 写设置 / 写插件 / 写运行时 / 更新。
    #[test]
    fn dangerous_perms_include_new_writes() {
        for perm in [
            "write:library",
            "write:trash",
            "write:online",
            "write:plugins",
            "write:runtimes",
            "write:settings",
            "write:update",
        ] {
            assert!(is_dangerous(perm), "{perm} 应该是重大操作");
        }
        for perm in [
            "read:library",
            "read:trash",
            "read:online",
            "read:settings",
            "read:plugins",
            "read:runtimes",
            "read:update",
            "open:external",
        ] {
            assert!(!is_dangerous(perm), "{perm} 不该被拦");
        }
    }

    /// `/routes` 必须覆盖 `routes()` 里的**每一条**静态路由，不多不少。
    ///
    /// 直接读源码里的路由声明：新增端点忘了补说明表，测试会立刻变红。
    #[test]
    fn route_docs_cover_every_static_route() {
        let parsed = parse_routes(include_str!("api.rs"));
        let want: std::collections::BTreeSet<(String, String)> = parsed.into_iter().collect();
        let got: std::collections::BTreeSet<(String, String)> = ROUTE_DOCS
            .iter()
            .map(|d| (d.method.to_string(), d.path.to_string()))
            .collect();
        assert_eq!(
            got, want,
            "ROUTE_DOCS 与 routes() 不一致：左边是接口目录、右边是实际注册的路由"
        );
        assert!(
            !got.is_empty() && got.len() >= 40,
            "/routes 只有 {} 条，明显没覆盖全",
            got.len()
        );
    }

    /// `/routes` 的每条记录都要带正确的权限与「是否重大操作」。
    #[test]
    fn routes_endpoint_matches_gate_table() {
        let res = tauri::async_runtime::block_on(list_routes());
        assert_eq!(res.status(), StatusCode::OK);
        let bytes = tauri::async_runtime::block_on(axum::body::to_bytes(res.into_body(), 64 * 1024))
            .expect("读响应体失败");
        let v: Value = serde_json::from_slice(&bytes).expect("响应不是 JSON");
        let arr = v.get("routes").and_then(|r| r.as_array()).expect("缺 routes 数组");
        assert_eq!(arr.len(), ROUTE_DOCS.len());

        for item in arr {
            let method = item.get("method").and_then(|x| x.as_str()).unwrap();
            let path = item.get("path").and_then(|x| x.as_str()).unwrap();
            let perm = perm_for(method, path);
            assert_eq!(
                item.get("perm").and_then(|x| x.as_str()),
                perm,
                "{method} {path} 的 perm 不对"
            );
            assert_eq!(
                item.get("dangerous").and_then(|x| x.as_bool()),
                Some(perm.map(is_dangerous).unwrap_or(false)),
                "{method} {path} 的 dangerous 不对"
            );
            assert!(
                item.get("summary").and_then(|x| x.as_str()).is_some_and(|s| !s.is_empty()),
                "{method} {path} 缺 summary"
            );
        }

        // /health 的 apiVersion / routeCount（不依赖全局 Hub：现造一个够用的）
        let hub = Arc::new(Hub {
            store: Store(std::sync::Arc::new(std::sync::Mutex::new(
                crate::store::AppState::default(),
            ))),
            cfg: Mutex::new(Cfg::default()),
            tokens: Mutex::new(HashMap::new()),
            task: Mutex::new(None),
            scan_lock: Mutex::new(false),
        });
        let res = axum::response::IntoResponse::into_response(
            tauri::async_runtime::block_on(health(
                State(hub),
                Extension(Scope::full("test")),
            )),
        );
        assert_eq!(res.status(), StatusCode::OK);
        let bytes = tauri::async_runtime::block_on(axum::body::to_bytes(res.into_body(), 64 * 1024))
            .expect("读响应体失败");
        let v: Value = serde_json::from_slice(&bytes).expect("响应不是 JSON");
        assert_eq!(
            v.get("apiVersion").and_then(|x| x.as_str()),
            Some(API_VERSION)
        );
        assert_eq!(
            v.get("routeCount").and_then(|x| x.as_u64()),
            Some(ROUTE_DOCS.len() as u64)
        );
    }

    /// `/fonts` 的响应形状：恰好 `{total, offset, limit, faces}` 四个键，faces 长度与页一致。
    ///
    /// 形状是 MCP / 插件面板的硬契约：字段改名、少一个键、把 total 写成页长，
    /// 调用方（分页 / 按 license 聚合）都会静默错位。
    #[test]
    fn list_fonts_body_shape_is_stable() {
        use crate::font_types::{Classification, FontFace, FontFormat, FontSource};

        fn face(id: &str) -> FontFace {
            FontFace {
                id: id.into(),
                path: format!("/lib/{id}.ttf"),
                preview_path: None,
                face_index: 0,
                family: "Shape Sans".into(),
                style: "Regular".into(),
                postscript_name: None,
                localized_names: vec![],
                foundry: None,
                license: None,
                license_url: None,
                copyright: None,
                copyright_class: Some("free".into()),
                license_note: None,
                format: FontFormat::Ttf,
                is_variable: false,
                axes: vec![],
                weight: 400,
                italic: false,
                monospaced: false,
                classification: Classification::Sans,
                panose: None,
                s_family_class: None,
                scripts: vec![],
                features: vec![],
                glyph_count: 10,
                incomplete: None,
                name_fallback: false,
                file_size: 1,
                source: FontSource::Managed,
                deactivatable: true,
                active: false,
                added_at: None,
            }
        }

        fn body_json(total: usize, offset: usize, limit: usize, page: Vec<FontFace>) -> Value {
            let res = list_fonts_body(total, offset, limit, page);
            assert_eq!(res.status(), StatusCode::OK);
            let bytes =
                tauri::async_runtime::block_on(axum::body::to_bytes(res.into_body(), 64 * 1024))
                    .expect("读响应体失败");
            serde_json::from_slice(&bytes).expect("响应不是 JSON")
        }

        // 空页：四个键一个不多一个不少
        let v = body_json(0, 0, 100, vec![]);
        let obj = v.as_object().expect("顶层必须是对象");
        assert_eq!(obj.len(), 4, "响应不能多字段也不能少字段：{v}");
        for key in ["total", "offset", "limit", "faces"] {
            assert!(obj.contains_key(key), "缺字段 {key}：{v}");
        }
        assert_eq!(v["total"].as_u64(), Some(0));
        assert_eq!(v["offset"].as_u64(), Some(0));
        assert_eq!(v["limit"].as_u64(), Some(100));
        assert_eq!(v["faces"].as_array().map(Vec::len), Some(0));

        // 非空页：faces 长度与 page 一致，total 仍是过滤后总数（不是页长）
        let v = body_json(7, 5, 2, vec![face("a"), face("b")]);
        assert_eq!(v.as_object().map(serde_json::Map::len), Some(4));
        assert_eq!(v["total"].as_u64(), Some(7), "total 是过滤后总数，不是当前页长度");
        assert_eq!(v["offset"].as_u64(), Some(5));
        assert_eq!(v["limit"].as_u64(), Some(2));
        let faces = v["faces"].as_array().expect("faces 必须是数组");
        assert_eq!(faces.len(), 2);
        assert_eq!(faces[0]["id"].as_str(), Some("a"));
        assert_eq!(faces[1]["id"].as_str(), Some("b"));
    }
}

#[cfg(test)]
mod api_json_sync_tests {
    use super::*;

    /// 清掉上次跑剩的临时目录（不存在不算错，存在却删不掉要报出来）
    fn clean_dir(dir: &std::path::Path) {
        if dir.exists() {
            std::fs::remove_dir_all(dir).expect("清理临时目录失败");
        }
    }

    /// N3：切换危险操作开关后只改 `dangerous` 一键，身份字段一个都不许动
    #[test]
    fn api_json_dangerous_upsert_keeps_identity_fields() {
        let dir = std::env::temp_dir().join(format!("zfm-api-json-{}", std::process::id()));
        clean_dir(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("api.json");
        let original = r#"{
  "port": 51482,
  "token": "abc123",
  "base": "http://127.0.0.1:51482/api/v1",
  "version": "2.8.6",
  "dangerous": true,
  "startedAt": 1764500000000,
  "pid": 4242
}"#;
        std::fs::write(&path, original).unwrap();

        assert!(
            upsert_api_json_dangerous(&path, false).unwrap(),
            "值不同时必须真的改写"
        );
        let after: Value =
            serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(after["dangerous"], Value::Bool(false));
        // 身份字段：客户端靠 pid + startedAt 判断是不是同一个实例，动了就把重启认错
        assert_eq!(after["startedAt"], json!(1764500000000u64));
        assert_eq!(after["pid"], json!(4242));
        assert_eq!(after["port"], json!(51482));
        assert_eq!(after["token"], json!("abc123"));
        assert_eq!(after["base"], json!("http://127.0.0.1:51482/api/v1"));

        // 幂等：同值不重写文件
        assert!(!upsert_api_json_dangerous(&path, false).unwrap());

        // 文件不存在（没在监听）不是错误
        assert!(!upsert_api_json_dangerous(&dir.join("nope.json"), true).unwrap());

        // 非法 JSON 必须报错（不许吞），且原文件保持不变
        std::fs::write(&path, b"{not json").unwrap();
        assert!(upsert_api_json_dangerous(&path, true).is_err());
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "{not json");

        clean_dir(&dir);
    }
}
