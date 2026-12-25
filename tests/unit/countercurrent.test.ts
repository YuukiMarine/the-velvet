/** 逆流：今天扣哪几项、哪几条该退、明天要扣哪几项（utils/countercurrent） */
import { describe, expect, it } from 'vitest';
import type { Activity, AttributeId } from '@/types';
import { attrsAtRisk, attrsToDecay, tideReturns } from '@/utils/countercurrent';

const zero = { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 };
const row = (date: string, pts: Partial<Record<AttributeId, number>>, over: Partial<Activity> = {}): Activity => ({
  id: over.id ?? date, userId: 'u', date: new Date(date), description: 'x', method: 'local', pointsAwarded: { ...zero, ...pts }, ...over,
});
const tide = (date: string, attr: AttributeId, id = `tide-${date}-${attr}`) => row(date, { [attr]: -1 }, { id, category: 'countercurrent' });
const trial = (attr: AttributeId, passed: boolean) => ({ id: 't', sec: 1500, plannedMin: 25, passed, mode: 'countdown' as const, base: 0, attr });
// 魅力是 0：没得扣
const attributes = (['knowledge', 'guts', 'dexterity', 'kindness', 'charm'] as AttributeId[]).map((id) => ({ id, points: id === 'charm' ? 0 : 10 }));
const today = new Date('2026-12-20T08:00:00');
const due = (activities: Activity[], over: { enabledAt?: string; already?: AttributeId[]; today?: Date } = {}) => attrsToDecay({ attributes, activities, today, ...over });
const risk = (activities: Activity[], enabledAt?: string) => attrsAtRisk({ attributes, activities, enabledAt, today });

describe('今天扣哪几项', () => {
  it('昨天、前天、大前天都没长的扣；三天里长过的、已经是 0 的不扣', () => {
    expect(due([row('2026-12-17T23:00:00', { knowledge: 1 }), row('2026-12-16T10:00:00', { guts: 3 })])).toEqual(['guts', 'dexterity', 'kindness']);
  });

  it('今天已经长过的不扣：先在别处记了一笔，再回到首页（用户反馈的那种误扣）', () => {
    expect(due([row('2026-12-20T07:00:00', { kindness: 1 })])).toEqual(['knowledge', 'guts', 'dexterity']);
    // 刚过零点就记的也是今天；昨晚 23:59 记的算昨天，一样不扣
    expect(due([row('2026-12-20T00:00:30', { kindness: 1 }), row('2026-12-19T23:59:50', { guts: 1 })])).toEqual(['knowledge', 'dexterity']);
  });

  it('哪种记录给的点都算长：大事的小步 / 收官、同伴、记账、周目标、战场、愿望', () => {
    const cats = ['bigdeal_step', 'bigdeal_clear', 'confidant', 'ledger', 'weekly_goal', 'shadow_defeat', 'wish_fulfilled', 'calling_card_clear'] as const;
    for (const category of cats) expect(due([row('2026-12-19T12:00:00', { guts: 2 }, { category })]), category).toEqual(['knowledge', 'dexterity', 'kindness']);
  });

  it('今天扣过的不再扣；昨天扣过的不影响今天', () => {
    expect(due([tide('2026-12-20T06:00:00', 'guts')])).toEqual(['knowledge', 'dexterity', 'kindness']);
    expect(due([tide('2026-12-19T06:00:00', 'guts')])).toEqual(['knowledge', 'guts', 'dexterity', 'kindness']);
  });

  it('那条逆流记录被删掉了：记得今天扣过，不再扣一遍', () => {
    expect(due([], { already: ['guts', 'dexterity'] })).toEqual(['knowledge', 'kindness']);
  });

  it('对着它试炼通过了算长（那天的点拿满了、这一场没给点也算）；没走满的不算', () => {
    expect(due([row('2026-12-20T07:30:00', {}, { trial: trial('kindness', true) }), row('2026-12-20T07:50:00', {}, { id: 'b', trial: trial('guts', false) })])).toEqual(['knowledge', 'guts', 'dexterity']);
    expect(due([row('2026-12-18T21:00:00', {}, { trial: trial('kindness', true) })])).toEqual(['knowledge', 'guts', 'dexterity']);
    const more = { ...trial('kindness', true), attrs: ['kindness', 'dexterity'] as AttributeId[] };
    expect(due([row('2026-12-20T07:30:00', {}, { trial: more })])).toEqual(['knowledge', 'guts']);
  });

  it('今天因为试炼没走满扣过的那一项不再扣；昨天的不管', () => {
    expect(due([row('2026-12-20T07:30:00', { guts: -1 }, { category: 'trial_fine' })])).toEqual(['knowledge', 'dexterity', 'kindness']);
    expect(due([row('2026-12-19T07:30:00', { guts: -1 }, { category: 'trial_fine' })])).toEqual(['knowledge', 'guts', 'dexterity', 'kindness']);
  });

  it('刚打开逆流不满三天：不扣', () => {
    expect(due([], { enabledAt: '2026-12-18' })).toEqual([]);
    expect(due([], { enabledAt: '2026-12-17' })).toHaveLength(4);
    expect(due([])).toHaveLength(4); // 很早就开着、没记日期的
  });

  it('跨月：1 号往回数三天', () => {
    expect(due([row('2026-11-30T12:00:00', { guts: 1 }), row('2026-11-28T12:00:00', { knowledge: 1 }), row('2026-11-27T12:00:00', { kindness: 1 })], { today: new Date('2026-12-01T09:00:00') })).toEqual(['dexterity', 'kindness']);
  });
});

describe('扣错了的退回来', () => {
  const back = (activities: Activity[]) => tideReturns(activities, today).map((r) => [r.attr, r.points, r.id]);

  it('早上扣了，后来今天又长了：退', () => {
    expect(back([tide('2026-12-20T06:00:00', 'guts', 't1'), row('2026-12-20T09:00:00', { guts: 2 })])).toEqual([['guts', 1, 't1']]);
  });

  it('补录了昨天的 / 别的设备昨天那条晚一步才同步过来：退', () => {
    expect(back([tide('2026-12-20T06:00:00', 'guts', 't1'), tide('2026-12-20T06:00:00', 'kindness', 't2'), row('2026-12-19T12:00:00', { guts: 1 })])).toEqual([['guts', 1, 't1']]);
  });

  it('两台设备各扣了一次、同步到一起：留最早的一条，多的退', () => {
    expect(back([tide('2026-12-20T09:00:00', 'guts', 'late'), tide('2026-12-20T06:00:00', 'guts', 'early')])).toEqual([['guts', 1, 'late']]);
  });

  it('该扣的不退；过去日子的不翻旧账', () => {
    expect(back([tide('2026-12-20T06:00:00', 'guts'), row('2026-12-16T09:00:00', { guts: 1 }), row('2026-12-20T09:00:00', { charm: 1 })])).toEqual([]);
    expect(back([tide('2026-12-19T06:00:00', 'guts'), row('2026-12-19T09:00:00', { guts: 1 })])).toEqual([]);
  });

  it('退回来之后再算一遍：不会又扣上', () => {
    const after = [row('2026-12-20T09:00:00', { guts: 2 })];
    expect(due(after)).not.toContain('guts');
    expect(tideReturns(after, today)).toEqual([]);
  });
});

describe('预警：明天要扣哪几项', () => {
  it('今天和前两天都没长的；和真的扣减用同一个「长」', () => {
    expect(risk([row('2026-12-18T09:00:00', { knowledge: 1 }), row('2026-12-17T09:00:00', { guts: 1 })])).toEqual(['guts', 'dexterity', 'kindness']);
    expect(risk([row('2026-12-20T07:00:00', { dexterity: 1 }, { category: 'bigdeal_step' })])).toEqual(['knowledge', 'guts', 'kindness']);
  });

  it('今天已经扣过的不再提；开启不满两天的不提', () => {
    expect(risk([tide('2026-12-20T06:00:00', 'guts')])).toEqual(['knowledge', 'dexterity', 'kindness']);
    expect(risk([], '2026-12-19')).toEqual([]);
    expect(risk([], '2026-12-18')).toHaveLength(4);
  });

  it('预警里说要扣的，第二天一早没有新记录就真的扣；预警里没有的不扣', () => {
    const cases = [
      [row('2026-12-18T09:00:00', { knowledge: 1 })],
      [row('2026-12-20T09:00:00', { knowledge: 1 }), row('2026-12-19T09:00:00', { guts: 1 }, { category: 'confidant' })],
      [row('2026-12-17T09:00:00', { knowledge: 1, kindness: 1 })],
    ];
    for (const rows of cases) expect(due(rows, { today: new Date('2026-12-21T08:00:00') })).toEqual(risk(rows));
  });
});
