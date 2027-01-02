/** 自己拼的小卡片：文字、数字、进度条、按钮、现成的几行（写法见 themepack/contract 的 PackCard） */
import { Fragment } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useTick, useToday } from '@/components/home/TodayList';
import { t } from '@/i18n/core';
import { actOpen, goPage, runAct } from '@/flow/acts';
import { fillFacts, rowsOf, useFacts } from '@/flow/facts';
import { useAppStore } from '@/store';
import type { CardList, CardRow, PackCard } from '@/themepack/contract';
import { triggerNavFeedback } from '@/utils/feedback';
import { HomeSection, Plate, PlateKey } from './HomeSection';

/** 现成的几行：今天没做的（点一下就勾上）、最近记的（点一下去看） */
const Lines = ({ list, n }: { list: CardList; n: number }) => {
  const today = useToday(), { tick, cheer } = useTick(), activities = useAppStore((s) => s.activities);
  if (list === 'records') {
    const rows = activities.filter((a) => a.method === 'local' && !a.category).slice().sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, n);
    return <ul className="hf-list">{rows.length ? rows.map((a) => <li key={a.id}><button type="button" onClick={() => goPage('activities')}><i aria-hidden /><span>{a.description}</span></button></li>) : <li className="hf-none">{t('flow.list.records.none')}</li>}</ul>;
  }
  const rows = today.list.filter((x) => !x.isBigDeal && !today.at.get(x.id)!.isComplete).slice(0, n);
  return <><ul className="hf-list">{rows.length ? rows.map((x) => <li key={x.id}><button type="button" aria-label={`${t('flow.next.done')}：${x.title}`} onClick={() => void tick(x)}><i aria-hidden data-box /><span>{x.title}</span></button></li>) : <li className="hf-none">{t('flow.list.todos.none')}</li>}</ul>{cheer}</>;
};

/** 挨着的几个数字并排放，一行最多三个 */
const grouped = (rows: readonly CardRow[]): Array<CardRow | { nums: Array<Extract<CardRow, { num: unknown }>> }> => {
  const out: Array<CardRow | { nums: Array<Extract<CardRow, { num: unknown }>> }> = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if ('num' in r) { if (last && 'nums' in last && last.nums.length < 3) last.nums.push(r); else out.push({ nums: [r] }); } else out.push(r);
  }
  return out;
};

/** 卡面：设置里的预览也用它 */
export const CardFace = ({ card, dead = false }: { card: PackCard; /** 只看不点 */ dead?: boolean }) => {
  const fact = useFacts(), settings = useAppStore((s) => s.settings);
  const row = (r: ReturnType<typeof grouped>[number]): ReactNode => {
    if ('nums' in r) return <dl className="hf-nums" style={{ '--n': r.nums.length } as CSSProperties}>{r.nums.map((x, i) => <div key={i}><dd>{fact(x.num).text}{x.unit && <small>{x.unit}</small>}</dd>{x.label && <dt>{x.label}</dt>}</div>)}</dl>;
    if ('text' in r) { const line = fillFacts(r.text, fact); return line && <p className="hf-text">{line}</p>; }
    if ('bar' in r) {
      const a = fact(r.bar), b = typeof r.of === 'number' ? { n: r.of, text: r.of.toLocaleString('en-US') } : fact(r.of), share = b.n > 0 ? Math.min(1, Math.max(0, a.n / b.n)) : 0;
      return <div className="hf-bar" role="img" aria-label={`${r.label ?? ''} ${a.text}/${b.text}`}><p><span>{r.label}</span><b className="tabular-nums">{a.text}<i>/</i>{b.text}</b></p><u><i style={{ transform: `scaleX(${share})` }} /></u></div>;
    }
    if ('buttons' in r) {
      const keys = r.buttons.filter((b) => actOpen(b.do, settings));
      return keys.length ? <div className="hf-keys" data-n={keys.length}>{keys.map((b, i) => <PlateKey key={i} soft={i > 0} onTap={() => { if (dead) return; triggerNavFeedback(); runAct(b.do); }}>{b.label}</PlateKey>)}</div> : null;
    }
    return 'list' in r ? <Lines list={r.list} n={r.n ?? 3} /> : null;
  };
  return <>{grouped(rowsOf(card, settings.ledgerEnabled !== false)).map((r, i) => <Fragment key={i}>{row(r)}</Fragment>)}</>;
};

export const FlowCard = ({ card, className }: { card: PackCard; className?: string }) => {
  const ledger = useAppStore((s) => s.settings.ledgerEnabled !== false), settings = useAppStore((s) => s.settings);
  if (!rowsOf(card, ledger).length) return null;
  const tap = card.tap && actOpen(card.tap, settings) ? card.tap : undefined;
  const face = <Plate className="hf-card"><CardFace card={card} /></Plate>;
  const meta = tap && <button type="button" className="hf-more" onClick={() => { triggerNavFeedback(); runAct(tap); }}>{t('flow.card.open')}<span aria-hidden> ›</span></button>;
  return card.title ? <HomeSection className={className} bare title={card.title} meta={meta} attrs={{ 'data-home': `card.${card.id}` }}>{face}</HomeSection>
    : <section className={className} data-home={`card.${card.id}`}>{face}{meta && <p className="hf-tail">{meta}</p>}</section>;
};
