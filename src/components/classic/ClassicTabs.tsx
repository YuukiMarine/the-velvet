/**
 * 朴素界面 + 蓝：上一版那几页的页头——斜体大标题，背后一行很淡的英文，下面一条斜切的标签条（选中的蓝底白字，右下一颗洋红）。
 * 只有给了 big 的页面用；行动、羁绊那两页上一版本来就是并排的大词，照旧。
 */
import { GhostWords, P3PageHeader, P3R, slantClip } from '@/components/p3r/kit';
import type { ButtonHTMLAttributes } from 'react';

export interface BigHead { title: string; ghost?: string }

export const ClassicTabs = <X extends { id: string; label: string }>({ big, items, value, tab, label, onBack, className = '' }: {
  big: BigHead; items: X[]; value: string; tab: (x: X) => ButtonHTMLAttributes<HTMLButtonElement>; label: string; onBack?: () => void; className?: string;
}) => (
  <div className={`relative ${className}`}>
    {big.ghost && <GhostWords words={[big.ghost]} className="right-[2px] top-[8px] text-[60px]" />}
    <P3PageHeader ticks title={big.title} onBack={onBack} className="relative pt-1" />
    <div role="tablist" aria-label={label} className="relative mt-4 flex items-stretch">
      {items.map((x, i) => {
        const on = x.id === value;
        return (
          <button
            key={x.id} {...tab(x)} className="relative min-w-0 flex-1 px-4 py-[11px] text-center text-[19px] font-black leading-tight tracking-wide focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--p3r-magenta,#f0417f)]"
            style={{ clipPath: slantClip(14), background: on ? P3R.blue : P3R.panel, color: on ? P3R.on : P3R.ink, marginLeft: i ? -8 : 0, zIndex: on ? 2 : 1 }}
          >
            {x.label}
            {on && <span aria-hidden className="absolute bottom-0 right-4 h-[9px] w-[22px]" style={{ background: P3R.magenta, clipPath: 'polygon(30% 0, 100% 0, 70% 100%, 0 100%)' }} />}
          </button>
        );
      })}
    </div>
  </div>
);
