/** 一封信的几个零件（第 38 批 dd）：头上那行数、正文、正在写、问过的几句、接着问的输入框 */
import { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { ThinkingCircle } from '@/components/astrology/ThinkingCircle';
import { LkHint, cx } from '@/components/ledger/ui/parts';
import { LkIcon } from '@/components/ledger/ui/icons';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { renderMarkdown } from '@/utils/markdown';
import { followUpsOf } from '@/utils/summaryAI';
import { type AskLetter, askAboutLetter, askGate, useSummaryAsk } from '@/utils/summaryAsk';
import type { SummaryJob } from '@/utils/summaryJobs';
import { topAttributeOf } from '@/utils/summaryPeriods';
import { useThinkProgress } from '@/utils/thinkProgress';

export const signed = (n: number): string => (n >= 0 ? `+${n}` : `${n}`);

/** 头上那一行：几条、几点、什么最多 */
export function Strip({ count, points, attrs, top, tag, writing }: {
  count: number; points: number; attrs?: Record<string, number>; top?: AttributeId | null; tag?: string; writing?: boolean;
}) {
  const names = useAppStore(s => s.settings.attributeNames), best = top !== undefined ? top : topAttributeOf(attrs);
  return (
    <div className={cx('sm-strip', writing && 'writing')}>
      <span><b className="lk-num">{count}</b> 条</span>
      <span><b className="lk-num">{signed(points)}</b> 点</span>
      {best && <span>{names[best]}最多</span>}
      {tag && <span className="sm-tag lk-s">{tag}</span>}
    </div>
  );
}

const toHtml = (text: string): string => DOMPurify.sanitize(renderMarkdown(text));

/** 信的正文；writing = 末尾一个光标 */
export function LetterText({ text, writing, className }: { text: string; writing?: boolean; className?: string }) {
  const html = useMemo(() => toHtml(text), [text]);
  return <div className={cx('sm-letter md-body', writing && 'writing', className)} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** 皮肤的主色，给画阵的那块用（它只认十六进制） */
function useInk(): string {
  const ch = useUiChannel(), theme = useAppStore(s => s.user?.theme), dark = useAppStore(s => !!s.settings.darkMode);
  return useMemo(() => {
    if (ch === 'p5') return '#c00008';
    if (ch === 'p4') return dark ? '#ffd900' : '#131313';
    const css = getComputedStyle(document.documentElement), hex = (v: string) => { const x = css.getPropertyValue(v).trim(); return /^#[0-9a-f]{6}$/i.test(x) ? x : null; };
    return (ch === 'p3' ? hex('--p3r-blue') : hex('--color-primary')) ?? '#1b57ff';
  // theme / dark：变量换了要重读
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ch, theme, dark]);
}

/** 还没落笔：阵图跟着估出来的进度长 */
export function Waiting({ job }: { job: SummaryJob }) {
  const ink = useInk(), progress = useThinkProgress(job.tracker, job.status === 'thinking');
  return (
    <div className="sm-wait">
      <ThinkingCircle progress={progress} size={132} color={ink} variant="spokes" textColor="var(--lk-sub)"
        label={job.status === 'preparing' ? '在翻这一期的记录' : job.req?.deliberate ? '想得久一点，会更贴' : '在想怎么写'} showPercent={job.status === 'thinking'} />
      <p className="lk-fine">关掉也没关系，它会接着写，回来就能看。</p>
    </div>
  );
}

/** 问过的几句，和正在答的那句 */
export function Rounds({ letter }: { letter: AskLetter }) {
  const live = useSummaryAsk(s => (s.id === letter.id ? s : null)), end = useRef<HTMLDivElement>(null), busy = !!live?.busy;
  /** 刚才还看得见末尾：答的时候跟着往下走，问的那句到顶了就停住，让人从头读；人自己往回翻了也不追 */
  const inView = useRef(false), text = live?.a, error = live?.error;
  useEffect(() => { if (busy) inView.current = true; }, [busy]);
  useEffect(() => {
    const it = end.current, box = it?.closest('[data-sheet-body]');
    if (!(busy || error) || !it || !box || !inView.current) return;
    const b = box.getBoundingClientRect(), r = it.getBoundingClientRect(), hidden = r.bottom + 14 - b.bottom, room = r.top - 12 - b.top;
    if (hidden > 0) box.scrollTop += Math.min(hidden, Math.max(0, room));
    const onScroll = () => { inView.current = it.getBoundingClientRect().bottom < box.getBoundingClientRect().bottom + 60; };
    box.addEventListener('scroll', onScroll, { passive: true });
    return () => box.removeEventListener('scroll', onScroll);
  }, [busy, text, error]);
  const rounds = followUpsOf(letter);
  if (!rounds.length && !live) return null;
  return (
    <div className="sm-rounds">
      {rounds.map((f, i) => (
        <div key={i} className="one">
          <p className="q lk-s">{f.question}</p>
          <LetterText text={f.answer} className="a" />
        </div>
      ))}
      {live && (
        <div className="one" ref={end}>
          {live.busy && <p className="q lk-s">{live.q}</p>}
          {live.busy && (live.a ? <LetterText text={live.a} writing className="a" /> : <p className="dots" aria-label="在想怎么回"><i /><i /><i /></p>)}
          {live.error && <LkHint tone="bad" role="alert">没问成：{live.error}</LkHint>}
        </div>
      )}
    </div>
  );
}

/** 接着问一句；不能问就说为什么 */
export function AskBar({ letter, writer, question }: { letter: AskLetter; writer: string; question?: string }) {
  const settings = useAppStore(s => s.settings), gate = useMemo(() => askGate(letter, settings), [letter, settings]);
  const live = useSummaryAsk(s => s), mine = live.id === letter.id, box = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  // 上一句没问成：字还给他，改改就能再发
  useEffect(() => { if (mine && live.error) setText(t => t || live.q); }, [mine, live.error, live.q]);
  if (!gate.ok) return <p className="sm-why lk-fine">{gate.why}</p>;
  const first = !followUpsOf(letter).length, answering = first && !!question?.trim() && !live.busy;
  const send = () => { if (text.trim() && !live.busy) { const t = text; setText(''); void askAboutLetter(letter, t); } };
  return (
    <div className="sm-ask">
      {answering && <button type="button" className="ask" onClick={() => box.current?.focus()}><b>{[...writer].length <= 6 ? writer : 'TA'}问你</b><span className="lk-cut">{question}</span></button>}
      <div className="lk-field lk-s">
        <input ref={box} data-plain value={text} disabled={live.busy} maxLength={500} enterKeyHint="send" aria-label="接着问一句"
          placeholder={live.busy ? (mine ? '在回你…' : '另一封那边还没答完') : answering ? '回答它，或者问点别的' : first ? '接着问一句' : `还能问 ${gate.left} 次`}
          onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        <button type="button" className="send lk-press" aria-label="问出去" disabled={live.busy || !text.trim()} onClick={send}><LkIcon name="arrow" size={20} sw={2.4} /></button>
      </div>
    </div>
  );
}
