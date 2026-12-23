import { describe, expect, it } from 'vitest';
import { MAJOR_ARCANA } from '@/constants/tarot';
import type { Activity, ActivityTrial, CallingCard, DailyDivination, FateGlimpse, LongReading, Todo, Wish } from '@/types';
import { buildTarotCsv, buildTrialsCsv, buildWishesCsv, cardState, cardsInRange, wishState, wishesInRange } from '@/utils/readableExportPlay';
import { resolveRange, type AttrNames, type ExportRange } from '@/utils/readableExport';

const TODAY = '2026-12-20', ALL: ExportRange = { id: 'all' }, NOV = resolveRange('lastMonth', TODAY);
const NAMES: AttrNames = { knowledge: '学识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' };
const zero = { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 };
const at = (y: number, m: number, d: number, hh = 0, mm = 0): Date => new Date(y, m - 1, d, hh, mm);
/** 这几张表的单元格里没有引号套引号，够用 */
const table = (text: string): Array<Record<string, string>> => {
  const rows: string[][] = [[]]; let cell = '', q = false;
  for (const c of text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\u0001')) {
    if (c === '"') q = !q;
    else if (c === ',' && !q) { rows[rows.length - 1].push(cell); cell = ''; }
    else if (c === '\u0001' && !q) { rows[rows.length - 1].push(cell); cell = ''; rows.push([]); }
    else cell += c === '\u0001' ? '\n' : c;
  }
  const [head, ...rest] = rows.filter(r => r.length);
  return rest.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
};

describe('试炼记录 CSV', () => {
  let n = 0;
  const trial = (date: Date, description: string, t: Partial<ActivityTrial>, pts = {}): Activity => ({
    id: `t${++n}`, userId: 'u', date, description, method: 'local', pointsAwarded: { ...zero, ...pts },
    trial: { id: `r${n}`, sec: 1500, plannedMin: 25, passed: true, mode: 'countdown', base: 1, ...t },
  });
  const list = [
    trial(at(2026, 12, 3, 21, 30), '写论文（专注 25 分钟）', { startedAt: at(2026, 12, 3, 21, 4).getTime(), attr: 'knowledge', attrs: ['knowledge', 'guts'], bonus: 1, pauses: 1, leaves: 2, awaySec: 45, strict: true, fine: 'on', round: 2, rounds: 4 }, { knowledge: 2, guts: 1 }),
    trial(at(2026, 11, 9, 8, 0), '（专注 12 分钟）', { sec: 750, passed: false, fine: 'taken', amendedFrom: 1500 }),
    trial(at(2026, 11, 2, 7, 0), '晨读（专注 31 分钟）', { sec: 1860, plannedMin: 0, mode: 'stopwatch' }, { knowledge: 1 }),
    { id: 'x', userId: 'u', date: at(2026, 12, 4), description: '散步', method: 'local', pointsAwarded: zero } as Activity,
  ];

  it('一场一行，从早到晚；不是试炼的不在里面', () => {
    const f = buildTrialsCsv({ activities: list, names: NAMES, range: ALL, today: TODAY });
    expect(f.count).toBe(3);
    expect(f.filename).toBe('the-velvet-trials-all-2026-12-20.csv');
    expect(table(f.text).map(r => r.做什么)).toEqual(['晨读', '专注', '写论文']);
  });

  it('记了的都写上，老记录没有的留空', () => {
    const [read, short, paper] = table(buildTrialsCsv({ activities: list, names: NAMES, range: ALL, today: TODAY }).text);
    expect(paper).toMatchObject({ 日期: '2026-12-03', 开始: '21:04', 收工: '21:30', 结果: '通过', 怎么计时: '倒计时', '约好（分钟）': '25', '专注（分钟）': '25', 记在: '学识、胆量', 加点: '3', 其中逆境加成: '1', 暂停几次: '1', 离开几次: '2', '离开（分钟）': '0.8', 严格: '是', '没走满扣 1 点': '开着，没扣', 连着几场: '第 2 场，约了 4 场' });
    expect(short).toMatchObject({ 开始: '', 结果: '提前收工', '专注（分钟）': '12.5', 离开几次: '', '离开（分钟）': '', 严格: '', '没走满扣 1 点': '扣了', '改短前（分钟）': '25', 连着几场: '' });
    expect(read).toMatchObject({ 怎么计时: '正计时', '约好（分钟）': '', 记在: '学识' });
  });

  it('按范围取', () => { expect(buildTrialsCsv({ activities: list, names: NAMES, range: NOV, today: TODAY }).count).toBe(2); });
});

describe('塔罗 CSV', () => {
  const FOOL = MAJOR_ARCANA[0], MAGE = MAJOR_ARCANA[1], STAR = MAJOR_ARCANA[17];
  const daily: DailyDivination[] = [
    { id: 'd1', date: '2026-12-02', drawnFrom: [], pickedIndex: 0, cardId: FOOL.id, orientation: 'reversed', effect: { attribute: 'guts', multiplier: 1.5 }, narration: '往前一步。', advice: '别等', fortune: 'good', source: 'ai', memo: '面试', createdAt: at(2026, 12, 2, 8) },
    { id: 'd2', date: '2026-11-30', drawnFrom: [], pickedIndex: 0, cardId: 'cups_3', orientation: 'upright', effect: { attribute: 'charm', multiplier: 2 }, narration: '举杯。', advice: '', source: 'offline', createdAt: at(2026, 11, 30, 8) },
  ];
  const readings: LongReading[] = [{
    id: 'l1', question: '要不要换城市', period: 'midterm', drawnFrom: [], picked: [{ cardId: MAGE.id, orientation: 'upright' }, { cardId: 'swords_10', orientation: 'reversed' }, { cardId: STAR.id, orientation: 'upright' }],
    content: '先看现状。\n\n再看方向。', followUps: [{ id: 'f1', question: '什么时候合适', drawnFrom: [], cardId: 'wands_8', orientation: 'upright', content: '快了。', createdAt: at(2026, 12, 5, 10) }],
    archived: false, createdAt: at(2026, 12, 4, 21), expiresAt: '2026-12-18', memo: '想去海边',
  }];
  const glimpses = [{ id: 'g', days: [{ date: '2026-12-01', cardId: FOOL.id, orientation: 'reversed', attribute: 'guts' }, { date: '2026-12-02', cardId: MAGE.id, orientation: 'upright', attribute: 'guts' }], verdict: '潮水要转向了', summary: '回望', outlook: '展望', advice: '早睡', source: 'ai', buffStart: '2026-12-07', buffEnd: '2026-12-09', createdAt: at(2026, 12, 7) }] as unknown as FateGlimpse[];
  const run = (range: ExportRange) => buildTarotCsv({ daily, readings, glimpses, names: NAMES, range, today: TODAY });

  it('一张牌一行，按日子排；解读只写在一次占卜的第一张', () => {
    const f = run(ALL), t = table(f.text);
    expect(f.count).toBe(6); // 每日 2 + 牌阵 3 + 追问 1；窥探命运没有新牌
    expect(t.map(r => r.哪一种)).toEqual(['每日一张', '每日一张', '占卜', '占卜', '占卜', '追问', '窥探命运']);
    expect(t[1]).toMatchObject({ 日期: '2026-12-02', 正逆: '逆位', 运势: '中吉', 加成: '胆量 ×1.5', 解读: '往前一步。', 建议: '别等', 手记: '面试' });
    expect(t[1].牌).toBe(FOOL.name);
    expect(t.slice(2, 5).map(r => r.位置)).toEqual(['现状', '阻碍', '方向']);
    expect(t[2].解读).toBe('先看现状。\n\n再看方向。');
    expect([t[3].解读, t[4].解读, t[2].手记, t[3].手记]).toEqual(['', '', '想去海边', '']);
    expect(t[5]).toMatchObject({ 日期: '2026-12-05', 问的是: '什么时候合适', 解读: '快了。' });
    expect(t[6].牌).toBe(`${FOOL.name}（逆）、${MAGE.name}`);
  });

  it('按范围取；认不得的牌写它的编号，不丢这一行', () => {
    expect(run(NOV).count).toBe(1);
    const odd = buildTarotCsv({ daily: [{ ...daily[0], cardId: 'moon_99' }], readings: [], glimpses: [], names: NAMES, range: ALL, today: TODAY });
    expect(table(odd.text)[0].牌).toBe('moon_99');
  });
});

describe('愿望与倒计时 CSV', () => {
  const wish = (id: string, title: string, over: Partial<Wish> = {}): Wish => ({ id, title, status: 'active', source: 'manual', createdAt: at(2026, 6, 1), ...over });
  const card = (id: string, title: string, over: Partial<CallingCard> = {}): CallingCard => ({ id, title, mode: 'deadline', startDate: '2026-12-01', targetDate: '2027-01-15', tone: 'lines' as CallingCard['tone'], pinned: false, archived: false, createdAt: at(2026, 12, 1), ...over });
  const wishes = [
    wish('w1', '去看一次极光', { progressPct: 42.4, progressBasis: '机票看好了', note: '挪威', currentState: '攒了一半', steps: [{ id: 's1', title: '办护照', done: true, source: 'manual' }, { id: 's2', title: '请假', source: 'ai' }] }),
    wish('w1a', '查路线', { parentId: 'w1', status: 'done' }),
    wish('w2', '学会游泳', { fulfilledAt: at(2026, 9, 3), archivedAt: at(2026, 9, 3), status: 'archived' }),
    wish('w3', '学吉他', { archivedAt: at(2026, 11, 10), status: 'archived' }),
  ];
  const cards = [
    card('c1', '论文答辩', { subtitle: '一次过' }), card('c2', '搬家', { archived: true, archivedAt: at(2026, 12, 3), archiveReason: 'auto_todos', targetDate: undefined, linkedTodoIds: ['a', 'b'] }),
    card('c3', '小步', { terminal: { sourceKind: 'wish', sourceId: 'w1', startedAt: '', expiresAt: '' } }),
  ];
  const todos = [{ id: 'a', wishId: 'w1' }, { id: 'b', wishId: 'w1' }, { id: 'c' }] as Todo[];

  it('愿望和倒计时排在一张表里；小步并进它的愿望，终端的 24 小时小步不算', () => {
    const f = buildWishesCsv({ wishes, cards, todos, range: ALL, today: TODAY }), t = table(f.text), by = (x: string) => t.find(r => r.标题 === x)!;
    expect(f.count).toBe(5);
    expect(by('去看一次极光')).toMatchObject({ 类型: '愿望', 状态: '进行中', 进度: '42%', 开始: '2026-06-01', 结束: '', 步骤: '✓ 办护照；○ 请假；✓ 查路线', 挂着几件任务: '2', 说明: '挪威', 现在的情况: '攒了一半', 进度怎么来的: '机票看好了' });
    expect(by('学会游泳')).toMatchObject({ 状态: '已实现', 结束: '2026-09-03', 进度: '' });
    expect(by('论文答辩')).toMatchObject({ 类型: '倒计时', 状态: '进行中', 目标日期: '2027-01-15', 说明: '一次过' });
    expect(by('搬家')).toMatchObject({ 类型: '宣告', 状态: '达成', 挂着几件任务: '2', 结束: '2026-12-03' });
  });

  it('范围按「那段时间里在不在」算', () => {
    expect(wishesInRange(wishes, NOV).map(w => w.id)).toEqual(['w1', 'w3']);
    expect(wishesInRange(wishes, resolveRange('month', TODAY)).map(w => w.id)).toEqual(['w1']);
    expect(cardsInRange(cards, NOV)).toEqual([]);
    expect(cardsInRange(cards, ALL).map(c => c.id)).toEqual(['c1', 'c2']);
  });

  it('状态的说法', () => {
    expect([wishState(wish('a', 'a')), wishState(wish('a', 'a', { status: 'archived' })), wishState(wish('a', 'a', { fulfilledAt: at(2026, 1, 1) }))]).toEqual(['进行中', '已收起', '已实现']);
    expect([cardState(card('a', 'a', { targetDate: '2026-12-01' }), TODAY), cardState(card('a', 'a', { archived: true, archiveReason: 'auto_date' }), TODAY), cardState(card('a', 'a', { archived: true, archiveReason: 'manual' }), TODAY)]).toEqual(['日子过了', '日子到了', '已收起']);
  });
});
