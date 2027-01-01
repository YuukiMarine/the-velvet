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

export interface MenuFormProps {
  entries: MenuEntry[];
  selected: string;
  /** 手指每按下一次加一：再按已经选中的那一行，高亮也重新展开一遍 */
  beat: number;
  profile: MenuProfile;
  /** 按压手势挂在整列上：竖着划是滚动，原地按是选中，松手进入 */
  gesture: {
    onPointerDown: (e: PointerEvent) => void; onPointerMove: (e: PointerEvent) => void; onPointerUp: () => void; onPointerCancel: () => void;
  };
  /** 键盘激活（指针那条路由 gesture 管） */
  onKey: (entry: MenuEntry) => void;
  /** 动效开着 */
  live: boolean;
  /** 用户自己铺了壁纸：整屏的底让出一层，从后面透出来 */
  under?: boolean;
}
