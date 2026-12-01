//! 快照：列 / 建 / 删 / 改名 / 应用。
//!
//! 数据落在 `state.json` 的 `snapshots`（上限 [`crate::store::MAX_SNAPSHOTS`] 个）。
//! 快照条目只记**可移植标识**（postScriptName 优先），不记绝对路径 —— 换电脑、改库路径后仍能对上号。
//! 应用快照的判定与前端同一口径：库内字面「该启的启、该停的停」，系统字体一律不碰。

use crate::store;
use crate::store::{Snapshot, SnapshotEntry, Store};
use std::collections::HashSet;

pub fn list(store: &Store) -> Result<Vec<Snapshot>, String> {
    let state = store.0.lock().map_err(|e| e.to_string())?;
    Ok(state.snapshots.clone())
}

pub fn get(store: &Store, name: &str) -> Result<Snapshot, String> {
    let state = store.0.lock().map_err(|e| e.to_string())?;
    state
        .snapshot(name)
        .cloned()
        .ok_or_else(|| format!("没有名为「{name}」的快照；先 GET /api/v1/snapshots 看现有名单"))
}

/// 新建快照。`families` 为空 = 收录当前**已启用**的字体（与界面「新建快照」一致）；
/// 给了字族名单就只收这些族（含它们全部字面）。
pub fn create(store: &Store, name: &str, families: Option<&[String]>) -> Result<Vec<Snapshot>, String> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err("快照名不能为空".into());
    }
    let faces = super::fonts::snapshot_faces();
    if faces.is_empty() {
        return Err("还没有扫描结果：先让软件完成一次扫描（或调用 POST /api/v1/fonts/scan）".into());
    }
    let want_families: Option<HashSet<String>> =
        families.map(|f| f.iter().map(|s| s.trim().to_lowercase()).collect());
    let mut state = store.0.lock().map_err(|e| e.to_string())?;
    // 「当前启用」必须问注册表探针：`state.deactivated` 只记用户主动停用的，
    // 系统里本来就没装的字体不在里面 —— 只看它会把全库都当成「已启用」
    // （1.3.0 调试时踩到：API 建快照收了 5942 条，界面明明只有 166 个启用）。
    let probe = crate::activation::probe();
    let active_paths: HashSet<String> = faces
        .iter()
        .filter(|f| crate::activation::is_active(&probe, &state, f))
        .map(|f| f.path.clone())
        .collect();
    let mut seen = HashSet::new();
    let mut entries = Vec::new();
    for f in &faces {
        let hit = match &want_families {
            Some(want) => want.contains(&f.family.to_lowercase()),
            None => active_paths.contains(&f.path),
        };
        if !hit {
            continue;
        }
        let key = super::fonts::face_key(f);
        if !seen.insert(key.clone()) {
            continue;
        }
        entries.push(SnapshotEntry {
            key,
            path: None,
            family: f.family.clone(),
            style: f.style.clone(),
            system: matches!(f.source, crate::font_types::FontSource::System),
        });
    }
    if entries.is_empty() {
        return Err(match &want_families {
            Some(_) => "这些字族在库里一个字体都没匹配到".into(),
            None => "当前没有已启用的字体，快照会是空的；请先启用几个字体，或指定 families".into(),
        });
    }
    state.save_snapshot(Snapshot {
        name: clean.to_string(),
        created_at: super::now_ms(),
        entries,
    })?;
    store::save(&state)?;
    Ok(state.snapshots.clone())
}

pub fn remove(store: &Store, name: &str) -> Result<(), String> {
    let mut state = store.0.lock().map_err(|e| e.to_string())?;
    let before = state.snapshots.len();
    state.snapshots.retain(|s| s.name != name);
    if state.snapshots.len() == before {
        return Err(format!("没有名为「{name}」的快照"));
    }
    store::save(&state)
}

pub fn rename(store: &Store, from: &str, to: &str) -> Result<Vec<Snapshot>, String> {
    let clean = to.trim();
    if clean.is_empty() {
        return Err("新名字不能为空".into());
    }
    let mut state = store.0.lock().map_err(|e| e.to_string())?;
    if state.snapshot(clean).is_some() {
        return Err(format!("已经有叫「{clean}」的快照了"));
    }
    let snap = state
        .snapshot(from)
        .cloned()
        .ok_or_else(|| format!("没有名为「{from}」的快照"))?;
    state.snapshots.retain(|s| s.name != from);
    state.save_snapshot(Snapshot {
        name: clean.to_string(),
        created_at: snap.created_at,
        entries: snap.entries,
    })?;
    store::save(&state)?;
    Ok(state.snapshots.clone())
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplyReport {
    pub snapshot: String,
    pub activated: usize,
    pub deactivated: usize,
    /// 快照里有、但这台机器上找不到的字体数（换电脑后常见）
    pub missing: usize,
}

/// `apply` 的判定视图：一条 = 一个字面的「键 + 路径 + 是否系统字体 + 当前是否启用」。
///
/// 单独抽出来，是为了让「按 key 判差异」变成不碰 Store、不碰注册表的纯函数
/// （[`plan_apply`]）：真正的 `apply` 要 `Store` 和注册表真值，单测里跑不起来，
/// 而「同名副本被逐个启用」这条回归只能靠单测钉住。
#[derive(Debug, Clone)]
struct FaceView {
    key: String,
    path: String,
    /// 系统字体（`FontSource::System`）：不进任何启停列表
    system: bool,
    /// 当前启用状态的真值来源见 [`apply`] 的注释
    currently_active: bool,
}

/// 一组字面相对一份快照的差异：只排路径，不做任何副作用。
#[derive(Debug, Default, PartialEq, Eq)]
struct DiffPlan {
    to_activate: Vec<String>,
    to_deactivate: Vec<String>,
    /// 快照里出现过、且库里确实有这个 key 的字面（`missing` 的反面）
    matched: HashSet<String>,
}

/// 按 key 算差异：库内字面「该启的启、该停的停」。
///
/// 三条容易踩到的规则，都在这里收口：
/// 1. **同一个 key 只动一份**。`create` 用 `face_key`（PostScript 名优先）去重，
///    同名的多份副本里只有第一份进快照；早先这里按 key 匹配后逐个看「是否启用」，
///    于是副本路径都没注册过 ⇒ 全被当成「该启未启」⇒ 逐个激活，注册表里长出一堆
///    `Noto Serif Bold (2) (TrueType)`（2026-11-30 实测 101 条）。现在同 key 只要有
///    一份已启用就算满足（系统字体那份也算 —— 它天然处于启用状态），全都未启用也只排
///    **第一份**（系统只认一份，多启没有意义）。
/// 2. **按 path 去重**。`.ttc` 的多个字面共用一个文件路径，过去会让 `faces` 计数虚高。
/// 3. **系统字体既不进列表、也不进 `matched`**；非系统且对得上的 key 无论有没有动手
///    都计入 `matched`，这样 `missing` 的语义保持「快照里有、这台机器上找不到」
///    —— 系统条目那部分缺失由调用方按 `entry.system` 另行扣除（`missing` 的算法在
///    [`apply`] 里，别指望 `matched` 帮你扣）。
fn plan_apply(faces: &[FaceView], snap_keys: &HashSet<String>) -> DiffPlan {
    // 先扫一遍「哪些 key 已经有一份处于启用状态」。必须整表扫完再决策，
    // 不能边扫边判：启用那一条可能排在代码块最后，先遇到的那份副本就会白启一次。
    //
    // 这里**不能**排除系统字体：库里常有与 `C:\Windows\Fonts` 同 PostScript 名的副本，
    // 系统那份 `is_active` 恒为 true，它天然就满足了这个 key 的启用需求；
    // 把它滤掉会让键看起来「一份都没启用」，反手去启用库里那份未注册副本，
    // 注册表里又多一条同名 `(2)`（2026-11-30 真机复跑暴露的那一类）。
    let satisfied: HashSet<&str> = faces
        .iter()
        .filter(|f| f.currently_active && snap_keys.contains(&f.key))
        .map(|f| f.key.as_str())
        .collect();
    let mut plan = DiffPlan::default();
    let mut activate_paths: HashSet<&str> = HashSet::new();
    let mut deactivate_paths: HashSet<&str> = HashSet::new();
    // 本轮已经排过启用的 key：同 key 的后续副本不再看
    let mut activate_queued: HashSet<&str> = HashSet::new();
    for f in faces {
        if f.system {
            continue;
        }
        if snap_keys.contains(&f.key) {
            plan.matched.insert(f.key.clone());
            if satisfied.contains(f.key.as_str()) || !activate_queued.insert(f.key.as_str()) {
                continue;
            }
            // 路径已被别的 key 排过（`.ttc` 同一文件）就不再重复排一次
            if activate_paths.insert(f.path.as_str()) {
                plan.to_activate.push(f.path.clone());
            }
        } else if f.currently_active && deactivate_paths.insert(f.path.as_str()) {
            plan.to_deactivate.push(f.path.clone());
        }
    }
    plan
}

/// 应用快照：库内字面「该启的启、该停的停」，系统字体不动，未在快照里的库内字体停用。
///
/// 判定用的「当前是否启用」= [`crate::activation::is_active`]：Windows 上是**注册表探针**
/// （系统里手工装过的也算启用 —— 只看软件自己的台账会把它们误停用），其它平台是
/// `state.deactivated` / `state.parked` 的反面。这里只负责取真值和落库，
/// 差异计算全在纯函数 [`plan_apply`] 里。
/// 应用模式，与界面右键菜单的两项一一对应：
/// `switch` = 切换到此（快照外的库内字体**停用**）；`merge` = 合并到当前（**不停用**任何字体）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ApplyMode {
    #[default]
    Switch,
    Merge,
}

/// 纯函数：差异计划按模式收口 —— `merge` 只加不减（不停用任何字体）。
fn apply_plan(views: &[FaceView], keys: &HashSet<String>, mode: ApplyMode) -> DiffPlan {
    let mut plan = plan_apply(views, keys);
    if mode == ApplyMode::Merge {
        plan.to_deactivate.clear();
    }
    plan
}

/// 取本机字面真值 → 算差异 → 落库 → 出报告。快照与分组共用这一条路径，
/// 免得「分组应用」和「快照应用」各写一份判定（那正是 2.9.0 修过的那类分叉）。
fn run_apply(
    store: &Store,
    keys: &HashSet<String>,
    system_keys: &HashSet<String>,
    label: &str,
    mode: ApplyMode,
) -> Result<ApplyReport, String> {
    let faces = super::fonts::snapshot_faces();
    if faces.is_empty() {
        return Err("还没有扫描结果，无法应用快照：先让软件扫一次".into());
    }
    let plan = {
        let state = store.0.lock().map_err(|e| e.to_string())?;
        let probe = crate::activation::probe();
        let views: Vec<FaceView> = faces
            .iter()
            .map(|f| FaceView {
                key: super::fonts::face_key(f),
                path: f.path.clone(),
                system: matches!(f.source, crate::font_types::FontSource::System),
                currently_active: crate::activation::is_active(&probe, &state, f),
            })
            .collect();
        apply_plan(&views, keys, mode)
    };
    if !plan.to_activate.is_empty() {
        super::fonts::set_paths_active(store, &plan.to_activate, true)?;
    }
    if !plan.to_deactivate.is_empty() {
        super::fonts::set_paths_active(store, &plan.to_deactivate, false)?;
    }
    let missing = keys
        .iter()
        .filter(|k| !plan.matched.contains(*k) && !system_keys.contains(*k))
        .count();
    Ok(ApplyReport {
        snapshot: label.to_string(),
        activated: plan.to_activate.len(),
        deactivated: plan.to_deactivate.len(),
        missing,
    })
}

pub fn apply(store: &Store, name: &str) -> Result<ApplyReport, String> {
    apply_with(store, name, ApplyMode::Switch)
}

/// 应用快照（可指定 switch / merge）。
pub fn apply_with(store: &Store, name: &str, mode: ApplyMode) -> Result<ApplyReport, String> {
    let snap = get(store, name)?;
    let keys: HashSet<String> = snap.entries.iter().map(|e| e.key.clone()).collect();
    // 系统字体不在启停流程里，快照里那部分永远「匹配不上」，不该算成缺失
    let system_keys: HashSet<String> = snap
        .entries
        .iter()
        .filter(|e| e.system)
        .map(|e| e.key.clone())
        .collect();
    run_apply(store, &keys, &system_keys, &snap.name, mode)
}

/// 像快捷方式一样应用一个**字体分组**：成员按字族 + 字重级成员（`prefs.collectionFaces`）。
///
/// 口径必须与界面的 `applyCollection` 一致：只认字族会让「界面上看得到、应用时漏掉」——
/// 与 2.9.0 修过的那类分叉同源。
pub fn apply_collection(store: &Store, name: &str, mode: ApplyMode) -> Result<ApplyReport, String> {
    let (families, face_keys) = {
        let state = store.0.lock().map_err(|e| e.to_string())?;
        let fams = state.collections.get(name).cloned().ok_or_else(|| {
            format!("没有名为「{name}」的分组；先 GET /api/v1/collections 看现有名单")
        })?;
        let faces_at: HashSet<String> = state
            .prefs
            .get("collectionFaces")
            .and_then(|v| v.get(name))
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|v| v.as_str())
                    .map(str::to_string)
                    .collect()
            })
            .unwrap_or_default();
        (fams, faces_at)
    };
    let faces = super::fonts::snapshot_faces();
    if faces.is_empty() {
        return Err("还没有扫描结果，无法应用分组：先让软件扫一次".into());
    }
    let fam_set: HashSet<&str> = families.iter().map(|s| s.as_str()).collect();
    let mut keys: HashSet<String> = HashSet::new();
    let mut system_keys: HashSet<String> = HashSet::new();
    for f in &faces {
        let key = super::fonts::face_key(f);
        if fam_set.contains(f.family.as_str()) || face_keys.contains(&key) {
            if matches!(f.source, crate::font_types::FontSource::System) {
                system_keys.insert(key.clone());
            }
            keys.insert(key);
        }
    }
    if keys.is_empty() {
        return Err(format!(
            "分组「{name}」里还没有能对上的字体；先在界面里往分组里放几个，或 GET /api/v1/collections 确认成员"
        ));
    }
    run_apply(store, &keys, &system_keys, name, mode)
}

/// 清空快照里的字体（快照本身保留，名字与创建时间不变）。
pub fn clear(store: &Store, name: &str) -> Result<Snapshot, String> {
    let mut state = store.0.lock().map_err(|e| e.to_string())?;
    let snap = state
        .snapshot(name)
        .cloned()
        .ok_or_else(|| format!("没有名为「{name}」的快照"))?;
    let cleared = Snapshot {
        name: snap.name,
        created_at: snap.created_at,
        entries: Vec::new(),
    };
    state.snapshots.retain(|s| s.name != name);
    state.save_snapshot(cleared.clone())?;
    store::save(&state)?;
    Ok(cleared)
}


#[cfg(test)]
mod tests {
    use super::*;

    fn view(key: &str, path: &str, system: bool, currently_active: bool) -> FaceView {
        FaceView {
            key: key.to_string(),
            path: path.to_string(),
            system,
            currently_active,
        }
    }

    fn snap(keys: &[&str]) -> HashSet<String> {
        keys.iter().map(|k| k.to_string()).collect()
    }

    /// merge 只加不减：同一份差异在 switch 下会停用「不在快照里且当前启用」的字体，
    /// 在 merge 下必须一条停用都不留 —— 否则插件的「合并到当前」会静默把用户的字体关掉。
    #[test]
    fn merge_never_deactivates_anything() {
        let faces = vec![
            view("ps:target", "/库/Target.ttf", false, false),
            view("ps:other", "/库/Other.ttf", false, true),
        ];
        let keys = snap(&["ps:target"]);

        let switched = apply_plan(&faces, &keys, ApplyMode::Switch);
        assert_eq!(switched.to_activate, vec!["/库/Target.ttf".to_string()]);
        assert_eq!(switched.to_deactivate, vec!["/库/Other.ttf".to_string()]);

        let merged = apply_plan(&faces, &keys, ApplyMode::Merge);
        assert_eq!(merged.to_activate, vec!["/库/Target.ttf".to_string()]);
        assert!(merged.to_deactivate.is_empty(), "merge 不许停用任何字体");
    }

    /// 模式解析：只认小写 switch / merge，写错要当场报错而不是悄悄按 switch 处理。
    #[test]
    fn apply_mode_parses_strictly() {
        assert_eq!(serde_json::from_str::<ApplyMode>("\"switch\"").unwrap(), ApplyMode::Switch);
        assert_eq!(serde_json::from_str::<ApplyMode>("\"merge\"").unwrap(), ApplyMode::Merge);
        assert!(serde_json::from_str::<ApplyMode>("\"SWITCH\"").is_err());
    }

    /// 真实故障的复现：同一个 PostScript 名的三份副本，其中一份正常启用着。
    /// 启用那份故意排在最后 —— 早先的单遍实现会先把前两份副本排进 `to_activate`。
    #[test]
    fn same_key_one_copy_active_activates_nothing() {
        let faces = vec![
            view("ps:notoserif-bold", "/库/NotoSerif-Bold.ttf", false, false),
            view("ps:notoserif-bold", "/库/images/A.info/NotoSerif-Bold.ttf", false, false),
            view("ps:notoserif-bold", "/库/images/B.info/NotoSerif-Bold.ttf", false, true),
        ];
        let plan = plan_apply(&faces, &snap(&["ps:notoserif-bold"]));
        assert!(plan.to_activate.is_empty(), "同键已有一份启用，副本一份都不该启");
        assert!(plan.to_deactivate.is_empty());
        assert!(plan.matched.contains("ps:notoserif-bold"));
    }

    /// 真正的差异仍要执行，但只启一份，且是**第一份出现**的那条。
    #[test]
    fn same_key_all_inactive_activates_first_copy_only() {
        let faces = vec![
            view("ps:notoserif-bold", "/库/NotoSerif-Bold.ttf", false, false),
            view("ps:notoserif-bold", "/库/images/A.info/NotoSerif-Bold.ttf", false, false),
        ];
        let plan = plan_apply(&faces, &snap(&["ps:notoserif-bold"]));
        assert_eq!(plan.to_activate, vec!["/库/NotoSerif-Bold.ttf".to_string()]);
        assert!(plan.to_deactivate.is_empty());
    }

    /// 不同 key 各按需启停；`.ttc` 的多字面共用一个 path，两个列表都要按 path 去重。
    #[test]
    fn different_keys_activate_and_deactivate_dedup_by_path() {
        let faces = vec![
            // 快照里有、当前未启用 ⇒ 启
            view("ps:cmp#0", "/库/cmp.ttc", false, false),
            // 同一个 .ttc 的第二个字面 ⇒ 同 path，不再重复排
            view("ps:cmp#1", "/库/cmp.ttc", false, false),
            // 快照里有、当前已启用 ⇒ 不动
            view("ps:keep", "/库/keep.ttf", false, true),
            // 快照里没有、当前已启用 ⇒ 停（同一 path 出现两次，只排一次）
            view("ps:drop#0", "/库/drop.ttc", false, true),
            view("ps:drop#1", "/库/drop.ttc", false, true),
            // 快照里没有、当前也没启用 ⇒ 什么都不用做
            view("ps:idle", "/库/idle.ttf", false, false),
        ];
        let plan = plan_apply(
            &faces,
            &snap(&["ps:cmp#0", "ps:cmp#1", "ps:keep"]),
        );
        assert_eq!(plan.to_activate, vec!["/库/cmp.ttc".to_string()]);
        assert_eq!(plan.to_deactivate, vec!["/库/drop.ttc".to_string()]);
    }

    /// 系统字体一律不进任何列表（快照里有没有它都一样）。
    #[test]
    fn system_faces_are_never_touched() {
        let faces = vec![
            // 系统字体、在快照里、注册表探针说未启用 —— 也不许动
            view("ps:sysfont", "/Windows/Fonts/sysfont.ttf", true, false),
            // 系统字体、不在快照里、当前启用 —— 也不许停
            view("ps:other", "/Windows/Fonts/other.ttf", true, true),
        ];
        let plan = plan_apply(&faces, &snap(&["ps:sysfont"]));
        assert!(plan.to_activate.is_empty());
        assert!(plan.to_deactivate.is_empty());
        assert!(plan.matched.is_empty(), "系统字面不参与 matched，缺失数另由 system_keys 扣");
    }

    /// 系统字体不仅自己不动，**还能满足同 key 的启用需求**：库里那份同名副本不该被启。
    /// 这类同名拷贝在 `字体库/54.library/images/*.info` 下很常见（`C:\Windows\Fonts` 已有
    /// 字体的副本），2026-11-30 真机复跑时正是这一类漏网。
    #[test]
    fn system_copy_of_same_key_satisfies_library_duplicate() {
        let faces = vec![
            view("ps:cambria", r"C:\Windows\Fonts\cambria.ttc", true, true),
            view("ps:cambria", "/库/images/A.info/cambria.ttc", false, false),
        ];
        let plan = plan_apply(&faces, &snap(&["ps:cambria"]));
        assert!(
            plan.to_activate.is_empty(),
            "系统字体那份已启用，库里同名副本不该再启"
        );
        assert!(plan.to_deactivate.is_empty());
        // 库内副本仍计入 matched（系统 key 由调用方按 entry.system 另行扣除）
        assert!(plan.matched.contains("ps:cambria"));
    }

    /// **已知限制（既有语义，本卡不改，这条用例只是把它钉成可见的代价）**：
    /// `.ttc` 的启停在 Windows 上是**文件粒度**（`is_active` 按 path 判），所以同一个
    /// `.ttc` 里若只有部分字面在快照中，未在册的那个字面会把它那条 `path` 排进
    /// `to_deactivate`，连带停掉在册字面；下一轮 apply 又因为「在册但已停用」启回来。
    /// 触发条件：`take_snapshot{families:[…]}` 只收了一个 `.ttc` 里的部分字面，
    /// 或快照建立后 `.ttc` 新增了字面（全量快照不会踩到：按 path 收的已启用字面全在册）。
    /// 真要收口（「同 path 有任一 key 在册就不排停用」）不属于本卡验收范围，改了会动
    /// 「库内不在快照里的字体照旧停用」这条不变量；届时把下面两处断言反过来即可。
    #[test]
    fn ttc_partial_snapshot_known_limitation_deactivates_shared_path() {
        let faces = vec![
            view("ps:dual#0", "/库/dual.ttc", false, true), // 在册、已启用 ⇒ 本该留
            view("ps:dual#1", "/库/dual.ttc", false, true), // 不在册、已启用 ⇒ 整条 path 排停用
        ];
        let plan = plan_apply(&faces, &snap(&["ps:dual#0"]));
        assert!(plan.to_activate.is_empty());
        assert_eq!(
            plan.to_deactivate,
            vec!["/库/dual.ttc".to_string()],
            "同 path 只在列表里出现一次，但这一次就把在册字面一起停掉了"
        );

        // 第二轮：整条 path 已停用，在册字面又变成「该启未启」⇒ 启回来。两次交替 = 非幂等。
        let after = vec![
            view("ps:dual#0", "/库/dual.ttc", false, false),
            view("ps:dual#1", "/库/dual.ttc", false, false),
        ];
        let plan2 = plan_apply(&after, &snap(&["ps:dual#0"]));
        assert_eq!(
            plan2.to_activate,
            vec!["/库/dual.ttc".to_string()],
            "已知限制：连续两次 apply 会在「停用/启用」之间来回摆"
        );
    }

    /// `matched` 覆盖快照里所有能对上的 key（不管有没有动手），没对上的才算缺失。
    #[test]
    fn matched_covers_every_resolvable_snapshot_key() {
        let faces = vec![
            view("ps:a", "/库/a.ttf", false, true),   // 在快照里、已启用
            view("ps:b", "/库/b.ttf", false, false),  // 在快照里、本轮要启
            view("ps:c#0", "/库/c.ttc", false, false), // 在快照里、同 path 两个 key
            view("ps:c#1", "/库/c.ttc", false, false),
            view("ps:x", "/库/x.ttf", false, true),   // 不在快照里
        ];
        let keys = snap(&["ps:a", "ps:b", "ps:c#0", "ps:c#1", "ps:gone"]);
        let plan = plan_apply(&faces, &keys);
        for k in ["ps:a", "ps:b", "ps:c#0", "ps:c#1"] {
            assert!(plan.matched.contains(k), "{k} 应该计入 matched");
        }
        assert!(!plan.matched.contains("ps:gone"), "库里没有的 key 不该算 matched");
        // 调用方的口径：missing = 快照 keys - matched - 系统 key
        let missing = keys.iter().filter(|k| !plan.matched.contains(*k)).count();
        assert_eq!(missing, 1);
    }
}
