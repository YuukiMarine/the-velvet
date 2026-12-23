/**
 * Mark — 小图形。`<Mark name="flame" />` 直接画；`<IconMark icon="🔥" />` 给「数据里存着表情」的地方用：
 * 认得的（自带的成就、事件、状态……）画成图形，用户自己填的照原样显示。
 *
 * 颜色跟着字色走；大小用 size（数字 = px，也可以写 '1em' 跟字号）。都是装饰，读屏的话写在旁边的文字或按钮上。
 */
import type { CSSProperties, SVGProps } from 'react';
import { MARKS, type MarkName } from './marks';

export type { MarkName };

interface MarkProps {
  size?: number | string;
  className?: string;
  style?: CSSProperties;
  /** 夹在一行字中间：跟着字号走，坐在基线上 */
  inline?: boolean;
}

export const Mark = ({ name, size, className, style, inline }: MarkProps & { name: MarkName }) => {
  const [fill, line, width] = MARKS[name] as readonly [string, string?, number?];
  const s = size ?? (inline ? '1.05em' : 20);
  return (
    <svg
      viewBox="0 0 24 24" width={s} height={s} fill="currentColor" fillRule="evenodd" aria-hidden
      className={className} style={inline ? { display: 'inline-block', verticalAlign: '-0.14em', flex: 'none', ...style } : { flex: 'none', ...style }}
    >
      {fill && <path d={fill} />}
      {line && <path d={line} fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
};

/** 画进别的 svg 里：以 (x, y) 为中心，边长 size，单色 */
export const MarkAt = ({ name, x, y, size, fill, ...rest }: { name: MarkName; x: number; y: number; size: number; fill: string } & Omit<SVGProps<SVGGElement>, 'name' | 'fill' | 'x' | 'y'>) => {
  const [d, line, width] = MARKS[name] as readonly [string, string?, number?];
  return (
    <g transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})`} fill={fill} fillRule="evenodd" {...rest}>
      {d && <path d={d} />}
      {line && <path d={line} fill="none" stroke={fill} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />}
    </g>
  );
};

/** 数据里会出现的表情 → 图形。键不带 U+FE0F */
const OF: Record<string, MarkName> = {
  '⚠': 'warn', '❓': 'ask', '❔': 'ask', '🔒': 'lock', '🔑': 'key', '🗝': 'key', '📷': 'camera', '🗑': 'trash', '✏': 'pen', '✍': 'pen', '☁': 'cloud',
  '👁': 'eye', '🎤': 'mic', '🌙': 'moon', '☾': 'moon', '🌕': 'fullmoon', '🌑': 'eclipse', '🌗': 'halfmoon', '🃏': 'cards', '🎴': 'cards', '🕯': 'candle',
  '🏠': 'house', '🧺': 'basket', '💨': 'wind', '🌬': 'wind', '🔄': 'again', '🔁': 'again', '☄': 'comet', '🌠': 'comet', '🎭': 'mask', '🔥': 'flame', '🗼': 'tower',
  '📜': 'scroll', '🎁': 'gift', '🪞': 'mirror', '✨': 'spark', '✦': 'gleam', '✧': 'glint', '◈': 'gem', '◆': 'gem', '🏔': 'peak', '⛰': 'peak', '⭐': 'star', '★': 'star', '⚔': 'swords', '✂': 'scissors',
  '📖': 'book', '📘': 'book', '📚': 'books', '🎯': 'target', '🌿': 'leaf', '👑': 'crown', '📤': 'export', '💾': 'disk', '📋': 'clip', '📄': 'doc',
  '📁': 'folder', '📂': 'folder', '🗂': 'folder', '🔔': 'bell', '🌌': 'orbit', '🕐': 'clock', '📺': 'tv', '🏷': 'tag', '🦋': 'butterfly', '🎵': 'note',
  '🔊': 'speaker', '🔈': 'quiet', '✉': 'letter', '📮': 'letter', '🎉': 'cheer', '🏆': 'trophy', '🛟': 'buoy', '🧭': 'compass', '🔮': 'orb', '💰': 'coin', '⚙': 'gear',
  '✅': 'check', '💯': 'medal', '💪': 'dumbbell', '🦁': 'lion', '💝': 'heart', '🌸': 'blossom', '🌼': 'blossom', '📅': 'calendar', '🗓': 'calendar', '💥': 'burst',
  '☠': 'skull', '💧': 'drop', '👤': 'person', '📻': 'radio', '🪜': 'ladder', '⏳': 'hourglass', '🕳': 'pit', '⚡': 'bolt', '🛡': 'shield', '🌊': 'tide', '📝': 'memo',
  '🤝': 'pair', '😱': 'scream', '💋': 'lips', '🔭': 'scope', '🕊': 'feather', '📌': 'pin', '🧾': 'receipt', '🔖': 'bookmark', '🫥': 'fade', '📊': 'chart',
  '💼': 'case', '🎨': 'palette', '🏃': 'run', '🍳': 'pan', '🎧': 'phones', '🎮': 'pad', '🎬': 'clap', '☕': 'cup', '🔋': 'battery', '🛌': 'bed', '😴': 'sleep', '☀': 'sun',
};

export const markOf = (icon: string | null | undefined): MarkName | undefined => (icon ? OF[icon.replace(/\uFE0F/g, '').trim()] : undefined);

export const IconMark = ({ icon, size = 20, className, style, inline }: MarkProps & { icon: string | null | undefined }) => {
  const name = markOf(icon);
  if (name) return <Mark name={name} size={inline ? undefined : size} inline={inline} className={className} style={style} />;
  if (!icon) return null;
  return (
    <span aria-hidden className={className} style={inline ? style : { fontSize: typeof size === 'number' ? Math.round(size * 0.9) : size, lineHeight: 1, flex: 'none', ...style }}>{icon}</span>
  );
};
