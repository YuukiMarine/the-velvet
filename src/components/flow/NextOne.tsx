/** 首页「下一件」：只摆轮到的那一件任务，做完自己换下一件；不想做这件就「换一件」 */
import { useState } from 'react';
import { BigDealPanel } from '@/components/bigdeal/BigDealPanel';
import { useTick, useToday } from '@/components/home/TodayList';
import { DeadlineTag } from '@/components/todo/DeadlineTag';
import { t } from '@/i18n/core';
import { useAppStore } from '@/store';
import { goPage, runAct } from '@/flow/acts';
import { triggerNavFeedback } from '@/utils/feedback';
import { HomeSection, Plate, PlateKey } from './HomeSection';

export const NextOne = ({ className }: { className?: string }) => {
  const today = useToday(), { tick, cheer } = useTick(), names = useAppStore((s) => s.settings.attributeNames);
  const [turn, setTurn] = useState(0), [deal, setDeal] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const open = today.list.filter((x) => !x.isBigDeal && !today.at.get(x.id)!.isComplete);
  // 轮到的那件排最前（抽签抽中的优先，见 useToday），后面照原来的先后
  const queue = [...open.filter((x) => x.id === today.nextId), ...open.filter((x) => x.id !== today.nextId)];
  const now = queue[turn % Math.max(1, queue.length)], big = today.list.find((x) => x.isBigDeal), step = big?.steps?.find((s) => !s.done);
  const p = now && today.at.get(now.id)!;
  const go = () => { triggerNavFeedback(); goPage('todos'); };
  const done = async () => { if (!now || busy) return; setBusy(true); try { await tick(now); } finally { setBusy(false); } };
  const left = open.length - 1;
  return (
    <HomeSection className={className} bare title={t('flow.next')} attrs={{ 'data-home': 'next' }}
      meta={<button type="button" className="hf-more" onClick={go}>{now ? (left > 0 ? t('flow.next.more', { n: left }) : t('flow.next.last')) : t('flow.next.all')}<span aria-hidden> ›</span></button>}>
      <Plate hot key={now?.id ?? 'none'} className="hf-next" data-next={now?.id}>
        {now && p ? <>
          <p className="hf-tag"><span>{`${names[now.attribute]} +${now.points}`}</span>{p.target > 1 && <span className="tabular-nums">{p.count}/{p.target}</span>}<DeadlineTag todo={now} done={false} /></p>
          <h4 className="hf-big">{now.title}</h4>
          <div className="hf-keys">
            <PlateKey testId="next-done" disabled={busy} onTap={() => void done()}>{t('flow.next.done')}</PlateKey>
            {open.length > 1 && <PlateKey soft testId="next-skip" onTap={() => { triggerNavFeedback(); setTurn((n) => n + 1); }}>{t('flow.next.skip')}</PlateKey>}
          </div>
        </> : <>
          <p className="hf-tag"><span>{today.total ? t('flow.next.did', { n: today.total }) : t('flow.next.none')}</span></p>
          <h4 className="hf-big">{step ? step.title : today.total ? t('flow.next.rest') : t('flow.next.empty')}</h4>
          <div className="hf-keys">
            {big && step && <PlateKey onTap={() => setDeal(big.id)}>{t('flow.next.step')}</PlateKey>}
            <PlateKey soft={!!step || today.total > 0} onTap={() => runAct('todo')}>{t('flow.next.add')}</PlateKey>
          </div>
        </>}
      </Plate>
      {cheer}
      <BigDealPanel todoId={deal} onClose={() => setDeal(null)} />
    </HomeSection>
  );
};
