/**
 * 第 38 批 q：查询表多两样——按关键词翻聊天原文（chatSearch）、按关键词翻记忆，含已经淡出的（memories）。
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/store', () => ({
  useAppStore: { getState: () => ({ settings: {} }) },
  toLocalDateKey: (d?: Date) => {
    if (!d) return '2026-12-20';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  },
}));
vi.mock('@/db', () => ({ db: {} }));

import {
  chatSearchLines, isChatQuery, keywordTerms, memorySearchLines, parseQueries, QUERY_PROTOCOL, snippetAround, type ChatSearchRow, type MemoSearchRow,
} from '@/utils/navigatorQueries';
import { QUERY_TOOLS } from '@/utils/navigatorTools';

const TODAY = '2026-12-20';
const at = (day: string, hm = '20:00') => new Date(`${day}T${hm}:00`).getTime();

describe('解析', () => {
  it('两样新查询：关键词必须有，days 缺省半年、夹在 1~730', () => {
    expect(parseQueries([{ kind: 'chatSearch', keyword: ' 吉他 ' }])).toEqual([{ kind: 'chatSearch', keyword: '吉他', days: 180 }]);
    expect(parseQueries([{ kind: 'chatSearch', keyword: '吉他', days: 9999 }])).toEqual([{ kind: 'chatSearch', keyword: '吉他', days: 730 }]);
    expect(parseQueries([{ kind: 'chatSearch' }, { kind: 'memories', keyword: '' }])).toEqual([]);
    expect(parseQueries([{ kind: 'memories', keyword: '考研' }])).toEqual([{ kind: 'memories', keyword: '考研' }]);
  });

  it('算聊天记忆：「让助手了解你的记录」关着也照查', () => {
    expect(isChatQuery({ kind: 'chatSearch', keyword: 'x', days: 1 })).toBe(true);
    expect(isChatQuery({ kind: 'memories', keyword: 'x' })).toBe(true);
    expect(isChatQuery({ kind: 'chats', days: 3 })).toBe(true);
    expect(isChatQuery({ kind: 'ledger', days: 3 })).toBe(false);
  });

  it('协议和工具表里都有', () => {
    expect(QUERY_PROTOCOL).toContain('"kind":"chatSearch"');
    expect(QUERY_PROTOCOL).toContain('"kind":"memories"');
    expect(QUERY_TOOLS.map((t) => t.kind)).toEqual(expect.arrayContaining(['chatSearch', 'memories']));
  });

  it('关键词：空格 / 顿号 / 逗号分开，最多 3 个，小写', () => {
    expect(keywordTerms('吉他 尤克里里、Guitar，乐器 钢琴')).toEqual(['吉他', '尤克里里', 'guitar']);
  });
});

describe('翻聊天原文', () => {
  const rows: ChatSearchRow[] = [
    { role: 'user', text: '我想学吉他，但是手指好疼', createdAt: at('2026-08-03', '21:15') },
    { role: 'cat', text: '吉他刚开始都会疼的', createdAt: at('2026-08-03', '21:16') },
    { role: 'user', text: '今天吃了火锅', createdAt: at('2026-09-01') },
    { role: 'user', text: '吉他我放弃了', createdAt: at('2026-12-01') },
    { role: 'user', text: '那时候我连吉他都不想碰', createdAt: at('2026-10-01'), heavy: true },
  ];

  it('只列说到的，按时间排，带日子和谁说的；沉下来那几句不翻', () => {
    const lines = chatSearchLines(rows, ['吉他'], TODAY);
    expect(lines.length).toBe(3);
    expect(lines[0]).toContain('21:15，他：我想学吉他');
    expect(lines[1]).toContain('你：吉他刚开始都会疼的');
    expect(lines[2]).toContain('吉他我放弃了');
    expect(lines.join('\n')).not.toContain('都不想碰');
    expect(lines.join('\n')).not.toContain('火锅');
  });

  it('命中多的优先进名额；没有就空', () => {
    expect(chatSearchLines(rows, ['吉他', '手指'], TODAY, 1)[0]).toContain('手指好疼');
    expect(chatSearchLines(rows, ['钢琴'], TODAY)).toEqual([]);
  });

  it('长的原话以关键词为中心截一段', () => {
    const long = `${'前面的话'.repeat(30)}我想学吉他${'后面的话'.repeat(30)}`;
    const s = snippetAround(long, ['吉他']);
    expect(s).toContain('吉他');
    expect(s.startsWith('…')).toBe(true);
    expect(s.endsWith('…')).toBe(true);
    expect(s.length).toBeLessThanOrEqual(72);
  });
});

describe('翻记忆（含淡出的）', () => {
  const m = (text: string, extra: Partial<MemoSearchRow> = {}): MemoSearchRow => ({ text, status: 'active', createdAt: new Date('2026-11-01T10:00:00'), importance: 3, ...extra });
  const memos: MemoSearchRow[] = [
    m('用户在准备雅思', { status: 'archived', invalidAt: new Date(), supersededBy: 'x', createdAt: new Date('2026-06-01T10:00:00') }),
    m('用户雅思考完了，7 分'),
    m('用户小时候学过一年吉他', { status: 'archived', createdAt: new Date('2026-03-01T10:00:00') }),
    m('用户讨厌香菜', { status: 'archived', invalidAt: new Date() }),
    m('用户不想再提前任', { muted: true }),
    m('用户周末常去爬山', { cues: ['户外', '雅思后的放松'] }),
  ];

  it('淡出的照样翻，被新说法替代的标出来；在用的在前', () => {
    const lines = memorySearchLines(memos, ['雅思'], TODAY);
    expect(lines[0]).toContain('用户雅思考完了');
    expect(lines.some((l) => l.includes('用户周末常去爬山'))).toBe(true); // 线索词里有
    expect(lines.find((l) => l.includes('准备雅思'))).toContain('后来有了新说法');
    expect(memorySearchLines(memos, ['吉他'], TODAY)[0]).toContain('已经淡出');
  });

  it('让它忘掉的、「别再提」的不翻', () => {
    expect(memorySearchLines(memos, ['香菜'], TODAY)).toEqual([]);
    expect(memorySearchLines(memos, ['前任'], TODAY)).toEqual([]);
  });
});
