/** 一串人：画像、代号、一句话、右边一个状态。达成卡、团战战报、作战的分工、会议上的点名和目标都用它 */
import type { ReactNode } from 'react';
import type { OrgMember } from '@/types';
import { Face, useSkin } from './base/Base';
import './plan.css';

export interface Mate {
  id: string; /** 还在组织里就有 */ m?: OrgMember; name: string; tarotId?: string; text?: ReactNode; tag?: ReactNode;
  /** 做完了 / 还没 / 不算了 */ state?: 'done' | 'wait' | 'off'; mine?: boolean; /** 屏蔽了的人 */ dim?: boolean; children?: ReactNode;
}
export const Team = ({ rows, label, short }: { rows: Mate[]; label: string; /** 只有名字和小字：两列 */ short?: boolean }) => (
  <ul className={`ot ot-${useSkin()}`} aria-label={label} data-short={short || undefined}>
    {rows.map((r) => (
      <li key={r.id} data-state={r.state} data-mine={r.mine || undefined} data-dim={r.dim || undefined}>
        <Face m={r.m} tarotId={r.tarotId} name={r.name} />
        <p><b>{r.name}</b>{r.text && <span>{r.text}</span>}</p>
        {r.tag && <em>{r.tag}</em>}
        {r.children && <div>{r.children}</div>}
      </li>
    ))}
  </ul>
);
