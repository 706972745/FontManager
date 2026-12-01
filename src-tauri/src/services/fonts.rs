//! 字体查询与启停。
//!
//! 数据来源是 [`publish`] 收到的「最近一次扫描结果」——扫描本身要几秒到几分钟，
//! API / 插件不能每次都重扫，所以扫描结束时（`scan_fonts` 命令、`services::scan`）
//! 把结果投进这里，其他入口读内存快照。
//!
//! 启停走的仍是 `activation::sync` / `sync_batch`（注册表 + GDI），登记口径与界面完全一致 ——
//! 不另写一套，避免「界面一套逻辑、API 另一套逻辑」。

use crate::activation;
use crate::font_types::FontFace;
use crate::store::{self, Store};
use std::collections::HashSet;
use std::sync::{Mutex, OnceLock};

// ───────────────────────────── 最近一次扫描结果 ─────────────────────────────

/// 检索键：扫描结束时算一次，查询时直接比。
///
/// 为什么不在 `query()` 里现算 `to_lowercase()`：5 千多个字面 × 每次查询 4 个字段
/// = 单次请求两万多个临时字符串。插件面板一秒钟轮询一次 `/health` 时，
/// 这些分配全都白扔（2026-11-10 审查发现）。
struct Keys {
    family: String,
    style: String,
    path: String,
    postscript: Option<String>,
}

/// 内存快照 = 字面 + 检索键 + 去重排序好的字族名。
#[derive(Default)]
struct Snapshot {
    faces: Vec<FontFace>,
    keys: Vec<Keys>,
    families: Vec<String>,
}

fn cache() -> &'static Mutex<Snapshot> {
    static FACES: OnceLock<Mutex<Snapshot>> = OnceLock::new();
    FACES.get_or_init(|| Mutex::new(Snapshot::default()))
}

/// 扫描结束后投喂一次（幂等覆盖）。派生数据（检索键 / 字族名）在这里算，
/// 只在扫描结束时算一次，别放到每次查询里。
pub fn publish(faces: Vec<FontFace>) {
    let keys: Vec<Keys> = faces
        .iter()
        .map(|f| Keys {
            family: norm(&f.family),
            style: norm(&f.style),
            path: norm(&f.path),
            postscript: f.postscript_name.as_deref().map(norm),
        })
        .collect();
    let mut families: Vec<String> = faces.iter().map(|f| f.family.clone()).collect();
    families.sort();
    families.dedup();
    if let Ok(mut c) = cache().lock() {
        *c = Snapshot {
            faces,
            keys,
            families,
        };
    }
}

/// 复制一份当前快照（6000 个字面的克隆大约几十毫秒，调用方别在热循环里反复调）
pub fn snapshot_faces() -> Vec<FontFace> {
    cache().lock().map(|c| c.faces.clone()).unwrap_or_default()
}

pub fn face_count() -> usize {
    cache().lock().map(|c| c.faces.len()).unwrap_or(0)
}

/// 库里有几个字族。`/health` 每次轮询都要，不能现算（见 [`Snapshot`]）。
pub fn family_count() -> usize {
    cache().lock().map(|c| c.families.len()).unwrap_or(0)
}

fn norm(s: &str) -> String {
    s.trim().to_lowercase()
}

/// 与前端 `snapshotKey.ts::faceKey` 同口径：postScriptName 优先，缺失时回退
/// 字族|样式|字重|斜体|面序号。快照靠它对上号，两边算法必须一致。
pub fn face_key(f: &FontFace) -> String {
    if let Some(ps) = f.postscript_name.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        return format!("ps:{}", norm(ps));
    }
    format!(
        "fam:{}|{}|{}|{}|{}",
        norm(&f.family),
        norm(&f.style),
        f.weight,
        if f.italic { 1 } else { 0 },
        f.face_index
    )
}

/// 查询：`q` 匹配字族 / 样式 / 文件名（大小写不敏感），`family` 精确匹配字族。
///
/// 只复制命中的那一页（`offset..offset+limit`），不再把整个 6000 条快照 clone 一遍。
pub fn query(q: Option<&str>, family: Option<&str>, limit: Option<usize>, offset: usize) -> Vec<FontFace> {
    // 老签名没有 license 维度（None = 不过滤）；limit=None = 不分页（老口径）。
    query_page(q, family, None, limit.unwrap_or(usize::MAX), offset).1
}

/// 分页查询：一次遍历完成搜索、family / license 过滤、总数统计和当前页复制。
///
/// 与 [`query`] 的区别是多了 `license` 维度并把 `total` 一起算出来 —— API 层原来
/// 先 `query(..., None, 0)` 全量 clone 命中面，再 `retain` / `len` / `skip(offset).take(limit)`，
/// 命中集大时等于把整张结果表复制一遍。这里只有 `offset..offset+limit` 窗口内的字面
/// 会被 `clone`，`total` 是**过滤后**的总数（不是当前页）。
///
/// `license` 语义与旧 API 层一致：`None` = 不过滤；`Some(s)` 是 `copyright_class`
/// 与 `s` 大小写不敏感的**精确**比较 —— `Some("")` 也是精确过滤（不是「无过滤」）。
///
/// 锁失败返回 `(0, vec![])`，不 panic。
pub fn query_page(
    q: Option<&str>,
    family: Option<&str>,
    license: Option<&str>,
    limit: usize,
    offset: usize,
) -> (usize, Vec<FontFace>) {
    let Ok(snap) = cache().lock() else {
        return (0, Vec::new());
    };
    query_page_in(&snap, q, family, license, limit, offset)
}

/// [`query_page`] 的纯遍历内核：不碰全局缓存，测试可以拿手搓快照直接跑。
///
/// LB-09：只读快照、不重算检索键（`Keys` 在 `publish()` 时算过一次），也不整表刷
/// `active`（那是 `refresh_active` 的事）。
fn query_page_in(
    snap: &Snapshot,
    q: Option<&str>,
    family: Option<&str>,
    license: Option<&str>,
    limit: usize,
    offset: usize,
) -> (usize, Vec<FontFace>) {
    let needle = q.map(norm).filter(|s| !s.is_empty());
    let fam = family.map(norm).filter(|s| !s.is_empty());
    // 只有 None 表示不过滤：空串是「精确等于空分类」，filter 掉就把语义改了
    let lic = license.map(str::to_lowercase);
    // 安全上限：limit 可能是 usize::MAX（query 的老口径），按快照长度封顶，绝不按 limit 直接分配
    let mut out: Vec<FontFace> = Vec::with_capacity(limit.min(snap.faces.len()));
    let mut total = 0usize;
    for (i, k) in snap.keys.iter().enumerate() {
        if let Some(want) = &fam {
            if k.family != *want {
                continue;
            }
        }
        if let Some(want) = &needle {
            let hit = k.family.contains(want.as_str())
                || k.style.contains(want.as_str())
                || k.path.contains(want.as_str())
                || k.postscript
                    .as_deref()
                    .is_some_and(|p| p.contains(want.as_str()));
            if !hit {
                continue;
            }
        }
        if let Some(want) = &lic {
            let hit = snap.faces[i]
                .copyright_class
                .as_deref()
                .map(str::to_lowercase)
                .as_deref()
                == Some(want.as_str());
            if !hit {
                continue;
            }
        }
        // 命中就计数：total 是过滤后的全量，所以遍历不能因为当前页填满就提前 break
        let nth = total;
        total += 1;
        if nth >= offset && out.len() < limit {
            // 唯一的 clone 点：只复制落在当前页窗口里的字面
            out.push(snap.faces[i].clone());
        }
    }
    (total, out)
}

/// 某个字族的所有字面路径（大小写不敏感）
pub fn paths_of_family(family: &str) -> Vec<String> {
    let want = norm(family);
    cache()
        .lock()
        .map(|c| {
            c.keys
                .iter()
                .enumerate()
                .filter(|(_, k)| k.family == want)
                .map(|(i, _)| c.faces[i].path.clone())
                .collect::<HashSet<_>>()
                .into_iter()
                .collect()
        })
        .unwrap_or_default()
}

/// 库里所有字族名（去重、已排序）
pub fn families() -> Vec<String> {
    cache().lock().map(|c| c.families.clone()).unwrap_or_default()
}

// ───────────────────────────── 启停 ─────────────────────────────

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivateReport {
    /// 实际处理了几个字面
    pub faces: usize,
    /// 跳过的系统字体数（改不动，不报错）
    pub skipped_system: usize,
}

fn count_system(paths: &[String]) -> usize {
    paths.iter().filter(|p| activation::is_system_font(p)).count()
}

/// 按字面路径批量启用 / 停用（登记口径与界面一致）。会落盘 state.json。
pub fn set_paths_active(store: &Store, paths: &[String], active: bool) -> Result<ActivateReport, String> {
    if paths.is_empty() {
        return Err("没有指定任何字体路径".into());
    }
    let skipped = count_system(paths);
    let mut state = store.0.lock().map_err(|e| e.to_string())?;
    // 插件 / HTTP 侧的批量启停就是用户的持久意图，计入台账（§5.2 表格）
    let failed = activation::sync_batch(&mut state, paths, active, true);
    store::save(&state)?;
    drop(state);
    // 写路径回写：读路径只读快照，而 `active` 是扫描时算的 —— 不在这里校正，
    // 启停成功后立刻查询读到的还是旧值（2026-11-30 实测：activate 成功、注册表已写入，
    // list_fonts 仍报 active:false）。放在 batch_error 之前：部分失败也要校正成功的那部分。
    let _changed = refresh_active(store, paths);
    activation::batch_error(&failed, paths.len())?;
    Ok(ActivateReport {
        faces: paths.len() - skipped,
        skipped_system: skipped,
    })
}

/// 把内存快照里这些路径的 `active` 校正成真值，返回真正变化的面数。
///
/// 真值取自 [`activation::is_active`] 探针而不是入参：批量里失败的那些不会被显示成已生效
/// （乐观置位比「停在旧值」更危险 —— 那会把陈旧升级成错误）。
///
/// 只对命中下标的字面做探针，不整表刷；也**不要**把这个开销搬进 [`query`]（LB-09 不变量：
/// 5 千字面 × 每秒轮询 = 卡顿，2026-11-10 审查教训）。
fn refresh_active(store: &Store, paths: &[String]) -> usize {
    if paths.is_empty() {
        return 0;
    }
    let want: HashSet<String> = paths.iter().map(|p| norm(p)).collect();
    // 锁序 store.0 → cache()，与 `snapshot::apply_with` 一致（它持 state 锁读 `snapshot_faces()`），
    // 不引入反向持锁。
    let Ok(state) = store.0.lock() else {
        return 0;
    };
    let probe = activation::probe();
    let Ok(mut snap) = cache().lock() else {
        return 0;
    };
    let hits = affected_indices(&want, &snap.keys);
    apply_active_flags(&mut snap, &hits, |f| activation::is_active(&probe, &state, f))
}

/// 命中下标：`keys.path` 是 `publish()` 时算好的归一化路径，直接比就够，
/// 不必对每个面再跑一次 `to_lowercase()`。
fn affected_indices(want: &HashSet<String>, keys: &[Keys]) -> Vec<usize> {
    keys.iter()
        .enumerate()
        .filter(|(_, k)| want.contains(&k.path))
        .map(|(i, _)| i)
        .collect()
}

/// 只对命中下标做判定并回写，返回真正变化的面数（空快照 = 空操作）。
fn apply_active_flags(
    snap: &mut Snapshot,
    hits: &[usize],
    truth: impl Fn(&FontFace) -> bool,
) -> usize {
    let mut changed = 0;
    for &i in hits {
        let now = truth(&snap.faces[i]);
        if snap.faces[i].active != now {
            snap.faces[i].active = now;
            changed += 1;
        }
    }
    changed
}

/// 按字族批量启用 / 停用。找不到这个字族时给的是人话错误。
pub fn set_family_active(store: &Store, family: &str, active: bool) -> Result<ActivateReport, String> {
    let paths = paths_of_family(family);
    if paths.is_empty() {
        return Err(format!(
            "字体库里没有「{family}」这个字族；先用 GET /api/v1/fonts?q= 查一下准确名字"
        ));
    }
    set_paths_active(store, &paths, active)
}

/// 本会话临时启用（不写注册表之外的持久状态，退出时由 `revert_session` 撤销）
pub fn activate_session(store: &Store, paths: &[String]) -> Result<ActivateReport, String> {
    if paths.is_empty() {
        return Err("没有指定任何字体路径".into());
    }
    let skipped = count_system(paths);
    let mut state = store.0.lock().map_err(|e| e.to_string())?;
    let mut failed = Vec::new();
    let mut activated = Vec::with_capacity(paths.len());
    for path in paths {
        // 会话级启用（退出即撤销）：不记台账，否则下次启动会把试用当成长期状态
        match activation::sync(&mut state, path, true, false) {
            Ok(()) => activated.push(path.clone()),
            Err(e) => failed.push(e),
        }
    }
    store::save(&state)?;
    drop(state);
    if let Ok(mut session) = session_activated().lock() {
        session.extend(activated);
    }
    activation::batch_error(&failed, paths.len())?;
    Ok(ActivateReport {
        faces: paths.len() - skipped,
        skipped_system: skipped,
    })
}

fn session_activated() -> &'static Mutex<HashSet<String>> {
    static SESSION: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    SESSION.get_or_init(|| Mutex::new(HashSet::new()))
}

/// 退出前把会话级启用撤销掉，返回撤销了几个
pub fn revert_session(store: &Store) -> usize {
    let paths: Vec<String> = match session_activated().lock() {
        Ok(mut s) => std::mem::take(&mut *s).into_iter().collect(),
        Err(_) => return 0,
    };
    if paths.is_empty() {
        return 0;
    }
    let Ok(mut state) = store.0.lock() else {
        return 0;
    };
    for p in &paths {
        let _ = activation::sync(&mut state, p, false, false);
    }
    let _ = store::save(&state);
    paths.len()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::font_types::{Classification, FontFace, FontFormat, FontSource};

    fn face(family: &str, style: &str, ps: Option<&str>, path: &str) -> FontFace {
        FontFace {
            id: format!("{path}#0"),
            path: path.into(),
            preview_path: None,
            face_index: 0,
            family: family.into(),
            style: style.into(),
            postscript_name: ps.map(str::to_string),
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
            glyph_count: 100,
            incomplete: None,
            name_fallback: false,
            file_size: 1024,
            source: FontSource::Managed,
            deactivatable: true,
            active: false,
            added_at: None,
        }
    }

    /// 快照 key 必须与前端 `snapshotKey.ts::faceKey` 同口径，否则 API 建的快照前端应用不上
    #[test]
    fn face_key_matches_frontend_scheme() {
        let with_ps = face("Source Han Sans", "Regular", Some("SourceHanSans-Regular"), "/a.ttf");
        assert_eq!(face_key(&with_ps), "ps:sourcehansans-regular");

        let without = face("思源黑体 CN", "Bold", None, "/b.otf");
        assert_eq!(face_key(&without), "fam:思源黑体 cn|bold|400|0|0");
    }

    /// 查询：字族精确匹配 + 关键词模糊匹配（大小写不敏感）
    #[test]
    fn query_filters_by_family_and_keyword() {
        publish(vec![
            face("Source Han Sans", "Regular", Some("SHSans-R"), "/lib/shans-r.ttf"),
            face("Source Han Serif", "Bold", Some("SHSerif-B"), "/lib/shs-b.otf"),
            face("思源黑体", "Regular", None, "/lib/syht.ttf"),
        ]);

        assert_eq!(query(None, Some("source han sans"), None, 0).len(), 1);
        assert_eq!(query(Some("serif"), None, None, 0).len(), 1);
        assert_eq!(query(Some("shs-b"), None, None, 0).len(), 1);
        assert_eq!(query(Some("思源"), None, None, 0).len(), 1);
        assert_eq!(query(None, None, Some(2), 0).len(), 2);
        assert_eq!(query(None, None, Some(2), 2).len(), 1);
    }

    /// 手搓快照：不碰全局 `cache()`，避免与上面的 publish 型测试并行打架
    fn snapshot_of(faces: Vec<FontFace>) -> Snapshot {
        let keys: Vec<Keys> = faces
            .iter()
            .map(|f| Keys {
                family: norm(&f.family),
                style: norm(&f.style),
                path: norm(&f.path),
                postscript: f.postscript_name.as_deref().map(norm),
            })
            .collect();
        let mut families: Vec<String> = faces.iter().map(|f| f.family.clone()).collect();
        families.sort();
        families.dedup();
        Snapshot {
            faces,
            keys,
            families,
        }
    }

    fn wanted(paths: &[&str]) -> HashSet<String> {
        paths.iter().map(|p| norm(p)).collect()
    }

    /// 回写只碰被请求的路径（不整表刷 6000 个面），且路径按归一化比
    #[test]
    fn refresh_active_only_touches_requested_paths() {
        let mut snap = snapshot_of(vec![
            face("A", "Regular", Some("A-R"), "/lib/a.ttf"),
            face("B", "Regular", Some("B-R"), "/lib/b.ttf"),
            face("C", "Regular", Some("C-R"), "/lib/c.ttf"),
        ]);
        let hits = affected_indices(&wanted(&["/lib/B.TTF"]), &snap.keys);
        assert_eq!(hits, vec![1], "只有 b 命中，大小写不敏感");

        assert_eq!(apply_active_flags(&mut snap, &hits, |_| true), 1);
        assert!(!snap.faces[0].active, "未请求的 a 不能被改");
        assert!(snap.faces[1].active);
        assert!(!snap.faces[2].active, "未请求的 c 不能被改");
    }

    /// 空快照（还没扫描完）→ 空操作：不能把「没有面」当成「全部停用」
    #[test]
    fn refresh_active_on_empty_snapshot_is_noop() {
        let mut snap = snapshot_of(vec![]);
        let hits = affected_indices(&wanted(&["/lib/a.ttf"]), &snap.keys);
        assert!(hits.is_empty());
        assert_eq!(apply_active_flags(&mut snap, &hits, |_| false), 0);
        assert!(snap.faces.is_empty());
    }

    // ─────────────────── query_page：一次遍历的搜索 / 过滤 / 分页 ───────────────────

    /// 带指定版权分类的面（`face()` 默认是 free）
    fn face_with_class(family: &str, style: &str, path: &str, class: Option<&str>) -> FontFace {
        let mut f = face(family, style, None, path);
        f.copyright_class = class.map(str::to_string);
        f
    }

    /// 旧实现参考：`query(q, family, None, 0)` 全量 clone → API 层 license `retain`
    /// → `total = len` → `skip(offset).take(limit)`。这是被替换那段两步走的逐句复刻，
    /// 只作等价基准，不复用 `query_page_in` 的分页内核。
    fn legacy_list(
        snap: &Snapshot,
        q: Option<&str>,
        family: Option<&str>,
        license: Option<&str>,
        limit: usize,
        offset: usize,
    ) -> (usize, Vec<FontFace>) {
        let needle = q.map(norm).filter(|s| !s.is_empty());
        let fam = family.map(norm).filter(|s| !s.is_empty());
        let mut faces: Vec<FontFace> = Vec::new();
        for (i, k) in snap.keys.iter().enumerate() {
            if let Some(want) = &fam {
                if k.family != *want {
                    continue;
                }
            }
            if let Some(want) = &needle {
                let hit = k.family.contains(want.as_str())
                    || k.style.contains(want.as_str())
                    || k.path.contains(want.as_str())
                    || k.postscript
                        .as_deref()
                        .is_some_and(|p| p.contains(want.as_str()));
                if !hit {
                    continue;
                }
            }
            faces.push(snap.faces[i].clone());
        }
        if let Some(want) = license {
            let want = want.to_lowercase();
            faces.retain(|f| {
                f.copyright_class.as_deref().map(str::to_lowercase).as_deref() == Some(want.as_str())
            });
        }
        let total = faces.len();
        (total, faces.into_iter().skip(offset).take(limit).collect())
    }

    /// `FontFace` 没有 PartialEq：只比进契约的关键字段 + 顺序
    fn projection(page: &[FontFace]) -> Vec<(String, String, String, String, Option<String>)> {
        page.iter()
            .map(|f| {
                (
                    f.id.clone(),
                    f.path.clone(),
                    f.family.clone(),
                    f.style.clone(),
                    f.copyright_class.clone(),
                )
            })
            .collect()
    }

    fn assert_same_page(label: &str, got: (usize, Vec<FontFace>), want: (usize, Vec<FontFace>)) {
        assert_eq!(got.0, want.0, "「{label}」total 不一致");
        assert_eq!(projection(&got.1), projection(&want.1), "「{label}」页内容 / 顺序不一致");
    }

    /// 分类矩阵夹具：10 个面，覆盖 free_commercial / free_personal / paid / unknown /
    /// None / 大小写变体 / 空串
    fn query_page_fixture() -> Snapshot {
        snapshot_of(vec![
            face_with_class("Source Han Sans", "Regular", "/lib/shans-r.ttf", Some("free_commercial")),
            face_with_class("Source Han Sans", "Bold", "/lib/shans-b.ttf", Some("free_personal")),
            face_with_class("Source Han Serif", "Regular", "/lib/shserif-r.otf", Some("paid")),
            face_with_class("Source Han Serif", "Bold", "/lib/shserif-b.otf", Some("unknown")),
            face_with_class("思源黑体", "Regular", "/lib/syht-r.ttf", None),
            face_with_class("思源黑体", "Bold", "/lib/syht-b.ttf", Some("FREE_COMMERCIAL")),
            face_with_class("HarmonyOS Sans", "Light", "/lib/harmony-l.ttf", Some("Free_Personal")),
            face_with_class("HarmonyOS Sans", "Regular", "/lib/harmony-r.ttf", Some("")),
            face_with_class("Inter", "Regular", "/lib/inter-r.ttf", Some("timelimited")),
            face_with_class("Inter", "Bold", "/lib/inter-b.ttf", Some("Paid")),
        ])
    }

    /// 与旧实现（全量 clone + API 层 retain / skip / take）在整张矩阵上逐项等价
    #[test]
    fn query_page_matches_legacy_semantics() {
        let snap = query_page_fixture();
        assert!(snap.faces.len() >= 8, "矩阵夹具至少 8 个面，实际 {}", snap.faces.len());

        // 夹具自检：别让将来改小夹具导致矩阵空转
        let classes: Vec<Option<String>> = snap.faces.iter().map(|f| f.copyright_class.clone()).collect();
        for want in ["free_commercial", "free_personal", "paid", "unknown", ""] {
            assert!(
                classes
                    .iter()
                    .any(|c| c.as_deref().map(str::to_lowercase).as_deref() == Some(want)),
                "夹具缺分类 {want:?}"
            );
        }
        assert!(classes.iter().any(Option::is_none), "夹具缺 copyright_class=None 的面");

        // 大小写不敏感跨值命中：free_commercial + FREE_COMMERCIAL
        assert_eq!(
            query_page_in(&snap, None, None, Some("Free_Commercial"), 100, 0).0,
            2
        );
        // 空串是精确过滤：只命中 copyright_class == Some("")
        assert_eq!(query_page_in(&snap, None, None, Some(""), 100, 0).0, 1);

        type Case<'a> = (Option<&'a str>, Option<&'a str>, Option<&'a str>, usize, usize, &'a str);
        let cases: &[Case] = &[
            (None, None, None, 100, 0, "无过滤默认页"),
            (Some("sans"), None, None, 100, 0, "q 关键词"),
            (Some("SERIF"), None, None, 100, 0, "q 大小写"),
            (Some("syht"), None, None, 100, 0, "q 命中路径"),
            (None, Some("Source Han Sans"), None, 100, 0, "family 精确"),
            (None, Some("source han sans"), None, 100, 0, "family 大小写"),
            (Some("bold"), Some("Source Han Serif"), None, 100, 0, "q + family 组合"),
            (None, None, Some("FREE_COMMERCIAL"), 100, 0, "license 大写"),
            (None, None, Some("free_commercial"), 100, 0, "license 小写"),
            (None, None, Some("Paid"), 100, 0, "license 混合大小写"),
            (None, None, Some(""), 100, 0, "license 空串 = 精确过滤"),
            (None, None, Some("unknown"), 100, 0, "license unknown"),
            (None, None, Some("timelimited"), 100, 0, "license 单条命中"),
            (None, None, Some("no_such_class"), 100, 0, "license 无命中"),
            (None, Some("Source Han Sans"), Some("free_personal"), 100, 0, "family + license"),
            (None, None, None, 100, 3, "offset 中间"),
            (None, None, None, 100, 8, "offset 落在末尾"),
            (None, None, None, 100, 99, "offset 越界：空页但 total 不变"),
            (None, None, None, 0, 0, "limit 0：总数 + 空页"),
            (None, None, None, 0, 3, "limit 0 + offset"),
            (None, None, None, 1, 0, "limit 1"),
            (None, None, None, 2, 2, "limit 2 + offset 2"),
            (None, None, None, 9, 0, "limit 小于命中数"),
            (None, None, None, 10, 0, "limit 等于命中数"),
            (None, None, None, 2000, 0, "limit 上限 2000 大于命中数"),
            (Some("不存在的关键词"), None, None, 100, 0, "q 空结果"),
            (None, Some("No Such Family"), None, 100, 0, "family 空结果"),
            (Some("no-such"), Some("Source Han Sans"), None, 100, 0, "组合空结果"),
        ];
        for &(q, family, license, limit, offset, label) in cases {
            let got = query_page_in(&snap, q, family, license, limit, offset);
            let want = legacy_list(&snap, q, family, license, limit, offset);
            assert_same_page(label, got, want);
        }
    }

    /// 只复制当前页窗口：长度 / 首尾 / total 都对
    ///
    /// clone 只发生在 `query_page_in` 里「命中且落在窗口内」的分支
    /// （`out.push(snap.faces[i].clone())`）；遍历完整张快照只为数 total，
    /// 不会先攒一个全量命中 Vec。测试只能从窗口结果反推这一点。
    #[test]
    fn query_page_only_clones_requested_window() {
        let snap = snapshot_of(
            (0..10)
                .map(|i| face_with_class("Win Sans", "Regular", &format!("/lib/w{i}.ttf"), Some("free")))
                .collect(),
        );
        let all: Vec<String> = snap.faces.iter().map(|f| f.path.clone()).collect();
        let paths = |page: &[FontFace]| page.iter().map(|f| f.path.clone()).collect::<Vec<_>>();

        // 中间窗口 4..7
        let (total, page) = query_page_in(&snap, None, None, None, 3, 4);
        assert_eq!(total, 10, "total 是过滤后总数，不是页长");
        assert_eq!(paths(&page), all[4..7].to_vec());

        // 首页
        let (total, page) = query_page_in(&snap, None, None, None, 4, 0);
        assert_eq!(total, 10);
        assert_eq!(paths(&page), all[0..4].to_vec());

        // limit 大于剩余命中数 → 页截到命中数
        let (total, page) = query_page_in(&snap, None, None, None, 50, 2);
        assert_eq!(total, 10);
        assert_eq!(paths(&page), all[2..].to_vec());

        // offset 越界：空页，但 total 仍是过滤后的全量
        let (total, page) = query_page_in(&snap, None, None, None, 5, 10);
        assert_eq!(total, 10, "offset 越界也必须给出准确 total");
        assert!(page.is_empty(), "offset 越界返回空页");

        // limit=0：空页 + 准确 total
        let (total, page) = query_page_in(&snap, None, None, None, 0, 0);
        assert_eq!(total, 10);
        assert!(page.is_empty());
    }

    /// 空快照（还没扫描完）→ total 0 + 空页，任何筛选组合都不 panic
    #[test]
    fn query_page_handles_empty_snapshot() {
        let snap = snapshot_of(vec![]);
        for license in [None, Some(""), Some("free")] {
            let (total, page) = query_page_in(&snap, None, None, license, 100, 0);
            assert_eq!(total, 0);
            assert!(page.is_empty());
        }
        let (total, page) = query_page_in(
            &snap,
            Some("sans"),
            Some("Source Han Sans"),
            Some("paid"),
            100,
            7,
        );
        assert_eq!(total, 0);
        assert!(page.is_empty());
    }
}
