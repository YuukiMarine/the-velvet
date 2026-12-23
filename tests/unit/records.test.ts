import { describe, expect, it } from 'vitest';
import { filterCount, filterRecords, groupRecords, isFiltering, monthsToOpen, NO_FILTER } from '@/components/records/filter';
import { gainsOf, isKeyRecord, pointsOf, recordKindsOf } from '@/components/records/kinds';
import type { Activity } from '@/types';

const P = (o: Partial<Activity['pointsAwarded']> = {}) => ({ knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0, ...o });
let n = 0;
const rec = (date: string, description: string, x: Partial<Activity> = {}): Activity => ({ id: `a${n++}`, userId: 'u', date: new Date(date), description, pointsAwarded: P(), method: 'local', ...x });

describe('记录页 · 筛选', () => {
  const run = rec('2026-12-20T08:00:00', '晨跑三公里', { pointsAwarded: P({ guts: 2, charm: 1 }) });
  const book = rec('2026-11-02T21:00:00', '读完一本书', { pointsAwarded: P({ knowledge: 3 }), important: true });
  const quest = rec('2025-12-24T10:00:00', '完成待办: 写周报', { pointsAwarded: P({ knowledge: 1 }), method: 'todo' });
  const all = [run, book, quest];
  const pick = (f: Partial<typeof NO_FILTER>) => filterRecords(all, { ...NO_FILTER, ...f }).map((a) => a.id);

  it('什么都没选就是全部', () => { expect(pick({})).toEqual([run.id, book.id, quest.id]); expect(isFiltering(NO_FILTER)).toBe(false); });
  it('属性可多选，副加成也算', () => { expect(pick({ attrs: ['charm'] })).toEqual([run.id]); expect(pick({ attrs: ['charm', 'knowledge'] })).toEqual([run.id, book.id, quest.id]); });
  it('来源、年份、月份、重要', () => {
    expect(pick({ source: 'todo' })).toEqual([quest.id]);
    expect(pick({ year: 2026 })).toEqual([run.id, book.id]);
    expect(pick({ year: 2026, month: 11 })).toEqual([book.id]);
    expect(pick({ key: true })).toEqual([book.id]);
  });
  it('搜索不分大小写、去掉两头空格', () => { const x = rec('2026-12-01T08:00:00', 'Finished PRD'); expect(filterRecords([x], { ...NO_FILTER, q: ' prd ' })).toHaveLength(1); expect(isFiltering({ ...NO_FILTER, q: '  ' })).toBe(false); });
  it('开着几个条件：属性按个数算，月份跟着年份只算一个', () => expect(filterCount({ ...NO_FILTER, attrs: ['charm', 'guts'], source: 'todo', year: 2026, month: 3, key: true })).toBe(5));
  it('收官了的大事，它的每一步从列表里收起来；没收官的照常显示', () => {
    const step = (deal: string) => rec('2026-12-10T10:00:00', '完成小步', { category: 'bigdeal_step', bigDealId: deal }), done = rec('2026-12-18T21:00:00', '大事收官', { category: 'bigdeal_clear', bigDealId: 'd1' });
    const open = step('d2');
    expect(filterRecords([done, step('d1'), open], NO_FILTER).map((a) => a.id)).toEqual([done.id, open.id]);
  });
});

describe('记录页 · 分组', () => {
  const list = [rec('2026-12-20T08:00:00', 'a', { pointsAwarded: P({ guts: 2 }) }), rec('2026-12-20T22:00:00', 'b', { pointsAwarded: P({ charm: 1 }) }), rec('2026-12-03T09:00:00', 'c'), rec('2026-11-30T23:59:00', 'd'), rec('2025-12-31T23:00:00', 'e')];
  const groups = groupRecords(list);

  it('年、月、日都是新的在前，一天之内照原来的先后', () => {
    expect(groups.map((g) => g.y)).toEqual([2026, 2025]);
    expect(groups[0].months.map((m) => m.m)).toEqual([12, 11]);
    expect(groups[0].months[0].days.map((d) => d.date.getDate())).toEqual([20, 3]);
    expect(groups[0].months[0].days[0].items.map((a) => a.description)).toEqual(['a', 'b']);
  });
  it('条数和当天的点数', () => { expect(groups.map((g) => g.count)).toEqual([4, 1]); expect(groups[0].months.map((m) => m.count)).toEqual([3, 1]); expect(groups[0].months[0].days[0].pts).toBe(3); });
  it('搜索时从新到旧摊开，摊够了就停', () => { expect([...monthsToOpen(groups)]).toEqual(['2026-12', '2026-11', '2025-12']); expect([...monthsToOpen(groups, 3)]).toEqual(['2026-12']); expect([...monthsToOpen(groups, 0)]).toEqual([]); });
});

describe('记录页 · 种类', () => {
  it('普通的一条没有种类；升级、成就、技能都算重要', () => {
    expect(recordKindsOf(rec('2026-12-20T08:00:00', '晨跑'))).toEqual([]);
    expect(isKeyRecord(rec('2026-12-20T08:00:00', '知识提升', { levelUps: [{ attribute: 'knowledge', fromLevel: 2, toLevel: 3 }] }))).toBe(true);
    expect(isKeyRecord(rec('2026-12-20T08:00:00', '晨跑'))).toBe(false);
  });
  it('点数从多到少排，零分的不算', () => { const a = rec('2026-12-20T08:00:00', 'x', { pointsAwarded: P({ charm: 1, guts: 3 }) }); expect(gainsOf(a)).toEqual([['guts', 3], ['charm', 1]]); expect(pointsOf(a)).toBe(4); });
});
