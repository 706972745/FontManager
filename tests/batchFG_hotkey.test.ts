/**
 * 批次 G · G-065 热键纯逻辑（`src/lib/hotkey.ts`）。
 *
 * 覆盖方案 G-065 的可判定口径：
 *   - 默认值 = Alt + `（VK_OEM_3 = 192）；
 *   - 偏好里的脏数据一律退回默认（不许把半个 HotkeySpec 喂给 RegisterHotKey）；
 *   - 非法组合被拒（只按修饰键、无修饰的普通键）；
 *   - 展示文案由修饰键固定顺序 + 主键显示名拼出（大小写与顺序稳定）。
 * 组合键本身按字段比较，与「按下顺序」无关 —— 这点由 matchesHotkey 用例钉住。
 *
 * 与 G-065 的偏差记录：方案要求的「跨平台修饰键显示（⌘ vs Ctrl）」不在本模块，
 * 实际落在 `CommandPalette.tsx:37` 的 `IS_MAC` 分支，本文件不覆盖。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_HOTKEY,
  hotkeyFromEvent,
  matchesHotkey,
  normalizeHotkey,
  type HotkeySpec,
} from "../src/lib/hotkey.ts";

/** 造一个最小 keydown 事件：hotkey.ts 只读这几个字段，不需要真 DOM */
function ev(over: Partial<{
  keyCode: number;
  key: string;
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}>): KeyboardEvent {
  return {
    keyCode: 0,
    key: "",
    code: "",
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    ...over,
  } as unknown as KeyboardEvent;
}

test("默认热键是 Alt + `（VK 192 = VK_OEM_3）", () => {
  assert.equal(DEFAULT_HOTKEY.vk, 192);
  assert.equal(DEFAULT_HOTKEY.alt, true);
  assert.equal(DEFAULT_HOTKEY.ctrl, false);
  assert.equal(DEFAULT_HOTKEY.shift, false);
  assert.equal(DEFAULT_HOTKEY.meta, false);
  assert.equal(DEFAULT_HOTKEY.label, "Alt + `");
});

test("normalizeHotkey：非对象 / 缺 vk / 非有限数一律回退默认", () => {
  for (const raw of [null, undefined, 0, "Alt+`", [], {}, { vk: "192" }, { vk: NaN }, { vk: Infinity }]) {
    assert.deepEqual(normalizeHotkey(raw), DEFAULT_HOTKEY, `raw=${JSON.stringify(raw)}`);
  }
});

test("normalizeHotkey：布尔字段只认 true，脏值转 false 且不抛", () => {
  const got = normalizeHotkey({ vk: 70, ctrl: "yes", alt: 1, shift: true, meta: null, label: "" });
  assert.deepEqual(got, {
    vk: 70,
    ctrl: false,
    alt: false,
    shift: true,
    meta: false,
    // 空 label 等于没给：回退默认文案，避免设置页出现空白键帽
    label: DEFAULT_HOTKEY.label,
  });
});

test("normalizeHotkey：合法自定义组合原样保留", () => {
  const raw = { vk: 66, ctrl: true, alt: false, shift: true, meta: false, label: "Ctrl + Shift + B" };
  assert.deepEqual(normalizeHotkey(raw), raw);
});

test("匹配与按下顺序无关：修饰键字段全等才算命中", () => {
  const hk: HotkeySpec = { vk: 66, ctrl: true, alt: false, shift: true, meta: false, label: "Ctrl + Shift + B" };
  assert.equal(matchesHotkey(ev({ keyCode: 66, ctrlKey: true, shiftKey: true }), hk), true);
  // 多一个 / 少一个修饰键都不算命中
  assert.equal(matchesHotkey(ev({ keyCode: 66, ctrlKey: true, shiftKey: true, altKey: true }), hk), false);
  assert.equal(matchesHotkey(ev({ keyCode: 66, ctrlKey: true }), hk), false);
  // 主键不同不命中
  assert.equal(matchesHotkey(ev({ keyCode: 67, ctrlKey: true, shiftKey: true }), hk), false);
});

test("hotkeyFromEvent：只按修饰键本身被拒（否则会录出「Ctrl + Control」）", () => {
  for (const vk of [16, 17, 18, 91, 92, 93]) {
    assert.equal(hotkeyFromEvent(ev({ keyCode: vk, key: "Shift" })), null, `vk=${vk}`);
  }
});

test("hotkeyFromEvent：无修饰键的普通键被拒；无修饰键的功能键放行", () => {
  assert.equal(hotkeyFromEvent(ev({ keyCode: 65, key: "a" })), null);
  assert.equal(hotkeyFromEvent(ev({ keyCode: 32, key: " " })), null);
  const f8 = hotkeyFromEvent(ev({ keyCode: 119, key: "F8" }));
  assert.deepEqual(f8, { vk: 119, ctrl: false, alt: false, shift: false, meta: false, label: "F8" });
});

test("hotkeyFromEvent：keyCode 缺失时不猜（返回 null）", () => {
  assert.equal(hotkeyFromEvent(ev({ keyCode: 0, key: "k", ctrlKey: true })), null);
});

test("hotkeyFromEvent：展示文案顺序固定 Ctrl→Alt→Shift→Win，主键大写", () => {
  assert.deepEqual(
    hotkeyFromEvent(ev({ keyCode: 75, key: "k", ctrlKey: true })),
    { vk: 75, ctrl: true, alt: false, shift: false, meta: false, label: "Ctrl + K" },
  );
  assert.deepEqual(
    hotkeyFromEvent(ev({ keyCode: 75, key: "k", ctrlKey: true, shiftKey: true, altKey: true, metaKey: true })),
    { vk: 75, ctrl: true, alt: true, shift: true, meta: true, label: "Ctrl + Alt + Shift + Win + K" },
  );
  // 空格键有专门显示名，不要露出一个看不见的字符
  assert.equal(
    hotkeyFromEvent(ev({ keyCode: 32, key: " ", ctrlKey: true }))?.label,
    "Ctrl + Space",
  );
});

test("录出来的组合能原样喂回 matchesHotkey（往返一致）", () => {
  const e = ev({ keyCode: 192, key: "`", altKey: true });
  const hk = hotkeyFromEvent(e);
  assert.ok(hk);
  assert.deepEqual(hk, DEFAULT_HOTKEY);
  assert.equal(matchesHotkey(e, hk as HotkeySpec), true);
});
