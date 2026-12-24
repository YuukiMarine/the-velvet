import { useCallback, useEffect, useMemo, useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { db } from '@/db';
import { useAppStore, toLocalDateKey } from '@/store';
import { TAROT_BY_ID } from '@/constants/tarot';
import type { DailyDivination } from '@/types';
import { LightboxFor } from '@/components/records/LightboxFor';
import { dealSteps, pointsOf, weekday } from '@/components/records/kinds';
import { RecordBoard, RecordRow } from '@/components/records/RecordRow';
import { QuestCap, QuestList } from '@/components/todo/QuestRow';
import { copyText } from '@/i18n/core';
import { MiniTag, SheetActions } from '@/ui/dialog/parts';
import { loadActivityImageIndex } from '@/utils/activityImages';
import { computeOnThisDay, type OnThisDayView } from '@/utils/onThisDay';
import { copyFill } from '@/i18n/source';
import { recordTextOf } from '@/utils/recordText';

/**
 * 「当年今日」（第 6 轮）：今日仪式轮播里那张卡（home/Rituals）点开后的整天回看抽屉。
 *
 * 那天的每一条记录（时间 / 内容 / 加点 / 配图）、那天抽的牌、那时连续几天，末尾一键去记录页看那一天。
 */

/** 首页用：满一年且去年今日有记录才返回；按「今天」这个日期键缓存 */
export function useOnThisDay(): OnThisDayView | null {
  const activities = useAppStore((s) => s.activities);
  const todayKey = toLocalDateKey();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => computeOnThisDay(activities), [activities, todayKey]);
}

/** 卡片副标题：「记了 3 条 · 跑了 5 公里…」 */
export function onThisDaySub(view: OnThisDayView): string {
  const first = (view.items[0] ? recordTextOf(view.items[0]) : '').replace(/\s+/g, ' ').trim();
  const head = first.length > 18 ? `${first.slice(0, 18)}…` : first;
  return copyFill('记了 {0} 条 · {1}', view.total, head);
}

export const OnThisDaySheet = ({ view, isOpen, onClose }: { view: OnThisDayView; isOpen: boolean; onClose: () => void }) => {
  const activities = useAppStore((s) => s.activities);
  const setCurrentPage = useAppStore((s) => s.setCurrentPage);
  const setActivitiesJumpDate = useAppStore((s) => s.setActivitiesJumpDate);
  const [tarot, setTarot] = useState<DailyDivination | null>(null);
  const [light, setLight] = useState<{ id: string; index: number } | null>(null);
  const closeLight = useCallback(() => setLight(null), []);

  // 那天的全部记录（抽屉不止 3 条）
  const all = useMemo(() => {
    const ids = new Set(view.items.map((a) => a.id));
    const rest = activities.filter((a) => !ids.has(a.id) && toLocalDateKey(new Date(a.date)) === view.key && !a.backfilled && !a.category);
    return [...view.items, ...rest].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [activities, view]);

  useEffect(() => {
    if (!isOpen) return;
    void loadActivityImageIndex();
    let alive = true;
    db.dailyDivinations.where('date').equals(view.key).first()
      .then((row) => { if (alive) setTarot(row ?? null); })
      .catch(() => { if (alive) setTarot(null); });
    return () => { alive = false; };
  }, [isOpen, view.key]);

  const card = tarot ? TAROT_BY_ID[tarot.cardId] : null;
  const goRecords = () => {
    setActivitiesJumpDate(view.key);
    onClose();
    setCurrentPage('activities');
  };

  const pts = all.reduce((n, a) => n + pointsOf(a), 0);
  return (
    <>
      <SheetModal
        isOpen={isOpen} onClose={onClose} title="一年前的今天" maxHeightClass="max-h-[80vh]"
        footer={<SheetActions ok="去记录页看这一天" onOk={goRecords} />}
      >
        {(view.streakThen > 0 || card) && (
          <p className="mb-3 flex flex-wrap gap-2">
            {view.streakThen > 0 && <MiniTag hot>那时连续 {view.streakThen} 天</MiniTag>}
            {card && <MiniTag>抽到 {copyText(card.name)} · {tarot?.orientation === 'reversed' ? '逆位' : '正位'}</MiniTag>}
          </p>
        )}
        <RecordBoard>
          <QuestList ghost={String(view.date.getDate())}>
            <QuestCap>{[view.key.replace(/-/g, '/'), weekday(view.date), pts > 0 && `+${pts}`].filter(Boolean).join(' · ')}</QuestCap>
            {all.map((a, i) => <RecordRow key={a.id} a={a} i={i} stepsOf={(deal) => dealSteps(activities, deal)} onImage={(index) => setLight({ id: a.id, index })} />)}
          </QuestList>
        </RecordBoard>
        <p className="mt-4 text-[13px] font-medium opacity-80">从第一条记录起已经过了 {view.daysSince} 天。</p>
      </SheetModal>
      {light && <LightboxFor id={light.id} index={light.index} onIndex={(index) => setLight((l) => l && { ...l, index })} onClose={closeLight} />}
    </>
  );
};
