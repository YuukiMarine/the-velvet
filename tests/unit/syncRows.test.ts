/**
 * 逐条合并（第 38 批 gg）：谁动过用谁的、各改各的都要、同一处用新的并留下另一份、点数不多不少。
 * 一轮同步里的先后和牵连（syncPlan）也在这里；场景级的在 syncReconcile.test.ts。
 */
import { describe, expect, it } from 'vitest';
import { alignPoints, countChanges, countIn, landed, mergeOwn, mergeRows, type RowsInput } from '@/services/syncRows';
import { archiveInfo, planMerges, tablesToMerge, type PlanTable } from '@/services/syncPlan';
import { agoText, partText, partTitle, rowTitle, worthKeeping } from '@/services/syncWords';
import type { Verdict } from '@/services/syncState';

type Row = Record<string, any>;
const T0 = Date.UTC(2026, 11, 20, 4, 0, 0);
const run = (table: string, base: Row[] | null, local: Row[], cloud: Row[], more: Partial<RowsInput> = {}) => mergeRows({ table, base, local, cloud, cloudAt: T0 + 9e6, ...more });
const byId = (rows: Row[], id: string): Row => rows.find(r => r.id === id)!;
const units = (r: ReturnType<typeof run>): string[] => r.kept.flatMap(k => (k.gone ? [`${k.table}:gone`] : (k.parts ?? []).map(p => p.u)));

const todo = (more: Row = {}): Row => ({ id: 't1', title: '晨跑', attribute: 'guts', points: 2, frequency: 'count', targetCount: 3, repeatDaily: true, isActive: true, createdAt: new Date(T0 - 9e8), ...more });
const act = (id: string, pts: Row = { guts: 2 }, more: Row = {}): Row => ({ id, date: new Date(T0), description: `记录 ${id}`, pointsAwarded: pts, method: 'local', ...more });
const attr = (points: number, more: Row = {}): Row => ({ id: 'guts', displayName: '胆量', points, level: 1, levelThresholds: [0, 40, 90], unlocked: true, ...more });

describe('一条一条地比', () => {
  it('一边新添的都留；一边改了用改了的；两边都没动照旧', () => {
    const base = [act('a'), act('b')];
    const r = run('activities', base, [act('a'), { ...act('b'), description: '改过' }, act('l')], [act('a'), act('b'), act('c')]);
    expect(r.rows.map(x => x.id).sort()).toEqual(['a', 'b', 'c', 'l']);
    expect(byId(r.rows, 'b').description).toBe('改过');
    expect(r).toMatchObject({ lostLocal: 0, lostCloud: 0, kept: [] });
  });

  it('一边删了、另一边没动：跟着删；另一边改过：留着改过的，能选择还是删掉', () => {
    const base = [todo(), todo({ id: 't2', title: '看书' })];
    const gone = run('todos', base, [todo()], base);
    expect(gone.rows.map(x => x.id)).toEqual(['t1']);
    expect(gone.lostCloud).toBe(1);
    const kept = run('todos', base, [todo()], [todo(), todo({ id: 't2', title: '看书一小时', touchedAt: T0 })]);
    expect(kept.rows.map(x => x.id).sort()).toEqual(['t1', 't2']);
    expect(kept.kept).toMatchObject([{ table: 'todos', title: '看书一小时', gone: { id: 't2' } }]);
  });

  it('一边删了、另一边只是自己动了（到期归档、顺延排序）：还是删', () => {
    const r = run('todos', [todo()], [], [todo({ isActive: false, archivedAt: new Date(T0), sortOrder: 4 })]);
    expect(r.rows).toEqual([]);
    const c = run('confidants', [{ id: 'c', name: '小林', intimacy: 3 }], [], [{ id: 'c', name: '小林', intimacy: 2, dailyUsedDate: '2026-12-20' }]);
    expect(c.rows).toEqual([]);
  });

  it('没有底可比：两边多出来的都留，不当成删掉', () => {
    const r = run('activities', null, [act('a'), act('l')], [act('a'), act('c')]);
    expect(r.rows.map(x => x.id).sort()).toEqual(['a', 'c', 'l']);
  });

  it('「都留着」：没动过、又被另一边删掉的也留', () => {
    const base = [act('a'), act('b')];
    expect(run('activities', base, [act('a')], base, { keepAll: true }).rows).toHaveLength(2);
    expect(run('activities', base, base, [act('a')], { keepAll: true }).rows).toHaveLength(2);
  });
});

describe('同一条两边都改了', () => {
  it('各改各的字段：都要，不留另一份', () => {
    const r = run('todos', [todo()], [todo({ title: '夜跑', touchedAt: T0 })], [todo({ important: true, touchedAt: T0 + 5 })]);
    expect(r.rows[0]).toMatchObject({ title: '夜跑', important: true, touchedAt: T0 + 5 });
    expect(r.kept).toEqual([]);
  });

  it('同一处：用新的，另一份写进记录（两边各是什么样都带着）', () => {
    const mine = todo({ targetCount: 30, touchedAt: T0 }), theirs = todo({ targetCount: 40, touchedAt: T0 + 5 });
    const a = run('todos', [todo()], [mine], [theirs]);
    expect(a.rows[0].targetCount).toBe(40);
    expect(a.kept[0].parts).toMatchObject([{ at: [], u: 'freq', now: { targetCount: 40 }, was: { targetCount: 30 } }]);
    const b = run('todos', [todo()], [{ ...mine, touchedAt: T0 + 9 }], [theirs]);
    expect(b.rows[0].targetCount).toBe(30);
  });

  it('一起走的不拆开：截止日和时刻跟着同一边', () => {
    const base = todo({ deadline: '2026-12-20', deadlineTime: '10:00' });
    const r = run('todos', [base], [{ ...base, deadline: '2026-12-25', touchedAt: T0 }], [{ ...base, deadlineTime: '21:30', touchedAt: T0 + 5 }]);
    expect(r.rows[0]).toMatchObject({ deadline: '2026-12-20', deadlineTime: '21:30' });
    expect(units(r)).toEqual(['due']);
  });

  it('另一台的钟走快了：改动不会晚于它推上来的时刻', () => {
    const r = run('todos', [todo()], [todo({ title: '本机后改的', touchedAt: T0 + 1000 })], [todo({ title: '钟快了一天', touchedAt: T0 + 86400_000 })], { cloudAt: T0 });
    expect(r.rows[0].title).toBe('本机后改的');
  });

  it('老版本写的行没有时间戳：拿它推上来的时刻顶；两边都没有就比行里最晚的日期', () => {
    const byPush = run('todos', [todo()], [todo({ title: '本机', touchedAt: T0 })], [todo({ title: '云端' })], { cloudAt: T0 + 60_000 });
    expect(byPush.rows[0].title).toBe('云端');
    const byDate = run('todos', [todo()], [todo({ title: '本机', completedAt: new Date(T0 - 1000) })], [todo({ title: '云端', completedAt: new Date(T0) })], { cloudAt: T0 + 60_000 });
    expect(byDate.rows[0].title).toBe('云端');
  });

  it('步骤按 id 合：各勾各的都算，新添的都留，一边删掉、另一边没动的跟着删', () => {
    const step = (id: string, more: Row = {}): Row => ({ id, title: id, done: false, ...more });
    const base = todo({ steps: [step('a'), step('b'), step('c')] });
    const r = run('todos', [base],
      [{ ...base, steps: [step('a', { done: true, doneAt: 'x' }), step('b'), step('l')], touchedAt: T0 }],
      [{ ...base, steps: [step('a'), step('b', { done: true, doneAt: 'y' }), step('c'), step('n')], touchedAt: T0 + 5 }]);
    expect((r.rows[0].steps as Row[]).map(s => `${s.id}${s.done ? '✓' : ''}`).sort()).toEqual(['a✓', 'b✓', 'l', 'n']);
    expect(r.kept).toEqual([]);
    const same = run('todos', [base],
      [{ ...base, steps: [step('a', { title: '本机改的' }), step('b'), step('c')], touchedAt: T0 }],
      [{ ...base, steps: [step('a', { title: '云端改的' }), step('b'), step('c')], touchedAt: T0 + 5 }]);
    expect(same.kept[0].parts).toMatchObject([{ at: ['steps', { id: 'a' }], u: 'steps.title', now: { title: '云端改的' }, was: { title: '本机改的' } }]);
  });

  it('说不出口的字段（维护标记之类）：直接用新的，不进记录', () => {
    const r = run('todos', [todo()], [todo({ fateDrawnDate: '2026-12-19', touchedAt: T0 })], [todo({ fateDrawnDate: '2026-12-20', touchedAt: T0 + 5 })]);
    expect(r.rows[0].fateDrawnDate).toBe('2026-12-20');
    expect(r.kept).toEqual([]);
  });

  it('设置：每一处单独留一条，标题说清是哪一项', () => {
    const base = { id: 'default', attributeNames: { knowledge: '知识', guts: '胆量' }, darkMode: false, currency: '¥' };
    const r = run('settings', [base],
      [{ ...base, attributeNames: { knowledge: '学识', guts: '胆量' }, darkMode: true, touchedAt: T0 }],
      [{ ...base, attributeNames: { knowledge: '见识', guts: '勇气' }, currency: '$', touchedAt: T0 + 5 }]);
    expect(r.rows[0]).toMatchObject({ attributeNames: { knowledge: '见识', guts: '勇气' }, darkMode: true, currency: '$' });
    expect(r.kept).toHaveLength(1);
    expect(r.kept[0].parts![0]).toMatchObject({ at: ['attributeNames'], u: 'attributeNames.knowledge', was: { knowledge: '学识' } });
  });

  it('解锁 / 达成哪边有都算，取早的；进度取大的', () => {
    const base = { id: 'x', title: '百日', unlocked: false, condition: { type: 'total_points', value: 100, currentProgress: 10 } };
    const r = run('achievements', [base],
      [{ ...base, unlocked: true, unlockedDate: new Date(T0), condition: { ...base.condition, currentProgress: 100 } }],
      [{ ...base, unlocked: true, unlockedDate: new Date(T0 - 5000), condition: { ...base.condition, currentProgress: 60 }, touchedAt: T0 }]);
    expect(r.rows[0]).toMatchObject({ unlocked: true, unlockedDate: new Date(T0 - 5000), condition: { currentProgress: 100 } });
  });

  it('打卡：两台各做了几次加起来，不超过一天要做的次数；没有底取多的', () => {
    const c = (count: number, id = 'tc'): Row => ({ id, todoId: 't1', date: '2026-12-20', count });
    const ctx = { todos: [todo({ targetCount: 3 })] };
    expect(run('todoCompletions', [c(1)], [c(2)], [c(2, 'other')], { ctx }).rows[0].count).toBe(3);
    expect(run('todoCompletions', [], [c(3)], [c(2, 'other')], { ctx }).rows[0].count).toBe(3);   // 封顶
    expect(run('todoCompletions', null, [c(1)], [c(2, 'other')], { ctx }).rows[0].count).toBe(2);
    expect(run('todoCompletions', [], [c(1)], [c(1, 'other')], { ctx: { todos: [todo({ frequency: 'single' })] } }).rows[0].count).toBe(1);
  });

  it('一天只有一张塔罗：两台各抽了一张，算先抽的', () => {
    const d = (id: string, at: number): Row => ({ id, date: '2026-12-20', cardId: id, createdAt: new Date(at) });
    expect(run('dailyDivinations', [], [d('l', T0 + 9)], [d('c', T0)]).rows.map(x => x.id)).toEqual(['c']);
    expect(run('dailyDivinations', [], [d('l', T0)], [d('c', T0 + 9)]).rows.map(x => x.id)).toEqual(['l']);
  });

  it('钉在首页的倒计时只有一张', () => {
    const card = (id: string, more: Row): Row => ({ id, title: id, mode: 'date', pinned: false, archived: false, createdAt: new Date(T0), ...more });
    const base = [card('a', {}), card('b', {})];
    const r = run('callingCards', base, [card('a', { pinned: true, touchedAt: T0 }), card('b', {})], [card('a', {}), card('b', { pinned: true, touchedAt: T0 + 5 })]);
    expect(r.rows.filter(x => x.pinned).map(x => x.id)).toEqual(['b']);
  });

  it('战场：攒下的点数两边加起来，掉落清单都留，面具出场次数加起来', () => {
    const base = { id: 'default', sp: 10, totalSpEarned: 100, playerHp: 90, abyssHighestRing: 2, arsenal: { relics: [{ id: 'r0' }] }, maskBattles: { m: 1 }, battleFeats: [] };
    const r = run('battleStates', [base],
      [{ ...base, sp: 7, abyssHighestRing: 4, arsenal: { relics: [{ id: 'r0' }, { id: 'rl' }] }, maskBattles: { m: 2 }, touchedAt: T0 }],
      [{ ...base, sp: 15, totalSpEarned: 105, abyssHighestRing: 3, arsenal: { relics: [{ id: 'r0' }, { id: 'rc' }] }, maskBattles: { m: 3 }, touchedAt: T0 + 5 }]);
    expect(r.rows[0]).toMatchObject({ sp: 12, totalSpEarned: 105, abyssHighestRing: 4, maskBattles: { m: 4 } });
    expect(((r.rows[0].arsenal as Row).relics as Row[]).map(x => x.id).sort()).toEqual(['r0', 'rc', 'rl']);
  });

  it('战场：两台设备各自做到过的壮举都留着（毒杀、无伤这些成就按它判）', () => {
    const base = { id: 'default', sp: 10, battleFeats: ['allout'] };
    const r = run('battleStates', [base],
      [{ ...base, battleFeats: ['allout', 'flawless'], touchedAt: T0 }],
      [{ ...base, battleFeats: ['allout', 'poison_elite'], touchedAt: T0 + 5 }]);
    expect((r.rows[0].battleFeats as string[]).slice().sort()).toEqual(['allout', 'flawless', 'poison_elite']);
    // 一边一条都没有（老数据没这个字段）：另一边的照样留着
    const none = run('battleStates', [{ id: 'default', sp: 10 }], [{ id: 'default', sp: 11, touchedAt: T0 }], [{ id: 'default', sp: 10, battleFeats: ['flawless'], touchedAt: T0 + 5 }]);
    expect(none.rows[0].battleFeats).toEqual(['flawless']);
  });

  it('委托：领过的算数，两台都领了 = 多领的退回去', () => {
    const q = (more: Row): Row => ({ id: 'q', weekKey: 'w', slot: 0, templateId: 'x', target: 7, rewardSp: 10, ...more });
    expect(run('quests', [q({})], [q({ claimedAt: 'x', })], [q({ swapped: true })]).rows[0].claimedAt).toBeUndefined();
    const one = run('quests', [q({})], [q({ claimedAt: '2026-12-20T01:00:00.000Z' })], [q({ swapped: true })]);
    expect(one.rows[0].claimedAt).toBeTruthy();
    expect(one.sp).toBe(0);
    const both = run('quests', [q({})], [q({ claimedAt: '2026-12-20T01:00:00.000Z' })], [q({ claimedAt: '2026-12-20T02:00:00.000Z' })]);
    expect(both.rows[0].claimedAt).toBe('2026-12-20T01:00:00.000Z');
    expect(both.sp).toBe(10);
  });
});

describe('写上去没等到回执的那份，云端收到过没有', () => {
  const base = [act('a')], mine = [act('a'), act('n')];
  it('自己新添的在云端（哪怕又被改过）= 收到了；一条都没有 = 没收到', () => {
    expect(landed('activities', base, mine, [act('a'), { ...act('n'), description: '又被改过' }, act('x')])).toBe(true);
    expect(landed('activities', base, mine, [act('a'), act('x')])).toBe(false);
  });
  it('改过的原样在云端 = 收到了；对面也动过同一行 = 说不准', () => {
    expect(landed('attributes', [attr(10), attr(20, { id: 'b' })], [attr(12), attr(21, { id: 'b' })], [attr(15), attr(21, { id: 'b' })])).toBe(true);
    expect(landed('attributes', [attr(10)], [attr(12)], [attr(15)])).toBeNull();
  });
  it('只删过：删掉的都不在云端 = 收到了', () => {
    expect(landed('activities', [act('a'), act('b')], [act('a')], [act('a'), act('x')])).toBe(true);
    expect(landed('activities', [act('a'), act('b')], [act('a')], [act('a'), act('b'), act('x')])).toBe(false);
  });
});

// ── 一轮里的先后和牵连 ───────────────────────────────────────────────────────

interface Given { v: Verdict; base: Row[] | null; local: Row[]; cloud: Row[] | null; absent?: boolean; alike?: boolean }
const plan = (tables: Record<string, Given>, opts: { main?: 'local' | 'cloud'; keepAll?: string[] } = {}) => {
  // 点数行带上「其中多少是记录加的」，和 sync.ts 里一样
  const { activities: a, attributes: p } = tables;
  if (p) tables = { ...tables, attributes: { ...p, local: countIn(p.local, a?.local ?? []), cloud: p.cloud && countIn(p.cloud, a?.cloud ?? [], true), base: p.base && (a && !a.base ? p.base : countIn(p.base, a?.base ?? [], true)) } };
  const t = new Map<string, PlanTable>(Object.entries(tables).map(([key, x]) => [key, { key, verdict: x.v, base: x.base, local: x.local, cloud: x.cloud, cloudAt: T0 + 9e6, absent: x.absent, alike: x.alike }]));
  const o = { strip: (_k: string, r: Record<string, unknown>) => r, main: opts.main, keepAll: opts.keepAll ? new Set(opts.keepAll) : undefined };
  return { t, out: planMerges(t, o), want: tablesToMerge(t, o) };
};

describe('记录和点数对得上', () => {
  it('两边各记各的：点数是底加两边的增量', () => {
    const { out } = plan({
      activities: { v: 'both', base: [act('a')], local: [act('a'), act('l', { guts: 3 })], cloud: [act('a'), act('c', { guts: 5 })] },
      attributes: { v: 'both', base: [attr(38)], local: [attr(41, { level: 2 })], cloud: [attr(43, { level: 2 })] },
    });
    expect(out.get('attributes')!.rows[0]).toMatchObject({ points: 46, level: 2 });
  });

  it('两台碰巧各加了同样多（两边内容一模一样）：还是两份，不当成没差别', () => {
    const { out } = plan({
      activities: { v: 'both', base: [], local: [act('l')], cloud: [act('c')] },
      attributes: { v: 'same', base: [attr(20)], local: [attr(22)], cloud: [attr(22)] },
      battleStates: { v: 'both', base: [{ id: 'default', sp: 10, totalSpEarned: 50 }], local: [{ id: 'default', sp: 12, totalSpEarned: 52 }], cloud: [{ id: 'default', sp: 12, totalSpEarned: 52 }] },
    });
    expect(out.get('attributes')!.rows[0].points).toBe(24);
    expect(out.get('battleStates')!.rows[0]).toMatchObject({ sp: 14, totalSpEarned: 54 });
  });

  it('一台删了记录（点数退了），另一台改过它所以留下：退掉的点数加回去', () => {
    const { out } = plan({
      activities: { v: 'both', base: [act('a'), act('b', { guts: 4 })], local: [act('a')], cloud: [act('a'), act('b', { guts: 4 }, { description: '改了字', touchedAt: T0 })] },
      attributes: { v: 'push', base: [attr(20)], local: [attr(16)], cloud: null },
    });
    expect(out.get('activities')!.rows).toHaveLength(2);
    expect(out.get('attributes')!.rows[0].points).toBe(20);
  });

  it('同一天的逆流两台各扣了一遍：只算一遍', () => {
    const cc = (id: string, h: number): Row => act(id, { guts: -1 }, { category: 'countercurrent', date: new Date(T0 + h * 3600_000) });
    const { out } = plan({
      activities: { v: 'both', base: [], local: [cc('l', 0)], cloud: [cc('c', 1)] },
      attributes: { v: 'both', base: [attr(20)], local: [attr(19)], cloud: [attr(19)] },
    });
    expect(out.get('activities')!.rows).toHaveLength(1);
    expect(out.get('attributes')!.rows[0].points).toBe(19);
  });

  it('同一条试炼两台都改短了：点数按用了的那份算', () => {
    const { out } = plan({
      activities: { v: 'both', base: [act('a', { guts: 4 })], local: [act('a', { guts: 3 }, { touchedAt: T0 })], cloud: [act('a', { guts: 2 }, { touchedAt: T0 + 5 })] },
      attributes: { v: 'both', base: [attr(20)], local: [attr(19)], cloud: [attr(18)] },
    });
    expect(out.get('activities')!.rows[0].pointsAwarded).toEqual({ guts: 2 });
    expect(out.get('attributes')!.rows[0].points).toBe(18);
  });

  it('同一条记录两台各删了一遍（点数各退了一遍）、或者各自改短成一样的：只算一份', () => {
    const gone = plan({
      activities: { v: 'both', base: [act('a'), act('b', { guts: 4 })], local: [act('a'), act('l')], cloud: [act('a')] },
      attributes: { v: 'both', base: [attr(20)], local: [attr(18)], cloud: [attr(16)] },
    }).out;
    expect(gone.get('attributes')!.rows[0].points).toBe(18);  // 20 − 4 + 2
    const cut = plan({
      activities: { v: 'both', base: [act('a', { guts: 4 })], local: [act('a', { guts: 3 })], cloud: [act('a', { guts: 3 }), act('c')] },
      attributes: { v: 'both', base: [attr(20)], local: [attr(19)], cloud: [attr(21)] },
    }).out;
    expect(cut.get('attributes')!.rows[0].points).toBe(21);   // 20 − 1 + 2
  });

  it('同一个本周目标两台各领了一遍奖励：多出来的那条记录去掉，点数退回', () => {
    const goal = (more: Row = {}): Row => ({ id: 'g', weekStart: '2026-12-14', weekEnd: '2026-12-20', goals: [{ type: 'activity_count', target: 5 }], completed: false, createdAt: new Date(T0 - 9e8), ...more });
    const win = (id: string, at: number): Row => act(id, { guts: 5 }, { category: 'weekly_goal', date: new Date(at) });
    const { out } = plan({
      weeklyGoals: { v: 'both', base: [goal()], local: [goal({ completed: true, completedAt: new Date(T0), touchedAt: T0 })], cloud: [goal({ completed: true, completedAt: new Date(T0 + 60_000), touchedAt: T0 + 60_000 })] },
      activities: { v: 'both', base: [], local: [win('l', T0 + 200)], cloud: [win('c', T0 + 60_200)] },
      attributes: { v: 'both', base: [attr(20)], local: [attr(25)], cloud: [attr(25)] },
    });
    expect(out.get('weeklyGoals')!.rows[0].completed).toBe(true);
    expect(out.get('activities')!.rows).toHaveLength(1);
    expect(out.get('attributes')!.rows[0].points).toBe(25);
  });

  it('一台改了升级门槛、另一台记了一笔：等级按新门槛算', () => {
    const { want, out } = plan({
      settings: { v: 'push', base: [{ id: 'default', levelThresholds: [0, 40, 90] }], local: [{ id: 'default', levelThresholds: [0, 10, 20] }], cloud: null },
      attributes: { v: 'pull', base: [attr(8)], local: [attr(8)], cloud: [attr(12)] },
    });
    expect([...want]).toEqual(['attributes']);
    expect(out.get('attributes')!.rows[0]).toMatchObject({ points: 12, level: 2 });
  });

  it('只传到一半的：记录先到、点数还没到，也按底数 + 记录算，不等点数那张', () => {
    const base = { a: [act('a')], p: countIn([attr(20)], [act('a')]) };
    const { out, want } = plan({
      activities: { v: 'pull', base: base.a, local: [act('a')], cloud: [act('a'), act('c', { guts: 5 })] },
      attributes: { v: 'same', base: base.p, local: [attr(20)], cloud: base.p },
    });
    expect([...want].sort()).toEqual(['activities', 'attributes']);
    expect(out.get('attributes')!.rows[0]).toMatchObject({ points: 25, counted: { points: 25, records: 7 } });
  });

  it('只删条目、点数留着：点数不动；两台都这么删了同一条也只算一遍；另一台改过所以那条又留下来的，点数也不多出来', () => {
    const acts = [act('a'), act('b', { guts: 4 })];
    const one = plan({
      activities: { v: 'pull', base: acts, local: acts, cloud: [act('a')] },
      attributes: { v: 'pull', base: [attr(20)], local: [attr(20)], cloud: [attr(20)] },
    }).out;
    expect(one.get('attributes')!.rows[0].points).toBe(20);
    const both = plan({
      activities: { v: 'both', base: acts, local: [act('a'), act('l', { guts: 1 })], cloud: [act('a')] },
      attributes: { v: 'both', base: [attr(20)], local: [attr(21)], cloud: [attr(20)] },
    }).out;
    expect(both.get('attributes')!.rows[0].points).toBe(21);
    const back = plan({
      activities: { v: 'both', base: acts, local: [act('a'), act('b', { guts: 4 }, { description: '改了字', touchedAt: T0 })], cloud: [act('a')] },
      attributes: { v: 'pull', base: [attr(20)], local: [attr(20)], cloud: [attr(20)] },
    }).out;
    expect(back.get('activities')!.rows).toHaveLength(2);
    expect(back.get('attributes')!.rows[0].points).toBe(20);
  });

  it('底数：两边的变动都算；同一批删两遍的扣一份；没有上次的可比就听指定的那边', () => {
    const none = { both: 0, local: 0, cloud: 0 };
    expect(mergeOwn(12, 15, 10, none, 'local')).toBe(17);
    expect(mergeOwn(12, 12, 10, { ...none, both: 2 }, 'local')).toBe(12);
    expect(mergeOwn(12, 10, 10, { ...none, local: 2 }, 'local')).toBe(10);
    expect(mergeOwn(9, 9, 10, { ...none, both: -1 }, 'local')).toBe(9);
    expect(mergeOwn(12, 15, undefined, none, 'cloud')).toBe(15);
    expect(mergeOwn(undefined, 15, 10, none, 'local')).toBe(15);
  });

  it('点数行带的数：老版本改过点数之后它就不作数，拿记录重新补；整份拉下来时两张不是同一刻的按底数重算', () => {
    const acts = [act('a'), act('b', { guts: 4 })];
    expect(countIn([attr(20)], acts)[0].counted).toEqual({ points: 20, records: 6 });
    expect(countIn([attr(20, { counted: { points: 18, records: 4 } })], acts, true)[0].counted).toEqual({ points: 20, records: 6 });
    expect(countIn([attr(18, { counted: { points: 18, records: 4 } })], acts, true)[0].counted).toEqual({ points: 18, records: 4 });
    expect(alignPoints([attr(38, { counted: { points: 38, records: 4 } })], acts, [0, 40, 90])[0]).toMatchObject({ points: 40, level: 2 });
    expect(alignPoints([attr(38)], acts, [0, 40, 90])[0]).toMatchObject({ points: 38, level: 1 });
  });

  it('记录没有底（刚升级上来）：两边的都留，点数补上另一边多出来的那些', () => {
    const { out } = plan({
      activities: { v: 'both', base: null, local: [act('a'), act('l')], cloud: [act('a'), act('c', { guts: 5 })] },
      attributes: { v: 'both', base: [attr(20)], local: [attr(22)], cloud: [attr(25)] },
    });
    expect(out.get('attributes')!.rows[0].points).toBe(27);
  });
});

describe('爬塔是一个整体', () => {
  const st = (id: string, floor: number, at = 0): Row => ({ id, level: 1, baseFloor: floor, nodes: [], createdAt: new Date(T0 + at), touchedAt: T0 + at });
  const bs = (more: Row = {}): Row => ({ id: 'default', sp: 10, totalSpEarned: 100, playerHp: 90, status: 'idle', ...more });

  it('只有一边爬过：听那边的，不算「两份」', () => {
    const { out } = plan({
      strata: { v: 'pull', base: [st('a', 1)], local: [st('a', 1)], cloud: [st('b', 9, 5)] },
      battleStates: { v: 'both', base: [bs()], local: [bs({ sp: 13 })], cloud: [bs({ playerHp: 50, touchedAt: T0 })] },
    });
    expect(out.has('strata')).toBe(false);                    // 只有云端变了：走平常的拉取
    expect(out.get('battleStates')!.rows[0]).toMatchObject({ playerHp: 50, sp: 13 });
  });

  it('两边都爬过，哪怕不是同一张表：整套跟新的那边，另一套留着', () => {
    const { out, want } = plan({
      strata: { v: 'push', base: [st('a', 1)], local: [st('l', 7, 50)], cloud: null },
      shadows: { v: 'pull', base: [], local: [], cloud: [{ id: 's', name: '影', touchedAt: T0 + 10 }] },
      battleStates: { v: 'push', base: [bs()], local: [bs({ playerHp: 40, touchedAt: T0 + 50 })], cloud: null },
    });
    expect([...want].sort()).toEqual(['battleStates', 'shadows', 'strata']);
    expect(out.get('strata')!.rows.map(x => x.id)).toEqual(['l']);
    expect(out.get('shadows')!.rows).toEqual([]);
    expect(out.get('battleStates')!.rows[0].playerHp).toBe(40);
    expect(out.get('strata')!.kept).toMatchObject([{ table: 'battle', world: { now: { where: '第 7 层' }, was: { where: '第 1 层' } } }]);
  });
});

describe('两份档案合成一份', () => {
  it('记录和任务都留；名字、设置、爬塔用主的；点数 = 主的 + 另一份多出来的记录', () => {
    const { out } = plan({
      users: { v: 'both', base: null, local: [{ id: 'l', name: '新的' }], cloud: [{ id: 'c', name: '老的' }] },
      settings: { v: 'both', base: null, local: [{ id: 'default', darkMode: true, levelThresholds: [0, 5] }], cloud: [{ id: 'default', levelThresholds: [0, 40, 90] }] },
      activities: { v: 'both', base: null, local: [act('l', { guts: 3 })], cloud: [act('a'), act('b')] },
      attributes: { v: 'both', base: null, local: [attr(3)], cloud: [attr(50, { level: 2 })] },
      strata: { v: 'both', base: null, local: [{ id: 'sl' }], cloud: [{ id: 'sc' }] },
      battleStates: { v: 'both', base: null, local: [{ id: 'default', sp: 1 }], cloud: [{ id: 'default', sp: 80 }] },
    }, { main: 'cloud' });
    expect(out.get('users')!.rows).toEqual([{ id: 'c', name: '老的' }]);
    expect(out.get('settings')!.rows[0].darkMode).toBeUndefined();
    expect(out.get('activities')!.rows).toHaveLength(3);
    expect(out.get('attributes')!.rows[0]).toMatchObject({ points: 53, level: 2 });
    expect(out.get('strata')!.rows).toEqual([{ id: 'sc' }]);
    expect(out.get('battleStates')!.rows[0].sp).toBe(80);
    expect([...out.values()].flatMap(r => r.kept)).toEqual([]);
  });

  it('云端没有塔（老版本没传过）：不拿空的换掉本机的', () => {
    const { out } = plan({
      strata: { v: 'push', base: null, local: [{ id: 'sl' }], cloud: [], absent: true },
      battleStates: { v: 'both', base: null, local: [{ id: 'default', playerHp: 40 }], cloud: [{ id: 'default', playerHp: 90 }] },
    }, { main: 'cloud' });
    expect(out.get('strata')!.rows).toEqual([{ id: 'sl' }]);
    expect(out.get('battleStates')!.rows[0].playerHp).toBe(40);
  });

  it('两边各是什么样：名字、几条记录、最近一次动静（记到以后去的不算）', () => {
    const rows: Record<string, Row[]> = {
      users: [{ id: 'u', name: ' 小林 ' }],
      activities: [act('a'), act('b', {}, { category: 'level_up' }), act('c', {}, { date: new Date(T0 + 9e9) })],
      todos: [todo()],
      todoCompletions: [{ id: 'x', todoId: 't1', date: '2026-12-19', count: 1 }],
    };
    const info = archiveInfo(k => rows[k] ?? [], ['users', 'activities', 'todos', 'todoCompletions'], T0 + 1000);
    expect(info).toEqual({ name: '小林', records: 2, total: 3, latest: T0 });
  });
});

describe('给人看的说法', () => {
  const w = { attr: (id: string) => ({ guts: '勇气', knowledge: '学识' } as Record<string, string>)[id] ?? id };
  it('任务多久一次、截止、加点', () => {
    expect(partText('todos', 'freq', { frequency: 'count', targetCount: 40, repeatDaily: true }, w)).toBe('每天 40 次');
    expect(partText('todos', 'freq', { frequency: 'count', targetCount: 2, weekdays: [0, 1, 3] }, w)).toBe('每周一、三、日 2 次');
    expect(partText('todos', 'freq', { frequency: 'single', stepGoal: 8000, repeatDaily: true }, w)).toBe('每天走到 8,000 步');
    expect(partText('todos', 'freq', { frequency: 'single', stepGoal: 12000 }, w)).toBe('一次走到 12,000 步');
    expect(partText('todos', 'due', { deadline: '2026-12-25', deadlineTime: '21:30' }, w)).toBe('12 月 25 日 21:30截止');
    expect(partText('todos', 'due', {}, w)).toBe('没有截止日');
    expect(partText('activities', 'worth', { pointsAwarded: { guts: 2, knowledge: 0 } }, w)).toBe('勇气 +2');
  });
  it('说不出口的、说出来一样的：不留', () => {
    expect(partText('todos', 'sortOrder', { sortOrder: 3 }, w)).toBe('');
    expect(worthKeeping('todos', 'sortOrder', { sortOrder: 3 }, { sortOrder: 4 })).toBe(false);
    expect(worthKeeping('todos', 'title', { title: '晨跑 ' }, { title: '晨跑' })).toBe(false);
  });
  it('标题', () => {
    expect(rowTitle('dailyDivinations', { date: '2026-12-20' })).toBe('12 月 20 日的塔罗');
    expect(rowTitle('activities', { description: '读'.repeat(40) })).toBe(`${'读'.repeat(24)}…`);
    expect(partTitle('settings', 'attributeNames.guts', w)).toBe('属性名 · 勇气');
    expect(partTitle('users', 'name', w)).toBe('名字');
  });
  it('多久以前', () => {
    const now = new Date(2026, 11, 22, 9, 0, 0).getTime();
    expect(agoText(null, now)).toBe('还没有');
    expect(agoText(now - 30_000, now)).toBe('刚刚');
    expect(agoText(now - 12 * 60_000, now)).toBe('12 分钟前');
    expect(agoText(now - 3 * 3600_000, now)).toBe('3 小时前');
    expect(agoText(now - 11 * 3600_000, now)).toBe('昨天');
    expect(agoText(now - 5 * 86400_000, now)).toBe('5 天前');
    expect(agoText(new Date(2026, 9, 5).getTime(), now)).toBe('10 月 5 日');
    expect(agoText(new Date(2025, 9, 5).getTime(), now)).toBe('2025 年 10 月 5 日');
  });
  it('上去几条、下来几条：只数自己写下的，升级那种系统记的不算', () => {
    expect(countChanges('activities', [act('a'), act('b')], [{ ...act('a'), description: '改' }, act('c'), act('d', {}, { category: 'level_up' })])).toBe(3);
    expect(countChanges('attributes', [attr(1)], [attr(2)])).toBe(0);
  });
});
