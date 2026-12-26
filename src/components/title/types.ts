import type { ReactNode } from 'react';

/** 标题画面上的一行 */
export interface TitleEntry { key: string; /** 大字（拉丁） */ word: string; /** 中文名 */ name: string; /** 选中时那句说明 */ note: string; onPress: () => void; testId?: string }

/** 四张标题画面（蓝 / 黄 / 红 / 自定义）吃同一份数据，只管画 */
export interface TitleProps {
  entries: TitleEntry[];
  /** 选中第几行 */
  at: number;
  title: string; latin: string;
  /** 欢迎的那两句 */
  hello: ReactNode; lead: ReactNode;
  /** 动效开着 */
  live: boolean;
}
