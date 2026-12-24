/** 五项属性摆上画面要用的数，统计页和升级画面共用；三个频道的画法在 SocialP3 / SocialP4 / SocialP5 */
import type { CSSProperties, ReactNode } from 'react';
import type { AttributeId } from '@/types';

export interface StatFace {
  id: AttributeId; name: string;
  /** 几级，满级是几级 */
  lv: number; top: number;
  /** 往下一级（下一颗精通星）攒了多少，0–1；再没有下一级就是 1。别人的看不到，就不给 */
  toward?: number;
  /** 满级以后的精通星 */
  stars: number;
  /** 这一级的称号 */
  title: string;
  /** 一共记了多少点（五行条那种画法要写出来） */
  points?: number;
}
export interface SocialProps {
  five: StatFace[];
  /** 统计页：现在看的是哪一项，点一项换成它；没有 onPick 就只是一幅画 */
  who?: string; onPick?: (id: AttributeId) => void;
  /** 升级画面：刚涨上来的那一项，从几级涨的、涨之前叫什么称号 */
  up?: AttributeId; from?: number; was?: string;
}

/** 名字、级数、称号念成一句 */
export const say = (m: StatFace): string => `${m.name} Lv.${m.lv}${m.stars ? ` ★${m.stars}` : ''} ${m.title}`;

/** 一项的签：能点就是按钮，不能点就是一块牌子 */
export const Spot = ({ m, who, onPick, up, className, style, children, ...rest }: { m: StatFace; className: string; style?: CSSProperties; children: ReactNode; 'data-side'?: string } & Omit<SocialProps, 'five' | 'from' | 'was'>) => {
  const shared = { className, style, 'data-a': m.id, 'data-up': up === m.id || undefined, ...rest };
  return onPick
    ? <button type="button" aria-pressed={m.id === who} aria-label={say(m)} onClick={() => onPick(m.id)} {...shared}>{children}</button>
    : <div aria-hidden {...shared}>{children}</div>;
};
