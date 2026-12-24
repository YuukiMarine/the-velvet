/**
 * 年终总结每一页的字（第 38 批 bb）：全部由这一年的数字拼出来，没有一句写死的数；纯函数，单测直接喂。
 *
 * 文案口径：平平常常说话，记得少的人也不催；比去年少了不提；「试炼」一律叫试炼。
 * 名字：userName 是客人自己的名字，writer 是正在用的那种总结风格 / 那位角色的名字，都从外面传进来。
 */
import type { YearRecap } from '@/types';
import { TAROT_BY_ID, cardNameOf } from '@/constants/tarot';
import { copyFill } from '@/i18n/source';
import { localDayNumber } from '@/utils/streak';
import { timeLike } from '@/utils/timeLike';
import { fmtMinutes } from '@/utils/trial';
import { hourWord } from '@/utils/trialReport';
import type { YearModel } from './art/model';

export type World = 'sea' | 'tv' | 'red';
export type PageKey = 'cover' | 'days' | 'streak' | 'night' | 'growth' | 'trial' | 'high' | 'wait' | 'weather' | 'memory' | 'arcana' | 'letter';

// @copy
const MONTHS = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
const noon = (k: string): Date => new Date(`${k}T12:00:00`);
/** 8 月 17 日 @copy */
export const dayText = (k: string): string => `${Number(k.slice(5, 7))} 月 ${Number(k.slice(8, 10))} 日`;
/** 8/17 */
export const dayShort = (k: string): string => `${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))}`;
const pad2 = (n: number): string => String(n).padStart(2, '0');
const keyOf = (d: Date): string => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** 还在倒数的那一件：按今天现算还剩几天；日子已经过了就不提 */
export function nextOf(r: YearRecap, now: Date): { title: string; days: number } | null {
  const n = r.countdown?.next;
  if (!n) return null;
  if (!n.date) return n.days > 0 ? { title: n.title, days: n.days } : null;
  const days = localDayNumber(noon(n.date)) - localDayNumber(now);
  return days >= 0 ? { title: n.title, days } : null;
}
const reachedOf = (r: YearRecap): number => r.countdown?.reachedCount ?? r.countdown?.reached.length ?? 0;
const fulfilledOf = (r: YearRecap): number => r.wishes?.fulfilledCount ?? r.wishes?.fulfilled.length ?? 0;

/** 这一年要放哪几页：没有内容的不放，封面和信一直在 */
export function recapPages(r: YearRecap, now: Date = new Date()): PageKey[] {
  const out: PageKey[] = ['cover'];
  if (r.records > 0) out.push('days');
  if ((r.streak && r.streak.days >= 3) || (r.todos && r.todos.checkins >= 5)) out.push('streak');
  if (r.lateNight) out.push('night');
  if (r.points > 0 && r.attrs.some(a => a.points > 0)) out.push('growth');
  if (r.trial) out.push('trial');
  if (r.highlights.length) out.push('high');
  if (reachedOf(r) > 0 || fulfilledOf(r) > 0 || !!r.wishes?.closer.length || nextOf(r, now)) out.push('wait');
  if (r.weather) out.push('weather');
  if (r.memory) out.push('memory');
  if (r.card && r.records > 0) out.push('arcana');
  out.push('letter');
  return out;
}

/** 记得不多的一年：换一套不催人的说法 */
export const isFew = (r: YearRecap): boolean => r.records < 40 || r.daysRecorded <= 12;

export interface FactWord { big: string; small: string }
export interface HighWord { date: string; short: string; long: string; text: string; id?: string }
export interface YearWords {
  cover: { tag: string; lead: string[]; below: string[]; go: string; length: string };
  days: { lead: string[]; num: number; s1: string; s2: string; key: string };
  streak: { tag: string; lead: string[]; num: number; unit: string; s1: string; s2: string; thread: boolean };
  night: { lead: string[]; from: number; to: number; clock: string; when: string; quote: string; s2: string };
  growth: { lead: string[]; note: string; num: number; s1: string; s2: string };
  trial: { num: number; unit: string; s1: string; s2: string; facts: FactWord[] };
  high: { tag: string; lead: string; rows: HighWord[] };
  wait: { lead: string[]; reached: Array<{ title: string; when: string; how: string }>; wishTitle: string; wishes: string[]; next: { title: string; when: string } | null };
  weather: { tag: string; lead: string[]; num: number; s1: string; focus: 'rain' | 'snow' | 'sun' | 'all'; sky: Array<{ kind: 'sun' | 'rain' | 'snow'; n: number; label: string }> };
  memory: { first: { when: string; date: string; text: string }; last: { when: string; date: string; text: string } | null; days: number; records: number; tail: string; /** 全是亲手写的（没有自动记下的） */ hand: boolean };
  arcana: { lead: string[]; id: string; roman: string; name: string; why: string; s2: string };
  letter: { tag: string };
  /** 黄色皮肤底下那条滚动字幕：每页放几句边边角角的数 */
  ticker: Partial<Record<PageKey, string[]>>;
}

export interface WordNames { user?: string; writer: string }

// @copy
const HABIT: Record<string, string> = { 早上: '早上', 中午: '中午', 下午: '下午', 晚上: '晚上', 深夜: '深夜' };

/** 最晚那一夜的收尾：按几点说 @copy */
function nightTail(h: number): string {
  if (h === 23) return '再晚一点，就是第二天了。';
  if (h === 0) return '刚过零点，第二天已经开始了。';
  if (h < 3) return '那会儿，别的灯早就灭了。';
  return '再晚一点，天就亮了。';
}

// @copy
export function yearWords(r: YearRecap, M: YearModel, names: WordNames, world: World, pages: PageKey[], now: Date = new Date()): YearWords {
  const few = isFew(r);
  const who = names.user?.trim();
  const today = keyOf(now);
  const thisYear = now.getFullYear() === r.year;
  const secs = pages.length * 9;

  // ── 封面：按哪天打开的说 ──
  const lead = thisYear && today.slice(5) === '12-31' ? ['今年，', '只剩今天了。']
    : thisYear && today >= `${r.year}-12-01` ? ['今年，', '只剩最后几天了。']
      : thisYear ? ['今年', '走到这里了。']
        : now.getFullYear() === r.year + 1 && now.getMonth() === 0 ? ['去年', '已经过完了。']
          : ['翻回去，', `看看 ${r.year} 年。`];
  const again = world === 'tv' ? '我们从头放一遍。' : world === 'red' ? '今晚全部翻出来。' : '我们从头翻一遍。';
  const cover: YearWords['cover'] = {
    tag: world === 'tv' ? '年度特别节目' : world === 'red' ? '预告' : `${who || '你'}的 ${r.year}`,
    lead,
    below: r.records === 0 ? ['这一年还没有记录。', '灯给你留着。']
      : r.spanStart ? [`你是 ${dayText(r.spanStart)}来的。`, `从那天起的 ${r.records} 条，都在这儿。`]
        : [`${thisYear ? '这一年' : '那一年'}你记下 ${r.records} 条，`, again],
    go: world === 'tv' ? '开始放送' : '翻开',
    length: secs <= 60 ? '不到一分钟' : secs <= 85 ? '一分多钟' : '大约两分钟',
  };

  // ── 来过的日子 ──
  const busyMonth = M.visit.reduce((b, n, m) => (n > M.visit[b] || (n === M.visit[b] && M.rec[m] > M.rec[b]) ? m : b), 0);
  const recMonth = M.rec.reduce((b, n, m) => (n > M.rec[b] ? m : b), 0);
  const habit = r.habit ? `${r.habit.pct >= 50 ? '多半' : '常常'}是${HABIT[r.habit.label] ?? r.habit.label}` : '';
  const unit = world === 'tv' ? '一间房子' : '一栋楼';
  const days: YearWords['days'] = {
    lead: ['你的每一次前行，', '都会照亮前方的路。'],
    num: r.daysRecorded,
    s1: few ? '灯不算多，每一盏都是你自己点的。' : `一共记下 *${r.records}* 条。`,
    s2: few ? `一共记下 ${r.records} 条。` : M.real ? `${MONTHS[busyMonth]}的灯最密${habit ? `，${habit}亮的` : ''}。` : `${MONTHS[recMonth]}记得最勤，${M.rec[recMonth]} 条。`,
    key: copyFill(M.real ? '{0}是一个月，亮着的窗是你来过的日子' : '{0}是一个月，灯越密，那个月记得越多', unit),
  };

  // ── 没断过的一段；连着三天都没有的，换成勾掉的待办 ──
  const st = r.streak && r.streak.days >= 3 ? r.streak : null;
  let s2 = '';
  if (st) {
    if (st.end >= r.asOf && thisYear) s2 = '到现在也没断。';
    else if (st.todo && st.todo.days >= st.days * 0.9) s2 = `那阵子，你每天都在「${st.todo.title}」。`;
    else if (st.todo) s2 = `那阵子，「${st.todo.title}」你勾了 ${st.todo.days} 天。`;
    else if (st.records && st.records >= st.days) s2 = `那些天，一共记了 ${st.records} 条。`;
  }
  const streak: YearWords['streak'] = st
    ? { tag: '没断过的一段', lead: ['有一段日子，', '灯一盏都没灭过。'], num: st.days, unit: '天', s1: `${dayText(st.start)}到 ${dayText(st.end)}。`, s2, thread: true }
    : { tag: '勾掉的待办', lead: ['说要做的事，', '你一件一件勾掉了。'], num: r.todos?.checkins ?? 0, unit: '次', s1: r.todos?.top ? `最勤的是「${r.todos.top.title}」。` : '', s2: r.todos?.top ? `一年里勾了 ${r.todos.top.count} 次。` : '', thread: false };

  // ── 最晚的一夜 ──
  const nd = r.lateNight ? new Date(r.lateNight.at) : new Date(r.year, 0, 1);
  const nh = nd.getHours(), mins = (nh < 12 ? nh + 24 : nh) * 60 + nd.getMinutes();
  const night: YearWords['night'] = {
    lead: ['有一晚，', world === 'tv' ? '整条街只剩你这一盏。' : '整座城只剩你这一盏。'],
    from: Math.min(23 * 60, mins), to: mins,
    clock: `${pad2(nh)}:${pad2(nd.getMinutes())}`,
    when: `${nd.getMonth() + 1} 月 ${nd.getDate()} 日，星期${'日一二三四五六'[nd.getDay()]}`,
    quote: r.lateNight?.text ?? '',
    s2: nightTail(nh),
  };

  // ── 长出来的年轮 ──
  const sorted = [...r.attrs].sort((a, b) => b.points - a.points), top = sorted[0], second = sorted[1];
  const gone = M.firstRing > M.lastRing || !M.rings ? 0 : M.lastRing - M.firstRing + 1;
  const monthSum = M.rings ? Array.from({ length: 12 }, (_, m) => M.attrs.reduce((s, a) => s + a.cum[m] - (m ? a.cum[m - 1] : 0), 0)) : [];
  const bestMonth = monthSum.length ? monthSum.reduce((b, n, m) => (n > monthSum[b] ? m : b), 0) : -1;
  const more = r.prevPoints !== undefined && r.points > r.prevPoints ? r.points - r.prevPoints : 0;
  const growth: YearWords['growth'] = {
    lead: !gone ? ['这一年，', '五样各长了这么多。'] : gone === 1 ? ['第一圈，', '已经画下来了。'] : ['就在此刻，', '见证你的成长。'],
    note: gone ? '一圈是一个月' : '',
    num: r.points,
    s1: second && top && second.points === top.points && top.points > 0 ? `${top.name}和${second.name}长得一样快，都是 +${top.points}。`
      : top ? `${top.name}长得最快，一共 +${top.points}。` : '',
    s2: [
      gone > 1 && bestMonth >= 0 ? `长得最多的是${MONTHS[bestMonth]}，一个月 +${monthSum[bestMonth]}。` : '',
      more ? `全年比去年多了 ${more} 点。` : gone === 1 ? '明年这时候，圈就多了。' : '',
    ].join(''),
  };

  // ── 试炼过的时间 ──
  const tr = r.trial;
  const inHours = !!tr && tr.minutes >= 600;
  const trial: YearWords['trial'] = {
    num: tr ? (inHours ? Math.floor(tr.minutes / 60) : tr.minutes) : 0,
    unit: inHours ? '小时' : '分钟',
    s1: tr ? timeLike(tr.minutes)?.text ?? '' : '',
    // 上面的大字只写整小时，九成以上都给了一件事就不报数了：不然会出现「50 小时，其中 50 小时 50 分……」
    s2: !tr?.top ? '' : tr.top.minutes >= tr.minutes ? `全都给了「${tr.top.title}」。`
      : tr.top.minutes >= tr.minutes * 0.9 ? `差不多都给了「${tr.top.title}」。` : `其中 ${fmtMinutes(tr.top.minutes)}给了「${tr.top.title}」。`,
    facts: tr ? [
      { big: `${tr.sessions} 场`, small: tr.passed === tr.sessions ? '场场都走满了' : `走满了 ${tr.passed} 场` },
      ...(tr.bestHour !== undefined ? [{ big: hourWord(tr.bestHour), small: '你坐得最稳' }] : []),
      ...(tr.longest ? [{ big: fmtMinutes(tr.longest.minutes), small: '最长的一场' }] : []),
    ] : [],
  };

  // ── 记得住的几天 ──
  const high: YearWords['high'] = {
    tag: world === 'tv' ? '精彩回放' : '记得住的几天',
    lead: r.highlights.length === 1 ? '有一天，值得再看一眼。' : '有几天，值得再看一眼。',
    rows: r.highlights.slice(0, 3).map(h => ({ date: h.date, short: dayShort(h.date), long: dayText(h.date), text: h.text, id: h.id })),
  };

  // ── 等到的日子 ──
  const reached = reachedOf(r), done = fulfilledOf(r), nx = nextOf(r, now), closer = r.wishes?.closer ?? [];
  const wait: YearWords['wait'] = {
    lead: reached > 0 ? ['数着日子等的事，', `等到了 ${reached} 件。`]
      : done > 0 ? ['许过的愿，', `实现了 ${done} 个。`]
        : closer.length ? ['有些愿望，', '又近了一点。'] : ['有件事，', '你正数着日子等。'],
    reached: (r.countdown?.reached ?? []).map(x => ({ title: x.title, when: dayText(x.date), how: x.how === 'todos' ? '做完了' : '到了' })),
    wishTitle: done > 0 ? (reached > 0 ? `许过的愿，也实现了 ${done} 个` : '都是你自己写下的') : closer.length ? (reached > 0 ? '许过的愿，又近了一点' : '这一年走了这么远') : '',
    wishes: done > 0 ? (r.wishes?.fulfilled ?? []).map(x => x.text) : closer.map(x => `${x.title} · 走到 ${x.now}%`),
    next: nx ? { title: nx.title, when: nx.days === 0 ? '就是今天' : nx.days === 1 ? '就在明天' : `还有 ${nx.days} 天` } : null,
  };

  // ── 天气：下雨最值得说，其次雪、晴 ──
  const w = r.weather ?? { total: 0, rainy: 0, snowy: 0, sunny: 0 };
  const focus: YearWords['weather']['focus'] = w.rainy > 0 ? 'rain' : w.snowy > 0 ? 'snow' : w.sunny > 0 ? 'sun' : 'all';
  const weather: YearWords['weather'] = {
    tag: { rain: '下雨的日子', snow: '下雪的日子', sun: '出太阳的日子', all: '这一年的天气' }[focus],
    lead: { rain: ['下雨天，', '你也没停。'], snow: ['下雪天，', '你也来了。'], sun: ['太阳好的时候，', '你也没忘了写。'], all: ['每一条记录，', '都带着当时的天。'] }[focus],
    num: { rain: w.rainy, snow: w.snowy, sun: w.sunny, all: w.total }[focus],
    s1: { rain: '是下着雨写的。', snow: '是下着雪写的。', sun: '是晴天写的。', all: '记下了那会儿的天气。' }[focus],
    focus,
    sky: [{ kind: 'sun', n: w.sunny, label: '晴天' }, { kind: 'rain', n: w.rainy, label: '雨天' }, { kind: 'snow', n: w.snowy, label: '雪天' }],
  };

  // ── 第一条和最近一条 ──
  const mm = r.memory;
  const memory: YearWords['memory'] = {
    first: { when: mm ? dayText(mm.first.date) : '', date: mm?.first.date ?? '', text: mm?.first.text ?? '' },
    last: mm && mm.records > 1 ? { when: dayText(mm.last.date), date: mm.last.date, text: mm.last.text } : null,
    days: mm?.days ?? 0,
    records: mm?.records ?? 0,
    tail: mm && mm.records <= 1 ? '这一年，你写下了这一条。' : mm?.hand === false ? '条' : '条亲手写的',
    hand: mm?.hand !== false,
  };

  // ── 这一年的牌 ──
  const card = r.card ? TAROT_BY_ID[r.card.id] : undefined;
  const often = r.tarot ? TAROT_BY_ID[r.tarot.cardId] : undefined;
  const arcana: YearWords['arcana'] = {
    lead: [`要是给你的 ${r.year}`, '挑一张牌——'],
    id: r.card?.id ?? 'fool',
    roman: card?.roman ?? '0',
    name: card ? cardNameOf(card) : '愚者',
    why: r.card?.why ?? '',
    s2: r.tarot && r.tarot.draws >= 2 ? `这一年你抽过 ${r.tarot.draws} 次牌${often && r.tarot.count >= 2 ? `，「${cardNameOf(often)}」来得最勤，${r.tarot.count} 次` : ''}。` : '',
  };

  // ── 底下那条滚动字幕（只有黄色皮肤放）──
  const T = (...x: Array<string | false | undefined | null>): string[] => x.filter((s): s is string => !!s);
  const checkins = r.todos && r.todos.checkins > 0 ? `全年待办勾了 ${r.todos.checkins} 次` : '';
  const photos = r.photoIds.length;
  const ticker: YearWords['ticker'] = {
    days: T(M.rec[recMonth] > 0 && `${MONTHS[recMonth]}记得最勤，${M.rec[recMonth]} 条`, habit && `${habit}写下的`, checkins, r.todos?.top && `「${r.todos.top.title}」勾了 ${r.todos.top.count} 次`),
    streak: T(!!st && !!st.records && st.records >= st.days && `${st.days} 天里记了 ${st.records} 条`, checkins, `这一年一共来了 ${r.daysRecorded} 天`),
    high: T(r.busiest && `最热闹的一天是 ${dayText(r.busiest.date)}，记了 ${r.busiest.count} 条`, photos > 0 && `这一年留了照片的，有 ${photos >= 6 ? '六条以上' : `${photos} 条`}`, `一共记下 ${r.records} 条`),
    weather: T(w.sunny > 0 && `晴天写了 ${w.sunny} 条`, w.rainy > 0 && `雨天写了 ${w.rainy} 条`, w.snowy > 0 && `雪天写了 ${w.snowy} 条`, `带着天气的记录一共 ${w.total} 条`),
    letter: ['今年的节目就放到这里', '谢谢收看', '明年见'],
  };

  return { cover, days, streak, night, growth, trial, high, wait, weather, memory, arcana, letter: { tag: world === 'red' ? '最后一封信' : '最后，一封信' }, ticker };
}

/** 一小句一小句地断行用：在标点后面切开，每一段自己不从中间掰断 */
export function clauses(s: string): string[] {
  return s.match(/[^，。！？；：、—]+[，。！？；：、—”」』）]*|[，。！？；：、—”」』）]+/g) ?? [s];
}

// ── 存成一张图：只放数字和牌，不放一句日记 ─────────────────────────────
export interface PosterFig { n: string; unit: string; label: string }
/** 图上放哪几个数：有什么放什么，最多四个 @copy */
export function posterFigs(r: YearRecap): PosterFig[] {
  const t = r.trial, out: PosterFig[] = [];
  if (r.daysRecorded > 0) out.push({ n: String(r.daysRecorded), unit: '天', label: '亮着灯' });
  if (r.records > 0) out.push({ n: String(r.records), unit: '条', label: '写下来的' });
  if (t && t.minutes > 0) out.push(t.minutes >= 600 ? { n: String(Math.floor(t.minutes / 60)), unit: '小时', label: '在试炼' } : { n: String(t.minutes), unit: '分钟', label: '在试炼' });
  if (r.points > 0) out.push({ n: `+${r.points}`, unit: '点', label: '长出来的' });
  return out.slice(0, 4);
}
// @copy
export const posterTitle = (user?: string): string => `${user?.trim() || '我'}的一年`;
