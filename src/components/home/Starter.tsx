/**
 * 首页的「上手四件事」（第 48 批 c）：摆在「今日任务」那一格，长得就是任务——点一条带着走一遍，做成了自己打勾。
 * 标题旁边能收起来；四件都成了整节不见，换回普通的今日任务。做没做成、给什么在 utils/starter。
 */
import type { ReactNode } from 'react';
import { P5Chip, P5Wedge } from '@/components/p5r/kit';
import { SectionMark } from '@/components/p3r/kit';
import { P4CountPill, P4SectionTitle } from '@/ui/p4Kit';
import { QuestList, QuestRow } from '@/components/todo/QuestRow';
import { Mark } from '@/ui/Mark';
import { copyText } from '@/i18n/core';
import { useAppStore } from '@/store';
import { useClassic, useUiChannel } from '@/ui/useUiChannel';
import { closeStarter, STARTER, starterUp, startStarter } from '@/utils/starter';
import './starter.css';

export const useStarter = () => useAppStore((s) => (starterUp(s) ? s.settings.starter! : null));

export const StarterSection = ({ st, className = '' }: { st: NonNullable<ReturnType<typeof useStarter>>; className?: string }) => {
  const channel = useUiChannel(), classic = useClassic(), names = useAppStore((s) => s.settings.attributeNames);
  const total = st.items.length, done = st.items.filter((id) => st.done.includes(id)).length, next = st.items.find((id) => !st.done.includes(id)), title = '上手四件事';
  const fold = <button type="button" className="sta-fold" data-ch={channel} aria-label="收起上手四件事" onClick={() => { void closeStarter(); }}><span>收起</span><Mark name="cross" size={11} /></button>;
  const count = <span className="tabular-nums">{done}/{total}</span>, side = (face: ReactNode) => <span className="sta-side">{face}{fold}</span>;
  const head = channel === 'p3' ? <SectionMark tri title={title} meta={side(<b className="sta-n" data-classic={classic || undefined}>{count}</b>)} />
    : channel === 'p4' ? <P4SectionTitle className="px-1 pb-2.5" meta={side(<P4CountPill>{count}</P4CountPill>)}>{title}</P4SectionTitle>
      : channel === 'p5' ? <div className="flex items-center justify-between px-1"><P5Wedge tone="ink">{title}</P5Wedge>{side(<P5Chip tone="ink" rot={1.5}>{count}</P5Chip>)}</div>
        : <div className="flex items-center justify-between px-5 pb-3 pt-5"><h3 className="font-extrabold text-gray-900 dark:text-white">{title}</h3>{side(<b className="sta-n">{count}</b>)}</div>;
  return (
    <section aria-label={title} data-starter={`${done}/${total}`} className={`${channel === 'neutral' ? 'relative overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900' : 'relative'} ${className}`}>
      {head}
      <div className={channel === 'p3' ? (classic ? 'cl-board mt-3' : 'mt-2.5') : channel === 'p5' ? 'mt-1.5' : channel === 'neutral' ? 'px-3 pb-3' : ''}>
        <QuestList own={!classic} ratio={done / total} slots={total}>
          {st.items.map((id, i) => {
            const it = STARTER[id], ok = st.done.includes(id);
            return (
              <QuestRow
                key={id} i={i} attr={it.attr} name={names[it.attr]} points={1} title={copyText(it.title)} state={ok ? 'done' : id === next ? 'next' : 'open'}
                count={ok ? 1 : 0} target={1} notes={[copyText(it.note)]} testId={`starter-${id}`} onTap={() => startStarter(id)}
              />
            );
          })}
        </QuestList>
      </div>
    </section>
  );
};
