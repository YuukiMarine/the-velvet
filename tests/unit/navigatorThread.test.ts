/**
 * 助手的连续上下文（第 38 批）：对话窗按 token 预算滑动、超了才折、折到六成、界面和库不动。
 * 这里只测纯逻辑（navigatorThread）；store 里的装配走 e2e。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  capToBudget, chunkLines, clampLines, clearThread, CONTEXT_BUDGET, CONTEXT_SIZE_DESC, CONTEXT_SIZE_LABELS, CONTEXT_SIZES, contextSizeOf, estTokens,
  FOLD_KEEP_RATIO, FOLD_MIN_TURNS, foldLines, HARD_CAP_RATIO, itemTokens, localFoldSummary, planFold, readThread, THREAD_STORAGE_KEY,
  threadSummaryBlock, turnStarts, writeThread, type ThreadLineItem, type ThreadTextItem,
} from '@/utils/navigatorThread';

const total = (items: ThreadTextItem[]) => items.reduce((n, it) => n + itemTokens(it), 0);

/** 造 n 轮对话：用户一句 + AI 回 bubbles 泡（总字数不变，只是切得碎不碎） */
function talk(n: number, opts: { userChars?: number; replyChars?: number; bubbles?: number } = {}): ThreadTextItem[] {
  const { userChars = 20, replyChars = 90, bubbles = 1 } = opts;
  const out: ThreadTextItem[] = [];
  for (let i = 0; i < n; i++) {
    out.push({ role: 'user', text: '问'.repeat(userChars) });
    const per = Math.floor(replyChars / bubbles);
    for (let b = 0; b < bubbles; b++) out.push({ role: 'cat', text: '答'.repeat(per) });
  }
  return out;
}

describe('estTokens / itemTokens', () => {
  it('中文一字约 0.75，其它字符约 0.3', () => {
    expect(estTokens('')).toBe(0);
    expect(estTokens('你好世界')).toBe(3);
    expect(estTokens('hello world')).toBe(Math.ceil(11 * 0.3));
    expect(estTokens('你好 hi')).toBe(Math.ceil(2 * 0.75 + 3 * 0.3));
  });
  it('每条消息另加一点格式开销', () => {
    expect(itemTokens({ role: 'user', text: '你好世界' })).toBe(3 + 6);
  });
});

describe('contextSizeOf', () => {
  it('没设过 / 设了不认识的值都按「标准」', () => {
    expect(contextSizeOf({})).toBe('standard');
    expect(contextSizeOf({ navigatorContextSize: 'long' })).toBe('long');
    expect(contextSizeOf({ navigatorContextSize: 'huge' as never })).toBe('standard');
  });
  it('三档从小到大，每档都有名字和说明', () => {
    expect(CONTEXT_SIZES).toEqual(['compact', 'standard', 'long']);
    expect(CONTEXT_BUDGET.compact).toBeLessThan(CONTEXT_BUDGET.standard);
    expect(CONTEXT_BUDGET.standard).toBeLessThan(CONTEXT_BUDGET.long);
    for (const s of CONTEXT_SIZES) { expect(CONTEXT_SIZE_LABELS[s]).toBeTruthy(); expect(CONTEXT_SIZE_DESC[s]).toBeTruthy(); }
  });
});

describe('turnStarts', () => {
  it('一轮 = 用户的一段话 + AI 的一段回复；连发的几句、连着的几泡都算同一轮', () => {
    const items: ThreadTextItem[] = [
      { role: 'user', text: 'a' }, { role: 'cat', text: 'b' }, { role: 'cat', text: 'c' },
      { role: 'user', text: 'd' }, { role: 'user', text: 'e' }, { role: 'cat', text: 'f' },
    ];
    expect(turnStarts(items)).toEqual([0, 3]);
  });
  it('开头是 AI 的问候：问候自己算一段', () => {
    expect(turnStarts([{ role: 'cat', text: '早' }, { role: 'user', text: '早' }, { role: 'cat', text: '嗯' }])).toEqual([0, 1]);
  });
  it('空的没有轮', () => {
    expect(turnStarts([])).toEqual([]);
  });
});

describe('planFold：超了预算才折', () => {
  it('没超预算：不动', () => {
    const items = talk(20);
    expect(planFold(items, total(items))).toBe(0);
    expect(planFold(items, total(items) + 1000)).toBe(0);
  });

  it('超了：从头按整轮折，剩下的不超过预算的六成', () => {
    const items = talk(100);
    const budget = Math.floor(total(items) * 0.9);
    const cut = planFold(items, budget);
    expect(cut).toBeGreaterThan(0);
    expect(turnStarts(items)).toContain(cut); // 落在一轮的开头，不把一问一答拆开
    expect(items[cut].role).toBe('user');
    const rest = total(items.slice(cut));
    expect(rest).toBeLessThanOrEqual(budget * FOLD_KEEP_RATIO);
    // 也没有多折：再往回让一轮就超六成了
    const starts = turnStarts(items);
    const prevStart = starts[starts.indexOf(cut) - 1];
    expect(total(items.slice(prevStart))).toBeGreaterThan(budget * FOLD_KEEP_RATIO);
  });

  it('至少留 6 轮原话：哪怕每轮都很长', () => {
    const items = talk(10, { userChars: 400, replyChars: 2000 });
    const cut = planFold(items, 1000);
    const left = turnStarts(items.slice(cut)).length;
    expect(left).toBe(FOLD_MIN_TURNS);
  });

  it('总共没几轮：超了也不折（硬上限另有兜底）', () => {
    const items = talk(FOLD_MIN_TURNS, { replyChars: 3000 });
    expect(planFold(items, 500)).toBe(0);
  });

  it('折一次能管很久：折完要再聊满四成预算才会折第二次', () => {
    const budget = 8000;
    let items: ThreadTextItem[] = [];
    const foldsAt: number[] = [];
    for (let turn = 1; turn <= 400; turn++) {
      items = [...items, ...talk(1)];
      const cut = planFold(items, budget);
      if (cut > 0) { foldsAt.push(turn); items = items.slice(cut); }
    }
    expect(foldsAt.length).toBeGreaterThanOrEqual(3);
    const perTurn = total(talk(1));
    const expectedGap = (budget * (1 - FOLD_KEEP_RATIO)) / perTurn;
    for (let i = 1; i < foldsAt.length; i++) {
      const gap = foldsAt[i] - foldsAt[i - 1];
      // 用户反馈的「有时近十页不压、有时一两页就压」：现在两次之间的间隔是稳的
      expect(gap).toBeGreaterThan(expectedGap * 0.8);
      expect(gap).toBeLessThan(expectedGap * 1.2);
    }
  });

  it('和气泡切得碎不碎基本无关：同样的话，一泡说完和拆成六泡，折的时机差不多', () => {
    const budget = 8000;
    const firstFold = (bubbles: number): number => {
      let items: ThreadTextItem[] = [];
      for (let turn = 1; turn <= 400; turn++) {
        items = [...items, ...talk(1, { bubbles })];
        if (planFold(items, budget) > 0) return turn;
      }
      return -1;
    };
    const one = firstFold(1);
    const six = firstFold(6);
    expect(one).toBeGreaterThan(0);
    expect(six).toBeGreaterThan(0);
    // 老版本按气泡数算（120 泡）：一泡的要 60 轮、六泡的 18 轮就触发，差三倍多；现在只差每泡那点格式开销
    expect(six / one).toBeGreaterThan(0.7);
    expect(six / one).toBeLessThanOrEqual(1);
  });
});

describe('capToBudget：回合里的硬上限', () => {
  it('没超：原样返回（同一个数组）', () => {
    const items = talk(10);
    expect(capToBudget(items, total(items))).toBe(items);
  });
  it('超了：从头按整轮丢，留下的从一轮的开头开始、不超过上限', () => {
    const items = talk(60);
    const cap = Math.floor(total(items) / 2);
    const kept = capToBudget(items, cap);
    expect(kept.length).toBeLessThan(items.length);
    expect(kept[0].role).toBe('user');
    expect(total(kept)).toBeLessThanOrEqual(cap);
    expect(kept[kept.length - 1]).toBe(items[items.length - 1]); // 最近的一定在
  });
  it('至少留 4 轮', () => {
    const items = talk(12, { replyChars: 3000 });
    const kept = capToBudget(items, 100);
    expect(turnStarts(kept).length).toBe(4);
  });
  it('硬上限比预算高：正常情况下碰不到', () => {
    expect(HARD_CAP_RATIO).toBeGreaterThan(1);
  });
});

describe('foldLines：折叠时喂给摘要员的行', () => {
  const at = (s: string) => new Date(s).getTime();
  it('换了一天起一行日期；隔了半小时以上标几点；老版本的摘要行原样带上', () => {
    const items: ThreadLineItem[] = [
      { role: 'summary', text: '之前聊了搬家', createdAt: at('2026-12-10T09:00:00') },
      { role: 'user', text: '今天  去看房了', createdAt: at('2026-12-10T20:00:00') },
      { role: 'cat', text: '怎么样', createdAt: at('2026-12-10T20:00:30') },
      { role: 'user', text: '第二天了', createdAt: at('2026-12-11T08:05:00') },
      { role: 'cat', text: '', createdAt: at('2026-12-11T08:05:10') },
    ];
    expect(foldLines(items)).toEqual([
      '—— 12月10日 ——',
      '[这之前的一段，当时留下的摘要] 之前聊了搬家',
      '[20:00] 用户：今天 去看房了',
      'AI：怎么样',
      '—— 12月11日 ——',
      '[08:05] 用户：第二天了',
    ]);
  });
});

describe('chunkLines / clampLines', () => {
  const lines = Array.from({ length: 50 }, (_, i) => `第${i}行${'字'.repeat(40)}`);
  const cost = (ls: string[]) => ls.reduce((n, l) => n + estTokens(l) + 2, 0);

  it('chunkLines：不掐行、不丢行、每块不超上限', () => {
    const chunks = chunkLines(lines, 300);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.flat()).toEqual(lines);
    for (const c of chunks) expect(cost(c)).toBeLessThanOrEqual(300);
  });
  it('chunkLines：单行就超上限也照收（不死循环）', () => {
    expect(chunkLines(['字'.repeat(2000), '短'], 100)).toEqual([['字'.repeat(2000)], ['短']]);
    expect(chunkLines([], 100)).toEqual([]);
  });
  it('clampLines：没超原样；超了留头三成尾七成、中间标一句', () => {
    expect(clampLines(lines, cost(lines))).toBe(lines);
    const out = clampLines(lines, 600);
    expect(out[0]).toBe(lines[0]);
    expect(out[out.length - 1]).toBe(lines[lines.length - 1]);
    const gap = out.find((l) => l.startsWith('（中间省略'));
    expect(gap).toBeTruthy();
    const kept = out.filter((l) => l !== gap);
    expect(cost(kept)).toBeLessThanOrEqual(600);
    expect(gap).toBe(`（中间省略 ${lines.length - kept.length} 行）`);
    // 尾巴比头多（离现在近的更要紧）
    const headCount = out.indexOf(gap!);
    expect(kept.length - headCount).toBeGreaterThan(headCount);
  });
});

describe('localFoldSummary / threadSummaryBlock', () => {
  const at = new Date('2026-12-10T20:00:00').getTime();
  it('本地拼接：说聊了几句、说到什么，接在旧提要后面', () => {
    const s = localFoldSummary('之前聊过搬家', [
      { role: 'user', text: '今天面试回来了，感觉还行但是有一道题没答上来真可惜', createdAt: at },
      { role: 'cat', text: '哪道题', createdAt: at + 1 },
      { role: 'user', text: '算法那道', createdAt: at + 2 },
    ]);
    expect(s.startsWith('之前聊过搬家；')).toBe(true);
    expect(s).toContain('12月10日前后聊了 2 句');
    expect(s).toContain('今天面试回来了');
    expect(s).toContain('…」');
  });
  it('老版本的摘要行并进来；太长丢最早的', () => {
    const s = localFoldSummary('', [{ role: 'summary', text: '旧摘要', createdAt: at }]);
    expect(s).toBe('旧摘要');
    const long = localFoldSummary('旧'.repeat(700), [{ role: 'user', text: '新的一句', createdAt: at }]);
    expect(long.length).toBeLessThanOrEqual(601);
    expect(long.startsWith('…')).toBe(true);
    expect(long).toContain('新的一句');
  });
  it('提要块：空的不出；有的带说明', () => {
    expect(threadSummaryBlock('  ')).toBe('');
    const b = threadSummaryBlock('聊过搬家');
    expect(b).toContain('前情提要');
    expect(b.endsWith('聊过搬家')).toBe(true);
  });
});

describe('水位与前情提要的存取', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => { store.set(k, String(v)); },
      removeItem: (k: string) => { store.delete(k); },
    });
  });

  it('没存过：水位 0、提要空', () => {
    expect(readThread('cat')).toEqual({ at: 0, summary: '', through: 0 });
  });
  it('每位人格各存各的', () => {
    writeThread('cat', { at: 100, summary: 'A', through: 90 });
    writeThread('fox', { at: 200, summary: 'B', through: 190 });
    expect(readThread('cat')).toEqual({ at: 100, summary: 'A', through: 90 });
    expect(readThread('fox')).toEqual({ at: 200, summary: 'B', through: 190 });
    clearThread('cat');
    expect(readThread('cat').at).toBe(0);
    expect(readThread('fox').at).toBe(200);
    clearThread();
    expect(store.has(THREAD_STORAGE_KEY)).toBe(false);
  });
  it('存坏了不炸：按没存过算', () => {
    store.set(THREAD_STORAGE_KEY, '{oops');
    expect(readThread('cat')).toEqual({ at: 0, summary: '', through: 0 });
    store.set(THREAD_STORAGE_KEY, JSON.stringify({ cat: { at: 'x', summary: 5 } }));
    expect(readThread('cat')).toEqual({ at: 0, summary: '', through: 0 });
  });
  it('localStorage 不能用时不炸', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } });
    expect(() => writeThread('cat', { at: 1, summary: '', through: 0 })).not.toThrow();
    expect(readThread('cat').at).toBe(0);
    expect(() => clearThread()).not.toThrow();
  });
});
