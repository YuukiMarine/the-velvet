/**
 * 一条占卜的详情：铭牌、所问、解读、每张牌本来的意思、追问、归档和删除。牌阵在 LongReadingFlow 的牌桌上，这里不再画一遍。
 * 归档、到期、追问都从 store 取最新的：点「归档」以后，手里那份 reading 还是旧的，按钮和标签要立刻跟着变（用户上报过）。
 */
import { useState, type Dispatch, type SetStateAction } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { BondPlate } from '@/components/cooperation/wall/BondStage';
import { LkGroup } from '@/components/ledger/ui/parts';
import { TalkDots } from '@/components/talk/Talk';
import { PERIOD_LABELS, TAROT_BY_ID, spreadPositionsFor } from '@/constants/tarot';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { toLocalDateKey, useAppStore } from '@/store';
import type { LongReading } from '@/types';
import { AltButton, DangerButton, Field, FormError } from '@/ui/dialog/parts';
import { useUiChannel } from '@/ui/useUiChannel';
import { cardTitle, dayOf, facing } from './names';
import { CardNote, Meaning, Prose } from './Reading';
import { CardTable, pose } from './Table';
import { ThinkingCircle } from './ThinkingCircle';
import { useFollowUp } from './useLongReading';
import { useUnit } from './useUnit';

const useLive = (reading: LongReading) => useAppStore((s) => s.longReadings.find((r) => r.id === reading.id)) ?? reading;
const md = (at: string | Date) => { const d = dayOf(at); return copyFill('{0}月{1}日', d.getMonth() + 1, d.getDate()); };

export const DetailPlate = ({ reading }: { reading: LongReading }) => {
  const live = useLive(reading), late = live.expiresAt < toLocalDateKey();
  const left = Math.max(0, Math.ceil((new Date(live.expiresAt).getTime() - Date.now()) / 86400_000));
  return (
    <BondPlate
      id={reading.id} word="READING" title={copyText(PERIOD_LABELS[reading.period].label)} facts={[md(reading.createdAt), live.archived ? <>已归档</> : late ? <>已到期</> : <>活跃</>]}
      badge={live.archived || late ? undefined : <><small>剩余天数</small><b>{left}</b></>} text={late ? <>{md(live.expiresAt)}已经到期。</> : <>有效到{md(live.expiresAt)}。</>}
    />
  );
};

/** 追问：再抽一张牌。抽牌和主占卜一样在牌桌上，只是矮一截 */
const FollowUp = ({ f }: { f: ReturnType<typeof useFollowUp> }) => {
  const channel = useUiChannel(), u = useUnit(), waiting = f.phase === 'read' && !f.text && !f.error;
  return (
    <>
      <LkGroup name={<>追问</>} note={<>仅一次</>}>
        <div className="ar-in ar-ask">
          {f.phase === 'form' ? (
            <>
              <Field label="再深入问什么？" hint={`${f.question.length} / 200`}><textarea value={f.question} rows={3} maxLength={200} className="w-full px-3 py-2" placeholder="想对先前的解读再深入问什么？" onChange={(e) => f.setQuestion(e.target.value.slice(0, 200))} /></Field>
              <div className="ar-acts"><AltButton onClick={f.close}>收起</AltButton><button type="button" className="bg-primary text-white" disabled={!f.question.trim()} onClick={f.draw}>抽一张牌</button></div>
            </>
          ) : <p className="ar-you">{f.question}</p>}
          {f.phase === 'pick' && <p>从三张中选一张。</p>}
          {waiting && <p>{f.thinking ? '正在思索' : '正在回应'} · {Math.round(f.progress * 100)}%</p>}
        </div>
      </LkGroup>
      {f.phase !== 'form' && (
        <div className="ar-top">
          <CardTable
            height={212} onTap={f.phase === 'pick' ? f.pick : undefined} label={(i) => copyFill('第 {0} 张牌，背面朝上', i + 1)} turn={f.picked === null ? 0 : 1}
            cards={f.seats.map((seat, i) => ({
              id: `f${i}`, seat, up: i === f.picked, state: f.picked === null ? undefined : i === f.picked ? 'on' : 'gone',
              pose: f.picked === null ? pose.three(channel, i, 0.86) : i === f.picked ? pose.one(channel, 0.7) : pose.away(channel, i),
            }))}
            ring={waiting && <ThinkingCircle bare variant={channel === 'p5' ? 'pentagram' : 'hexagram'} progress={f.progress} size={Math.round(206 * u)} color="currentColor" label={f.thinking ? '正在思索' : '正在回应'} />}
          />
        </div>
      )}
      {f.text && <LkGroup name={<>回应</>} note={f.busy ? <TalkDots /> : <>写到一半</>}><Prose text={f.text} /></LkGroup>}
      {f.error && (
        <>
          <FormError>{f.error}</FormError>
          <div className="ar-acts">
            {f.canGoOn && <button type="button" className="bg-primary text-white" data-testid="follow-continue" onClick={f.goOn}>接着写</button>}
            {f.canRetry && <button type="button" className="bg-primary text-white" data-testid="follow-retry" onClick={f.retry}>重试</button>}
            {f.canKeep && <AltButton data-testid="follow-accept" onClick={f.keep}>就用这些</AltButton>}
          </div>
        </>
      )}
    </>
  );
};

export function DetailBody({ reading, setReading, opened, promptUser, onBack }: { reading: LongReading; setReading: Dispatch<SetStateAction<LongReading | null>>; /** 从档案里点开的 */ opened: boolean; promptUser?: string; onBack: () => void }) {
  const live = useLive(reading), f = useFollowUp(reading, setReading, opened, promptUser), places = spreadPositionsFor(reading.period, reading.picked.length).map((x) => copyText(x));
  const archive = useAppStore((s) => s.archiveLongReading), remove = useAppStore((s) => s.deleteLongReading), [asking, setAsking] = useState(false);
  const rows = [
    ...live.picked.map((p, i) => ({ key: `m${i}`, pos: places[i] ?? '', card: TAROT_BY_ID[p.cardId], orientation: p.orientation })),
    ...(live.followUps ?? []).map((x, i) => ({ key: `f${i}`, pos: copyText('追问'), card: TAROT_BY_ID[x.cardId], orientation: x.orientation })),
  ].filter((x) => x.card);
  return (
    <>
      <LkGroup name={<>所问</>}><div className="ar-in"><p>{reading.question}</p></div></LkGroup>
      <LkGroup i={1} name={<>解读</>}><Prose text={reading.content} /></LkGroup>
      {/* 解读者手记（live.memo）不外显：只作为之后解读的「上次问到哪」喂回去（用户口径：内化掉） */}
      <LkGroup i={2} name={<>牌面含义</>} note={places.join(' · ')}>
        {rows.map((x) => <Meaning key={x.key} card={x.card} orientation={x.orientation} head={<><b>{copyText(x.card.name)}</b><i>{x.pos}</i><span>{facing(x.orientation)}</span></>} />)}
      </LkGroup>
      {/* 存下的追问从 store 取：写完的那一刻就在这里，原地接上面板 */}
      {(live.followUps ?? []).map((x) => (
        <div key={x.id} data-testid="follow-up-entry">
          <LkGroup name={<>追问</>} note={md(x.createdAt)}>
            {TAROT_BY_ID[x.cardId] ? <CardNote card={TAROT_BY_ID[x.cardId]} orientation={x.orientation}><p className="ar-head"><b>{cardTitle({ card: TAROT_BY_ID[x.cardId], orientation: x.orientation })}</b></p><p className="ar-you">{x.question}</p></CardNote> : <div className="ar-in"><p className="ar-you">{x.question}</p></div>}
            <Prose text={x.content} />
          </LkGroup>
        </div>
      ))}
      {f.open && <FollowUp f={f} />}
      <div className="ar-acts">
        {f.can && <button type="button" className="bg-primary text-white" data-wide="" onClick={f.ask}>追问（1/1）</button>}
        <AltButton onClick={() => void archive(reading.id, !live.archived)}>{live.archived ? '取消归档' : '归档'}</AltButton>
        <AltButton onClick={onBack}>回到档案</AltButton>
      </div>
      <DangerButton onClick={() => setAsking(true)}>删除这条占卜</DangerButton>
      <ConfirmDialog isOpen={asking} tone="danger" title="删除这条占卜？" description="问题、牌阵、解读和追问都会一起删掉，找不回来。" confirmText="删除" onConfirm={() => { setAsking(false); void remove(reading.id); onBack(); }} onCancel={() => setAsking(false)} />
    </>
  );
}
