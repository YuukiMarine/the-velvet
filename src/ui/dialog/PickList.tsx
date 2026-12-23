/**
 * 一列选项（长按菜单、动作单、弹窗里的纯列表）。行为和确认窗一样：手指按到哪条亮哪条。
 *   P3R  技能列表：黑底斜切图标 + 青字，亮的那条是白底、顶上一道粉线，光标离开时闪一下洋红
 *   P4R  队伍列表：浅黄斜条一条压一条，亮的那条翻成深色荧光字
 *   P5   人格一览：黑柱上的白标签，亮的那条是红的、两头戳到柱子外面
 */
import type { CSSProperties, ReactNode } from 'react';
import { copyText } from '@/i18n/core';
import { useUiChannel } from '@/ui/useUiChannel';
import { useChoice, type DialogOption } from './choice';
import './pick-list.css';

export interface PickItem extends DialogOption {
  icon?: ReactNode; hint?: string;
  /** 角上的数字（没看过的条数） */ count?: number;
  /** 几选一：现在就是这个 */ current?: boolean;
}

const Mark = ({ kind }: { kind: DialogOption['kind'] }) => (
  <svg aria-hidden viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="square"><path d={kind === 'cancel' ? 'M19 12H6M11 6l-6 6 6 6' : kind === 'danger' ? 'M12 5v8M12 18.500v.1' : 'M8 5l7 7-7 7'} /></svg>
);

export const PickList = ({ items, className = '' }: { items: PickItem[]; className?: string }) => {
  // 几选一的单子先亮现在这个；第一条点不了就亮下一条
  const c = useChoice(items, Math.max(0, items.some((x) => x.current) ? items.findIndex((x) => x.current) : items.findIndex((x) => !x.disabled)));
  return (
    <div className={`vl vl-${useUiChannel()} ${className}`} onKeyDown={c.onKeyDown}>
      {items.map((o, i) => (
        <button key={o.label} {...c.bind(i)} className="vl-row" style={{ '--i': i } as CSSProperties}>
          <i aria-hidden className="vl-bg" />
          <span className="vl-ic">{o.icon ?? <Mark kind={o.kind} />}</span>
          <span className="vl-t">{o.label}{o.hint && <small>{o.hint}</small>}</span>
          {!!o.count && <span className="vl-n">{o.count > 99 ? '99+' : o.count}</span>}
          {o.current && <svg className="vl-now" viewBox="0 0 16 16" role="img" aria-label={copyText('现在用的')}><path d="M1.500 8.600 5 6.300l2.200 2.900L13.200 2.500l1.800 1.700L7.500 14Z" /></svg>}
        </button>
      ))}
    </div>
  );
};
