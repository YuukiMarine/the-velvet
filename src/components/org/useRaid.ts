import { useEffect, useMemo, useState } from 'react';
import { deviceTimeZone } from '@/utils/orgLogic';
import { raidNow, raidStateOf, type RaidNow, type RaidState } from '@/utils/orgRaid';
import type { OrgRaid, OrgView } from '@/types';

/** 这一刻该看哪一场：正在打的 / 刚结束的那一场（有就带上战况），没有就只有窗口。tick 一变就重算 */
export function useRaidNow(view: OrgView | undefined, tick = 0): { now: RaidNow; raid?: OrgRaid; state?: RaidState } {
  const tz = view?.org.tz, raids = view?.raids, hits = view?.raidHits;
  return useMemo(() => {
    void tick;
    const now = raidNow(new Date(), tz ?? deviceTimeZone()), raid = now.phase !== 'before' ? raids?.find((r) => r.slot === now.slot) : undefined;
    return { now, raid, state: tz && raid ? raidStateOf(raid, hits, tz) : undefined };
  }, [tz, raids, hits, tick]);
}

/** 每分钟跳一下：跨过 18:00、07:00、周日 0 点的时候，画面自己换过来 */
export function useMinuteTick(): number {
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT((x) => x + 1), 60_000);
    return () => clearInterval(id);
  }, []);
  return t;
}
