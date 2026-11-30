import test from "node:test";
import assert from "node:assert/strict";
import {
  DENIED_EXTS,
  validatePlugin,
  type PickedFile,
  type PluginForm,
} from "../src/workshop/upload.ts";

/**
 * 2026-11-30：上传的文件类型规则从「白名单」翻成「拒绝名单」。
 *
 * 起因：主程序插件系统对插件目录里的文件类型没有任何限制（只读 plugin.json，入口由清单决定），
 * 但 registry 的白名单一路追着用户跑 —— Python 插件带 `.pyd`、带本地数据的带 `.db`、
 * 跑过一次就多出 `.pyc`，一样样都被挡在「类型不在白名单里」，**本机能跑的插件传不进插件中心**。
 *
 * 所以这里钉住两侧：
 * 1. 任意后缀的随包文件都放行（含无后缀）；
 * 2. 只有 6 类被拒（快捷方式 / 安装器 / 注册表脚本）；
 * 3. 入口仍严格限定主程序真能启动的五种后缀 —— 放宽随包文件不等于放宽入口。
 */

const form = (patch: Partial<PluginForm> = {}): PluginForm => ({
  id: "FM-ACME-RENAME",
  name: "字体重命名",
  entry: "main.py",
  version: "1.0.0",
  apiLevel: 1,
  permissions: ["read:fonts"],
  brief: "一句话简介",
  detail: "详情",
  runtime: "python",
  lang: "zh-CN",
  minAppVersion: "",
  ...patch,
});

const file = (path: string, size = 16): PickedFile => ({
  path,
  size,
  bytes: new Uint8Array(size),
});

const extIssues = (files: PickedFile[]) =>
  validatePlugin(form(), files).filter((i) => i.key === "uploadErrExt");

test("随包文件不限后缀：二进制 / 数据 / 字节码 / 无后缀都放行", () => {
  const files = [
    file("main.py"),
    file("lib/fonttools.pyd"),
    file("lib/native.dll"),
    file("data/faces.zip"),
    file("data/index.db"),
    file("data/model.onnx"),
    file("data/core.wasm"),
    file("cache/main.pyc"),
    file("tools/run.bat"),
    file("LICENSE"), // 无后缀
  ];
  assert.deepEqual(extIssues(files), []);
  const other = validatePlugin(form(), files).filter((i) => i.level === "error");
  assert.deepEqual(other, [], "除了类型，别的规则不该报错");
});

test("只拒 6 类：快捷方式 / 安装器 / 注册表脚本", () => {
  assert.deepEqual(DENIED_EXTS, [".lnk", ".pif", ".scr", ".com", ".msi", ".reg"]);
  for (const ext of DENIED_EXTS) {
    const issues = extIssues([file("main.py"), file(`payload${ext}`)]);
    assert.equal(issues.length, 1, `${ext} 应被拦住`);
    assert.equal(issues[0].vars?.ext, ext);
    assert.equal(issues[0].level, "error");
  }
});

test("拒绝名单大小写不敏感（.LNK 同样拦）", () => {
  const issues = extIssues([file("main.py"), file("Shortcut.LNK")]);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].vars?.ext, ".lnk");
});

test("入口仍只认主程序能启动的五种后缀", () => {
  for (const entry of ["main.py", "main.js", "index.mjs", "index.cjs", "tool.exe"]) {
    const issues = validatePlugin(form({ entry }), [file(entry)]).filter(
      (i) => i.key === "uploadErrEntryExt",
    );
    assert.deepEqual(issues, [], `${entry} 不该被拒`);
  }
  // .dll 只能随包（主程序起的是进程，不加载动态库）；.ts / .pyc 主程序也起不来
  for (const entry of ["native.dll", "main.ts", "main.pyc"]) {
    const issues = validatePlugin(form({ entry }), [file(entry)]).filter(
      (i) => i.key === "uploadErrEntryExt",
    );
    assert.equal(issues.length, 1, `${entry} 作为 entry 应被拒`);
  }
});

test("放宽后缀不等于放开体积：单文件 / 整包上限照旧", () => {
  const big = extIssues([file("main.py"), file("huge.bin", 10 * 1024 * 1024 + 1)]);
  assert.deepEqual(big, [], "后缀不拦");
  const issues = validatePlugin(form(), [file("main.py"), file("huge.bin", 10 * 1024 * 1024 + 1)]);
  assert.ok(issues.some((i) => i.key === "uploadErrFileSize"));
});
