/**
 * 逆流：今天该扣哪几项（纯函数，第 38 批 u 从 store 里拆出来）。
 *
 * 一项属性昨天、前天、大前天都没有增长 → 今天扣 1 点，每天最多一次；开启逆流不满三天不扣；已经是 0 的不扣。
 * 今天已经对着它试炼通过了 → 不扣（「顶回去了」；一场记在几项上的，几项都算）。平时扣减在每天第一次看首页时就做掉了，
 * 轮不到这一条；只有「试炼着的时候先不扣」那几次会晚到这里——刚顶住就挨一下，说不过去。
 * 今天因为试炼没走满已经扣过它了 → 也不扣：同一天同一项只挨一下（第 38 批 aa）。
 */
import type { Activity, Attribute, AttributeId } from '@/types';
import { TRIAL_ATTRS, trialAttrsOf, trialDayKey, trialOf } from '@/utils/trial';

export function attrsToDecay(i: {
  attributes: ReadonlyArray<Pick<Attribute, 'id' | 'points'>>;
  activities: ReadonlyArray<Pick<Activity, 'date' | 'category' | 'pointsAwarded' | 'trial'>>;
  enabledAt?: string;
  today: Date;
}): AttributeId[] {
  const todayKey = trialDayKey(i.today);
  if (i.enabledAt) {
    const days = Math.floor((new Date(`${todayKey}T00:00:00`).getTime() - new Date(`${i.enabledAt}T00:00:00`).getTime()) / 86400000);
    if (days < 3) return [];
  }
  const window = new Set<string>();
  for (let n = 1; n <= 3; n++) {
    const d = new Date(i.today);
    d.setDate(d.getDate() - n);
    window.add(trialDayKey(d));
  }
  const spared = new Set<AttributeId>();
  for (const a of i.activities) {
    const key = trialDayKey(a.date);
    const grew = !a.category && window.has(key);
    if (!grew && key !== todayKey) continue;
    for (const k of TRIAL_ATTRS) {
      const p = a.pointsAwarded?.[k] || 0;
      if (grew && p > 0) spared.add(k);
      if (key === todayKey && (a.category === 'countercurrent' || a.category === 'trial_fine') && p < 0) spared.add(k); // 今天扣过了
    }
    if (key === todayKey && !a.category && trialOf(a)?.passed) for (const k of trialAttrsOf(a)) spared.add(k);
  }
  return TRIAL_ATTRS.filter((k) => !spared.has(k) && (i.attributes.find((a) => a.id === k)?.points ?? 0) > 0);
}
