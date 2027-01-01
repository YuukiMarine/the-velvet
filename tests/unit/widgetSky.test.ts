/**
 * 小组件自己取天气（第 48 批 b）：单子是这边写的，两端原生照着做。地址、认图标的表、什么时候送、出错怎么说，都在这里钉住。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '@/store';
import type { Settings } from '@/types';
import { _installWidgetForTest } from '@/utils/nativeWidget';
import { _resetWeatherForTest, fetchWeatherNow, widgetSkyError, widgetSkyPlan, type WeatherConfig } from '@/utils/weather';
import { _resetWidgetSkyForTest, syncWidgetSky } from '@/utils/widgetSky';

const city = { id: '101010100', name: '北京', lat: 39.9175, lon: 116.4187 };
const wind: WeatherConfig = { provider: 'qweather', apiKey: 'ABCD1234EFGH5678IJKL', host: 'abc123.re.qweatherapi.com', city };
const meteo: WeatherConfig = { provider: 'openmeteo', city };

describe('单子', () => {
  it('和风：先新接口，再 v7；v7 停服那天起不再带它', () => {
    const before = widgetSkyPlan(wind, Date.UTC(2027, 4, 31))!, after = widgetSkyPlan(wind, Date.UTC(2027, 5, 1))!;
    expect(before.urls).toEqual([
      'https://abc123.re.qweatherapi.com/weather/v1/current/39.92/116.42?lang=zh&key=ABCD1234EFGH5678IJKL',
      'https://abc123.re.qweatherapi.com/v7/weather/now?location=101010100&key=ABCD1234EFGH5678IJKL',
    ]);
    expect(after.urls).toEqual(before.urls.slice(0, 1));
    expect(before.words).toBeUndefined();
  });
  it('Open-Meteo：一个地址，说法也要带上（它只给代码）', () => {
    const p = widgetSkyPlan(meteo)!;
    expect(p.urls).toHaveLength(1);
    expect(p.urls[0]).toContain('https://api.open-meteo.com/v1/forecast?latitude=39.9175&longitude=116.4187&current=');
    expect(p.icons['0']).toBe('clear-day|clear-night');
    expect(p.words!['61']).toBe('小雨');
    expect(Object.keys(p.words!)).toEqual(Object.keys(p.icons));
  });
  it('和风现在用的每个天气代码都认得', () => {
    const { icons } = widgetSkyPlan(wind)!;
    // 官方文档的 weather-conditions.csv（2026-12-28 那版）；900 热、901 冷、999 未知本来就没有图形
    for (const c of [100, 101, 102, 103, 104, 300, 301, 302, 303, 304, 305, 306, 307, 308, 309, 310, 311, 312, 313, 314, 315, 316, 317, 318, 399, 400, 401, 402, 403, 404, 405, 406, 407, 408, 409, 410, 499, 500, 501, 502, 503, 504, 507, 508, 509, 510, 511, 512, 513, 514, 515]) {
      expect(icons[c], String(c)).toBeTruthy();
      expect(icons[c]).not.toContain('unknown');
    }
    expect(icons['100']).toBe('clear-day|clear-night');
    expect(icons['302']).toBe('thunder');
  });
  it('没配好就没有单子；换了 KEY 或城市，编号跟着变', () => {
    expect(widgetSkyPlan({ ...wind, apiKey: '' })).toBeNull();
    expect(widgetSkyPlan({ provider: 'openmeteo' })).toBeNull();
    const a = widgetSkyPlan(wind)!.id;
    expect(widgetSkyPlan(wind)!.id).toBe(a);
    expect(widgetSkyPlan({ ...wind, apiKey: 'ZZZZ1234EFGH5678IJKL' })!.id).not.toBe(a);
    expect(widgetSkyPlan({ ...wind, city: { ...city, lat: 31 } })!.id).not.toBe(a);
  });
});

describe('没取到是为什么', () => {
  it('和风按标题和状态码归类，说法和 App 自己取数一样', () => {
    expect(widgetSkyError(wind, { status: 403, title: 'Invalid Host' }).kind).toBe('host');
    expect(widgetSkyError(wind, { status: 401 }).message).toContain('API KEY 无效');
    expect(widgetSkyError(wind, { status: 402 }).kind).toBe('billing');
    expect(widgetSkyError(wind, { status: 403, title: 'Deprecated' }).kind).toBe('deprecated');
    expect(widgetSkyError(wind, { status: 0 }).kind).toBe('network');
  });
  it('Open-Meteo 不拿和风说事', () => {
    for (const status of [0, 500]) expect(widgetSkyError(meteo, { status }).message).not.toContain('和风天气服务');
  });
});

describe('什么时候送过去', () => {
  const sent: Array<{ plan?: string; again?: boolean }> = [];
  const put = (s: Partial<Settings>) => useAppStore.setState((v) => ({ settings: { ...v.settings, ...s } }));
  beforeEach(() => { sent.length = 0; _resetWidgetSkyForTest(); _installWidgetForTest({ sky: async (o) => { sent.push(o); } }); });
  afterEach(() => { _installWidgetForTest(null); put({ weatherWidget: undefined, weatherProvider: undefined, weatherCity: undefined }); });

  it('没开：送一次「不取」；开了送单子，没变化不重复送；关掉再送「不取」', async () => {
    await syncWidgetSky();
    expect(sent).toEqual([{ again: false }]);
    put({ weatherWidget: true, weatherProvider: 'openmeteo', weatherCity: city });
    await syncWidgetSky(); await syncWidgetSky();
    expect(sent).toHaveLength(2);
    expect(JSON.parse(sent[1].plan!).urls[0]).toContain('open-meteo');
    await syncWidgetSky({ again: true });
    expect(sent[2].again).toBe(true);
    put({ weatherWidget: false });
    await syncWidgetSky();
    expect(sent[3]).toEqual({ again: false });
  });
  it('旧的安装包没有这一样：不报错，下次还会再送', async () => {
    _installWidgetForTest({ sky: async () => { throw new Error('not implemented'); } });
    await expect(syncWidgetSky()).resolves.toBeUndefined();
    _installWidgetForTest({ sky: async (o) => { sent.push(o); } });
    await syncWidgetSky();
    expect(sent).toHaveLength(1);
  });
});

describe('App 自己取数', () => {
  const body = { validTime: '2027-01-01T03:15Z', condition: { text: '少云', code: '102' }, temperature: { value: 3.6 }, feelsLike: { value: 1.2 }, humidity: 0.4, metadata: { attributions: ['https://developer.qweather.com/attribution.html'] } };
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); _resetWeatherForTest(); });
  it('新接口给了观测时间就用它', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
    const w = await fetchWeatherNow(wind, { force: true });
    expect(w.observedAt.toISOString()).toBe('2027-01-01T03:15:00.000Z');
    expect([w.temp, w.text, w.icon]).toEqual([4, '少云', 'partly']);
  });
  it('v7 停服以后，新接口回 404 就直说，不再退回去撞', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2027, 6, 1) });
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string) => { calls.push(u); return new Response(JSON.stringify({ error: { status: 404, title: 'Not Found' } }), { status: 404 }); }));
    await expect(fetchWeatherNow(wind, { force: true })).rejects.toThrow();
    expect(calls).toHaveLength(1);
  });
});
