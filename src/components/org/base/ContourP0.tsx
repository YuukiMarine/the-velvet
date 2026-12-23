/** 自定义频道的据点：一张等高线图，越往中间越密。每升一级多一样：旗、帐篷、指北针、外圈、满级金边。颜色跟主题走 */
import { memo } from 'react';

const ring = (r: number, k: number) => {
  const pts = Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * Math.PI * 2, w = 1 + 0.09 * Math.sin(a * 3 + k) + 0.05 * Math.cos(a * 5 - k * 0.7);
    return `${(195 + r * 1.5 * w * Math.cos(a)).toFixed(1)} ${(130 + r * w * Math.sin(a)).toFixed(1)}`;
  });
  return `M${pts.join('L')}Z`;
};
const RINGS = [24, 42, 62, 84, 108, 134, 162, 192, 224, 258].map((r, i) => ring(r, i * 1.3));
const ROADS = 'M195 130 128 94 62 56M195 130 262 94 328 56M195 130 128 168 62 208M195 130 262 168 328 208';

export const ContourP0 = memo(({ level }: { level: number }) => (
  <>
    <rect x="-262" y="-10" width="920" height="290" fill="var(--oc-paper)" />
    {RINGS.map((d, i) => <path key={i} d={d} fill="none" stroke={i % 2 ? 'var(--oc-line)' : 'var(--oc-hot)'} strokeOpacity={i % 2 ? 1 : 0.26} strokeWidth="1.200" />)}
    <path d={ROADS} fill="none" stroke="var(--oc-sub)" strokeOpacity=".5" strokeWidth="1.500" strokeDasharray="3 5" strokeLinecap="round" />
    {level >= 2 && <g><path d="M356 142V114" stroke="var(--oc-sub)" strokeWidth="1.600" strokeLinecap="round" /><path d="M356 114 372 119 356 125Z" fill="var(--oc-hot)" /></g>}
    {level >= 3 && <g fill="var(--oc-paper)" stroke="var(--oc-hot)" strokeWidth="1.300" strokeLinejoin="round"><path d="M16 146 26 130 36 146ZM26 130V146M34 156 43 142 52 156ZM43 142V156" /></g>}
    {level >= 4 && <g><path d="M186 28h18l-3-14h-12ZM192 14V8h6v6" fill="var(--oc-paper)" stroke="var(--oc-hot)" strokeWidth="1.300" strokeLinejoin="round" /><circle cx="195" cy="21" r="2.500" fill="var(--oc-hot)" /></g>}
    {level >= 5 && <g><circle cx="195" cy="238" r="13" fill="var(--oc-paper)" stroke="var(--oc-sub)" strokeWidth="1.200" /><path d="M195 228 199 238 195 248 191 238Z" fill="var(--oc-hot)" /></g>}
  </>
));
ContourP0.displayName = 'ContourP0';
