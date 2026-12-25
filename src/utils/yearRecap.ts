/**
 * yearRecap — 年度开场的数字（v2.7.0.6）。
 *
 * 全在本机算、不调 AI：生成年度总结时算一次，定格进 PeriodSummary.recap（跟着总结同步），
 * 之后「重温开场」原样放——数据改了、换了设备，那一年的样子不变。
 * 口径与年度简报（summaryAI.buildSummaryBrief）一致：记录范围、特殊条目开关都用同一套筛选，
 * 开场上的数字和信里表格对得上。某项没有数据就留空，对应的卡跳过。
 *
 * 第 38 批 c（年底前的一轮审阅）改了这些口径：
 *   · 高光不再被系统条目刷屏（回归 / 例行打卡不靠「重要」上位、同一句话只要一次、尽量分到不同月份）；
 *   · 这一年里才开始用的客人，从第一条记录那天算起，不再把之前的月份算成缺席；
 *   · 最长连续与统计页 / 首页 / 成就同一口径（只剔补记）；
 *   · 「第一条」「最晚的一夜」优先取亲手写的，不拿「完成任务: xx」当你写下的话；
 *   · 倒计时 / 愿望另存总数（列表只留三条，以前拿列表长度当总数，最多显示 3）；
 *   · 还在倒数的那张存目标日，重温时现算天数。
 *
 * 第 38 批 bb（年终总结重做）多存了几样：一年里每一天来没来（daysMap，城里一扇窗一天）、每个月五项各长了多少
 * （growth，一个月一圈）、快进那页掠过去的短句（stream）、记得最多的一天、这一年的牌。老存档没有，重温时 fillYearRecap 现补。
 * computeYearRecap 是纯函数（单测直接喂数据），buildYearRecap 只负责读库。
 */
import { db } from '@/db';
import type { Activity, ActivityImage, AttributeId, CallingCard, DailyDivination, Settings, Todo, TodoCompletion, Wish, YearRecap, YearRecapLine } from '@/types';
import { LOCAL_RECAP_ID, includeActivity, isHandwritten, makeHighlightScorer, type HighlightScorer } from '@/utils/summaryAI';
import { completionsForOthers, forOthers } from '@/utils/healthBorn';
import { localDayNumber, streakDates } from '@/utils/streak';
import { TRIAL_UNNAMED, fmtMinutes, trialLabelOf, trialMinutes, trialOf } from '@/utils/trial';
import { digestTrials, topTrialTask } from '@/utils/trialReport';
import { pickYearCard, type YearFacts } from '@/utils/yearCard';
import { TAROT_BY_ID } from '@/constants/tarot';

const ATTRS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];
const pad2 = (n: number) => String(n).padStart(2, '0');
const keyOf = (d: Date): string => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const noonOf = (k: string): Date => new Date(`${k}T12:00:00`);
/** 日序号 → YYYY-MM-DD（localDayNumber 是按本地年月日折成 UTC 的，反过来按 UTC 取） */
const keyOfDayNumber = (n: number): string => {
  const d = new Date(n * 86400000);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
};
const clip = (s: string, max: number): string => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};
const pointsOf = (a: Activity): number => ATTRS.reduce((s, k) => s + (a.pointsAwarded?.[k] ?? 0), 0);
const byDate = (a: Activity, b: Activity) => new Date(a.date).getTime() - new Date(b.date).getTime();
const descKey = (a: Activity): string => a.description.replace(/\s+/g, ' ').trim();

/** 一年里试炼不到这么多场，就不单独给一张卡 */
const TRIAL_MIN_SESSIONS = 3;
/** 快进那一页最多掠过去几句 */
const STREAM_MAX = 24;

/** 一句话取最前面那一小句：到句号为止；太长就在逗号处收，再长就截断 */
export function shortLine(s: string, max = 18): string {
  const t = s.replace(/\s+/g, ' ').trim();
  const stop = t.search(/[。！？!?；;\n]/);
  let head = stop > 0 ? t.slice(0, stop) : t;
  if (head.length > max) {
    const comma = Math.max(...['，', '、', ',', ' '].map(c => head.lastIndexOf(c, max)));
    head = comma >= 4 ? head.slice(0, comma) : `${head.slice(0, max - 1)}…`;
  }
  return head.replace(/[，、,：:\s]+$/, '').trim();
}

/** 快进用的短句：按时间撒开取（不是挑好的，是一路掠过去的样子），同一句只要一次，不和头尾那两条重复 */
function pickStream(written: Activity[], dk: (a: Activity) => string, skip: string[]): YearRecapLine[] {
  const seen = new Set(skip.map(s => shortLine(s)));
  const pool: YearRecapLine[] = [];
  for (const a of written) {
    const text = shortLine(a.description);
    if (text.length < 2 || seen.has(text)) continue;
    seen.add(text);
    pool.push({ date: dk(a), text });
  }
  if (pool.length <= STREAM_MAX) return pool;
  return Array.from({ length: STREAM_MAX }, (_, i) => pool[Math.round((i * (pool.length - 1)) / (STREAM_MAX - 1))]);
}

/**
 * 挑牌要用的事实。大部分就在这份开场里，老存档也能挑；
 * 只有「熬了几个夜、停过多久、每月加了几点」要翻原始记录，没有就不看那几条。
 */
export function yearFactsOf(r: YearRecap, more: Partial<Pick<YearFacts, 'lateNights' | 'gap' | 'monthPoints'>> = {}): YearFacts {
  return {
    joined: r.spanStart,
    spanDays: r.spanDays,
    days: r.daysRecorded,
    records: r.records,
    points: r.points,
    attrs: r.attrs,
    monthly: r.monthly,
    monthPoints: more.monthPoints ?? r.growth?.map(row => row.reduce((s, n) => s + n, 0)) ?? [],
    habit: r.habit,
    lateNights: more.lateNights ?? 0,
    gap: more.gap,
    streak: r.streak?.days ?? 0,
    checkins: r.todos?.checkins ?? 0,
    trial: r.trial ? { minutes: r.trial.minutes, passed: r.trial.passed } : undefined,
    reached: r.countdown?.reachedCount ?? r.countdown?.reached.length ?? 0,
    fulfilled: r.wishes?.fulfilledCount ?? r.wishes?.fulfilled.length ?? 0,
    draws: r.tarot?.draws ?? 0,
    topDraw: r.tarot && TAROT_BY_ID[r.tarot.cardId] ? { name: TAROT_BY_ID[r.tarot.cardId].name, count: r.tarot.count } : undefined,
  };
}

/** 算一份年度开场要用到的表（配图只要知道哪条记录有图） */
export interface YearRecapData {
  acts: Activity[];
  completions: TodoCompletion[];
  todos: Todo[];
  draws: DailyDivination[];
  cards: CallingCard[];
  wishes: Wish[];
  images: Array<Pick<ActivityImage, 'activityId'>>;
}

/**
 * 从候选里挑 max 条：分数高的先，同一句话只要一次，尽量一个月一条（全年的事别挤在同一个月）。
 * taken：前一档已经挑走的，月份和句子都跟着避开。
 */
function pickSpread(cands: Activity[], max: number, scorer: HighlightScorer, taken: Activity[] = []): Activity[] {
  const monthOf = (a: Activity) => new Date(a.date).getMonth();
  const seen = new Set(taken.map(descKey));
  const months = new Set(taken.map(monthOf));
  const ranked: Activity[] = [];
  for (const { a } of cands.map(a => ({ a, s: scorer.score(a) })).filter(x => x.s >= 0).sort((x, y) => y.s - x.s || byDate(y.a, x.a))) {
    const k = descKey(a);
    if (seen.has(k)) continue;
    seen.add(k);
    ranked.push(a);
  }
  const out: Activity[] = [];
  for (const a of ranked) {
    if (out.length >= max) break;
    if (months.has(monthOf(a))) continue;
    months.add(monthOf(a));
    out.push(a);
  }
  for (const a of ranked) {
    if (out.length >= max) break;
    if (!out.includes(a)) out.push(a);
  }
  return out;
}

/** 每个月几条、每一天几条、一整年的窗（一天一位，0 = 没来，最多记到 9） */
function tally(year: number, included: Activity[]): { monthly: number[]; perDay: Map<string, number>; daysMap: string } {
  const monthly = Array.from({ length: 12 }, () => 0), perDay = new Map<string, number>();
  for (const a of included) {
    const d = new Date(a.date), k = keyOf(d);
    monthly[d.getMonth()]++;
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  const day0 = localDayNumber(noonOf(`${year}-01-01`)), cells = Array.from({ length: localDayNumber(noonOf(`${year}-12-31`)) - day0 + 1 }, () => 0);
  for (const [k, n] of perDay) cells[localDayNumber(noonOf(k)) - day0] = Math.min(9, n);
  return { monthly, perDay, daysMap: cells.join('') };
}

/** 入口那张卡用的几个数：只翻手头的记录，不读库；和开场同一套口径，卡上写的和点开看到的对得上 */
export type YearGlance = Pick<YearRecap, 'year' | 'asOf' | 'records' | 'daysRecorded' | 'monthly' | 'attrs'> & { daysMap: string };
export function yearGlance(year: number, acts: Activity[], settings: Settings, now: Date = new Date()): YearGlance {
  const special = settings.summaryIncludeSpecial === true, end = `${year}-12-31`, today = keyOf(now);
  const included = acts.filter(a => new Date(a.date).getFullYear() === year && includeActivity(a, special)), { monthly, perDay, daysMap } = tally(year, included);
  return { year, asOf: today > end ? end : today, records: included.length, daysRecorded: perDay.size, monthly, daysMap, attrs: [] };
}

export function computeYearRecap(year: number, settings: Settings, data: YearRecapData, now: Date = new Date()): YearRecap {
  const { acts, completions, todos, draws, cards, wishes, images } = data;
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const today = keyOf(now);
  const asOf = today > end ? end : today < start ? start : today;
  const names = settings.attributeNames as Record<AttributeId, string>;
  const includeSpecial = settings.summaryIncludeSpecial === true;

  const dk = (a: Activity) => keyOf(new Date(a.date));
  const inYear = (k: string) => k >= start && k <= end;

  // 起算日：这一年里才有第一条记录（任何记录，补记的也算——有它就说明那天之前没有空白可言）的，从那天算起
  const earliest = acts.reduce<string | null>((m, a) => { const k = dk(a); return m === null || k < m ? k : m; }, null);
  const spanStart = earliest && earliest > start && earliest <= asOf ? earliest : undefined;
  const spanDays = localDayNumber(noonOf(asOf)) - localDayNumber(noonOf(spanStart ?? start)) + 1;

  const yearActs = acts.filter(a => inYear(dk(a)));
  const included = yearActs.filter(a => includeActivity(a, includeSpecial)).sort(byDate);
  // 熬夜、记忆只认当时写下的：补记的时间是事后挑的
  const genuine = included.filter(a => !a.backfilled);
  // own：自己的记录（含待办打卡）；written：亲手写下的（「你写下了这一句」只能拿它）
  const own = genuine.filter(a => !a.category);
  const written = genuine.filter(isHandwritten);

  // ── 来过的日子 ──
  const { monthly, perDay, daysMap } = tally(year, included);
  const daysRecorded = perDay.size;
  let busiest: YearRecap['busiest'];
  for (const [k, n] of [...perDay].sort(([a], [b]) => a.localeCompare(b))) if (n >= 3 && (!busiest || n > busiest.count)) busiest = { date: k, count: n };

  let habit: YearRecap['habit'];
  const buckets: Record<string, number> = { 早上: 0, 中午: 0, 下午: 0, 晚上: 0, 深夜: 0 };
  for (const a of own) {
    const h = new Date(a.date).getHours();
    if (h >= 5 && h < 11) buckets.早上++; else if (h >= 11 && h < 14) buckets.中午++; else if (h >= 14 && h < 18) buckets.下午++; else if (h >= 18 && h < 23) buckets.晚上++; else buckets.深夜++;
  }
  const topBucket = Object.entries(buckets).sort((a, b) => b[1] - a[1])[0];
  if (own.length >= 5 && topBucket && topBucket[1] / own.length >= 0.4) {
    habit = { label: topBucket[0], pct: Math.round((topBucket[1] / own.length) * 100) };
  }

  // ── 最晚的一夜：23:00～次日 5:00 里最晚的一条；正零点多半是只挑了日期的，不算 ──
  let lateNight: YearRecap['lateNight'];
  let lateScore = -1;
  for (const a of written) {
    const d = new Date(a.date);
    const h = d.getHours(), m = d.getMinutes();
    if (!(h >= 23 || h < 5)) continue;
    if (h === 0 && m === 0 && d.getSeconds() === 0) continue;
    const score = (h < 5 ? h + 24 : h) * 60 + m;
    if (score >= lateScore) { lateScore = score; lateNight = { at: d.toISOString(), text: clip(a.description, 60) }; }
  }

  // ── 加点 ──
  const attrPts: Record<AttributeId, number> = { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 };
  const growth = Array.from({ length: 12 }, () => ATTRS.map(() => 0));
  for (const a of included) {
    const row = growth[new Date(a.date).getMonth()];
    ATTRS.forEach((k, i) => { const p = a.pointsAwarded?.[k] ?? 0; attrPts[k] += p; row[i] += p; });
  }
  const points = ATTRS.reduce((s, k) => s + attrPts[k], 0);
  const attrs = ATTRS.map(id => ({ id, name: names[id] ?? id, points: attrPts[id] }));
  const prevStart = `${year - 1}-01-01`, prevEnd = `${year - 1}-12-31`;
  const prevActs = acts.filter(a => { const k = dk(a); return k >= prevStart && k <= prevEnd && includeActivity(a, includeSpecial); });
  const prevPoints = prevActs.length ? prevActs.reduce((s, a) => s + pointsOf(a), 0) : undefined;

  // ── 没断过的日子：年内最长连续（按日历日，夏令时不断链）──
  // 口径与统计页 / 首页 / 成就一致：streakDates 只剔补记，不看「统计特殊条目」开关。
  // 以前这里另按总结的筛选口径算，同一个人统计页写 60 天、开场写 20 天。
  let streak: YearRecap['streak'];
  const nums = [...new Set(streakDates(yearActs).map(d => localDayNumber(d)))].sort((a, b) => a - b);
  let best = { len: 0, s: 0 };
  let run = { len: 0, s: 0 };
  for (let i = 0; i < nums.length; i++) {
    run = i > 0 && nums[i] - nums[i - 1] === 1 ? { len: run.len + 1, s: run.s } : { len: 1, s: nums[i] };
    if (run.len >= best.len) best = { ...run };
  }
  const comps = completions.filter(c => inYear(c.date) && c.count > 0);
  if (best.len >= 2) {
    const from = keyOfDayNumber(best.s), to = keyOfDayNumber(best.s + best.len - 1);
    // 那段日子里：一共记了几条；有没有哪件待办是（几乎）天天在做的
    const daysOf = new Map<string, Set<string>>();
    for (const c of comps) if (c.date >= from && c.date <= to) (daysOf.get(c.todoId) ?? daysOf.set(c.todoId, new Set()).get(c.todoId)!).add(c.date);
    const often = [...daysOf].map(([id, set]) => ({ title: todos.find(t => t.id === id)?.title, days: set.size }))
      .filter((x): x is { title: string; days: number } => !!x.title && x.days >= Math.max(3, best.len * 0.5))
      .sort((a, b) => b.days - a.days)[0];
    streak = {
      days: best.len, start: from, end: to,
      records: [...perDay].reduce((s, [k, n]) => (k >= from && k <= to ? s + n : s), 0),
      ...(often ? { todo: { title: clip(often.title, 14), days: often.days } } : {}),
    };
  }

  let todosStat: YearRecap['todos'];
  if (comps.length) {
    const byTodo = new Map<string, number>();
    for (const c of comps) byTodo.set(c.todoId, (byTodo.get(c.todoId) ?? 0) + c.count);
    const [topId, topN] = [...byTodo.entries()].sort((a, b) => b[1] - a[1])[0];
    const title = todos.find(t => t.id === topId)?.title;
    todosStat = { checkins: comps.reduce((s, c) => s + c.count, 0), top: title ? { title: clip(title, 16), count: topN } : undefined };
  }

  // ── 逆境试炼（第 38 批 y）：花了多少时间、几点、哪件事上；三场以上才给这张卡 ──
  let trial: YearRecap['trial'];
  const trials = yearActs.filter(a => trialOf(a)).sort(byDate);
  if (trials.length >= TRIAL_MIN_SESSIONS) {
    const d = digestTrials(trials);
    const top = topTrialTask(d, id => todos.find(t => t.id === id)?.title);
    const longest = trials.reduce((m, a) => (trialMinutes(a) > trialMinutes(m) ? a : m));
    const what = trialLabelOf(longest);
    if (d.minutes > 0) {
      trial = {
        minutes: d.minutes,
        sessions: d.sessions,
        passed: d.passed,
        hours: d.hours,
        ...(d.bestHour !== null ? { bestHour: d.bestHour } : {}),
        ...(top ? { top: { ...top, title: clip(top.title, 18) } } : {}),
        longest: { date: dk(longest), minutes: trialMinutes(longest), ...(what && what !== TRIAL_UNNAMED ? { title: clip(what, 18) } : {}) },
      };
    }
  }

  // ── 高光：亲手标了重要的、真走到头的事（愿望实现 / 大事收官 / 倒计时达成）先挑；不够三条再拿加点多的手写记录补 ──
  const scorer = makeHighlightScorer(included);
  const strong = included.filter(a => { const k = scorer.kind(a); return k === 'marked' || k === 'milestone'; });
  const first = pickSpread(strong, 3, scorer);
  const fill = first.length < 3
    ? pickSpread(included.filter(a => isHandwritten(a) && pointsOf(a) > 0 && !strong.includes(a)), 3 - first.length, scorer, first)
    : [];
  const picked = [...first, ...fill].sort(byDate);
  const highlights: YearRecapLine[] = picked.map(a => ({ date: dk(a), text: clip(a.description, 44), id: a.id }));

  // ── 配图：高光里的先，其余按新到旧，最多六条记录 ──
  const withImage = new Set(images.map(r => r.activityId));
  const photoIds: string[] = [];
  for (const a of [...picked, ...[...included].reverse()]) {
    if (withImage.has(a.id) && !photoIds.includes(a.id)) photoIds.push(a.id);
    if (photoIds.length >= 6) break;
  }

  // ── 倒计时（不含终端的 24h 小步卡） ──
  let countdown: YearRecap['countdown'];
  const cc = cards.filter(c => !c.terminal);
  const reached = cc
    .filter(c => c.archived && c.archivedAt && inYear(keyOf(new Date(c.archivedAt))) && (c.archiveReason === 'auto_date' || c.archiveReason === 'auto_todos'))
    .sort((a, b) => new Date(a.archivedAt!).getTime() - new Date(b.archivedAt!).getTime())
    .map(c => ({ title: clip(c.title, 18), date: keyOf(new Date(c.archivedAt!)), how: (c.archiveReason === 'auto_todos' ? 'todos' : 'date') as 'date' | 'todos' }));
  const created = cc.filter(c => inYear(keyOf(new Date(c.createdAt)))).length;
  // 还在倒数的：按生成这天算（一月里补写去年的，以前按 12/31 算，多出好几天）
  const upcoming = cc
    .filter(c => !c.archived && c.targetDate && c.targetDate > today)
    .sort((a, b) => a.targetDate!.localeCompare(b.targetDate!))[0];
  if (reached.length || created || upcoming) {
    countdown = {
      reached: reached.slice(-3),
      reachedCount: reached.length,
      created,
      next: upcoming
        ? { title: clip(upcoming.title, 18), days: localDayNumber(noonOf(upcoming.targetDate!)) - localDayNumber(noonOf(today)), date: upcoming.targetDate! }
        : undefined,
    };
  }

  // ── 天气（第 6 轮）：记录上存的当时天气，只在本机有；≥ 5 条才给这张卡 ──
  let weather: YearRecap['weather'];
  const ww = own.filter(a => !!a.weather?.icon);
  if (ww.length >= 5) {
    const count = (icons: string[]) => ww.filter(a => icons.includes(a.weather!.icon)).length;
    weather = {
      total: ww.length,
      rainy: count(['rain', 'heavy-rain', 'thunder']),
      snowy: count(['snow']),
      sunny: count(['clear-day', 'clear-night']),
    };
  }

  // ── 塔罗：次数 + 来得最勤的一张（同样多取后来的那张） ──
  let tarot: YearRecap['tarot'];
  const yd = draws.filter(d => inYear(d.date)).sort((a, b) => a.date.localeCompare(b.date));
  if (yd.length) {
    const freq = new Map<string, number>();
    for (const d of yd) freq.set(d.cardId, (freq.get(d.cardId) ?? 0) + 1);
    let top = yd[yd.length - 1].cardId;
    for (const d of yd) if ((freq.get(d.cardId) ?? 0) >= (freq.get(top) ?? 0)) top = d.cardId;
    tarot = { draws: yd.length, cardId: top, count: freq.get(top) ?? 1 };
  }

  // ── 愿望：实现了的；一个没实现就看这一年离它们近了多少 ──
  let wishStat: YearRecap['wishes'];
  const tops = wishes.filter(w => !w.parentId);
  const fulfilled: YearRecapLine[] = tops
    .filter(w => w.fulfilledAt && inYear(keyOf(new Date(w.fulfilledAt))))
    .sort((a, b) => new Date(a.fulfilledAt!).getTime() - new Date(b.fulfilledAt!).getTime())
    .map(w => ({ date: keyOf(new Date(w.fulfilledAt!)), text: clip(w.title, 18) }));
  const yStart = new Date(`${start}T00:00:00`).getTime();
  const yEnd = new Date(`${end}T23:59:59`).getTime();
  const closer = tops
    .filter(w => w.status === 'active' && !w.archivedAt)
    .map(w => {
      const hist = (w.progressHistory ?? []).filter(p => p && typeof p.pct === 'number' && !Number.isNaN(Date.parse(p.at)))
        .sort((a, b) => a.at.localeCompare(b.at));
      const within = hist.filter(p => { const t = Date.parse(p.at); return t >= yStart && t <= yEnd; });
      if (!within.length) {
        // 没有轨迹的：今年新许下、评估过的愿望，整段进度都是今年走的
        if (!hist.length && typeof w.progressPct === 'number' && w.progressPct > 0 && inYear(keyOf(new Date(w.createdAt)))) {
          return { title: clip(w.title, 18), gained: Math.round(w.progressPct), now: Math.round(w.progressPct) };
        }
        return null;
      }
      const before = hist.filter(p => Date.parse(p.at) < yStart).pop();
      const firstPoint = within[0];
      const startPct = before ? before.pct : Math.max(0, firstPoint.pct - (typeof firstPoint.delta === 'number' ? firstPoint.delta : firstPoint.pct));
      const endPct = within[within.length - 1].pct;
      const gained = Math.round(endPct - startPct);
      return gained > 0 ? { title: clip(w.title, 18), gained, now: Math.round(endPct) } : null;
    })
    .filter((x): x is { title: string; gained: number; now: number } => !!x)
    .sort((a, b) => b.gained - a.gained)
    .slice(0, 2);
  if (fulfilled.length || closer.length) wishStat = { fulfilled: fulfilled.slice(-3), fulfilledCount: fulfilled.length, closer };

  // ── 你的记忆：这一年写下的第一条和最近一条 ──
  // 优先亲手写的；一条手写的都没有才退到待办打卡、再退到全部——不拿「完成任务: 背单词」当「你写下的第一条」
  let memory: YearRecap['memory'];
  const [mem, sameClass]: [Activity[], (a: Activity) => boolean] = written.length
    ? [written, isHandwritten]
    : own.length ? [own, a => !a.category] : [genuine, () => true];
  if (mem.length) {
    const f = mem[0], l = mem[mem.length - 1];
    const earlier = acts.some(a => !a.backfilled && sameClass(a) && dk(a) < start);
    memory = {
      first: { date: dk(f), text: clip(f.description, 60) },
      last: { date: dk(l), text: clip(l.description, 60) },
      days: localDayNumber(l.date) - localDayNumber(f.date),
      records: mem.length,
      firstEver: !earlier,
      hand: mem === written,
    };
  }

  // ── 这一年的牌要看的另外两样：熬了几个夜、停过多久又回来 ──
  const lateNights = new Set(genuine.filter(a => { const h = new Date(a.date).getHours(); return h >= 23 || h < 4; })
    .map(a => keyOf(new Date(new Date(a.date).getTime() - 5 * 3600000)))).size;
  let gap: YearFacts['gap'];
  const litDays = [...perDay.keys()].sort();
  for (let i = 1; i < litDays.length; i++) {
    const n = localDayNumber(noonOf(litDays[i])) - localDayNumber(noonOf(litDays[i - 1])) - 1;
    if (n > (gap?.days ?? 0)) gap = { from: litDays[i - 1], days: n, after: litDays.slice(i).reduce((s, k) => s + perDay.get(k)!, 0) };
  }

  const recap: YearRecap = {
    v: 1,
    year,
    asOf,
    spanDays,
    spanStart,
    daysRecorded,
    records: included.length,
    monthly,
    habit,
    lateNight,
    points,
    attrs,
    prevPoints,
    streak,
    todos: todosStat,
    trial,
    highlights,
    photoIds,
    countdown,
    tarot,
    weather,
    wishes: wishStat,
    memory,
    daysMap,
    growth,
    busiest,
    stream: pickStream(written.length ? written : own, dk, memory ? [memory.first.text, memory.last.text] : []),
  };
  recap.card = pickYearCard(yearFactsOf(recap, { lateNights, gap }));
  return recap;
}

/**
 * 老存档补齐（第 38 批 bb）：那时候还没有「每天来没来、每月长了多少」这几样。
 * 数字一个都不改，只把缺的补上；而且本机的记录要跟那一年对得上（换了设备、删过很多记录的就不补，画得简单一点，不编）。
 */
export function fillYearRecap(old: YearRecap, fresh: YearRecap): YearRecap {
  if (old.daysMap && old.growth && old.stream && old.card) return old;
  const near = Math.abs(fresh.daysRecorded - old.daysRecorded) <= Math.max(3, old.daysRecorded * 0.05);
  const sameHi = old.highlights.length > 0 && old.highlights.every((h, i) => fresh.highlights[i]?.date === h.date);
  return {
    ...old,
    highlights: old.highlights.map((h, i) => (h.id || !sameHi ? h : { ...h, id: fresh.highlights[i].id })),
    streak: old.streak && fresh.streak && old.streak.start === fresh.streak.start && old.streak.end === fresh.streak.end ? { ...fresh.streak, ...old.streak } : old.streak,
    memory: old.memory && { ...old.memory, hand: old.memory.hand ?? (near ? fresh.memory?.hand : undefined) },
    daysMap: old.daysMap ?? (near ? fresh.daysMap : undefined),
    growth: old.growth ?? (near && fresh.points === old.points ? fresh.growth : undefined),
    busiest: old.busiest ?? (near ? fresh.busiest : undefined),
    stream: old.stream ?? (near ? fresh.stream : undefined),
    card: old.card ?? (near && fresh.card ? fresh.card : pickYearCard(yearFactsOf(old))),
  };
}

/** forAI（第 38 批 kk）：给写信的人看的那份，手机替他记的不在里面（healthBorn）；放给他自己看的开场照旧是全的 */
export async function buildYearRecap(year: number, settings: Settings, now: Date = new Date(), opts: { forAI?: boolean } = {}): Promise<YearRecap> {
  const [everyAct, everyCompletion, todos, draws, cards, wishes, withImage] = await Promise.all([
    db.activities.toArray(),
    db.todoCompletions.toArray(),
    db.todos.toArray(),
    db.dailyDivinations.toArray(),
    db.callingCards.toArray().catch(() => []),
    db.wishes.toArray().catch(() => []),
    // 只要知道哪几条记录有图：查索引就够了，不把缩略图整张整张读出来
    db.activityImages.orderBy('activityId').uniqueKeys().catch(() => []),
  ]);
  const acts = opts.forAI ? forOthers(everyAct) : everyAct, completions = opts.forAI ? completionsForOthers(everyCompletion, todos) : everyCompletion;
  return computeYearRecap(year, settings, { acts, completions, todos, draws, cards, wishes, images: withImage.map(k => ({ activityId: String(k) })) }, now);
}

/**
 * 没有信的年度存档用的正文（第 38 批 c）：没配 AI 服务、或者信没写成时，开场的数字也能单独存进归档。
 * 只把开场上的数字排成一段，不编任何评价；全在本机拼，不调 AI。
 * @copy
 */
export function composeLocalYearLetter(r: YearRecap): string {
  const md = (k: string) => { const d = noonOf(k); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  const rows: Array<[string, string]> = [];
  rows.push(['来过的日子', `${r.daysRecorded} 天（${r.spanStart ? `从${md(r.spanStart)}算起的 ` : ''}${r.spanDays} 天里）`]);
  rows.push(['记下的记录', `${r.records} 条`]);
  if (r.points > 0) {
    const top = [...r.attrs].sort((a, b) => b.points - a.points)[0];
    rows.push(['加点', `+${r.points}${top && top.points > 0 ? `，长得最多的是「${top.name}」+${top.points}` : ''}`]);
  }
  if (r.streak && r.streak.days >= 2) rows.push(['最长连续', `${r.streak.days} 天（${md(r.streak.start)}～${md(r.streak.end)}）`]);
  if (r.todos) rows.push(['待办打卡', `${r.todos.checkins} 次${r.todos.top ? `，最勤的是「${r.todos.top.title}」` : ''}`]);
  if (r.trial) rows.push(['逆境试炼', `${r.trial.sessions} 场，共 ${fmtMinutes(r.trial.minutes)}${r.trial.top ? `，花时间最多的是「${r.trial.top.title}」` : ''}`]);
  if (r.countdown) {
    const n = r.countdown.reachedCount ?? r.countdown.reached.length;
    if (n > 0) rows.push(['走到终点的倒计时', `${n} 个`]);
    else if (r.countdown.created > 0) rows.push(['立下的倒计时', `${r.countdown.created} 个`]);
  }
  if (r.wishes) {
    const n = r.wishes.fulfilledCount ?? r.wishes.fulfilled.length;
    if (n > 0) rows.push(['实现的愿望', `${n} 个`]);
  }
  if (r.tarot) rows.push(['抽过的牌', `${r.tarot.draws} 次`]);

  const out: string[] = [];
  out.push(`这是 ${r.year} 年的开场数字，统计到 ${md(r.asOf)}。这一份没有写信，只把数字留了下来。`);
  out.push('');
  out.push('| 这一年 | |');
  out.push('| --- | --- |');
  for (const [k, v] of rows) out.push(`| ${k} | ${v} |`);
  if (r.highlights.length) {
    out.push('');
    out.push('**高光时刻**');
    out.push('');
    for (const h of r.highlights) out.push(`- ${md(h.date)}　${h.text}`);
  }
  if (r.memory) {
    out.push('');
    out.push(`**${r.memory.firstEver ? '你写下的第一条' : '这一年的第一条'}**（${md(r.memory.first.date)}）`);
    out.push('');
    out.push(`> ${r.memory.first.text}`);
    if (r.memory.records > 1) {
      out.push('');
      out.push(`**最近的一条**（${md(r.memory.last.date)}）`);
      out.push('');
      out.push(`> ${r.memory.last.text}`);
    }
  }
  return out.join('\n');
}

/** 没有信的年度存档：风格那一栏记成这个 @copy */
export const LOCAL_RECAP_PRESET = { id: LOCAL_RECAP_ID, name: '只存了开场' } as const;
