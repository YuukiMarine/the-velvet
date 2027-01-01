/**
 * 手机记的步数、运动不给 AI、不给别人（第 38 批 kk）。
 *
 * 拿几条带记号的记录（步数一条、跑步一条、数步数的任务自己勾上的一条）和两条数步数的任务，
 * 把所有拼提示词的入口跑一遍：里头不许有它们的字，也不许把「只有它们」的那天说成空着。
 * 新写一处提示词要读记录 / 任务的，先过 utils/healthBorn，再到最底下那份名单里看一眼。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Activity, Attribute, AttributeId, Settings, Todo, TodoCompletion, Wish } from '@/types';

const world = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
  rows: {} as Record<string, unknown[]>,
  sent: [] as string[],
  answer: '{}',
}));

vi.mock('@/db', () => {
  const table = (name: string) => {
    const all = async () => (world.rows[name] ?? []).slice();
    const chain: Record<string, unknown> = { toArray: all, count: async () => (await all()).length, first: async () => (await all())[0], uniqueKeys: async () => [], sortBy: all };
    for (const k of ['where', 'below', 'above', 'aboveOrEqual', 'belowOrEqual', 'equals', 'between', 'orderBy', 'reverse', 'limit', 'filter', 'and']) chain[k] = () => chain;
    return { ...chain, get: async () => undefined, put: async () => undefined, update: async () => 0, add: async () => undefined };
  };
  return { db: new Proxy({}, { get: (_t, name: string) => table(name) }) };
});
vi.mock('@/store/cloudSocial', () => ({ useCloudSocialStore: { getState: () => ({ orgs: [] }) } }));
vi.mock('@/store', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    toLocalDateKey: (d: Date = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    useAppStore: { getState: () => world.state, subscribe: () => () => undefined },
  };
});
vi.mock('@/utils/native', () => ({ isNative: () => false }));
vi.mock('@/utils/notifications', () => ({ getNotifPermission: async () => 'granted', requestNotifPermission: async () => 'granted' }));
vi.mock('@/utils/aiClient', async (orig) => ({
  ...(await orig<typeof import('@/utils/aiClient')>()),
  chatComplete: async (_cfg: unknown, messages: Array<{ content: unknown }>) => { world.sent.push(messages.map(m => String(m.content)).join('\n')); return world.answer; },
}));

import { maybeAutoWriteSummaries } from '@/utils/autoSummary';
import { buildFateGlimpseRequest } from '@/utils/fateGlimpseAI';
import { completionsForOthers, forAI, forOthers, stepTitles, unseenNote } from '@/utils/healthBorn';
import { ensureLifeQuestAiCard } from '@/utils/lifeQuestAI';
import { collectMoonFacts } from '@/utils/moonFacts';
import { prepareMoonReveal } from '@/utils/battleAI';
import { buildBriefing } from '@/utils/navigatorBriefing';
import { proofsBlock } from '@/utils/navigatorGravity';
import { buildHappenings } from '@/utils/navigatorHappenings';
import { invalidateRecordIndex, searchRecords } from '@/utils/navigatorIndex';
import { _toDraftForTest, _triageForTest, buildDynamicContext } from '@/utils/navigatorIntent';
import { recordFactsForProfile } from '@/utils/navigatorProfileRefresh';
import { runQueries } from '@/utils/navigatorQueries';
import { buildSnapshot } from '@/utils/navigatorRegistry';
import { buildTopicPermission } from '@/utils/navigatorTopics';
import { buildWishContextLine } from '@/utils/navigatorWishProgress';
import { attendanceBits, canShareActivity } from '@/utils/orgLogic';
import { freshGreetBlock, freshItems, freshTitles, freshTurnBlock } from '@/utils/navigatorFresh';
import { buildSummaryBrief } from '@/utils/summaryAI';
import { buildDailyBrief, buildLongBrief } from '@/utils/tarotContext';
import { buildYearRecap } from '@/utils/yearRecap';
import { TAROT_BY_ID } from '@/constants/tarot';

const NOW = new Date(2026, 11, 23, 10, 0, 0); // 周三
const NAMES: Record<AttributeId, string> = { knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' };
const settings = { attributeNames: NAMES, summaryApiKey: 'k', summaryApiProvider: 'deepseek', navigatorBriefing: true, lifeQuestAiCard: true } as unknown as Settings;

let seq = 0;
const act = (at: Date, description: string, pts: Partial<Activity['pointsAwarded']> = {}, o: Partial<Activity> = {}): Activity => ({
  id: `a${++seq}`, userId: 'u', date: at, description, method: 'local',
  pointsAwarded: { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0, ...pts }, ...o,
});
const day = (d: number, h = 9, m = 0) => new Date(2026, 11, d, h, m, 0);
const todo = (id: string, title: string, o: Partial<Todo> = {}): Todo => ({
  id, title, userId: 'u', attribute: 'dexterity', points: 1, isActive: true, frequency: 'single', createdAt: day(1), ...o,
} as unknown as Todo);

const STEPS = todo('s1', '每天走八千步', { repeatDaily: true, stepGoal: 8000 });
const ONCE = todo('s2', '周末走到一万五', { stepGoal: 15000, deadline: '2026-12-23' });
const WORDS = todo('t1', '背单词', { attribute: 'knowledge', repeatDaily: true });
const REPORT = todo('t2', '交季度报告', { attribute: 'knowledge', deadline: '2026-12-23' });

/** 手机记的：都不许露面 */
const BORN = [
  act(day(23, 7, 40), '绕湖跑 5.27 公里，用了 33 分 41 秒', { dexterity: 2 }, { fromHealth: ['w:abc'], important: true, wishId: 'w1' }),
  act(day(22, 23, 59), '走了 8,214 步', { dexterity: 1 }, { fromHealth: ['steps:2026-12-22'], backfilled: true, wishId: 'w1' }),
  act(day(21, 23, 59), '完成任务: 每天走八千步', { dexterity: 1 }, { fromHealth: ['todo:s1:2026-12-21'], method: 'todo' }),
];
/** 自己写的 */
const MINE = [
  act(day(23, 9), '写完了第三章', { knowledge: 2 }, { important: true, wishId: 'w1' }),
  act(day(20, 20), '给妈妈打了一通电话', { kindness: 1 }),
  act(day(16, 20), '学会了一首新曲子', { charm: 2 }),
];
const SECRETS = ['5.27', '33 分 41', '绕湖', '8,214', '完成任务: 每天走'];
const clean = (text: string, where: string) => { for (const s of SECRETS) expect(text, where).not.toContain(s); return text; };

const wish = { id: 'w1', title: '跑一次半马', status: 'active', createdAt: day(1), progressPct: 20 } as unknown as Wish;
const attributes = (['knowledge', 'guts', 'dexterity', 'kindness', 'charm'] as AttributeId[]).map(id => ({ id, displayName: NAMES[id], points: id === 'dexterity' ? 90 : 10, level: 1, unlocked: true })) as unknown as Attribute[];
const done = (todoId: string, days: number[]): TodoCompletion[] => days.map(d => ({ id: `${todoId}-${d}`, todoId, date: `2026-12-${String(d).padStart(2, '0')}`, count: 1 }) as unknown as TodoCompletion);

function setWorld(activities: Activity[], o: { todos?: Todo[]; completions?: TodoCompletion[] } = {}) {
  const list = [...activities].sort((a, b) => b.date.getTime() - a.date.getTime());
  const todos = o.todos ?? [STEPS, ONCE, WORDS, REPORT];
  const completions = o.completions ?? [...done('s1', [15, 16, 17, 18, 19, 20, 21, 22, 23]), ...done('t1', [19, 20])];
  world.rows = { activities: list, todos, todoCompletions: completions, wishes: [wish] };
  world.state = {
    user: { id: 'u', name: '小满', createdAt: day(1) }, settings, attributes, activities: list, todos, todoCompletions: completions, wishes: [wish],
    ledgerEntries: [], ledgerAccounts: [], callingCards: [], confidants: [], summaries: [], weeklyGoals: [], achievements: [], fateGlimpses: [], dailyDivination: null, battleState: null,
    getDueTodosToday: () => todos.filter(t => t.isActive && !t.archivedAt),
    getTodayTodoProgress: (id: string) => ({ isComplete: completions.some(c => c.todoId === id && c.date === '2026-12-23') }),
    getWeeklyGoalProgress: () => [], getCountercurrentWarnings: () => [],
    getWishRing: (id: string) => ({ pct: 20, evaluated: true, done: 0, total: 0, times: list.filter(a => a.wishId === id).length }),
  };
  invalidateRecordIndex();
}

beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); world.sent = []; world.answer = '{}'; setWorld([...BORN, ...MINE]); });
afterEach(() => { vi.useRealTimers(); });

describe('给 AI 看的那份状态', () => {
  it('没用过这项功能的人：就是原来那份', () => {
    setWorld(MINE, { todos: [WORDS] });
    expect(forAI(world.state as never)).toBe(world.state);
    expect(unseenNote(world.state as never)).toBe('');
  });

  it('手机记的记录、数步数的任务和它的完成都不在里面，别的一条不少', () => {
    const s = forAI(world.state as never) as unknown as { activities: Activity[]; todos: Todo[]; todoCompletions: TodoCompletion[]; getDueTodosToday: () => Todo[]; settings: Settings };
    expect(s.activities).toHaveLength(MINE.length);
    expect(s.todos.map(t => t.id)).toEqual(['t1', 't2']);
    expect(s.todoCompletions.every(c => c.todoId === 't1')).toBe(true);
    expect(s.getDueTodosToday().map(t => t.id)).toEqual(['t1', 't2']);
    expect(s.settings).toBe(settings);
    expect(forAI(world.state as never)).toBe(s); // 同一份状态只算一遍
  });

  it('说给助手听的那一段：有哪些事看不到；数步数的只报名字', () => {
    const text = clean(unseenNote(world.state as never), 'unseenNote');
    expect(text).toContain('「每天走八千步」「周末走到一万五」');
    expect(text).toMatch(/别问、别催/);
    expect(unseenNote({ activities: MINE, todos: [{ ...STEPS, isActive: false }] })).toBe('');
    expect(unseenNote({ activities: BORN, todos: [] })).not.toContain('数步数');
  });

  it('零件', () => {
    expect(forOthers([...BORN, ...MINE])).toEqual(MINE);
    expect(completionsForOthers(done('t1', [1, 2]), [WORDS])).toHaveLength(2);
    expect(stepTitles([{ ...STEPS, archivedAt: day(2) }])).toEqual([]);
  });
});

describe('助手', () => {
  it('今天的状态：两条数步数的任务不在「没做完 / 做完了」里，另有一段说明', () => {
    const snap = buildSnapshot();
    expect(snap).toMatchObject({ todosTotal: 2, todosDone: 0, activityCountToday: 1 });
    expect(snap.todayDeadlines.map(t => t.title)).toEqual(['交季度报告']);
    const text = clean(buildDynamicContext(snap, []), 'buildDynamicContext');
    const [open] = text.split('【你看不到的】');
    expect(open).toContain('「背单词」');
    expect(open).not.toMatch(/每天走八千步|周末走到一万五/);
    expect(text).toContain('【你看不到的】');
  });

  it('分诊：今天记过的里没有它们；数步数的只有名字、没有 id', async () => {
    world.answer = '{"actions":[],"queries":[]}';
    await _triageForTest([{ role: 'user', text: '早' } as never], '帮我记一下今天', []);
    const user = clean(world.sent.join('\n'), 'triage');
    expect(user).toContain('写完了第三章');
    expect(user).toContain('「每天走八千步」');
    expect(user).not.toMatch(/id=s[12]\b/);
  });

  it('他刚在 App 里记的（问候、下一句都会带）：手机记的、数步数的任务都不在里面', () => {
    const list = freshItems('p');
    const text = clean([freshTurnBlock(list), freshGreetBlock(list), freshTitles(list).join()].join('\n'), 'navigatorFresh');
    expect(text).toContain('写完了第三章');
    expect(text).not.toMatch(/八千步|一万五/);
  });

  it('数步数的任务，助手勾不了也改不了', () => {
    expect(_toDraftForTest({ kind: 'completeTodo', todoId: 's2' })).toBeUndefined();
    expect(_toDraftForTest({ kind: 'editTodo', todoId: 's1', title: '每天走一万步' })).toBeUndefined();
    expect(_toDraftForTest({ kind: 'completeTodo', todoId: 't1' })).toMatchObject({ todoTitle: '背单词' });
    // 开一场试炼：可以挂在背单词上，挂不到数步数的那条
    expect(_toDraftForTest({ kind: 'trial', todoId: 't1' })).toMatchObject({ todoId: 't1' });
    expect(_toDraftForTest({ kind: 'trial', todoId: 's2', label: '走路', attribute: 'guts' })).not.toHaveProperty('todoId');
  });

  it('查记录、查任务、按词找', async () => {
    const [acts, hidden, words] = await Promise.all([
      runQueries([{ kind: 'activities', days: 10 }], 'p'), runQueries([{ kind: 'todo', todoId: 's1' }], 'p'), runQueries([{ kind: 'todo', todoId: 't1' }], 'p'),
    ]);
    expect(clean(acts.join('\n'), 'qActivities')).toContain('给妈妈打了一通电话');
    expect(hidden.join('\n')).toBe('【没有这条任务】');
    expect(words.join('\n')).toContain('近 30 天做到 2 天');
    for (const q of ['绕湖跑 公里', '步 八千步', '走到一万五']) clean(searchRecords(q, 8, 0).map(h => h.doc.line).join('\n'), `searchRecords ${q}`);
    expect(searchRecords('新曲子', 4, 0).map(h => h.doc.line).join('\n')).toContain('学会了一首新曲子');
  });

  it('近况、简报、画像的材料、做到过的事、可以主动提的、愿望', async () => {
    const parts = {
      buildHappenings: buildHappenings('2026-12-10', 'push').map(h => h.text).join('\n'),
      buildBriefing: buildBriefing(), recordFactsForProfile: recordFactsForProfile().join('\n'), proofsBlock: await proofsBlock(),
      buildTopicPermission: buildTopicPermission('chat', 'normal'), buildWishContextLine: buildWishContextLine(),
    };
    for (const [k, v] of Object.entries(parts)) { clean(v, k); expect(v, k).not.toMatch(/每天走八千步|周末走到一万五/); }
    expect(parts.buildHappenings).toContain('写完了第三章');
    expect(parts.buildBriefing).toContain('「背单词」近 30 天做到 2 天');
    expect(parts.buildTopicPermission).toContain('「交季度报告」');
    expect(parts.buildWishContextLine).toContain('挂了 1 条记录');
    // 合在一起的数照全的说：一共记了几条、连着几天——不然就成了「你昨天没记」
    expect(parts.buildBriefing).toContain('一共记了 6 条');
    expect(parts.buildHappenings).not.toContain('没记录');
  });
});

describe('写总结的人', () => {
  const brief = (period: 'week' | 'month' | 'year', startDate: string, endDate: string) =>
    buildSummaryBrief({ period, startDate, endDate, settings, attributes, presetId: 'igor', now: NOW });

  it('一周：条数和点数都不算它们；那几天写「有记录」，不写成空着', async () => {
    const b = await brief('week', '2026-12-21', '2026-12-27');
    const text = clean(b.text, 'week');
    expect(b).toMatchObject({ activityCount: 1, totalPoints: 2 });
    expect(b.attributePoints.dexterity).toBe(0);
    expect(text).toContain('还有 3 条记录没放进这份简报');
    expect(text).toMatch(/12月21日 周一：有记录，没放进这份简报/);
    expect(text).toMatch(/12月22日 周二：有记录，没放进这份简报/);
    expect(text).toContain('已连续 3 天有记录'); // 周一到今天，周一、周二两天只有手机记的
    expect(text).not.toContain('每天走八千步');
  });

  it('一月、一年：同一个口径；待办打卡不算数步数的', async () => {
    const m = await brief('month', '2026-12-01', '2026-12-31');
    expect(clean(m.text, 'month')).toContain('本期打卡 2 次，涉及 1 项');
    expect(m.text).toContain('- 第 4 周（12/22～12/28）：1 条，有记录的日子 2/2'); // 22 号只有手机记的，照样算有记录
    expect(m.text).toContain('已连续 4 天有记录');
    const y = await brief('year', '2026-01-01', '2026-12-31');
    expect(clean(y.text, 'year')).toContain('最近的一条：12月23日「写完了第三章」');
    expect(y.activityCount).toBe(3);
  });

  it('年度那几样「这一年」的材料：给写信的人的那份没有它们，放给他自己看的开场照旧有', async () => {
    const [ai, own] = [await buildYearRecap(2026, settings, NOW, { forAI: true }), await buildYearRecap(2026, settings, NOW)];
    clean(JSON.stringify(ai), 'buildYearRecap forAI');
    expect(ai.todos).toMatchObject({ checkins: 2, top: { title: '背单词' } });
    expect(own.todos).toMatchObject({ checkins: 11, top: { title: '每天走八千步' } });
    expect(JSON.stringify(own)).toContain('绕湖跑 5.27 公里');
  });

  it('自动写上一周的信：那周只有手机记的，就不写；有自己写的才写', async () => {
    const saved: Record<string, string> = {};
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => { saved[k] = v; }, removeItem: (k: string) => { delete saved[k]; } });
    const asked: string[] = [];
    const go = async (list: Activity[]) => {
      setWorld(list);
      world.state.buildSummaryRequest = async (period: string, start: string) => { asked.push(`${period} ${start}`); throw new Error('到这儿就够了'); };
      await maybeAutoWriteSummaries();
    };
    await go([act(day(15, 23, 59), '走了 9,002 步', { dexterity: 1 }, { fromHealth: ['steps:2026-12-15'] })]);
    expect(asked).toEqual([]);
    for (const k of Object.keys(saved)) delete saved[k];
    await go([...BORN, ...MINE]);
    expect(asked).toEqual(['week 2026-12-14']);
    vi.unstubAllGlobals();
  });

  it('没有手机记的那几条：一个字都不多', async () => {
    setWorld(MINE, { todos: [WORDS], completions: [] });
    const b = await brief('week', '2026-12-21', '2026-12-27');
    expect(b.text).not.toMatch(/没放进/);
    expect(b.text).toMatch(/12月22日 周二：没有记录/);
  });
});

describe('塔罗', () => {
  const card = Object.values(TAROT_BY_ID)[3];

  it('每天那张：近况和回声里没有它们，也不说成空窗', async () => {
    world.rows.dailyDivinations = [{ id: 'd', date: '2026-12-22', cardId: card.id, orientation: 'upright', effect: { attribute: 'dexterity', multiplier: 2 }, advice: '慢一点' }];
    // 近况、案头各有一半的日子才给：连着看两周，总有给的
    const texts: string[] = [];
    for (let i = 0; i < 14; i++) texts.push((await buildDailyBrief({ card, orientation: 'upright', now: new Date(2026, 11, 23 + i, 10) })).text);
    for (const t of texts) { clean(t, 'daily'); expect(t).not.toMatch(/周末走到一万五|每天走八千步/); }
    expect(texts[0]).toContain('实际：那天有记录'); // 前一天只有「走了 8,214 步」
    expect(texts[0]).toContain('近七天在往上走的：');
  });

  it('中长期：窗里只有它们时说「有记录，没写在这里」', async () => {
    setWorld(BORN);
    const text = clean(await buildLongBrief({ question: '我该不该多走走', period: 'recent', now: NOW }), 'long');
    expect(text).toContain('这几天有记录，没有写在这里');
    expect(text).not.toMatch(/空窗——|周末走到一万五|每天走八千步/);
    setWorld([...BORN, ...MINE]);
    expect(clean(await buildLongBrief({ question: '我该不该多走走', period: 'recent', now: NOW }), 'long')).toContain('写完了第三章');
    // 问的话和那条任务字面上对得上，也不拿它当线索
    const asked = await buildLongBrief({ question: '每天走八千步，再背单词，忙得过来吗', period: 'recent', now: NOW });
    expect(asked).toContain('事项：背单词');
    expect(asked).not.toContain('事项：每天走八千步');
  });

  it('窥探命运', () => {
    const ask = (list: Activity[]) => clean(buildFateGlimpseRequest({ settings, attributes, days: [], recentActivities: list, wishes: [], userName: '小满', now: NOW }).messages.map(m => m.content).join('\n'), 'fate');
    expect(ask([...BORN, ...MINE])).toContain('写完了第三章');
    expect(ask(BORN)).toContain('这七天有记录，没有写在这里');
    expect(ask([])).toContain('这七天没有记录');
  });
});

describe('别的会写提示词的地方', () => {
  it('满月心魔：条数和点数不算它们，有几天有记录照全的数', () => {
    const facts = collectMoonFacts({ activities: [...BORN, ...MINE], divinations: [], todos: [], battleState: null, now: NOW });
    expect(facts).toMatchObject({ totalRecords: 3, recordDays: 4 }); // 16、20、21、23（22 那条是补记）
    expect(facts.attrPoints.dexterity).toBe(0);
    clean(prepareMoonReveal(settings, NAMES, facts).prompt, 'moon');
  });

  it('今日委托的第四张', async () => {
    world.answer = '{"title":"给植物浇水","hint":"","attr":1,"points":1}';
    await ensureLifeQuestAiCard({ settings, seedKey: 'u', todayKey: '2026-12-23', activities: [...BORN, ...MINE], todos: [WORDS], others: [], now: NOW });
    expect(world.sent).toHaveLength(1);
    expect(clean(world.sent[0], 'lifeQuest')).toContain('写完了第三章');
  });

  it('据点：分享不出去；哪天有记录照算', () => {
    for (const a of BORN) expect(canShareActivity(a)).toBe(false);
    for (const a of MINE) expect(canShareActivity(a)).toBe(true);
    expect(attendanceBits([...BORN, ...MINE], '2026-12-21')).toBe(0b101); // 周一、周三；周二那条是补记
  });
});

describe('名单：读记录或任务、又要问 AI 的文件', () => {
  /** 看过了，用不着过滤的，写上为什么 */
  const FINE: Record<string, string> = {
    'src/utils/navigatorMemory.ts': '只数近三天记得勤不勤，定个语气，不写进是什么',
    'src/utils/tarotJobs.ts': '整份交给 fateGlimpseAI 去拼，那边滤',
  };
  const walk = (dir: string): string[] => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : []; });

  it('要么过 healthBorn，要么在名单里写明为什么不用', () => {
    const missing: string[] = [];
    for (const file of walk('src')) {
      const text = readFileSync(file, 'utf8');
      const asks = /\b(chatComplete|chatStream|streamChat)\s*\(/.test(text) || /Request\(|Brief\(|Facts\(/.test(text) && /messages:/.test(text);
      const reads = /\bactivities\b|\btodoCompletions\b/.test(text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''));
      if (asks && reads && !/healthBorn/.test(text) && !(file in FINE)) missing.push(file);
    }
    expect(missing).toEqual([]);
  });
});
