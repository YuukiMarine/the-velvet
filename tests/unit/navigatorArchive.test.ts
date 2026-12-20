/**
 * 第 38 批 q：折叠前先归档 + 长的一天分块读、不掐中间。
 *   · 纯函数：分块、门槛、续读提示、进度的读法；
 *   · 流程（假的库 + 假的模型）：收尾时长的一天分几块读、每块带前面的摘要；份额用完了下次接着读；
 *     折叠前先读要折出去的那段，第二天收尾只读后面的；太短的一段折叠前不读；模型没回成不挡收尾。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  allowsProfile, archiveItemsOf, ARCHIVE_CHUNK_TOKENS, ARCHIVE_CHUNKS_PER_FINALIZE, chunkStats, planArchiveChunks, priorSummaryLines, progressOf, worthArchiving,
} from '@/utils/navigatorArchive';
import type { NavigatorMessageRow } from '@/types';

// ── 假的库（只实现归档这条路用到的几样） ──
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- 假库里的行：各表字段不同，测试里按需读写
type Row = Record<string, any>;
const world = vi.hoisted(() => ({
  tables: new Map<string, Row[]>(),
  today: '2026-12-20',
  calls: [] as Array<{ purpose?: string; user: string }>,
  replies: [] as Array<string | Error>,
}));
const tableOf = (name: string): Row[] => {
  if (!world.tables.has(name)) world.tables.set(name, []);
  return world.tables.get(name)!;
};
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const fakeTable = (name: string) => ({
  toArray: async () => tableOf(name).map(clone),
  get: async (id: string) => { const r = tableOf(name).find((x) => x.id === id); return r ? clone(r) : undefined; },
  put: async (row: Row) => { const t = tableOf(name); const i = t.findIndex((x) => x.id === row.id); if (i >= 0) t[i] = clone(row); else t.push(clone(row)); return row.id; },
  bulkPut: async (rows: Row[]) => { for (const r of rows) await fakeTable(name).put(r); },
  update: async (id: string, patch: Row) => { const r = tableOf(name).find((x) => x.id === id); if (!r) return 0; Object.assign(r, clone(patch)); return 1; },
  delete: async (id: string) => { const t = tableOf(name); const i = t.findIndex((x) => x.id === id); if (i >= 0) t.splice(i, 1); },
  where: (field: string) => ({
    equals: (v: unknown) => {
      const rows = () => tableOf(name).filter((x) => x[field] === v).map(clone);
      return {
        toArray: async () => rows(),
        sortBy: async (k: string) => rows().sort((a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0)),
        first: async () => rows()[0],
        count: async () => rows().length,
      };
    },
  }),
});
vi.mock('@/db', () => ({ db: new Proxy({}, { get: (_t, name: string) => fakeTable(name) }) }));
vi.mock('@/store', () => ({
  useAppStore: { getState: () => ({ settings: { navigatorProfileAuto: true } }) },
  toLocalDateKey: (d?: Date) => {
    if (!d) return world.today;
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  },
}));
vi.mock('@/utils/aiClient', () => ({
  getAIConfig: () => ({ apiKey: 'k', baseUrl: 'https://example.invalid/v1', model: 'm', provider: 'openai' }),
  getAssistantAIConfig: () => null,
  chatComplete: async (_cfg: unknown, messages: Array<{ role: string; content: string }>, opts: { purpose?: string } = {}) => {
    world.calls.push({ purpose: opts.purpose, user: messages.find((m) => m.role === 'user')?.content ?? '' });
    const next = world.replies.shift();
    if (next instanceof Error) throw next;
    return next ?? JSON.stringify({ summary: '默认摘要', personaSummary: '默认', memories: [], followUp: null, profile: null, keyBlocks: [], promises: [], bits: [], styleNotes: [] });
  },
}));

const { finalizeStaleSessions, archiveBeforeFold } = await import('@/utils/navigatorMemory');

const CAT = 'builtin-cat';
const T = (day: string, hh: number, mm = 0, ss = 0) => new Date(`${day}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`).getTime();
let seq = 0;
const msg = (sessionId: string, role: 'user' | 'cat', text: string, at: number): NavigatorMessageRow => ({ id: `m${++seq}`, sessionId, role, text, createdAt: at });
const reply = (summary: string, memories: Array<{ text: string }> = []) => JSON.stringify({
  summary, personaSummary: `${summary}（我）`, memories: memories.map((m) => ({ op: 'add', text: m.text, importance: 3 })),
  followUp: null, profile: null, keyBlocks: [], promises: [], bits: [], styleNotes: [],
});
/** 一段长对话：n 轮，每轮用户一句 + AI 一句，每句约 len 字 */
const longTalk = (sessionId: string, day: string, n: number, len = 60, startHour = 9): NavigatorMessageRow[] => {
  const out: NavigatorMessageRow[] = [];
  for (let i = 0; i < n; i++) {
    const at = T(day, startHour) + i * 60_000;
    out.push(msg(sessionId, 'user', `第${i}句话`.padEnd(len, '嗯'), at));
    out.push(msg(sessionId, 'cat', `回第${i}句`.padEnd(len, '好'), at + 20_000));
  }
  return out;
};
const session = (id: string, dateKey: string, extra: Row = {}): Row => ({ id, dateKey, presetId: CAT, createdAt: new Date(`${dateKey}T08:00:00`), updatedAt: new Date(`${dateKey}T08:00:00`), ...extra });
const sessionRow = (id: string): Row => tableOf('navigatorSessions').find((x) => x.id === id)!;
const memoTexts = (): string[] => tableOf('navigatorMemos').filter((m) => m.status === 'active').map((m) => m.text);

beforeEach(() => {
  world.tables.clear();
  world.calls.length = 0;
  world.replies.length = 0;
  world.today = '2026-12-20';
  seq = 0;
});

describe('纯函数：分块、门槛、续读', () => {
  const rows = (n: number, len: number) => longTalk('s', '2026-12-19', n, len);

  it('分块不掐中间：每块不超上限，拼回去一行不少、顺序不变', () => {
    const items = archiveItemsOf(rows(300, 80), Number.NEGATIVE_INFINITY);
    const chunks = planArchiveChunks(items);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.flat().map((x) => x.at)).toEqual(items.map((x) => x.at));
    for (const c of chunks) expect(c.reduce((n, x) => n + Math.ceil(x.line.length * 0.75) + 4, 0)).toBeLessThan(ARCHIVE_CHUNK_TOKENS * 1.2);
  });

  it('只取进度之后、until 之前的；空消息不要', () => {
    const rs = rows(10, 20);
    rs.push(msg('s', 'cat', '', T('2026-12-19', 23)));
    const from = rs[3].createdAt;
    const until = rs[8].createdAt;
    const items = archiveItemsOf(rs, from, until);
    expect(items[0].at).toBe(rs[4].createdAt);
    expect(items[items.length - 1].at).toBe(rs[7].createdAt);
    expect(archiveItemsOf(rs, Number.NEGATIVE_INFINITY).some((x) => x.line === 'AI：')).toBe(false);
  });

  it('门槛：两句或 40 字才叫模型；四句或 120 字才动画像', () => {
    const one = chunkStats(archiveItemsOf([msg('s', 'user', '嗯', 1)], 0));
    expect(worthArchiving(one)).toBe(false);
    const two = chunkStats(archiveItemsOf([msg('s', 'user', '在吗', 1), msg('s', 'user', '今天好累', 2)], 0));
    expect(worthArchiving(two)).toBe(true);
    expect(allowsProfile(two)).toBe(false);
    expect(allowsProfile(chunkStats(archiveItemsOf(rows(4, 10), 0)))).toBe(true);
  });

  it('续读提示：有前面的摘要才有；进度坏了当没有', () => {
    expect(priorSummaryLines('')).toBe('');
    expect(priorSummaryLines('上午聊了考试')).toContain('上午聊了考试');
    expect(priorSummaryLines('x')).toContain('只从下面这段新对话里找');
    expect(progressOf({})).toBeNull();
    expect(progressOf({ archived: { through: 'x', summary: 'a' } })).toBeNull();
    expect(progressOf({ archived: { through: 5, summary: 'a', personaSummary: 'b' } })).toEqual({ through: 5, summary: 'a', personaSummary: 'b' });
  });
});

describe('收尾：长的一天分块读，每块接着写摘要', () => {
  it('以前掐掉的中间那段现在也读到了；摘要一块接一块往下写；记忆每块各收', async () => {
    tableOf('navigatorSessions').push(session('s19', '2026-12-19'));
    const rows = longTalk('s19', '2026-12-19', 200, 80);
    tableOf('navigatorMessages').push(...rows);
    expect(planArchiveChunks(archiveItemsOf(rows, Number.NEGATIVE_INFINITY)).length).toBe(3);
    world.replies.push(reply('上午', [{ text: '用户在准备考研' }]), reply('上午加中午', [{ text: '用户养了一只橘猫' }]), reply('一整天', [{ text: '用户下周搬家' }]));
    const last = await finalizeStaleSessions(CAT);
    const compacts = world.calls.filter((c) => c.purpose === 'compact');
    expect(compacts.length).toBe(3);
    // 中间那块的话真的交给了归档器（以前掐头去尾留两端，这段会丢）
    expect(compacts.some((c) => c.user.includes('第100句话'))).toBe(true);
    expect(compacts.every((c) => !c.user.includes('中间省略'))).toBe(true);
    // 第一块没有前情；后面的块带着前一块的摘要
    expect(compacts[0].user).not.toContain('这一天前面已经归档过的部分');
    expect(compacts[1].user).toContain('【这一天前面已经归档过的部分（摘要）】上午');
    expect(compacts[2].user).toContain('【这一天前面已经归档过的部分（摘要）】上午加中午');
    expect(sessionRow('s19').compactedSummary).toBe('一整天');
    expect(last).toEqual({ summary: '一整天', dateKey: '2026-12-19' });
    expect(memoTexts().sort()).toEqual(['用户下周搬家', '用户养了一只橘猫', '用户在准备考研'].sort());
  });

  it('份额用完了：这场先不收尾，进度留着，下次开窗接着读', async () => {
    tableOf('navigatorSessions').push(session('s19', '2026-12-19'));
    tableOf('navigatorMessages').push(...longTalk('s19', '2026-12-19', 800, 80));
    await finalizeStaleSessions(CAT);
    expect(world.calls.filter((c) => c.purpose === 'compact').length).toBe(ARCHIVE_CHUNKS_PER_FINALIZE);
    expect(sessionRow('s19').compactedSummary).toBeUndefined();
    const through = sessionRow('s19').archived.through;
    expect(through).toBeGreaterThan(0);
    world.calls.length = 0;
    await finalizeStaleSessions(CAT);
    expect(world.calls[0].user).not.toContain('第0句话'); // 接着读，不从头来
    expect(sessionRow('s19').compactedSummary).toBeTruthy();
  });

  it('太短的一天照旧本地拼一句、不叫模型；模型没回成也收尾（不卡住）', async () => {
    tableOf('navigatorSessions').push(session('a', '2026-12-18'), session('b', '2026-12-19'));
    tableOf('navigatorMessages').push(msg('a', 'user', '嗯', T('2026-12-18', 9)));
    tableOf('navigatorMessages').push(...longTalk('b', '2026-12-19', 6, 30));
    world.replies.push(new Error('网络断了'));
    await finalizeStaleSessions(CAT);
    expect(world.calls.filter((c) => c.purpose === 'compact').length).toBe(1);
    expect(sessionRow('a').compactedSummary).toContain('简短聊了 1 句');
    expect(sessionRow('b').compactedSummary).toContain('简短聊了 6 句');
  });
});

describe('折叠前先归档', () => {
  it('今天要折出去的那段先读了；第二天收尾只读后面的，摘要接着写', async () => {
    tableOf('navigatorSessions').push(session('s20', '2026-12-20'));
    const talk = longTalk('s20', '2026-12-20', 40, 40);
    tableOf('navigatorMessages').push(...talk);
    const until = talk[40].createdAt; // 前 20 轮要折出去
    world.replies.push(reply('上午聊了工作', [{ text: '用户在换工作' }]));
    await archiveBeforeFold(CAT, until);
    expect(world.calls.length).toBe(1);
    expect(world.calls[0].user).toContain('第19句话');
    expect(world.calls[0].user).not.toContain('第20句话');
    const p = sessionRow('s20').archived;
    expect(p.through).toBe(talk[39].createdAt);
    expect(p.summary).toBe('上午聊了工作');
    expect(sessionRow('s20').compactedSummary).toBeUndefined(); // 今天还没完，不收尾
    expect(memoTexts()).toEqual(['用户在换工作']);

    // 第二天收尾：只读后面那 20 轮，带着上午的摘要
    world.today = '2026-12-21';
    world.calls.length = 0;
    world.replies.push(reply('一整天：工作和晚饭'));
    await finalizeStaleSessions(CAT);
    expect(world.calls.length).toBe(1);
    expect(world.calls[0].user).toContain('【这一天前面已经归档过的部分（摘要）】上午聊了工作');
    expect(world.calls[0].user).not.toContain('第19句话');
    expect(world.calls[0].user).toContain('第20句话');
    expect(sessionRow('s20').compactedSummary).toBe('一整天：工作和晚饭');
  });

  it('同一段不读两遍；要折的太短就不读（留给收尾）；别的人格的会话不碰', async () => {
    tableOf('navigatorSessions').push(session('s20', '2026-12-20'), session('o20', '2026-12-20', { presetId: 'other' }));
    const talk = longTalk('s20', '2026-12-20', 10, 12);
    tableOf('navigatorMessages').push(...talk, ...longTalk('o20', '2026-12-20', 10, 12));
    await archiveBeforeFold(CAT, talk[1].createdAt); // 只有一句用户的话：不值得读
    expect(world.calls.length).toBe(0);
    await archiveBeforeFold(CAT, talk[10].createdAt);
    expect(world.calls.length).toBe(1);
    await archiveBeforeFold(CAT, talk[10].createdAt);
    expect(world.calls.length).toBe(1);
    expect(sessionRow('o20').archived).toBeUndefined();
  });

  it('前几天还没收尾的会话也在要折的范围里：一起先读', async () => {
    tableOf('navigatorSessions').push(session('s19', '2026-12-19'), session('s20', '2026-12-20'));
    const y = longTalk('s19', '2026-12-19', 6, 30, 20);
    const t = longTalk('s20', '2026-12-20', 6, 30);
    tableOf('navigatorMessages').push(...y, ...t);
    world.replies.push(reply('昨晚'), reply('今早'));
    await archiveBeforeFold(CAT, t[6].createdAt);
    expect(world.calls.length).toBe(2);
    expect(sessionRow('s19').archived.summary).toBe('昨晚');
    expect(sessionRow('s20').archived.summary).toBe('今早');
  });
});
