/**
 * 「他刚在 App 里记的」（V2.8.6 第 47 批）：打开助手之前写的、聊到一半切出去写的，问候和下一句都要看得到；
 * 看过了就不再递，改过的再递一次；关了「让助手了解你的记录」就什么都不给。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Activity, LedgerEntry, Settings, Todo } from '@/types';

const world = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.hoisted(() => {
  const m = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, clear: () => m.clear() };
});
vi.mock('@/store', () => ({ useAppStore: Object.assign(() => undefined, { getState: () => world.state }), toLocalDateKey: () => '2026-12-31' }));
vi.mock('@/db', () => ({ db: {} }));

import { _resetFresh, freshGreetBlock, freshItems, freshTitles, freshTurnBlock, markFresh } from '@/utils/navigatorFresh';
import { buildDailyGreeting, buildShortGreeting, type NavigatorSnapshot } from '@/utils/navigatorRegistry';
import { _setUpdateRecord, CURRENT_VERSION, markUpdateTold, releaseNotesLine, updateToTell, versionLine } from '@/utils/appUpdate';

const NOW = new Date(2026, 11, 31, 16, 0, 0);
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m, 0);
const ZERO = { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 };
let n = 0;
const act = (date: Date, description: string, o: Partial<Activity> = {}): Activity => ({ id: `a${++n}`, userId: 'u', date, description, method: 'local', pointsAwarded: ZERO, ...o }) as Activity;
const entry = (o: Partial<LedgerEntry>): LedgerEntry => ({ id: `l${++n}`, direction: 'expense', amount: 32, currency: 'CNY', date: '2026-12-31', source: 'manual', createdAt: at(31, 12), ...o }) as LedgerEntry;
const todo = (o: Partial<Todo>): Todo => ({ id: `t${++n}`, title: '还书', attribute: 'guts', points: 1, isActive: true, frequency: 'single', createdAt: at(31, 11), ...o }) as unknown as Todo;
const NAMES = { knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' };
const set = (o: { activities?: Activity[]; ledgerEntries?: LedgerEntry[]; todos?: Todo[]; settings?: Partial<Settings> }) => {
  world.state = { activities: [], ledgerEntries: [], todos: [], todoCompletions: [], summaries: [], getDueTodosToday: () => [], ...o, settings: { attributeNames: NAMES, navigatorBriefing: true, ...o.settings } };
};

beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); localStorage.clear(); _resetFresh(); _setUpdateRecord(null, 0); n = 0; set({}); });
afterEach(() => { vi.useRealTimers(); });

describe('哪些算「刚记的」', () => {
  it('自己写的、做完的任务、记的账、新加的任务都算，早的在前；昨天零点以前的不算', () => {
    set({
      activities: [act(at(31, 15), '晨跑四公里', { pointsAwarded: { ...ZERO, guts: 3 } }), act(at(30, 21), '完成任务: 给绿植浇水', { method: 'todo', pointsAwarded: { ...ZERO, kindness: 1 } }), act(at(29, 20), '前天的事')],
      ledgerEntries: [entry({ note: '午饭' }), entry({ direction: 'adjust', note: '对账' })], todos: [todo({ deadline: '2027-01-03' }), todo({ title: '做完就收起来的', isActive: false })],
    });
    const list = freshItems('p');
    expect(list.map((x) => x.line)).toEqual(['做完任务「给绿植浇水」（温柔+1）', expect.stringContaining('新加任务「还书」（截止'), '记账：支出 ¥32（午饭）', '记录「晨跑四公里」（胆量+3）']);
    expect(list.map((x) => x.title)).toEqual(['给绿植浇水', '还书', '午饭', '晨跑四公里']);
  });

  it('App 自己写的不算：升级、解锁、击破、逆流、跟着账走的心相投资', () => {
    set({ activities: [act(at(31, 9), '知识 升级Lv.3', { category: 'level_up' }), act(at(31, 9), '成就解锁: 早起的鸟儿'), act(at(31, 9), '击败了君主，知识属性获得奖励', { method: 'battle' }), act(at(31, 9), '逆流', { category: 'countercurrent' }), act(at(31, 9), '心相投资 · 买书', { category: 'ledger' })] });
    expect(freshItems('p')).toEqual([]);
  });

  it('「让助手了解你的记录」关着、记账关着', () => {
    const activities = [act(at(31, 15), '晨跑四公里')];
    set({ activities, settings: { navigatorBriefing: false } });
    expect(freshItems('p')).toEqual([]);
    set({ activities, ledgerEntries: [entry({ note: '午饭' })], settings: { ledgerEnabled: false } });
    expect(freshItems('p').map((x) => x.kind)).toEqual(['record']);
  });

  it('看过就不再递；改了字或点数再递一次并标明改过；换个人格各算各的；重开 App 也记得', () => {
    const a = act(at(31, 15), '晨跑四公里');
    set({ activities: [a] });
    markFresh('p', freshItems('p'));
    expect(freshItems('p')).toEqual([]);
    expect(freshItems('q')).toHaveLength(1);
    set({ activities: [{ ...a, description: '晨跑五公里' }, act(at(31, 15, 30), '写完第三章')] });
    const again = freshItems('p');
    expect(again.map((x) => [x.title, x.edited])).toEqual([['晨跑五公里', true], ['写完第三章', false]]);
    expect(freshTurnBlock(again)).toContain('「晨跑五公里」（刚改过）');
    expect(JSON.parse(localStorage.getItem('navigator.fresh.v1')!).p).toHaveProperty(a.id);
  });
});

describe('写给模型的字', () => {
  it('问候：只挑一件、不打分；聊到一半：有关才接；昨天的标上昨天', () => {
    set({ activities: [act(at(30, 21, 5), '和同事吵了一架'), act(at(31, 15), '晨跑四公里')] });
    const list = freshItems('p');
    expect(freshGreetBlock(list)).toContain('- 昨天 21:05 记录「和同事吵了一架」');
    expect(freshGreetBlock(list)).toMatch(/只说一件.*别打分/);
    expect(freshTurnBlock(list)).toContain('- 15:00 记录「晨跑四公里」');
    expect(freshTurnBlock([])).toBe('');
    expect(freshGreetBlock([])).toBe('');
  });

  it('记得多的时候只报最近六条，早的说还有几条；先想一遍只要名字', () => {
    set({ activities: Array.from({ length: 9 }, (_, i) => act(at(31, 6 + i), `第 ${i + 1} 件`)) });
    const list = freshItems('p'), text = freshTurnBlock(list);
    expect(text).toContain('更早还有 3 条');
    expect(text).not.toContain('「第 3 件」');
    expect(freshTitles(list)).toEqual(['第 7 件', '第 8 件', '第 9 件']);
  });
});

describe('模板问候（没配 AI、或没等到）', () => {
  const snap = { dateKey: '2026-12-31', hour: 16, userName: '小满', todosDone: 0, todosTotal: 0, tarotDrawn: true, activityCountToday: 2, todayDeadlines: [] } as NavigatorSnapshot;
  it('四种口吻都会说看到了刚记的；不夸也不评（可能是件难过的事）', () => {
    for (const id of ['builtin-cat', 'builtin-toaster', 'builtin-bear', 'mine']) {
      const one = buildDailyGreeting({ ...snap, logged: { title: '和同事吵了一架', count: 1 } }, id), many = buildShortGreeting({ ...snap, logged: { title: '和同事吵了一架', count: 3 } }, id);
      expect(one).toContain('「和同事吵了一架」');
      expect(many).toMatch(/3 条/);
      expect(one + many).not.toMatch(/不赖|厉害|很棒|真好/);
    }
  });
  it('没有新记的就一个字不提；新版本放在最后一句', () => {
    expect(buildShortGreeting(snap, 'mine')).not.toContain('「');
    expect(buildDailyGreeting({ ...snap, newVersion: '9.9.9' }, 'builtin-toaster').split('\n').pop()).toBe('报告：检测到新版本 v9.9.9，入口为「菜单」里的「关于」。');
  });
});

describe('版本', () => {
  it('每一轮都知道他装的是哪一版；有新的就说去哪里更新', () => {
    expect(versionLine()).toBe(`App 版本：他装的是 v${CURRENT_VERSION}`);
    _setUpdateRecord(CURRENT_VERSION);
    expect(versionLine()).toContain('已经是最新的');
    _setUpdateRecord('99.0.0');
    expect(versionLine()).toMatch(/新版本 v99\.0\.0 已经发布、他还没更新.*菜单 → 关于/);
  });
  it('新版本每一版只提一次', () => {
    expect(updateToTell()).toBeNull();
    _setUpdateRecord('99.0.0');
    expect(updateToTell()).toBe('99.0.0');
    markUpdateTold('99.0.0');
    expect(updateToTell()).toBeNull();
    _setUpdateRecord('99.1.0');
    expect(updateToTell()).toBe('99.1.0');
  });
  it('问起版本才给更新说明；手上没有就让它照实说', () => {
    _setUpdateRecord('99.0.0', Date.now(), '1. 新增日期小组件');
    expect(releaseNotesLine('今天好累')).toBe('');
    expect(releaseNotesLine('新版本更新了什么')).toContain('新增日期小组件');
    _setUpdateRecord('99.0.0');
    expect(releaseNotesLine('新版本更新了什么')).toContain('照实说你还不清楚');
  });
});
