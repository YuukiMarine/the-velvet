/**
 * 年度开场的数字（第 38 批 c）：computeYearRecap 是纯函数，直接喂数据。
 * 这里钉住年底前那轮审阅改掉的口径——高光不被系统条目刷屏、年中才来的客人不算缺席、
 * 连续天数与统计页同口径、「你写下的」只拿亲手写的、总数不再封顶三条。
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/db', () => ({ db: {} }));

import type { Activity, CallingCard, DailyDivination, PeriodSummary, Settings, Todo, TodoCompletion, Wish } from '@/types';
import { computeYearRecap, composeLocalYearLetter, fillYearRecap, shortLine, yearGlance, type YearRecapData } from '@/utils/yearRecap';
import {
  LOCAL_RECAP_ID, annualPromptYear, annualSummaryOf, annualTeaserYear, annualWindowYear, annualWorthTelling, makeHighlightScorer, pickTopActivities,
} from '@/utils/summaryAI';
import { calcMaxStreak, streakDates } from '@/utils/streak';

const settings = (over: Partial<Settings> = {}): Settings => ({
  attributeNames: { knowledge: '知识', guts: '勇气', dexterity: '灵巧', kindness: '体贴', charm: '魅力' },
  summaryIncludeSpecial: false,
  ...over,
} as unknown as Settings);

let seq = 0;
type ActOpts = Partial<Pick<Activity, 'method' | 'important' | 'category' | 'backfilled' | 'weather' | 'fromHealth'>> & { pts?: Partial<Activity['pointsAwarded']> };
function act(date: Date, description: string, o: ActOpts = {}): Activity {
  const { pts, ...rest } = o;
  return {
    id: `a${++seq}`,
    userId: 'u',
    date,
    description,
    pointsAwarded: { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0, ...pts },
    method: 'local',
    ...rest,
  };
}
const at = (y: number, m: number, d: number, h = 10, min = 0) => new Date(y, m - 1, d, h, min, 7);
const data = (over: Partial<YearRecapData>): YearRecapData => ({
  acts: [], completions: [], todos: [], draws: [], cards: [], wishes: [], images: [], ...over,
});
const NOW = at(2026, 12, 24, 12);

describe('年度入口的日期窗口', () => {
  it('入口：12/24～12/31 写今年，一月整月写去年', () => {
    expect(annualWindowYear(at(2026, 12, 23, 23, 59))).toBeNull();
    expect(annualWindowYear(at(2026, 12, 24, 0, 0))).toBe(2026);
    expect(annualWindowYear(at(2026, 12, 31, 23, 59))).toBe(2026);
    expect(annualWindowYear(at(2027, 1, 1, 0, 0))).toBe(2026);
    expect(annualWindowYear(at(2027, 1, 8))).toBe(2026);
    expect(annualWindowYear(at(2027, 1, 31, 23, 59))).toBe(2026);
    expect(annualWindowYear(at(2027, 2, 1, 0, 0))).toBeNull();
    expect(annualWindowYear(at(2026, 12, 19))).toBeNull();
  });

  it('主动提醒只在头两周：12/24～1/7', () => {
    expect(annualPromptYear(at(2026, 12, 23))).toBeNull();
    expect(annualPromptYear(at(2026, 12, 24))).toBe(2026);
    expect(annualPromptYear(at(2027, 1, 7, 23, 59))).toBe(2026);
    expect(annualPromptYear(at(2027, 1, 8, 0, 0))).toBeNull();
  });

  it('预告：12/1～12/23', () => {
    expect(annualTeaserYear(at(2026, 11, 30))).toBeNull();
    expect(annualTeaserYear(at(2026, 12, 1))).toBe(2026);
    expect(annualTeaserYear(at(2026, 12, 19))).toBe(2026);
    expect(annualTeaserYear(at(2026, 12, 23, 23, 59))).toBe(2026);
    expect(annualTeaserYear(at(2026, 12, 24))).toBeNull();
    expect(annualTeaserYear(at(2027, 1, 3))).toBeNull();
  });
});

describe('亮点打分', () => {
  it('回归 / 逆流不当亮点；例行打卡不靠「重要」上位；只做过一两次的重要待办算亲手标的', () => {
    const ret = act(at(2026, 4, 2), '你时隔 21 天重新叩响了靛蓝色房间的房门，第 1 次回到了更生的旅途上。', { important: true, category: 'return' });
    const counter = act(at(2026, 3, 18), '逆流 魅力 -1（连日无增长）', { category: 'countercurrent', pts: { charm: -1 } });
    const fined = act(at(2026, 3, 19), '试炼没走满 魅力 -1（背单词：约好 45 分钟，走了 12 分钟）', { category: 'trial_fine', pts: { charm: -1 } });
    const daily = Array.from({ length: 5 }, (_x, i) => act(at(2026, 1, i + 1), '完成任务: 背单词', { method: 'todo', important: true, pts: { knowledge: 3 } }));
    const oneOff = act(at(2026, 6, 30), '完成任务: 交论文终稿', { method: 'todo', important: true, pts: { knowledge: 5 } });
    const own = act(at(2026, 5, 20), '第一次上台讲了十分钟', { important: true, pts: { guts: 4 } });
    const wish = act(at(2026, 9, 9), '愿望实现：去看一次海', { important: true, category: 'wish_fulfilled' });
    const level = act(at(2026, 2, 2), '知识升到 Lv.3', { category: 'level_up' });
    const buddy = act(at(2026, 6, 5), '与「阿青」闲聊', { category: 'confidant', important: true, pts: { kindness: 2 } });
    const plain = act(at(2026, 7, 7), '读完了一本书', { pts: { knowledge: 6 } });
    const all = [ret, counter, fined, ...daily, oneOff, own, wish, level, buddy, plain];
    const sc = makeHighlightScorer(all);

    expect(sc.kind(ret)).toBe('skip');
    expect(sc.kind(counter)).toBe('skip');
    expect(sc.kind(fined)).toBe('skip');
    expect(sc.score(ret)).toBeLessThan(0);
    expect(sc.kind(daily[0])).toBe('plain');
    expect(sc.kind(oneOff)).toBe('marked');
    expect(sc.kind(own)).toBe('marked');
    expect(sc.kind(wish)).toBe('milestone');
    expect(sc.kind(level)).toBe('system');
    expect(sc.kind(buddy)).toBe('plain');
    expect(sc.kind(plain)).toBe('plain');
    // 亲手写的重要 > 一次性的重要待办 > 真里程碑 > 系统里程碑 > 普通
    expect(sc.score(own)).toBeGreaterThan(sc.score(oneOff));
    expect(sc.score(oneOff)).toBeGreaterThan(sc.score(wish));
    expect(sc.score(wish)).toBeGreaterThan(sc.score(level));
    expect(sc.score(level)).toBeGreaterThan(sc.score(plain));
    // 逆流的负分不会把分数拉成负的以外的怪值
    expect(sc.score(act(at(2026, 8, 1), '淋了一场雨', { pts: { charm: -2 } }))).toBe(0);
  });

  it('pickTopActivities：同一句话只要一次，结果按时间排', () => {
    const daily = Array.from({ length: 30 }, (_x, i) => act(at(2026, 1, i + 1), '完成任务: 背单词', { method: 'todo', important: true, pts: { knowledge: 3 } }));
    const a = act(at(2026, 1, 20), '第一次跑完五公里', { important: true, pts: { guts: 3 } });
    const b = act(at(2026, 1, 5), '搬了新家', { pts: { charm: 8 } });
    const top = pickTopActivities([...daily, a, b], 3);
    expect(new Set(top.map(x => x.description)).size).toBe(3);
    expect(top.map(x => x.description)).toContain('第一次跑完五公里');
    expect(top.map(x => x.description)).toContain('搬了新家');
    expect(top.filter(x => x.description === '完成任务: 背单词')).toHaveLength(1);
    const times = top.map(x => x.date.getTime());
    expect([...times].sort((x, y) => x - y)).toEqual(times);
  });
});

describe('computeYearRecap：高光', () => {
  it('四件亲手标重要的大事 + 三次回归 → 高光里没有回归条目', () => {
    const acts = [
      act(at(2026, 2, 14), '第一次自己做了一桌菜', { important: true, pts: { dexterity: 3 } }),
      act(at(2026, 5, 3), '拿到了驾照', { important: true, pts: { guts: 5 } }),
      act(at(2026, 8, 21), '和老朋友和好了', { important: true, pts: { kindness: 4 } }),
      act(at(2026, 11, 2), '第一次公开演讲', { important: true, pts: { charm: 5 } }),
      act(at(2026, 4, 2), '你时隔 21 天重新叩响了靛蓝色房间的房门，第 1 次回到了更生的旅途上。', { important: true, category: 'return' }),
      act(at(2026, 7, 15), '你时隔 30 天重新叩响了靛蓝色房间的房门，第 2 次回到了更生的旅途上。', { important: true, category: 'return' }),
      act(at(2026, 11, 11), '你时隔 16 天重新叩响了靛蓝色房间的房门，第 3 次回到了更生的旅途上。', { important: true, category: 'return' }),
    ];
    const r = computeYearRecap(2026, settings(), data({ acts }), NOW);
    expect(r.highlights).toHaveLength(3);
    for (const h of r.highlights) expect(h.text).not.toMatch(/叩响/);
    // 按时间排
    expect(r.highlights.map(h => h.date)).toEqual([...r.highlights.map(h => h.date)].sort());
  });

  it('标了重要的每日待办刷不进高光；不够三条时拿加点多的手写记录补', () => {
    const daily = Array.from({ length: 200 }, (_x, i) => act(new Date(2026, 0, 1 + i, 21, 0, 7), '完成任务: 背单词', { method: 'todo', important: true, pts: { knowledge: 3 } }));
    const big = act(at(2026, 3, 9), '搬进了新家', { important: true, pts: { charm: 2 } });
    const p1 = act(at(2026, 6, 6), '跑完了半程马拉松', { pts: { guts: 9 } });
    const p2 = act(at(2026, 9, 1), '写完了毕业论文初稿', { pts: { knowledge: 8 } });
    const p3 = act(at(2026, 9, 2), '随手记一笔', { pts: { knowledge: 1 } });
    const r = computeYearRecap(2026, settings(), data({ acts: [...daily, big, p1, p2, p3] }), NOW);
    expect(r.highlights.map(h => h.text)).toEqual(['搬进了新家', '跑完了半程马拉松', '写完了毕业论文初稿']);
  });

  it('同一个月的事别挤在一起：有得选时一个月一条；亲手标重要的不会被别的月份的普通记录挤掉', () => {
    const march = [1, 2, 3].map(d => act(at(2026, 3, d), `三月的大事 ${d}`, { important: true, pts: { guts: d } }));
    const july = act(at(2026, 7, 7), '倒计时达成：考研初试', { important: true, category: 'calling_card_clear' });
    const plain = act(at(2026, 10, 10), '十月随手一记', { pts: { knowledge: 9 } });
    const r = computeYearRecap(2026, settings(), data({ acts: [...march, july, plain] }), NOW);
    const texts = r.highlights.map(h => h.text);
    expect(texts).toHaveLength(3);
    expect(texts).toContain('倒计时达成：考研初试');
    expect(texts).not.toContain('十月随手一记');
    expect(texts.filter(t => t.startsWith('三月的大事'))).toHaveLength(2);
  });

  it('一条重要的都没有：挑加点最多的手写记录，不拿待办打卡凑数', () => {
    const acts = [
      act(at(2026, 1, 3), '完成任务: 拉伸', { method: 'todo', pts: { dexterity: 9 } }),
      act(at(2026, 2, 3), '画了一幅画', { pts: { dexterity: 4 } }),
      act(at(2026, 3, 3), '没有加点的一条'),
    ];
    const r = computeYearRecap(2026, settings(), data({ acts }), NOW);
    expect(r.highlights.map(h => h.text)).toEqual(['画了一幅画']);
  });
});

describe('computeYearRecap：来过的日子', () => {
  it('年中才开始用：从第一条记录那天算起', () => {
    const acts = Array.from({ length: 71 }, (_x, i) => act(new Date(2026, 8, 10 + i, 9, 0, 7), `第 ${i + 1} 天`));
    const r = computeYearRecap(2026, settings(), data({ acts }), NOW);
    expect(r.spanStart).toBe('2026-09-10');
    // 9/10～12/24：21 + 31 + 30 + 24
    expect(r.spanDays).toBe(106);
    expect(r.daysRecorded).toBe(71);
    expect(r.asOf).toBe('2026-12-24');
  });

  it('往年就在用的：仍从 1 月 1 日算，不带 spanStart', () => {
    const acts = [act(at(2025, 11, 2), '去年的一条'), act(at(2026, 6, 1), '今年的一条')];
    const r = computeYearRecap(2026, settings(), data({ acts }), NOW);
    expect(r.spanStart).toBeUndefined();
    expect(r.spanDays).toBe(358);
  });

  it('1 月 1 日就有记录、空库：都不带 spanStart', () => {
    expect(computeYearRecap(2026, settings(), data({ acts: [act(at(2026, 1, 1), '元旦')] }), NOW).spanStart).toBeUndefined();
    const empty = computeYearRecap(2026, settings(), data({}), NOW);
    expect(empty.spanStart).toBeUndefined();
    expect(empty.records).toBe(0);
    expect(empty.highlights).toEqual([]);
    expect(empty.memory).toBeUndefined();
  });

  it('过了年再生成：截止日是 12/31，整年 365 天', () => {
    const r = computeYearRecap(2026, settings(), data({ acts: [act(at(2025, 3, 3), '早就来了'), act(at(2026, 3, 3), '一条')] }), at(2027, 1, 5));
    expect(r.asOf).toBe('2026-12-31');
    expect(r.spanDays).toBe(365);
    // 2027 年的记录不算进去
    const r2 = computeYearRecap(2026, settings(), data({ acts: [act(at(2025, 3, 3), 'x'), act(at(2026, 12, 31, 23, 59), '年末'), act(at(2027, 1, 1, 0, 0), '新年')] }), at(2027, 1, 5));
    expect(r2.records).toBe(1);
  });
});

describe('computeYearRecap：没断过的日子', () => {
  it('和统计页同一口径：只有特殊条目的日子也算、补记不算', () => {
    const acts: Activity[] = [];
    for (let i = 0; i < 60; i++) {
      const d = new Date(2026, 2, 1 + i, 20, 0, 7);
      // 第 21、41 天只有系统条目（升级）；其余是手写
      if (i === 20 || i === 40) acts.push(act(d, '知识升到 Lv.2', { category: 'level_up' }));
      else acts.push(act(d, `第 ${i + 1} 天`));
    }
    const r = computeYearRecap(2026, settings(), data({ acts }), NOW);
    expect(r.streak?.days).toBe(60);
    expect(r.streak?.days).toBe(calcMaxStreak(streakDates(acts)));
    expect(r.streak?.start).toBe('2026-03-01');
    expect(r.streak?.end).toBe('2026-04-29');
    // 默认不统计特殊条目：记录数只数那 58 条
    expect(r.records).toBe(58);
  });

  it('补记接不上连续', () => {
    const acts = [
      act(at(2026, 5, 1), '一'), act(at(2026, 5, 2), '二'),
      act(at(2026, 5, 3), '事后补的', { backfilled: true }),
      act(at(2026, 5, 4), '四'), act(at(2026, 5, 5), '五'), act(at(2026, 5, 6), '六'),
    ];
    const r = computeYearRecap(2026, settings(), data({ acts }), NOW);
    expect(r.streak).toMatchObject({ days: 3, start: '2026-05-04', end: '2026-05-06' });
  });

  it('去年连到今年的那一段，只数年内的部分', () => {
    const acts = [act(at(2025, 12, 30), 'a'), act(at(2025, 12, 31), 'b'), act(at(2026, 1, 1), 'c'), act(at(2026, 1, 2), 'd')];
    const r = computeYearRecap(2026, settings(), data({ acts }), NOW);
    expect(r.streak).toMatchObject({ days: 2, start: '2026-01-01', end: '2026-01-02' });
  });
});

describe('computeYearRecap：你写下的话', () => {
  it('第一条、最近一条、最晚的一夜都优先亲手写的，不拿「完成任务: xx」', () => {
    const acts = [
      act(at(2026, 1, 1, 1, 30), '完成任务: 背单词', { method: 'todo', pts: { knowledge: 3 } }),
      act(at(2026, 1, 9, 23, 40), '今天终于把房间收拾了'),
      act(at(2026, 6, 6, 15, 0), '下午去游了泳'),
      act(at(2026, 12, 24, 2, 10), '完成任务: 睡前拉伸', { method: 'todo', pts: { dexterity: 1 } }),
    ];
    const r = computeYearRecap(2026, settings(), data({ acts }), NOW);
    expect(r.memory?.first.text).toBe('今天终于把房间收拾了');
    expect(r.memory?.last.text).toBe('下午去游了泳');
    expect(r.memory?.records).toBe(2);
    expect(r.memory?.firstEver).toBe(true);
    expect(r.lateNight?.text).toBe('今天终于把房间收拾了');
  });

  it('一条手写的都没有：退到待办打卡，不留空', () => {
    const acts = [
      act(at(2026, 2, 1, 8, 0), '完成任务: 晨跑', { method: 'todo' }),
      act(at(2026, 3, 1, 8, 0), '完成任务: 晨跑', { method: 'todo' }),
    ];
    const r = computeYearRecap(2026, settings(), data({ acts }), NOW);
    expect(r.memory?.first.text).toBe('完成任务: 晨跑');
    expect(r.memory?.records).toBe(2);
    expect(r.lateNight).toBeUndefined();
  });

  it('手机替他记的步数、运动不是「你写下的」：第一条、最近一条、补进高光的都不拿它', () => {
    const r = computeYearRecap(2026, settings(), data({ acts: [
      act(at(2026, 3, 1, 7), '晨跑 5 公里', { fromHealth: ['w:1'], pts: { dexterity: 2 } }),
      act(at(2026, 3, 2, 20), '读完一本小说', { pts: { knowledge: 1 } }),
      act(at(2026, 3, 5, 7), '晨跑 6 公里', { fromHealth: ['w:2'], pts: { dexterity: 2 } }),
    ] }), NOW);
    expect(r.memory).toMatchObject({ first: { text: '读完一本小说' }, last: { text: '读完一本小说' }, firstEver: true });
    expect(r.highlights.map(h => h.text)).toEqual(['读完一本小说']);
    expect(r.records).toBe(3); // 数还是全的
  });

  it('往年手写过：今年的第一条就不是「你写下的第一条」', () => {
    const acts = [act(at(2025, 5, 5), '去年写的'), act(at(2026, 5, 5), '今年写的')];
    expect(computeYearRecap(2026, settings(), data({ acts }), NOW).memory?.firstEver).toBe(false);
  });
});

describe('computeYearRecap：倒计时与愿望', () => {
  const card = (o: Partial<CallingCard>): CallingCard => ({ id: `c${++seq}`, title: '倒计时', createdAt: at(2026, 1, 1), archived: false, ...o } as unknown as CallingCard);
  const wish = (o: Partial<Wish>): Wish => ({ id: `w${++seq}`, title: '愿望', status: 'active', createdAt: at(2026, 1, 1).toISOString(), ...o } as unknown as Wish);

  it('走到终点的倒计时 / 实现的愿望：列表只留三条，总数另存', () => {
    const cards = Array.from({ length: 8 }, (_x, i) => card({ title: `目标 ${i + 1}`, archived: true, archivedAt: at(2026, i + 2, 10), archiveReason: 'auto_date', createdAt: at(2026, 1, i + 1) }));
    const wishes = Array.from({ length: 5 }, (_x, i) => wish({ title: `心愿 ${i + 1}`, status: 'done', fulfilledAt: at(2026, i + 3, 5).toISOString() as unknown as Date }));
    const r = computeYearRecap(2026, settings(), data({ cards, wishes }), NOW);
    expect(r.countdown?.reached).toHaveLength(3);
    expect(r.countdown?.reachedCount).toBe(8);
    expect(r.countdown?.reached.map(x => x.title)).toEqual(['目标 6', '目标 7', '目标 8']);
    expect(r.countdown?.created).toBe(8);
    expect(r.wishes?.fulfilled).toHaveLength(3);
    expect(r.wishes?.fulfilledCount).toBe(5);
  });

  it('还在倒数的：按生成那天算，并存下目标日（一月里补写去年的，以前按 12/31 多算好几天）', () => {
    const cards = [card({ title: '考研初试', targetDate: '2027-01-20' }), card({ title: '已经过了的', targetDate: '2027-01-02' })];
    const r = computeYearRecap(2026, settings(), data({ cards }), at(2027, 1, 5));
    expect(r.asOf).toBe('2026-12-31');
    expect(r.countdown?.next).toEqual({ title: '考研初试', days: 15, date: '2027-01-20' });
  });

  it('终端的 24 小时小步卡不算倒计时', () => {
    const cards = [card({ title: '小步', terminal: { goalTitle: 'x' } as unknown as CallingCard['terminal'], archived: true, archivedAt: at(2026, 3, 3), archiveReason: 'auto_date' })];
    expect(computeYearRecap(2026, settings(), data({ cards }), NOW).countdown).toBeUndefined();
  });
});

describe('computeYearRecap：其它', () => {
  it('开了「统计特殊条目」又有逆流：某项加点可以是负的，原样给出', () => {
    const acts = [
      act(at(2026, 1, 5), '看书', { pts: { knowledge: 40 } }),
      ...Array.from({ length: 20 }, (_x, i) => act(at(2026, 3, i + 1), '逆流 魅力 -1（连日无增长）', { category: 'countercurrent', pts: { charm: -1 } })),
    ];
    const r = computeYearRecap(2026, settings({ summaryIncludeSpecial: true }), data({ acts }), NOW);
    expect(r.attrs.find(a => a.id === 'charm')?.points).toBe(-20);
    expect(r.points).toBe(20);
    // 逆流不进高光
    for (const h of r.highlights) expect(h.text).not.toMatch(/逆流/);
  });

  it('待办打卡、塔罗、天气照旧', () => {
    const todos = [{ id: 't1', title: '背单词' }, { id: 't2', title: '拉伸' }] as unknown as Todo[];
    const completions = [
      { id: 'k1', todoId: 't1', date: '2026-02-01', count: 1 }, { id: 'k2', todoId: 't1', date: '2026-02-02', count: 2 },
      { id: 'k3', todoId: 't2', date: '2026-02-02', count: 1 }, { id: 'k4', todoId: 't1', date: '2025-02-02', count: 9 },
    ] as unknown as TodoCompletion[];
    const draws = [
      { id: 'd1', date: '2026-01-01', cardId: 'fool' }, { id: 'd2', date: '2026-01-02', cardId: 'star' }, { id: 'd3', date: '2026-01-03', cardId: 'fool' },
    ] as unknown as DailyDivination[];
    const acts = Array.from({ length: 6 }, (_x, i) => act(at(2026, 4, i + 1), `阴天 ${i}`, { weather: { icon: 'cloudy' } }));
    const r = computeYearRecap(2026, settings(), data({ acts, todos, completions, draws }), NOW);
    expect(r.todos).toEqual({ checkins: 4, top: { title: '背单词', count: 3 } });
    expect(r.tarot).toEqual({ draws: 3, cardId: 'fool', count: 2 });
    expect(r.weather).toEqual({ total: 6, rainy: 0, snowy: 0, sunny: 0 });
  });
});

describe('computeYearRecap：试炼过的时间（第 38 批 y）', () => {
  const trial = (date: Date, label: string, min: number, o: { passed?: boolean; todoId?: string } = {}): Activity => ({
    ...act(date, `${label}（专注 ${min} 分钟）`, { pts: { knowledge: 1 } }),
    trial: { id: `t${++seq}`, sec: min * 60, plannedMin: min, passed: o.passed ?? true, mode: 'countdown', base: 1, startedAt: date.getTime() - min * 60_000, ...(o.todoId ? { todoId: o.todoId } : {}) },
  });
  const acts = [
    trial(at(2026, 3, 2, 9, 25), '论文：查资料', 25, { todoId: 'big' }),
    trial(at(2026, 3, 3, 10, 30), '论文：写综述', 90, { todoId: 'big' }),
    trial(at(2026, 10, 2, 21, 0), '专注', 120),
    trial(at(2026, 10, 3, 9, 25), '背单词', 25, { passed: false }),
    trial(at(2025, 10, 3, 9, 25), '去年的', 180),
  ];
  const todos = [{ id: 'big', title: '毕业论文' }] as unknown as Todo[];

  it('花了多少、走满几场、都在几点、哪件最多、最长的一场；去年的不算', () => {
    const t = computeYearRecap(2026, settings(), data({ acts, todos }), NOW).trial!;
    expect(t).toMatchObject({ minutes: 260, sessions: 4, passed: 3, bestHour: 9, top: { title: '毕业论文', sessions: 2, minutes: 115 } });
    expect(t.hours).toHaveLength(24);
    expect([t.hours[9], t.hours[19], t.hours[20]]).toEqual([110, 60, 60]);
    // 没写做什么的那场照样能当「最长」，只是没有名字可说
    expect(t.longest).toEqual({ date: '2026-10-02', minutes: 120 });
  });

  it('不到三场：不给这张卡，信里的表也没有这一行', () => {
    const r = computeYearRecap(2026, settings(), data({ acts: acts.slice(0, 2), todos }), NOW);
    expect(r.trial).toBeUndefined();
    expect(composeLocalYearLetter(r)).not.toContain('逆境试炼');
  });

  it('没有信的那份存档：表里有一行', () => {
    expect(composeLocalYearLetter(computeYearRecap(2026, settings(), data({ acts, todos }), NOW)))
      .toContain('| 逆境试炼 | 4 场，共 4 小时 20 分，花时间最多的是「毕业论文」 |');
  });
});

describe('composeLocalYearLetter：只存开场时的正文', () => {
  it('把开场上的数字排成一段，不编评价', () => {
    const acts = [
      ...Array.from({ length: 10 }, (_x, i) => act(new Date(2026, 8, 10 + i, 9, 0, 7), `第 ${i + 1} 天`, { pts: { knowledge: 2 } })),
      act(at(2026, 10, 1), '拿到了证书', { important: true, pts: { guts: 5 } }),
    ];
    const r = computeYearRecap(2026, settings(), data({ acts }), NOW);
    const text = composeLocalYearLetter(r);
    expect(text).toContain('2026 年的开场数字');
    expect(text).toContain('统计到 12月24日');
    expect(text).toContain('| 来过的日子 | 11 天（从9月10日算起的 106 天里） |');
    expect(text).toContain('| 记下的记录 | 11 条 |');
    expect(text).toContain('| 加点 | +25，长得最多的是「知识」+20 |');
    expect(text).toContain('| 最长连续 | 10 天（9月10日～9月19日） |');
    expect(text).toContain('**高光时刻**');
    expect(text).toContain('拿到了证书');
    expect(text).toContain('**你写下的第一条**（9月10日）');
    expect(text).toContain('> 第 1 天');
    expect(text).toContain('**最近的一条**（10月1日）');
  });

  it('空的一年也拼得出来', () => {
    const text = composeLocalYearLetter(computeYearRecap(2026, settings(), data({}), NOW));
    expect(text).toContain('| 来过的日子 | 0 天（358 天里） |');
    expect(text).not.toContain('高光时刻');
  });
});

describe('第 38 批 bb：重做以后多存的几样', () => {
  const daily = (from: Date, n: number, o: ActOpts = {}) => Array.from({ length: n }, (_x, i) => act(new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, from.getHours(), 5, 7), `第 ${i + 1} 天的事`, o));

  it('daysMap：一天一个字，来过的写几条，九条以上都是 9；亮着的窗数 = 来过的天数', () => {
    const acts = [
      act(at(2026, 1, 1), '元旦'),
      ...Array.from({ length: 12 }, (_x, i) => act(at(2026, 3, 1, 9, i), `三月 ${i}`)),
      act(at(2026, 12, 24, 8), '平安夜'), act(at(2026, 12, 24, 9), '又一条'),
      act(at(2025, 12, 31), '去年的'),
    ];
    const r = computeYearRecap(2026, settings(), data({ acts }), NOW);
    expect(r.daysMap).toHaveLength(365);
    expect(r.daysMap![0]).toBe('1');
    expect(r.daysMap![31 + 28]).toBe('9');
    expect(r.daysMap![357]).toBe('2');
    expect([...r.daysMap!].filter(c => c !== '0')).toHaveLength(r.daysRecorded);
    expect(r.busiest).toEqual({ date: '2026-03-01', count: 12 });
    expect(computeYearRecap(2028, settings(), data({ acts: [act(at(2028, 2, 29), '闰日')] }), at(2028, 12, 30)).daysMap).toHaveLength(366);
  });

  it('growth：每月五项各加多少，合起来等于总点数', () => {
    const acts = [act(at(2026, 1, 5), 'a', { pts: { knowledge: 3, charm: 1 } }), act(at(2026, 1, 9), 'b', { pts: { knowledge: 2 } }), act(at(2026, 10, 9), 'c', { pts: { guts: 4 } })];
    const r = computeYearRecap(2026, settings(), data({ acts }), NOW);
    expect(r.growth).toHaveLength(12);
    expect(r.growth![0]).toEqual([5, 0, 0, 0, 1]);
    expect(r.growth![9]).toEqual([0, 4, 0, 0, 0]);
    expect(r.growth!.flat().reduce((s, n) => s + n, 0)).toBe(r.points);
    r.attrs.forEach((a, i) => expect(r.growth!.reduce((s, row) => s + row[i], 0)).toBe(a.points));
  });

  it('最长一段里：记了几条、哪件待办几乎天天在做', () => {
    const acts = daily(at(2026, 8, 3), 10);
    const todos = [{ id: 't1', title: '背单词' }, { id: 't2', title: '跑步' }] as unknown as Todo[];
    const day = (i: number) => `2026-08-${String(3 + i).padStart(2, '0')}`;
    const completions = [...Array.from({ length: 9 }, (_x, i) => ({ id: `c${i}`, todoId: 't1', date: day(i), count: 1 })), { id: 'x', todoId: 't2', date: day(1), count: 1 }] as unknown as TodoCompletion[];
    const r = computeYearRecap(2026, settings(), data({ acts, todos, completions }), NOW);
    expect(r.streak).toEqual({ days: 10, start: '2026-08-03', end: '2026-08-12', records: 10, todo: { title: '背单词', days: 9 } });
    // 只偶尔做一次的不算
    expect(computeYearRecap(2026, settings(), data({ acts, todos, completions: completions.slice(-1) }), NOW).streak!.todo).toBeUndefined();
  });

  it('快进的短句：最多二十四句、从头到尾撒开、不重样，也不和头尾那两条重复', () => {
    const many = Array.from({ length: 200 }, (_x, i) => act(new Date(2026, 0, 1 + i, 9, 0, 7), i % 5 === 0 ? '下楼走走' : `今天是第 ${i} 天，走得有点累但是还行。回来睡了`));
    const r = computeYearRecap(2026, settings(), data({ acts: many }), NOW);
    expect(r.stream).toHaveLength(24);
    expect(new Set(r.stream!.map(x => x.text)).size).toBe(24);
    expect(r.stream!.every((x, i, a) => i === 0 || x.date >= a[i - 1].date)).toBe(true);
    expect(r.stream![0].date < '2026-01-10').toBe(true);
    expect(r.stream![23].date > '2026-07-01').toBe(true);
    expect(r.stream!.every(x => x.text.length <= 18)).toBe(true);
    // 头尾那两条（下楼走走 / 最后一条）不再出现
    expect(r.stream!.some(x => x.text === '下楼走走')).toBe(false);
    expect(r.memory!.hand).toBe(true);
  });

  it('一句话取最前面那一小句', () => {
    expect(shortLine('终于把第三章的图全部重画完了。窗外已经有鸟叫了。')).toBe('终于把第三章的图全部重画完了');
    expect(shortLine('跑了五公里，没停')).toBe('跑了五公里，没停');
    expect(shortLine('今天和很久没见的老朋友一起，去吃了一家开了二十年的面馆')).toBe('今天和很久没见的老朋友一起');
    expect(shortLine('一二三四五六七八九十一二三四五六七八九十')).toBe('一二三四五六七八九十一二三四五六七…');
    expect(shortLine('   ')).toBe('');
  });

  it('高光带着是哪条记录（好配那天的照片）', () => {
    const a = act(at(2026, 6, 21), '论文初稿写完了', { important: true, pts: { knowledge: 5 } });
    expect(computeYearRecap(2026, settings(), data({ acts: [a, ...daily(at(2026, 2, 1), 5)] }), NOW).highlights.find(h => h.text === '论文初稿写完了')!.id).toBe(a.id);
  });

  it('老存档：缺的补上，原来的数字一个不改；本机对不上就不补', () => {
    const acts = daily(at(2026, 5, 1), 30, { pts: { knowledge: 1 } });
    const now = computeYearRecap(2026, settings(), data({ acts }), NOW);
    const old = { ...now, records: 29, daysMap: undefined, growth: undefined, stream: undefined, busiest: undefined, card: undefined, highlights: now.highlights.map(({ id: _id, ...h }) => h) };
    const filled = fillYearRecap(old, now);
    expect(filled.records).toBe(29);
    expect(filled.daysMap).toBe(now.daysMap);
    expect(filled.growth).toEqual(now.growth);
    expect(filled.card).toEqual(now.card);
    expect(filled.highlights[0].id).toBe(now.highlights[0].id);
    // 换了设备、本机几乎没记录：不拿对不上的数据去画，牌只按存档里的数字挑
    const empty = computeYearRecap(2026, settings(), data({}), NOW);
    const bare = fillYearRecap(old, empty);
    expect(bare.daysMap).toBeUndefined();
    expect(bare.growth).toBeUndefined();
    expect(bare.stream).toBeUndefined();
    expect(bare.card!.id).toBeTruthy();
    // 新存档原样返回
    expect(fillYearRecap(now, empty)).toBe(now);
  });
});

describe('第 38 批 bb：入口那张卡', () => {
  it('卡上的数和点开以后看到的一样：同一套口径（特殊条目看设置、只算这一年）', () => {
    const acts = [
      act(at(2026, 1, 5), '新的一年', { pts: { knowledge: 2 } }), act(at(2026, 1, 5, 22), '又一条'), act(at(2026, 7, 9), '跑步'),
      act(at(2026, 7, 10), '逆流', { category: 'countercurrent' as Activity['category'] }), act(at(2025, 12, 31, 23), '去年的'), act(at(2027, 1, 1, 0), '明年的'),
    ];
    for (const special of [false, true]) {
      const s = settings({ summaryIncludeSpecial: special } as Partial<Settings>), full = computeYearRecap(2026, s, data({ acts }), NOW), card = yearGlance(2026, acts, s, NOW);
      expect(card).toEqual({ year: 2026, asOf: '2026-12-24', records: full.records, daysRecorded: full.daysRecorded, monthly: full.monthly, daysMap: full.daysMap, attrs: [] });
    }
    // 过了年再看：截止到 12/31
    expect(yearGlance(2026, acts, settings(), at(2027, 1, 20)).asOf).toBe('2026-12-31');
  });

  it('不到三条的一年：首页不放卡，助手的问候也不提', () => {
    const three = [act(at(2027, 1, 2), '今年的'), act(at(2026, 12, 20), '一'), act(at(2026, 5, 2), '二'), act(at(2026, 3, 1), '三')];
    expect(annualWorthTelling(three, 2026, false)).toBe(true);
    expect(annualWorthTelling(three.slice(0, 3), 2026, false)).toBe(false);
    expect(annualWorthTelling([], 2026, true)).toBe(false);
  });

  it('同一年有好几份：带信的在先，再挑最新的；只存了开场的垫底；老格式也认', () => {
    const one = (id: string, created: Date, over: Partial<PeriodSummary> = {}): PeriodSummary => ({
      id, period: 'year', startDate: '2026-01-01', endDate: '2026-12-31', label: '2026年度总结', content: '…', promptPresetId: 'igor', promptPresetName: '馆长',
      totalPoints: 0, attributePoints: {}, activityCount: 0, createdAt: created, ...over,
    } as unknown as PeriodSummary);
    const early = one('early', at(2026, 12, 25)), late = one('late', at(2027, 1, 20)), bare = one('bare', at(2027, 1, 30), { promptPresetId: LOCAL_RECAP_ID });
    expect(annualSummaryOf([bare, early, late], 2026)!.id).toBe('late');
    expect(annualSummaryOf([bare], 2026)!.id).toBe('bare');
    expect(annualSummaryOf([early], 2025)).toBeUndefined();
    // 以前按月存、名字里写着「年度总结」的
    expect(annualSummaryOf([one('old', at(2026, 12, 26), { period: 'month' })], 2026)!.id).toBe('old');
    // 从存储里读回来的日期是字符串也排得对
    expect(annualSummaryOf([{ ...late, createdAt: late.createdAt.toISOString() } as unknown as PeriodSummary, early], 2026)!.id).toBe('late');
  });
});
