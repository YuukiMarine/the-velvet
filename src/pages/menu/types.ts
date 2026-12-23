/** 三套频道的主菜单共用的一份数据：入口有哪些、现在选中谁、按下去怎么走，全在 Menu.tsx 里算好，这里只管画 */
import type { PointerEvent, ReactNode, Ref } from 'react';

export interface MenuEntry {
  key: string;
  /** 大字（拉丁） */
  word: string;
  /** 入口名 */
  name: string;
  /** 选中时右下角那句 */
  note: string;
  /** 数字角标 / 红点 */
  badge?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
  onPress: () => void;
}

export interface MenuProfile { name: string; avatar?: string; lv: number; points: number; goal: number | null; status: ReactNode; hard: { ink: string; text: string } | null; onPress: () => void }

/** 还没有存档时的标题画面（components/WelcomeModal）：同一套分镜，个人栏换成 App 的名字，只剩两行 */
export interface MenuCover { title: string; latin: string; lead: ReactNode }

export interface MenuFormProps {
  entries: MenuEntry[];
  selected: string;
  /** 菜单页给 profile，标题画面给 cover，二选一 */
  profile?: MenuProfile;
  cover?: MenuCover;
  /** 按压手势挂在整列上：竖着划是滚动，原地按是选中，松手进入 */
  gesture: {
    onPointerDown: (e: PointerEvent) => void; onPointerMove: (e: PointerEvent) => void; onPointerUp: () => void; onPointerCancel: () => void;
  };
  /** 键盘激活（指针那条路由 gesture 管）；标题画面没有手势，点击也走这里 */
  onKey: (entry: MenuEntry) => void;
  /** 动效开着 */
  live: boolean;
}
