import { describe, expect, it } from 'vitest';
import { planNotifications, type NotifSnapshot } from '@/utils/notifications';
import type { NotifContentType } from '@/types';

/** 「今天还没记录」那条（第 38 批 ii）：带上「要是记过了改说什么」，App 没在跑的时候原生照着改 */
const snap = (contents: NotifContentType[], p: Partial<NotifSnapshot> = {}): NotifSnapshot => ({
  enabled: true, slots: [{ id: 'eve', time: '21:30', enabled: true, label: '夜间', contents }],
  attributeNames: { knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' },
  tarotDrawnToday: false, incompleteTodoCount: 3, hasActiveDailyTodos: true, countercurrentWarnings: [], loggedToday: false, ...p,
});
const plan = (s: NotifSnapshot) => planNotifications(s, new Date(2026, 11, 23, 10, 0));

describe('今天还没记录', () => {
  it('同一个时段还排着待办：记过了就改说待办，说的是那一天的数', () => {
    const [today, tomorrow] = plan(snap(['record', 'todos']));
    expect(today.logged).toEqual({ title: expect.any(String), body: expect.stringContaining('3') });
    expect(today.logged!.body).not.toBe(today.body);
    expect(tomorrow.logged).toBeTruthy();
    // 换上的那句，和「今天已经记过」时直接排出来的一模一样
    const [logged] = plan(snap(['record', 'todos'], { loggedToday: true }));
    expect(today.logged).toEqual({ title: logged.title, body: logged.body });
  });

  it('没别的可说：记过了就撤掉', () => {
    expect(plan(snap(['record']))[0].logged).toBeNull();
    expect(plan(snap(['record', 'todos'], { incompleteTodoCount: 0 }))[0].logged).toBeNull();
  });

  it('说的是别的事，不带这个记号', () => {
    expect('logged' in plan(snap(['record', 'todos'], { loggedToday: true }))[0]).toBe(false);
    expect('logged' in plan(snap(['tarot', 'record']))[0]).toBe(false);
  });
});
