#!/usr/bin/env node
/**
 * M2 / M3 · 吞错门禁（只判新增行）
 * ============================================================================
 * 红线（`AGENTS.md` 红线「禁止吞错」）：空 catch、catch 只 `return null`、
 * `Err(_) => {}` 一律打回。本仓无 eslint / clippy（`devDependencies` 仅 5 项），
 * 这条红线此前只有人眼——门禁一上线就红，唯一后果是被人加豁免绕过（手册 7.3 红灯疲劳）。
 * 所以本脚本是**棘轮**：存量冻结，新增必拦。
 *
 * 用法：
 *   node scripts/check-silent-errors.mjs [--base <ref>]
 *
 *   --base <ref>   与指定 ref 比较（默认 HEAD）
 *
 * 判定（只判 diff 的 `+` 行 + 未跟踪新文件的全部行）：
 *
 *   数据源 = `git diff --unified=0 <base> -- src src-tauri/src` 的 `+` 行
 *          ∪ `git ls-files --others --exclude-standard -- src src-tauri/src` 里
 *            `.ts/.tsx/.rs` 文件的全文（行号从 1 起）
 *   第二项不能省：`git diff` 看不到未跟踪文件，而「新建一个文件、里面写 `catch (e) { }`」
 *   是空 catch 最常见的进入方式——省掉它就是一条 P0 假绿（已用
 *   `scripts/canary/bad-diff-silent-catch.patch` 实测复现）。
 *   TS/TSX 新增空 catch（块体除注释外无语句）              → FAIL（M2）
 *   TS/TSX 新增 catch 块体只剩 return / return null / undefined → FAIL（M3）
 *   TS/TSX 新增 `.catch(() => {})` / `.catch(() => null)`  → FAIL（M2）
 *   Rust 新增 `Err(_) => {}` / `if let Err(_) = … {}`      → FAIL（M2 同类）
 *   Rust 新增 `let _ =`                                     → WARN（存量量级很大且多为刻意忽略；数字见 gates-map §5）
 *
 * 棘轮语义（**最容易误解的一处**，2026-11-26 实测钉住）：触发点是
 * **「含 `catch` 关键字的新增行」**，不是「块体是新增的」。
 *   · 存量空 catch 的块体内加一行注释 → 不触发（那条新增行里没有 catch 关键字）
 *   · 把 `catch (e)` 改名成 `catch (err)`、块体仍然为空 → 立刻 FAIL（catch 行本身成了新增行）
 * 现行唯一口径：存量 189 处（空 catch 66 / 只 return 10 / `.catch` 静默 111 / Rust 空 arm 2；
 * 见 `docs/agents/gates-map.md` §5）。早期文档的 73+2 只数了前两类，已废。
 *
 * 存量：**不做全量扫描**，只判新增行；输出固定打印一行说明。
 * 退出码：0 = 无 FAIL ｜ 1 = 有 FAIL ｜ 2 = 用法错误 / 基线无效 / 不在 git 仓库
 * 依赖：只用 Node 内置模块。
 * ============================================================================
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PROG = 'check-silent-errors';
const USAGE = '用法: node scripts/check-silent-errors.mjs [--base <ref>]';

/** 参与判定的路径（git pathspec）。 */
const SRC_PATHS = ['src', 'src-tauri/src'];

/** 存量豁免声明（每次运行都打印，防止有人误以为本门禁清了存量）。 */
const STOCK_NOTE = '存量未判定（本门禁只判新增行，存量清理需另开含源码范围的任务卡）';

/**
 * 正则字面量判定用的「前一个有意义字符」集合：
 * 出现这些字符（或行首）时，后面的 `/` 视为正则起始而不是除号。
 */
const REGEX_PRECEDERS = new Set([
  '',
  '(',
  ',',
  '=',
  ':',
  '[',
  '!',
  '&',
  '|',
  '?',
  '{',
  '}',
  ';',
  '+',
  '-',
  '*',
  '%',
  '<',
  '>',
  '~',
  '^',
]);

/** git 调用失败的历史（收工前作为 WARN 打出来；不静默吞掉任何一次失败）。 */
const GIT_ERRORS = [];

// ── 输出工具 ────────────────────────────────────────────────────────────────

/**
 * 用法错误 / 无法判定 → stderr + 退出码 2（绝不静默放行）。
 * @param {string} msg 人类可读的错误原因
 * @returns {never}
 */
function usageError(msg) {
  console.error(`[${PROG}] 错误：${msg}`);
  console.error(`[${PROG}] ${USAGE}`);
  process.exit(2);
}

// ── git 封装 ────────────────────────────────────────────────────────────────

/**
 * 执行 git 并返回 stdout；失败返回 null 并记录 stderr。
 * 调用方**必须**显式处理 null。
 * @param {string[]} args git 参数
 * @param {boolean} record 失败时是否记入 GIT_ERRORS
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
      if (value === undefined || value.startsWith('-')) usageError('--base 需要一个 ref 参数');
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

// ── diff 解析 ───────────────────────────────────────────────────────────────

/**
 * @typedef {{path: string, line: number, text: string}} AddedLine
 */

/**
 * 解析 `git diff --unified=0`，只取新侧的 `+` 行。
 * `-` 行与 `\ No newline at end of file` 不推进新侧行号；`+++` 是文件头不是内容。
 * @param {string} diffText diff 原文
 * @returns {AddedLine[]} 新增行记录
 */
function parseAddedLines(diffText) {
  /** @type {AddedLine[]} */
  const records = [];
  /** @type {string|null} */
  let current = null;
  let newLine = 0;

  for (const rawLine of diffText.split('\n')) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;

    if (line.startsWith('diff --git')) {
      current = null;
      continue;
    }
    if (line.startsWith('+++ ')) {
      const target = line.slice(4).trim();
      if (target === '/dev/null') {
        current = null;
      } else {
        current = target.startsWith('b/') ? target.slice(2) : target;
      }
      continue;
    }
    if (line.startsWith('--- ')) continue;
    if (line.startsWith('@@')) {
      const header = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      newLine = header === null ? 0 : Number(header[1]);
      continue;
    }
    if (line.startsWith('\\')) continue;
    if (line.startsWith('+')) {
      if (current !== null) {
        records.push({ path: current, line: newLine, text: line.slice(1) });
        newLine += 1;
      }
      continue;
    }
    // `-` 与空行：新侧行号不推进
  }
  return records;
}

// ── 词法清洗（让括号配对不被注释 / 字符串骗到）───────────────────────────────

/**
 * 把注释、字符串、正则字面量的内容替换成空格（**长度与换行保持 1:1**），
 * 于是清洗后的文本与原文下标完全对齐，可以直接做花括号配对。
 *
 * 正则字面量的启发式：`/` 前面的「有意义字符」属于 `REGEX_PRECEDERS`
 * （含行首）时判为正则起始，否则当除号。TS/TSX/Rust 三种语法下该启发式足够稳。
 *
 * @param {string} text 原文
 * @returns {string} 等长清洗文本
 */
function sanitizeCode(text) {
  const out = text.split('');
  const n = text.length;
  let prevSignificant = '';

  /**
   * 从 start 起把 [start, end) 区间替换成空格（保留换行）。
   * @param {number} start 起始下标
   * @param {number} end 结束下标（不含）
   * @returns {void}
   */
  const blank = (start, end) => {
    for (let k = start; k < end && k < n; k += 1) {
      if (out[k] !== '\n') out[k] = ' ';
    }
  };

  let i = 0;
  while (i < n) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === '/' && next === '/') {
      const lineEnd = text.indexOf('\n', i);
      const end = lineEnd === -1 ? n : lineEnd;
      blank(i, end);
      i = end;
      continue;
    }

    if (ch === '/' && next === '*') {
      const close = text.indexOf('*/', i + 2);
      if (close === -1) {
        blank(i, n);
        i = n;
      } else {
        blank(i, close + 2);
        i = close + 2;
      }
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      let j = i + 1;
      while (j < n) {
        if (text[j] === '\\') {
          j += 2;
          continue;
        }
        if (text[j] === quote) {
          j += 1;
          break;
        }
        j += 1;
      }
      blank(i, j);
      prevSignificant = quote;
      i = j;
      continue;
    }

    if (ch === '/' && REGEX_PRECEDERS.has(prevSignificant)) {
      let j = i + 1;
      let closed = false;
      while (j < n) {
        if (text[j] === '\\') {
          j += 2;
          continue;
        }
        if (text[j] === '/') {
          j += 1;
          closed = true;
          break;
        }
        if (text[j] === '\n') break;
        j += 1;
      }
      if (closed) {
        blank(i, j);
        prevSignificant = '/';
        i = j;
        continue;
      }
      // 未闭合：当除号处理，止损（不强判）
      prevSignificant = '/';
      i += 1;
      continue;
    }

    if (ch === '\n') prevSignificant = '';
    else if (!/\s/.test(ch)) prevSignificant = ch;
    i += 1;
  }
  return out.join('');
}

/**
 * 建立行首下标表（starts[k] = 第 k+1 行的起始下标）。
 * @param {string} text 文本
 * @returns {number[]} 行首下标表
 */
function buildLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\n') starts.push(i + 1);
  }
  return starts;
}

/**
 * 取第 line 行（1 起）的文本。
 * @param {string} text 全文
 * @param {number[]} starts 行首下标表
 * @param {number} line 行号（1 起）
 * @returns {string} 该行内容（不含换行符）
 */
function lineText(text, starts, line) {
  if (line < 1 || line > starts.length) return '';
  const start = starts[line - 1];
  const end = line < starts.length ? starts[line] : text.length;
  return text.slice(start, end).replace(/\r$/, '');
}

/**
 * 从 openIdx 处的 `{` 找配对的 `}`。
 * @param {string} sanitized 清洗后的全文
 * @param {number} openIdx `{` 的下标
 * @returns {number} 配对 `}` 的下标；找不到返回 -1
 */
function findMatchingBrace(sanitized, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < sanitized.length; i += 1) {
    const ch = sanitized[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

// ── 文件缓存 ────────────────────────────────────────────────────────────────

/**
 * @typedef {{sanitized: string, starts: number[], raw: string}} FileInfo
 */

/** @type {Map<string, FileInfo|null>} */
const FILE_CACHE = new Map();

/**
 * 读取并清洗工作区文件（读不到 → null，由调用方降级成 WARN 而不是静默跳过）。
 * @param {string} relPath 相对仓库根的路径
 * @returns {FileInfo|null} 文件信息
 */
function getFileInfo(relPath) {
  if (FILE_CACHE.has(relPath)) return FILE_CACHE.get(relPath);
  const abs = join(process.cwd(), relPath);
  let info = null;
  if (existsSync(abs)) {
    try {
      const raw = readFileSync(abs, 'utf8');
      info = { raw, sanitized: sanitizeCode(raw), starts: buildLineStarts(raw) };
    } catch (err) {
      GIT_ERRORS.push(`读取 ${relPath} 失败：${err.message}`);
      info = null;
    }
  }
  FILE_CACHE.set(relPath, info);
  return info;
}

// ── 规则 ────────────────────────────────────────────────────────────────────

/** promise 链上的静默吞错：`.catch(() => {})` / `.catch(() => null)` / `.catch(() => undefined)`。 */
const PROMISE_SILENT_RE =
  /\.\s*catch\s*\(\s*(?:async\s*)?\(\s*\)\s*=>\s*(?:\{\s*\}|null|undefined)\s*\)/;

/** Rust 空 arm：`Err(_) => {}`。 */
const RUST_EMPTY_ARM_RE = /\bErr\s*\(\s*_\s*\)\s*=>\s*\{\s*\}/;

/** Rust 空块：`if let Err(_) = … {}`。 */
const RUST_IF_LET_EMPTY_RE = /\bif\s+let\s+Err\s*\(\s*_\s*\)\s*=[^{]*\{\s*\}/;

/** Rust 刻意忽略：`let _ = …`（只 WARN）。 */
const RUST_LET_UNDERSCORE_RE = /\blet\s+_\s*=/;

/** catch 块体内只剩下「什么都不说」的返回语句（M3 吞错返回）。 */
const SILENT_RETURNS = new Set(['return', 'returnnull', 'returnundefined']);

/** @type {string[]} */
const EVIDENCE = [];
let FAILS = 0;
let WARNS = 0;
/** @type {Set<string>} 去重：同一 path:line:kind 只报一次 */
const SEEN = new Set();

/**
 * 记录一条证据（带去重）。
 * @param {string} path 文件路径
 * @param {number} line 行号
 * @param {string} kind 规则种类（参与去重键）
 * @param {'fail'|'warn'} level 级别
 * @param {string} message 人类可读证据
 * @returns {void}
 */
function record(path, line, kind, level, message) {
  const key = `${path}:${line}:${kind}`;
  if (SEEN.has(key)) return;
  SEEN.add(key);
  if (level === 'fail') {
    EVIDENCE.push(`  ✗ ${path}:${line} ${message}`);
    FAILS += 1;
  } else {
    EVIDENCE.push(`  ! ${path}:${line} ${message}`);
    WARNS += 1;
  }
}

/**
 * 判一条新增的 TS/TSX 行。
 * @param {AddedLine} rec 新增行记录
 * @returns {void}
 */
function checkTypeScriptLine(rec) {
  const info = getFileInfo(rec.path);
  if (info === null) {
    record(rec.path, rec.line, 'read', 'warn', '文件不可读，本行未判定');
    return;
  }

  const sanitizedLine = lineText(info.sanitized, info.starts, rec.line);

  // 规则 3：promise 链静默吞错（先判，命中后不再按 catch 块重复报）
  if (PROMISE_SILENT_RE.test(sanitizedLine)) {
    record(rec.path, rec.line, 'M2-promise', 'fail', '.catch 静默吞错（M2）');
    return;
  }

  // 规则 1/2：只处理新增行里真实出现的 `catch` 关键字
  //（用清洗后的行判断，`// 不要空 catch` 这类注释里的 catch 不算）
  if (!/\bcatch\b/.test(sanitizedLine)) return;

  const lineStart = info.starts[rec.line - 1];
  if (lineStart === undefined) return;
  const catchIdx = sanitizedLine.search(/\bcatch\b/);
  const searchFrom = lineStart + catchIdx + 'catch'.length;

  // 找 catch 之后第一个 `{`（找不到就向下最多看 5 行）
  const limit = Math.min(
    info.sanitized.length,
    (info.starts[rec.line + 5] ?? info.sanitized.length + 1) - 1,
  );
  let openIdx = -1;
  for (let i = searchFrom; i < limit; i += 1) {
    if (info.sanitized[i] === '{') {
      openIdx = i;
      break;
    }
    // 遇到语句结束符说明这不是 catch 块（例如 `catch` 作为标识符/属性名）
    if (info.sanitized[i] === ';') break;
  }
  if (openIdx === -1) return;

  // 语法护栏：`catch` 与 `{` 之间只允许空白或 `(参数)`。
  // 没有这条，`.catch(handler)`（无分号，下一行紧跟 `function foo() { }`）会把
  // 后面那个函数的空块误当成本行的 catch 块 → 假红（比漏报更痛，见影响分析问 1）。
  const between = info.sanitized.slice(searchFrom, openIdx);
  if (!/^\s*(\([^()]*\))?\s*$/.test(between)) return;

  const closeIdx = findMatchingBrace(info.sanitized, openIdx);
  if (closeIdx === -1) {
    record(rec.path, rec.line, 'parse', 'warn', 'catch 块括号无法配对，本行未判定（需人工看）');
    return;
  }

  const body = info.sanitized.slice(openIdx + 1, closeIdx);
  const compact = body.replace(/[\s;]+/g, '');

  if (compact === '') {
    record(rec.path, rec.line, 'M2-empty', 'fail', '空 catch（M2）');
    return;
  }
  if (SILENT_RETURNS.has(compact)) {
    record(rec.path, rec.line, 'M3-return', 'fail', 'catch 只 return null/undefined/空（M3）');
  }
}

/**
 * 判一条新增的 Rust 行。
 * @param {AddedLine} rec 新增行记录
 * @returns {void}
 */
function checkRustLine(rec) {
  // 逐行清洗：注释与字符串里的 `Err(_) => {}` / `let _ =` 不算
  const sanitizedLine = sanitizeCode(rec.text);

  if (RUST_EMPTY_ARM_RE.test(sanitizedLine)) {
    record(rec.path, rec.line, 'rust-empty-arm', 'fail', 'Rust 空 arm Err(_) => {}（M2）');
  }
  if (RUST_IF_LET_EMPTY_RE.test(sanitizedLine)) {
    record(rec.path, rec.line, 'rust-if-let', 'fail', 'Rust if let Err(_) = … {} 空块（M2）');
  }
  if (RUST_LET_UNDERSCORE_RE.test(sanitizedLine)) {
    record(rec.path, rec.line, 'rust-let-underscore', 'warn', 'let _ =（WARN）');
  }
}

/**
 * 该路径是否属于本门禁的判定范围（`.ts` / `.tsx` / `.rs`）。
 * @param {string} relPath 相对仓库根的路径
 * @returns {boolean} 是否参与判定
 */
function isSourceFile(relPath) {
  return relPath.endsWith('.ts') || relPath.endsWith('.tsx') || relPath.endsWith('.rs');
}

/**
 * 列出**未跟踪**的源码新文件。
 *
 * 为什么必须有这一步（P0 假绿，实测）：`git diff` **看不到未跟踪的新文件**，
 * 「新增一个文件，里面写 `catch (e) { }`」正是空 catch 最常见的进入方式——
 * 拿 `scripts/canary/bad-diff-silent-catch.patch` 注入后本门禁曾返回 PASS。
 * 所以未跟踪文件按「全文都是新增行」处理（行号从 1 起），与依赖门禁的 untracked 口径一致。
 *
 * @returns {string[]} 未跟踪源码文件路径
 */
function listUntrackedSourceFiles() {
  const out = tryGit(['ls-files', '--others', '--exclude-standard', '--', ...SRC_PATHS]);
  if (out === null) return [];
  return out
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((relPath) => relPath !== '' && isSourceFile(relPath));
}

/**
 * 把未跟踪文件的**全部行**当作新增行（行号从 1 起）。
 * @param {string[]} files 未跟踪源码文件路径
 * @returns {AddedLine[]} 新增行记录
 */
function collectUntrackedLines(files) {
  /** @type {AddedLine[]} */
  const records = [];
  for (const relPath of files) {
    const info = getFileInfo(relPath);
    if (info === null) {
      record(relPath, 0, 'read', 'warn', '未跟踪文件不可读，整个文件未判定');
      continue;
    }
    const lines = info.raw.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      // 空行不可能命中任何规则，跳过只为省时间（不影响行号）
      if (lines[i].trim() === '') continue;
      records.push({ path: relPath, line: i + 1, text: lines[i] });
    }
  }
  return records;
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

  // 2. 基线必须解析到真实提交
  const verified = tryGit(['rev-parse', '--verify', '--quiet', `${base}^{commit}`], false);
  if (verified === null || verified.trim() === '') {
    usageError(`无效的 --base 引用：${base}（无法解析为一个提交）`);
  }

  // 3. 数据源：只取新增行（`--unified=0` + `--no-renames`，与 triage.sh 口径一致）
  const diffText = tryGit([
    'diff',
    '--unified=0',
    '--no-color',
    '--no-renames',
    base,
    '--',
    ...SRC_PATHS,
  ]);
  if (diffText === null) {
    // 拿不到 diff = 判定能力缺失 → 不放行
    console.log(`[${PROG}] 比较基线：${base}`);
    for (const line of GIT_ERRORS) console.log(`  ! ${line}`);
    console.log(STOCK_NOTE);
    console.log('FAIL 1 / WARN 0');
    process.exit(1);
  }

  console.log(`[${PROG}] 比较基线：${base}`);

  // 4. 未跟踪新文件：`git diff` 看不到它们，但「新建文件里写空 catch」正是最常见的
  //    吞错进入方式（实测用 scripts/canary/bad-diff-silent-catch.patch 注入曾假绿）。
  //    按「全文都是新增行」补进同一套规则。
  const untrackedFiles = listUntrackedSourceFiles();
  console.log(`[${PROG}] 未跟踪新文件：${untrackedFiles.length} 个（按全文新增行判定）`);

  const added = [...parseAddedLines(diffText), ...collectUntrackedLines(untrackedFiles)];
  for (const rec of added) {
    if (rec.path.endsWith('.ts') || rec.path.endsWith('.tsx')) {
      checkTypeScriptLine(rec);
    } else if (rec.path.endsWith('.rs')) {
      checkRustLine(rec);
    }
  }

  for (const line of EVIDENCE) console.log(line);
  for (const line of GIT_ERRORS) console.log(`  ! ${line}`);
  console.log(STOCK_NOTE);

  if (FAILS === 0) {
    if (WARNS > 0) {
      console.log(`[${PROG}] WARN ${WARNS}（\`let _ =\` 类刻意忽略不阻断，但需人看一眼）`);
    }
    console.log('PASS');
    process.exit(0);
  }
  console.log(`FAIL ${FAILS} / WARN ${WARNS}`);
  process.exit(1);
}

main();
