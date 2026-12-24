/** 统计页的数：你自己一份、五项属性各一份。四个频道的画面都只从这里拿数；时间轴在 track.ts */
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { copyText, t, useCopyVersion } from '@/i18n/core';
import { toLocalDateKey, useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { ATTRIBUTE_IDS, getAttributeLevelTitle, getMasteryTitle } from '@/utils/attributeLevelTitles';
import { resolveLevelDifficulty } from '@/utils/levelDifficulty';
import { masteryOf, thresholdsOf } from '@/utils/levels';
import { computeTotalLv } from '@/utils/lvTiers';
import { calcCurrentStreak, calcMaxStreak, streakDates } from '@/utils/streak';
import { dayLabel, empty, total, type Who } from './track';

/** 一条「分子 / 分母」：成就 6 / 28、本级 36 / 60 */
export interface Gauge { label: string; now: number; max: number; ratio: number; /** 只报百分比 */ pct?: boolean }
export interface Member {
  id: Who; name: string; /** 牌子上那个词：你自己是 LEADER，属性按记下的点数排名次 */ role: string; lv: number; /** 满级是几级 */ top: number; /** 等级到了满级的几分之几（圆多大、星角多长） */ reach: number; /** 满级之后的星 */ stars: number;
  points: number; /** 离下一级（下一颗星）还差几点；到顶就没有 */ next: number | null; /** 是谁快升级了（只有「你自己」那份有） */ nextName?: string; /** 上面那个数念成一句 */ nextSay: string; /** 这一级（这颗星）走了几分之几 */ toward: number;
  gauges: [Gauge, Gauge];
  /** 中间那行大字：最强的那项 / 这一项的称号 */ lead: { tag: string; name: string; lv?: number; top?: number; text: string };
  /** 黑条上的那行：连续 7 天 / 最近一次 */ flash: { tag: string; text: string; note: string };
  /** 下面三个数 */ nums: { label: string; n: number }[];
}

export const useStatus = () => {
  const { user, activities, attributes, settings, achievements, skills } = useAppStore(useShallow((s) => ({ user: s.user, activities: s.activities, attributes: s.attributes, settings: s.settings, achievements: s.achievements, skills: s.skills })));
  const version = useCopyVersion();

  const members = useMemo<Member[]>(() => {
    const hard = resolveLevelDifficulty(settings);
    const kept = empty(), times = empty(), days = Object.fromEntries(ATTRIBUTE_IDS.map((id) => [id, new Set<string>()])) as Record<AttributeId, Set<string>>;
    const last: Partial<Record<AttributeId, { at: number; n: number }>> = {};
    for (const a of activities) {
      const key = toLocalDateKey(new Date(a.date)), at = new Date(a.date).getTime();
      for (const id of ATTRIBUTE_IDS) {
        const n = a.pointsAwarded[id] ?? 0;
        if (!n) continue;
        kept[id] += n; times[id]++; days[id].add(key);
        if (!last[id] || at >= last[id]!.at) last[id] = { at, n };
      }
    }
    const all = Math.max(1, total(kept)), ratio = (now: number, max: number) => (max > 0 ? Math.min(1, Math.max(0, now / max)) : 0);
    const five = ATTRIBUTE_IDS.map((id): Member => {
      const attr = attributes.find((x) => x.id === id), points = attr?.points ?? 0, lv = attr?.level ?? 1;
      const steps = thresholdsOf(settings, attr), top = steps.length || 5, max = lv >= top, star = max ? masteryOf(points, steps, hard) : null, stars = star?.stars ?? 0;
      const from = lv > 1 ? steps[lv - 1] ?? 0 : 0, need = max ? star?.step ?? 0 : (steps[lv] ?? 0) - from, into = max ? (star ? star.step - star.toNext : 0) : points - from;
      const recent = last[id], name = settings.attributeNames?.[id] || copyText(attr?.displayName ?? id);
      return {
        id, name, role: '', lv, top, reach: max ? 1 : (lv - 1) / Math.max(1, top - 1), stars, points, next: max ? star?.toNext ?? null : Math.max(0, need - into),
        nextSay: star ? t('dossier.next.star', { n: star.toNext }) : max ? t('stat.top') : t('dossier.next.lv', { n: Math.max(0, need - into), lv: lv + 1 }),
        toward: max && !star ? 1 : ratio(into, need),
        gauges: [
          { label: t(max ? 'stat.gauge.star' : 'stat.gauge.lv'), now: max && !star ? points : Math.max(0, into), max: max && !star ? points : need, ratio: max && !star ? 1 : ratio(into, need) },
          { label: t('stat.gauge.share'), now: kept[id], max: total(kept), ratio: ratio(kept[id], all), pct: true },
        ],
        lead: { tag: t('stat.lead.title'), name: stars > 0 ? getMasteryTitle(id, stars) : getAttributeLevelTitle(settings.attributeLevelTitles, id, lv), text: '' },
        flash: { tag: t('stat.flash.last'), text: recent ? dayLabel(recent.at) : t('stat.flash.none'), note: recent ? `${recent.n > 0 ? '+' : ''}${recent.n}` : '' },
        nums: [{ label: t('stat.num.times'), n: times[id] }, { label: t('stat.num.days'), n: days[id].size }, { label: t('stat.num.each'), n: days[id].size ? Math.round(kept[id] / days[id].size) : 0 }],
      };
    });
    const order = [...five].sort((a, b) => kept[b.id as AttributeId] - kept[a.id as AttributeId] || b.points - a.points);
    const any = total(kept) !== 0;
    five.forEach((m) => { m.role = t('stat.role.no', { n: any ? order.indexOf(m) + 1 : '–' }); });
    const sum = attributes.reduce((s, a) => s + a.points, 0), active = new Set(activities.map((a) => toLocalDateKey(new Date(a.date)))).size, dates = streakDates(activities);
    const strong = order[0], near = five.filter((m) => m.next !== null).sort((a, b) => a.next! - b.next!)[0];
    const done = achievements.filter((a) => a.unlocked).length, learnt = skills.filter((s) => s.unlocked).length, now = calcCurrentStreak(dates);
    const me: Member = {
      id: 'all', name: user?.name || t('stat.guest'), role: t('stat.role.me'), reach: 1, top: 1, lv: computeTotalLv(attributes), stars: 0, points: sum, next: near?.next ?? null, nextName: near?.name, nextSay: near ? `${near.name} · ${near.nextSay}` : t('stat.top'), toward: near?.toward ?? 1,
      gauges: [{ label: t('stat.gauge.award'), now: done, max: achievements.length, ratio: ratio(done, achievements.length) }, { label: t('stat.gauge.skill'), now: learnt, max: skills.length, ratio: ratio(learnt, skills.length) }],
      lead: any ? { tag: t('stat.lead.best'), name: strong.name, lv: strong.lv, top: strong.top, text: strong.lead.name } : { tag: t('stat.lead.best'), name: t('stat.lead.even'), text: '' },
      flash: { tag: t('stat.flash.streak'), text: t('stat.flash.days', { n: now }), note: t('stat.flash.best', { n: calcMaxStreak(dates) }) },
      nums: [{ label: t('stat.num.times'), n: activities.length }, { label: t('stat.num.days'), n: active }, { label: t('stat.num.each'), n: active ? Math.round(sum / active) : 0 }],
    };
    return [me, ...five];
    // version：换语言、换主题包时文案要重算
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.name, activities, attributes, settings, achievements, skills, version]);
  return { members, activities };
};
