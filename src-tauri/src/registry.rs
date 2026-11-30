#![cfg(target_os = "windows")]

use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::ptr::null_mut;
// 单测把「枚举 / 写 / 删」换成了内存假表（见 `fake` 模块），下面这些 Win32 符号
// 在 test 构建里一个都用不到 —— 否则 `cargo check --all-targets` 会多出一串
// 「unused import」噪声，让真正的警告被埋掉。
#[cfg_attr(test, allow(unused_imports))]
use windows_sys::Win32::Foundation::{ERROR_NO_MORE_ITEMS, ERROR_SUCCESS};
use windows_sys::Win32::Graphics::Gdi::{AddFontResourceW, RemoveFontResourceW};
#[cfg_attr(test, allow(unused_imports))]
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegDeleteValueW, RegEnumValueW, RegOpenKeyExW, RegSetValueExW, HKEY,
    HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_SET_VALUE, REG_EXPAND_SZ, REG_SZ,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    SendNotifyMessageW, HWND_BROADCAST, WM_FONTCHANGE,
};

const FONTS_KEY: &str = r"Software\Microsoft\Windows NT\CurrentVersion\Fonts";

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

struct Key(HKEY);

impl Drop for Key {
    fn drop(&mut self) {
        unsafe {
            RegCloseKey(self.0);
        }
    }
}

fn open(root: HKEY, access: u32) -> Result<Key, String> {
    let mut handle: HKEY = null_mut();
    let rc = unsafe { RegOpenKeyExW(root, wide(FONTS_KEY).as_ptr(), 0, access, &mut handle) };
    if rc == ERROR_SUCCESS {
        Ok(Key(handle))
    } else {
        Err(format!("couldn't open the font registry key (error {rc})"))
    }
}

/// 只有真册表的枚举用得到；test 构建把 `entries` 换成了内存表，这里自然没人调。
#[cfg_attr(test, allow(dead_code))]
fn system_font_dir() -> String {
    let windir = std::env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".to_string());
    format!("{}\\Fonts", windir.trim_end_matches(['\\', '/']))
}

pub fn normalize(path: &str) -> String {
    let p = path.strip_prefix(r"\\?\").unwrap_or(path);
    p.replace('/', "\\").to_lowercase()
}

/*
 * 单测用的内存册表（N1，2.8.8）。
 *
 * 这一版要钉住的回归是「删掉基名项之后，`X (2)` 要自己改回基名」，而这条链路
 * 必然经过注册表读写（`delete() -> delete_user_entry() -> compact() -> set_user_entry()`）。
 * 让单测去碰真注册表有两个硬伤：① 不可重复（跑在谁的机器上结果都不一样）；
 * ② 危险（清单里出现真名字就会真删用户的值）。所以 `cfg(test)` 下把
 * 「枚举 / 写 / 删」这三层换成一张线程内内存表，上层逻辑一行不改，端到端跑。
 */
#[cfg(test)]
mod fake {
    use std::cell::RefCell;
    use std::collections::BTreeMap;

    thread_local! {
        /// 假册表：值名 -> 路径。用 BTreeMap 而不是 HashMap，报告与断言顺序才稳定。
        static TABLE: RefCell<BTreeMap<String, String>> = RefCell::new(BTreeMap::new());
        /// 需要模拟「写失败」的值名（大小写不敏感），用来验「单条失败不中断整批」。
        static FAIL: RefCell<Vec<String>> = RefCell::new(Vec::new());
    }

    /// 换成一份新表（每个用例开头调）。
    pub fn reset(entries: &[(&str, &str)]) {
        TABLE.with(|t| {
            let mut t = t.borrow_mut();
            t.clear();
            for (name, path) in entries {
                t.insert((*name).to_string(), (*path).to_string());
            }
        });
        FAIL.with(|f| f.borrow_mut().clear());
    }

    /// 让某个值名的写入失败（模拟权限不足 / 被别处删掉）。
    pub fn fail_on(names: &[&str]) {
        FAIL.with(|f| {
            let mut f = f.borrow_mut();
            for n in names {
                f.push((*n).to_string());
            }
        });
    }

    pub fn snapshot() -> Vec<(String, String)> {
        TABLE.with(|t| t.borrow().iter().map(|(k, v)| (k.clone(), v.clone())).collect())
    }

    fn failing(name: &str) -> bool {
        FAIL.with(|f| f.borrow().iter().any(|n| n.eq_ignore_ascii_case(name)))
    }

    pub fn set(name: &str, path: &str) -> Result<(), String> {
        if failing(name) {
            return Err("couldn't write the font registry entry (error 5)".to_string());
        }
        TABLE.with(|t| {
            t.borrow_mut().insert(name.to_string(), path.to_string());
        });
        Ok(())
    }

    /// 大小写不敏感地删（真实册表就是这样）；删不存在的项按 Windows 那样报错 ——
    /// 「改名前项已被别处删掉」这条 unhappy path 才验得出来。
    pub fn delete(name: &str) -> Result<(), String> {
        if failing(name) {
            return Err("couldn't remove the font registry entry (error 5)".to_string());
        }
        TABLE.with(|t| {
            let mut t = t.borrow_mut();
            let key = t.keys().find(|k| k.eq_ignore_ascii_case(name)).cloned();
            match key {
                Some(k) => {
                    t.remove(&k);
                    Ok(())
                }
                None => Err("couldn't remove the font registry entry (error 2)".to_string()),
            }
        })
    }
}

/// 单测版枚举：不碰真册表，返回内存表（见上面的 `fake` 模块）。
#[cfg(test)]
fn entries(_root: HKEY) -> Vec<(String, String)> {
    fake::snapshot()
}

#[cfg(not(test))]
fn entries(root: HKEY) -> Vec<(String, String)> {
    let Ok(key) = open(root, KEY_READ) else {
        return Vec::new();
    };
    let system_dir = system_font_dir();
    let mut out = Vec::new();
    let mut name_buf = vec![0u16; 16_384];
    let mut data_buf = vec![0u8; 65_536];
    let mut index = 0u32;
    loop {
        let mut name_len = name_buf.len() as u32;
        let mut data_len = data_buf.len() as u32;
        let mut kind = 0u32;
        let rc = unsafe {
            RegEnumValueW(
                key.0,
                index,
                name_buf.as_mut_ptr(),
                &mut name_len,
                null_mut(),
                &mut kind,
                data_buf.as_mut_ptr(),
                &mut data_len,
            )
        };
        if rc == ERROR_NO_MORE_ITEMS {
            break;
        }
        index += 1;
        if rc != ERROR_SUCCESS || (kind != REG_SZ && kind != REG_EXPAND_SZ) {
            continue;
        }
        let name = String::from_utf16_lossy(&name_buf[..name_len as usize]);
        let words: Vec<u16> = data_buf[..data_len as usize]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .take_while(|&w| w != 0)
            .collect();
        let value = String::from_utf16_lossy(&words);
        if value.trim().is_empty() {
            continue;
        }
        let path = if value.contains('\\') || value.contains('/') {
            value
        } else {
            format!("{system_dir}\\{value}")
        };
        out.push((name, path));
    }
    out
}

pub fn user_entries() -> Vec<(String, String)> {
    entries(HKEY_CURRENT_USER)
}

pub fn registered_paths() -> HashSet<String> {
    entries(HKEY_LOCAL_MACHINE)
        .into_iter()
        .chain(entries(HKEY_CURRENT_USER))
        .map(|(_, p)| normalize(&p))
        .collect()
}

pub fn is_machine_registered(path: &str) -> bool {
    let wanted = normalize(path);
    entries(HKEY_LOCAL_MACHINE)
        .iter()
        .any(|(_, p)| normalize(p) == wanted)
}

pub fn user_entries_for(path: &str) -> Vec<String> {
    let wanted = normalize(path);
    user_entries()
        .into_iter()
        .filter(|(_, p)| normalize(p) == wanted)
        .map(|(name, _)| name)
        .collect()
}

/// 单测版写入：落到内存表（见上面的 `fake` 模块）
#[cfg(test)]
pub fn set_user_entry(name: &str, path: &str) -> Result<(), String> {
    fake::set(name, path)
}

#[cfg(not(test))]
pub fn set_user_entry(name: &str, path: &str) -> Result<(), String> {
    let key = open(HKEY_CURRENT_USER, KEY_SET_VALUE)?;
    let data = wide(path);
    let rc = unsafe {
        RegSetValueExW(
            key.0,
            wide(name).as_ptr(),
            0,
            REG_SZ,
            data.as_ptr() as *const u8,
            (data.len() * 2) as u32,
        )
    };
    if rc == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(format!("couldn't write the font registry entry (error {rc})"))
    }
}

/// 单测版删除：落到内存表（见上面的 `fake` 模块）
#[cfg(test)]
pub fn delete_user_entry(name: &str) -> Result<(), String> {
    fake::delete(name)
}

#[cfg(not(test))]
pub fn delete_user_entry(name: &str) -> Result<(), String> {
    let key = open(HKEY_CURRENT_USER, KEY_SET_VALUE)?;
    let rc = unsafe { RegDeleteValueW(key.0, wide(name).as_ptr()) };
    if rc == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(format!("couldn't remove the font registry entry (error {rc})"))
    }
}

pub fn value_name_for(path: &str) -> String {
    let p = Path::new(path);
    let fallback = || {
        p.file_stem()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_else(|| "Font".to_string())
    };
    let Ok(data) = std::fs::read(p) else {
        return format!("{} (TrueType)", fallback());
    };
    let flavour = if data.starts_with(b"OTTO") { "OpenType" } else { "TrueType" };
    let count = ttf_parser::fonts_in_collection(&data).unwrap_or(1);
    let mut names: Vec<String> = Vec::new();
    for index in 0..count {
        let Ok(face) = ttf_parser::Face::parse(&data, index) else {
            continue;
        };
        let pick = |id: u16| {
            face.names()
                .into_iter()
                .filter(|n| n.name_id == id)
                .find_map(|n| n.to_string())
        };
        let Some(family) = pick(ttf_parser::name_id::TYPOGRAPHIC_FAMILY)
            .or_else(|| pick(ttf_parser::name_id::FAMILY))
        else {
            continue;
        };
        let style = pick(ttf_parser::name_id::TYPOGRAPHIC_SUBFAMILY)
            .or_else(|| pick(ttf_parser::name_id::SUBFAMILY))
            .unwrap_or_default();
        let full = if style.is_empty() || style.eq_ignore_ascii_case("regular") {
            family
        } else {
            format!("{family} {style}")
        };
        if !names.contains(&full) {
            names.push(full);
        }
    }
    let base = if names.is_empty() { fallback() } else { names.join(" & ") };
    format!("{base} ({flavour})")
}

/**
 * 一次批量共用的注册表快照。
 *
 * 以前每个字体都 `user_entries()` 全量枚举一次（批量越大越慢，整体 O(n²)），
 * 现在只在批量开头枚举一遍，写入/删除时增量维护索引。
 */
pub struct RegCache {
    /// 值名（小写）-> （原样值名，原样路径）。
    ///
    /// N1（2.8.8）：压实改名时要把**原样路径**写回注册表，不能把 `normalize` 过的
    /// 小写全反斜杠路径写进用户注册表，所以这里连原样路径一起留。
    raw: HashMap<String, (String, String)>,
    /// 归一化路径 -> 值名（原样，注册表里的写法）
    by_path: HashMap<String, Vec<String>>,
    /// HKLM 里已注册（全体用户）的归一化路径
    machine: HashSet<String>,
    /// 带 ` (N)` 后缀的值名（小写）。正常库里是空集 —— 它是「删完之后要不要压实」
    /// 的唯一判据，空的时候批量停用一行额外开销都没有（不读注册表、不扫全表）。
    dups: HashSet<String>,
}

/// 压实最多循环几轮。防呆用：改名万一不收敛，也不能把一次启停挂死。
const MAX_COMPACT_ROUNDS: usize = 8;

impl RegCache {
    pub fn load() -> Self {
        let mut cache = Self {
            raw: HashMap::new(),
            by_path: HashMap::new(),
            machine: entries(HKEY_LOCAL_MACHINE)
                .into_iter()
                .map(|(_, p)| normalize(&p))
                .collect(),
            dups: HashSet::new(),
        };
        cache.seed(user_entries());
        cache
    }

    /// 用一份「值名 -> 路径」重建索引（`load` 与压实收尾共用）
    fn seed(&mut self, list: Vec<(String, String)>) {
        self.raw.clear();
        self.by_path.clear();
        self.dups.clear();
        for (name, path) in list {
            self.remember(&name, &path);
            self.by_path.entry(normalize(&path)).or_default().push(name);
        }
    }

    /// 记住一条值名（维护 `raw` / `dups`）
    fn remember(&mut self, name: &str, path: &str) {
        let lname = name.to_lowercase();
        if parse_dup(name).is_some() {
            self.dups.insert(lname.clone());
        }
        self.raw.insert(lname, (name.to_string(), path.to_string()));
    }

    /// 忘掉一条值名（`raw` / `dups` / `by_path` 一起维护）
    fn forget(&mut self, name: &str) {
        let lname = name.to_lowercase();
        self.raw.remove(&lname);
        self.dups.remove(&lname);
        for names in self.by_path.values_mut() {
            names.retain(|n| !n.eq_ignore_ascii_case(name));
        }
        self.by_path.retain(|_, v| !v.is_empty());
    }

    pub fn names_for(&self, path: &str) -> Vec<String> {
        self.by_path.get(&normalize(path)).cloned().unwrap_or_default()
    }

    pub fn is_machine(&self, path: &str) -> bool {
        self.machine.contains(&normalize(path))
    }

    pub fn unique_name(&self, base: &str, path: &str) -> String {
        let wanted = normalize(path);
        let taken = |name: &str| {
            self.raw
                .get(&name.to_lowercase())
                .map(|(_, p)| normalize(p) != wanted)
                .unwrap_or(false)
        };
        if !taken(base) {
            return base.to_string();
        }
        let (stem, suffix) = match base.rfind(" (") {
            Some(at) => (&base[..at], &base[at..]),
            None => (base, ""),
        };
        (2..)
            .map(|n| format!("{stem} ({n}){suffix}"))
            .find(|candidate| !taken(candidate))
            .unwrap_or_else(|| base.to_string())
    }

    pub fn set(&mut self, name: &str, path: &str) -> Result<(), String> {
        set_user_entry(name, path)?;
        self.remember(name, path);
        let names = self.by_path.entry(normalize(path)).or_default();
        if !names.iter().any(|n| n.eq_ignore_ascii_case(name)) {
            names.push(name.to_string());
        }
        Ok(())
    }

    pub fn delete(&mut self, name: &str) -> Result<(), String> {
        delete_user_entry(name)?;
        self.forget(name);
        // N1（2.8.8）根因：删掉的若是**基名**，同一条基名下的 `X (N)` 就永久没了爹
        // （系统字体列表里从此出现一个没有基名的「(2)」重名项，而且再也回不去）。
        // 只有「真有可能变成孤儿」时才进入压实 —— 正常库里 `dups` 是空集，
        // 这一判断 O(0)，批量停用一个字节的额外成本都没有。
        if self.orphans_after(name) {
            self.compact();
        }
        Ok(())
    }

    /// 刚删掉 `name`，是否还有别的 `X (N)` 因此失去基名？只扫 `dups`（正常是空集）。
    fn orphans_after(&self, name: &str) -> bool {
        let base = name_key(name);
        self.dups.iter().any(|d| {
            parse_dup(d)
                .map(|dup| name_key(&dup.base()) == base)
                .unwrap_or(false)
        })
    }

    /**
     * 重编号压实（N1 根因修复，2.8.8）。
     *
     * 逐名删除本身没错，错在删完不收拾：`Base` 被删后，指着另一份**仍在用**的字体
     * 的 `Base (2)` 就永久失去基名。这里按 `renumber_plan` 的规则把它改回最小的
     * 可用编号（通常是基名），注册表里始终「有编号必有基名」。
     *
     * 失败处理：这里不是吞错 —— 每次失败都写 `activation.log` 并跳过这一条。
     * 压实是启停动作的**收尾整理**，一条改不动（权限 / 被安全软件锁住）不该让
     * 用户这次「停用这个字体」整体失败。
     */
    pub fn compact(&mut self) {
        for _ in 0..MAX_COMPACT_ROUNDS {
            let plan = renumber_plan(&self.snapshot());
            if plan.is_empty() {
                break;
            }
            let mut moved = 0usize;
            for (old, new) in plan {
                let Some((_, path)) = self.raw.get(&old.to_lowercase()).cloned() else {
                    continue;
                };
                if let Err(e) = set_user_entry(&new, &path) {
                    crate::diag::log(&format!(
                        "registry compact: 把 \"{old}\" 改名成 \"{new}\" 失败（{e}）；跳过这一条，其余照旧压实"
                    ));
                    continue;
                }
                if let Err(e) = delete_user_entry(&old) {
                    crate::diag::log(&format!(
                        "registry compact: 旧名 \"{old}\" 删不掉（{e}）；新名 \"{new}\" 已写入，这条按现状留着"
                    ));
                    continue;
                }
                self.rename_in_index(&old, &new, &path);
                moved += 1;
            }
            if moved == 0 {
                break;
            }
        }
        // 压实之后 `dups` 会变（`X (2)` 改回基名就不再是重复项），重算一遍
        self.dups = self
            .raw
            .keys()
            .filter(|k| parse_dup(k).is_some())
            .cloned()
            .collect();
    }

    /// 内存索引的当前全貌（值名 -> 原样路径），喂给纯函数 `renumber_plan`
    fn snapshot(&self) -> Vec<(String, String)> {
        self.raw
            .values()
            .map(|(n, p)| (n.clone(), p.clone()))
            .collect()
    }

    /// 改名成功后的索引跟账（注册表那边已经写完，这里只同步内存）
    fn rename_in_index(&mut self, old: &str, new: &str, path: &str) {
        let key = normalize(path);
        let names = self.by_path.entry(key).or_default();
        names.retain(|n| !n.eq_ignore_ascii_case(old));
        if !names.iter().any(|n| n.eq_ignore_ascii_case(new)) {
            names.push(new.to_string());
        }
        self.forget(old);
        self.remember(new, path);
    }
}

pub fn add_font_resource(path: &str) -> i32 {
    let w = wide(path);
    unsafe { AddFontResourceW(w.as_ptr()) }
}

pub fn remove_font_resource(path: &str) {
    let w = wide(path);
    unsafe {
        for _ in 0..16 {
            if RemoveFontResourceW(w.as_ptr()) == 0 {
                break;
            }
        }
    }
}

pub fn broadcast_font_change() {
    unsafe {
        SendNotifyMessageW(HWND_BROADCAST, WM_FONTCHANGE, 0, 0);
    }
}

pub fn load_registered_outside(dir: &Path) {
    let inside = normalize(&dir.to_string_lossy());
    let mut loaded = 0;
    for (_, path) in user_entries() {
        if normalize(&path).starts_with(&inside) || !Path::new(&path).is_file() {
            continue;
        }
        if add_font_resource(&path) > 0 {
            loaded += 1;
        } else {
            crate::diag::log(&format!("startup: Windows couldn't load registered font {path}"));
        }
    }
    if loaded > 0 {
        broadcast_font_change();
    }
}

// ═══════════════ N1（2.8.8）：值名解析 / 重编号压实 / 存量清理 ═══════════════

/// 拆 flavour 后缀：返回（去掉 flavour 后的主体，规范化 flavour；无 flavour 时空串）。
///
/// 注册表里 `(TrueType)` / `(OpenType)` 前面可能多打空格、字母大小写也可能不一样
/// （历史工具写进去的），这里一律认作规范形式 —— 否则「同一个基名」会被判成两个。
fn split_flavour(name: &str) -> (String, &'static str) {
    let t = name.trim();
    // 用 ascii 小写：只动 ASCII 字节，长度不变，下面的切片下标永远落在字符边界上
    let lower = t.to_ascii_lowercase();
    for (needle, canonical) in [
        ("(truetype collection)", " (TrueType Collection)"),
        ("(truetype)", " (TrueType)"),
        ("(opentype)", " (OpenType)"),
    ] {
        if let Some(head) = lower.strip_suffix(needle) {
            let cut = head.len();
            if t.is_char_boundary(cut) {
                return (t[..cut].trim_end().to_string(), canonical);
            }
        }
    }
    (t.to_string(), "")
}

/// `X (N) (TrueType)` 的拆解结果
#[derive(Debug, Clone, PartialEq, Eq)]
struct DupName {
    /// 基名主体（不含 flavour、不含 ` (N)`）
    stem: String,
    /// 规范化 flavour 后缀（含前导空格；无 flavour 时为空串）
    flavour: &'static str,
    /// 括号里的编号（≥ 2）
    n: u32,
}

impl DupName {
    /// 基名，例如 `X (TrueType)`
    fn base(&self) -> String {
        format!("{}{}", self.stem, self.flavour)
    }

    /// 第 k 号的名字，例如 `X (k) (TrueType)`；k ≤ 1 就是基名
    fn at(&self, k: u32) -> String {
        if k <= 1 {
            self.base()
        } else {
            format!("{} ({k}){}", self.stem, self.flavour)
        }
    }
}

/// 拆 `X (N) (TrueType)` / `X (N) (OpenType)` / `X (N)`（无 flavour 的老条目）。
///
/// 形状不对（`(1)`、括号里不是纯数字、光秃秃一个名字）一律 `None`：
/// **绝不按「看起来像重复」去猜**，只认 ` (数字) ` 这个后缀。
fn parse_dup(name: &str) -> Option<DupName> {
    let (stem, flavour) = split_flavour(name);
    if !stem.ends_with(')') {
        return None;
    }
    let open = stem.rfind('(')?;
    let inner = &stem[open + 1..stem.len() - 1];
    let digits = inner.trim();
    if digits.is_empty() || !digits.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let n: u32 = digits.parse().ok()?;
    if n < 2 {
        return None;
    }
    let body = stem[..open].trim_end();
    if body.is_empty() {
        return None;
    }
    Some(DupName { stem: body.to_string(), flavour, n })
}

/// 比较口径：去首尾空白 + ASCII 小写（注册表值名本身大小写不敏感）
fn name_key(name: &str) -> String {
    name.trim().to_ascii_lowercase()
}

/// `(N)` 项能改到的最小可用编号（1 = 基名）；没有可用位时返回 `None`。
///
/// 「可用」= 表里没有这个名字，**或**这个名字被同一份文件占着（同一路径重复登记，
/// 改过去等价于去重）。只扫 `1..=n`：若最小空位比 n 还大，说明当前编号本来就是最小的。
fn free_index(
    dup: &DupName,
    path: &str,
    owner: &HashMap<String, String>,
    sources: &HashSet<String>,
    planned: &HashSet<String>,
) -> Option<u32> {
    let own = normalize(path);
    (1..=dup.n).find(|&k| {
        let key = name_key(&dup.at(k));
        // 本批要搬走的旧名字、本批已经占用的目标名，都不能当目标
        if sources.contains(&key) || planned.contains(&key) {
            return false;
        }
        match owner.get(&key) {
            None => true,
            Some(p) => p == &own,
        }
    })
}

/// 值名 -> 路径。返回需要执行的「改名」清单 (old, new)，按 new 升序稳定。
///
/// 规则：形如 `X (N) (TrueType)` 的项，若基名 `X (TrueType)` 不在表里（或基名指向同一路径），
/// 且目标名未被占用，就把 old 改名成 new（N 取当前最小的空位，通常是去掉后缀回基名）。
/// 不满足条件的一律不动；不带 ` (N) ` 后缀的项一律不动。
///
/// 为什么「基名指向同一路径」也算空位：同一条路径被登记了两次（基名 + `(2)`），
/// 改成基名 = 把基名重写成同一路径、再删掉 `(2)`，结果就是**去重** —— 和「删 `(2)`」
/// 等价，但走的是一条代码路径。单测里钉住这个最终行为（只留基名）。
pub fn renumber_plan(entries: &[(String, String)]) -> Vec<(String, String)> {
    // 表里每个名字归谁（小写名 -> 归一化路径）
    let mut owner: HashMap<String, String> = HashMap::with_capacity(entries.len());
    for (name, path) in entries {
        owner.insert(name_key(name), normalize(path));
    }
    // 候选：带 ` (N)` 的项；按名字升序，结果稳定（同输入永远同一个清单）
    let mut candidates: Vec<(&str, &str, DupName)> = entries
        .iter()
        .filter_map(|(n, p)| parse_dup(n).map(|d| (n.as_str(), p.as_str(), d)))
        .collect();
    candidates.sort_by(|a, b| a.0.cmp(b.0));

    // 本批会被搬走的旧名字：谁也不能把目标定在它上面（同一批里两条改动会互相踩）
    let sources: HashSet<String> = candidates.iter().map(|(n, _, _)| name_key(n)).collect();
    let mut planned: HashSet<String> = HashSet::new();
    let mut out: Vec<(String, String)> = Vec::new();
    for (old, path, dup) in candidates {
        let Some(k) = free_index(&dup, path, &owner, &sources, &planned) else {
            continue;
        };
        let new = dup.at(k);
        // k == n 且拼出来的名字与原样一字不差 ⇒ 本来就是最小可用编号，不动
        if new == old {
            continue;
        }
        planned.insert(name_key(&new));
        out.push((old.to_string(), new));
    }
    out.sort_by(|a, b| a.1.cmp(&b.1));
    out
}

/// 一条待处置的注册表项（设置页「修复字体注册表重名」逐条展示）
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepairItem {
    /// 原值名（注册表里那条的名字）
    pub name: String,
    /// 值数据（字体路径，原样）
    pub path: String,
    /// `"rename"` / `"remove"` / `"keep"`
    pub action: String,
    /// `action == "rename"` 时给出新名字
    pub new_name: Option<String>,
    /// 中文理由（要能直接读给用户听）
    pub reason: String,
}

/// 存量清理的报告。`dry_run` 时 `renamed` / `removed` 是**计划**条数；
/// `apply` 时是**真做成功**的条数，没成功的进 `failed`。
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepairReport {
    pub dry_run: bool,
    /// HKCU 里扫到的总项数
    pub scanned: usize,
    /// 形如 `X (N)` 且基名缺失的项数
    pub orphans: usize,
    pub renamed: usize,
    pub removed: usize,
    pub kept: usize,
    pub failed: usize,
    pub backup_path: Option<String>,
    pub items: Vec<RepairItem>,
    /// 人话补充（例如「有 N 条路径已不存在，建议先在插件/字体库里清理」）
    pub notes: Vec<String>,
}

/// 纯规则：把「带 ` (N)` 的项」判成 rename / remove / keep。
///
/// `exists` 由调用方注入（真机是 `Path::is_file`，单测给假值），这样整套处置规则
/// 能脱开文件系统与注册表单独验 —— 存量孤儿的两种死法（基名没了 / 文件没了）
/// 处置完全不同，必须钉住。
///
/// 返回值第三项是「路径已不存在」的条数，只用于报告里的提示文案。
fn classify_with(
    entries: &[(String, String)],
    exists: &dyn Fn(&str) -> bool,
) -> (Vec<RepairItem>, usize, usize) {
    let mut owner: HashMap<String, String> = HashMap::with_capacity(entries.len());
    for (name, path) in entries {
        owner.insert(name_key(name), normalize(path));
    }
    let mut candidates: Vec<(&str, &str, DupName)> = entries
        .iter()
        .filter_map(|(n, p)| parse_dup(n).map(|d| (n.as_str(), p.as_str(), d)))
        .collect();
    candidates.sort_by(|a, b| a.0.cmp(b.0));

    let sources: HashSet<String> = candidates.iter().map(|(n, _, _)| name_key(n)).collect();
    let mut planned: HashSet<String> = HashSet::new();
    let mut items: Vec<RepairItem> = Vec::new();
    let mut orphans = 0usize;
    let mut dead = 0usize;
    for (name, path, dup) in candidates {
        let own = normalize(path);
        let base_key = name_key(&dup.base());
        let base_owner = owner.get(&base_key).cloned();
        // 孤儿 = 基名在表里根本不存在（「有编号没基名」正是重名的来源）
        if base_owner.is_none() {
            orphans += 1;
        }
        // ① 同一份文件被登记了两遍（基名 + `(N)`）→ 删掉带编号那条，基名保留
        if base_owner.as_deref() == Some(own.as_str()) {
            items.push(RepairItem {
                name: name.to_string(),
                path: path.to_string(),
                action: "remove".to_string(),
                new_name: None,
                reason: "同一份字体文件被登记了两次（基名那条与这条指向同一个文件），删掉多出来的这条".to_string(),
            });
            continue;
        }
        // ② 文件已经没了 → 这条登记是死的，删掉（留着只会让系统字体列表多一个重名项）
        if !exists(path) {
            dead += 1;
            items.push(RepairItem {
                name: name.to_string(),
                path: path.to_string(),
                action: "remove".to_string(),
                new_name: None,
                reason: "这条登记指向的字体文件已经不存在，是条死登记；删掉它，系统字体列表里就不会再出现这个没有基名的重名项".to_string(),
            });
            continue;
        }
        // ③ 基名空着 → 改回基名
        if base_owner.is_none() {
            if planned.contains(&base_key) {
                items.push(RepairItem {
                    name: name.to_string(),
                    path: path.to_string(),
                    action: "keep".to_string(),
                    new_name: None,
                    reason: "同一个基名下面还有另一条也要改回去，这条先保留现在的编号；再执行一次就能一并压实".to_string(),
                });
                continue;
            }
            planned.insert(base_key);
            items.push(RepairItem {
                name: name.to_string(),
                path: path.to_string(),
                action: "rename".to_string(),
                new_name: Some(dup.base()),
                reason: "基名空出来了，改回基名，系统字体列表里就不会出现重名项".to_string(),
            });
            continue;
        }
        // ④ 基名被**另一个**路径占着：绝不删基名项，只把编号压实到最小可用位
        match free_index(&dup, path, &owner, &sources, &planned) {
            Some(k) if k < dup.n => {
                let new = dup.at(k);
                planned.insert(name_key(&new));
                items.push(RepairItem {
                    name: name.to_string(),
                    path: path.to_string(),
                    action: "rename".to_string(),
                    new_name: Some(new.clone()),
                    reason: format!("基名被另一款仍在用的字体占着（不动它），但编号有空洞，把这条压实到最小可用编号「{new}」"),
                });
            }
            _ => items.push(RepairItem {
                name: name.to_string(),
                path: path.to_string(),
                action: "keep".to_string(),
                new_name: None,
                reason: "基名被另一款仍在用的字体占着，而这条已经是最小可用编号，保持不动（基名项一概不删）".to_string(),
            }),
        }
    }
    (items, orphans, dead)
}

/// 把分类结果拼成报告（`dry_run` 时的条数就是计划条数）
fn build_report(
    dry_run: bool,
    scanned: usize,
    orphans: usize,
    dead: usize,
    items: Vec<RepairItem>,
    backup_path: Option<String>,
    failed: usize,
) -> RepairReport {
    let count = |want: &str| items.iter().filter(|i| i.action == want).count();
    let renamed = count("rename");
    let removed = count("remove");
    let kept = count("keep");
    let mut notes: Vec<String> = Vec::new();
    if items.is_empty() {
        notes.push("HKCU 里没有带编号（`X (N)`）的字体项，不需要修复。".to_string());
    } else if orphans > 0 {
        notes.push(format!(
            "HKCU 里有 {orphans} 条项是「有编号、没基名」的孤儿 —— 系统字体列表里那些重名项就是它们。"
        ));
    }
    if dead > 0 {
        notes.push(format!(
            "其中 {dead} 条指向的字体文件已经不存在，建议顺手在插件/字体库里把这些登记清掉。"
        ));
    }
    if dry_run && !items.is_empty() {
        notes.push(format!(
            "预演模式：会改名 {renamed} 条、删除 {removed} 条、保持不动 {kept} 条。此时注册表和磁盘都没动过；确认后执行才会真正修改，改之前先落一份备份。"
        ));
    }
    if let Some(backup) = &backup_path {
        notes.push(format!(
            "备份已写到 {backup}（JSON：原名 / 路径 / 处置）。要手工回填，就按里面的 name、path 逐条写回 HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts。"
        ));
    }
    if failed > 0 {
        notes.push(format!(
            "有 {failed} 条没成功（多半是被别处改掉了或权限不足）：明细在 data/activation.log，可以直接再跑一次预演看还差哪几条。"
        ));
    }
    notes.push(
        "只处理 HKCU（当前用户）里的项；HKLM 是系统级字体键，本轮只读、一个字节都不写。".to_string(),
    );
    RepairReport {
        dry_run,
        scanned,
        orphans,
        renamed,
        removed,
        kept,
        failed,
        backup_path,
        items,
        notes,
    }
}

/// 只读：读 HKCU 全部值，产出计划（不写注册表、不写备份）。
pub fn plan_repair() -> Result<RepairReport, String> {
    let list = user_entries();
    if list.is_empty() {
        // 空表有两种可能：真没有，或者键打不开（打不开时 `entries` 也只是返回空）。
        // 再探一次键，好把「权限不足」和「本来就是空的」分开 —— 别给用户一个假成功。
        open(HKEY_CURRENT_USER, KEY_READ).map_err(|e| {
            format!("{e}；多半是权限不足，试试用管理员身份运行 FontManager，或在系统设置里确认当前账户能读写自己的注册表")
        })?;
    }
    let scanned = list.len();
    let (items, orphans, dead) = classify_with(&list, &|p: &str| Path::new(p).is_file());
    Ok(build_report(true, scanned, orphans, dead, items, None, 0))
}

/// 备份文件名后缀：`diag::timestamp` 给的是 UTC 的 `YYYY-MM-DD HH:MM:SSZ`，
/// 这里只留数字拼成 `YYYYMMDD-HHMMSS`。
fn backup_stamp() -> String {
    let text = crate::diag::timestamp(std::time::SystemTime::now());
    let digits: String = text.chars().filter(char::is_ascii_digit).collect();
    if digits.len() >= 14 {
        format!("{}-{}", &digits[..8], &digits[8..14])
    } else {
        // 理论上到不了（时间戳格式固定 14 位数字）；真到了也要给个能落盘的名字，
        // 而不是 panic 掉整次清理
        format!("undated-{digits}")
    }
}

/// 落备份：JSON 数组 `[{name, path, action, newName}]`，写到 `data_root` 下。
/// 返回实际写成功的路径；写不成功就返回 `Err`，调用方**不许**再动注册表。
fn write_repair_backup(items: &[RepairItem]) -> Result<std::path::PathBuf, String> {
    #[derive(serde::Serialize)]
    #[serde(rename_all = "camelCase")]
    struct Line<'a> {
        name: &'a str,
        path: &'a str,
        action: &'a str,
        new_name: Option<&'a str>,
    }

    let dir = crate::store::data_root();
    std::fs::create_dir_all(&dir).map_err(|e| {
        format!(
            "建不了数据目录 {}（{e}）；备份写不成就不动注册表，先看看目录权限或换个数据目录",
            dir.display()
        )
    })?;
    let stamp = backup_stamp();
    let mut path = dir.join(format!("registry-repair-{stamp}.json"));
    // 同一秒里跑两次不能覆盖上一份备份（备份被覆盖 = 没备份）
    let mut n = 2usize;
    while path.exists() && n < 1000 {
        path = dir.join(format!("registry-repair-{stamp}-{n}.json"));
        n += 1;
    }
    let lines: Vec<Line> = items
        .iter()
        .map(|i| Line {
            name: &i.name,
            path: &i.path,
            action: &i.action,
            new_name: i.new_name.as_deref(),
        })
        .collect();
    let body = serde_json::to_vec_pretty(&lines)
        .map_err(|e| format!("备份内容序列化失败（{e}）；注册表没有改动，可以重试"))?;
    std::fs::write(&path, body).map_err(|e| {
        format!(
            "备份写不进 {}（{e}）；注册表没有改动，可以重试或先清一下磁盘空间",
            path.display()
        )
    })?;
    Ok(path)
}

/// 落备份后执行清理。顺序：**先改名、再删除** —— 反过来的话，先删会让编号在中间态
/// 被腾空又被占上，容易撞车。单条失败计入 `failed` 并写日志，绝不中断整批。
pub fn apply_repair() -> Result<RepairReport, String> {
    let mut report = plan_repair()?;
    report.dry_run = false;
    // 硬约束：任何写操作前先落备份；备份写不成功就一个字节都不动
    let backup = write_repair_backup(&report.items)?;
    report.backup_path = Some(backup.display().to_string());

    let renames: Vec<(String, String, String)> = report
        .items
        .iter()
        .filter(|i| i.action == "rename")
        .filter_map(|i| i.new_name.clone().map(|n| (i.name.clone(), i.path.clone(), n)))
        .collect();
    let removals: Vec<(String, String)> = report
        .items
        .iter()
        .filter(|i| i.action == "remove")
        .map(|i| (i.name.clone(), i.path.clone()))
        .collect();

    let mut renamed = 0usize;
    let mut removed = 0usize;
    let mut failed = 0usize;
    for (old, path, new) in renames {
        if let Err(e) = set_user_entry(&new, &path) {
            failed += 1;
            crate::diag::log(&format!(
                "registry repair: 把 \"{old}\" 改名成 \"{new}\" 失败（{e}）；跳过这一条，其余照旧"
            ));
            continue;
        }
        if let Err(e) = delete_user_entry(&old) {
            failed += 1;
            crate::diag::log(&format!(
                "registry repair: 新名 \"{new}\" 已写入，旧名 \"{old}\" 却删不掉（{e}）；这条算失败，其余照旧"
            ));
            continue;
        }
        renamed += 1;
    }
    for (name, _path) in removals {
        match delete_user_entry(&name) {
            Ok(()) => removed += 1,
            Err(e) => {
                failed += 1;
                crate::diag::log(&format!(
                    "registry repair: 删除 \"{name}\" 失败（{e}）；多半是它已经被别处改掉了，继续下一条"
                ));
            }
        }
    }
    report.renamed = renamed;
    report.removed = removed;
    report.failed = failed;
    if failed > 0 {
        report.notes.push(format!(
            "有 {failed} 条没成功（多半是被别处改掉了，或当前账户动不了这条）：明细在 data/activation.log，重跑一次预演就知道还差哪几条。"
        ));
    }
    crate::diag::log(&format!(
        "registry repair: 改名 {renamed} 条、删除 {removed} 条、失败 {failed} 条；备份 {}",
        backup.display()
    ));
    // 改完注册表要让系统重新读一遍字体列表（否则「我的字体」里还是旧名字）
    broadcast_font_change();
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 造一份「值名 -> 路径」表
    fn table(rows: &[(&str, &str)]) -> Vec<(String, String)> {
        rows.iter()
            .map(|(n, p)| ((*n).to_string(), (*p).to_string()))
            .collect()
    }

    /// N1 根因的端到端回归（spec 成功指标①）。
    ///
    /// 先造 `Base` + `Base (2)` 两条指向**不同**文件的值名，删掉 `Base`，
    /// `Base (2)` 必须自己改回 `Base` —— 否则那条 `(2)` 就永久失去基名，
    /// 系统字体列表里出现一个没有基名的重名项，而且再也回不去。
    /// 回退验证：把 `delete` 里的 `self.compact()` 摘掉，本用例必红。
    #[cfg(target_os = "windows")]
    #[test]
    fn delete_base_renames_orphan_dup_back_to_base() {
        fake::reset(&[
            ("Base (TrueType)", r"D:/fonts/a.ttf"),
            ("Base (2) (TrueType)", r"D:/fonts/b.ttf"),
        ]);
        let mut cache = RegCache::load();
        cache
            .delete("Base (TrueType)")
            .expect("内存表上的删除不该失败");
        assert_eq!(
            fake::snapshot(),
            table(&[("Base (TrueType)", r"D:/fonts/b.ttf")]),
            "删掉基名后，(2) 必须压实回基名，且路径仍指向原来那个文件"
        );
        // 索引也要跟着对上：否则同一次批量后面还会按旧名字判重
        assert_eq!(cache.names_for(r"D:/fonts/b.ttf"), vec!["Base (TrueType)".to_string()]);
        assert!(cache.names_for(r"D:/fonts/a.ttf").is_empty());
    }

    /// 纯函数：基名缺失 → `X (2) (TrueType)` 改回 `X (TrueType)`，清单按新名升序
    #[test]
    fn renumber_plan_is_called_for_a_missing_base() {
        let entries = table(&[
            ("Alfa (2) (TrueType)", r"D:/fonts/b.ttf"),
            ("Zulu (3) (OpenType)", r"D:/fonts/c.ttf"),
        ]);
        assert_eq!(
            renumber_plan(&entries),
            vec![
                ("Alfa (2) (TrueType)".to_string(), "Alfa (TrueType)".to_string()),
                ("Zulu (3) (OpenType)".to_string(), "Zulu (OpenType)".to_string()),
            ]
        );
    }

    /// 纯函数：基名还在（且指向**另一个**路径）→ 编号已是最小可用位，一条都不动
    #[test]
    fn renumber_plan_leaves_dup_alone_when_base_is_taken() {
        let entries = table(&[
            ("Busy (TrueType)", r"D:/fonts/a.ttf"),
            ("Busy (2) (TrueType)", r"D:/fonts/b.ttf"),
        ]);
        assert!(renumber_plan(&entries).is_empty());
    }

    /// 纯函数：基名与 `(2)` 指向**同一份文件** → 改成基名（等价于去重，最终只留基名）
    #[test]
    fn renumber_plan_dedupes_same_path() {
        let entries = table(&[
            ("Same (TrueType)", r"D:/fonts/a.ttf"),
            ("Same (2) (TrueType)", r"D:/fonts/a.ttf"),
        ]);
        assert_eq!(
            renumber_plan(&entries),
            vec![("Same (2) (TrueType)".to_string(), "Same (TrueType)".to_string())]
        );
        // 走一遍真链路（内存表）：只留基名那条，`(2)` 消失
        fake::reset(&[
            ("Same (TrueType)", r"D:/fonts/a.ttf"),
            ("Same (2) (TrueType)", r"D:/fonts/a.ttf"),
        ]);
        let mut cache = RegCache::load();
        cache.compact();
        assert_eq!(fake::snapshot(), table(&[("Same (TrueType)", r"D:/fonts/a.ttf")]));
    }

    /// 纯函数：不带 ` (N) ` 后缀的项一律不动（哪怕名字里也有括号）
    #[test]
    fn renumber_plan_never_touches_plain_names() {
        let entries = table(&[
            ("Alfa (TrueType)", r"D:/fonts/a.ttf"),
            ("Alfa Lin (OpenType)", r"D:/fonts/c.ttf"),
            ("Alfa (1) (TrueType)", r"D:/fonts/d.ttf"),
            ("Alfa (Beta) (TrueType)", r"D:/fonts/e.ttf"),
        ]);
        assert!(
            renumber_plan(&entries).is_empty(),
            "没有 ` (数字) ` 后缀就不是重复项：`(1)`、`(Beta)` 都不许动"
        );
    }

    /// 容错：`(TrueType)` 前面多打的空格、字母大小写不一致，都要认成同一个基名
    /// （真机的历史残留里就有 `... (2) (TrueType)` 前面多空格的写法）
    #[test]
    fn renumber_plan_tolerates_spacing_and_case() {
        let entries = table(&[
            ("Spacy (2)   (TrueType)", r"D:/fonts/b.ttf"),
            ("Plain (2) (truetype)", r"D:/fonts/c.ttf"),
        ]);
        assert_eq!(
            renumber_plan(&entries),
            vec![
                ("Plain (2) (truetype)".to_string(), "Plain (TrueType)".to_string()),
                ("Spacy (2)   (TrueType)".to_string(), "Spacy (TrueType)".to_string()),
            ]
        );
    }

    /// 存量清理的处置规则（纯规则，`exists` 注入）：
    /// 文件没了 → remove；基名空着 → rename 回基名；基名被另一个路径占着 → keep。
    /// 回退验证：把「路径不存在 → remove」改成 keep，本用例必红。
    #[test]
    fn classify_repair_disposes_by_file_and_base_presence() {
        let entries = table(&[
            ("Gone Bold (2) (TrueType)", r"D:/gone/missing.ttf"),
            ("Lonely Bold (2) (TrueType)", r"D:/ok/orphan.ttf"),
            ("Busy Bold (TrueType)", r"D:/ok/busy-a.ttf"),
            ("Busy Bold (2) (TrueType)", r"D:/ok/busy-b.ttf"),
        ]);
        let gone = r"D:/gone/missing.ttf";
        let (items, orphans, dead) = classify_with(&entries, &|p: &str| p != gone);

        assert_eq!(dead, 1, "只有一条指向的文件不存在");
        assert_eq!(orphans, 2, "Gone / Lonely 都是「有编号没基名」的孤儿");
        assert_eq!(items.len(), 3, "不带编号的 `Busy Bold (TrueType)` 不进清单");

        // 清单按值名升序：Busy (2) -> Gone (2) -> Lonely (2)
        assert_eq!(items[0].name, "Busy Bold (2) (TrueType)");
        assert_eq!(items[0].action, "keep", "基名被另一个路径占着、编号已是最小 → 不动");
        assert_eq!(items[0].new_name, None);

        assert_eq!(items[1].name, "Gone Bold (2) (TrueType)");
        assert_eq!(items[1].action, "remove", "文件已不存在 → 删掉这条死登记");
        assert!(items[1].reason.contains("不存在"), "理由要能读给用户听");

        assert_eq!(items[2].name, "Lonely Bold (2) (TrueType)");
        assert_eq!(items[2].action, "rename");
        assert_eq!(items[2].new_name.as_deref(), Some("Lonely Bold (TrueType)"));
    }

    /// 压实里单条写失败不能拖垮其余（不许吞错：失败写日志 + 继续，这条用例钉住「继续」）
    #[cfg(target_os = "windows")]
    #[test]
    fn compact_keeps_going_when_one_rename_fails() {
        fake::reset(&[
            ("Alfa (2) (TrueType)", r"D:/fonts/a.ttf"),
            ("Bravo (2) (TrueType)", r"D:/fonts/b.ttf"),
        ]);
        fake::fail_on(&["Bravo (TrueType)"]);
        let mut cache = RegCache::load();
        cache.compact();
        assert_eq!(
            fake::snapshot(),
            table(&[
                ("Alfa (TrueType)", r"D:/fonts/a.ttf"),
                ("Bravo (2) (TrueType)", r"D:/fonts/b.ttf"),
            ]),
            "Bravo 这条写不进去就原样留着，Alfa 必须照常压实"
        );
    }

    /// 预演必须真只读：不写注册表、不写备份（`backupPath` 为空）。
    /// 这里用**真实存在**的文件路径（本文件自己），好让处置落在「基名空出来 → 改名」这一支。
    #[test]
    fn repair_plan_is_read_only() {
        let real = format!("{}/src/registry.rs", env!("CARGO_MANIFEST_DIR")).replace('/', "\\");
        fake::reset(&[("Lonely (2) (TrueType)", &real)]);
        let report = plan_repair().expect("内存表上的计划不该失败");
        assert!(report.dry_run);
        assert_eq!(report.scanned, 1);
        assert_eq!(report.orphans, 1);
        assert_eq!(report.backup_path, None, "预演不许写备份");
        assert_eq!(report.items[0].action, "rename");
        assert_eq!(
            fake::snapshot(),
            vec![("Lonely (2) (TrueType)".to_string(), real.clone())],
            "预演模式不许改注册表"
        );
    }
}
