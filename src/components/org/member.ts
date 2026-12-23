/** 成员牌上写什么：名册的行、专辑墙、放大牌都从这里取。画法在 MemberCard.tsx */
import { liveStatus } from '@/constants/profileStatus';
import { tarotArtUrl } from '@/constants/tarotArt';
import { copyTable, copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { useCloudSocialStore } from '@/store/cloudSocial';
import type { OrgMember, OrgMinutesSnapshot, OrgView, PersonaSkill } from '@/types';
import { useTarotArtSet } from '@/ui/useTarotArtSet';
import { RESULT_LABEL, displayCodename, nextWeekKey, orgWeekKey, shiftDayKey, tarotCardOf, weekDaysOf, zonedDay } from '@/utils/orgLogic';

/** 技能是哪一种（同调、团战、成员牌背面共用） */
export const SKILL_KIND: Record<PersonaSkill['type'], string> = copyTable({ damage: '伤害', crit: '暴击', buff: '增伤', debuff: '易伤', charge: '蓄力', heal: '回复', attack_boost: '攻击增益' });
export const seatNo = (n: number) => String(n).padStart(2, '0');

/** 这个人在最新一份纪要里的称号、是不是缺席 */
export function memberHonors(minutes: OrgMinutesSnapshot | null | undefined, userId: string): { titles: string[]; absent: boolean } {
  if (!minutes) return { titles: [], absent: false };
  return { titles: minutes.titles.filter((x) => x.userId === userId).map((x) => x.title), absent: minutes.absent.some((a) => a.userId === userId) };
}

/** 背面「目标」一栏：本周 / 下周（会上刚写的）目标，以及这周 / 上周的自评 */
export function goalFacts(view: OrgView, m: OrgMember, now = new Date()) {
  const cur = orgWeekKey(now, view.org.tz);
  const goal = m.goal && m.goalWeek === cur ? { label: copyText('本周目标'), text: m.goal } : m.goal && m.goalWeek === nextWeekKey(cur) ? { label: copyText('下周目标'), text: m.goal } : null;
  const said = m.result && copyText(RESULT_LABEL[m.result]);
  const result = said && m.resultWeek === cur ? copyFill('这周自评：{0}', said) : said && m.resultWeek === shiftDayKey(cur, -7) ? copyFill('上周自评：{0}', said) : null;
  return { goal, result };
}

/** 这张牌此刻要显示的东西（按组织时区算本周） */
export function memberFacts(view: OrgView, m: OrgMember, now = new Date()) {
  return {
    codename: displayCodename(m),
    card: tarotCardOf(m.tarotId),
    leader: m.userId === view.org.leaderId,
    mine: m.id === view.me.id,
    status: liveStatus(m.card.status ?? null, now.getTime()),
    streak: m.card.streak,
    /** 总等级（老版本推的牌子没有 → undefined，不显示） */
    lv: m.card.lv,
    week: weekDaysOf(m.card, orgWeekKey(now, view.org.tz)),
    today: zonedDay(now, view.org.tz).weekday - 1,
  };
}

/**
 * 这个人的牌面：代表牌；本机选了「用头像」、或者 Ta 还没选代表牌时用头像（有头像的话）。
 * fallbackTarot：人已经不在组织里时（公告板上的旧动态），用快照里记下的代表牌。
 */
export function useMemberFace(m: Pick<OrgMember, 'userId' | 'tarotId' | 'avatarUrl'> | undefined, fallbackTarot?: string) {
  const set = useTarotArtSet(), prefAvatar = useCloudSocialStore((s) => (m ? s.orgAvatarFaces.includes(m.userId) : false));
  // 服务器上的牌 id 不认识（手改数据 / 以后加的牌）就当没选，退回头像
  const raw = m ? m.tarotId : fallbackTarot, tarotId = tarotCardOf(raw) ? raw : undefined;
  const avatar = m?.avatarUrl && (prefAvatar || !tarotId) ? m.avatarUrl : undefined;
  return { avatar: !!avatar, url: avatar ?? (tarotId ? tarotArtUrl(tarotId, set) : null), tarotId, /** 头像和代表牌都有，才有得换 */ canToggle: !!m?.avatarUrl && !!tarotId };
}
