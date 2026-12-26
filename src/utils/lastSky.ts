/**
 * 今天的天色：上一次取到的天气记一笔在本机，开屏的日期动画要用——那几秒还没联网，也等不起。
 * 只记图标和时刻，不记城市；过了今天就作废。没开天气、今天还没取到过，就是 null，日期动画按没有天气画。
 */
import type { WeatherIcon } from './weather';

export type Sky = 'clear' | 'cloud' | 'rain' | 'thunder' | 'snow' | 'fog';
const KEY = 'velvet:sky.v1';
const KIND: Partial<Record<WeatherIcon, Sky>> = { 'clear-day': 'clear', 'clear-night': 'clear', partly: 'cloud', cloudy: 'cloud', overcast: 'cloud', wind: 'cloud', rain: 'rain', 'heavy-rain': 'rain', thunder: 'thunder', snow: 'snow', fog: 'fog', haze: 'fog' };

export const noteSky = (icon: WeatherIcon, at = Date.now()): void => { try { localStorage.setItem(KEY, JSON.stringify({ icon, at })); } catch { /* 存不下就算了 */ } };

export const skyToday = (now = new Date()): Sky | null => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { icon?: WeatherIcon; at?: number } | null;
    if (!v?.icon || typeof v.at !== 'number' || new Date(v.at).toDateString() !== now.toDateString()) return null;
    return KIND[v.icon] ?? null;
  } catch { return null; }
};
