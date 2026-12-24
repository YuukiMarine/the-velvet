/**
 * 没连上：浏览器只给一句英文（Failed to fetch / Load failed），到人眼前要换成看得懂的话，
 * 上层的「等一等再试」照旧认得出来，诊断里留着原话。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chatComplete, chatStream, type AIConfig } from '@/utils/aiClient';
import { AIError, offlineError } from '@/utils/aiErrors';
import { isNetworkError } from '@/utils/aiNet';
import { readAIDiag } from '@/utils/aiDiagnostics';
import { formatApiError } from '@/utils/tarotAI';

const cfg: AIConfig = { apiKey: 'sk-test', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat', provider: 'deepseek' };
const ask = [{ role: 'user' as const, content: '你好' }];
const caught = async (job: () => Promise<unknown>): Promise<unknown> => { try { await job(); return null; } catch (e) { return e; } };
const drain = async () => { for await (const d of chatStream(cfg, ask, { timeoutMs: 5000 })) void d; };

beforeEach(() => {
  const box = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); }, removeItem: (k: string) => { box.delete(k); } });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('没连上 AI 服务', () => {
  it.each(['Failed to fetch', 'Load failed', 'network error'])('「%s」换成中文，仍算网络问题', async (raw) => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError(raw); }));
    for (const e of [await caught(() => chatComplete(cfg, ask)), await caught(drain)]) {
      expect(e).toBeInstanceOf(AIError);
      expect((e as AIError).code).toBe('offline');
      expect((e as Error).message).toMatch(/^(连不上 AI 服务|网络断开了)/);
      expect(isNetworkError(e)).toBe(true);
    }
    expect(readAIDiag().some((d) => d.err === raw)).toBe(true);
  });

  it('取消还是取消，HTTP 错误还是 HTTP 错误', async () => {
    const stop = new AbortController(); stop.abort();
    vi.stubGlobal('fetch', vi.fn(async (_: string, init?: RequestInit) => { if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError'); return new Response('{"error":{"message":"bad key"}}', { status: 401 }); }));
    const off = await caught(() => chatComplete(cfg, ask, { signal: stop.signal }));
    expect((off as Error).name).toBe('AbortError');
    const denied = await caught(() => chatComplete(cfg, ask));
    expect((denied as Error).message).toContain('HTTP 401');
    expect(isNetworkError(denied)).toBe(false);
  });

  it('塔罗和总结的报错口径相同，别的 AIError 不算网络问题', () => {
    expect(formatApiError(new TypeError('Failed to fetch'))).toBe(offlineError().message);
    expect(formatApiError(offlineError())).toBe(offlineError().message);
    expect(isNetworkError(new AIError('empty', 'x'))).toBe(false);
  });
});
