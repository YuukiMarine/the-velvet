/**
 * 逆流：今天该扣哪几项、扣错了的哪几条该退（纯函数，第 38 批 u 从 store 里拆出来，第 39 批把规则理清）。
 *
 * 规则只有一句：一项属性昨天、前天、大前天都没有长，今天也还没长 → 今天扣 1 点，每天最多一次。
 * 开启逆流不满三天不扣；已经是 0 的不扣。
 *
 * 「长」= 那天有一条记录给它加过点。哪种记录都算（第 39 批）：以前只认普通记录和待办，大事的小步、和同伴相处、
 * 心相记账、周目标、战场给的点都不算——首页上明明看着它涨了，第二天照样扣。
 * 对着它试炼通过也算长（那天的点拿满了、这一场没给点，也一样）。
 *
 * 今天长过就不扣，和「先进首页还是先记一笔」无关（第 39 批）：
 *   · 先记了一笔再回首页的：不扣。以前只看前三天，App 一直没关、第二天先在别处记完再回首页，照样挨一下；
 *   · 早上进首页时已经扣了，后来又长了（今天记的、补录昨天的、别的设备那条晚一步才同步过来）：把那 1 点退回来，见 tideReturns。
 *
 * 今天因为试炼没走满已经扣过它了 → 不再扣：同一天同一项只挨一下（第 38 批 aa）。
 */
import type { Activity, Attribute, AttributeId } from '@/types';
import { TRIAL_ATTRS, trialAttrsOf, trialDayKey, trialOf } from '@/utils/trial';

type Row = Pick<Activity, 'date' | 'category' | 'pointsAwarded' | 'trial'>;

/** 这条记录让哪几项长了 */
function grownBy(a: Row): AttributeId[] {
  const passed = trialOf(a)?.passed ? trialAttrsOf(a) : [];
  return TRIAL_ATTRS.filter((k) => (a.pointsAwarded?.[k] ?? 0) > 0 || passed.includes(k));
}

/** 从今天往回数 from～to 天的日期（0 = 今天） */
function dayKeysBack(today: Date, from: number, to: number): Set<string> {
  const keys = new Set<string>();
  for (let n = from; n <= to; n++) {
    const d = new Date(today);
    d.setDate(d.getDate() - n);
    keys.add(trialDayKey(d));
  }
  return keys;
}

/** 这几天里长过的属性 */
function grownWithin(activities: readonly Row[], days: ReadonlySet<string>): Set<AttributeId> {
  const grown = new Set<AttributeId>();
  for (const a of activities) {
    if (grown.size === TRIAL_ATTRS.length) break;
    if (!days.has(trialDayKey(a.date))) continue;
    for (const k of grownBy(a)) grown.add(k);
  }
  return grown;
}

/** 今天已经被扣过的（逆流或者试炼没走满） */
function dockedOn(activities: readonly Row[], dayKey: string): Set<AttributeId> {
  const docked = new Set<AttributeId>();
  for (const a of activities) {
    if (a.category !== 'countercurrent' && a.category !== 'trial_fine') continue;
    if (trialDayKey(a.date) !== dayKey) continue;
    for (const k of TRIAL_ATTRS) if ((a.pointsAwarded?.[k] ?? 0) < 0) docked.add(k);
  }
  return docked;
}

/** 开启逆流到今天过了几天。没记开启日期的（很早就开着的）当作早就过了 */
function daysOn(enabledAt: string | undefined, todayKey: string): number {
  if (!enabledAt) return Infinity;
  const gap = new Date(`${todayKey}T00:00:00`).getTime() - new Date(`${enabledAt}T00:00:00`).getTime();
  return Number.isFinite(gap) ? Math.round(gap / 86400000) : Infinity; // 四舍五入：夏令时换钟那天差一小时
}

export interface TideInput {
  attributes: ReadonlyArray<Pick<Attribute, 'id' | 'points'>>;
  activities: readonly Row[];
  enabledAt?: string;
  today: Date;
}

/** 今天该扣哪几项。already：今天扣过、但那条记录被删掉了的（见 store 的 decayOnce）——删记录不等于再扣一遍 */
export function attrsToDecay(i: TideInput & { already?: readonly AttributeId[] }): AttributeId[] {
  const todayKey = trialDayKey(i.today);
  if (daysOn(i.enabledAt, todayKey) < 3) return [];
  const grown = grownWithin(i.activities, dayKeysBack(i.today, 0, 3));
  const docked = dockedOn(i.activities, todayKey);
  return TRIAL_ATTRS.filter((k) => !grown.has(k) && !docked.has(k) && !i.already?.includes(k) && pointsOf(i.attributes, k) > 0);
}

/** 预警：今天和前两天都没长、今天也还没扣过的——今天再不碰它，明天就要扣 */
export function attrsAtRisk(i: TideInput): AttributeId[] {
  const todayKey = trialDayKey(i.today);
  if (daysOn(i.enabledAt, todayKey) < 2) return [];
  const grown = grownWithin(i.activities, dayKeysBack(i.today, 0, 2));
  const docked = new Set<AttributeId>();
  for (const a of i.activities) {
    if (a.category !== 'countercurrent' || trialDayKey(a.date) !== todayKey) continue;
    for (const k of TRIAL_ATTRS) if ((a.pointsAwarded?.[k] ?? 0) < 0) docked.add(k);
  }
  return TRIAL_ATTRS.filter((k) => !grown.has(k) && !docked.has(k) && pointsOf(i.attributes, k) > 0);
}

const pointsOf = (attributes: TideInput['attributes'], k: AttributeId): number => attributes.find((a) => a.id === k)?.points ?? 0;

export interface TideReturn { id: string; attr: AttributeId; points: number }

/**
 * 今天的逆流里哪几条该退：
 *   · 那一项今天、或者前三天里其实长过（见文件头）；
 *   · 同一项今天扣了两条（两台设备各扣了一次，同步到一起）：留最早的一条。
 * 只看今天的：过去的日子翻出来重算，点数会莫名其妙地变。
 */
export function tideReturns(activities: ReadonlyArray<Row & Pick<Activity, 'id'>>, today: Date): TideReturn[] {
  const todayKey = trialDayKey(today);
  const rows = activities
    .filter((a) => a.category === 'countercurrent' && trialDayKey(a.date) === todayKey)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime() || (a.id < b.id ? -1 : 1));
  if (!rows.length) return []; // 平时都停在这儿：没扣过的日子不往下算
  const grown = grownWithin(activities, dayKeysBack(today, 0, 3));
  const seen = new Set<AttributeId>();
  const out: TideReturn[] = [];
  for (const a of rows) {
    for (const k of TRIAL_ATTRS) {
      const p = a.pointsAwarded?.[k] ?? 0;
      if (p >= 0) continue;
      if (grown.has(k) || seen.has(k)) out.push({ id: a.id, attr: k, points: -p });
      seen.add(k);
    }
  }
  return out;
}
