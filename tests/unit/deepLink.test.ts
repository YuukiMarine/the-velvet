/**
 * 「月历」组件点了哪天（第 38 批 hh）。链接由原生侧拼（VelvetWidgetCalendar.java / VelvetFaces.swift），
 * 这里把「认哪种、不认哪种、同一次点击只跳一次」钉住。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cap = vi.hoisted(() => ({
  platform: 'android',
  launch: undefined as string | undefined,
  hears: [] as Array<(e: { url: string }) => void>,
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => cap.platform, isNativePlatform: () => true } }));
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: async (_: string, fn: (e: { url: string }) => void) => {
      cap.hears.push(fn);
      return { remove: async () => { cap.hears = cap.hears.filter((x) => x !== fn); } };
    },
    getLaunchUrl: async () => (cap.launch ? { url: cap.launch } : undefined),
  },
}));

import { dayOfLink, listenDayLinks } from '@/utils/deepLink';

const fire = (url: string) => cap.hears.forEach((fn) => fn({ url }));

describe('dayOfLink', () => {
  it('只认 velvet://day/年-月-日', () => {
    expect(dayOfLink('velvet://day/2026-12-05')).toBe('2026-12-05');
    expect(dayOfLink(' velvet://day/2028-02-29 ')).toBe('2028-02-29');
    for (const bad of [undefined, null, '', 'velvet://day/', 'velvet://day/2026-2-5', 'velvet://day/2026-12-05/x', 'velvet://day/2026-12-05?a=1',
      'velvet://trial', 'https://day/2026-12-05', 'capacitor://localhost']) expect(dayOfLink(bad)).toBeNull();
  });

  it('不存在的日期不认：不会被 Date 悄悄进位到别的日子', () => {
    expect(dayOfLink('velvet://day/2026-02-29')).toBeNull();
    expect(dayOfLink('velvet://day/2026-13-01')).toBeNull();
    expect(dayOfLink('velvet://day/2026-00-10')).toBeNull();
    expect(dayOfLink('velvet://day/2026-04-31')).toBeNull();
  });
});

describe('listenDayLinks', () => {
  let store: Record<string, string>;
  beforeEach(() => {
    store = {};
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } });
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 22, 9));
    cap.platform = 'android'; cap.launch = undefined; cap.hears = [];
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('开着的时候：点几天跳几次，别的链接不理', async () => {
    const got: string[] = [];
    const stop = await listenDayLinks((d) => got.push(d));
    fire('velvet://day/2026-12-05');
    fire('https://example.com/');
    fire('velvet://day/2026-12-22');
    expect(got).toEqual(['2026-12-05', '2026-12-22']);
    stop();
    fire('velvet://day/2026-12-06');
    expect(got).toHaveLength(2);
  });

  it('过一会儿又点了同一天：照样跳', async () => {
    const got: string[] = [];
    await listenDayLinks((d) => got.push(d));
    fire('velvet://day/2026-12-05');
    vi.advanceTimersByTime(5000);
    fire('velvet://day/2026-12-05');
    expect(got).toHaveLength(2);
  });

  it('iOS 冷启动：事件丢了用 getLaunchUrl 补；事件也来了的话只算一次', async () => {
    cap.platform = 'ios'; cap.launch = 'velvet://day/2026-12-05';
    const got: string[] = [];
    await listenDayLinks((d) => got.push(d));
    fire('velvet://day/2026-12-05');
    expect(got).toEqual(['2026-12-05']);
  });

  it('iOS 网页自己重载：getLaunchUrl 还是那个旧地址，不再跳', async () => {
    cap.platform = 'ios'; cap.launch = 'velvet://day/2026-12-05';
    const got: string[] = [];
    (await listenDayLinks((d) => got.push(d)))();
    vi.advanceTimersByTime(60_000);
    await listenDayLinks((d) => got.push(d));
    expect(got).toHaveLength(1);
  });

  it('安卓不去补拿：事件本来就会留着，补拿反而会跳两次', async () => {
    cap.launch = 'velvet://day/2026-12-05';
    const got: string[] = [];
    await listenDayLinks((d) => got.push(d));
    expect(got).toEqual([]);
  });
});
