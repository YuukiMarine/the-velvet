/**
 * 「谁是谁」（V2.8.6 第 46 批）。用户报的两个方向都钉在这里：
 *   · 助手把用户的事当成自己的（「你知道我对花生过敏」）——每条记忆写明是谁的，设定后面分成「他的事 / 你自己的事」；
 *   · 助手把自己的人设套到用户身上（高中生人设以为用户也是高中生）——先想一遍、补一句都要先知道他是谁。
 * 这里只看写给模型的字对不对；模型听不听得在真对话里看。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NavigatorMemo, NavigatorPreset, NavigatorSessionRow, Settings } from '@/types';

// ── 假的库、假的模型 ──
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- 假库里的行：各表字段不同，测试里按需读写
type Row = Record<string, any>;
const world = vi.hoisted(() => ({
  tables: new Map<string, Row[]>(),
  calls: [] as Array<{ purpose?: string; system: string; user: string }>,
  replies: [] as string[],
  settings: {} as Record<string, unknown>,
}));
const tableOf = (name: string): Row[] => { if (!world.tables.has(name)) world.tables.set(name, []); return world.tables.get(name)!; };
const fakeTable = (name: string) => ({
  toArray: async () => tableOf(name).map((r) => ({ ...r })),
  get: async (id: string) => { const r = tableOf(name).find((x) => x.id === id); return r ? { ...r } : undefined; },
  put: async (row: Row) => { const t = tableOf(name); const i = t.findIndex((x) => x.id === row.id); if (i >= 0) t[i] = { ...row }; else t.push({ ...row }); return row.id; },
  update: async (id: string, patch: Row) => { const r = tableOf(name).find((x) => x.id === id); if (!r) return 0; Object.assign(r, patch); return 1; },
  where: (field: string) => ({
    equals: (v: unknown) => {
      const rows = () => tableOf(name).filter((x) => x[field] === v).map((r) => ({ ...r }));
      return { toArray: async () => rows(), sortBy: async (k: string) => rows().sort((a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0)) };
    },
  }),
});
vi.mock('@/db', () => ({ db: new Proxy({}, { get: (_t, name: string) => fakeTable(name) }) }));
vi.mock('@/store', () => ({
  useAppStore: { getState: () => ({ settings: world.settings }) },
  toLocalDateKey: (d?: Date) => {
    if (!d) return '2026-12-20';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  },
}));
vi.mock('@/utils/aiClient', () => {
  const cfg = { apiKey: 'k', baseUrl: 'https://example.invalid/v1', model: 'm', provider: 'openai' };
  return {
    getAIConfig: () => cfg,
    getAssistantAIConfig: () => cfg,
    chatComplete: async (_cfg: unknown, messages: Array<{ role: string; content: string }>, opts: { purpose?: string } = {}) => {
      world.calls.push({ purpose: opts.purpose, system: messages[0].content, user: messages.find((m) => m.role === 'user')?.content ?? '' });
      return world.replies.shift() ?? '{}';
    },
  };
});

const {
  aboutUser, bondOf, isAsking, isAskOnly, memoFact, NOBODY, profileLine, splitDayLevel, tellsWho, WHO_BRIEF, WHO_RULES, whoHead, whoTail, whoText,
} = await import('@/utils/navigatorWho');
const { followUpLine, memoLine, pickRoster } = await import('@/utils/navigatorRecall');
const { _readForTest, readBlock, renderAfterthought } = await import('@/utils/navigatorRead');
const { finalizeStaleSessions, loadTurnMemory, loadWho, summarizeThreadFold } = await import('@/utils/navigatorMemory');
const { foldLines, threadSummaryBlock } = await import('@/utils/navigatorThread');
const { composeDiary, diaryBlock } = await import('@/utils/navigatorDiary');
const { memorySearchLines } = await import('@/utils/navigatorQueries');
const { buildOldStoryLine, pickOldStory } = await import('@/utils/navigatorBond');
const { BUILTIN_NAVIGATOR_PRESETS } = await import('@/constants/navigatorPresets');

const memo = (id: string, text: string, extra: Partial<NavigatorMemo> = {}): NavigatorMemo => ({
  id, source: 'chat', text, importance: 3, status: 'active', createdAt: new Date('2026-12-10T10:00:00'), ...extra,
});
/** 高中生人设：两个方向都是从它身上看出来的 */
const YU: NavigatorPreset = {
  id: 'p-yu', name: '小雨', createdAt: new Date('2026-11-01T10:00:00'),
  personaPrompt: '你是「小雨」，一名高二学生，住校，理科班。爱吐槽作业和早读。自称「我」。', anchor: '你是「小雨」：活泼嘴快的高二学生。',
} as NavigatorPreset;
const profileRow = (blocks: Row, extra: Row = {}): Row => ({ id: 'navigator-user-profile', source: 'profile', text: 'x', importance: 5, status: 'active', createdAt: new Date(), profileBlocks: blocks, ...extra });

beforeEach(() => {
  world.tables.clear();
  world.calls.length = 0;
  world.replies.length = 0;
  world.settings = {};
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); },
  });
});

describe('一条记忆写给模型时：说清楚是谁的', () => {
  it('省了主语的补上「用户」；说他的人、他的东西时补「用户的」', () => {
    expect(aboutUser('养了一只叫年糕的猫')).toBe('用户养了一只叫年糕的猫');
    expect(aboutUser('最近总失眠，两三点才睡着')).toBe('用户最近总失眠，两三点才睡着');
    expect(aboutUser('对花生过敏')).toBe('用户对花生过敏');
    expect(aboutUser('猫叫年糕')).toBe('用户的猫叫年糕');
    expect(aboutUser('妈妈下周来')).toBe('用户的妈妈下周来');
    expect(aboutUser('生日是 5 月 3 号')).toBe('用户的生日是 5 月 3 号');
    expect(aboutUser('allergic to peanuts')).toBe('用户 allergic to peanuts');
  });
  it('已经写明是谁的不动', () => {
    for (const t of ['用户在准备面试', '用户的妈妈住在杭州', '2026-12-10 晚，用户在影时间高塔第 3 层败退', '他妈妈住院了', 'ta 不吃香菜']) expect(aboutUser(t)).toBe(t);
  });
  it('他自己写的（带「我」「你」、一句嘱咐）照引成原话，不改人称', () => {
    expect(aboutUser('我对花生过敏')).toBe('他自己写的：「我对花生过敏」');
    expect(aboutUser('周五是我生日')).toBe('他自己写的：「周五是我生日」');
    expect(aboutUser('你别老催我睡觉')).toBe('他自己写的：「你别老催我睡觉」');
    expect(aboutUser('他是我哥')).toBe('他自己写的：「他是我哥」'); // 「他」说的是别人，「我」才是用户
    expect(aboutUser('别在深夜催')).toBe('他自己写的：「别在深夜催」');
    expect(aboutUser('叫小满')).toBe('他自己写的：「叫小满」');
    expect(aboutUser("I'm allergic to peanuts")).toBe("他自己写的：「I'm allergic to peanuts」");
  });
  it('像嘱咐其实是事实的别认错；引号里的「我」不算他的口气', () => {
    expect(aboutUser('请假一周')).toBe('用户请假一周');
    expect(aboutUser('叫了外卖')).toBe('用户叫了外卖');
    expect(aboutUser('口头禅是「我太难了」')).toBe('用户的口头禅是「我太难了」');
  });
  it('点了助手名字的是在说助手：不能补成用户的事', () => {
    expect(aboutUser('小雨是高二学生', '小雨')).toBe('他自己写的：「小雨是高二学生」');
    expect(aboutUser('小雨是高二学生')).toBe('用户小雨是高二学生'); // 没给名字时认不出来：调用方要带上
    expect(aboutUser('喜欢看熊', '熊')).toBe('用户喜欢看熊'); // 单字的名字太容易撞上，不看
  });
  it('只留了一句问话的：不当成事实，不进常驻清单；说到时写明是想问他的', () => {
    expect(isAsking('搬家的事定了吗')).toBe(true);
    expect(isAsking('体检结果怎么样了？')).toBe(true);
    expect(isAsking('最近胃口不怎么样')).toBe(false);
    const ask = memo('q', '搬家的事定了吗');
    expect(isAskOnly(ask)).toBe(true);
    expect(isAskOnly({ ...ask, cues: ['搬家'] })).toBe(false);
    expect(memoFact(ask)).toBe('你想问他的：搬家的事定了吗');
    expect(pickRoster([ask, memo('a', '养了一只叫年糕的猫')]).map((m) => m.id)).toEqual(['a']);
    expect(followUpLine({ ...ask, followUp: ask.text })).toMatch(/聊完留下的话头.*】搬家的事定了吗$/);
  });
  it('清单、沾边的、翻记忆、旧事：每一条路都写明', async () => {
    expect(memoLine(memo('a', '养了一只叫年糕的猫', { colorHint: '得意' }))).toContain('记）用户养了一只叫年糕的猫（得意）');
    tableOf('navigatorMemos').push(memo('p', '我对花生过敏', { importance: 5, cues: ['花生'] }), memo('c', '养了一只叫年糕的猫', { cues: ['猫'] }), memo('y', '小雨喜欢吃辣', { cues: ['辣'] }));
    const m = await loadTurnMemory('花生酱可以吃吗', 'p-yu', [], undefined, '小雨');
    expect(m.rosterBlock).toContain('他的事，不是你的事');
    expect(m.rosterBlock).toContain('记）他自己写的：「我对花生过敏」');
    expect(m.rosterBlock).toContain('记）用户养了一只叫年糕的猫');
    expect(m.rosterBlock).toContain('记）他自己写的：「小雨喜欢吃辣」');
    expect(m.matchBlock).toContain('记）他自己写的：「我对花生过敏」');
    expect(memorySearchLines([{ text: '小时候学过吉他', status: 'active', createdAt: new Date('2026-11-01T10:00:00'), importance: 3 }], ['吉他'], '2026-12-20')[0]).toContain('用户小时候学过吉他');
    expect(buildOldStoryLine(memo('o', '养了一只叫年糕的猫'))).toContain('记）用户养了一只叫年糕的猫——这是他的事');
  });
});

describe('他是谁', () => {
  it('有身份写身份；他自己写的「我是……」照引', () => {
    expect(whoText({ identity: '在互联网公司做运营', recent: '常加班', facts: [] })).toBe('在互联网公司做运营；近况：常加班');
    expect(whoText({ identity: '我是设计系大三学生', recent: '', facts: [] })).toBe('他自己写的「我是设计系大三学生」');
    expect(whoTail({ identity: '在互联网公司做运营', recent: '常加班', facts: [] })).toBe('【他是谁】在互联网公司做运营（是他，不是你；没写到的别默认他和你一样）');
  });
  it('身份没写：拿记忆顶上；都没有就明说不知道，别照自己的来猜', () => {
    expect(whoText({ identity: '', recent: '', facts: ['用户经常加班到九点'] })).toMatch(/^用户经常加班到九点。别的没写到就是不知道：.*别默认他和你一样/);
    for (const t of [whoText(NOBODY), whoTail(NOBODY), whoHead(NOBODY)]) expect(t).toContain('别默认他和你一样');
    expect(whoText({ identity: '', recent: '我最近在搬家', facts: [] })).toMatch(/^近况：他自己写的「我最近在搬家」。别的没写到/);
  });
  it('哪些记忆看得出他是做什么的', () => {
    for (const t of ['在互联网公司做运营', '我叫小满，今年大三', '经常加班到九点', '用户在准备考研', '和主管相处得不太好', '今年 24 岁']) expect(tellsWho(t)).toBe(true);
    for (const t of ['我对花生过敏', '养了一只叫年糕的猫', '最近总失眠', '喜欢下雨天看老电影', '和室友因为空调吵过一架']) expect(tellsWho(t)).toBe(false);
  });
  it('从库里取：画像优先；过时的近况不带；没画像时只取看得出他是做什么的（花生过敏、问话、别再提的都不算）', async () => {
    expect(await loadWho(YU)).toEqual(NOBODY);
    tableOf('navigatorMemos').push(memo('a', '在互联网公司做运营', { importance: 5 }), memo('b', '新工作定了吗', { importance: 5 }), memo('c', '工作上的糟心事', { importance: 5, muted: true }), memo('d', '我对花生过敏', { importance: 5 }));
    expect((await loadWho(YU)).facts).toEqual(['用户在互联网公司做运营']);
    tableOf('navigatorMemos').push(profileRow({ identity: '在出版社做编辑', recent: '在赶稿' }, { profileMeta: { recent: { by: 'ai', day: '2026-12-15' } } }));
    expect(await loadWho(YU)).toEqual({ identity: '在出版社做编辑', recent: '在赶稿', facts: [] });
    tableOf('navigatorMemos').splice(0, 99, profileRow({ identity: '在出版社做编辑', recent: '在赶稿' }, { profileMeta: { recent: { by: 'ai', day: '2026-10-01' } } }));
    expect((await loadWho(YU)).recent).toBe('');
  });
});

describe('设定里写明了两人关系的：照设定来', () => {
  it('认得出写明关系的那一句；设定里自己的室友、同学不算', () => {
    expect(bondOf('你是「小雨」，一名高二学生。你和用户是同班同桌，爱吐槽作业。')).toBe('你和用户是同班同桌');
    expect(bondOf('你是我的同事小王，坐我对面')).toBe('你是我的同事小王');
    expect(bondOf('你是我妹妹，在上高中')).toBe('你是我妹妹');
    expect(bondOf('你跟我同班，坐后排')).toBe('你跟我同班');
    expect(bondOf('你们是大学室友；毕业后还住一起')).toBe('你们是大学室友');
    expect(bondOf('用户是你的同班同学')).toBe('用户是你的同班同学');
    expect(bondOf('你是「林深」，用户的大学学长，学建筑的')).toBe('用户的大学学长');
    expect(bondOf(YU.personaPrompt)).toBe('');
    expect(bondOf('你是「小雨」，住校，爱吐槽室友和老师，和用户是无话不谈的好朋友')).toBe('');
    for (const p of BUILTIN_NAVIGATOR_PRESETS) expect(bondOf(p.personaPrompt)).toBe('');
  });
  it('写进「他是谁」：关系照设定，不再说「别默认他和你一样」', async () => {
    const rel = { ...YU, personaPrompt: '你是「小雨」，一名高二学生。你和用户是同班同桌。' };
    const who = await loadWho(rel);
    expect(who.bond).toBe('你和用户是同班同桌');
    expect(whoText(who)).toContain('人格设定里写明了「你和用户是同班同桌」，这层关系照设定来');
    expect(whoText(who)).not.toContain('别默认他和你一样');
    // 学长、恋人这种：关系照设定，但不等于他和你上一样的学、上一样的班
    const senior = whoText({ identity: '', recent: '', facts: [], bond: '用户的大学学长' });
    expect(senior).toContain('这层关系照设定来');
    expect(senior).not.toContain('就是一样的');
    expect(senior).toContain('别默认他和你一样');
    expect(whoTail({ identity: '在互联网公司做运营', recent: '', facts: [], bond: '你和用户是同班同桌' })).toMatch(/^【他是谁】在互联网公司做运营；人格设定里写明了.*（说的是他）$/);
  });
});

describe('正式回答：两个人分开写', () => {
  it('他的事在前，你自己的事在后；没有自己的事就不出那一段', () => {
    const t = splitDayLevel([whoHead({ identity: '在互联网公司做运营', recent: '', facts: [] }), '【关于用户的记忆】\n- 用户养了一只猫', ''], ['', '【你的日记】\n今天晚自习又拖堂']);
    const his = t.indexOf('## 他的事'), own = t.indexOf('## 你自己的事');
    expect(his).toBe(0);
    expect(t.indexOf('【他是谁】在互联网公司做运营')).toBeGreaterThan(his);
    expect(t.indexOf('用户养了一只猫')).toBeLessThan(own);
    expect(t.indexOf('晚自习又拖堂')).toBeGreaterThan(own);
    expect(splitDayLevel(['a'], ['', ''])).not.toContain('你自己的事');
  });
  it('规范里两个方向都说到，还有「没说清的别替他补」', () => {
    expect(WHO_RULES).toContain('别套到他身上');
    expect(WHO_RULES).toContain('别拿他的事来答');
    expect(WHO_RULES).toContain('别替他补成作业、上班、考试');
    expect(WHO_RULES).toContain('人格设定里明写的你们的关系'); // 设定里写了「你们是同班同学」的照设定来
    expect(WHO_BRIEF).toContain('两个人');
    expect(profileLine('')).toBe('');
    expect(profileLine('我是大三学生')).toContain('里面的「我」也是他');
  });
  it('前情提要：说明里面的「AI」就是你自己（以前写的提要不改）', () => {
    expect(threadSummaryBlock('用户说累，AI 说自己晚自习拖堂')).toMatch(/「AI」是你自己.*\n用户说累，AI 说自己晚自习拖堂$/);
  });
  it('日记块：全文里的「我」是你；没日记的日子退回的摘要也说明谁是谁', async () => {
    tableOf('navigatorSessions').push(
      { id: 's1', presetId: 'p-yu', dateKey: '2026-12-19', compactedSummary: '用户说累', diary: { text: '今天晚自习又拖堂。', brief: '他说累，我晚自习拖堂' } },
      { id: 's2', presetId: 'p-yu', dateKey: '2026-12-15', compactedSummary: '用户说被说了一顿；AI 说自己月考没考好。' },
    );
    const t = await diaryBlock('p-yu', '2026-12-20');
    expect(t).toContain('里面的「我」是你、「他」是对方');
    expect(t).toContain('「我」「AI」和你的名字是你');
    expect(t).toContain('AI 说自己月考没考好');
  });
});

describe('先想一遍：手上要有「他是谁」', () => {
  const settings = {} as Settings;
  it('他是谁跟在人格后面、对话前面；没给就写不知道', async () => {
    await _readForTest(settings, YU.personaPrompt, [{ role: 'user', text: '累死了', createdAt: 1 }], '写不完了', undefined, { identity: '在互联网公司做运营', recent: '常加班', facts: [] });
    await _readForTest(settings, YU.personaPrompt, [], '写不完了');
    const [known, unknown] = world.calls;
    expect(known.user).toContain('【他是谁（说的是对方，不是它）】在互联网公司做运营；近况：常加班');
    expect(known.user.indexOf('【他是谁')).toBeGreaterThan(known.user.indexOf('【它的人格】'));
    expect(known.user.indexOf('【他是谁')).toBeLessThan(known.user.indexOf('【最近几轮】'));
    expect(unknown.user).toContain('还不知道他多大、是学生还是在上班');
    expect(known.system).toContain('别套到他身上');
    expect(known.system).toContain('照他的原话写，别补成作业、上班、考试');
  });
  it('结论交给正式回答时留一句：跟【他是谁】对不上的以那边为准', () => {
    const block = readBlock({ topic: '写不完了', wants: 'company', answered: 'na', needAsk: null, react: '陪他崩溃一下', unsaid: null, mood: null, keys: [] });
    expect(block).toContain('以【他是谁】为准');
    expect(block).toContain('照这个判断来');
  });
});

describe('补一句：发之前先核对', () => {
  const cfg = {} as Parameters<typeof renderAfterthought>[0];
  const basis = { who: { identity: '在互联网公司做运营', recent: '', facts: [] }, said: '明天要不要请假', replied: '怎么啦' };
  it('把他是谁、他刚说的、自己刚回的都交过去', async () => {
    world.replies.push('记得吃口热的。');
    expect(await renderAfterthought(cfg, YU.personaPrompt, '【你是谁】小雨', '记得吃口热的', basis)).toBe('记得吃口热的。');
    expect(world.calls[0].user).toContain('在互联网公司做运营');
    expect(world.calls[0].user).toContain('他说：「明天要不要请假」你回：「怎么啦」');
    expect(world.calls[0].user).toContain('有一样就只输出「无」');
    expect(world.calls[0].user).toContain('照常发'); // 别把正常的关心也拦下来
  });
  it('核对没过（回「无」）就不发', async () => {
    for (const r of ['无', '无。', '「无」', '「无」。', '不发', 'null']) {
      world.replies.push(r);
      expect(await renderAfterthought(cfg, YU.personaPrompt, '【你是谁】小雨', '你敢不去早读我第一个告诉老班', basis)).toBeNull();
    }
    world.replies.push('无论如何先睡一觉。');
    expect(await renderAfterthought(cfg, YU.personaPrompt, '【你是谁】小雨', '先睡一觉', basis)).toBe('无论如何先睡一觉。');
  });
});

describe('整理：哪些是助手自己的身份，写给整理的那一步', () => {
  const at = (h: number, m = 0) => new Date(`2026-12-19T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).getTime();
  const talk = [
    { id: 'm1', sessionId: 's1', role: 'user', text: '今天又被说了，好累，天天弄到十点多，明天还得早起', createdAt: at(21) },
    { id: 'm2', sessionId: 's1', role: 'cat', text: '我月考数学也没考好', createdAt: at(21, 1) },
    { id: 'm3', sessionId: 's1', role: 'user', text: '哈哈难兄难弟，太惨了，早点睡吧我先去洗澡了', createdAt: at(21, 2) },
  ];
  const row = { id: 's1', dateKey: '2026-12-19', presetId: 'p-yu', userSpoke: true, createdAt: new Date(at(21)), updatedAt: new Date(at(21)) };

  it('归档：它说的话记在它名下，人设一起交过去', async () => {
    tableOf('navigatorPresets').push(YU);
    tableOf('navigatorSessions').push({ ...row });
    tableOf('navigatorMessages').push(...talk);
    world.replies.push(JSON.stringify({ summary: '用户说累；小雨说月考没考好', memories: [] }));
    await finalizeStaleSessions('p-yu');
    const call = world.calls.find((c) => c.purpose === 'compact')!;
    expect(call.user).toContain('陪伴 AI 的名字：小雨');
    expect(call.user).toMatch(/【陪伴 AI 自己的人设（.*都是它的，不是用户的）】你是「小雨」，一名高二学生/);
    expect(call.user).toContain('小雨：我月考数学也没考好');
    expect(call.user).toContain('用户：哈哈难兄难弟');
    expect(call.user).not.toContain('AI：');
    expect(call.system).toContain('先分清是谁的事');
  });
  it('前情提要：它说的话记在它名下，提要写成「他 / 你」', async () => {
    const lines = foldLines([{ role: 'user', text: '写不完了', createdAt: at(22) }, { role: 'cat', text: '我物理卷子也没写完', createdAt: at(22, 1) }], '小雨');
    expect(lines).toContain('小雨：我物理卷子也没写完');
    world.replies.push('12月19日：他说写不完了；你说自己物理卷子也没写完。');
    expect(await summarizeThreadFold('用户说累，AI 说自己也累', lines, '小雨')).toContain('你说自己物理卷子也没写完');
    expect(world.calls[0].user).toContain('陪他聊天的那位叫「小雨」');
    expect(world.calls[0].system).toContain('用户写成「他」，那位写成「你」');
  });
  it('日记：材料里他是「他」、自己是「我」，先写他是谁', async () => {
    tableOf('navigatorMessages').push(...talk);
    tableOf('navigatorMemos').push(profileRow({ identity: '在互联网公司做运营' }));
    world.replies.push(JSON.stringify({ diary: '今天'.repeat(30), brief: '他说累，我月考没考好', seed: null }));
    const d = await composeDiary(YU, { ...row, compactedSummary: '用户说累' } as unknown as NavigatorSessionRow, {} as Settings, '2026-12-20');
    expect(d?.brief).toBe('他说累，我月考没考好');
    const call = world.calls.find((c) => c.purpose === 'diary')!;
    expect(call.user).toContain('【他是谁】在互联网公司做运营');
    expect(call.user).toContain('我：我月考数学也没考好');
    expect(call.user).toContain('他：哈哈难兄难弟');
    expect(call.system).toContain('你和他是两个人');
  });
});

describe('旧事：不该提的不提', () => {
  const f = { presetId: 'p-yu', stage: 'familiar' } as Parameters<typeof pickOldStory>[0];
  const old = (id: string, extra: Partial<NavigatorMemo> = {}) => memo(id, `旧事${id}`, { createdAt: new Date('2026-10-01T10:00:00'), ...extra });
  const now = new Date('2026-12-20T12:00:00');
  it('点过「别再提」的、只留了问话的不拿', async () => {
    tableOf('navigatorMemos').push(old('a', { muted: true }), memo('q', '搬家的事定了吗', { createdAt: new Date('2026-10-01T10:00:00') }));
    expect(await pickOldStory(f, now)).toBeNull();
    tableOf('navigatorMemos').push(old('b'));
    expect((await pickOldStory(f, now))?.id).toBe('b');
  });
  it('这周先挑好了、后来点了「别再提」：也不再提', async () => {
    tableOf('navigatorMemos').push(old('b'));
    expect((await pickOldStory(f, now))?.id).toBe('b');
    tableOf('navigatorMemos')[0].muted = true;
    expect(await pickOldStory(f, now)).toBeNull();
  });
  it('记忆按人格分开时，别的人格的不拿', async () => {
    world.settings = { navigatorMemoryIsolated: true };
    tableOf('navigatorMemos').push(old('other', { presetId: 'builtin-cat' }));
    expect(await pickOldStory(f, now)).toBeNull();
    tableOf('navigatorMemos').push(old('mine', { presetId: 'p-yu' }));
    expect((await pickOldStory(f, now))?.id).toBe('mine');
  });
});
