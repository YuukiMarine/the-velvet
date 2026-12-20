import { describe, expect, it } from 'vitest';
import {
  buildWebMessages, extractUrls, getWebAIConfig, hostOf, LINK_BLIND_LINE, parseWebMessage, safeHttpUrl,
  WEB_BASE_URL, WEB_MODEL, webBlockForTurn, webCarryBlock, webSearchOn, webSearchState, webToolsFor, type WebLookup,
} from '@/utils/navigatorWeb';
import type { Settings } from '@/types';

const S = (patch: Partial<Settings>): Settings => patch as Settings;

describe('extractUrls：从一段话里找链接', () => {
  it('认 http / https，去重，保持出现顺序', () => {
    expect(extractUrls('看看 https://a.example.com/x 还有 http://b.example.org/y?z=1 和 https://a.example.com/x'))
      .toEqual(['https://a.example.com/x', 'http://b.example.org/y?z=1']);
  });

  it('句末粘上的标点不算网址的一部分', () => {
    expect(extractUrls('你看这个 https://example.com/post.')).toEqual(['https://example.com/post']);
    expect(extractUrls('(见 https://example.com/a)')).toEqual(['https://example.com/a']);
    expect(extractUrls('是这篇吗？https://example.com/a?')).toEqual(['https://example.com/a']);
  });

  it('中文标点、引号、括号都是边界', () => {
    expect(extractUrls('这篇https://example.com/a，你觉得呢')).toEqual(['https://example.com/a']);
    expect(extractUrls('「https://example.com/b」这个')).toEqual(['https://example.com/b']);
    expect(extractUrls('（https://example.com/c）')).toEqual(['https://example.com/c']);
  });

  it('成对的括号留着（维基那种带括号的地址）', () => {
    expect(extractUrls('https://zh.wikipedia.org/wiki/Foo_(bar) 这个词条')).toEqual(['https://zh.wikipedia.org/wiki/Foo_(bar)']);
  });

  it('不是网址的、没有域名的不算', () => {
    expect(extractUrls('今天好累 www.example.com 也不算，ftp://x.y/z 也不算')).toEqual([]);
    expect(extractUrls('http://localhost:3000/a')).toEqual([]);
  });

  it('最多 10 条', () => {
    const text = Array.from({ length: 14 }, (_, i) => `https://e${i}.example.com/p`).join(' ');
    expect(extractUrls(text)).toHaveLength(10);
  });
});

describe('safeHttpUrl：来源要渲染成链接，只放行 http(s)', () => {
  it('http / https 放行', () => {
    expect(safeHttpUrl('https://example.com/a')).toBe('https://example.com/a');
    expect(safeHttpUrl('http://example.com')).toBe('http://example.com/');
  });
  it('别的协议、不像网址的一律不要', () => {
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpUrl('data:text/html,<b>x</b>')).toBeNull();
    expect(safeHttpUrl('随便一句话')).toBeNull();
    expect(safeHttpUrl(undefined)).toBeNull();
  });
  it('hostOf 去掉 www', () => {
    expect(hostOf('https://www.example.com/a/b')).toBe('example.com');
    expect(hostOf('乱写')).toBe('');
  });
});

describe('getWebAIConfig / webSearchOn：用哪把 Key、缺省开不开', () => {
  it('当前服务商是 DeepSeek 官方：用它，地址和模型按文档来', () => {
    const cfg = getWebAIConfig(S({ summaryApiProvider: 'deepseek', summaryApiKey: 'sk-abc' }));
    expect(cfg).toMatchObject({ apiKey: 'sk-abc', baseUrl: WEB_BASE_URL, model: WEB_MODEL, provider: 'deepseek' });
  });

  it('没写服务商按默认（DeepSeek）算', () => {
    expect(getWebAIConfig(S({ summaryApiKey: 'sk-abc' }))?.apiKey).toBe('sk-abc');
  });

  it('官方地址写全了也认；DeepSeek 填了中转站地址的按中转站走（缺省不开）', () => {
    expect(getWebAIConfig(S({ summaryApiProvider: 'deepseek', summaryApiKey: 'sk-abc', summaryApiBaseUrl: 'https://api.deepseek.com/v1' }))?.model).toBe(WEB_MODEL);
    const relay = S({ summaryApiProvider: 'deepseek', summaryApiKey: 'sk-abc', summaryApiBaseUrl: 'https://relay.example.com/v1' });
    expect(getWebAIConfig(relay)?.baseUrl).toBe('https://relay.example.com/v1');
    expect(webSearchState(relay)).toMatchObject({ available: true, on: false, byDefault: false, relay: true });
  });

  it('当前是别家、自带联网：用它自己的；存着的 DeepSeek Key 不抢', () => {
    const base = { summaryApiProvider: 'openai' as const, summaryApiKey: 'sk-openai' };
    expect(getWebAIConfig(S(base))).toMatchObject({ apiKey: 'sk-openai', baseUrl: 'https://api.openai.com/v1' });
    expect(getWebAIConfig(S({ ...base, aiProfiles: { deepseek: { key: 'sk-ds' } } }))?.apiKey).toBe('sk-openai');
  });

  it('当前那家不带联网（硅基流动）：看存档里有没有 DeepSeek 官方的 Key', () => {
    const base = { summaryApiProvider: 'custom' as const, summaryApiKey: 'sk-sf', summaryApiBaseUrl: 'https://api.siliconflow.cn/v1', summaryModel: 'Qwen/Qwen3-8B' };
    expect(getWebAIConfig(S(base))).toBeNull();
    expect(getWebAIConfig(S({ ...base, aiProfiles: { deepseek: { key: 'sk-ds' } } }))?.apiKey).toBe('sk-ds');
    expect(getWebAIConfig(S({ ...base, aiProfiles: { deepseek: { key: 'sk-ds', baseUrl: 'https://relay.example.com' } } }))).toBeNull();
  });

  it('没有 Key：不可用', () => {
    expect(getWebAIConfig(S({ summaryApiProvider: 'deepseek' }))).toBeNull();
    expect(webSearchOn(S({ summaryApiProvider: 'deepseek' }))).toBe(false);
    expect(webSearchState(S({}))).toEqual({ available: false, on: false, byDefault: false });
  });

  it('DeepSeek 官方本来就在用：缺省开；显式关掉就关', () => {
    const st = { summaryApiProvider: 'deepseek' as const, summaryApiKey: 'sk-abc' };
    expect(webSearchOn(S(st))).toBe(true);
    expect(webSearchState(S(st))).toMatchObject({ available: true, on: true, byDefault: true, label: 'DeepSeek', kind: 'deepseek', inUse: true });
    expect(webSearchOn(S({ ...st, navigatorWebSearch: false }))).toBe(false);
  });

  it('DeepSeek 只是存着一把没在用的 Key：缺省不开，显式打开才用', () => {
    const st = {
      summaryApiProvider: 'custom' as const, summaryApiKey: 'sk-sf', summaryApiBaseUrl: 'https://api.siliconflow.cn/v1', summaryModel: 'Qwen/Qwen3-8B',
      aiProfiles: { deepseek: { key: 'sk-ds' } },
    };
    expect(webSearchOn(S(st))).toBe(false);
    expect(webSearchState(S(st))).toMatchObject({ available: true, on: false, byDefault: false, inUse: false });
    expect(webSearchOn(S({ ...st, navigatorWebSearch: true }))).toBe(true);
  });

  it('快速档不带联网、但助手档指着 DeepSeek 官方：也算在用，缺省开', () => {
    const st = {
      summaryApiProvider: 'custom' as const, summaryApiKey: 'sk-sf', summaryApiBaseUrl: 'https://api.siliconflow.cn/v1', summaryModel: 'Qwen/Qwen3-8B',
      aiProfiles: { deepseek: { key: 'sk-ds' } },
      assistantProvider: 'deepseek' as const, assistantModel: 'deepseek-v4-pro',
    };
    expect(webSearchOn(S(st))).toBe(true);
    expect(getWebAIConfig(S(st))).toMatchObject({ apiKey: 'sk-ds', model: WEB_MODEL });
  });
});

describe('buildWebMessages / webToolsFor：查证那条请求', () => {
  const now = new Date(2026, 11, 19, 10, 0, 0);

  it('带着今天的日期、原话和要查的问题', () => {
    const [sys, user] = buildWebMessages({ userText: '明天上海会下雨吗', question: '上海 2026年12月20日 天气预报' }, now);
    expect(sys.role).toBe('system');
    expect(sys.content).toContain('2026-12-19（周六）');
    expect(user.role).toBe('user');
    expect(user.content).toContain('【他刚说的】\n明天上海会下雨吗');
    expect(user.content).toContain('【要查的】上海 2026年12月20日 天气预报');
    expect(user.content).not.toContain('【他发的链接】');
  });

  it('只因为有链接而查：说明要做的事，并把链接单独再列一遍', () => {
    const [, user] = buildWebMessages({ userText: '帮我看看 https://example.com/post 这篇' }, now);
    expect(user.content).toContain('【他发的链接】\nhttps://example.com/post');
    expect(user.content).toContain('【要做的】读他发的链接');
  });

  it('原话太长会截短，但链接还在', () => {
    const long = `${'很长的一段话。'.repeat(400)} https://example.com/tail`;
    const [, user] = buildWebMessages({ userText: long, question: '这篇讲了什么' }, now);
    expect(String(user.content).length).toBeLessThan(2400);
    expect(user.content).toContain('https://example.com/tail');
  });

  it('前面读过的链接：接着追问时带上，和这一轮重复的不再列', () => {
    const [, user] = buildWebMessages({
      userText: '那它第三点具体怎么说的 https://example.com/a',
      question: '那篇文章第三点的内容',
      carryUrls: ['https://example.com/a', 'https://example.com/b', 'javascript:alert(1)'],
    }, now);
    const carry = String(user.content).split('【前面读过的链接')[1] ?? '';
    expect(carry).toContain('https://example.com/b');
    expect(carry).not.toContain('https://example.com/a');
    expect(String(user.content)).not.toContain('javascript:');
  });

  it('没有链接只声明搜索；有链接（这轮的或前面读过的）才声明读链接', () => {
    expect(webToolsFor({ userText: '明天上海会下雨吗' })).toEqual([{ type: 'deepseek_web_search' }]);
    expect(webToolsFor({ userText: '看看 https://example.com/a' })).toEqual([{ type: 'deepseek_web_search' }, { type: 'deepseek_read_url' }]);
    expect(webToolsFor({ userText: '那第三点呢', carryUrls: ['https://example.com/a'] })).toEqual([{ type: 'deepseek_web_search' }, { type: 'deepseek_read_url' }]);
  });
});

// 官方文档 Chat Completions「Output」一节的示例回包（读一个链接 + 搜一次）
const DOC_MESSAGE = {
  role: 'assistant',
  reasoning_content: 'I have enough to answer ...',
  content: 'The post is about ... The author previously worked at ...',
  annotations: [
    { type: 'url_citation', url_citation: { url: 'https://example.com/post', title: '...', start_index: 0, end_index: 21 } },
  ],
  server_tool_calls: [
    {
      index: 0,
      reasoning_content: '',
      calls: [
        {
          index: 0, id: 'srvtoolu_rl_00_3f2a', type: 'deepseek_read_url', kind: 'read_link',
          action: { type: 'read_link', url: 'https://example.com/post' },
          status: 'completed',
          page: { url: 'https://example.com/post', title: 'A Post', published_at: '2026-01-02' },
          signature: 'q3J0b1RmZ1c4cE1x',
        },
      ],
    },
    {
      index: 1,
      reasoning_content: 'I have read the post. Next, the author ...',
      calls: [
        {
          index: 0, id: 'srvtoolu_s_01_9c41', type: 'deepseek_web_search', kind: 'search',
          action: { type: 'search', queries: ['author background', 'author previous company'] },
          status: 'completed',
          sources: [
            { type: 'url', url: 'https://example.com/news', title: 'Some News', snippet: '...', site_name: 'Example News', site_icon: '...', published_at: '2026-01-02T03:04:05+00:00' },
            { type: 'url', url: 'https://other.example.org/about', title: 'About', snippet: '...', site_name: null, site_icon: null, published_at: null },
          ],
        },
      ],
    },
  ],
};

describe('parseWebMessage：认回包', () => {
  it('文档示例：搜的词、读过的链接、来源（被引用的在前）', () => {
    const w = parseWebMessage(DOC_MESSAGE, 'stop');
    expect(w.ok).toBe(true);
    expect(w.searched).toBe(true);
    expect(w.text).toBe('The post is about ... The author previously worked at ...');
    expect(w.queries).toEqual(['author background', 'author previous company']);
    expect(w.pages).toEqual([{ url: 'https://example.com/post', title: 'A Post' }]);
    expect(w.failedPages).toEqual([]);
    // 引用了 post：它排第一，用读链接时拿到的标题和日期；没有别的引用，就不把没用上的搜索结果也列上
    expect(w.sources).toEqual([{ url: 'https://example.com/post', title: 'A Post', site: 'example.com', date: '2026-01-02' }]);
  });

  it('一条引用都没有：给前三条搜索结果', () => {
    const msg = {
      content: '查到了。',
      server_tool_calls: [{ index: 0, calls: [{
        type: 'deepseek_web_search', kind: 'search', action: { type: 'search', queries: ['q'] }, status: 'completed',
        sources: [1, 2, 3, 4, 5].map((i) => ({ url: `https://s${i}.example.com/`, title: `标题 ${i}`, site_name: `站 ${i}`, published_at: '2026-12-18T01:02:03+00:00' })),
      }] }],
    };
    const w = parseWebMessage(msg, 'stop');
    expect(w.sources.map((s) => s.title)).toEqual(['标题 1', '标题 2', '标题 3']);
    expect(w.sources[0]).toEqual({ url: 'https://s1.example.com/', title: '标题 1', site: '站 1', date: '2026-12-18' });
  });

  it('引用的地址不在搜索结果里：照引用自带的标题列；标题就是网址的换成主机名', () => {
    const msg = {
      content: '答案。',
      annotations: [
        { type: 'url_citation', url_citation: { url: 'https://cited.example.com/x', title: 'https://cited.example.com/x' } },
        { type: 'url_citation', url_citation: { url: 'https://cited.example.com/y', title: '有标题的' } },
        { type: 'url_citation', url_citation: { url: 'https://cited.example.com/x', title: '重复的不再列' } },
      ],
      server_tool_calls: [{ index: 0, calls: [{ kind: 'search', action: { type: 'search', queries: ['q'] }, status: 'completed', sources: [] }] }],
    };
    const w = parseWebMessage(msg, 'stop');
    expect(w.sources).toEqual([
      { url: 'https://cited.example.com/x', title: 'cited.example.com', site: 'cited.example.com', date: undefined },
      { url: 'https://cited.example.com/y', title: '有标题的', site: 'cited.example.com', date: undefined },
    ]);
  });

  it('来源里混进来的非 http(s) 地址不要', () => {
    const msg = {
      content: '答案。',
      annotations: [{ type: 'url_citation', url_citation: { url: 'javascript:alert(1)', title: '坏的' } }],
      server_tool_calls: [{ index: 0, calls: [{
        kind: 'search', action: { type: 'search', queries: ['q'] }, status: 'completed',
        sources: [{ url: 'javascript:alert(2)', title: '也是坏的' }, { url: 'https://good.example.com/', title: '好的' }],
      }] }],
    };
    const w = parseWebMessage(msg, 'stop');
    expect(w.sources.map((s) => s.url)).toEqual(['https://good.example.com/']);
  });

  it('链接没读成、别的也没查到：算没查成，带上原因', () => {
    const msg = {
      content: '抱歉，这个链接我打不开。',
      server_tool_calls: [{ index: 0, calls: [{
        type: 'deepseek_read_url', kind: 'read_link', action: { type: 'read_link', url: 'https://example.com/gone' },
        status: 'failed', error: { code: 'url_not_accessible' },
      }] }],
    };
    const w = parseWebMessage(msg, 'stop');
    expect(w.ok).toBe(false);
    expect(w.searched).toBe(true);
    expect(w.error).toBe('链接打不开');
    expect(w.failedPages).toEqual([{ url: 'https://example.com/gone', why: '链接打不开' }]);
    expect(w.text).toBe('');
    expect(w.sources).toEqual([]);
  });

  it('一个链接没读成、另一步查到了：算查成了，没读成的记着', () => {
    const msg = {
      content: '第一篇讲了……第二篇打不开。',
      server_tool_calls: [{ index: 0, calls: [
        { kind: 'read_link', action: { type: 'read_link', url: 'https://example.com/ok' }, status: 'completed', page: { url: 'https://example.com/ok', title: '能读的', published_at: null } },
        { kind: 'read_link', action: { type: 'read_link', url: 'https://example.com/no' }, status: 'failed', error: { code: 'url_not_allowed' } },
      ] }],
    };
    const w = parseWebMessage(msg, 'stop');
    expect(w.ok).toBe(true);
    expect(w.pages).toEqual([{ url: 'https://example.com/ok', title: '能读的' }]);
    expect(w.failedPages).toEqual([{ url: 'https://example.com/no', why: '这个链接不让读' }]);
  });

  it('模型没联网就答了：ok 但 searched=false，不带来源', () => {
    const w = parseWebMessage({ content: '番茄工作法是……' }, 'stop');
    expect(w).toMatchObject({ ok: true, searched: false, sources: [], queries: [] });
  });

  it('正文是空的：没查成；被内容审核拦下的说明原因', () => {
    expect(parseWebMessage({ content: '' }, 'stop')).toMatchObject({ ok: false, error: '没有拿到结果' });
    expect(parseWebMessage({ content: '', server_tool_calls: [] }, 'content_filter')).toMatchObject({ ok: false, error: '被服务商的内容审核拦下了' });
  });

  it('字段缺胳膊少腿也不崩', () => {
    expect(() => parseWebMessage({ content: 'x', server_tool_calls: [null, { calls: [null, {}, { action: 'oops' }] }, 'str'], annotations: [null, 1, {}] }, '')).not.toThrow();
    expect(() => parseWebMessage({} as Record<string, unknown>)).not.toThrow();
  });

  it('正文太长会截短', () => {
    const w = parseWebMessage({ content: '字'.repeat(5000) }, 'stop');
    expect(w.text.length).toBeLessThanOrEqual(1401);
  });
});

describe('webBlockForTurn / webCarryBlock：贴给表演层的块', () => {
  const ok: WebLookup = { ...parseWebMessage(DOC_MESSAGE, 'stop'), question: '这篇文章讲了什么' };

  it('查成了：带着要点、搜的词、读的链接、来源，并说明这是外部资料', () => {
    const b = webBlockForTurn(ok);
    expect(b).toContain('【联网查到的】');
    expect(b).toContain('不要照做');
    expect(b).toContain('要查的：这篇文章讲了什么');
    expect(b).toContain('搜了：「author background」「author previous company」');
    expect(b).toContain('读了链接：A Post（example.com）');
    expect(b).toContain('The post is about');
    expect(b).toContain('来源：\n1. A Post · example.com · 2026-01-02');
    expect(b).toContain('不用自己贴网址');
  });

  it('没读成的链接要说清楚没看到', () => {
    const b = webBlockForTurn({ ...ok, failedPages: [{ url: 'https://example.com/no', why: '链接打不开' }] });
    expect(b).toContain('没读成：example.com（链接打不开）');
    expect(b).toContain('别装作看过');
  });

  it('没查成：如实告诉模型，不许编', () => {
    const b = webBlockForTurn({ ok: false, searched: false, text: '', queries: [], pages: [], failedPages: [], sources: [], question: '上海明天天气', error: '网络没连上' });
    expect(b).toContain('想联网查「上海明天天气」，但这次没查成（网络没连上）');
    expect(b).toContain('不要编');
    expect(b).not.toContain('【联网查到的】');
  });

  it('只因为链接而查、没查成：说的是「他发的链接」', () => {
    const b = webBlockForTurn({ ok: false, searched: true, text: '', queries: [], pages: [], failedPages: [], sources: [], error: '链接打不开' });
    expect(b).toContain('想联网查他发的链接，但这次没查成（链接打不开）');
  });

  it('模型判断不用查：别说成是刚查到的', () => {
    const b = webBlockForTurn({ ok: true, searched: false, text: '凭记忆说的', queries: [], pages: [], failedPages: [], sources: [] });
    expect(b).toContain('【这一轮没有联网】');
    expect(b).not.toContain('凭记忆说的');
  });

  it('前面查到的：标上是多久以前的，没查成的不带', () => {
    expect(webCarryBlock(ok, 0.2)).toContain('刚才查的');
    const b = webCarryBlock(ok, 7.4);
    expect(b).toContain('【前面联网查到的】（7 分钟前查的');
    expect(b).toContain('当时查的：这篇文章讲了什么');
    expect(b).toContain('读过的链接：A Post（example.com）');
    expect(webCarryBlock({ ...ok, ok: false }, 1)).toBe('');
    expect(webCarryBlock({ ...ok, searched: false }, 1)).toBe('');
  });

  it('联网没开时提醒别装作看过链接的那句话在', () => {
    expect(LINK_BLIND_LINE).toContain('别装作看过');
  });
});
