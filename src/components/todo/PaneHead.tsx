/**
 * 「行动」页的小节头：目标（右边两个标签）、今日任务（和愿望来回切）、已归档。四个频道各一种画法，字和数字由外面给。
 */
import type { ReactNode } from 'react';
import { P3R, BigSlantTitle } from '@/components/p3r/kit';
import { P5Chip, P5Wedge } from '@/components/p5r/kit';
import { PaneSwapMark } from '@/components/wish/PaneSwapMark';
import { P4CountPill, P4SectionTitle } from '@/ui/p4Kit';
import { useShellChannel } from '@/ui/useUiChannel';
import './pane.css';

const TONE = { p3: P3R.blue, p4: 'var(--p4-orange, #f9a11b)', p5: 'var(--p5-red-lit, #d40010)', neutral: 'var(--color-primary)' };

export const PaneHead = ({ title, count, side, onSwap, swapLabel, open, onFold }: {
  title: string; count?: string; /** 右边不放数字、放别的（两个标签） */ side?: ReactNode;
  /** 点标题换到另一面 */ onSwap?: () => void; swapLabel?: string;
  /** 整行是一颗按钮，点了把下面那块收起来 / 展开 */ open?: boolean; onFold?: () => void;
}) => {
  const channel = useShellChannel(), tone = TONE[channel];
  // 一行放不下就换到下一行靠右，标题自己不断开
  const tail = side && <span className="ml-auto">{side}</span>;
  const mark = onFold ? <i aria-hidden className="pt-fold" style={{ color: tone }} /> : onSwap && <PaneSwapMark tone={tone} />;
  const wrap = (body: ReactNode, className: string) => onSwap
    ? <button type="button" onClick={onSwap} aria-label={swapLabel} className={`text-left ${className}`}>{body}</button>
    : <div className={className}>{body}</div>;
  const row = (body: ReactNode, className: string) => onFold
    ? <button type="button" onClick={onFold} aria-expanded={open} className={`pt-head w-full text-left ${className}`}>{body}</button>
    : <div className={className}>{body}</div>;

  if (channel === 'p5') {
    return row(
      <>
        {wrap(<P5Wedge tone="ink" rot={-1.4}>{title}{mark}</P5Wedge>, 'block')}
        {tail ?? <span data-fab-shy><P5Chip tone="red" rot={1.6}>{count}</P5Chip></span>}
      </>, `relative z-10 mb-2.5 flex items-center justify-between pl-1 pr-2 ${side ? 'flex-wrap gap-y-1.5 whitespace-nowrap' : ''}`);
  }
  if (channel === 'p4') {
    const head = <P4SectionTitle meta={tail ?? <span data-fab-shy><P4CountPill>{count}</P4CountPill></span>} className={`px-1 pb-2 ${side ? 'flex-wrap gap-y-1.5 whitespace-nowrap' : ''}`}>{title}{mark}</P4SectionTitle>;
    return onFold ? row(head, 'block') : wrap(head, 'block w-full');
  }
  if (channel === 'p3') {
    const big = <BigSlantTitle title={title} titleSuffix={mark} count={side ? undefined : <span data-fab-shy>{count}</span>} className={side ? '' : 'mb-3'} />;
    return side ? <div className="mb-3 flex flex-wrap items-end justify-between gap-x-3 gap-y-1.5 whitespace-nowrap">{big}{tail}</div> : onFold ? row(big, 'block') : wrap(big, 'block w-full');
  }
  return row(
    <>
      {wrap(<><h3 className="font-bold text-gray-900 dark:text-white">{title}</h3>{mark}</>, 'flex items-center gap-1.5')}
      {tail ?? <span data-fab-shy className="rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-500 dark:bg-gray-800 dark:text-gray-400">{count}</span>}
    </>, `flex items-center justify-between px-5 pb-3 pt-4 ${side ? 'flex-wrap gap-x-2 gap-y-1.5 whitespace-nowrap' : ''}`);
};

/** 小节头右边的两三个标签 */
export const PaneTabs = <T extends string>({ items, value, onPick, label }: { items: { id: T; label: string }[]; value: T; onPick: (id: T) => void; label: string }) => {
  const channel = useShellChannel();
  return (
    <span className={`pt pt-${channel === 'neutral' ? 'p0' : channel}`} role="tablist" aria-label={label}>
      {items.map((x) => <button key={x.id} type="button" role="tab" aria-selected={x.id === value} onClick={() => onPick(x.id)}><b>{x.label}</b></button>)}
    </span>
  );
};
