/**
 * 聊天里的换装卡（第 51 批 b）：确认以后，这张卡就是那个单独的任务——进度、它说的话、它问的事、试穿、接着改，全在这儿。
 *
 * 两头能直接说话：卡片底下那一栏说的话直接给任务，不经过助手，助手的聊天记录里也不留。
 * 一次只做一身。又开了新的，旧卡就收成一行。
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { PackThumb } from '@/components/themepack/PackThumb';
import { changesOf } from '@/components/themepack/changes';
import { tailorProgress, useTailor, type TailorJob } from '@/tailor/state';
import { TRIAL_SECONDS, useWornPack } from '@/themepack/runtime';
import { Mark } from '@/ui/Mark';
import { useWatchAIJob } from '@/utils/aiJobs';
import type { DressDraft } from '@/utils/navigatorDress';

export interface DressSkin { card: string; cardStyle?: CSSProperties; cardBtn: string; cardBtnGhost: string; cardBtnText: string; stamp: string; stampStyle?: CSSProperties }

const task = () => import('@/tailor/job');
/** 先露最近这几句，前面的点开再看 */
const SHOW = 4;

const Lines = ({ job, rule }: { job: TailorJob; rule: string }) => {
  const [all, setAll] = useState(false), list = all ? job.lines : job.lines.slice(-SHOW), hidden = job.lines.length - list.length;
  return (
    <div className={`mt-2.5 border-t pt-2.5 ${rule}`} data-testid="dress-lines">
      {hidden > 0 && <button type="button" onClick={() => setAll(true)} className="mb-1 min-h-8 text-[12px] font-bold underline underline-offset-2 opacity-70">前面还有 {hidden} 句</button>}
      <ul className="space-y-1.5">
        {list.map((x, i) => (
          <li key={i} className={`flex gap-2 text-[13.5px] leading-snug ${x.who === 'user' ? 'font-black' : x.who === 'check' ? 'font-bold opacity-60' : 'font-bold'}`}>
            <span aria-hidden className="mt-[3px] shrink-0"><Mark name={x.who === 'user' ? 'person' : x.who === 'check' ? 'again' : 'scissors'} size={12} /></span>
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><span className="sr-only">{x.who === 'user' ? '你说：' : x.who === 'check' ? '检查：' : '它说：'}</span>{x.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export const DressCard = ({ id, draft, sk, p5, bright, onLook }: {
  id: string; draft: DressDraft; sk: DressSkin; p5: boolean; bright: boolean;
  /** 试穿时把聊天收起来，好看见界面；没留下就再打开 */
  onLook: (away: boolean) => void;
}) => {
  const job = useTailor((s) => (s.job?.id === id ? s.job : null)), ready = useTailor((s) => s.ready), pack = useWornPack();
  const [text, setText] = useState(''), box = useRef<HTMLDivElement>(null);
  useWatchAIJob('dress', !!job);
  useEffect(() => { void task().then((m) => m.hydrateTailor()); }, []);
  // 有了新动静（写好一稿、问了一句）：卡片可能在屏幕外，带进来
  const beat = job ? `${job.status}:${job.draft}` : '';
  useEffect(() => { if (beat && !beat.startsWith('writing')) box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [beat]);

  const light = bright || p5 || sk.card.includes('p4-'), rule = bright ? 'border-[#dcebfb]' : light ? 'border-black/10' : 'border-white/10';
  const shell = (children: React.ReactNode) => (
    <div ref={box} data-testid="dress-card" className={`break-words py-4 [overflow-wrap:anywhere] ${bright ? 'px-[22px]' : 'px-4'} ${p5 ? '' : 'ml-[52px]'} ${sk.card}`} style={sk.cardStyle}>{children}</div>
  );
  const head = (right: React.ReactNode) => (
    <div className="flex items-center gap-2"><Mark name="palette" size={18} /><span className="min-w-0 flex-1 truncate text-[15.4px] font-black">换装</span>{right}</div>
  );
  const quiet = (s: string) => <span className="shrink-0 text-[12px] font-bold opacity-70">{s}</span>;

  // 换过别的一身了，或者那一份已经收掉：只留一行
  if (!job) return ready ? shell(<>{head(quiet('收起来了'))}<p className="mt-1.5 text-[13.5px] font-bold leading-snug opacity-70">「{draft.text}」。做过的都在「设置 → 外观与声音 → 主题包」里。</p></>) : shell(head(quiet('')));

  const say = (s: string) => { const v = s.trim(); if (!v) return; setText(''); void task().then((m) => m.tellTailor(v)); };
  const look = () => { onLook(true); void task().then((m) => m.tryOn((kept) => { if (!kept) onLook(false); })); };
  const wearing = !!job.pack && pack?.id === job.pack.id && pack.version === job.pack.version;
  const writing = job.status === 'writing';
  return shell(
    <>
      {head(writing ? <span role="status" className="flex shrink-0 items-center gap-1.5 text-[12px] font-bold"><span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-current" />{tailorProgress(job)}</span>
        : job.draft > 0 ? <span className={sk.stamp} style={sk.stampStyle}>{wearing && job.worn === 'kept' ? '穿着' : `第 ${job.draft} 稿`}</span> : null)}

      {job.pack && !writing && (
        <div className="mt-3 flex items-center gap-3">
          <PackThumb pack={job.pack} className="h-[92px] w-[65px] shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15.4px] font-black">{job.pack.name}</p>
            <p className="mt-0.5 text-[12.5px] font-bold leading-snug opacity-70">{[job.pack.colors ? '颜色' : '', ...changesOf(job.pack).slice(1).map(([k, v]) => `${k} ${v}`)].filter(Boolean).join('、')}</p>
          </div>
        </div>
      )}

      <Lines job={job} rule={rule} />

      {job.status === 'asking' && job.ask && (
        <div className="mt-2.5 flex flex-wrap gap-2">{job.ask.options.map((o) => <button key={o} type="button" onClick={() => say(o)} className={sk.cardBtnGhost}>{o}</button>)}</div>
      )}
      {job.status === 'error' && <p role="alert" className="mt-2.5 text-[13px] font-bold leading-snug">{job.error}</p>}
      {job.status === 'ready' && job.flaws.length > 0 && (
        <div className="mt-2.5 flex items-center gap-2"><p className="min-w-0 flex-1 text-[13px] font-bold leading-snug">试穿时有 {job.flaws.length} 处字看不清。</p><button type="button" onClick={() => void task().then((m) => m.fixFlaws())} className={sk.cardBtnGhost}>让它改</button></div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 empty:hidden">
        {writing ? <button type="button" onClick={() => void task().then((m) => m.stopTailor())} className={sk.cardBtnGhost}>停下</button> : (
          <>
            {job.pack && !wearing && <button type="button" onClick={look} className={sk.cardBtn} data-testid="dress-try">试穿 {TRIAL_SECONDS} 秒</button>}
            {(job.status === 'stopped' || job.status === 'error') && job.todo.length > 0 && <button type="button" onClick={() => void task().then((m) => m.resumeTailor())} className={job.pack ? sk.cardBtnGhost : sk.cardBtn}>接着做</button>}
            {job.past.length > 0 && <button type="button" onClick={() => void task().then((m) => m.undoDraft())} className={sk.cardBtnText}>退回上一稿</button>}
          </>
        )}
      </div>

      {/* 直接跟任务说：这一句不进助手的聊天记录 */}
      <form className={`mt-3 flex items-end gap-2 border-t pt-3 ${rule}`} onSubmit={(e) => { e.preventDefault(); say(text); }}>
        <textarea
          data-plain rows={1} value={text} maxLength={300} aria-label="跟换装任务说一句"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); say(text); } }}
          placeholder={job.status === 'asking' ? '或者自己说' : '哪儿要改，直接说'}
          className={`max-h-24 min-h-10 min-w-0 flex-1 resize-none px-3 py-2 text-[15px] font-bold leading-snug outline-none placeholder:font-bold placeholder:text-current placeholder:opacity-50 focus-visible:ring-2 focus-visible:ring-current ${light ? 'bg-black/[0.07]' : 'bg-white/[0.09]'} ${p5 || bright ? '' : 'rounded-xl'}`}
        />
        <button type="submit" disabled={!text.trim()} className={sk.cardBtn}>告诉它</button>
      </form>
    </>,
  );
};
