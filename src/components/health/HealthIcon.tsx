/** 步数和各类运动的小图标（第 38 批 kk）：和 LkIcon 同一支笔（24×24、圆头），那边有的直接用 */
import type { ReactNode } from 'react';
import { LkIcon, type LkIconName } from '@/components/ledger/ui/icons';
import type { HealthHint } from '@/utils/health';

const HEAD = { fill: 'currentColor', stroke: 'none' } as const;
const OWN = {
  shoe: <><path d="M3 7.2c1.3 1.4 3.6 1.5 5 .1l1-1.1 4.6 5.2c1 1.1 2.3 1.7 3.7 1.9l1.4.2c1.4.2 2.3 1.2 2.3 2.6v1.4H3Z" /><path d="M10.6 10.2l1.7-1.3M12.6 12.4l1.7-1.4M3 14.2h9.5" /></>,
  runner: <><circle cx="15.2" cy="4.4" r="1.9" {...HEAD} /><path d="M7 9.4l3.6-2 3 1.2-2.4 4.6 3.4 2.6-.6 4.7M11.2 13.2l-1.6 3.4-4.4.4M13.6 8.6l1.8 2.8 3.3.3" /></>,
  sit: <><circle cx="12" cy="4.6" r="1.9" {...HEAD} /><path d="M12 8.4v5.2M12 9.8l-4.6 3.6M12 9.8l4.6 3.6M4.4 18.6c2.8-.2 5.2-1.8 7.6-5 2.4 3.2 4.8 4.8 7.6 5M8.2 19.6h7.6" /></>,
  ball: <><circle cx="12" cy="12" r="8.6" /><path d="M4 9c4.6 1 9.4-.8 12.2-4.6M20 15c-4.6-1-9.4.8-12.2 4.6" /></>,
  peak: <><path d="M2.6 19 9.2 7.4l3.9 6.4 2-2.8L21.4 19Z" /><path d="m7.4 10.6 1.9 1.6 1.7-1.6" /></>,
  snow: <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.6 4.6 12 7l2.4-2.4M9.6 19.4 12 17l2.4 2.4" />,
} satisfies Record<string, ReactNode>;

const BALL = ['basketball', 'football', 'badminton', 'pingpong', 'tennis', 'volleyball', 'golf'];
const pick = (k: HealthHint['kind']): keyof typeof OWN | LkIconName =>
  k === 'steps' ? 'shoe' : k === 'run' ? 'runner' : k === 'ride' ? 'bike' : k === 'swim' || k === 'row' ? 'wave'
    : k === 'yoga' || k === 'stretch' || k === 'taichi' || k === 'pilates' ? 'sit'
      : k === 'hike' || k === 'climb' ? 'peak' : k === 'ski' || k === 'skate' ? 'snow' : BALL.includes(k) ? 'ball'
        : k === 'strength' || k === 'hiit' || k === 'elliptical' || k === 'martial' ? 'dumbbell' : 'clock';

export function HealthIcon({ kind, size = 23, sw = 2 }: { kind: HealthHint['kind']; size?: number; sw?: number }) {
  const name = pick(kind);
  return name in OWN ? (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden style={{ display: 'block', fill: 'none', stroke: 'currentColor', strokeWidth: sw, strokeLinecap: 'round', strokeLinejoin: 'round' }}>{OWN[name as keyof typeof OWN]}</svg>
  ) : <LkIcon name={name as LkIconName} size={size + 1} sw={sw} />;
}
