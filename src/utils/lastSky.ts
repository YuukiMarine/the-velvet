/**
 * 今天的天色：上一次取到的天气记一笔在本机。两处要用：
 *   · 开屏的日期动画（那几秒还没联网，也等不起），只看图标，过了今天就作废；
 *   · 桌面小组件「此刻」，连说法、度数和取到的时刻一起带过去，放久了由组件自己换回月亮。
 * 不记城市。没开天气、还没取到过，就是 null，按没有天气画。
 */
import type { WeatherIcon } from './weather';

export type Sky = 'clear' | 'cloud' | 'rain' | 'thunder' | 'snow' | 'fog';
const KEY = 'velvet:sky.v1';
const KIND: Partial<Record<WeatherIcon, Sky>> = { 'clear-day': 'clear', 'clear-night': 'clear', partly: 'cloud', cloudy: 'cloud', overcast: 'cloud', wind: 'cloud', rain: 'rain', 'heavy-rain': 'rain', thunder: 'thunder', snow: 'snow', fog: 'fog', haze: 'fog' };

interface Note { icon: WeatherIcon; at: number; text?: string; temp?: number }
const read = (): Note | null => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Note> | null;
    return v?.icon && typeof v.at === 'number' ? { icon: v.icon, at: v.at, text: v.text, temp: v.temp } : null;
  } catch { return null; }
};

export const noteSky = (icon: WeatherIcon, at = Date.now(), more: { text?: string; temp?: number } = {}): void => { try { localStorage.setItem(KEY, JSON.stringify({ icon, at, ...more })); } catch { /* 存不下就算了 */ } };

/** 上一次取到的天气，给桌面小组件：几点取的一起带着，隔多久还算数由组件定 */
export const lastSky = (): { icon: WeatherIcon; text: string; temp: number; at: number } | null => {
  const v = read();
  return v && typeof v.temp === 'number' ? { icon: v.icon, text: v.text ?? '', temp: v.temp, at: v.at } : null;
};

export const skyToday = (now = new Date()): Sky | null => {
  const v = read();
  return v && new Date(v.at).toDateString() === now.toDateString() ? KIND[v.icon] ?? null : null;
};
