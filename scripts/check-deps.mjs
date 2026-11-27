#!/usr/bin/env node
/**
 * M6 · 依赖白名单门禁
 * ============================================================================
 * 红线（`DECISIONS.md` 第 4 条 / `AGENTS.md` 红线）：**禁止新增/升级依赖**。
 * 本脚本是这条红线的机械执行者（手册 M6）。期 0 曾误记「M6 已上线」，实测
 * `agent-gates.yml` 只有 3 个 job——脚本缺失 + 接线缺失，红线等于空头承诺。
 *
 * 用法：
 *   node scripts/check-deps.mjs [--base <ref>]
 *
 *   --base <ref>   与指定 ref 比较（默认 HEAD）
 *
 * 判定（按 name 键比较）：
 *   依赖清单被删除                      → FAIL  证据 `  ✗ 清单被删除：<manifest>（…）`
 *                                                （删清单 = 绕过 M6，绝不是「移除若干依赖」；
 *                                                  直接判红，且不再额外报「全部移除」WARN）
 *   基线没有、当前有                    → FAIL  证据 `  + name@version（新增）`
 *   版本串变了（升级 / 降级）            → FAIL  证据 `  ~ name old→new（升级）`
 *   基线有、当前没有                    → WARN  证据 `  - name（移除）`
 *   依赖区段变了但版本串没变            → WARN  证据 `  ! name（区段 A → B）`
 *   只有锁文件变化、对应清单无依赖级增删改 → FAIL 证据 `  ! <lock> 变化但 <manifest> 依赖无实质变化（疑似间接依赖漂移）`
 *     例外：`src-tauri/Cargo.lock` 里**只有 workspace 自身包那一条的 version 行**变了
 *     （发版推版本号的必然结果）→ 放行，证据 `  · <lock> 仅 workspace 自身包的 version 行变化（发版）`
 *   `scripts/deps-allowlist.txt` 命中（manifest+name+version **全等**）→ 放行并回显日期与理由
 *
 * 退出码：
 *   0 = 无 FAIL ｜ 1 = 有 FAIL ｜ 2 = 用法错误 / 基线无效 / 不在 git 仓库 / 白名单格式非法
 *
 * 依赖：**只用 Node 内置模块**。「禁止新增依赖」是本脚本自己要守的红线，
 *       门禁自己装第三方包（含 TOML 解析器、yaml 解析器）会成为最大的笑话。
 * ============================================================================
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PROG = 'check-deps';
const USAGE = '用法: node scripts/check-deps.mjs [--base <ref>]';

/** 受监控的依赖清单（相对仓库根）。 */
const MANIFESTS = ['package.json', 'src-tauri/Cargo.toml'];

/** 锁文件 → 对应的依赖清单（用于「只有锁文件变化」的间接依赖漂移判定）。 */
const LOCKFILES = [
  { path: 'pnpm-lock.yaml', manifest: 'package.json' },
  { path: 'src-tauri/Cargo.lock', manifest: 'src-tauri/Cargo.toml' },
];

const ALLOWLIST_PATH = 'scripts/deps-allowlist.txt';

/** package.json 里被视为「依赖」的 4 个键（顺序即输出顺序）。 */
const PKG_DEP_KEYS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
];

/** Cargo.toml 里被视为「依赖区段」的 3 种表名。 */
const CARGO_DEP_KINDS = new Set(['dependencies', 'dev-dependencies', 'build-dependencies']);

/** git 调用失败的历史（收工前作为 WARN 打出来；不静默吞掉任何一次失败）。 */
const GIT_ERRORS = [];

// ── 输出工具 ────────────────────────────────────────────────────────────────

/**
 * 用法错误 / 无法判定 → stderr + 退出码 2（绝不静默放行）。
 * @param {string} msg 人类可读的错误原因
 * @param {boolean} showUsage 是否附带用法行
 * @returns {never}
 */
function usageError(msg, showUsage = true) {
  console.error(`[${PROG}] 错误：${msg}`);
  if (showUsage) console.error(`[${PROG}] ${USAGE}`);
  process.exit(2);
}

// ── git 封装 ────────────────────────────────────────────────────────────────

/**
 * 执行 git 并返回 stdout；失败返回 null 并记录 stderr。
 * 调用方**必须**显式处理 null（本脚本没有任何「失败即当成功」的路径）。
 *
 * @param {string[]} args git 参数（数组形式，不经过 shell，避免引号地狱）
 * @param {boolean} record 失败时是否记入 GIT_ERRORS（预期内的失败传 false）
 * @returns {string|null} stdout（utf8）或 null
 */
function tryGit(args, record = true) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 128 * 1024 * 1024,
    });
  } catch (err) {
    if (record) {
      const stderr = typeof err.stderr === 'string' ? err.stderr.trim() : '';
      GIT_ERRORS.push(`git ${args.join(' ')} 失败：${stderr || err.message}`);
    }
    return null;
  }
}

/**
 * 把多行文本拆成去空白的行并加入集合。
 * @param {string|null} text 多行文本
 * @param {Set<string>} set 目标集合
 * @returns {void}
 */
function addLines(text, set) {
  if (text === null || text === undefined) return;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line !== '') set.add(line);
  }
}

// ── 参数解析 ────────────────────────────────────────────────────────────────

/**
 * 解析 CLI 参数。
 * @param {string[]} argv 不含 node/脚本名的参数表
 * @returns {{base: string}} 解析结果
 */
function parseArgs(argv) {
  let base = 'HEAD';
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--base') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('-')) {
        usageError('--base 需要一个 ref 参数');
      }
      base = value;
      i += 1;
      continue;
    }
    if (arg === '-h' || arg === '--help') {
      console.log(USAGE);
      process.exit(0);
    }
    usageError(`未知参数 ${arg}`);
  }
  return { base };
}

// ── 文件读取 ────────────────────────────────────────────────────────────────

/**
 * 取基线版本的文件内容（文件在基线里不存在 → 空串）。
 * @param {string} base 基线 ref
 * @param {string} relPath 相对仓库根的路径
 * @returns {string} 文件内容（不存在为空串）
 */
function readBaseline(base, relPath) {
  const out = tryGit(['show', `${base}:${relPath}`], false);
  return out === null ? '' : out;
}

/**
 * 取工作区当前的文件内容（文件不存在 → 空串）。
 * @param {string} relPath 相对仓库根的路径
 * @returns {string} 文件内容（不存在为空串）
 */
function readWorking(relPath) {
  const abs = join(process.cwd(), relPath);
  if (!existsSync(abs)) return '';
  try {
    return readFileSync(abs, 'utf8');
  } catch (err) {
    GIT_ERRORS.push(`读取 ${relPath} 失败：${err.message}`);
    return '';
  }
}

// ── 依赖模型 ────────────────────────────────────────────────────────────────

/**
 * 依赖表：name → { version: string, sections: Set<string> }。
 * @typedef {{ version: string, sections: Set<string> }} DepInfo
 */

/**
 * 把一条依赖记进表里；同名重复出现时合并区段，版本冲突则记 WARN（不静默跳过）。
 * @param {Map<string, DepInfo>} map 依赖表
 * @param {string} name 依赖名
 * @param {string} version 版本串
 * @param {string} section 所在区段（如 `dependencies` / `[target.'cfg(windows)'.dependencies]`）
 * @param {string[]} warnings 无法解析 / 冲突的告警收集器
 * @returns {void}
 */
function addDep(map, name, version, section, warnings) {
  const prev = map.get(name);
  if (prev === undefined) {
    map.set(name, { version, sections: new Set([section]) });
    return;
  }
  prev.sections.add(section);
  if (prev.version !== version) {
    warnings.push(
      `重复依赖名 ${name}：版本 ${prev.version}（${[...prev.sections].join(' / ')}）` +
        `与 ${version}（${section}）不一致，按首个取值判定`,
    );
  }
}

/**
 * 解析 package.json 的依赖 4 键。
 * @param {string} text 文件内容
 * @returns {{deps: Map<string, DepInfo>, warnings: string[], fatal: string|null}} 解析结果
 */
function parsePackageJson(text) {
  /** @type {Map<string, DepInfo>} */
  const deps = new Map();
  /** @type {string[]} */
  const warnings = [];
  if (text.trim() === '') return { deps, warnings, fatal: null };

  let json;
  try {
    json = JSON.parse(text);
  } catch (err) {
    return { deps, warnings, fatal: `不是合法 JSON：${err.message}` };
  }
  if (json === null || typeof json !== 'object') {
    return { deps, warnings, fatal: '顶层不是对象' };
  }

  for (const key of PKG_DEP_KEYS) {
    const block = json[key];
    if (block === undefined || block === null) continue;
    if (typeof block !== 'object' || Array.isArray(block)) {
      return { deps, warnings, fatal: `${key} 不是对象` };
    }
    for (const [name, value] of Object.entries(block)) {
      // 版本值可能是字符串（`"^5.2.8"`），也可能是对象（npm alias / workspace 协议）
      const version = typeof value === 'string' ? value : JSON.stringify(value);
      addDep(deps, name, version, key, warnings);
    }
  }
  return { deps, warnings, fatal: null };
}

/**
 * 按 TOML 键路径拆分（尊重 `"..."` 与 `'...'` 引号内的 `.`）。
 * 例：`target.'cfg(windows)'.dependencies` → ['target', 'cfg(windows)', 'dependencies']
 *
 * @param {string} text 键路径原文
 * @returns {string[]} 去引号后的键段
 */
function splitTomlKeyPath(text) {
  /** @type {string[]} */
  const parts = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote !== null) {
      if (ch === '\\' && quote === '"') {
        cur += ch + (text[i + 1] ?? '');
        i += 1;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '.') {
      parts.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  parts.push(cur.trim());
  return parts.map(unquoteTomlKey);
}

/**
 * 去掉 TOML 键两侧的基本引号。
 * @param {string} key 键名
 * @returns {string} 去引号后的键名
 */
function unquoteTomlKey(key) {
  if (key.length >= 2) {
    const first = key[0];
    const last = key[key.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return key.slice(1, -1);
    }
  }
  return key;
}

/**
 * 判断 Cargo.toml 的某个表头是否属于「依赖区段」或「依赖表形式」。
 *
 * 识别范围（任务卡 §2.1 写死）：
 *   `[dependencies]` / `[dev-dependencies]` / `[build-dependencies]`
 *   `[target.<cfg>.dependencies]`（含 dev/build 变体）
 *   表形式 `[dependencies.foo]`（name = foo，version 取表内 version 键）
 * 另外一并识别 `[target.<cfg>.dependencies.foo]`——TOML 合法写法，漏掉它等于静默跳过。
 *
 * @param {string} header 表头（不含两侧方括号）
 * @returns {{kind: 'section'|'table'|'other', name?: string, section: string}} 分类结果
 */
function classifyCargoHeader(header) {
  const parts = splitTomlKeyPath(header);
  if (parts.length === 0) return { kind: 'other', section: header };

  const last = parts[parts.length - 1];
  if (CARGO_DEP_KINDS.has(last)) {
    const isTopLevel = parts.length === 1;
    const isTargetScoped = parts.length >= 2 && parts[0] === 'target';
    if (isTopLevel || isTargetScoped) return { kind: 'section', section: header };
    return { kind: 'other', section: header };
  }

  const parent = parts.length >= 2 ? parts[parts.length - 2] : '';
  if (CARGO_DEP_KINDS.has(parent)) {
    const prefix = parts.slice(0, -2);
    const isTopLevel = prefix.length === 0;
    const isTargetScoped = prefix.length >= 1 && prefix[0] === 'target';
    if (isTopLevel || isTargetScoped) {
      return { kind: 'table', name: last, section: header };
    }
  }
  return { kind: 'other', section: header };
}

/**
 * 统计文本里 `{` 与 `}` 的净开括号数（内联表多行写法用；不做字符串感知，
 * 只用于「这一行还没写完吗」的粗判，配平失败会转成 WARN 而不是静默跳过）。
 * @param {string} text 文本
 * @returns {number} 净开括号数
 */
function braceBalance(text) {
  let depth = 0;
  for (const ch of text) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
  }
  return depth;
}

/**
 * 从依赖条目的「值」部分取出中版本串。
 * @param {string} value 形如 `"1"` 或 `{ version = "2", features = [...] }`
 * @returns {string|null} 版本串；无法解析返回 null
 */
function cargoVersionOf(value) {
  const trimmed = value.trim();
  if (trimmed.startsWith('"')) {
    const m = /^"([^"]*)"/.exec(trimmed);
    return m === null ? null : m[1];
  }
  if (trimmed.startsWith("'")) {
    const m = /^'([^']*)'/.exec(trimmed);
    return m === null ? null : m[1];
  }
  if (trimmed.startsWith('{')) {
    const m = /(?:^|[,{\s])version\s*=\s*"([^"]*)"/.exec(trimmed);
    return m === null ? '(no-version)' : m[1];
  }
  return null;
}

/**
 * 解析 src-tauri/Cargo.toml 的依赖区段（**只用行扫描**，不引 TOML 库）。
 * @param {string} text 文件内容
 * @returns {{deps: Map<string, DepInfo>, warnings: string[], fatal: string|null}} 解析结果
 */
function parseCargoToml(text) {
  /** @type {Map<string, DepInfo>} */
  const deps = new Map();
  /** @type {string[]} */
  const warnings = [];
  if (text === '') return { deps, warnings, fatal: null };

  const lines = text.split(/\r?\n/);
  let ctx = { kind: 'other', section: '' };
  /** @type {{name: string, section: string, version: string|null}|null} */
  let table = null;

  /**
   * 收尾一个 `[dependencies.foo]` 表。
   * @returns {void}
   */
  const flushTable = () => {
    if (table === null) return;
    addDep(deps, table.name, table.version === null ? '(no-version)' : table.version, table.section, warnings);
    table = null;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;

    const headerMatch = /^\[+\s*(.+?)\s*\]+$/.exec(line);
    if (headerMatch !== null) {
      flushTable();
      ctx = classifyCargoHeader(headerMatch[1]);
      if (ctx.kind === 'table') {
        table = { name: ctx.name, section: ctx.section, version: null };
      }
      continue;
    }

    // 表形式区段内：只认 `version = "..."`，其余合法键跳过，不认识的收集成 WARN
    if (ctx.kind === 'table') {
      if (table === null) continue;
      const verMatch = /^version\s*=\s*"([^"]*)"/.exec(line);
      if (verMatch !== null) {
        table.version = verMatch[1];
        continue;
      }
      if (/^[A-Za-z0-9_"'.-]+\s*=/.test(line)) continue;
      warnings.push(`src-tauri/Cargo.toml:${i + 1} 表内无法解析：${line}`);
      continue;
    }

    if (ctx.kind !== 'section') continue;

    // 区段内的依赖条目：`name = "1"` 或 `name = { version = "2", ... }`
    const entry = /^("?[A-Za-z0-9_.\-/]+"?)\s*=\s*(.*)$/.exec(line);
    if (entry === null) {
      warnings.push(`src-tauri/Cargo.toml:${i + 1} 无法解析的依赖行：${line}`);
      continue;
    }
    const name = unquoteTomlKey(entry[1]);
    let valueText = entry[2];

    // 内联表跨行写法：把后续行并进来直到括号配平
    if (valueText.trimStart().startsWith('{') && braceBalance(valueText) > 0) {
      let j = i;
      while (braceBalance(valueText) > 0 && j + 1 < lines.length) {
        j += 1;
        valueText += `\n${lines[j]}`;
      }
      if (braceBalance(valueText) !== 0) {
        warnings.push(`src-tauri/Cargo.toml:${i + 1} 内联表括号未配平：${line}`);
        continue;
      }
      i = j;
    }

    const version = cargoVersionOf(valueText);
    if (version === null) {
      warnings.push(`src-tauri/Cargo.toml:${i + 1} 无法取出版本：${line}`);
      continue;
    }
    addDep(deps, name, version, ctx.section, warnings);
  }
  flushTable();
  return { deps, warnings, fatal: null };
}

/**
 * 按文件路径分派解析器。
 * @param {string} relPath `package.json` 或 `src-tauri/Cargo.toml`
 * @param {string} text 文件内容
 * @returns {{deps: Map<string, DepInfo>, warnings: string[], fatal: string|null}} 解析结果
 */
function parseManifest(relPath, text) {
  if (relPath === 'package.json') return parsePackageJson(text);
  if (relPath === 'src-tauri/Cargo.toml') return parseCargoToml(text);
  return { deps: new Map(), warnings: [], fatal: null };
}

// ── 白名单 ──────────────────────────────────────────────────────────────────

/**
 * 校验 `YYYY-MM-DD` 既格式正确又是真实存在的日期。
 * @param {string} text 日期文本
 * @returns {boolean} 是否合法
 */
function isValidDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y, m, d] = text.split('-').map((s) => Number(s));
  if (y < 1970 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * 读取并校验白名单。任何格式问题 → exit 2（fail closed：白名单坏了等于门禁坏了）。
 * @param {string} relPath 白名单路径（相对仓库根）
 * @returns {Array<{manifest: string, name: string, version: string, date: string, reason: string}>} 条目表
 */
function loadAllowlist(relPath) {
  const abs = join(process.cwd(), relPath);
  if (!existsSync(abs)) return [];

  let text;
  try {
    text = readFileSync(abs, 'utf8');
  } catch (err) {
    usageError(`白名单 ${relPath} 不可读：${err.message}`, false);
  }

  /** @type {Array<{manifest: string, name: string, version: string, date: string, reason: string}>} */
  const entries = [];
  const lines = text.split(/\r?\n/);
  const FORMAT = '格式：manifest|name|version|YYYY-MM-DD|理由（manifest 取 package.json 或 src-tauri/Cargo.toml）';

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (line === '' || line.startsWith('#')) continue;
    const where = `${relPath}:${i + 1}`;
    const fields = line.split('|').map((s) => s.trim());
    if (fields.length !== 5) {
      usageError(`${where} 字段数 ${fields.length}≠5。${FORMAT}`, false);
    }
    const [manifest, name, version, date, reason] = fields;
    if (!MANIFESTS.includes(manifest)) {
      usageError(`${where} manifest「${manifest}」不在允许集合内。${FORMAT}`, false);
    }
    if (name === '') usageError(`${where} name 为空。${FORMAT}`, false);
    if (version === '') usageError(`${where} version 为空。${FORMAT}`, false);
    if (!isValidDate(date)) usageError(`${where} 日期「${date}」不是合法 YYYY-MM-DD。${FORMAT}`, false);
    if (reason === '') usageError(`${where} 理由为空（白名单条目必须写清为什么批准）。${FORMAT}`, false);
    entries.push({ manifest, name, version, date, reason });
  }
  return entries;
}

/**
 * 在条目表里找 `manifest + name + version` 全等的白名单行。
 * @param {Array<{manifest: string, name: string, version: string, date: string, reason: string}>} entries 白名单
 * @param {string} manifest 清单路径
 * @param {string} name 依赖名
 * @param {string} version 期望放行的版本串
 * @returns {{manifest: string, name: string, version: string, date: string, reason: string}|null} 命中项
 */
function matchAllowlist(entries, manifest, name, version) {
  for (const entry of entries) {
    if (entry.manifest === manifest && entry.name === name && entry.version === version) return entry;
  }
  return null;
}

// ── 主流程 ──────────────────────────────────────────────────────────────────

/**
 * 判定一个清单的依赖级变化。
 * @param {string} manifest 清单相对路径
 * @param {Map<string, DepInfo>} before 基线依赖表
 * @param {Map<string, DepInfo>} after 当前依赖表
 * @param {Array<{manifest: string, name: string, version: string, date: string, reason: string}>} allowlist 白名单
 * @returns {{evidence: string[], fails: number, warns: number, events: number}} 判定结果
 */
function compareManifest(manifest, before, after, allowlist) {
  /** @type {string[]} */
  const evidence = [];
  let fails = 0;
  let warns = 0;

  // 移除：基线有、当前没有（不违反「禁止新增/升级」，只 WARN）
  for (const [name] of before) {
    if (after.has(name)) continue;
    evidence.push(`  - ${name}（移除）`);
    warns += 1;
  }

  // 新增 / 升级 / 区段调整
  for (const [name, info] of after) {
    const old = before.get(name);
    if (old === undefined) {
      const hit = matchAllowlist(allowlist, manifest, name, info.version);
      if (hit !== null) {
        evidence.push(`  ✓ ${name}@${info.version}（白名单 ${hit.date}：${hit.reason}）`);
      } else {
        evidence.push(`  + ${name}@${info.version}（新增）`);
        fails += 1;
      }
      continue;
    }
    if (old.version !== info.version) {
      const hit = matchAllowlist(allowlist, manifest, name, info.version);
      if (hit !== null) {
        evidence.push(
          `  ✓ ${name} ${old.version}→${info.version}（白名单 ${hit.date}：${hit.reason}）`,
        );
      } else {
        evidence.push(`  ~ ${name} ${old.version}→${info.version}（升级）`);
        fails += 1;
      }
      continue;
    }
    const oldSections = [...old.sections].sort().join(' + ');
    const newSections = [...info.sections].sort().join(' + ');
    if (oldSections !== newSections) {
      evidence.push(`  ! ${name}（区段 ${oldSections} → ${newSections}）`);
      warns += 1;
    }
  }

  return { evidence, fails, warns, events: fails + warns };
}

/**
 * 从 Cargo.toml 文本里取 `[package]` 段的 name。
 *
 * 只读第一处 `[package]`（workspace 根的表头），切到下一个行首 `[` 为止。
 * 取不到一律返回空串 —— 调用方据此放弃豁免，退回严格判定（fail closed）。
 *
 * @param {string} text Cargo.toml 全文
 * @returns {string} 包名；取不到返回 ''
 */
function cargoPackageName(text) {
  const idx = text.search(/^\[package\]\s*$/m);
  if (idx === -1) return '';
  const rest = text.slice(idx).replace(/^\[package\]\s*$/m, '');
  const end = rest.search(/^\[/m);
  const section = end === -1 ? rest : rest.slice(0, end);
  const m = /^\s*name\s*=\s*"([^"]+)"/m.exec(section);
  return m === null ? '' : m[1];
}

/**
 * 判断 Cargo.lock 的差异是否「只有 workspace 自身包那一条的 version 行」。
 *
 * 为什么需要这条：发版要把 `[package] version` 从 2.8.1 推到 2.8.2，Cargo.lock
 * 里同名条目的 version 必然跟着变，而依赖区段一个字节没动 → 旧判定会把它算成
 * 「锁文件漂移」，每次发版都红一次。这类 FAIL 是误报，不是要拦的东西。
 *
 * 判据刻意卡到最窄（宁可漏放，不可错放）：
 *   ① 包数、包顺序、每个 `name` 必须一致；
 *   ② 非自身包的块要求**逐字节相同**（手改任何间接依赖版本 → 不等 → 不豁免）；
 *   ③ 自身包的块只允许 `version = "…"` 这一行不同（`stripVersion` 后必须相同）；
 *   ④ 必须真的见到自身包且它有变化（`ownSeen`），否则返回 false。
 *
 * 因此「改 version 的同时顺手偷换一个间接依赖」仍会被判 FAIL —— 条件 ② 会失败。
 *
 * @param {string} base 基线 ref
 * @param {string} lockPath 锁文件相对路径
 * @returns {boolean} 是否属于「仅自身包版本号变化」
 */
function isOwnVersionOnlyLockChange(base, lockPath) {
  const ownName = cargoPackageName(readWorking('src-tauri/Cargo.toml'));
  if (ownName === '') return false;

  const before = readBaseline(base, lockPath);
  const after = readWorking(lockPath);
  if (before === '' || after === '') return false;

  const split = (text) => {
    const parts = text.split(/^\[\[package\]\]\s*$/m);
    return { head: parts[0], blocks: parts.slice(1) };
  };
  const a = split(before);
  const b = split(after);

  // 头部（`version = 4` 与注释）与包数量都不许变
  if (a.head !== b.head) return false;
  if (a.blocks.length !== b.blocks.length) return false;

  const nameOf = (raw) => {
    const m = /^name = "([^"]+)"\s*$/m.exec(raw);
    return m === null ? null : m[1];
  };
  const stripVersion = (raw) => raw.replace(/^version = "[^"]*"\s*$/m, 'version = "<own>"');

  let ownSeen = false;
  for (let i = 0; i < a.blocks.length; i += 1) {
    const rawA = a.blocks[i];
    const rawB = b.blocks[i];
    if (nameOf(rawA) !== nameOf(rawB)) return false;
    if (nameOf(rawA) === ownName) {
      if (rawA === rawB) continue;
      if (stripVersion(rawA) !== stripVersion(rawB)) return false;
      ownSeen = true;
      continue;
    }
    if (rawA !== rawB) return false;
  }
  return ownSeen;
}

/**
 * 入口。
 * @returns {void}
 */
function main() {
  const { base } = parseArgs(process.argv.slice(2));

  // 1. 定位仓库根：不在 git 仓库里 → 门禁无法判定 → exit 2
  const rootOut = tryGit(['rev-parse', '--show-toplevel'], false);
  if (rootOut === null || rootOut.trim() === '') {
    usageError('当前目录不是 git 仓库（`git rev-parse --show-toplevel` 无输出）');
  }
  process.chdir(rootOut.trim());

  // 2. 基线必须解析到真实提交，否则「比较」这件事本身无从谈起
  const verified = tryGit(['rev-parse', '--verify', '--quiet', `${base}^{commit}`], false);
  if (verified === null || verified.trim() === '') {
    usageError(`无效的 --base 引用：${base}（无法解析为一个提交）`);
  }

  // 3. 白名单先校验：白名单语法坏了等于门禁坏了，任何一次运行都 exit 2（fail closed）
  const allowlist = loadAllowlist(ALLOWLIST_PATH);

  // 4. 改动清单：已跟踪差异（禁重命名检测，与 triage.sh 口径一致）+ 未跟踪新文件
  const changed = new Set();
  addLines(tryGit(['diff', '--name-only', '--no-renames', base]), changed);
  addLines(tryGit(['ls-files', '--others', '--exclude-standard']), changed);

  console.log(`[${PROG}] 比较基线：${base}`);

  const isWatched = (p) =>
    MANIFESTS.includes(p) || LOCKFILES.some((lock) => lock.path === p);
  const touched = [...changed].filter(isWatched).sort();

  /**
   * 打出 git 层的失败历史（有才打，不静默吞掉）。
   * @returns {void}
   */
  const printGitErrors = () => {
    for (const line of GIT_ERRORS) console.log(`  ! ${line}`);
  };

  if (touched.length === 0) {
    console.log(`[${PROG}] 无依赖清单/锁文件变化`);
    printGitErrors();
    console.log('PASS');
    process.exit(0);
  }

  console.log(`[${PROG}] 改动清单：${touched.join(', ')}`);

  /** @type {string[]} */
  const evidence = [];
  let fails = 0;
  let warns = 0;
  /** @type {Map<string, number>} 各清单的依赖级事件数（用于锁文件漂移判定） */
  const eventsByManifest = new Map();

  for (const manifest of MANIFESTS) {
    const beforeText = readBaseline(base, manifest);
    const afterText = readWorking(manifest);
    const before = parseManifest(manifest, beforeText);
    const after = parseManifest(manifest, afterText);

    // 清单被删除 = 灾难级（删掉 package.json / Cargo.toml 等于绕过 M6 全部判定）。
    // 旧实现会把它算成「所有依赖都被移除」→ 一串 WARN → exit 0（假绿）。
    // 注意两点：① 直接 continue，不再走「全部移除 WARN」路径（同一事实不许报两次）；
    //          ② 这里**不**增加该清单的 events 计数，锁文件漂移判定照常执行（不因删除而跳过）。
    if (changed.has(manifest) && !existsSync(join(process.cwd(), manifest)) && beforeText !== '') {
      evidence.push(`  ✗ 清单被删除：${manifest}（删依赖清单 = 绕过 M6，必须 FAIL）`);
      fails += 1;
      continue;
    }

    // 解析失败 = 门禁失去判定能力 → FAIL（不放行、不 crash）
    if (before.fatal !== null) {
      evidence.push(`  ! ${manifest} 基线解析失败（fail closed）：${before.fatal}`);
      fails += 1;
      eventsByManifest.set(manifest, (eventsByManifest.get(manifest) ?? 0) + 1);
      continue;
    }
    if (after.fatal !== null) {
      evidence.push(`  ! ${manifest} 当前版本解析失败（fail closed）：${after.fatal}`);
      fails += 1;
      eventsByManifest.set(manifest, (eventsByManifest.get(manifest) ?? 0) + 1);
      continue;
    }

    for (const w of [...before.warnings, ...after.warnings]) {
      evidence.push(`  ! ${w}`);
      warns += 1;
    }

    const result = compareManifest(manifest, before.deps, after.deps, allowlist);
    evidence.push(...result.evidence);
    fails += result.fails;
    warns += result.warns;
    eventsByManifest.set(manifest, result.events);
  }

  // 5. 锁文件变化但清单没有依赖级增删改 = 间接依赖漂移（白名单**不豁免**这一条）
  //    唯一例外：发版时 `[package] version` 变化会让 Cargo.lock 里同名条目跟着变。
  //    判据见 isOwnVersionOnlyLockChange()：只允许自身包那一条的 version 行不同，
  //    其余任何字节差异照旧 FAIL（手改间接依赖版本抓得住）。
  for (const lock of LOCKFILES) {
    if (!changed.has(lock.path)) continue;
    const events = eventsByManifest.get(lock.manifest) ?? 0;
    if (events > 0) continue;

    if (lock.path === 'src-tauri/Cargo.lock' && isOwnVersionOnlyLockChange(base, lock.path)) {
      evidence.push(
        `  · ${lock.path} 仅 workspace 自身包的 version 行变化（发版），不算间接依赖漂移`,
      );
      continue;
    }

    evidence.push(
      `  ! ${lock.path} 变化但 ${lock.manifest} 依赖无实质变化（疑似间接依赖漂移）`,
    );
    fails += 1;
  }

  for (const line of evidence) console.log(line);
  printGitErrors();

  if (fails === 0) {
    if (warns > 0) {
      console.log(`[${PROG}] WARN ${warns}（移除依赖 / 区段调整 / 解析告警不阻断，但需人看一眼）`);
    }
    console.log('PASS');
    process.exit(0);
  }
  console.log(`FAIL ${fails} / WARN ${warns}`);
  process.exit(1);
}

main();
