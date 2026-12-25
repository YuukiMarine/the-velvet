/**
 * 岁时（2.7.0.6 第 6 轮）：二十四节气 + 节日。卡上的字在 constants/seasonCopy。
 *
 * 节气按天文算（太阳视黄经 = k × 15°，Meeus 低精度公式 + 牛顿迭代），按**北京时间**取日期——
 * 年历上的节气就是这么定的。每年只算一次，缓存。
 * 农历节日本地算不出（要闰月规则），查表到 2035 年。
 * 两样都和香港天文台的「公历与农历日期对照表」2026～2035 逐天对过（tests/unit/calendar.test.ts，第 39 批）；
 * 别拿浏览器自带的农历（Intl 的 chinese 历）去核——它把 2027、2030 两年的春节都算错了一天。
 */
import { FESTIVAL_NOTES, SEASON_YEAR_LINES, SOLAR_TERM_HOU, SOLAR_TERM_NOTES } from '@/constants/seasonCopy';
import { copyTable, copyText } from '@/i18n/core';

export interface SeasonMark {
  /** 唯一键：`${YYYY-MM-DD}-${kind}-${slug}` */
  key: string;
  name: string;
  kind: 'term' | 'festival';
  /** 一两句小注（写死，不走 AI） */
  note: string;
  /** 节气的三候 */
  hou?: readonly [string, string, string];
  /** 只跟这一年有关的一行：放假安排、中秋的月亮几点最圆 */
  yearLine?: string;
  /** 节气序号 0=小寒 … 23=冬至；节日为 -1 */
  index: number;
  date: string;
}

// ── 节气 ────────────────────────────────────────────────────────────────

/** 按公历顺序的 24 节气（1 月小寒起） */
export const SOLAR_TERM_NAMES = copyTable([
  '小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至',
  '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至',
] as const);
export type SolarTermName = (typeof SOLAR_TERM_NAMES)[number];

/** 岁时卡底部的英文名（通行译法） */
export const SOLAR_TERM_EN: Record<SolarTermName, string> = copyTable({
  小寒: 'Minor Cold', 大寒: 'Major Cold', 立春: 'Start of Spring', 雨水: 'Rain Water', 惊蛰: 'Awakening of Insects', 春分: 'Spring Equinox',
  清明: 'Pure Brightness', 谷雨: 'Grain Rain', 立夏: 'Start of Summer', 小满: 'Grain Buds', 芒种: 'Grain in Ear', 夏至: 'Summer Solstice',
  小暑: 'Minor Heat', 大暑: 'Major Heat', 立秋: 'Start of Autumn', 处暑: 'End of Heat', 白露: 'White Dew', 秋分: 'Autumn Equinox',
  寒露: 'Cold Dew', 霜降: "Frost's Descent", 立冬: 'Start of Winter', 小雪: 'Minor Snow', 大雪: 'Major Snow', 冬至: 'Winter Solstice',
});

/** 节气在传统序里的位次（立春 = 1 … 大寒 = 24），岁时卡顶上的罗马数字用；入参是本表的下标（小寒 = 0） */
export function termOrdinal(index: number): number {
  return ((index - 2 + 24) % 24) + 1;
}

const SOLAR_TERM_SLUGS = [
  'xiaohan', 'dahan', 'lichun', 'yushui', 'jingzhe', 'chunfen', 'qingming', 'guyu', 'lixia', 'xiaoman', 'mangzhong', 'xiazhi',
  'xiaoshu', 'dashu', 'liqiu', 'chushu', 'bailu', 'qiufen', 'hanlu', 'shuangjiang', 'lidong', 'xiaoxue', 'daxue', 'dongzhi',
] as const;

const D2R = Math.PI / 180;
const norm360 = (x: number) => ((x % 360) + 360) % 360;

/** 太阳视黄经（度）：Meeus《天文算法》第 25 章低精度公式，含章动与光行差 */
function apparentSolarLongitude(jd: number): number {
  const T = (jd - 2451545) / 36525;
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M * D2R)
    + (0.019993 - 0.000101 * T) * Math.sin(2 * M * D2R)
    + 0.000289 * Math.sin(3 * M * D2R);
  const omega = 125.04 - 1934.136 * T;
  return norm360(L0 + C - 0.00569 - 0.00478 * Math.sin(omega * D2R));
}

const jdOfMs = (ms: number) => ms / 86400000 + 2440587.5;
const msOfJd = (jd: number) => (jd - 2440587.5) * 86400000;

/** 黄经到达 targetDeg 的时刻（UTC 毫秒）；guessMs 是粗略初值 */
function longitudeInstant(targetDeg: number, guessMs: number): number {
  let jd = jdOfMs(guessMs);
  for (let i = 0; i < 10; i++) {
    let diff = targetDeg - apparentSolarLongitude(jd);
    diff = ((diff + 540) % 360) - 180;
    jd += diff / (360 / 365.2422);
    if (Math.abs(diff) < 1e-7) break;
  }
  return msOfJd(jd);
}

const pad2 = (n: number) => String(n).padStart(2, '0');
/** 北京时间的日期键（节气按东八区定日） */
const beijingDateKey = (ms: number): string => {
  const d = new Date(ms + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
};

const termCache = new Map<number, SeasonMark[]>();

/** 某公历年的 24 个节气（小寒 → 冬至，按日期升序） */
export function solarTermsOf(year: number): SeasonMark[] {
  const hit = termCache.get(year);
  if (hit) return hit;
  const out: SeasonMark[] = [];
  for (let i = 0; i < 24; i++) {
    // 小寒 = 285°、大寒 = 300°、立春 = 315° … 冬至 = 270°：(285 + 15 i) mod 360
    const target = (285 + 15 * i) % 360;
    // 初值：1 月 6 日起每 15.22 天一个
    const guess = Date.UTC(year, 0, 6) + i * 15.2184 * 86400000;
    const date = beijingDateKey(longitudeInstant(target, guess));
    const name = SOLAR_TERM_NAMES[i];
    out.push({ key: `${date}-term-${SOLAR_TERM_SLUGS[i]}`, name, kind: 'term', note: SOLAR_TERM_NOTES[name], hou: SOLAR_TERM_HOU[name], yearLine: SEASON_YEAR_LINES[year]?.[name], index: i, date });
  }
  termCache.set(year, out);
  return out;
}

// ── 节日 ────────────────────────────────────────────────────────────────

export const FESTIVAL_EN: Record<string, string> = copyTable({
  元旦: "New Year's Day", 情人节: "Valentine's Day", 妇女节: "Women's Day", 劳动节: 'Labour Day', 青年节: 'Youth Day',
  儿童节: "Children's Day", 教师节: "Teachers' Day", 国庆节: 'National Day', 万圣夜: 'Halloween', 双十一: "Singles' Day",
  平安夜: 'Christmas Eve', 圣诞节: 'Christmas', 跨年夜: "New Year's Eve", 除夕: "Lunar New Year's Eve", 春节: 'Spring Festival',
  元宵: 'Lantern Festival', 端午: 'Dragon Boat Festival', 七夕: 'Qixi', 中秋: 'Mid-Autumn', 重阳: 'Double Ninth',
});

/** 公历固定节日（MM-DD） */
const SOLAR_FESTIVALS: Record<string, string> = copyTable({
  '01-01': '元旦', '02-14': '情人节', '03-08': '妇女节', '05-01': '劳动节',
  '05-04': '青年节', '06-01': '儿童节', '09-10': '教师节', '10-01': '国庆节', '10-31': '万圣夜',
  '11-11': '双十一', '12-24': '平安夜', '12-25': '圣诞节', '12-31': '跨年夜',
});

/** 农历节日（查表，2026～2035，与香港天文台对照表一致） */
const LUNAR_FESTIVALS: Record<string, string> = copyTable({
  '2026-02-16': '除夕', '2026-02-17': '春节', '2026-03-03': '元宵', '2026-06-19': '端午', '2026-08-19': '七夕', '2026-09-25': '中秋', '2026-10-18': '重阳',
  '2027-02-05': '除夕', '2027-02-06': '春节', '2027-02-20': '元宵', '2027-06-09': '端午', '2027-08-08': '七夕', '2027-09-15': '中秋', '2027-10-08': '重阳',
  '2028-01-25': '除夕', '2028-01-26': '春节', '2028-02-09': '元宵', '2028-05-28': '端午', '2028-08-26': '七夕', '2028-10-03': '中秋', '2028-10-26': '重阳',
  '2029-02-12': '除夕', '2029-02-13': '春节', '2029-02-27': '元宵', '2029-06-16': '端午', '2029-08-16': '七夕', '2029-09-22': '中秋', '2029-10-16': '重阳',
  '2030-02-02': '除夕', '2030-02-03': '春节', '2030-02-17': '元宵', '2030-06-05': '端午', '2030-08-05': '七夕', '2030-09-12': '中秋', '2030-10-05': '重阳',
  '2031-01-22': '除夕', '2031-01-23': '春节', '2031-02-06': '元宵', '2031-06-24': '端午', '2031-08-24': '七夕', '2031-10-01': '中秋', '2031-10-24': '重阳',
  '2032-02-10': '除夕', '2032-02-11': '春节', '2032-02-25': '元宵', '2032-06-12': '端午', '2032-08-12': '七夕', '2032-09-19': '中秋', '2032-10-12': '重阳',
  '2033-01-30': '除夕', '2033-01-31': '春节', '2033-02-14': '元宵', '2033-06-01': '端午', '2033-08-01': '七夕', '2033-09-08': '中秋', '2033-10-01': '重阳',
  '2034-02-18': '除夕', '2034-02-19': '春节', '2034-03-05': '元宵', '2034-06-20': '端午', '2034-08-20': '七夕', '2034-09-27': '中秋', '2034-10-20': '重阳',
  '2035-02-07': '除夕', '2035-02-08': '春节', '2035-02-22': '元宵', '2035-06-10': '端午', '2035-08-10': '七夕', '2035-09-16': '中秋', '2035-10-09': '重阳',
});

// @copy
const ZODIAC = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'] as const;
/** 春节那天起算的生肖（2020 = 鼠） */
export const zodiacOf = (year: number): string => ZODIAC[(((year - 2020) % 12) + 12) % 12];

const slugOf = (s: string) => Array.from(s).map((ch) => ch.codePointAt(0)!.toString(16)).join('');

const festivalMark = (dateKey: string, name: string): SeasonMark => {
  const year = Number(dateKey.slice(0, 4));
  return {
    key: `${dateKey}-festival-${slugOf(name)}`, name, kind: 'festival', index: -1, date: dateKey,
    // 带生肖的那句要先换好说法再填，填完就对不上原句了
    note: copyText(FESTIVAL_NOTES[name] ?? '').replace('{生肖}', zodiacOf(year)),
    yearLine: SEASON_YEAR_LINES[year]?.[name],
  };
};

/**
 * 这天该收的岁时卡：节气、农历节日、公历节日，有几样算几样。
 * 会撞在一起：2027 年七夕就是立秋、2031 年中秋就是国庆。以前一天只认一张，撞上的那张当年就收不到（第 39 批）。
 */
export function seasonMarksOn(dateKey: string): SeasonMark[] {
  const year = Number(dateKey.slice(0, 4));
  if (!Number.isFinite(year)) return [];
  return [
    ...solarTermsOf(year).filter((t) => t.date === dateKey),
    ...[LUNAR_FESTIVALS[dateKey], SOLAR_FESTIVALS[dateKey.slice(5)]].filter(Boolean).map((name) => festivalMark(dateKey, name)),
  ];
}

/** 这天的节气 / 节日名（撞上了用顿号连），没有返回 undefined；助手和成长总结用 */
export function seasonNamesOn(dateKey: string, say: (name: string) => string = (name) => name): string | undefined {
  return seasonMarksOn(dateKey).map((m) => say(m.name)).join('、') || undefined;
}

/** 岁时册一年的格子：24 节气 + 当年有的节日，按日期排 */
export function seasonMarksOfYear(year: number): SeasonMark[] {
  const days = new Set([
    ...solarTermsOf(year).map((t) => t.date),
    ...Object.keys(SOLAR_FESTIVALS).map((md) => `${year}-${md}`),
    ...Object.keys(LUNAR_FESTIVALS).filter((k) => k.startsWith(`${year}-`)),
  ]);
  return Array.from(days).sort().flatMap(seasonMarksOn);
}

/** 岁时册能翻到哪几年（新的在前）：今年、盖过章的年份；十二月起多一本明年的，先看看都有哪些日子 */
export function seasonBookYears(todayKey: string, stampYears: number[]): number[] {
  const thisYear = Number(todayKey.slice(0, 4));
  const next = todayKey.slice(5, 7) === '12' ? [thisYear + 1] : [];
  return Array.from(new Set([thisYear, ...next, ...stampYears])).sort((a, b) => b - a);
}

// ── 岁时册的四季分页 ─────────────────────────────────────────────────────

export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASON_ORDER: SeasonKey[] = ['spring', 'summer', 'autumn', 'winter'];
// @copy
export const SEASON_META: Record<SeasonKey, { name: string; en: string }> = {
  spring: { name: '春', en: 'SPRING' },
  summer: { name: '夏', en: 'SUMMER' },
  autumn: { name: '秋', en: 'AUTUMN' },
  winter: { name: '冬', en: 'WINTER' },
};

/** 某天属于哪一季：按四立分界（立春前的一月、二月初算冬） */
export function seasonOfDate(dateKey: string): SeasonKey {
  const year = Number(dateKey.slice(0, 4));
  if (!Number.isFinite(year)) return 'spring';
  const terms = solarTermsOf(year);
  const at = (name: SolarTermName) => terms.find((t) => t.name === name)!.date;
  if (dateKey < at('立春')) return 'winter';
  if (dateKey < at('立夏')) return 'spring';
  if (dateKey < at('立秋')) return 'summer';
  if (dateKey < at('立冬')) return 'autumn';
  return 'winter';
}

export interface SeasonPage { key: SeasonKey; name: string; en: string; marks: SeasonMark[] }

/**
 * 岁时册一年分成春夏秋冬四页（用户拍板：不整页枚举，左右翻）。
 * 冬页按季节先后排：立冬起的在前，年初立春前的小寒 / 大寒 / 元旦 / 春节前那些排在后面。
 */
export function seasonPagesOf(year: number): SeasonPage[] {
  const pages: SeasonPage[] = SEASON_ORDER.map((key) => ({ key, ...SEASON_META[key], marks: [] }));
  const lichun = solarTermsOf(year).find((t) => t.name === '立春')!.date;
  for (const m of seasonMarksOfYear(year)) pages[SEASON_ORDER.indexOf(seasonOfDate(m.date))].marks.push(m);
  const winterKey = (m: SeasonMark) => (m.date < lichun ? `1${m.date}` : `0${m.date}`);
  pages[3].marks.sort((a, b) => (winterKey(a) < winterKey(b) ? -1 : winterKey(a) > winterKey(b) ? 1 : 0));
  return pages;
}
