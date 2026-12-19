/**
 * 流式层：服务端在流里报错的那一帧（第 38 批 b）。
 * HTTP 已经回了 200，生成到一半出错——末帧顶层带 error、choices 为空，后面没有 [DONE]。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chatStream, type AIConfig } from '@/utils/aiClient';

const cfg: AIConfig = { apiKey: 'sk-test', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat', provider: 'deepseek' };

const frame = (obj: unknown) => `data: ${JSON.stringify(obj)}\n\n`;
const delta = (content: string, finish?: string) => frame({ choices: [{ index: 0, delta: { content }, finish_reason: finish ?? null }] });

/** 把几帧拼成一个 SSE 响应；帧发完就关连接 */
function sse(frames: string[]): Response {
  const enc = new TextEncoder();
  return new Response(new ReadableStream<Uint8Array>({
    start(c) { for (const f of frames) c.enqueue(enc.encode(f)); c.close(); },
  }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

async function collect(responses: Response[]): Promise<{ text: string; finish: string | null; calls: number; error: Error | null }> {
  let calls = 0;
  vi.stubGlobal('fetch', vi.fn(async () => {
    const r = responses[Math.min(calls, responses.length - 1)];
    calls++;
    return r;
  }));
  let text = '';
  let finish: string | null = null;
  let error: Error | null = null;
  try {
    for await (const d of chatStream(cfg, [{ role: 'user', content: '你好' }], { onFinishReason: (r) => { finish = r; }, timeoutMs: 5000 })) text += d;
  } catch (e) {
    error = e as Error;
  }
  return { text, finish, calls, error };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('chatStream：流里的报错帧', () => {
  it('正常收完：finish_reason 原样回传', async () => {
    const r = await collect([sse([delta('你好'), delta('呀。', 'stop'), 'data: [DONE]\n\n'])]);
    expect(r.error).toBeNull();
    expect(r.text).toBe('你好呀。');
    expect(r.finish).toBe('stop');
    expect(r.calls).toBe(1);
  });

  it('出过字之后报错：已有的字照给，以 finish_reason=error 收尾（不抛、不重发）', async () => {
    const r = await collect([sse([delta('今天'), delta('天气不错，'), frame({ error: { message: 'upstream overloaded', type: 'server_error' }, choices: [] })])]);
    expect(r.error).toBeNull();
    expect(r.text).toBe('今天天气不错，');
    expect(r.finish).toBe('error');
    expect(r.calls).toBe(1);
  });

  it('一个字没出就报错：当 5xx 隔一下再试一次，第二发成了就照常', async () => {
    const r = await collect([
      sse([frame({ error: { message: 'server busy' } })]),
      sse([delta('好的。', 'stop'), 'data: [DONE]\n\n']),
    ]);
    expect(r.error).toBeNull();
    expect(r.text).toBe('好的。');
    expect(r.finish).toBe('stop');
    expect(r.calls).toBe(2);
  });

  it('一个字没出、重试还是报错：把服务商的原话抛给上层（不是「返回为空」）', async () => {
    const r = await collect([
      sse([frame({ error: { message: 'server busy' } })]),
      sse([frame({ error: { message: 'server busy' } })]),
    ]);
    expect(r.error?.message).toContain('server busy');
    expect(r.error?.message).toContain('生成中途报错');
    expect(r.calls).toBe(2);
  });

  it('报错帧带了像样的状态码（429）：按那个状态码抛，不当 5xx 重试', async () => {
    const r = await collect([sse([frame({ error: { message: 'rate limited', code: 429 } })])]);
    expect(r.error?.message).toContain('rate limited');
    expect((r.error as Error & { status?: number }).status).toBe(429);
    expect(r.calls).toBe(1);
  });

  it('空的 error 对象 / 空串不算报错（末尾那帧只有用量、choices 为空也一样）', async () => {
    const r = await collect([sse([
      delta('没事。', 'stop'),
      frame({ error: {}, choices: [], usage: { prompt_tokens: 3, completion_tokens: 2 } }),
      frame({ error: '', choices: [] }),
      'data: [DONE]\n\n',
    ])]);
    expect(r.error).toBeNull();
    expect(r.text).toBe('没事。');
    expect(r.finish).toBe('stop');
  });

  it('每一帧都带 "error": null 的服务商不算报错', async () => {
    const r = await collect([sse([
      frame({ error: null, choices: [{ index: 0, delta: { content: '没事' }, finish_reason: null }] }),
      frame({ error: null, choices: [{ index: 0, delta: { content: '。' }, finish_reason: 'stop' }] }),
      'data: [DONE]\n\n',
    ])]);
    expect(r.error).toBeNull();
    expect(r.text).toBe('没事。');
    expect(r.finish).toBe('stop');
  });

  it('连接没给结束信号就关了：finish_reason 为空串（调用方据此判断是不是断线）', async () => {
    const r = await collect([sse([delta('说到一'), delta('半')])]);
    expect(r.error).toBeNull();
    expect(r.text).toBe('说到一半');
    expect(r.finish).toBe('');
  });
});
