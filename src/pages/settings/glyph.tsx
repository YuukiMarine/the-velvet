/** 设置页的线条图标（游戏菜单式：单色、粗线、几何形）。分区、行、通知内容、记事本共用 */
import type { CSSProperties, ReactNode } from 'react';

export type GlyphName =
  | 'palette' | 'display' | 'key' | 'spark' | 'mask' | 'bell' | 'growth' | 'play'
  | 'moon' | 'speaker' | 'music' | 'image' | 'anim' | 'splash' | 'weather' | 'sidebar'
  | 'wave' | 'coin' | 'tag' | 'bars' | 'quest' | 'swords' | 'clock' | 'search' | 'cloud' | 'legacy' | 'mute' | 'cards'
  // 30b：助手 / 通知两页用到的
  | 'check' | 'pen' | 'link' | 'calendar' | 'bubble' | 'notebook' | 'archive' | 'thought' | 'users' | 'doc' | 'wish' | 'flask' | 'chip' | 'trash' | 'plus' | 'send'
  // 第 33 批：记事本
  | 'lock' | 'unlock' | 'dots' | 'pin' | 'refresh' | 'eye'
  // 第 38 批 e：联网搜索
  | 'globe'
  // 竖排的「体验个性化」
  | 'sliders'
  // 第 48 批 c：桌面小组件
  | 'widget';

const GLYPH_PATHS: Record<GlyphName, ReactNode> = {
  palette: <><path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-.8 2-1.7 0-.9-.6-1.3-.6-2.1 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4c0-4.7-4-8.5-9-8.5Z" /><circle cx="7.5" cy="11.5" r="1.1" fill="currentColor" /><circle cx="10.5" cy="7.5" r="1.1" fill="currentColor" /><circle cx="15" cy="7.5" r="1.1" fill="currentColor" /></>,
  display: <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8M12 17v4M7 12c1.5-2 3-2 4.5 0s3 2 4.5 0" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12 20 3M16 7l2 2M13 10l2 2" /></>,
  spark: <><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z" /><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8Z" /></>,
  mask: <path d="M5 9 4 3l5 3h6l5-3-1 6a8 8 0 1 1-14 0Z" fill="currentColor" stroke="none" />,
  bell: <><path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2Z" /><path d="M10 20a2 2 0 0 0 4 0" /></>,
  sliders: <><path d="M3 7h9M18 7h3M3 17h3M12 17h9" /><circle cx="15" cy="7" r="3" /><circle cx="9" cy="17" r="3" /></>,
  growth: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  play: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M7 12h3M8.5 10.5v3M15 11h.01M17.5 13h.01" /></>,
  widget: <><rect x="3" y="3" width="18" height="8" rx="2" /><rect x="3" y="14" width="8" height="7" rx="2" /><path d="M15 14.500h.01M20 14.500h.01M15 20.500h.01M20 20.500h.01" strokeWidth="3.200" /></>,
  moon: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />,
  speaker: <><path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor" stroke="none" /><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10" /></>,
  mute: <><path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor" stroke="none" /><path d="M16 9l5 6M21 9l-5 6" /></>,
  music: <><path d="M9 18V6l11-2v12" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="m4 17 5-5 4 4 3-3 4 4" /><circle cx="16" cy="9" r="1.5" /></>,
  anim: <><path d="M3 12c3-6 6-6 9 0s6 6 9 0" /><path d="M3 18c3-6 6-6 9 0s6 6 9 0" opacity=".5" /></>,
  splash: <><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" /><circle cx="12" cy="12" r="3" /></>,
  weather: <><path d="M7 18a4 4 0 0 1-.5-7.97A6 6 0 0 1 18 9a4.5 4.5 0 0 1-1 8.9H7Z" /></>,
  sidebar: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></>,
  wave: <path d="M3 9c3-4 6-4 9 0s6 4 9 0M3 15c3-4 6-4 9 0s6 4 9 0" />,
  coin: <><circle cx="12" cy="12" r="8" /><path d="M9.5 10c0-1.1 1.1-2 2.5-2s2.5.9 2.5 2-1.1 2-2.5 2-2.5.9-2.5 2 1.1 2 2.5 2 2.5-.9 2.5-2M12 6v2M12 16v2" /></>,
  tag: <><path d="M3 12V5a2 2 0 0 1 2-2h7l9 9-9 9-9-9Z" /><circle cx="8" cy="8" r="1.4" fill="currentColor" /></>,
  bars: <path d="M5 20v-6M10 20V9M15 20v-9M20 20V4" />,
  quest: <><path d="M6 3h9l3 3v15H6Z" /><path d="M9 9h6M9 13h6M9 17h4" /></>,
  swords: <><path d="m4 4 12 12M20 4 8 16M4 20l4-4M20 20l-4-4" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  cloud: <path d="M7 18a4 4 0 0 1-.5-7.97A6 6 0 0 1 18 9a4.5 4.5 0 0 1-1 8.9H7Z" />,
  legacy: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
  cards: <><rect x="4" y="5" width="11" height="15" rx="1.5" transform="rotate(-8 9.5 12.5)" /><rect x="10" y="4" width="11" height="15" rx="1.5" transform="rotate(6 15.5 11.5)" /></>,
  check: <path d="m4.5 12.5 4.5 4.5L19.5 6.5" />,
  pen: <><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /><path d="M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01" /></>,
  bubble: <><path d="M4 5h16v11H10l-6 4.5V5Z" /><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" /></>,
  notebook: <><path d="M6 3h12v18H6Z" /><path d="M9.5 3v18M13 8h2.5M13 12h2.5" /></>,
  archive: <><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10h14V9M10 13h4" /></>,
  thought: <><path d="M7.5 15.5a3.8 3.8 0 0 1-.6-7.55A5.3 5.3 0 0 1 17 7.4a3.8 3.8 0 0 1 .4 7.6H7.5Z" /><circle cx="7.5" cy="19" r="1.3" fill="currentColor" stroke="none" /><circle cx="4.5" cy="21.5" r=".9" fill="currentColor" stroke="none" /></>,
  users: <><circle cx="8" cy="8.5" r="3" /><circle cx="16.5" cy="8.5" r="3" /><path d="M2.5 20c0-3 2.4-5.2 5.5-5.2s5.5 2.2 5.5 5.2M13.5 15.2c.9-.3 1.9-.4 3-.4 3.1 0 5 2.2 5 5.2" /></>,
  doc: <><path d="M6 3h8l4 4v14H6Z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></>,
  wish: <path d="M12 3.2l2.6 5.5 6 .7-4.4 4.1 1.2 5.9L12 16.5l-5.4 2.9 1.2-5.9-4.4-4.1 6-.7Z" />,
  flask: <><path d="M9 3h6M10 3v6.2L4.6 18.9A1.5 1.5 0 0 0 5.9 21h12.2a1.5 1.5 0 0 0 1.3-2.1L14 9.2V3" /><path d="M7.2 15h9.6" /></>,
  chip: <><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9.5 2.5v3.5M14.5 2.5v3.5M9.5 18v3.5M14.5 18v3.5M2.5 9.5H6M2.5 14.5H6M18 9.5h3.5M18 14.5h3.5" /></>,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  plus: <path d="M12 5v14M5 12h14" />,
  send: <><path d="M21 3 3 10.5l7 2.5 2.5 7L21 3Z" /><path d="m10 13 5-5" /></>,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7.5a4 4 0 0 1 8 0V11" /></>,
  unlock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7.5a4 4 0 0 1 7.6-1.8" /></>,
  dots: <><circle cx="5.5" cy="12" r="1.5" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" /><circle cx="18.5" cy="12" r="1.5" fill="currentColor" stroke="none" /></>,
  pin: <><path d="M9 3.5h6l-1 5.5 3.5 3.5h-11L10 9 9 3.5Z" /><path d="M12 12.5V21" /></>,
  refresh: <><path d="M20 12a8 8 0 1 1-2.3-5.65" /><path d="M20 4v4.6h-4.6" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18" /></>,
};

export const Glyph = ({ name, size = 22, className, style }: { name: GlyphName; size?: number; className?: string; style?: CSSProperties }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className={className} style={style}>
    {GLYPH_PATHS[name]}
  </svg>
);
