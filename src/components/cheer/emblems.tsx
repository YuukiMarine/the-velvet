import { markOf } from '@/ui/Mark';
import { MARKS } from '@/ui/marks';

export type EmblemKind = 'trophy' | 'bolt' | 'flag' | 'moon' | 'star' | 'check';
/** 解锁画面里那张牌上的图案。只画形状，颜色跟着字走。pin 是这枚成就自己的图形，有就画它 */
export const Emblem = ({ kind, pin, className = 'ch-em' }: { kind: EmblemKind; pin?: string; className?: string }) => {
  const own = pin ? markOf(pin) : null;
  if (!own) return <Shape kind={kind} className={className} />;
  const [fill, line, width = 2] = MARKS[own] as readonly [string, string?, number?];
  return (
    <svg aria-hidden viewBox="-1 -1 26 26" className={className} fill="currentColor" fillRule="evenodd">
      {fill && <path d={fill} />}{line && <path d={line} fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
};
const Shape = ({ kind, className }: { kind: EmblemKind; className: string }) => (
  <svg aria-hidden viewBox="0 0 64 64" className={className} fill="currentColor">
    {kind === 'trophy' && <path d="M18 8h28v5h11v8c0 9-6 15-14 16a16 16 0 0 1-8 6v7h9v7H20v-7h9v-7a16 16 0 0 1-8-6C13 36 7 30 7 21v-8h11V8Zm0 11h-5v2c0 5 2 8 6 9-1-3-1-7-1-11Zm28 0c0 4 0 8-1 11 4-1 6-4 6-9v-2h-5Z" />}
    {kind === 'bolt' && <path d="M37 4 13 35h13l-5 25 30-35H36L43 4Z" />}
    {kind === 'flag' && <path d="M13 6h6v4c8-4 14 3 21 0 5-2 9-2 13-1v26c-6-1-10 1-14 2-7 2-12-4-20 0v21h-6V6Z" />}
    {kind === 'star' && <path d="m32 5 8 18 20 2-15 13 5 20-18-11-18 11 5-20L4 25l20-2Z" />}
    {kind === 'check' && <path d="m7 33 10-9 11 12L48 10l10 8-28 38Z" />}
    {kind === 'moon' && <path d="M42 8a25 25 0 1 0 14 34A21 21 0 0 1 42 8Zm4 12 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" />}
  </svg>
);
