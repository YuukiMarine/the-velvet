/**
 * icons — 记账的线性图标（第 38 批 s）。
 *
 * 24×24、1.8 描边、圆头：类别 / 账户 / 日期 / 键盘 全用同一支笔画，替掉原来的 emoji（各家系统画得不一样，也跟不了皮肤的颜色）。
 * 颜色一律 currentColor，大小由调用方给；装饰性的，读屏念的是旁边的字。
 */
import type { ReactNode } from 'react';
import type { LedgerAccount, LedgerEntry, LedgerExpenseType } from '@/types';

const DOT = { fill: 'currentColor' } as const;
const SOLID = { fill: 'currentColor', stroke: 'none' } as const;

const GLYPHS = {
  // ── 类别
  food: <><path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0Z" /><path d="M8 20.5h8" /><path d="M13.5 3.5l-2.5 7M18 4.5l-4.5 6" /></>,
  transport: <><rect x="5" y="3" width="14" height="14" rx="3.5" /><path d="M5 10.5h14" /><circle cx="9" cy="13.8" r=".9" {...DOT} /><circle cx="15" cy="13.8" r=".9" {...DOT} /><path d="M8.5 21l1.5-4M15.5 21l-1.5-4" /></>,
  shopping: <><path d="M5 8h14l-1.2 12.5H6.2Z" /><path d="M9 10.5V6.5a3 3 0 0 1 6 0v4" /></>,
  fun: <><path d="M7 7h10a5 5 0 0 1 4.8 6.3l-.9 3.4a2.4 2.4 0 0 1-4.2.9L15 15.5H9l-1.7 2.1a2.4 2.4 0 0 1-4.2-.9l-.9-3.4A5 5 0 0 1 7 7Z" /><path d="M7 11.2h3M8.5 9.7v3" /><circle cx="15.5" cy="10.3" r=".9" {...DOT} /><circle cx="17.3" cy="12.3" r=".9" {...DOT} /></>,
  home: <><path d="M3.5 11 12 4l8.5 7" /><path d="M5.5 9.5V20h13V9.5" /><path d="M10 20v-5.5h4V20" /></>,
  study: <><path d="M12 6.5C10 5 7 4.5 3.5 5v13.5C7 18 10 18.5 12 20c2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5Z" /><path d="M12 6.5V20" /></>,
  other: <><path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4Z" /><path d="M3.5 7.5 12 11.5l8.5-4M12 11.5v9" /></>,
  // ── 账户
  card: <><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M3 10h18M6.5 15h4" /></>,
  wallet: <><path d="M4 7.5h14.5a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5.5A2 2 0 0 1 3.5 18V6a2 2 0 0 1 2-2H16v3.5" /><circle cx="16.5" cy="13.8" r="1.1" {...DOT} /></>,
  bank: <><path d="M3.5 9 12 4l8.5 5" /><path d="M5 9.5h14M6.5 10v7M10.2 10v7M13.8 10v7M17.5 10v7M4 19.5h16" /></>,
  cash: <><rect x="2.5" y="6" width="19" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" /><path d="M6 9.5v5M18 9.5v5" /></>,
  bus: <><rect x="4" y="3.5" width="16" height="14" rx="3" /><path d="M4 11h16M7.5 21v-3.5M16.5 21v-3.5" /><circle cx="8" cy="14.3" r=".9" {...DOT} /><circle cx="16" cy="14.3" r=".9" {...DOT} /></>,
  // ── 动作
  cal: <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  refund: <><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></>,
  pen: <><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></>,
  back: <><path d="M9 5h11a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 20 19H9l-6-7Z" /><path d="m12.5 9.5 5 5M17.5 9.5l-5 5" /></>,
  down: <path d="m6 9 6 6 6-6" />,
  up: <path d="m6 15 6-6 6 6" />,
  left: <path d="m15 6-6 6 6 6" />,
  right: <path d="m9 6 6 6-6 6" />,
  swap: <path d="M7 4 3.5 7.5 7 11M3.5 7.5h17M17 13l3.5 3.5L17 20M20.5 16.5h-17" />,
  arrow: <path d="M4 12h16M14 6l6 6-6 6" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.6v.01" /></>,
  alert: <><path d="M12 4 21.5 20h-19Z" /><path d="M12 10v4.5M12 17.2v.01" /></>,
  check: <path d="m4.5 12.5 4.5 4.5L19.5 6.5" />,
  okc: <><circle cx="12" cy="12" r="9" /><path d="m8 12.5 3 3 5-6" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  trash: <><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13" /><path d="M10 11v5M14 11v5" /></>,
  camera: <><path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" /><circle cx="12" cy="13.5" r="3.5" /></>,
  receipt: <><path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21Z" /><path d="M9 8h6M9 12h6M9 16h3" /></>,
  bell: <><path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2Z" /><path d="M10 20a2 2 0 0 0 4 0" /></>,
  bars: <path d="M5 20v-6M10 20V9M15 20v-9M20 20V4" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  grip: <><circle cx="9" cy="6" r="1" {...DOT} /><circle cx="15" cy="6" r="1" {...DOT} /><circle cx="9" cy="12" r="1" {...DOT} /><circle cx="15" cy="12" r="1" {...DOT} /><circle cx="9" cy="18" r="1" {...DOT} /><circle cx="15" cy="18" r="1" {...DOT} /></>,
  scale: <><path d="M12 4v16M6 20h12M4 8h16" /><path d="m6 8-3 6a3 3 0 0 0 6 0Zm12 0-3 6a3 3 0 0 0 6 0Z" /></>,
  split: <path d="M4 6h6l4 6-4 6H4M14 12h6M17 9l3 3-3 3" />,
  merge: <path d="M4 6h5l5 6M4 18h5l5-6h6M17 9l3 3-3 3" />,
  pause: <><circle cx="12" cy="12" r="8.5" /><path d="M9.8 9v6M14.2 9v6" /></>,
  dots: <><circle cx="6" cy="12" r="1.3" {...DOT} /><circle cx="12" cy="12" r="1.3" {...DOT} /><circle cx="18" cy="12" r="1.3" {...DOT} /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  export: <><path d="M6 3h8l4 4v14H6Z" /><path d="M14 3v4h4M12 11v6M9.5 14.5 12 17l2.5-2.5" /></>,
  coin: <><circle cx="12" cy="12" r="8.5" /><path d="M9 7.5 12 11.5l3-4M12 11.5v5M9.3 12h5.4M9.3 14.3h5.4" /></>,
  tag: <><path d="M3 12V5a2 2 0 0 1 2-2h7l9 9-9 9-9-9Z" /><circle cx="8" cy="8" r="1.4" {...DOT} /></>,
  target: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="1" {...DOT} /></>,
  spark: <path d="M12 2c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7Z" {...SOLID} />,
  pig: <><path d="M4 12.5a6.5 6 0 0 1 6.5-6h4l2.5-2v3.4a5.6 5.6 0 0 1 2 2.6h1.5v4H19a6 6 0 0 1-2.5 2.7V20h-3v-1.6h-3V20h-3v-2.6a6.2 6.2 0 0 1-3.5-4.9Z" /><path d="M9.8 9.4h3.4" /><circle cx="15.8" cy="11.6" r=".9" {...DOT} /></>,
  // ── 资产（影像用 camera、游戏用 fun、书籍用 study、其它用 other）
  phone: <><rect x="6.5" y="2.5" width="11" height="19" rx="2.6" /><path d="M10.8 18.2h2.4" /></>,
  laptop: <><rect x="4.5" y="4.5" width="15" height="11" rx="1.8" /><path d="M2 19.5h20" /></>,
  music: <><path d="M9 18V6.2l10.5-2.4v12" /><circle cx="6.4" cy="18" r="2.6" /><circle cx="16.9" cy="15.8" r="2.6" /></>,
  headphones: <><path d="M4 15v-3a8 8 0 0 1 16 0v3" /><rect x="3" y="14" width="4.6" height="6.5" rx="1.8" /><rect x="16.4" y="14" width="4.6" height="6.5" rx="1.8" /></>,
  bike: <><circle cx="6" cy="16.2" r="3.8" /><circle cx="18" cy="16.2" r="3.8" /><path d="M6 16.2 9.6 9h5.2L18 16.2M9.6 9l3 7.2H6M14.8 9l-.9-2.6h2.6M8.2 9h2.6" /></>,
  sofa: <><path d="M5.5 11V7.6A2.6 2.6 0 0 1 8.1 5h7.8a2.6 2.6 0 0 1 2.6 2.6V11" /><path d="M3 12.8a2 2 0 0 1 4 0V15h10v-2.2a2 2 0 0 1 4 0V18H3Z" /><path d="M6 18v2M18 18v2" /></>,
  watch: <><rect x="6.5" y="7" width="11" height="10" rx="2.8" /><path d="m9 7 .7-4h4.6l.7 4M9 17l.7 4h4.6l.7-4M12 10v2.2l1.5.9" /></>,
  dumbbell: <path d="M3 10v4M6.2 7.5v9M17.8 7.5v9M21 10v4M6.2 12h11.6" />,
  // ── 试炼（第 38 批 v）
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.3 9.5a2.8 2.8 0 1 1 4 2.5c-.9.5-1.3 1-1.3 1.9M12 17v.01" /></>,
  rain: <><path d="M7 14.5a4.5 4.5 0 0 1 .4-9A5.5 5.5 0 0 1 18 7.2a3.7 3.7 0 0 1-.6 7.3Z" /><path d="M8.5 18l-1 2.5M12.5 18l-1 2.5M16.5 18l-1 2.5" /></>,
  wind: <path d="M3 9h10.4a2.8 2.8 0 1 0-2.7-3.6M3 13h15a2.8 2.8 0 1 1-2.7 3.6M3 17h7.5" />,
  sea: <><path d="M4 13.2C5 8 9 4.4 14.4 4.4c3 0 5.1 1.8 5.1 4 0 1.8-1.3 3-2.9 3-1.3 0-2.2-.9-2.2-2" /><path d="M3 17c2 0 2.2-1.4 4.5-1.4S10 17 12 17s2.2-1.4 4.5-1.4S19 17 21 17M3 20.6c2 0 2.2-1.4 4.5-1.4s2.5 1.4 4.5 1.4 2.2-1.4 4.5-1.4 2.5 1.4 4.5 1.4" /></>,
  fire: <path d="M12.2 3c.6 3.3 5.6 5.4 5.6 10.4a5.8 5.8 0 0 1-11.6.3c0-2.4 1.2-4 2.4-5.2.2 1.7.9 2.6 1.8 2.9-.4-3 .2-6.2 1.8-8.4Z" />,
  note: <><path d="M5 4h14v11l-5 5H5Z" /><path d="M14 20v-5h5M8.5 9h7M8.5 12.5h4" /></>,
  bulb: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M18.7 5.3l-1.5 1.5M6.8 17.2l-1.5 1.5" /></>,
  flag: <path d="M6 21V4M6 4.5h11l-2.5 4 2.5 4H6" />,
  wave: <path d="M2.5 9c2.4-2.6 4.8-2.6 7.2 0s4.8 2.6 7.2 0c1.6-1.7 3-2.2 4.6-1.6M2.5 15.5c2.4-2.6 4.8-2.6 7.2 0s4.8 2.6 7.2 0c1.6-1.7 3-2.2 4.6-1.6" />,
  tide: <path d="M2.5 13c3.2-7.4 6.3-7.4 9.5 0s6.3 7.4 9.5 0" />,
  play: <path d="M7 4.5 19 12 7 19.5Z" {...SOLID} />,
  hold: <><rect x="6.5" y="5" width="3.6" height="14" rx="1" {...SOLID} /><rect x="13.9" y="5" width="3.6" height="14" rx="1" {...SOLID} /></>,
  loop: <path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19M16 3l3 3-3 3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5M8 21l-3-3 3-3" />,
  // ── 零散项（第 38 批 cc 起）
  pin: <path d="M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6ZM12 15v5" />,
  mute: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" /><path d="m16 9.5 5 5M21 9.5l-5 5" /></>,
  glass: <><path d="M6.5 3.5h11M6.5 20.5h11" /><path d="M8 3.5v2.4c0 1.7.8 3.2 2.2 4.2L12 12l1.8-1.9A5.2 5.2 0 0 0 16 5.9V3.5M8 20.5v-2.4c0-1.7.8-3.2 2.2-4.2L12 12l1.8 1.9a5.2 5.2 0 0 1 2.2 4.2v2.4" /></>,
  cloud: <path d="M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10.6a4 4 0 0 1-.7 7.9Z" />,
  user: <><circle cx="12" cy="8" r="3.8" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></>,
  tune: <><path d="M4 7h8.6M17.4 7H20M4 17h2.6M11.4 17H20" /><circle cx="15" cy="7" r="2.4" /><circle cx="9" cy="17" r="2.4" /></>,
  copy: <><rect x="8.5" y="8.5" width="12" height="12" rx="2" /><path d="M15.5 8.5V5A1.5 1.5 0 0 0 14 3.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h3.5" /></>,
  sync: <path d="M4 11.5a8 8 0 0 1 13.8-5L20 8.7M20 4v4.7h-4.7M20 12.5a8 8 0 0 1-13.8 5L4 15.3M4 20v-4.7h4.7" />,
  arcana: <><rect x="5.5" y="3" width="13" height="18" rx="2" /><path d="M12 7.6l1.2 3.2 3.2 1.2-3.2 1.2L12 16.4l-1.2-3.2L7.6 12l3.2-1.2Z" /></>,
} satisfies Record<string, ReactNode>;

export type LkIconName = keyof typeof GLYPHS;

export const LkIcon = ({ name, size = 20, sw = 1.8, className }: { name: LkIconName; size?: number; sw?: number; className?: string }) => (
  <svg
    viewBox="0 0 24 24" width={size} height={size} aria-hidden className={className}
    style={{ display: 'block', flex: 'none', fill: 'none', stroke: 'currentColor', strokeWidth: sw, strokeLinecap: 'round', strokeLinejoin: 'round' }}
  >
    {GLYPHS[name]}
  </svg>
);

/** 类别 key 就是图标名（food / transport / …） */
export const categoryIcon = (t?: LedgerExpenseType): LkIconName => t ?? 'other';

const RIDE_RE = /公交|地铁|交通|羊城通|八达通|高铁|加油/;
const MEAL_RE = /饭|餐|食堂/;
/** 账户的图标：按类型；「其它」里能从名字看出来的（交通卡 / 饭卡）给更具体的一个 */
export function accountIcon(a: Pick<LedgerAccount, 'kind' | 'name'>): LkIconName {
  switch (a.kind) {
    case 'ewallet': return 'wallet';
    case 'debit': return 'bank';
    case 'credit': return 'card';
    case 'cash': return 'cash';
    default: return RIDE_RE.test(a.name) ? 'bus' : MEAL_RE.test(a.name) ? 'food' : 'other';
  }
}

const ASSET_ICONS: Record<string, LkIconName> = {
  digital: 'phone', computer: 'laptop', camera: 'camera', instrument: 'music', audio: 'headphones', game: 'fun',
  transport: 'bike', home: 'sofa', wearable: 'watch', book: 'study', sport: 'dumbbell',
};
/** 资产类别的图标（不认识的类别按「其它」画） */
export const assetGlyph = (category: string): LkIconName => ASSET_ICONS[category] ?? 'other';
/** 资产类别借用流水那几种底色（见 ledger-ui.css 的 .lk-k-*） */
const ASSET_TONES: Record<string, string> = {
  digital: 'transport', computer: 'study', camera: 'shopping', instrument: 'food', audio: 'fun', game: 'fun',
  transport: 'home', home: 'food', wearable: 'move', book: 'study', sport: 'in',
};
export const assetTone = (category: string): string => ASSET_TONES[category] ?? 'other';

/** 一条流水的图标 */
export function entryIcon(e: Pick<LedgerEntry, 'direction' | 'type' | 'refund'>): LkIconName {
  if (e.direction === 'adjust') return 'scale';
  if (e.direction === 'transfer') return 'swap';
  if (e.direction === 'income') return 'coin';
  return e.refund ? 'refund' : categoryIcon(e.type);
}
