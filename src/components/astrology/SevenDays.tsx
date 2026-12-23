/**
 * 七日连星：抽完今天的牌才出现（用户口径）。七天一格一格排，抽到哪天，底下的星线就连到哪天；连满七颗可以窥探一次命运。
 * 仪式本身在 FateGlimpse.tsx —— 那是「房间之外」，不套频道皮。
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence } from 'motion/react';
import { LkGroup } from '@/components/ledger/ui/parts';
import { SheetModal } from '@/components/SheetModal';
import { TAROT_BY_ID } from '@/constants/tarot';
import { copyTable, copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { toLocalDateKey, useAppStore } from '@/store';
import type { DailyDivination, FateGlimpse } from '@/types';
import { AltButton } from '@/ui/dialog/parts';
import { Mark } from '@/ui/Mark';
import { useUiChannel } from '@/ui/useUiChannel';
import { consumeAIJobFocus, useAIJobFocus } from '@/utils/aiJobs';
import { FateRitual, type FateWindowState } from './FateGlimpse';
import { cardTitle, dayOf, fortuneOf } from './names';
import { CardNote, Prose } from './Reading';
import { TarotCardSVG } from './TarotCardSVG';
import { useUnit } from './useUnit';

const WEEK = copyTable(['周日', '周一', '周二', '周三', '周四', '周五', '周六']);
const weekday = (at: Date) => copyText(WEEK[at.getDay()]);
type Day = FateWindowState['days'][number];
const EMPTY: Day[] = Array.from({ length: 7 }, () => ({ date: '', drawn: null }));

/** 一天：抽过的是那张牌（点开看当天的解读），没抽的空着一格 */
const Slot = ({ day, i, now, linked, onOpen }: { day: Day; i: number; now: boolean; /** 前一天也抽了：线从那颗连过来 */ linked: boolean; onOpen: (d: DailyDivination) => void }) => {
  const u = useUnit(), at = day.date ? dayOf(day.date) : null, card = day.drawn && TAROT_BY_ID[day.drawn.cardId];
  const when = at && (now ? copyText('今日') : weekday(at));
  const props = { className: 'ar-slot', 'data-on': card ? '' : undefined, 'data-now': now ? '' : undefined, 'data-link': card && linked ? '' : undefined, style: { '--i': i } as CSSProperties };
  const face = (
    <>
      <span className="ar-mini">{card && day.drawn ? <TarotCardSVG card={card} orientation={day.drawn.orientation} width={Math.round(41 * u)} staticCard showOrientationTag={false} /> : <Mark name="gleam" size={13} />}</span>
      <i aria-hidden />
      <b>{at?.getDate() ?? '·'}</b><small>{when}</small>
    </>
  );
  return card && day.drawn ? <button type="button" {...props} aria-label={copyFill('{0}月{1}日的塔罗：{2}', at!.getMonth() + 1, at!.getDate(), cardTitle({ card, orientation: day.drawn.orientation }))} onClick={() => onOpen(day.drawn!)}>{face}</button> : <span {...props}>{face}</span>;
};

/** 当天的牌、运势、建议、解读全文 */
const DaySheet = ({ d, onClose }: { d: DailyDivination | null; onClose: () => void }) => {
  const channel = useUiChannel(), names = useAppStore((s) => s.settings.attributeNames), card = d && TAROT_BY_ID[d.cardId], at = d && dayOf(d.date), skin = channel === 'neutral' ? 'p0' : channel;
  return (
    <SheetModal isOpen={!!card} onClose={onClose} title={at ? copyFill('{0}月{1}日 · {2}', at.getMonth() + 1, at.getDate(), weekday(at)) : undefined}>
      {d && card && (
        <div className={`ar-sheet lk ar-${skin} bw-${skin}`}>
          <CardNote card={card} orientation={d.orientation}>
            <p className="ar-head"><b>{cardTitle({ card, orientation: d.orientation })}</b></p>
            <p className="ar-keys"><b>{fortuneOf(d)}</b><b>{names[d.effect.attribute]} ×{d.effect.multiplier}</b></p>
            {d.advice && <p>{d.advice}</p>}
          </CardNote>
          {d.narration && <Prose text={d.narration} />}
        </div>
      )}
    </SheetModal>
  );
};

export function SevenDays() {
  const { fateGlimpses, dailyDivination, getFateWindow, getActiveFateBuff } = useAppStore((s) => s);
  const [win, setWin] = useState<FateWindowState | null>(null), [day, setDay] = useState<DailyDivination | null>(null);
  const [ritual, setRitual] = useState<null | { mode: 'new' } | { mode: 'review'; glimpse: FateGlimpse }>(null);
  // 关一次换一个号：淡出还没播完又点开，要的是新的一场，不是把正在退场的那场拉回来
  const round = useRef(0);
  const today = toLocalDateKey(), drawnToday = dailyDivination?.date === today;

  // 从顶部横幅、通知点「窥探命运写好了」进来：直接把仪式拉起来（任务在 tarotJobs 里，仪式只是接上它）
  const jobFocus = useAIJobFocus((s) => s.request);
  useEffect(() => { if (drawnToday && consumeAIJobFocus(['fate'])) setRitual({ mode: 'new' }); }, [jobFocus, drawnToday]);
  // 今天的牌抽完、或者又存了一次窥探，都重新数一遍
  useEffect(() => {
    if (!drawnToday) return;
    let alive = true;
    void getFateWindow().then((w) => { if (alive) setWin(w); });
    return () => { alive = false; };
  }, [drawnToday, dailyDivination?.id, fateGlimpses.length, getFateWindow]);
  if (!drawnToday) return null;

  const buff = getActiveFateBuff(), days = win?.days ?? EMPTY, n = days.filter((d) => d.drawn).length;
  const left = buff ? Math.max(1, Math.round((Date.parse(buff.buffEnd) - Date.parse(today)) / 86400_000) + 1) : 0;
  return (
    <>
      <LkGroup i={2} name={<>七日连星</>} note={`${n} / 7`} sums={buff ? <>祝福生效中 · 余 {left} 天</> : undefined}>
        <div className="ar-in ar-week">
          <div className="ar-days">{days.map((d, i) => <Slot key={d.date || i} day={d} i={i} now={d.date === today} linked={!!days[i - 1]?.drawn} onOpen={setDay} />)}</div>
          {buff ? (
            <p>命运的祝福生效中：战场伤害 +10%，每日首次记录 +1 点。七日计数已重新开始。</p>
          ) : !win?.eligible && <p>连续七日抽取每日塔罗，七星连缀之时，可窥探一次命运。</p>}
          {buff ? <AltButton onClick={() => setRitual({ mode: 'review', glimpse: buff })}>查看解读</AltButton>
            : win?.eligible ? <button type="button" className="ar-fate bg-primary text-white" onClick={() => setRitual({ mode: 'new' })}><Mark name="gleam" size={17} />窥探命运<Mark name="gleam" size={17} /></button>
              : win?.lastGlimpse && <AltButton onClick={() => setRitual({ mode: 'review', glimpse: win.lastGlimpse! })}>回顾上次</AltButton>}
        </div>
      </LkGroup>
      <DaySheet d={day} onClose={() => setDay(null)} />
      <AnimatePresence>
        {ritual && win && <FateRitual key={round.current} mode={ritual.mode} window={win} glimpse={ritual.mode === 'review' ? ritual.glimpse : null} onClose={() => { round.current += 1; setRitual(null); }} />}
      </AnimatePresence>
    </>
  );
}
