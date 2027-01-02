/** 用法（第 51 批 d）：只认列好的名字、自己排的比包优先、收不起来的收不起来、没有明面上的路不行 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFlow } from '@/flow/read';
import { mixFlow } from '@/flow';
import { arrangeMenu, PLAIN_WHEEL, wheelIds } from '@/flow/arrange';
import { factReader, fillFacts, rowsOf } from '@/flow/facts';
import { inRoutine, routineNow, routineSince } from '@/flow/steps';
import { CENTER_ACTS_OK } from './flow.fixture';
import { validatePack } from '@/themepack/validate';
import { applyPack, getActivePack, getWornPack, leavePack, packFlow, packTheme, revertPack, setPackHalves } from '@/themepack/runtime';
import { readSession } from '@/themepack/session';
import { resolveBottomNav } from '@/utils/bottomNav';
import type { PackFlow, ThemePack } from '@/themepack/contract';

const read = (raw: unknown) => { const told: string[] = []; return { flow: readFlow(raw, (p, w) => told.push(`${p} ${w}`)), told }; };
const base = { format: 1, id: 'my.x', name: '试', version: '1.0.0', author: '我', license: 'CC0', extends: 'neutral', colors: { light: { ink: '#111111', surface: '#ffffff', stage: '#f4f4f4', accent: '#1b57ff', onAccent: '#ffffff' } } };
const packOf = (more: object) => validatePack({ ...base, ...more });

describe('读一份用法', () => {
  it('认识的都收，不认识的说一声丢掉', () => {
    const { flow, told } = read({ home: ['next', 'next', 'nope', 'card.now'], menu: ['ledger', 'x'], hide: ['battle', 'settings', 'theme', 'about'], wheel: ['assistant', 'trial'], nav: ['dashboard', 'ledger'], start: 'ledger', pace: 0.7, celebrate: 'small', haptics: 'off', center: 'record', swipe: { left: 'later', right: 'boom' }, sounds: { nav: 'off', beep: 'blue', level: 'green' }, extra: 1 });
    expect(flow).toEqual({ home: ['next', 'card.now'], menu: ['ledger'], hide: ['battle'], wheel: ['assistant', 'trial'], nav: ['ledger'], start: 'ledger', pace: 0.7, celebrate: 'small', haptics: 'off', center: 'record', swipe: { left: 'later' }, sounds: { nav: 'off' } });
    expect(told).toEqual(['home[1] twice', 'home[2] unknown', 'menu[1] unknown', 'hide.settings keep', 'hide.theme keep', 'hide.about keep', 'nav[0] unknown', 'sounds.beep unknown', 'sounds.level unknown', 'swipe.right unknown', 'extra unknown']);
  });
  it('乱七八糟的东西不会炸，也不会漏进来', () => {
    for (const raw of [null, undefined, 3, 'x', [], { home: 'next' }, { cards: [null, 1, { id: 'A B' }] }, { routines: [{ id: 'a', name: '早', from: '6:00', to: '07:00', steps: ['tarot'] }] }, { pace: 'fast' }, { center: 'go.nowhere' }, { home: ['__proto__', 'constructor'] }, { center: 'go.constructor' }]) expect(read(raw).flow).toEqual({});
    expect(read({ pace: 9 })).toEqual({ flow: { pace: 2 }, told: ['pace range'] });
  });
  it('小卡片：五种行，数不认识的那一行不要', () => {
    const { flow, told } = read({ cards: [{ id: 'a', title: '今天', rows: [{ text: '还剩 {today.left} 件' }, { text: '{secret.key}' }, { num: 'streak', label: '连着', unit: '天' }, { bar: 'today.done', of: 'today.total' }, { bar: 'today.done', of: 0 }, { buttons: [{ label: '写', do: 'record' }, { label: '坏', do: 'rm -rf' }] }, { list: 'todos', n: 99 }] }] });
    expect(flow.cards).toEqual([{ id: 'a', title: '今天', rows: [{ text: '还剩 {today.left} 件' }, { num: 'streak', label: '连着', unit: '天' }, { bar: 'today.done', of: 'today.total' }, { buttons: [{ label: '写', do: 'record' }] }] }]);
    expect(told).toEqual(['cards[0].rows[1] fact', 'cards[0].rows[4] fact', 'cards[0].rows[5].buttons[1].do act', 'cards[0].rows[6] many']);
  });
  it('流程：一步可以只写名字，也可以换个说法', () => {
    const { flow } = read({ routines: [{ id: 'm', name: '早上', from: '06:00', to: '10:00', steps: ['tarot', { do: 'record', say: '写一句' }, 'dance'], done: '走吧' }] });
    expect(flow.routines).toEqual([{ id: 'm', name: '早上', from: '06:00', to: '10:00', steps: [{ do: 'tarot' }, { do: 'record', say: '写一句' }], done: '走吧' }]);
  });
  it('中间的键能挑的都认得', () => { for (const a of CENTER_ACTS_OK) expect(readFlow({ center: a }).center).toBe(a); });
});

describe('听谁的', () => {
  const pack: PackFlow = { home: ['next'], pace: 0.5, cards: [{ id: 'a', rows: [{ num: 'streak' }] }, { id: 'b', rows: [{ num: 'level' }] }] };
  it('自己排过的哪一项，就不听包的那一项；别的照包的', () => {
    const f = mixFlow({ home: ['today'] }, pack);
    expect([f.home, f.pace, f.from.home, f.from.pace]).toEqual([['today'], 0.5, 'mine', 'pack']);
  });
  it('都没写就是原来的', () => {
    const f = mixFlow({}, null);
    expect([f.home, f.pace, f.celebrate, f.haptics, f.center, f.start, f.swipe, f.from]).toEqual([null, 1, 'full', 'normal', 'assistant', 'dashboard', { left: 'none', right: 'none' }, {}]);
  });
  it('小卡片两边的都在，同一张听自己的', () => {
    const f = mixFlow({ cards: [{ id: 'a', rows: [{ text: '我的' }] }] }, pack);
    expect(f.cards.map((c) => [c.id, c.rows.length, 'text' in c.rows[0]])).toEqual([['a', 1, true], ['b', 1, false]]);
  });
});

describe('菜单和转盘', () => {
  const keys = ['statistics', 'battle', 'theme', 'achievements', 'astrology', 'ledger', 'trial', 'settings', 'about'].map((key) => ({ key }));
  const ids = (menu: PackFlow['menu'] | null, hide: PackFlow['hide'] = []) => arrangeMenu(keys, { menu: menu ?? null, hide: hide ?? [] }).map((e) => e.key);
  it('没写到的接在后面，收起来的不出现', () => {
    expect(ids(null)).toEqual(keys.map((k) => k.key));
    expect(ids(['ledger', 'settings'], ['battle', 'astrology'])).toEqual(['ledger', 'settings', 'statistics', 'theme', 'achievements', 'trial', 'about']);
  });
  const wheel = (o: Partial<Parameters<typeof wheelIds>[0]> = {}) => wheelIds({ wheel: null, hide: [], open: () => true, menuOnBar: true, assistantAway: false, ...o });
  it('平时就是原来那七格', () => expect(wheel()).toEqual(PLAIN_WHEEL));
  it('一直是七格，不重复；菜单、助手不在底部栏上时转盘上一定有', () => {
    for (const w of [null, ['trial'], ['assistant', 'trial', 'battle', 'statistics', 'ledger', 'todos', 'activities']] as const) for (const menuOnBar of [true, false]) for (const assistantAway of [true, false]) {
      const got = wheel({ wheel: w, hide: ['astrology', 'achievements'], menuOnBar, assistantAway });
      expect(got).toHaveLength(7); expect(new Set(got).size).toBe(7);
      if (!menuOnBar) expect(got).toContain('menu');
      if (assistantAway) expect(got).toContain('assistant');
    }
  });
  it('关掉的功能让位给后面的', () => expect(wheel({ open: (p) => p !== 'ledger' })).toEqual(['astrology', 'activities', 'todos', 'cooperation', 'achievements', 'settings', 'statistics']));
});

describe('流程的时间', () => {
  const at = (h: number, m = 0) => new Date(2027, 0, 2, h, m), day = { from: '06:00', to: '10:00' }, night = { from: '22:00', to: '02:00' };
  it('跨过零点也算对', () => {
    expect([inRoutine(day, at(5, 59)), inRoutine(day, at(6)), inRoutine(day, at(10))]).toEqual([false, true, false]);
    expect([inRoutine(night, at(21)), inRoutine(night, at(23)), inRoutine(night, at(1)), inRoutine(night, at(2))]).toEqual([false, true, true, false]);
    expect(routineSince(night, at(1)).getDate()).toBe(1);
    expect(routineSince(night, at(23)).getDate()).toBe(2);
  });
  it('几份重叠时，听刚开始的那份', () => {
    const mk = (id: string, from: string, to: string) => ({ id, name: id, from, to, steps: [{ do: 'record' as const }] });
    expect(routineNow([mk('a', '06:00', '23:00'), mk('b', '20:00', '23:00')], at(21))?.id).toBe('b');
    expect(routineNow([mk('a', '06:00', '08:00')], at(12))).toBeNull();
  });
});

describe('卡片上的数', () => {
  const src = {
    todos: [{ id: 't1', title: 'a', attribute: 'guts', points: 1, frequency: 'single', isActive: true, createdAt: new Date() }, { id: 't2', title: 'b', attribute: 'guts', points: 1, frequency: 'single', isActive: true, createdAt: new Date() }],
    activities: [{ id: 'a1', date: new Date(2027, 0, 2, 9), description: '跑步', method: 'local', pointsAwarded: {} }, { id: 'a2', date: new Date(2027, 0, 1, 9), description: '升级', method: 'local', category: 'level_up', pointsAwarded: {} }],
    attributes: [{ id: 'guts', points: 30, level: 3 }, { id: 'charm', points: 12, level: 2 }], ledgerEntries: [], callingCards: [], confidants: [{}, {}], settings: { currency: 'CNY' },
    getTodayTodoProgress: (id: string) => ({ count: id === 't1' ? 1 : 0, target: 1, isComplete: id === 't1' }), getCallingCardProgress: () => null, getLedgerPeriod: () => ({ key: '2027-01', start: '2027-01-01', end: '2027-01-31' }), getBudget: () => undefined,
  };
  const fact = factReader(src as never, new Date(2027, 0, 2, 12));
  it('算得对；没有的数写一横', () => {
    expect([fact('today.total').n, fact('today.done').n, fact('today.left').n, fact('points').n, fact('level').n, fact('records.today').n, fact('records.total').n, fact('mates').n, fact('level.guts').n]).toEqual([2, 1, 1, 42, 5, 1, 1, 2, 3]);
    expect([fact('goal.days').text, fact('ledger.left').text, fact('ledger.today').text]).toEqual(['—', '—', '¥0']);
  });
  it('一句话里的数换进去；没有这个数就整句不说', () => {
    expect(fillFacts('还剩 {today.left} 件', fact)).toBe('还剩 1 件');
    expect(fillFacts('离那天 {goal.days} 天', fact)).toBeNull();
  });
  it('记账关掉，和钱有关的行就不画', () => expect(rowsOf({ id: 'a', rows: [{ text: '花了 {ledger.today}' }, { num: 'ledger.left' }, { bar: 'today.done', of: 'ledger.left' }, { num: 'streak' }] }, false)).toEqual([{ num: 'streak' }]));
});

describe('包里的用法和说法', () => {
  it('过得了校验，原样留下；不对的说给人听', () => {
    const r = packOf({ flow: { home: ['card.a', 'next'], hide: ['settings'] }, voice: { attributes: { guts: '胆识', luck: '运气' }, levels: { guts: ['生手', '', '熟手'] }, achievements: { nope: { title: 'x' }, first_step: { title: '开张' } }, persona: { name: '馆员' } } });
    expect(r.errors).toEqual([]);
    expect(r.pack?.flow).toEqual({ home: ['card.a', 'next'] });
    expect(r.pack?.voice?.attributes).toEqual({ guts: '胆识' });
    expect(r.pack?.voice?.levels).toEqual({ guts: ['生手'] });
    expect(r.pack?.voice?.persona).toBeUndefined();
    expect(r.warnings.map((w) => w.path)).toEqual(expect.arrayContaining(['flow.hide.settings', 'flow.home', 'voice.attributes.luck', 'voice.persona']));
  });
  it('成就只认内置的那些 id', () => {
    const r = validatePack({ ...base, voice: { achievements: { a: { title: '甲' }, b: { text: '乙' } } } }, { achievements: ['a'] });
    expect(r.pack?.voice?.achievements).toEqual({ a: { title: '甲' } });
  });
});

/** 换包要碰到的那几样页面上的东西：根元素、样式标签、本机存储 */
const fakePage = () => {
  const attrs = new Map<string, string>(), ids = new Map<string, { id: string; textContent: string; remove: () => void }>(), kept = new Map<string, string>();
  const root = { setAttribute: (k: string, v: string) => attrs.set(k, v), removeAttribute: (k: string) => attrs.delete(k), hasAttribute: (k: string) => attrs.has(k), classList: { contains: () => false } };
  vi.stubGlobal('document', { title: '靛蓝色房间', documentElement: root, getElementById: (id: string) => ids.get(id) ?? null, createElement: () => { const el = { id: '', textContent: '', remove: () => ids.delete(el.id) }; return el; }, head: { appendChild: (el: { id: string; textContent: string; remove: () => void }) => ids.set(el.id, el) } });
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
};

describe('长相和用法两个开关', () => {
  beforeEach(() => { fakePage(); leavePack(); });
  const pack = packOf({ flow: { nav: ['ledger', 'trial', 'menu'], pace: 0 } }).pack as ThemePack, nav = () => resolveBottomNav({} as never);
  it('只要用法：界面按没换包画，排法照包的；关机再开还记得', async () => {
    await applyPack(pack);
    expect([getActivePack()?.id, packTheme(), nav()]).toEqual(['my.x', 'custom', ['ledger', 'trial', 'menu']]);
    setPackHalves({ look: false, use: true });
    expect([getActivePack(), packTheme(), getWornPack()?.id, packFlow()?.pace, nav()[0]]).toEqual([null, null, 'my.x', 0, 'ledger']);
    expect(readSession()).toMatchObject({ id: 'my.x', css: '', half: { look: false, use: true } });
    expect(document.documentElement.hasAttribute('data-theme-pack')).toBe(false);
  });
  it('只要长相：排法回到原来的', async () => {
    await applyPack(pack); setPackHalves({ look: true, use: false });
    expect([getActivePack()?.id, packFlow(), nav()]).toEqual(['my.x', null, ['actions', 'cooperation', 'menu']]);
  });
  it('自己排过底部栏的，包的不算', async () => { await applyPack(pack); expect(resolveBottomNav({ bottomNavItems: ['todos', 'activities', 'menu'] } as never)).toEqual(['todos', 'activities', 'menu']); });
  it('试穿的时候两样都开着；换回去，开关也回到之前那样', async () => {
    await applyPack(pack); setPackHalves({ look: false, use: true });
    await applyPack({ ...pack, id: 'my.y' }, 15); expect(getActivePack()?.id).toBe('my.y');
    await revertPack(); expect([getWornPack()?.id, getActivePack()]).toEqual(['my.x', null]);
  });
});
