import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '@/types';

// 只替换真正发请求的两个函数；连接解析（getAIConfig 等）照用真的
vi.mock('@/utils/aiClient', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/utils/aiClient')>();
  return { ...real, chatCompleteMessage: vi.fn(), postJsonRaw: vi.fn() };
});

import { chatCompleteMessage, HttpStatusError, postJsonRaw } from '@/utils/aiClient';
import { _resetQuirksForTest, quirksFor } from '@/utils/aiQuirks';
import { MODERATION_HINT } from '@/utils/aiProviders';
import {
  _resetWebMissesForTest, geminiNativeBase, KIMI_WEB_MODEL, parseAnthropicWeb, parseGeminiWeb, parseQwenWeb, parseResponsesWeb,
  parseWebMessage, pickWebRoute, RELAY_MISS_LIMIT, webLookup, webRouteOf, webSearchDesc, webSearchOn, webSearchState,
} from '@/utils/navigatorWeb';

const S = (patch: Partial<Settings>): Settings => patch as Settings;
const chatMock = vi.mocked(chatCompleteMessage);
const rawMock = vi.mocked(postJsonRaw);

const custom = (baseUrl: string, model: string, protocol: 'openai' | 'anthropic' = 'openai'): Settings => S({
  summaryApiProvider: 'custom', summaryApiKey: 'sk-x', summaryApiBaseUrl: baseUrl, summaryModel: model, customProviderProtocol: protocol,
});

beforeEach(() => {
  _resetQuirksForTest();
  _resetWebMissesForTest();
  chatMock.mockReset();
  rawMock.mockReset();
  // 查不成时开发环境会 console.warn 一下：测试里不看它
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('webRouteOf：一份连接走哪一路', () => {
  const route = (baseUrl: string, model = 'm', protocol: 'openai' | 'anthropic' = 'openai') =>
    webRouteOf({ apiKey: 'k', baseUrl, model, provider: 'custom', protocol });

  it('设置里接好的各家', () => {
    expect(route('https://api.deepseek.com/v1', 'deepseek-v4-pro')).toMatchObject({ kind: 'deepseek', relay: false, cfg: { model: 'deepseek-flash', baseUrl: 'https://api.deepseek.com' } });
    expect(route('https://api.openai.com/v1')).toMatchObject({ kind: 'responses', label: 'OpenAI', relay: false });
    expect(route('https://api.moonshot.cn/v1', 'kimi-k2.6')).toMatchObject({ kind: 'responses', label: 'Kimi', cfg: { model: KIMI_WEB_MODEL } });
    expect(route('https://api.moonshot.cn/v1', 'kimi-k3.1-pro')?.cfg.model).toBe('kimi-k3.1-pro');
    expect(route('https://api.minimaxi.com/v1')).toMatchObject({ kind: 'responses', label: 'MiniMax' });
    expect(route('https://dashscope.aliyuncs.com/compatible-mode/v1')).toMatchObject({ kind: 'qwen' });
    expect(route('https://ws-1.cn-beijing.maas.aliyuncs.com/compatible-mode/v1')).toMatchObject({ kind: 'qwen' });
    expect(route('https://generativelanguage.googleapis.com/v1beta/openai')).toMatchObject({ kind: 'gemini' });
    expect(route('https://open.bigmodel.cn/api/paas/v4')).toMatchObject({ kind: 'zhipu' });
    expect(route('https://ark.cn-beijing.volces.com/api/v3')).toMatchObject({ kind: 'ark' });
    expect(route('https://openrouter.ai/api/v1')).toMatchObject({ kind: 'openrouter' });
    expect(route('https://api.anthropic.com', 'claude-x', 'anthropic')).toMatchObject({ kind: 'anthropic', label: 'Claude', relay: false });
    expect(route('https://api.minimaxi.com/anthropic', 'MiniMax-M3', 'anthropic')).toMatchObject({ kind: 'anthropic', label: 'MiniMax', relay: false });
  });

  it('DeepSeek 的 /anthropic 兼容口也走它自己的联网工具', () => {
    expect(route('https://api.deepseek.com/anthropic', 'deepseek-flash', 'anthropic')).toMatchObject({ kind: 'deepseek', cfg: { protocol: 'openai' } });
  });

  it('硅基流动不带联网；认不出的地址按中转站', () => {
    expect(route('https://api.siliconflow.cn/v1')).toBeNull();
    expect(route('https://relay.example.com/v1')).toMatchObject({ kind: 'relay', relay: true });
    expect(route('https://relay.example.com', 'claude-x', 'anthropic')).toMatchObject({ kind: 'anthropic', relay: true, label: '中转站' });
  });

  it('没配好的不算', () => {
    expect(webRouteOf(null)).toBeNull();
    expect(webRouteOf({ apiKey: '', baseUrl: 'https://api.openai.com/v1', model: 'x' })).toBeNull();
  });

  it('Gemini 原生地址：去掉 /openai', () => {
    expect(geminiNativeBase('https://generativelanguage.googleapis.com/v1beta/openai')).toBe('https://generativelanguage.googleapis.com/v1beta');
    expect(geminiNativeBase('https://generativelanguage.googleapis.com/v1beta/openai/')).toBe('https://generativelanguage.googleapis.com/v1beta');
    expect(geminiNativeBase('https://generativelanguage.googleapis.com')).toBe('https://generativelanguage.googleapis.com/v1beta');
  });
});

describe('pickWebRoute / webSearchState：开没开、走哪家', () => {
  it('在用的服务商自带联网：缺省开', () => {
    for (const st of [
      S({ summaryApiProvider: 'openai', summaryApiKey: 'k' }),
      S({ summaryApiProvider: 'kimi', summaryApiKey: 'k' }),
      S({ summaryApiProvider: 'qwen', summaryApiKey: 'k' }),
      S({ summaryApiProvider: 'gemini', summaryApiKey: 'k' }),
      S({ summaryApiProvider: 'minimax', summaryApiKey: 'k' }),
      custom('https://open.bigmodel.cn/api/paas/v4', 'glm-5.2'),
      custom('https://ark.cn-beijing.volces.com/api/v3', 'doubao-seed-2-2-turbo-261215'),
      custom('https://openrouter.ai/api/v1', 'openai/gpt-5.2'),
      custom('https://api.anthropic.com', 'claude-x', 'anthropic'),
    ]) {
      expect(webSearchOn(st)).toBe(true);
      expect(webSearchState(st)).toMatchObject({ available: true, on: true, byDefault: true, relay: false, inUse: true });
    }
  });

  it('中转站：能打开，缺省不开', () => {
    const st = custom('https://relay.example.com/v1', 'gpt-x');
    expect(webSearchState(st)).toMatchObject({ available: true, on: false, byDefault: false, relay: true, inUse: true });
    expect(webSearchOn({ ...st, navigatorWebSearch: true })).toBe(true);
  });

  it('快速档是中转站、助手档是自带联网的那家：先用自带的', () => {
    const st = S({ ...custom('https://relay.example.com/v1', 'gpt-x'), aiProfiles: { openai: { key: 'sk-o' } }, assistantProvider: 'openai', assistantModel: 'gpt-6-luna' });
    expect(pickWebRoute(st)).toMatchObject({ inUse: true, route: { kind: 'responses', cfg: { apiKey: 'sk-o', model: 'gpt-6-luna' } } });
  });

  it('这一路撞过错：这次运行里跳过，设置页说明停用了', async () => {
    const st = S({ summaryApiProvider: 'openai', summaryApiKey: 'k' });
    rawMock.mockRejectedValueOnce(new HttpStatusError('HTTP 400: tools not supported', 400));
    const w = await webLookup(st, { userText: '今天的新闻', question: '今天的新闻' });
    expect(w).toMatchObject({ ok: false, searched: false, via: 'OpenAI' });
    expect(w.quiet).toBeUndefined();
    expect(webSearchOn(st)).toBe(false);
    expect(webSearchState(st)).toEqual({ available: false, on: false, byDefault: false, blocked: 'OpenAI' });
    expect(webSearchDesc(webSearchState(st))).toContain('OpenAI这次没接住联网');
  });

  it('设置页的说明：各种情况', () => {
    expect(webSearchDesc({ available: false, on: false, byDefault: false })).toContain('不自带联网搜索');
    expect(webSearchDesc({ available: true, on: true, byDefault: true, label: 'DeepSeek', kind: 'deepseek', inUse: true })).toContain('搜索本身不收费');
    expect(webSearchDesc({ available: true, on: true, byDefault: true, label: '千问', kind: 'qwen', inUse: true })).toContain('不给来源链接');
    expect(webSearchDesc({ available: true, on: true, byDefault: true, label: '火山方舟', kind: 'ark', inUse: true })).toContain('控制台开通');
    expect(webSearchDesc({ available: true, on: false, byDefault: false, label: 'DeepSeek', kind: 'deepseek', inUse: false })).toContain('会发给 DeepSeek');
    expect(webSearchDesc({ available: true, on: false, byDefault: false, label: '中转站', kind: 'relay', relay: true, inUse: true })).toContain('自动停用');
  });
});

describe('各家回包 → 查证结果', () => {
  it('Responses（OpenAI / Kimi / MiniMax）：搜的词、打开的页、引用排前', () => {
    const w = parseResponsesWeb({
      status: 'completed',
      output: [
        { type: 'web_search_call', status: 'completed', action: { type: 'search', query: '上海 天气', sources: [{ type: 'url', url: 'https://a.example.com/1' }, { type: 'url', url: 'https://b.example.com/2', title: 'B 站' }] } },
        { type: 'web_search_call', status: 'completed', action: { type: 'open_page', url: 'https://c.example.com/page' } },
        { type: 'reasoning', summary: [] },
        { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: '明天有雨。', annotations: [{ type: 'url_citation', url: 'https://b.example.com/2', title: 'B 站', start_index: 0, end_index: 4 }] }] },
      ],
    });
    expect(w).toMatchObject({ ok: true, searched: true, text: '明天有雨。', queries: ['上海 天气'] });
    expect(w.pages).toEqual([{ url: 'https://c.example.com/page', title: 'c.example.com' }]);
    expect(w.sources.map((s) => s.url)).toEqual(['https://b.example.com/2', 'https://c.example.com/page']);
  });

  it('Responses：搜索结果只有网址（OpenAI 的 sources 不带标题）、引用带标题 → 用引用的标题', () => {
    const w = parseResponsesWeb({ output: [
      { type: 'web_search_call', status: 'completed', action: { type: 'search', query: 'q', sources: [{ type: 'url', url: 'https://w.example.com/sh' }] } },
      { type: 'message', content: [{ type: 'output_text', text: '有雨。', annotations: [{ type: 'url_citation', url: 'https://w.example.com/sh', title: '上海天气预报' }] }] },
    ] });
    expect(w.sources).toEqual([{ url: 'https://w.example.com/sh', title: '上海天气预报', site: 'w.example.com', date: undefined }]);
  });

  it('Responses：搜索全失败 / 没正文 / 被截断', () => {
    expect(parseResponsesWeb({ output: [{ type: 'web_search_call', status: 'failed', action: { type: 'search', query: 'q' } }, { type: 'message', content: [{ type: 'output_text', text: '凭印象说……' }] }] }))
      .toMatchObject({ ok: false, searched: true, error: '联网服务暂时不可用' });
    expect(parseResponsesWeb({ output: [] })).toMatchObject({ ok: false, error: '没有拿到结果' });
    expect(parseResponsesWeb({ status: 'incomplete', incomplete_details: { reason: 'content_filter' }, output: [] })).toMatchObject({ ok: false, error: '被服务商的内容审核拦下了' });
    expect(parseResponsesWeb({ output: [{ type: 'message', content: [{ type: 'output_text', text: '没搜就答了' }] }] })).toMatchObject({ ok: true, searched: false });
  });

  it('Gemini：groundingMetadata 的来源（跳转链接 + 域名当标题）、引用顺序、读链接的状态', () => {
    const w = parseGeminiWeb({
      candidates: [{
        finishReason: 'STOP',
        content: { parts: [{ text: '想一想', thought: true }, { text: '结论：' }, { text: '涨了 3%。' }] },
        groundingMetadata: {
          webSearchQueries: ['某股 今天 涨跌'],
          groundingChunks: [
            { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AAA', title: 'news.example.com' } },
            { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/BBB', title: 'finance.example.org' } },
          ],
          groundingSupports: [{ groundingChunkIndices: [1] }, { groundingChunkIndices: [1, 0] }],
        },
        urlContextMetadata: { urlMetadata: [
          { retrievedUrl: 'https://ok.example.com/a', urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_SUCCESS' },
          { retrievedUrl: 'https://bad.example.com/b', urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_ERROR' },
        ] },
      }],
    });
    expect(w).toMatchObject({ ok: true, searched: true, text: '结论：涨了 3%。', queries: ['某股 今天 涨跌'] });
    expect(w.sources.map((s) => s.title)).toEqual(['finance.example.org', 'news.example.com', 'ok.example.com']);
    expect(w.sources[0].site).toBe('finance.example.org');
    expect(w.failedPages).toEqual([{ url: 'https://bad.example.com/b', why: '链接打不开' }]);
  });

  it('Gemini：被安全拦下 / 没联网就答', () => {
    expect(parseGeminiWeb({ promptFeedback: { blockReason: 'SAFETY' } })).toMatchObject({ ok: false, error: '被服务商的内容审核拦下了' });
    expect(parseGeminiWeb({ candidates: [{ content: { parts: [{ text: '常识。' }] }, finishReason: 'STOP' }] })).toMatchObject({ ok: true, searched: false });
  });

  it('Anthropic Messages：server_tool_use / web_search_tool_result / citations', () => {
    const w = parseAnthropicWeb({
      stop_reason: 'end_turn',
      content: [
        { type: 'text', text: '我查一下。' },
        { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: '东京 樱花 2027 开花' } },
        { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [
          { type: 'web_search_result', url: 'https://jma.example.jp/sakura', title: '开花预测', page_age: '2026-12-01' },
          { type: 'web_search_result', url: 'https://blog.example.com/x', title: '某博客' },
        ] },
        { type: 'text', text: '预计三月下旬。', citations: [{ type: 'web_search_result_location', url: 'https://jma.example.jp/sakura', title: '开花预测', cited_text: '…' }] },
      ],
    });
    expect(w).toMatchObject({ ok: true, searched: true, text: '我查一下。预计三月下旬。', queries: ['东京 樱花 2027 开花'] });
    expect(w.sources).toEqual([{ url: 'https://jma.example.jp/sakura', title: '开花预测', site: 'jma.example.jp', date: '2026-12-01' }]);
  });

  it('Anthropic：搜索报错就算没查成', () => {
    const w = parseAnthropicWeb({ content: [
      { type: 'server_tool_use', name: 'web_search', input: { query: 'q' } },
      { type: 'web_search_tool_result', content: { type: 'web_search_tool_result_error', error_code: 'max_uses_exceeded' } },
      { type: 'text', text: '凭印象……' },
    ] });
    expect(w).toMatchObject({ ok: false, searched: true, error: '搜索次数用完了' });
  });

  it('智谱：来源在顶层 web_search[]', () => {
    const w = parseWebMessage({ content: '查到了。' }, 'stop', { web_search: [
      { title: '新闻一', link: 'https://n1.example.cn/a', media: '某报', publish_date: '2026-12-19' },
      { title: '新闻二', link: 'javascript:alert(1)' },
    ] });
    expect(w).toMatchObject({ ok: true, searched: true });
    expect(w.sources).toEqual([{ url: 'https://n1.example.cn/a', title: '新闻一', site: '某报', date: '2026-12-19' }]);
  });

  it('经中转站的 Perplexity 一族：顶层 citations / search_results', () => {
    const w = parseWebMessage({ content: '答案。' }, 'stop', { citations: ['https://p.example.com/1'], search_results: [{ title: 'P1', url: 'https://p.example.com/1', date: '2026-12-01' }] });
    expect(w).toMatchObject({ ok: true, searched: true });
    expect(w.sources[0]).toMatchObject({ url: 'https://p.example.com/1', title: 'P1' });
  });

  it('千问兼容模式：不给来源；用量里说搜了 0 次就当没搜，没写就当强制搜过', () => {
    expect(parseQwenWeb({ content: '今天北京晴。' }, 'stop', {})).toMatchObject({ ok: true, searched: true, sources: [] });
    expect(parseQwenWeb({ content: '今天北京晴。' }, 'stop', { usage: { x_tools: { search: { count: 0 } } } })).toMatchObject({ ok: true, searched: false });
    expect(parseQwenWeb({ content: '今天北京晴。' }, 'stop', { usage: { x_tools: { search: { count: 2 } } } })).toMatchObject({ searched: true });
  });
});

describe('webLookup：各家怎么发', () => {
  const ask = { userText: '明天上海会下雨吗', question: '上海 明天 天气' };
  const chatOk = (message: Record<string, unknown>, data: Record<string, unknown> = {}) =>
    chatMock.mockResolvedValueOnce({ message, finish: 'stop', data });

  it('DeepSeek：Chat Completions + 自家工具、关思考', async () => {
    chatOk({ content: '会下。', annotations: [{ type: 'url_citation', url_citation: { url: 'https://w.example.com/', title: '天气' } }] });
    const w = await webLookup(S({ summaryApiProvider: 'deepseek', summaryApiKey: 'k' }), ask);
    expect(w).toMatchObject({ ok: true, searched: true, via: 'DeepSeek', question: '上海 明天 天气' });
    const [cfg, , opts] = chatMock.mock.calls[0];
    expect(cfg).toMatchObject({ baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash' });
    expect(opts?.extraBody).toEqual({ tools: [{ type: 'deepseek_web_search' }], thinking: { type: 'disabled' } });
    expect(opts?.noThinkingAllowance).toBe(true);
  });

  it('千问 / 智谱 / 方舟 / OpenRouter：各自打开联网的字段', async () => {
    const cases: Array<[Settings, Record<string, unknown>]> = [
      [S({ summaryApiProvider: 'qwen', summaryApiKey: 'k' }), { enable_search: true, search_options: { forced_search: true }, include_tool_usage: true }],
      [custom('https://open.bigmodel.cn/api/paas/v4', 'glm-5.2'), { tools: [{ type: 'web_search', web_search: { enable: true, search_engine: 'search_std', search_result: true } }] }],
      [custom('https://ark.cn-beijing.volces.com/api/v3', 'doubao-seed-2-2-turbo-261215'), { web_search_options: {} }],
      [custom('https://openrouter.ai/api/v1', 'openai/gpt-5.2'), { tools: [{ type: 'openrouter:web_search' }] }],
    ];
    for (const [st, body] of cases) {
      chatMock.mockReset();
      chatOk({ content: '会下。', annotations: [{ type: 'url_citation', url_citation: { url: 'https://w.example.com/' } }] });
      const w = await webLookup(st, ask);
      expect(w.ok).toBe(true);
      expect(chatMock.mock.calls[0][2]?.extraBody).toEqual(body);
      expect(chatMock.mock.calls[0][2]?.noThinkingAllowance).toBeUndefined();
    }
  });

  it('OpenAI：Responses，带来源全集、推理模型压到 low、不留底', async () => {
    rawMock.mockResolvedValueOnce({ output: [{ type: 'message', content: [{ type: 'output_text', text: '会。', annotations: [{ type: 'url_citation', url: 'https://w.example.com/' }] }] }] });
    const w = await webLookup(S({ summaryApiProvider: 'openai', summaryApiKey: 'k', summaryModel: 'gpt-6-luna' }), ask);
    expect(w).toMatchObject({ ok: true, via: 'OpenAI' });
    const [, url, headers, body] = rawMock.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(headers).toMatchObject({ Authorization: 'Bearer k' });
    expect(body).toMatchObject({ model: 'gpt-6-luna', tools: [{ type: 'web_search' }], include: ['web_search_call.action.sources'], reasoning: { effort: 'low' }, store: false });
    expect(String(body.instructions)).toContain('联网查证助手');
    expect(String(body.input)).toContain('【要查的】上海 明天 天气');
  });

  it('Kimi：Responses，换成支持联网的型号；MiniMax 不发 include', async () => {
    rawMock.mockResolvedValue({ output: [] });
    await webLookup(S({ summaryApiProvider: 'kimi', summaryApiKey: 'k', summaryModel: 'kimi-k2.6' }), ask);
    expect(rawMock.mock.calls[0][1]).toBe('https://api.moonshot.cn/v1/responses');
    expect(rawMock.mock.calls[0][3]).toMatchObject({ model: 'kimi-k3', include: ['web_search_call.action.sources'] });
    expect(rawMock.mock.calls[0][3].reasoning).toBeUndefined();
    await webLookup(S({ summaryApiProvider: 'minimax', summaryApiKey: 'k' }), ask);
    expect(rawMock.mock.calls[1][1]).toBe('https://api.minimaxi.com/v1/responses');
    expect(rawMock.mock.calls[1][3].include).toBeUndefined();
  });

  it('Gemini：原生 generateContent，有链接才加 url_context', async () => {
    rawMock.mockResolvedValue({ candidates: [] });
    const st = S({ summaryApiProvider: 'gemini', summaryApiKey: 'gk', summaryModel: 'models/gemini-3.5-flash-lite' });
    await webLookup(st, ask);
    const [, url, headers, body] = rawMock.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
    expect(headers).toMatchObject({ 'x-goog-api-key': 'gk' });
    expect(body.tools).toEqual([{ google_search: {} }]);
    await webLookup(st, { userText: '看看 https://example.com/a' });
    expect(rawMock.mock.calls[1][3].tools).toEqual([{ google_search: {} }, { url_context: {} }]);
  });

  it('Claude：Messages + web_search_20250305；pause_turn 接着发一次', async () => {
    rawMock
      .mockResolvedValueOnce({ stop_reason: 'pause_turn', content: [{ type: 'server_tool_use', name: 'web_search', input: { query: 'q' } }] })
      .mockResolvedValueOnce({ stop_reason: 'end_turn', content: [
        { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://r.example.com/', title: 'R' }] },
        { type: 'text', text: '查到了。' },
      ] });
    const w = await webLookup(custom('https://api.anthropic.com', 'claude-x', 'anthropic'), ask);
    expect(w).toMatchObject({ ok: true, searched: true, text: '查到了。', via: 'Claude' });
    expect(rawMock).toHaveBeenCalledTimes(2);
    const [, url, headers, body] = rawMock.mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(headers).toMatchObject({ 'x-api-key': 'sk-x', 'anthropic-dangerous-direct-browser-access': 'true' });
    expect(body).toMatchObject({ model: 'claude-x', tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }] });
    expect(body.temperature).toBeUndefined();
    const second = rawMock.mock.calls[1][3].messages as Array<{ role: string }>;
    expect(second.map((m) => m.role)).toEqual(['user', 'assistant']);
  });

  it('自带联网的那家报 400：如实说没查成，这次运行里不再走它', async () => {
    chatMock.mockRejectedValueOnce(new HttpStatusError('请求格式有误（HTTP 400）: web_search_options not supported', 400));
    const st = custom('https://ark.cn-beijing.volces.com/api/v3', 'doubao-x');
    const w = await webLookup(st, ask);
    expect(w).toMatchObject({ ok: false, via: '火山方舟' });
    expect(w.error).toContain('HTTP 400');
    expect(quirksFor('https://ark.cn-beijing.volces.com/api/v3', 'doubao-x').web).toBe('none');
    expect(webSearchOn(st)).toBe(false);
  });

  it('限流 / 内容审核 / 网络：不算这一路不认联网', async () => {
    const st = S({ summaryApiProvider: 'openai', summaryApiKey: 'k' });
    rawMock.mockRejectedValueOnce(new HttpStatusError('HTTP 429', 429));
    await webLookup(st, ask);
    rawMock.mockRejectedValueOnce(new HttpStatusError(`${MODERATION_HINT}（HTTP 400）`, 400));
    await webLookup(st, ask);
    rawMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const w = await webLookup(st, ask);
    expect(w.error).toBe('网络没连上');
    expect(webSearchOn(st)).toBe(true);
  });

  it('调用方取消：照样抛出去', async () => {
    const ac = new AbortController();
    ac.abort();
    chatMock.mockRejectedValueOnce(new DOMException('aborted', 'AbortError'));
    await expect(webLookup(S({ summaryApiProvider: 'deepseek', summaryApiKey: 'k' }), ask, ac.signal)).rejects.toThrow();
  });
});

describe('webLookup：中转站加上联网也不报错', () => {
  const st = S({ ...custom('https://relay.example.com/v1', 'gpt-x'), navigatorWebSearch: true });
  const ask = { userText: '今天金价多少', question: '今天 金价' };

  it('带回了来源：照常当查到的用', async () => {
    chatMock.mockResolvedValueOnce({ message: { content: '每克约 X 元。', annotations: [{ type: 'url_citation', url_citation: { url: 'https://gold.example.com/' } }] }, finish: 'stop', data: {} });
    const w = await webLookup(st, ask);
    expect(w).toMatchObject({ ok: true, searched: true, via: '中转站' });
    expect(chatMock.mock.calls[0][2]?.extraBody).toEqual({ web_search_options: {} });
  });

  it('中转站不认（报错）：悄悄当这一轮没联网，并且这次运行里不再试', async () => {
    chatMock.mockRejectedValueOnce(new HttpStatusError('HTTP 400: unknown field web_search_options', 400));
    const w = await webLookup(st, ask);
    expect(w).toMatchObject({ ok: false, quiet: true });
    expect(w.error).toBeUndefined();
    expect(webSearchOn(st)).toBe(false);
  });

  it('中转站服务端出错（5xx）：这一轮悄悄跳过，但不拉黑', async () => {
    chatMock.mockRejectedValueOnce(new HttpStatusError('HTTP 502', 502));
    expect(await webLookup(st, ask)).toMatchObject({ quiet: true });
    expect(webSearchOn(st)).toBe(true);
  });

  it('没带回来源（多半是字段被丢了、模型凭记忆答）：悄悄跳过；接连几次就不再试', async () => {
    for (let i = 0; i < RELAY_MISS_LIMIT; i++) {
      expect(webSearchOn(st)).toBe(true);
      chatMock.mockResolvedValueOnce({ message: { content: '大概 X 元吧。' }, finish: 'stop', data: {} });
      expect(await webLookup(st, ask)).toMatchObject({ quiet: true, ok: false });
    }
    expect(webSearchOn(st)).toBe(false);
  });

  it('中间查成一次就重新计数', async () => {
    chatMock.mockResolvedValueOnce({ message: { content: '凭记忆' }, finish: 'stop', data: {} });
    await webLookup(st, ask);
    chatMock.mockResolvedValueOnce({ message: { content: '查到了', annotations: [{ type: 'url_citation', url_citation: { url: 'https://g.example.com/' } }] }, finish: 'stop', data: {} });
    await webLookup(st, ask);
    chatMock.mockResolvedValueOnce({ message: { content: '凭记忆' }, finish: 'stop', data: {} });
    await webLookup(st, ask);
    expect(webSearchOn(st)).toBe(true);
  });
});
