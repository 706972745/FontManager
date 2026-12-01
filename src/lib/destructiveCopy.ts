import type { TKey } from "./i18n";

/**
 * 危险动作确认框的**文案决策**（L-01 / L-02，2.9.0）。
 *
 * 为什么单独抽出来：`DestructiveConfirmDialog` 原来在 JSX 里用
 * `isCollection ? … : …` 二分，扩到五种 kind 之后这种三元链既读不懂也测不了。
 * 这里只做「kind + 上下文 → 三个 i18n 键 + 插值变量」的纯映射：
 *  - 无 React、无 DOM、无 store，`node --test` 可以直接 import（纯逻辑单测）；
 *  - 文案本身仍在 9 份语言包里，这里只有键名，改文案不用动代码；
 *  - 对话框与测试看到的是同一份决策，不会出现「测试断言 A、界面渲染 B」。
 *
 * kind 的语义（与 `fontStore.pendingDestructive` 一一对应）：
 *  - `collection`    删分组：丢的是分组关系，字体本身留在库里；
 *  - `snapshot`      清空快照内所有字体：快照本身保留，可再往里加；
 *  - `snapshotDelete`删除整个快照（2.9.0 新增）：删的是快照记录，字体留在库里；
 *  - `trashEmpty`    清空回收站（2.9.0 新增）：真删文件，不可恢复；
 *  - `trashEntry`    回收站里永久删除单条（2.9.0 新增）：真删文件，不可恢复；
 *  - `tag`           删掉一条标签（Round 2 / X-009）：丢的是标签与它的元数据，
 *                    字体本身不动；自动标签走的是「不再建议」那条否决名单；
 *  - `tagGroup`      解散标签分组（Round 2 / X-009）：只丢分组，组内标签回到未分组。
 */
export type DestructiveKind =
  | "collection"
  | "snapshot"
  | "snapshotDelete"
  | "trashEmpty"
  | "trashEntry"
  | "tag"
  | "tagGroup";

/** 全部 kind，按「越来越不可逆」的顺序：测试与文档都引用这一份，避免手抄漏项。 */
export const DESTRUCTIVE_KINDS: readonly DestructiveKind[] = [
  "collection",
  "snapshot",
  "snapshotDelete",
  "trashEmpty",
  "trashEntry",
  "tag",
  "tagGroup",
];

/**
 * 待确认的危险动作（`fontStore.pendingDestructive` 的形状）。
 *
 * `count` 在**发起时**算好（发起方知道口径：分组成员 = 整族 + 字重两级，
 * 快照 = 条目数，回收站 = 条数），对话框不再自己数。
 * `id` 只有 `trashEntry` 用得上：回收站条目是路径级对象，`name` 只是给用户看的族名。
 */
export interface DestructivePending {
  kind: DestructiveKind;
  name: string;
  count: number;
  id?: string;
}

type Vars = Record<string, string | number>;

export interface DestructiveCopy {
  titleKey: TKey;
  titleVars: Vars;
  bodyKey: TKey;
  bodyVars: Vars;
  confirmKey: TKey;
}

/**
 * kind + 上下文 → 确认框的三个文案位。
 *
 * 约定：`{name}` 只在标题里用，`{count}` 只在其文案真的带量的正文里用 ——
 * 多传用不到的插值变量不会报错，但会让「占位符对不上」这类语言包漂移更难发现。
 */
export function destructiveCopy(pending: DestructivePending): DestructiveCopy {
  switch (pending.kind) {
    case "collection":
      return {
        titleKey: "confirmDestructive.collectionTitle",
        titleVars: { name: pending.name },
        bodyKey: "confirmDestructive.collectionBody",
        bodyVars: { count: pending.count },
        confirmKey: "confirmDestructive.delete",
      };
    case "snapshot":
      return {
        titleKey: "confirmDestructive.snapshotTitle",
        titleVars: { name: pending.name },
        bodyKey: "confirmDestructive.snapshotBody",
        bodyVars: { count: pending.count },
        confirmKey: "confirmDestructive.clear",
      };
    case "snapshotDelete":
      return {
        titleKey: "confirmDestructive.snapshotDeleteTitle",
        titleVars: { name: pending.name },
        bodyKey: "confirmDestructive.snapshotDeleteBody",
        bodyVars: { count: pending.count },
        confirmKey: "confirmDestructive.delete",
      };
    case "trashEmpty":
      return {
        titleKey: "confirmDestructive.trashEmptyTitle",
        titleVars: {},
        bodyKey: "confirmDestructive.trashEmptyBody",
        bodyVars: { count: pending.count },
        confirmKey: "trash.empty",
      };
    case "trashEntry":
      return {
        titleKey: "confirmDestructive.trashEntryTitle",
        titleVars: { name: pending.name },
        bodyKey: "confirmDestructive.trashEntryBody",
        bodyVars: {},
        confirmKey: "trash.deletePermanently",
      };
    case "tag":
      return {
        titleKey: "confirmDestructive.tagTitle",
        titleVars: { name: pending.name },
        bodyKey: "confirmDestructive.tagBody",
        bodyVars: { count: pending.count },
        // 确认按钮就用编辑卡上那个按钮自己的文案：用户点的是「删除标签」，
        // 弹出来还应该写「删除标签」，不能突然换成「删除」这种泛词
        confirmKey: "tag.delete",
      };
    case "tagGroup":
    default:
      // 兜底走 tagGroup：撤销代价最小的一类（组内标签都还在），
      // 即使将来又有人漏加分支，也不会出现「点了确认却什么都没说清」的框。
      return {
        titleKey: "confirmDestructive.tagGroupTitle",
        titleVars: { name: pending.name },
        bodyKey: "confirmDestructive.tagGroupBody",
        bodyVars: { count: pending.count },
        confirmKey: "tag.groupDissolve",
      };
  }
}
