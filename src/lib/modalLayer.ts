import { useCallback, useEffect, useRef } from "react";
import { acquireOverlay, releaseOverlay } from "./overlayRegistry";

/**
 * 弹层层级栈（§5 第 8 条）。
 *
 * 之前每个弹层各自在 window 的 capture 阶段抢 Escape：capture 监听按注册顺序执行，
 * 于是「先打开的下层」会比「后打开的上层」先吃到按键 —— 设置面板压着重复字体提示时，
 * 按 Esc 关掉的是设置面板，提示还杵在那儿。这里用压栈记一下打开顺序，
 * 只有栈顶那一层允许消费 Escape / Tab。
 */
const layers: symbol[] = [];

export function isTopLayer(id: symbol | null): boolean {
  if (!id) return false;
  return layers[layers.length - 1] === id;
}

/**
 * 登记为一个弹层。返回 `isTop()`：在 Escape / Tab 处理里先问它，
 * 不是栈顶就直接让路（不要 preventDefault、不要关自己）。
 *
 * 2026-12-01（2.9.0 Round 2）：**同时往 overlayRegistry 登记**。
 *
 * 原来这里只管「谁吃 Escape」，没告诉 `App.topLayerOpen()`「有弹层占着键盘」——
 * 于是三个确认框（TrashConfirmDialog / DestructiveConfirmDialog / ResumeBatchDialog）
 * 打开时，Space 仍会启停背后看不见的字族、Delete 仍会再发起一次删除、
 * F / C / T 仍会改收藏 / 开对比 / 抢焦点。危险动作的确认框恰恰是最不该被穿透的一层。
 *
 * 不把三个 store 字段塞进 `topLayerOpen()` 而是挂在这里，是因为这条路径覆盖
 * **所有** `useModalLayer` 的弹层（设置、对比、命令面板、两个确认框、导览……），
 * 以后新增弹层只要用了这个 hook 就自动受保护，不会再漏一个。
 */
export function useModalLayer(active: boolean) {
  const idRef = useRef<symbol | null>(null);

  useEffect(() => {
    if (!active) return;
    const id = Symbol("modal-layer");
    idRef.current = id;
    layers.push(id);
    acquireOverlay("modal-layer");
    return () => {
      const at = layers.lastIndexOf(id);
      if (at >= 0) layers.splice(at, 1);
      releaseOverlay("modal-layer");
    };
  }, [active]);

  return useCallback(() => isTopLayer(idRef.current), []);
}
