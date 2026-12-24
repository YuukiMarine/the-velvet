/** 公告板上的一条动态：画像、代号、什么时候、那一句、加点小签。分享之前的「大家会看到」也是它 */
import { useRef, type ReactNode } from 'react';
import type { OrgMember } from '@/types';
import { Mark } from '@/ui/Mark';
import { useLongPress } from '@/utils/useLongPress';
import { Face, useSkin } from './base/Base';
import './board.css';

/** 一条的外壳：长按 = 「⋯」；松手后浏览器补的那个 click 不能顺手把标签也点了 */
export const Shell = ({ kind, raid, mine, fresh, onMore, face, foot, children }: { kind: string; raid?: string; mine?: boolean; fresh?: boolean; onMore?: () => void; face?: ReactNode; foot?: ReactNode; children: ReactNode }) => {
  const fired = useRef(false), { pressing, bindings } = useLongPress(() => { fired.current = true; onMore?.(); }), skin = useSkin();
  const hold = onMore && {
    ...bindings, onPointerDown: (e: React.PointerEvent) => { fired.current = false; bindings.onPointerDown(e); },
    onClickCapture: (e: React.MouseEvent) => { if (fired.current) { fired.current = false; e.stopPropagation(); e.preventDefault(); } },
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); fired.current = true; onMore(); },
  };
  return (
    <li className="of" data-kind={kind} data-raid-card={raid} data-mine={mine || undefined} data-press={(onMore && pressing) || undefined} {...hold}>
      {/* 挂在卡外面：大卡自己会裁边 */}
      {fresh && <i aria-label="新的" className="of-new">{skin === 'p3' ? '!' : 'NEW'}</i>}
      <div className="of-in">
        {face && <span className="of-face">{face}</span>}
        {children}
        {onMore && <button type="button" className="of-more" aria-label="更多操作" onClick={onMore}><i /></button>}
      </div>
      {foot}
    </li>
  );
};

export const Letter = ({ m, tarotId, name, time, text, chips, ...shell }: { m?: OrgMember; tarotId?: string; name: string; time: string; text: ReactNode; chips: string[]; mine?: boolean; fresh?: boolean; onMore?: () => void; foot?: ReactNode }) => (
  <Shell kind="moment" {...shell} face={<Face m={m} tarotId={tarotId} name={name} />}>
    <header><Mark name="letter" size={17} /><b>{name}</b><time>{time}</time></header>
    <div className="of-say"><p className="of-text">{text}</p>{chips.length > 0 && <p className="of-got">{chips.map((c) => <span key={c}>{c}</span>)}</p>}</div>
  </Shell>
);
