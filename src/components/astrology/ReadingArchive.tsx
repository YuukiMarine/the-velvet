/** 占卜档案：活跃的（最多两条）在前，归档和到期的在后。每行第一张牌打头 */
import { LkGroup } from '@/components/ledger/ui/parts';
import { MAJOR_ARCANA, PERIOD_LABELS, TAROT_BY_ID } from '@/constants/tarot';
import { copyText } from '@/i18n/core';
import { toLocalDateKey, useAppStore } from '@/store';
import type { LongReading } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { dayOf } from './names';
import { CardTable, pose } from './Table';
import { TarotCardSVG } from './TarotCardSVG';
import { LONG_CAP } from './useLongReading';
import { useUnit } from './useUnit';

const Row = ({ r, live, onOpen }: { r: LongReading; live: boolean; onOpen: (r: LongReading) => void }) => {
  const u = useUnit(), first = r.picked[0], card = first && TAROT_BY_ID[first.cardId], at = dayOf(r.createdAt), more = r.followUps?.length ?? 0;
  const left = Math.max(0, Math.ceil((new Date(r.expiresAt).getTime() - Date.now()) / 86400_000));
  return (
    <button type="button" className="lk-li ar-file" data-off={live ? undefined : ''} onClick={() => onOpen(r)}>
      <span className="ar-mini">{card && <TarotCardSVG card={card} orientation={first.orientation} width={Math.round(38 * u)} staticCard showOrientationTag={false} />}</span>
      <span className="mid">
        <span className="t1">{r.question}</span>
        <span className="t2">{copyText(PERIOD_LABELS[r.period].label)} · {at.getMonth() + 1}月{at.getDate()}日{more > 0 && <> · {more} 条追问</>}</span>
      </span>
      {live ? <span className="ar-left"><small>还剩</small><b className="lk-tn">{left}</b><small>天</small></span> : <span className="ar-left"><small>{r.archived ? '已归档' : '已到期'}</small></span>}
    </button>
  );
};

export function ReadingArchive({ onOpen, onNew }: { onOpen: (reading: LongReading) => void; /** 一条都没有时，去占卜那一页 */ onNew: () => void }) {
  const list = useAppStore((s) => s.longReadings), channel = useUiChannel(), today = toLocalDateKey();
  const live = list.filter((r) => !r.archived && r.expiresAt >= today), rest = list.filter((r) => r.archived || r.expiresAt < today);
  if (!list.length) return (
    <>
      <div className="ar-top" data-low=""><CardTable height={196} cards={[0, 1, 2].map((i) => ({ id: `e${i}`, seat: { card: MAJOR_ARCANA[i], orientation: 'upright' as const }, pose: pose.three(channel, i, 0.86) }))} /></div>
      <div className="ar-read lk">
        <LkGroup name={<>尚未有中长期占卜记录</>}><div className="ar-in"><p>发起一次占卜后，此处会保留全部档案。</p></div></LkGroup>
        <button type="button" className="ar-go bg-primary text-white" onClick={onNew}>去占卜一次</button>
      </div>
    </>
  );
  return (
    <div className="ar-read ar-files lk">
      {live.length > 0 && <LkGroup name={<>活跃</>} note={`${live.length} / ${LONG_CAP}`}>{live.map((r) => <Row key={r.id} r={r} live onOpen={onOpen} />)}</LkGroup>}
      {rest.length > 0 && <LkGroup i={1} name={<>归档</>} note={<>{rest.length} 条</>}>{rest.map((r) => <Row key={r.id} r={r} live={false} onOpen={onOpen} />)}</LkGroup>}
    </div>
  );
}
