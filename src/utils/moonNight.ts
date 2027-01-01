/**
 * 月历上的月亮管什么（12-31 作者：这些圆该意有所指）。月亮在这里不是装饰：
 *   满月        逆影战场塔顶换成满月心魔（打败伪神以后才有）、组织的满月团战开三晚
 *   满月、新月  18:00 起，羁绊之影来找 COOP 的两个人
 *   上弦、下弦  没有事，是数日子用的：离下一次满月 / 新月还有几天
 * 只说跟这个人有关的：没有组织就不提团战。规则以 store 的 moonCheckOnEntry、utils/orgRaid、services/coopShadows 为准。
 */
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { moonMarkOf, type MoonMark } from './moonPhase';

// @copy
const NAME: Record<MoonMark, string> = { new: '新月', first: '上弦月', full: '满月', last: '下弦月' };
// @copy
const SHORT: Record<MoonMark, string> = { new: '新月', first: '上弦', full: '满月', last: '下弦' };
export const moonName = (k: MoonMark, short = false): string => copyText((short ? SHORT : NAME)[k]);

/** 从这天往后数，几天以后是下一次 want（最多看 32 天） */
const daysTo = ({ y, m, d }: Day, want: MoonMark): number => { for (let i = 1; i < 33; i++) { const x = new Date(y, m, d + i); if (moonMarkOf(x.getFullYear(), x.getMonth(), x.getDate()) === want) return i; } return 0; };

interface Day { y: number; /** 从 0 起 */ m: number; d: number }
/** 跟这个人有关的：打败过伪神、在组织里、有结成的 COOP */
export interface MoonTies { battle: boolean; org: boolean; coop: boolean }
/** 月相日那一晚会发生什么，一件一行 */
export const moonSay = (k: MoonMark, day: Day, ties: MoonTies): string[] => {
  if (k === 'first') return [copyFill('离满月还有 {0} 天', daysTo(day, 'full'))];
  if (k === 'last') return [copyFill('离新月还有 {0} 天', daysTo(day, 'new'))];
  const out: string[] = [];
  if (k === 'full' && ties.battle) out.push(copyText('逆影战场：塔顶换成满月心魔'));
  if (k === 'full' && ties.org) out.push(copyText('组织：满月团战，前一晚到后一晚都能出手'));
  if (ties.coop) out.push(copyText('羁绊：18:00 起，羁绊之影会来找你们'));
  return out.length ? out : [copyText('和同伴结成 COOP 以后，新月和满月的晚上会遇到羁绊之影')];
};
