import { describe, expect, it } from 'vitest';
import { planNotifications, type NotifSnapshot } from '@/utils/notifications';
import type { NotifContentType } from '@/types';

/** 到点说哪一句（第 38 批 ii / jj）：App 没在跑的时候，原生照着留下的几句改口 */
const snap = (contents: NotifContentType[], p: Partial<NotifSnapshot> = {}): NotifSnapshot => ({
  enabled: true, slots: [{ id: 'eve', time: '21:30', enabled: true, label: '夜间', contents }],
  attributeNames: { knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' },
  tarotDrawnToday: false, todosLeft: [3, 5, 5, 0], countercurrentWarnings: [], loggedToday: false, ...p,
});
const plan = (s: NotifSnapshot) => planNotifications(s, new Date(2026, 11, 23, 10, 0));
const pact = { partnerName: '小林', title: '晨跑', todoId: 't1', nudged: false, doneToday: false, daysAhead: 7 };

describe('还有几件', () => {
  it('哪天的提醒说哪天的数；那天没事就不提', () => {
    const days = plan(snap(['todos']));
    expect(days.map(d => [d.at.getDate(), /\d+/.exec(d.body)?.[0]])).toEqual([[23, '3'], [24, '5'], [25, '5']]);
  });

  it('留一份底稿给原生：件数写成 {n}，另带着现在算的是几件', () => {
    const [d] = plan(snap(['todos']));
    expect(d.say).toEqual([{ when: 'todos', n: 3, title: d.title, body: d.body.replace('3', '{n}') }]);
  });

  it('助手口吻的也一样', () => {
    const [d] = plan(snap(['todos'], { aiCopy: { todos: { title: '喂', body: '还有{n}件呢' } } }));
    expect([d.body, d.say![0].body]).toEqual(['还有3件呢', '还有{n}件呢']);
  });
});

describe('能替它说的', () => {
  it('今天还没记录：记过了就改说待办，和「今天已经记过」时直接排出来的是同一句', () => {
    const [d] = plan(snap(['record', 'todos'])), [logged] = plan(snap(['record', 'todos'], { loggedToday: true }));
    expect(d.say!.map(s => s.when)).toEqual(['record', 'todos']);
    expect(d.say![0]).toEqual({ when: 'record', title: d.title, body: d.body });
    expect(d.say![1].body.replace('{n}', '3')).toBe(logged.body);
  });

  it('没别的可说：只有自己这一句，说不上了就撤掉', () => {
    expect(plan(snap(['record']))[0].say).toHaveLength(1);
    expect(plan(snap(['record', 'todos'], { todosLeft: [0, 2] }))[0].say).toHaveLength(1);
  });

  it('约好的那件：带着是哪条任务；后面依次是还没记录、还有几件', () => {
    const [d] = plan(snap(['record', 'todos', 'together'], { together: pact }));
    expect(d.body).toContain('小林');
    expect(d.say!.map(s => [s.when, s.todo])).toEqual([['pact', 't1'], ['record', undefined], ['todos', undefined]]);
  });

  it('到第一句「什么时候都对」的为止；「只投一次」的不拿来替：原生换上了它，这头不知道已经说过', () => {
    const [d] = plan(snap(['together', 'tarot', 'record', 'summary'], { together: pact, summaryNotice: { id: 's' } }));
    expect(d.say!.map(s => s.when)).toEqual(['pact', undefined]);
    expect(d.say![1].body).not.toContain('总结');
  });

  it('说的是别的事，不留', () => {
    expect('say' in plan(snap(['tarot', 'record', 'todos']))[0]).toBe(false);
  });
});

describe('iPhone 桌面上摆着能勾的清单：到时候勾过没有，现在说不准', () => {
  it('不写死件数、不说「还没」，也不用助手那句；改口的底稿没人读，不留', () => {
    const p = { unsure: true, together: pact, aiCopy: { todos: { title: '喂', body: '还有{n}件呢' }, record: { title: '喂', body: '今天还没记呢' } } };
    for (const c of ['todos', 'record', 'together'] as const) for (const d of plan(snap([c], p))) {
      expect(d.body).toMatch(/[？?]|怎么样/);
      expect(d.body).not.toMatch(/\d|还没有|还没完成|呢/);
      expect('say' in d).toBe(false);
    }
  });

  it('今天的都勾完了、记过了：照样不提', () => {
    expect(plan(snap(['todos'], { unsure: true, todosLeft: [0, 0] }))).toEqual([]);
    expect(plan(snap(['record'], { unsure: true, loggedToday: true }))[0].at.getDate()).toBe(24);
  });
});
