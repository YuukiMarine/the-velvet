/**
 * 一条记录是怎么来的：手记的、做完任务的、击破逆影的……每种一个小图、一个短名、一个全名。
 * 一条可以占好几种（做完任务顺便升了级），排在最前面的那种决定行首画什么。
 */
import { t, dateLang } from '@/i18n/core';
import type { Activity, AttributeId } from '@/types';
import { trialOf } from '@/utils/trial';

export type RecordKind = 'achievement' | 'skill' | 'level' | 'shadow' | 'bond' | 'week' | 'card' | 'deal' | 'trial' | 'todo';

export const recordKindsOf = (a: Activity): RecordKind[] => {
  const out: RecordKind[] = [], add = (ok: unknown, k: RecordKind) => { if (ok) out.push(k); };
  add(a.category === 'achievement_unlock' || a.description.includes('成就解锁'), 'achievement');
  add(a.category === 'skill_unlock' || a.description.includes('技能解锁'), 'skill');
  add(a.levelUps?.length, 'level');
  add(a.category === 'shadow_defeat' || a.method === 'battle', 'shadow');
  add(a.category === 'confidant', 'bond');
  add(a.category === 'weekly_goal', 'week');
  add(a.category === 'calling_card_clear', 'card');
  add(a.category === 'bigdeal_clear' && a.bigDealId, 'deal');
  add(trialOf(a), 'trial');
  add(a.method === 'todo', 'todo');
  return out;
};

/** App 自己写的那几种：解锁、升级、逆流、战斗、周目标……用户没动笔，列表里只占一行小字。写着用户自己的话的（任务、小步、大事、愿望、宣告、同伴）不算 */
const AUTO = new Set<Activity['category']>(['achievement_unlock', 'skill_unlock', 'level_up', 'countercurrent', 'trial_fine', 'shadow_defeat', 'weekly_goal', 'terminal_clear', 'return', 'starter']);
export const isAutoRecord = (a: Activity): boolean =>
  AUTO.has(a.category) || a.method === 'battle' || (!a.category && /^(成就解锁|技能解锁)[:：]/.test(a.description));

/** 「重要」不只看手动打的星：升级、解锁成就和技能也算。月历上的标记和筛选用同一把尺子 */
export const isKeyRecord = (a: Activity): boolean =>
  !!a.important || !!a.levelUps?.length || a.description.includes('成就解锁') || a.description.includes('技能解锁');

export const pointsOf = (a: Activity): number => Object.values(a.pointsAwarded).reduce((s, v) => s + v, 0);

/** 一件大事走过的每一步，早的在前 */
export const dealSteps = (all: Activity[], deal: string): Activity[] =>
  all.filter((a) => a.category === 'bigdeal_step' && a.bigDealId === deal).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

/** 周几按语言各算一次：toLocaleDateString 一次约 0.05ms，几百天攒起来搜索时会卡手 */
const weekNames = new Map<string, string[]>();
export const weekday = (d: Date): string => {
  const lang = dateLang();
  let names = weekNames.get(lang);
  if (!names) weekNames.set(lang, names = Array.from({ length: 7 }, (_, i) => new Date(2023, 0, 1 + i).toLocaleDateString(lang, { weekday: 'short' })));
  return names[d.getDay()];
};

/** 加了点的那几项，多的在前 */
export const gainsOf = (a: Activity): [AttributeId, number][] =>
  (Object.entries(a.pointsAwarded) as [AttributeId, number][]).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]);

export const kindName = (k: RecordKind): string => t(`record.kind.${k}`);
/** 行首那一小格里放得下的两三个字 */
export const kindShort = (k: RecordKind): string => t(`record.short.${k}`);

const PATHS: Record<RecordKind | 'note', string> = {
  achievement: 'M4 1h8v2h3v2.500c0 2-1.300 3.500-3.300 3.900A4.600 4.600 0 0 1 9 11.500V13h2.500v2h-7v-2H7v-1.500a4.600 4.600 0 0 1-2.700-2.100C2.300 9 1 7.500 1 5.500V3h3Zm0 4H2.800c0 1.300.4 2.200 1.300 2.500A9 9 0 0 1 4 6Zm8 0v1c0 .5 0 1-.1 1.500.9-.3 1.300-1.200 1.300-2.500Z',
  skill: 'M8 0l1.700 4.500L14 2l-2.200 4.300L16 8l-4.200 1.700L14 14l-4.300-2.500L8 16l-1.700-4.500L2 14l2.200-4.300L0 8l4.200-1.700L2 2l4.300 2.500Z',
  level: 'M8 .5 15 7.400l-2.200 2.200L8 4.900 3.200 9.600 1 7.400ZM8 6.800l7 6.900-2.200 2.200L8 11.200l-4.800 4.700L1 13.700Z',
  shadow: 'M0 4.300c2.800-1.200 5.200-1.400 8-.5 2.800-.9 5.200-.7 8 .5-.2 4.200-1.900 7.200-4.600 7.200-1.600 0-2.500-1-3.400-2.500-.9 1.500-1.800 2.500-3.400 2.500C1.900 11.500.2 8.500 0 4.300Zm2.600 1.900c.6 1.900 1.900 2.600 4 1.900C5.900 6.500 4.600 5.900 2.600 6.200Zm10.800 0c-2-.3-3.300.3-4 1.900 2.100.7 3.400 0 4-1.900Z',
  bond: 'M8 14.800C3 11 .4 8.300.4 5.200.4 2.900 2.100 1.400 4.200 1.400c1.600 0 2.900.8 3.800 2.300.9-1.500 2.200-2.300 3.800-2.300 2.100 0 3.800 1.500 3.800 3.800 0 3.100-2.600 5.800-7.600 9.600Z',
  week: 'M2 0h2.200v16H2ZM5.200 1.600c3.200-1.300 5 1.200 9.800-.2l-2.500 3.700L15 8.600c-4.800 1.400-6.600-1.100-9.800.2Z',
  card: 'M.8 3.600 13.900.8l1.300 11.600L2.100 15.200Zm7.200.6-1 2.500-2.700.3 2.100 1.700-.5 2.600L8 9.900l2.400 1.200-.7-2.500 1.900-2-2.600-.2Z',
  deal: 'M3.600 1.500h8.800L16 6l-8 9.500L0 6Zm.9 3.700L8 11.900l3.500-6.700Z',
  trial: 'M2.800 0h10.400v2.300c0 2.500-1.800 4-3.300 5.700 1.500 1.700 3.300 3.200 3.300 5.700V16H2.800v-2.300C2.800 11.200 4.600 9.700 6.100 8 4.600 6.300 2.800 4.800 2.800 2.300Zm2.400 2.200c.2 1.500 1.500 2.500 2.800 3.900 1.300-1.400 2.600-2.400 2.800-3.900Z',
  todo: 'M1.500 8.600 5 6.300l2.200 2.900L13.200 2.500l1.800 1.700L7.500 14Z',
  note: 'M11.400 0 16 4.600 5.300 15.200 0 16l.8-5.300Zm0 2.900L9.900 4.400l1.700 1.700 1.500-1.500Z',
};

/** 行首的小图；note 是手记的、没加点的 */
export const RecordGlyph = ({ kind }: { kind: RecordKind | 'note' }) => (
  <svg className="qr-mark-icon" viewBox="0 0 16 16" fill="currentColor" fillRule="evenodd" aria-hidden><path d={PATHS[kind]} /></svg>
);
