/**
 * 今日塔罗：洗牌 → 三张里挑一张 → 翻开 → 解读。全程在同一张牌桌上（Table.tsx），流程在 useDailyDraw.ts。
 * 解读没到之前，法阵在牌背后一条线一条线地长（用户口径：不能让人干等）；第一个字到了就换成正文。
 */
import { useEffect, type ReactNode } from 'react';
import { arcanaWord, BondPlate } from '@/components/cooperation/wall/BondStage';
import { LkGroup } from '@/components/ledger/ui/parts';
import { TalkDots } from '@/components/talk/Talk';
import { TAROT_BY_ID } from '@/constants/tarot';
import { copyFill } from '@/i18n/source';
import { useAppStore } from '@/store';
import { AltButton, FormError } from '@/ui/dialog/parts';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { cardTitle, facing, fortuneOf } from './names';
import { Meaning, NoKey, Prose } from './Reading';
import { CardTable, pose, type TableCard } from './Table';
import { ThinkingCircle } from './ThinkingCircle';
import { useDailyDraw, type Drawn } from './useDailyDraw';
import { useUnit } from './useUnit';

/** 洗牌放两趟，和 astro.css 的 ar-mix-* 对得上 */
const MIX_MS = 1460;

export function DailyDraw({ children }: { /** 抽完以后接在解读下面的（七日连星） */ children?: ReactNode }) {
  const d = useDailyDraw(), channel = useUiChannel(), bold = useBoldness(), u = useUnit(), names = useAppStore((s) => s.settings.attributeNames);
  const { phase, today, ready } = d;
  useEffect(() => {
    if (phase !== 'mix') return;
    const t = setTimeout(ready, bold ? MIX_MS : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, bold]);

  if (phase === 'init') return <div className="h-[70vh]" />;
  const drawn: Drawn | null = today && TAROT_BY_ID[today.cardId] ? { card: TAROT_BY_ID[today.cardId], orientation: today.orientation } : null, done = phase === 'done';
  if (done && !drawn) return null;
  // 刚抽完：桌上还是那三张，挑中的留在原地；隔了一阵再进来：只有那一张
  const kept = done ? d.cards.findIndex((c) => c.card.id === today!.cardId) : -1, seats = done && kept < 0 ? [drawn!] : d.cards, at = done ? Math.max(0, kept) : d.picked;
  const cards: TableCard[] = seats.map((seat, i) => ({
    id: seat.card.id, seat, up: i === at,
    pose: phase === 'mix' ? pose.pile(i) : at === null ? pose.three(channel, i) : i === at ? pose.one(channel, done ? 0.86 : 1) : pose.away(channel, i),
    state: at === null ? undefined : i === at ? 'on' : 'gone',
  }));
  const hit = at === null ? null : seats[at], fortune = done ? fortuneOf(today!) : null;
  const waiting = phase === 'read' && !d.text;

  return (
    <>
      <div className="ar-top">
        <CardTable
          cards={cards} height={done ? 258 : at === null ? 310 : 298} turn={at === null ? 0 : done || phase === 'read' || phase === 'error' ? 2 : 1} mixing={phase === 'mix'}
          onTap={phase === 'mix' ? ready : phase === 'pick' ? d.pick : undefined} label={(i) => copyFill('第 {0} 张牌，背面朝上', i + 1)}
          ring={waiting && <ThinkingCircle progress={d.progress} size={Math.round(284 * u)} color="currentColor" label={d.thinking ? '解读者正在思索' : '正在解读星象'} showPercent={false} bare variant={channel === 'p5' ? 'pentagram' : 'spokes'} />}
          slip={fortune && <strong className="ar-slip" aria-label={`总体运势：${fortune}`}>{Array.from(fortune).map((ch, i) => <span key={i}>{ch}</span>)}</strong>}
        />
        {phase === 'mix' && <BondPlate id="mix" word="SHUFFLE" title="正在洗牌…" facts={[<>今日的星象正在汇聚</>]} text={<>等不及的话，点一下牌堆。</>} />}
        {phase === 'pick' && <BondPlate id="pick" word="ARCANA" title="挑一张牌" badge={<><small>Draw</small><b>1</b></>} facts={[<>从三张牌中选择一张</>]} text={<>每日仅一次，慎重选择</>} />}
        {phase === 'flip' && <BondPlate id="flip" word="ARCANA" title="揭示命运" text={<>正位 / 逆位皆有意义，不代表运势好坏</>} />}
        {hit && !done && phase !== 'flip' && (
          <BondPlate
            id={hit.card.id} word={arcanaWord(hit.card.nameEn)} title={cardTitle(hit)} facts={[hit.card.roman, facing(hit.orientation)]}
            badge={waiting ? <><small>解读</small><b>{Math.round(d.progress * 100)}%</b></> : undefined}
            text={phase === 'error' ? <>解读遇到了阻碍。可以重试，或者直接用牌面说明</> : !waiting ? <>解读者正在落笔</> : d.thinking ? <>离开这页也不会中断</> : <>结合您近期的处境</>}
          />
        )}
        {done && (
          <BondPlate
            id={`done-${today!.id}`} word={arcanaWord(hit!.card.nameEn)} title={cardTitle(hit!)} facts={[hit!.card.roman, facing(hit!.orientation), today!.source === 'offline' && <>离线</>]}
            badge={<><small>{names[today!.effect.attribute]}</small><b>×{today!.effect.multiplier}</b></>} text={today!.advice}
          />
        )}
      </div>

      <div className="ar-read lk">
        {d.noKey && (phase === 'mix' || phase === 'pick') && <NoKey>还没填 AI Key，这次会用牌面自带的说明。想按你的近况解读，去「设置 → AI 服务」填一个。</NoKey>}
        {!done && d.text && (phase === 'read' || phase === 'error') && <LkGroup name={<>今日运势</>} note={phase === 'read' ? <TalkDots /> : <>写到一半</>}><Prose text={d.text} /></LkGroup>}
        {phase === 'error' && (
          <>
            {d.error && <FormError>{d.error}</FormError>}
            <div className="ar-acts">
              {d.canGoOn && <button type="button" className="bg-primary text-white" onClick={d.goOn}>接着写</button>}
              <button type="button" className={d.canGoOn ? 'vf-alt' : 'bg-primary text-white'} onClick={d.retry}>{d.canGoOn ? '重新解读' : '重试 AI 解读'}</button>
              <AltButton onClick={d.offline}>使用离线兜底</AltButton>
            </div>
          </>
        )}
        {done && (
          <>
            <LkGroup name={<>今日运势</>}><Prose text={today!.narration} /></LkGroup>
            <LkGroup i={1} name={<>本牌含义</>} note={cardTitle(hit!)}><Meaning card={hit!.card} orientation={hit!.orientation} /></LkGroup>
            {children}
            <p className="ar-bye">每日一抽，明日再会。</p>
          </>
        )}
      </div>
    </>
  );
}
