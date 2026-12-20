/**
 * 助手怎么取用记忆（第 38 批重做）。
 * 用户原话：「问一句话返回其他很多事件，跟随机塞的一样，没有关键词匹配」——这里把「对得上才带、对不上一条不带」钉住。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NavigatorMemo } from '@/types';
import {
  askedFollowUp, buildMemoIndex, FOLLOWUP_GAP_MS, FOLLOWUP_KEEP_DAYS, FOLLOWUP_MAX_OFFERS, followUpLine, forgetCandidates, lexicalScore, matchMemos,
  memoLine, normalizeMemoText, pickFollowUp, pickRoster, queryOf, ROSTER_BY_CONTEXT, ROSTER_MAX, STRICT_MATCH, usedMemoIds,
} from '@/utils/navigatorRecall';

const memo = (id: string, text: string, extra: Partial<NavigatorMemo> = {}): NavigatorMemo => ({
  id, source: 'chat', text, importance: 3, status: 'active', createdAt: new Date('2026-12-01T10:00:00'), ...extra,
});

const LIBRARY: NavigatorMemo[] = [
  memo('interview', '用户在准备面试', { cues: ['面试', '求职'] }),
  memo('cat', '用户养了一只叫团子的猫', { cues: ['团子', '猫'] }),
  memo('peanut', '用户对花生过敏'),
  memo('weight', '用户在控制体重', { cues: ['减肥', '体重'] }),
  memo('trip', '用户下周去成都出差，担心汇报', { cues: ['成都', '出差', '汇报'] }),
  memo('exam', '用户在准备研究生考试'),
  memo('eason', '用户喜欢听陈奕迅的歌'),
  memo('mom', '用户的妈妈住在杭州，身体不太好', { cues: ['妈妈', '杭州'] }),
];
const index = buildMemoIndex(LIBRARY);
const ids = (text: string, prev: string[] = []) => matchMemos(index, text, prev).map((m) => m.memo.id);

describe('matchMemos：实词 / 线索词对上了才算', () => {
  it('不相干的话一条都不带', () => {
    expect(ids('我今天想吃面')).toEqual([]); // 老版本：和「面试」共一个「面」字就带出来了
    expect(ids('今天好累啊')).toEqual([]);
    expect(ids('我喜欢的歌')).toEqual([]); // 「喜欢」是泛词、「的歌」是碎片，都不算
    expect(ids('嗯嗯')).toEqual([]);
    expect(ids('')).toEqual([]);
  });

  it('说到同一件事：只带那一条', () => {
    expect(ids('明天面试好紧张')).toEqual(['interview']);
    expect(ids('团子今天又拆家了')).toEqual(['cat']);
    expect(ids('花生酱可以吃吗')).toEqual(['peanut']);
    expect(ids('成都的火锅好吃吗')).toEqual(['trip']);
    expect(ids('陈奕迅新歌听了吗')).toEqual(['eason']); // 分词器不认识的名字靠二元组对上
  });

  it('线索词：记忆正文里没有这个词，归档器写的线索词有', () => {
    expect(ids('最近减肥好难')).toEqual(['weight']);
  });

  it('单字线索词：「猫」「妈」这种单字也接得上', () => {
    expect(ids('你还记得我的猫叫什么吗')).toEqual(['cat']);
    expect(ids('我妈让我回家相亲')).toEqual(['mom']); // 「我妈」→「妈妈」：亲属的几种叫法算同一个词
    expect(ids('老妈又催我了')).toEqual(['mom']);
  });

  it('三个字以上的线索词按原文对（分词切不出这么长的）', () => {
    const idx = buildMemoIndex([memo('a', '用户一到阴天就提不起劲', { cues: ['下雨天', '阴天'] }), memo('b', '用户喜欢喝茶')]);
    expect(matchMemos(idx, '又是下雨天，不想出门').map((m) => m.memo.id)).toEqual(['a']);
    expect(matchMemos(idx, '好烦', ['又是下雨天']).map((m) => m.memo.id)).toEqual(['a']);
  });

  it('泛词不算：光对上「准备」不知道说的是哪件事', () => {
    expect(ids('那个怎么准备')).toEqual([]);
  });

  it('上一句的话题接得上（减半）：靠它带出来的标 direct=false', () => {
    const carried = matchMemos(index, '好烦啊', ['下周要面试']);
    expect(carried.map((m) => m.memo.id)).toEqual(['interview']);
    expect(carried[0].direct).toBe(false);
    const direct = matchMemos(index, '明天面试好紧张', ['今天好累']);
    expect(direct[0].direct).toBe(true);
    // 上一句里的普通词（不是线索词）单凭它不够
    expect(ids('好烦啊', ['花生酱真好吃'])).toEqual([]);
  });

  it('最多 4 条；分高的在前', () => {
    const got = matchMemos(index, '下周去成都出差要汇报，面试的事先放放，团子托给我妈，顺便减肥，花生也不吃了');
    expect(got.length).toBe(4);
    expect(got[0].memo.id).toBe('trip'); // 成都 / 出差 / 汇报三个线索词都对上了
    for (let i = 1; i < got.length; i++) expect(got[i - 1].score).toBeGreaterThanOrEqual(got[i].score);
    expect(matchMemos(index, '下周去成都出差要汇报，面试的事先放放，团子托给我妈', [], 2).length).toBe(2);
  });

  it('同文只留一条', () => {
    const idx = buildMemoIndex([memo('dupA', '用户周末去打羽毛球'), memo('dupB', '用户周末去打羽毛球。'), memo('other', '用户喜欢喝茶')]);
    expect(matchMemos(idx, '周末打羽毛球去吗').length).toBe(1);
  });

  it('这个人记忆里到处都是的词：单凭它不够，要再对上一个——说「羽毛球」不会把六条羽毛球的事全倒出来', () => {
    const many = [
      ...Array.from({ length: 5 }, (_, i) => memo(`k${i}`, `用户打羽毛球的第${i + 1}件事`, { cues: ['羽毛球'] })),
      memo('best', '用户在羽毛球俱乐部认识了阿哲', { cues: ['羽毛球', '阿哲'] }),
    ];
    const idx = buildMemoIndex(many);
    expect(matchMemos(idx, '周末和阿哲打羽毛球').map((m) => m.memo.id)).toEqual(['best']);
    expect(matchMemos(idx, '周末打羽毛球').length).toBe(0);
  });

  it('到处都是的词（线索词也一样）：要再对上一个', () => {
    const work = Array.from({ length: 8 }, (_, i) => memo(`w${i}`, `用户的工作第${i}件事：${['周报', '例会', '绩效', '出差', '加班', '调休', '团建', '晋升'][i]}`, { cues: ['工作'] }));
    const idx = buildMemoIndex(work);
    expect(matchMemos(idx, '今天工作好累').length).toBe(0);
    expect(matchMemos(idx, '工作上又要写周报').map((m) => m.memo.id)).toEqual(['w0']);
  });
});

describe('lexicalScore', () => {
  it('长词盖住它里面的短词，不重复计分', () => {
    const idx = buildMemoIndex([memo('a', '用户常被键盘侠气到', { cues: ['键盘侠', '键盘'] })]);
    const { hits, score } = lexicalScore(queryOf('今天又遇到键盘侠', [], idx), 'a', idx);
    expect(hits).toContain('键盘侠');
    expect(hits).not.toContain('键盘');
    expect(score).toBeCloseTo(1.5, 5);
  });
  it('没对上是 0 分', () => {
    expect(lexicalScore(queryOf('今天天气不错'), 'interview', index)).toEqual({ score: 0, hits: [] });
    expect(lexicalScore(new Map(), 'interview', index).score).toBe(0);
    expect(lexicalScore(queryOf('面试'), 'nope', index).score).toBe(0);
  });
  it('只在这一条里出现的词 = 1 分，线索词 ×1.5', () => {
    expect(lexicalScore(queryOf('花生'), 'peanut', index).score).toBeCloseTo(1, 5);
    expect(lexicalScore(queryOf('面试'), 'interview', index).score).toBeCloseTo(1.5, 5);
    expect(STRICT_MATCH).toBeLessThanOrEqual(1);
  });
});

describe('forgetCandidates：「忘掉那条」的候选可以松一点', () => {
  it('沾边的在前；实词对不上、共着两个实字的也带进来', () => {
    const strict = matchMemos(index, '考研那事别提了');
    expect(strict).toEqual([]);
    expect(forgetCandidates(index, '考研那事别提了', strict).map((m) => m.id)).toContain('exam');
  });
  it('不超过上限，不重复', () => {
    const strict = matchMemos(index, '面试的事忘掉吧');
    const got = forgetCandidates(index, '面试的事忘掉吧', strict, 2);
    expect(got.length).toBeLessThanOrEqual(2);
    expect(got[0].id).toBe('interview');
    expect(new Set(got.map((m) => m.id)).size).toBe(got.length);
  });
});

describe('pickRoster：常驻清单', () => {
  it('置顶 → 重要度 → 新的在前', () => {
    const memos = [
      memo('old', '用户住在上海', { importance: 3, createdAt: new Date('2026-01-01') }),
      memo('new', '用户换了新工作', { importance: 3, createdAt: new Date('2026-12-01') }),
      memo('key', '用户有哮喘', { importance: 5, createdAt: new Date('2025-06-01') }),
      memo('pin', '用户希望被叫作阿远', { importance: 1, pinned: true, createdAt: new Date('2025-01-01') }),
    ];
    expect(pickRoster(memos).map((m) => m.id)).toEqual(['pin', 'key', 'new', 'old']);
  });
  it('装到预算满为止：长的装不下就跳过，后面短的还能装', () => {
    const memos = [
      memo('long', '用户'.repeat(300), { importance: 5 }),
      memo('short', '用户喜欢喝茶', { importance: 4 }),
      memo('pin', '用户希望被叫作阿远', { importance: 1, pinned: true }),
    ];
    expect(pickRoster(memos, 100).map((m) => m.id)).toEqual(['pin', 'short']);
  });
  it('置顶的一定在（哪怕它自己就超了预算）；它占掉的额度照算', () => {
    const memos = [
      memo('pin', '置顶'.repeat(300), { importance: 1, pinned: true }),
      memo('short', '用户喜欢喝茶', { importance: 5 }),
    ];
    expect(pickRoster(memos, 100).map((m) => m.id)).toEqual(['pin']);
  });
  it('同文只留一条；不超过条数上限', () => {
    const dup = [memo('a', '用户喜欢喝茶'), memo('b', '用户喜欢喝茶。'), memo('c', '  用户 喜欢喝茶 ')];
    expect(pickRoster(dup).length).toBe(1);
    const many = Array.from({ length: ROSTER_MAX + 20 }, (_, i) => memo(`m${i}`, `第${i}件事`));
    expect(pickRoster(many, 1_000_000).length).toBe(ROSTER_MAX);
  });
  it('排序是稳定的：同样的记忆每次出来顺序一样（前缀缓存靠它）', () => {
    const memos = Array.from({ length: 12 }, (_, i) => memo(`m${i}`, `第${i}件事`, { importance: (i % 3) + 1 }));
    const a = pickRoster(memos).map((m) => m.id);
    const b = pickRoster([...memos].reverse()).map((m) => m.id);
    expect(a).toEqual(b);
  });
});

describe('memoLine / normalizeMemoText', () => {
  it('一行记忆：哪天记的、正文、提起时的情绪、附注', () => {
    const line = memoLine(memo('a', '用户在准备面试', { colorHint: '提起时很紧张', pinned: true, createdAt: new Date('2026-12-03T10:00:00') }), '（别追问结果）');
    expect(line).toContain('12');
    expect(line).toContain('记·置顶）用户在准备面试（提起时很紧张）（别追问结果）');
    expect(line.startsWith('- （')).toBe(true);
  });
  it('查重用的文本：去空白标点、去开头的「用户」', () => {
    expect(normalizeMemoText('用户 喜欢喝茶。')).toBe('喜欢喝茶');
    expect(normalizeMemoText('  Hello, World!  ')).toBe('helloworld');
  });
});

describe('usedMemoIds：回复里确实用到了哪条', () => {
  it('回复里出现了这条记忆的词、而且不是用户刚说的：算用到了', () => {
    expect(usedMemoIds(index, '成都那趟差什么时候走？汇报准备得怎么样了', '最近好忙', LIBRARY)).toEqual(['trip']);
    expect(usedMemoIds(index, '团子肯定又把纸巾扯了一地吧', '家里又乱了', LIBRARY)).toEqual(['cat']);
  });
  it('只是顺着用户的话说：不算', () => {
    expect(usedMemoIds(index, '面试紧张很正常，深呼吸', '明天面试好紧张', LIBRARY)).toEqual([]);
  });
  it('回复里没有实词 / 没对上：空', () => {
    expect(usedMemoIds(index, '嗯嗯', '最近好忙', LIBRARY)).toEqual([]);
    expect(usedMemoIds(index, '今天天气真不错', '最近好忙', LIBRARY)).toEqual([]);
  });
});

describe('话头', () => {
  const NOW = new Date('2026-12-19T12:00:00').getTime();
  const daysAgo = (n: number) => new Date(NOW - n * 86400_000);
  afterEach(() => vi.useRealTimers());

  it('挑最近记下的那条', () => {
    const got = pickFollowUp([
      memo('a', '用户在等体检结果', { followUp: '体检结果出来了吗', createdAt: daysAgo(5) }),
      memo('b', '用户下周搬家', { followUp: '搬家顺利吗', createdAt: daysAgo(1) }),
      memo('c', '没有话头的', { createdAt: daysAgo(0) }),
    ], NOW);
    expect(got?.id).toBe('b');
  });
  it('太久的、别再提的、给够次数的不挑', () => {
    expect(pickFollowUp([memo('a', 'x', { followUp: '问一下', createdAt: daysAgo(FOLLOWUP_KEEP_DAYS + 1) })], NOW)).toBeNull();
    expect(pickFollowUp([memo('a', 'x', { followUp: '问一下', muted: true, createdAt: daysAgo(1) })], NOW)).toBeNull();
    expect(pickFollowUp([memo('a', 'x', { followUp: '问一下', followUpOffered: FOLLOWUP_MAX_OFFERS, createdAt: daysAgo(1) })], NOW)).toBeNull();
    expect(pickFollowUp([memo('a', 'x', { followUp: '   ', createdAt: daysAgo(1) })], NOW)).toBeNull();
    expect(pickFollowUp([], NOW)).toBeNull();
  });
  it('刚给过一次机会：先歇几个小时', () => {
    const justOffered = memo('a', 'x', { followUp: '问一下', followUpOffered: 1, lastRecalledAt: new Date(NOW - 3600_000), createdAt: daysAgo(1) });
    expect(pickFollowUp([justOffered], NOW)).toBeNull();
    const rested = { ...justOffered, lastRecalledAt: new Date(NOW - FOLLOWUP_GAP_MS - 1000) };
    expect(pickFollowUp([rested], NOW)?.id).toBe('a');
    // 还没给过机会的不看「上次想起」（那是别的轮次碰到它）
    const fresh = memo('b', 'y', { followUp: '问一下', lastRecalledAt: new Date(NOW - 60_000), createdAt: daysAgo(1) });
    expect(pickFollowUp([fresh], NOW)?.id).toBe('b');
  });
  it('问出口了才算：要有问句，还要和话头说的是一件事', () => {
    expect(askedFollowUp('对了，体检结果出来了吗？', '体检结果出来了吗')).toBe(true);
    expect(askedFollowUp('对了，成都那趟差定了哪天走？', '出差的日子定了没')).toBe(true); // 换了个说法问
    expect(askedFollowUp('嗯嗯，辛苦了。', '出差的日子定了没')).toBe(false); // 没有问句
    expect(askedFollowUp('今天吃了什么？', '出差的日子定了没')).toBe(false); // 问的是别的
    expect(askedFollowUp('你今天出门了吗？', '出差的日子定了没')).toBe(false);
  });
  it('话头那一行带上是哪天、聊到什么时留下的', () => {
    const line = followUpLine(memo('a', '用户在等体检结果', { followUp: '体检结果出来了吗', createdAt: new Date('2026-12-15T10:00:00') }));
    expect(line).toContain('用户在等体检结果');
    expect(line.endsWith('体检结果出来了吗')).toBe(true);
    expect(line).toContain('只问这一次');
  });
});

describe('常驻清单跟着「对话记多长」放大（第 38 批 q）', () => {
  it('精简档保持原来的大小，标准 / 长记忆依次放大', () => {
    expect(ROSTER_BY_CONTEXT.compact).toEqual({ tokens: 1200, max: ROSTER_MAX });
    expect(ROSTER_BY_CONTEXT.standard.max).toBeGreaterThan(ROSTER_BY_CONTEXT.compact.max);
    expect(ROSTER_BY_CONTEXT.long.max).toBeGreaterThan(ROSTER_BY_CONTEXT.standard.max);
    expect(ROSTER_BY_CONTEXT.long.tokens).toBeGreaterThan(ROSTER_BY_CONTEXT.standard.tokens);
  });
  it('标准档能装下 80 条短记忆，精简档只装 40 条', () => {
    const many = Array.from({ length: 120 }, (_, i) => memo(`m${i}`, `第${i}件事`));
    expect(pickRoster(many, ROSTER_BY_CONTEXT.compact.tokens, ROSTER_BY_CONTEXT.compact.max).length).toBe(40);
    expect(pickRoster(many, ROSTER_BY_CONTEXT.standard.tokens, ROSTER_BY_CONTEXT.standard.max).length).toBe(80);
  });
});

describe('「读」给的检索线索再对一遍（第 38 批 q）', () => {
  const withCue = (text: string, cue: { topic?: string; keys?: string[] }, prev: string[] = []) => matchMemos(index, text, prev, 4, cue).map((m) => m.memo.id);

  it('原话全是指代、对不上；读把「她」「那事」换成具体的之后就对上了', () => {
    expect(ids('她最近好点了吗，我有点担心')).toEqual([]);
    expect(withCue('她最近好点了吗，我有点担心', { topic: '担心妈妈的身体', keys: ['妈妈', '身体'] })).toEqual(['mom']);
    expect(ids('那事我搞砸了')).toEqual([]);
    expect(withCue('那事我搞砸了', { topic: '面试没发挥好', keys: ['面试'] })).toEqual(['interview']);
  });

  it('读出来的检索词算「这句话想起了它」（direct）', () => {
    const m = matchMemos(index, '那事我搞砸了', [], 4, { keys: ['面试'] });
    expect(m[0].direct).toBe(true);
  });

  it('没有线索 / 线索对不上：和原来一样，不凑数', () => {
    expect(withCue('今天好累啊', { topic: '他很累', keys: [] })).toEqual([]);
    expect(withCue('今天好累啊', {})).toEqual([]);
    expect(withCue('明天面试好紧张', { topic: '面试前紧张', keys: ['面试'] })).toEqual(['interview']);
  });

  it('合计仍最多 4 条', () => {
    const r = withCue('好多事', { keys: ['面试', '团子', '成都'], topic: '花生 体重 陈奕迅 研究生考试' });
    expect(r.length).toBeLessThanOrEqual(4);
  });
});
