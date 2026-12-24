/** 人物牌几套画面共用的小件：补 0、字太长就压小、人像、一条数拆成大字和小字 */
import type { CSSProperties, ReactNode } from 'react';
import { MyFace } from '@/components/hero/MyFace';
import { P5AttrGlyph } from '@/components/p5r/kit';
import type { Gauge, Member } from './useStatus';

export interface PlateSkin { m: Member; pager: ReactNode; act: ReactNode }
export const vars = (o: Record<string, string | number>) => o as CSSProperties;
/** 一段字有几个字宽（中文 1，西文 latin） */
export const emOf = (text: string, latin = 0.58) => Array.from(text).reduce((w, c) => w + (c.codePointAt(0)! > 0x2e7f ? 1 : latin), 0);
/** 字太长就按宽度压小（u = 稿子上的像素） */
export const fit = (text: string, max: number, size: number, latin = 0.58): CSSProperties => ({ fontSize: `calc(var(--u) * ${Math.min(size, max / Math.max(1, emOf(text, latin))).toFixed(2)})` });
/** 048：前面补的 0 印淡 */
export const Pad = ({ n, len = 3 }: { n: number; len?: number }) => {
  const s = String(Math.max(0, n)), pad = '0'.repeat(Math.max(0, len - s.length));
  return <>{pad && <s aria-hidden>{pad}</s>}{s}</>;
};
export const Face = ({ m, size }: { m: Member; size: number }) => (m.id === 'all' ? <MyFace className="zt-face" /> : <span className="zt-face" data-attr><P5AttrGlyph id={m.id} size={size} color="currentColor" /></span>);
/** 9/26、14% 拆成大字和小字两截 */
export const cut = (g: Gauge): [string, string] => (g.pct ? [String(Math.round(g.ratio * 100)), '%'] : [String(g.now), g.max > 0 ? `/${g.max}` : '']);
export const over = (g: Gauge) => cut(g).join('');
