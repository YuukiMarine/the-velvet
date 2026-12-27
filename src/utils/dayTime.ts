/** 一天分成几段：首页的日期牌和问候语共用（以前三套首页各抄一份） */
import { useEffect, useState } from 'react';
import { isInShadowTime } from '@/constants';
import { useAppStore } from '@/store';
import { usePageLive } from '@/ui/pageLive';

export type DaySlot = 'dawn' | 'morning' | 'noon' | 'afternoon' | 'dusk' | 'evening' | 'night';

export const daySlotOf = (hour: number): DaySlot =>
  hour < 5 ? 'night' : hour < 9 ? 'dawn' : hour < 12 ? 'morning' : hour < 14 ? 'noon' : hour < 17 ? 'afternoon' : hour < 19 ? 'dusk' : hour < 22 ? 'evening' : 'night';

/** 现在几点：跟着整分钟走，从后台回来、从别的页回来马上对一次（计时器在后台会停，页收起来也停） */
export const useNow = (): Date => {
  const [now, setNow] = useState(() => new Date()), live = usePageLive();
  useEffect(() => {
    if (!live) return;
    let timer = 0;
    const tick = () => {
      window.clearTimeout(timer);
      // 还是同一分钟就不换，免得整页跟着重画
      setNow((was) => (Math.floor(was.getTime() / 60_000) === Math.floor(Date.now() / 60_000) ? was : new Date()));
      timer = window.setTimeout(tick, 60_050 - (Date.now() % 60_000));
    };
    tick();
    const back = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', back);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', back); };
  }, [live]);
  return now;
};

/** 影时间开着没有（默认周五六日 20:00–7:00，设置里能改）。战斗关掉时没有影时间 */
export const useShadowTime = (): boolean => {
  const days = useAppStore((s) => s.settings.battleShadowTimeDays);
  const start = useAppStore((s) => s.settings.battleShadowTimeStart);
  const end = useAppStore((s) => s.settings.battleShadowTimeEnd);
  const on = useAppStore((s) => s.settings.battleEnabled !== false);
  useNow();
  return on && isInShadowTime(days ?? [5, 6, 0], start ?? 20, end ?? 7);
};
