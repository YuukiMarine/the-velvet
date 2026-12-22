import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Activity, AttributeId } from '@/types';

const world = vi.hoisted(() => ({ added: [] as Array<Record<string, unknown>>, fail: false }));
vi.mock('@/store', () => ({
  useAppStore: { getState: () => ({ addTodo: async (t: Record<string, unknown>) => { if (world.fail) throw new Error('db'); world.added.push(t); return `t${world.added.length}`; } }) },
}));

import { bigMinutes, buildTrialReport, digestTrials, hourWord, recentTrialLabels, topTrialTask, trialCounts, trialsOnDeal } from '@/utils/trialReport';
import { TRIAL_NOTE_MAX, addTrialNote, dropTrialNote, noteToTodo, parseTrialNotes, restoreTrialNote, useTrialNotes } from '@/utils/trialNotes';

const NOW = new Date('2026-12-22T21:00:00');
const zero = { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 };
const T = (date: string, min: number, o: { label?: string; attr?: AttributeId; attrs?: AttributeId[]; passed?: boolean; fine?: 'on' | 'taken'; todoId?: string; stepId?: string; startedAt?: string } = {}): Activity => ({
  id: `${date}-${min}-${o.label ?? ''}`, userId: 'u', date: new Date(date), method: 'local', pointsAwarded: zero,
  description: `${o.label ?? '专注'}（专注 ${min} 分钟）`,
  trial: {
    id: `${date}-${min}`, sec: min * 60, plannedMin: min, passed: o.passed ?? true, mode: 'countdown', base: 0, attr: o.attrs?.[0] ?? o.attr ?? 'knowledge',
    ...(o.attrs ? { attrs: o.attrs } : {}), ...(o.fine ? { fine: o.fine } : {}),
    ...(o.todoId ? { todoId: o.todoId } : {}), ...(o.stepId ? { stepId: o.stepId } : {}), ...(o.startedAt ? { startedAt: new Date(o.startedAt).getTime() } : {}),
  },
});
const plain: Activity = { id: 'p', userId: 'u', date: new Date('2026-12-22T09:00:00'), method: 'local', pointsAwarded: { ...zero, guts: 3 }, description: '跑步' };

describe('试炼战绩', () => {
  const rows = [
    T('2026-12-22T09:46:00', 25, { label: '给妈妈打个电话', attr: 'kindness', todoId: 'a', startedAt: '2026-12-22T09:21:00' }),
    T('2026-12-21T10:30:00', 90, { label: '写周报', attr: 'dexterity', startedAt: '2026-12-21T09:00:00' }),
    T('2026-12-16T20:00:00', 20, { label: '背单词', passed: false, startedAt: '2026-12-16T19:40:00' }),
    T('2026-12-15T20:00:00', 60, { label: '背单词' }),
    T('2026-12-08T20:00:00', 500, { label: '更早的' }),
    plain,
  ];

  it('一周 = 今天往前数 7 天；上一段是再往前 7 天；普通记录不算', () => {
    const r = buildTrialReport(rows, 'week', NOW);
    expect(r).toMatchObject({ minutes: 135, sessions: 3, passed: 2, early: 1, prevMinutes: 60 });
    expect(r.bars.map((b) => [b.label, b.minutes])).toEqual([['16', 20], ['17', 0], ['18', 0], ['19', 0], ['20', 0], ['21', 90], ['今天', 25]]);
    expect(r.bars[6].now).toBe(true);
    expect(r.byAttr).toEqual([{ attr: 'dexterity', minutes: 90 }, { attr: 'kindness', minutes: 25 }, { attr: 'knowledge', minutes: 20 }]);
    expect(r.byTask.map((t) => [t.label, t.sessions, t.minutes])).toEqual([['写周报', 1, 90], ['给妈妈打个电话', 1, 25], ['背单词', 1, 20]]);
  });

  it('一场跨几个钟头就摊进几个钟头；最稳的那个钟头只看通过的', () => {
    const r = buildTrialReport(rows, 'week', NOW);
    expect(r.hours[9]).toBe(60 + 25);
    expect(r.hours[10]).toBe(30);
    expect(r.hours[19]).toBe(20);
    expect(r.bestHour).toBe(9);
    // 只有两场：看不出来
    expect(buildTrialReport(rows.slice(0, 2), 'week', NOW).bestHour).toBeNull();
    // 场场都没通过：没有「最稳」
    expect(buildTrialReport([1, 2, 3].map((d) => T(`2026-12-2${d - 1}T10:00:00`, 20, { passed: false })), 'week', NOW).bestHour).toBeNull();
  });

  it('一个月 30 根柱子、隔 7 天写一个日期；刚开始用的没有「上一段」', () => {
    const r = buildTrialReport(rows, 'month', NOW);
    expect(r.bars).toHaveLength(30);
    expect(r.bars.filter((b) => b.label).map((b) => b.label)).toEqual(['11/24', '12/1', '12/8', '12/15', '今天']);
    expect(r.minutes).toBe(695);
    expect(r.prevMinutes).toBeNull();
  });

  it('全部：按月数，从第一场那个月起，最多 12 个月', () => {
    const r = buildTrialReport([...rows, T('2026-10-03T10:00:00', 30)], 'all', NOW);
    expect(r.bars.map((b) => [b.label, b.minutes])).toEqual([['10 月', 30], ['11 月', 0], ['12 月', 695]]);
    expect(r.prevMinutes).toBeNull();
    expect(buildTrialReport([T('2020-01-03T10:00:00', 30)], 'all', NOW).bars).toHaveLength(12);
    const none = buildTrialReport([], 'all', NOW);
    expect([none.minutes, none.bars.length, none.bestHour]).toEqual([0, 1, null]);
  });

  it('同一件事归一堆：绑任务的按任务（大事件的几步算一件，名字取最近那场），自己写的按字面', () => {
    const r = buildTrialReport([
      T('2026-12-20T10:00:00', 25, { label: '论文：查资料', todoId: 'big', stepId: 's1' }),
      T('2026-12-21T10:00:00', 25, { label: '论文：写综述', todoId: 'big', stepId: 's2', passed: false }),
      T('2026-12-21T12:00:00', 25, { label: '背单词' }), T('2026-12-22T12:00:00', 30, { label: '背单词' }),
    ], 'week', NOW);
    expect(r.byTask).toEqual([
      { key: '~背单词', label: '背单词', sessions: 2, passed: 2, minutes: 55 },
      { key: 'big', todoId: 'big', label: '论文：写综述', sessions: 2, passed: 1, minutes: 50 },
    ]);
  });

  it('每件任务试炼过几场：大事件连着步骤各数各的', () => {
    const m = trialCounts([T('2026-12-20T10:00:00', 25, { todoId: 'big', stepId: 's1' }), T('2026-01-01T10:00:00', 25, { todoId: 'big', stepId: 's1' }), T('2026-12-21T10:00:00', 25, { todoId: 'big' }), T('2026-12-21T10:00:00', 25), plain]);
    expect([m.get('big'), m.get('big/s1'), m.size]).toEqual([3, 2, 2]);
  });

  it('一件大事：试炼过几场、一共多少分钟、每一步几场', () => {
    const d = trialsOnDeal([
      T('2026-12-20T10:00:00', 25, { todoId: 'big', stepId: 's1' }), T('2026-12-21T10:00:00', 45, { todoId: 'big', stepId: 's1' }),
      T('2026-12-21T12:00:00', 30, { todoId: 'big', stepId: 's2', passed: false }), T('2026-12-21T14:00:00', 25, { todoId: 'other' }), plain,
    ], 'big');
    expect([d.sessions, d.minutes, d.steps.get('s1'), d.steps.get('s2'), d.steps.get('s3')]).toEqual([3, 100, 2, 1, undefined]);
    expect(trialsOnDeal([], 'big')).toMatchObject({ sessions: 0, minutes: 0 });
  });

  it('花时间最多的那一件：叫得出名字的才算；绑着任务的用任务现在的标题', () => {
    const d = digestTrials([
      T('2026-12-20T10:00:00', 90), T('2026-12-20T12:00:00', 50, { label: '论文：查资料', todoId: 'big', stepId: 's1' }), T('2026-12-21T12:00:00', 25, { label: '背单词' }),
    ]);
    expect(d).toMatchObject({ minutes: 165, sessions: 3, passed: 3 });
    expect(topTrialTask(d, (id) => (id === 'big' ? '毕业论文' : undefined))).toEqual({ title: '毕业论文', sessions: 1, minutes: 50 });
    // 任务删掉了：用当时记录上的字
    expect(topTrialTask(d, () => undefined)?.title).toBe('论文：查资料');
    expect(topTrialTask(digestTrials([T('2026-12-20T10:00:00', 90)]), () => undefined)).toBeNull();
    expect(topTrialTask(digestTrials([]), () => undefined)).toBeNull();
  });

  it('最近自己写过的几件：绑任务的不列、没写名字的不列、太久的不列', () => {
    const list = recentTrialLabels([
      T('2026-12-20T10:00:00', 25, { label: '背单词', attr: 'guts' }), T('2026-12-21T10:00:00', 25, { label: '背单词', attr: 'charm' }),
      T('2026-12-22T10:00:00', 25, { label: '练琴' }), T('2026-12-22T11:00:00', 25), T('2026-12-22T12:00:00', 25, { label: '有任务', todoId: 'a' }), T('2026-11-20T10:00:00', 25, { label: '上个月的' }),
    ], NOW, 3);
    expect(list).toEqual([{ label: '练琴', attrs: ['knowledge'], sessions: 1 }, { label: '背单词', attrs: ['charm'], sessions: 2 }]);
  });

  it('记在几项上的一场：每一项都算这么久，总时长不翻倍；下次再开还是那几项', () => {
    const list = [T('2026-12-22T10:00:00', 30, { label: '练琴', attrs: ['charm', 'dexterity'] }), T('2026-12-21T10:00:00', 20, { label: '背单词' })];
    const r = buildTrialReport(list, 'week', NOW);
    expect(r.minutes).toBe(50);
    expect(r.byAttr).toEqual([{ attr: 'dexterity', minutes: 30 }, { attr: 'charm', minutes: 30 }, { attr: 'knowledge', minutes: 20 }]);
    expect(recentTrialLabels(list, NOW, 3)[0].attrs).toEqual(['charm', 'dexterity']);
  });

  it('带着「没走满扣 1 点」的：走满几场、扣过几点（不留记录的那种也扣，所以数的是扣点那几条）', () => {
    const fined = (date: string): Activity => ({ id: `${date}.fine`, userId: 'u', date: new Date(date), method: 'local', category: 'trial_fine', pointsAwarded: { ...zero, knowledge: -1 }, description: '试炼没走满 知识 -1' });
    const r = buildTrialReport([
      T('2026-12-22T10:00:00', 25, { fine: 'on' }), T('2026-12-22T12:00:00', 25), T('2026-12-21T10:00:00', 20, { passed: false, fine: 'taken' }),
      fined('2026-12-21T10:00:00'), fined('2026-12-20T10:00:00'), fined('2026-12-01T10:00:00'),
    ], 'week', NOW);
    expect(r).toMatchObject({ sessions: 3, kept: 1, fined: 2 });
    expect(buildTrialReport([T('2026-12-22T10:00:00', 25)], 'week', NOW)).toMatchObject({ kept: 0, fined: 0 });
  });

  it('大数字和钟点的说法', () => {
    expect(bigMinutes(345)).toEqual([['5', '小时'], ['45', '分']]);
    expect(bigMinutes(120)).toEqual([['2', '小时']]);
    expect(bigMinutes(0)).toEqual([['0', '分钟']]);
    expect([0, 6, 9, 13, 15, 23].map(hourWord)).toEqual(['凌晨 0 点', '清早 6 点', '上午 9 点', '中午 1 点', '下午 3 点', '晚上 11 点']);
  });
});

describe('随手记', () => {
  beforeEach(() => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } });
    useTrialNotes.setState({ notes: [] });
    world.added.length = 0;
    world.fail = false;
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('记一句：收拾干净、存本机、空的不记；删错了放得回去', () => {
    expect(addTrialNote('  ')).toBeNull();
    const a = addTrialNote(' 买\n牛奶 ', 1)!;
    const b = addTrialNote('x'.repeat(200), 2)!;
    expect(a.text).toBe('买 牛奶');
    expect(b.text).toHaveLength(TRIAL_NOTE_MAX);
    expect(parseTrialNotes(localStorage.getItem('velvet:trial:notes')).map((n) => n.id)).toEqual([a.id, b.id]);
    dropTrialNote(a.id);
    restoreTrialNote(a);
    expect(useTrialNotes.getState().notes.map((n) => n.id)).toEqual([a.id, b.id]);
    dropTrialNote(a.id); dropTrialNote(b.id);
    expect(localStorage.getItem('velvet:trial:notes')).toBeNull();
  });

  it('变成任务：1 点的单次任务，便条随即撤掉；连点两下只加一条；没加成便条留着', async () => {
    const a = addTrialNote('买牛奶')!;
    const [x, y] = await Promise.all([noteToTodo(a.id, 'kindness'), noteToTodo(a.id, 'kindness')]);
    expect([x, y]).toEqual(['t1', null]);
    expect(world.added).toEqual([{ title: '买牛奶', attribute: 'kindness', points: 1, frequency: 'single', isActive: true }]);
    expect(useTrialNotes.getState().notes).toEqual([]);
    world.fail = true;
    const c = addTrialNote('交电费')!;
    expect(await noteToTodo(c.id, 'guts')).toBeNull();
    expect(useTrialNotes.getState().notes).toHaveLength(1);
  });

  it('存坏了的 / 别的版本写的：逐条验过才认', () => {
    expect(parseTrialNotes('{')).toEqual([]);
    expect(parseTrialNotes('{"a":1}')).toEqual([]);
    expect(parseTrialNotes('[null,{"id":"1","text":"好","at":1},{"id":"2","text":" ","at":1},{"id":"3","text":"缺时间"}]')).toEqual([{ id: '1', text: '好', at: 1 }]);
  });
});
