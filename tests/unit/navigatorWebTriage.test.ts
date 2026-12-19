import { describe, expect, it, vi } from 'vitest';

// 查询表那个模块顺带引了 store 和库（各查询在本地跑要用）；这里只测解析和协议文本，用不到它们——
// 换成空壳，免得在没有 IndexedDB 的环境里一引就去开库
vi.mock('@/store', () => ({ useAppStore: { getState: () => ({}) }, toLocalDateKey: () => '2026-12-19' }));
vi.mock('@/db', () => ({ db: {} }));

import { MAX_QUERIES_PER_TURN, parseQueries, QUERY_PROTOCOL, WEB_QUERY_EXAMPLES, WEB_QUERY_PROTOCOL } from '@/utils/navigatorQueries';

describe('parseQueries：联网查询（web）', () => {
  it('联网没开：模型自己冒出来的 web 一律丢掉', () => {
    expect(parseQueries([{ kind: 'web', q: '上海 明天 天气' }])).toEqual([]);
    expect(parseQueries([{ kind: 'web', q: '上海 明天 天气' }], undefined, { web: false })).toEqual([]);
  });

  it('联网开着：收下，问题里的空白收拢', () => {
    expect(parseQueries([{ kind: 'web', q: '  上海   明天\n天气 ' }], undefined, { web: true })).toEqual([{ kind: 'web', q: '上海 明天 天气' }]);
  });

  it('一轮最多一个 web；问题是空的 / 不是字符串的不要', () => {
    expect(parseQueries([{ kind: 'web', q: '第一个问题' }, { kind: 'web', q: '第二个问题' }], undefined, { web: true })).toEqual([{ kind: 'web', q: '第一个问题' }]);
    expect(parseQueries([{ kind: 'web', q: '' }, { kind: 'web', q: 12 }, { kind: 'web' }], undefined, { web: true })).toEqual([]);
  });

  it('问题太长会截短', () => {
    const [q] = parseQueries([{ kind: 'web', q: '问'.repeat(300) }], undefined, { web: true });
    expect(q.kind === 'web' && q.q.length).toBe(120);
  });

  it(`和本地查询合计仍最多 ${MAX_QUERIES_PER_TURN} 个，本地查询照旧解析`, () => {
    const out = parseQueries([{ kind: 'web', q: '最近的科幻电影' }, { kind: 'ledger', days: 7 }, { kind: 'wishes' }], undefined, { web: true });
    expect(out).toEqual([{ kind: 'web', q: '最近的科幻电影' }, { kind: 'ledger', days: 7 }]);
    expect(parseQueries([{ kind: 'activities', days: 3 }, { kind: 'web', q: 'x' }])).toEqual([{ kind: 'activities', days: 3, keyword: undefined }]);
  });
});

describe('分诊协议里的联网那一段', () => {
  it('基础查询表里没有 web（没开联网的用户提示词不变）', () => {
    expect(QUERY_PROTOCOL).not.toContain('"web"');
    expect(QUERY_PROTOCOL).not.toContain('上网');
  });

  it('联网那一段写清了三种该查的情况和不该查的', () => {
    expect(WEB_QUERY_PROTOCOL).toContain('{"kind":"web","q":"要搜的问题"}');
    expect(WEB_QUERY_PROTOCOL).toContain('①');
    expect(WEB_QUERY_PROTOCOL).toContain('②');
    expect(WEB_QUERY_PROTOCOL).toContain('③');
    expect(WEB_QUERY_PROTOCOL).toContain('都不放 web');
  });

  it('示例每一行都是合法的分诊输出，web 的能被解析出来', () => {
    const lines = WEB_QUERY_EXAMPLES.split('\n');
    expect(lines.length).toBeGreaterThanOrEqual(4);
    let webSeen = 0;
    for (const line of lines) {
      const json = line.slice(line.indexOf('→') + 1).trim();
      const parsed = JSON.parse(json) as { queries: unknown; stance: string };
      expect(typeof parsed.stance).toBe('string');
      webSeen += parseQueries(parsed.queries, undefined, { web: true }).filter((q) => q.kind === 'web').length;
    }
    expect(webSeen).toBeGreaterThanOrEqual(3);
  });
});
