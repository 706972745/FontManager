import { useEffect, useState } from "react";
import { toast } from "../design/primitives/Toast";
import { useT } from "./i18n";
import { ipc } from "./ipc";

/**
 * 插件中心面板装了没有。
 *
 * 2026-11-15 用户把入口从侧栏挪到了标题栏（纯图标、悬停出提示），
 * 两处都要同一个判断口径，所以抽成 hook，别各写一份 useEffect。
 *
 * 真相来自后端 `workshop_panel_status`（`prefs.workshopInstalled` **且**
 * 目录里真有 `workshop.html` —— 用户手删目录也算没装，见 workshop.rs）；
 * 设置页装完/卸掉会广播 window 事件，这里跟着刷一次。
 */
export function useWorkshopInstalled(): boolean {
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      ipc
        .workshopPanelStatus()
        .then((s) => {
          if (alive) setInstalled(s.installed);
        })
        .catch(() => {
          // 后端还没起来（老版本 state / 目录不可读）：当作没装
          if (alive) setInstalled(false);
        });
    };
    refresh();
    window.addEventListener("workshop-panel-changed", refresh);
    return () => {
      alive = false;
      window.removeEventListener("workshop-panel-changed", refresh);
    };
  }, []);
  return installed;
}

/**
 * 面板自动更新的**常驻节拍**（2026-11-28）。
 *
 * 为什么需要它：面板是独立产物，而在此之前只有 `src/App.tsx` 启动后 12 秒那一次检查
 * ——进程不重启就再也不查；设置页在「已安装」状态下又没有「检查更新」入口。组合结果
 * 是「新面板发布后，用户必须等过 TTL **并且**重启过」才可能装上。
 *
 * 节拍口径：
 * - 首次 **60 秒**：`src/App.tsx` 那次在 12 秒，错开，两次不会同时发起下载；
 * - 之后**每小时**一次：后端还有 6 小时 TTL + in-flight 互斥兜着，多调不会重复下载
 *   （`workshop_panel_autoupdate` 会直接回 `checked:false`）。
 *
 * 闸门全在后端（开关 / 面板没装 / TTL），所以这里只管「有更新就提示一句」；
 * 失败一律静默——断网、限流是常态，自动更新不该制造错误弹窗。
 */
const PANEL_AUTO_UPDATE_FIRST_MS = 60_000;
const PANEL_AUTO_UPDATE_EVERY_MS = 60 * 60_000;

export function useWorkshopPanelAutoUpdate(): void {
  const t = useT();
  useEffect(() => {
    let alive = true;
    let timer: number | undefined;

    const tick = async () => {
      try {
        const out = await ipc.workshopPanelAutoupdate();
        if (!alive) return;
        if (out.updated) {
          // 面板是被我们关掉的（下次点入口重新加载新资产），依赖它的 UI 跟着刷一次
          window.dispatchEvent(new Event("workshop-panel-changed"));
          toast.success(t("toast.pluginCenterUpdated", { version: out.to ?? "" }));
        }
      } catch (err) {
        // 静默，但**不吞**：真异常（IPC 名字写错之类）要能在控制台看见，
        // 空 catch 会让「自动更新永远不生效」这种 bug 永远查不到
        console.warn("[workshop] 面板自动更新失败", err);
      } finally {
        if (alive) timer = window.setTimeout(() => void tick(), PANEL_AUTO_UPDATE_EVERY_MS);
      }
    };

    timer = window.setTimeout(() => void tick(), PANEL_AUTO_UPDATE_FIRST_MS);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [t]);
}
