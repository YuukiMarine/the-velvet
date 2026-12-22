/**
 * 年终总结开场的「摆城」和「说话」（第 38 批 bb）：都是纯函数，直接喂 YearRecap。
 * 钉住三件事：灯亮在真的来过的日子上；每句话里的数都来自这一年（名字、类比、月份没有写死的）；没有的就不提。
 */
import { describe, expect, it } from 'vitest';
import type { YearRecap } from '@/types';
import { buildYearModel, dayKey, grownAt, litUpTo } from '@/components/annual/art/model';
import { starTips } from '@/components/annual/art/figures';
import { viewOf } from '@/components/annual/art/kit';
import { growLabel, growPlace } from '@/components/annual/scenes';
import { type PageKey, type World, clauses, isFew, nextOf, posterFigs, posterTitle, recapPages, yearWords } from '@/components/annual/words';
import { timeLike } from '@/utils/timeLike';

const ATTRS = [['knowledge', '知识', 120], ['guts', '胆量', 40], ['dexterity', '灵巧', 60], ['kindness', '温柔', 30], ['charm', '魅力', 50]] as const;
const base = (over: Partial<YearRecap> = {}): YearRecap => ({
  year: 2026, generatedAt: '2026-12-24T12:00:00', asOf: '2026-12-24', spanDays: 358, daysRecorded: 200, records: 480, points: 300,
  attrs: ATTRS.map(([id, name, points]) => ({ id, name, points })), monthly: Array.from({ length: 12 }, () => 40), highlights: [], photoIds: [],
  ...over,
} as unknown as YearRecap);
const NOW = new Date(2026, 11, 24, 12);
const WORLDS: World[] = ['sea', 'tv', 'red'];
const say = (r: YearRecap, o: { now?: Date; world?: World; user?: string; writer?: string } = {}) => {
  const now = o.now ?? NOW;
  return yearWords(r, buildYearModel(r), { user: o.user, writer: o.writer ?? '馆长' }, o.world ?? 'sea', recapPages(r, now), now);
};
const strings = (x: unknown): string[] => (typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(strings) : x && typeof x === 'object' ? Object.values(x).flatMap(strings) : []);

describe('一天一扇窗', () => {
  it('有逐日的账：哪天来过就亮哪扇，闰年多一扇', () => {
    const map = Array.from({ length: 365 }, (_, i) => (i % 3 === 0 ? '2' : '0')).join('');
    const M = buildYearModel(base({ daysMap: map }));
    expect(M.real).toBe(true);
    expect(M.days).toHaveLength(365);
    expect(M.days.filter(c => c.on)).toHaveLength(122);
    expect(M.visit.reduce((s, n) => s + n, 0)).toBe(122);
    expect(litUpTo(M, 365)).toBe(122);
    expect(litUpTo(M, 1)).toBe(1);
    expect(dayKey(2026, M.days[59])).toBe('2026-03-01');
    const leap = buildYearModel(base({ year: 2028, asOf: '2028-12-24', daysMap: '1'.repeat(366) }));
    expect(leap.real).toBe(true);
    expect(leap.dim[1]).toBe(29);
    expect(leap.days.every(c => c.on)).toBe(true);
  });

  it('老存档没有逐日的账：按每月的条数撒开，不早于来的那天、不晚于统计那天，也不假装知道是哪几天', () => {
    const monthly = [0, 0, 0, 0, 0, 0, 0, 0, 12, 6, 4, 2];
    const M = buildYearModel(base({ spanStart: '2026-09-12', daysRecorded: 12, records: 24, monthly }));
    expect(M.real).toBe(false);
    const on = M.days.filter(c => c.on).map(c => dayKey(2026, c));
    expect(on.length).toBeGreaterThanOrEqual(10);
    expect(on.length).toBeLessThanOrEqual(14);
    expect(on.every(k => k >= '2026-09-12' && k <= '2026-12-24')).toBe(true);
    expect(M.visit.slice(0, 8)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    // 图例也跟着改口
    expect(say(base({ spanStart: '2026-09-12', daysRecorded: 12, records: 60, monthly })).days.key).toContain('灯越密');
  });

  it('没断过的那段整段都亮着；最晚那一夜找得到自己的窗', () => {
    const M = buildYearModel(base({ daysMap: '0'.repeat(365), streak: { days: 5, start: '2026-02-26', end: '2026-03-02' }, lateNight: { at: '2026-08-17T03:42:00', text: '画完了' } }));
    expect(M.streak).toEqual({ a: 56, b: 60 });
    expect(M.days.slice(56, 61).every(c => c.on)).toBe(true);
    expect(M.night).toBe(228);
    expect(M.days[228]).toMatchObject({ m: 7, d: 17, on: true });
    // 不在这一年里的（跨年那晚）就不点
    expect(buildYearModel(base({ lateNight: { at: '2027-01-01T00:20:00', text: '跨年' } })).night).toBeNull();
  });

  it('五项一个月一圈：累计对得上；没有每月的账就只有最外面一圈', () => {
    const growth = Array.from({ length: 12 }, (_, m) => (m >= 8 ? [10, 2, 3, 0, 1] : [0, 0, 0, 0, 0]));
    const attrs = ATTRS.map(([id, name], i) => ({ id, name, points: growth.reduce((s, row) => s + row[i], 0) }));
    const M = buildYearModel(base({ growth, attrs, points: 64 }));
    expect([M.rings, M.firstRing, M.lastRing]).toEqual([true, 9, 12]);
    expect(M.attrs[0].cum.slice(7)).toEqual([0, 10, 20, 30, 40]);
    expect(grownAt(M.attrs[0], 12)).toBe(40);
    expect(grownAt(M.attrs[0], 9.5)).toBe(15);
    expect(M.vmax).toBe(40);
    const old = buildYearModel(base());
    expect([old.rings, old.firstRing, old.lastRing]).toEqual([false, 12, 12]);
    expect(grownAt(old.attrs[0], 12)).toBe(120);
  });
});

describe('五项长成的那颗星（黄）', () => {
  /** 每月按 w 的比例长，五项各长 points */
  const grown = (points: number[], w = [3, 3, 5, 5, 7, 9, 8, 20, 18, 10, 5, 7]) => {
    const all = w.reduce((s, n) => s + n, 0);
    return buildYearModel(base({ attrs: points.map((p, i) => ({ id: ATTRS[i][0], name: ATTRS[i][1], points: p })), growth: w.map(n => points.map(p => (p * n) / all)) } as never));
  };
  const YEARS = { 差得多: grown([633, 118, 183, 105, 107]), 差不多: grown([120, 104, 131, 96, 112]), 只有一样: grown([300, 0, 0, 0, 0]), 底下最长: grown([10, 20, 310, 290, 15]), 两边最长: grown([5, 400, 8, 6, 380]), 才一圈: grown([6, 3, 4, 2, 1], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]), 没有每月的账: buildYearModel(base()) };

  it('再偏科也是一颗星：最短的角不短于最长的五成八；一个月比一个月大，不会缩回去', () => {
    for (const [name, M] of Object.entries(YEARS)) {
      const last = starTips(M, 12);
      expect(Math.max(...last), name).toBeCloseTo(138, 5);
      expect(Math.min(...last), name).toBeGreaterThanOrEqual(138 * 0.58 - 1e-6);
      for (let m = 1; m <= 12; m++) starTips(M, m).forEach((r, i) => expect(r, `${name} ${m} 月`).toBeGreaterThanOrEqual(starTips(M, m - 1)[i] - 1e-9));
    }
  });

  it('名牌：不出屏、不互相碰、不盖住星尖、不掉进底下那块板子（各种屏高、长短名字）', () => {
    for (const [vw, vh] of [[390, 844], [360, 640], [375, 667], [430, 932], [412, 915], [1280, 800], [844, 390]] as const) {
      const V = viewOf(vw, vh), { gy, gk } = growPlace('tv', V);
      for (const [name, M] of Object.entries(YEARS)) for (const half of [24, 42, 72]) {
        const at = M.attrs.map((_, i) => growLabel('tv', M, i, V, half)), tips = starTips(M, 12), tag = `${vw}×${vh} ${name} 半宽 ${half}`;
        at.forEach((p, i) => {
          expect(p.left - half, tag).toBeGreaterThanOrEqual(7.9);
          expect(p.left + half, tag).toBeLessThanOrEqual(382.1);
          expect(p.top - 14, tag).toBeGreaterThanOrEqual(198); // 标题底下
          expect(p.top + 14, tag).toBeLessThanOrEqual(572 + V.dk * 0.85); // 板子上沿
          // 每个角的尖都露在外头
          tips.forEach((r, j) => {
            const a = -Math.PI / 2 + (j * Math.PI * 2) / 5, x = 195 + Math.cos(a) * (r - 7) * gk, y = gy + Math.sin(a) * (r - 7) * gk;
            expect(Math.abs(x - p.left) < half && Math.abs(y - p.top) < 14, `${tag}：${i} 盖住了 ${j}`).toBe(false);
          });
          at.slice(0, i).forEach(q => expect(Math.abs(q.left - p.left) < half * 2 && Math.abs(q.top - p.top) < 28, tag).toBe(false));
        });
      }
    }
  });
});

describe('每一页的话', () => {
  it('来过的日子：那句话、灯最密的月份、几点亮的，都从这一年来', () => {
    const map = Array.from({ length: 365 }, (_, i) => (i >= 212 && i < 243 ? '3' : i % 4 === 0 ? '1' : '0')).join('');
    for (const world of WORLDS) {
      const w = say(base({ daysMap: map, habit: { label: '晚上', pct: 58 } as never }), { world });
      expect(w.days.lead).toEqual(['你的每一次前行，', '都会照亮前方的路。']);
      expect(w.days.s2).toBe('八月的灯最密，多半是晚上亮的。');
      expect(w.days.num).toBe(200);
    }
    expect(say(base({ daysMap: map, habit: { label: '早上', pct: 44 } as never })).days.s2).toBe('八月的灯最密，常常是早上亮的。');
  });

  it('努力的痕迹：有几圈就是那句「就在此刻，见证你的成长」；只有一圈、没有每月的账各有说法', () => {
    const grow = (from: number, to = 11) => Array.from({ length: 12 }, (_, m) => (m >= from && m <= to ? [m + 1, 0, 0, 0, 0] : [0, 0, 0, 0, 0]));
    // 哪个月开始长的、当年看还是过后重温，都是同一句
    for (const w of [say(base({ growth: grow(0) })), say(base({ growth: grow(8) })), say(base({ growth: grow(0, 10) }), { now: new Date(2027, 4, 3, 12) })]) {
      expect(w.growth.lead).toEqual(['就在此刻，', '见证你的成长。']);
      expect(w.growth.note).toBe('一圈是一个月');
    }
    const one = say(base({ growth: grow(11) })).growth;
    expect(one.lead).toEqual(['第一圈，', '已经画下来了。']);
    expect(one.s2).toBe('明年这时候，圈就多了。');
    expect(say(base({ growth: grow(0) })).growth.s2).toBe('长得最多的是十二月，一个月 +12。');
    // 没有每月的账：不提圈
    const none = say(base()).growth;
    expect([none.lead.join(''), none.note, none.s2]).toEqual(['这一年，五样各长了这么多。', '', '']);
  });

  it('比去年多了才提，少了不提；并列第一说一样快；属性用客人自己改过的名字', () => {
    expect(say(base({ prevPoints: 200 })).growth.s2).toBe('全年比去年多了 100 点。');
    expect(say(base({ prevPoints: 900 })).growth.s2).toBe('');
    const attrs = [['knowledge', '学识', 80], ['guts', '勇气', 80], ['dexterity', '手艺', 10], ['kindness', '体贴', 5], ['charm', '气场', 0]].map(([id, name, points]) => ({ id, name, points }));
    expect(say(base({ attrs: attrs as never })).growth.s1).toBe('学识和勇气长得一样快，都是 +80。');
  });

  it('试炼：类比按分钟数去表里找，不是写死的一句', () => {
    const seen = new Set<string>();
    for (const minutes of [35, 90, 300, 540, 47 * 60, 45 * 60, 200 * 60]) {
      const w = say(base({ trial: { minutes, sessions: 10, passed: 8, hours: Array.from({ length: 24 }, () => 0) } as never })).trial;
      expect(w.s1).toBe(timeLike(minutes)!.text);
      expect([w.num, w.unit]).toEqual(minutes >= 600 ? [Math.floor(minutes / 60), '小时'] : [minutes, '分钟']);
      seen.add(w.s1);
    }
    expect(seen.size).toBe(7);
    const all = say(base({ trial: { minutes: 700, sessions: 9, passed: 9, bestHour: 9, longest: { minutes: 90 }, top: { title: '毕业论文', minutes: 90 } } as never })).trial;
    expect(all.facts.map(f => f.small)).toEqual(['场场都走满了', '你坐得最稳', '最长的一场']);
    expect(all.s2).toBe('其中 1 小时 30 分给了「毕业论文」。');
  });

  it('试炼：几乎都给了一件事时不说「其中」，报出来的数永远不会比大字还大', () => {
    const top = (minutes: number, mine: number) => say(base({ trial: { minutes, sessions: 9, passed: 9, longest: { minutes: 90 }, top: { title: '毕业论文', minutes: mine } } as never })).trial;
    expect(top(3050, 3050).s2).toBe('全都给了「毕业论文」。');
    expect(top(3050, 3010).s2).toBe('差不多都给了「毕业论文」。');
    expect(top(3050, 1800).s2).toBe('其中 30 小时给了「毕业论文」。');
    for (let all = 600; all < 9000; all += 37) for (const f of [0.2, 0.5, 0.8, 0.89, 0.8999]) {
      const mine = Math.floor(all * f), w = top(all, mine);
      expect(w.s2.startsWith('其中')).toBe(true);
      expect(mine).toBeLessThanOrEqual(w.num * 60);
    }
  });

  it('封面看哪天打开；半路来的按来的那天说；没起名字就说「你」', () => {
    const lead = (now: Date) => say(base(), { now }).cover.lead.join('');
    expect(lead(NOW)).toBe('今年，只剩最后几天了。');
    expect(lead(new Date(2026, 11, 31, 9))).toBe('今年，只剩今天了。');
    expect(lead(new Date(2027, 0, 2, 9))).toBe('去年已经过完了。');
    expect(lead(new Date(2027, 5, 2, 9))).toBe('翻回去，看看 2026 年。');
    expect(say(base({ spanStart: '2026-09-12', records: 24 })).cover.below).toEqual(['你是 9 月 12 日来的。', '从那天起的 24 条，都在这儿。']);
    expect(say(base()).cover.tag).toBe('你的 2026');
    expect(say(base(), { user: ' 阿岚 ' }).cover.tag).toBe('阿岚的 2026');
  });

  it('没断过的一段：到现在还没断的、天天勾同一件的、只是记得勤的，各说各的；没有的换成勾掉的待办', () => {
    const st = (over: object) => say(base({ streak: { days: 20, start: '2026-08-03', end: '2026-08-22', ...over } as never, todos: { checkins: 300, top: { title: '背单词', count: 120 } } as never })).streak;
    expect(st({ end: '2026-12-24' }).s2).toBe('到现在也没断。');
    expect(st({ todo: { title: '背单词', days: 19 } }).s2).toBe('那阵子，你每天都在「背单词」。');
    expect(st({ todo: { title: '背单词', days: 12 } }).s2).toBe('那阵子，「背单词」你勾了 12 天。');
    expect(st({ records: 33 }).s2).toBe('那些天，一共记了 33 条。');
    expect(st({ records: 11 }).s2).toBe('');
    expect(st({}).s1).toBe('8 月 3 日到 8 月 22 日。');
    const w = say(base({ streak: { days: 2, start: '2026-08-03', end: '2026-08-04' }, todos: { checkins: 9 } as never })).streak;
    expect([w.thread, w.num, w.unit, w.tag]).toEqual([false, 9, '次', '勾掉的待办']);
  });

  it('还在等的那件按今天现算：明天、今天都说得对，日子过了就不提', () => {
    const r = base({ countdown: { reached: [], next: { title: '答辩', date: '2027-01-23', days: 30 } } as never });
    expect(nextOf(r, NOW)).toEqual({ title: '答辩', days: 30 });
    const when = (now: Date) => say(r, { now }).wait.next?.when;
    expect(when(NOW)).toBe('还有 30 天');
    expect(when(new Date(2027, 0, 22, 23))).toBe('就在明天');
    expect(when(new Date(2027, 0, 23, 1))).toBe('就是今天');
    expect(nextOf(r, new Date(2027, 0, 24, 1))).toBeNull();
    expect(recapPages(r, new Date(2027, 0, 24, 1))).not.toContain('wait');
  });

  it('只放有内容的页；记得少的人换一套不催人的说法', () => {
    expect(recapPages(base({ records: 0, daysRecorded: 0, points: 0 }), NOW)).toEqual(['cover', 'letter']);
    expect(recapPages(base({ card: { id: 'hermit', why: '。' } }), NOW)).toEqual(['cover', 'days', 'growth', 'arcana', 'letter']);
    const few = base({ records: 24, daysRecorded: 9 });
    expect(isFew(few)).toBe(true);
    expect(say(few).days.s1).toBe('灯不算多，每一盏都是你自己点的。');
    expect(say(few).cover.length).toBe('不到一分钟');
  });

  it('随便什么样的一年：三套世界里都没有空洞的字，也不说「守住」', () => {
    let s = 11;
    const rnd = (n: number) => { s = (s * 16807) % 2147483647; return s % n; }, maybe = <T,>(v: T) => (rnd(2) ? v : undefined);
    const all: PageKey[] = ['cover', 'days', 'streak', 'night', 'growth', 'trial', 'high', 'wait', 'weather', 'memory', 'arcana', 'letter'];
    for (let i = 0; i < 400; i++) {
      const points = ATTRS.map(() => rnd(200));
      const r = base({
        records: rnd(700), daysRecorded: rnd(300), points: points.reduce((a, b) => a + b, 0), attrs: ATTRS.map(([id, name], k) => ({ id, name, points: points[k] })), prevPoints: maybe(rnd(900)),
        monthly: Array.from({ length: 12 }, () => rnd(60)), daysMap: maybe(Array.from({ length: 365 }, () => String(rnd(4))).join('')), growth: maybe(Array.from({ length: 12 }, () => ATTRS.map(() => rnd(30)))),
        spanStart: maybe('2026-05-04'), habit: maybe({ label: ['早上', '中午', '下午', '晚上', '深夜'][rnd(5)], pct: 40 + rnd(60) } as never),
        streak: maybe({ days: 2 + rnd(40), start: '2026-06-01', end: '2026-07-10', records: maybe(rnd(90)) } as never), todos: maybe({ checkins: rnd(400), top: maybe({ title: '跑步', count: rnd(200) }) } as never),
        lateNight: maybe({ at: `2026-08-17T0${rnd(5)}:42:00`, text: '画完了' }), weather: maybe({ total: 40, rainy: rnd(20), snowy: rnd(5), sunny: rnd(20) }),
        trial: maybe({ minutes: 25 + rnd(9000), sessions: 1 + rnd(90), passed: rnd(2), bestHour: maybe(rnd(24)) } as never), highlights: Array.from({ length: rnd(4) }, () => ({ date: '2026-03-14', text: '去看海' })),
        memory: maybe({ first: { date: '2026-01-01', text: '一' }, last: { date: '2026-12-23', text: '二' }, days: rnd(356), records: 1 + rnd(600), hand: maybe(false) } as never),
        tarot: maybe({ draws: rnd(90), cardId: 'star', count: rnd(9) } as never), card: { id: 'hermit', why: '一个人提着灯。' },
      });
      const now = [NOW, new Date(2027, 0, 3), new Date(2028, 3, 3)][rnd(3)], pages = recapPages(r, now);
      expect(pages).toEqual(all.filter(p => pages.includes(p)));
      for (const world of WORLDS) {
        const text = strings(say(r, { now, world, user: maybe('阿岚') }));
        for (const x of text) expect(x).not.toMatch(/undefined|NaN|null|Infinity|守住|黑猫|小满|「」/);
      }
    }
  });

  it('断行：在标点后面切开，拼回去一个字不少', () => {
    for (const x of ['终于把第三章的图全部重画完了。窗外已经有鸟叫了。', '没有标点', '', '……好', '「背单词」，勾了 3 次！还有？', '。。']) expect(clauses(x).join('')).toBe(x);
    expect(clauses('新年第一天，下楼走了两圈。')).toEqual(['新年第一天，', '下楼走了两圈。']);
  });
});

describe('存成一张图', () => {
  it('只有数字，最多四个；有什么放什么', () => {
    const r = base({ trial: { minutes: 47 * 60 } as never, highlights: [{ date: '2026-03-14', text: '这句不能出现在图上' }] as never });
    expect(posterFigs(r).map(f => `${f.n}${f.unit}`)).toEqual(['200天', '480条', '47小时', '+300点']);
    expect(JSON.stringify(posterFigs(r))).not.toContain('这句');
    expect(posterFigs(base({ trial: { minutes: 45 } as never, points: 0 })).map(f => f.unit)).toEqual(['天', '条', '分钟']);
    expect(posterFigs(base({ records: 0, daysRecorded: 0, points: 0 }))).toEqual([]);
    expect([posterTitle('阿岚'), posterTitle('  '), posterTitle()]).toEqual(['阿岚的一年', '我的一年', '我的一年']);
  });
});
