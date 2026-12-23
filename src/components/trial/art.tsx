/**
 * 试炼的图形零件（第 38 批 v）：月相、星空、电视雪花、场次标记。
 *
 * 进度用画面本身讲（月亮圆多少 / 雪花散多少 / 黑幕划开多远），不再是三种颜色的同一个圆环。
 * 颜色全走 CSS 变量（--moon-*，见 stage.css），蓝和粉共用一个月亮。都是装饰，读屏念的是旁边的字。
 */
import { useId, useMemo, type CSSProperties, type ReactNode } from 'react';
import { starPts } from '@/components/p5r/kit';

/** 月相：f = 亮的比例（0 新月 → 1 满月），右侧先亮。圆心在原点 */
export function litPath(R: number, f: number): string {
  if (f >= 0.999) return `M0 ${-R}A${R} ${R} 0 1 1 -0.01 ${-R}Z`;
  const rx = Math.abs(1 - 2 * f) * R;
  return `M0 ${-R}A${R} ${R} 0 0 1 0 ${R}A${rx.toFixed(2)} ${R} 0 0 ${f < 0.5 ? 0 : 1} 0 ${-R}Z`;
}

/** 细牙：刚开始的时候也要看得见一点点亮 */
const shown = (f: number): number => Math.max(0.035, Math.min(1, f));

/** 小月亮：场次、首页那一条、任务上的「试炼中」 */
export const MoonDot = ({ f, size = 18, on = 'currentColor', off = 'rgba(255,255,255,0.22)', className }: {
  f: number; size?: number; on?: string; off?: string; className?: string;
}) => (
  <svg width={size} height={size} viewBox="-10 -10 20 20" aria-hidden className={className} style={{ display: 'block', flex: 'none' }}>
    <circle r="9" fill={off} />
    {f > 0 && <path d={litPath(9, shown(f))} fill={on} />}
  </svg>
);

const CRATERS: ReadonlyArray<readonly [number, number, number]> = [
  [0.55, -0.32, 0.17], [0.72, 0.22, 0.12], [0.3, 0.56, 0.2], [0.28, -0.66, 0.09], [-0.42, -0.3, 0.2], [-0.2, 0.36, 0.26], [0.1, -0.1, 0.12], [-0.66, 0.2, 0.1],
];

/** 大月亮。撑满父容器，靠 align 决定贴哪边（装不下就等比缩小） */
export const BigMoon = ({ f, tilt = -24, align = 'xMaxYMax', className, style, children }: {
  f: number; tilt?: number; align?: string; className?: string; style?: CSSProperties;
  /** 停在月亮前面的东西：跟月亮用同一套格子（半径 100），屏幕怎么变都不会跑偏 */
  children?: ReactNode;
}) => {
  const id = useId().replace(/:/g, '');
  const d = litPath(100, shown(f));
  return (
    <svg viewBox="-108 -108 216 216" preserveAspectRatio={`${align} meet`} aria-hidden className={className} style={{ display: 'block', overflow: 'visible', ...style }}>
      <defs>
        <radialGradient id={`${id}g`}>
          <stop offset="0" style={{ stopColor: 'var(--moon-glow)' }} stopOpacity=".34" />
          <stop offset=".55" style={{ stopColor: 'var(--moon-glow)' }} stopOpacity=".13" />
          <stop offset="1" style={{ stopColor: 'var(--moon-glow)' }} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}l`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--moon-lit-a)' }} />
          <stop offset="1" style={{ stopColor: 'var(--moon-lit-b)' }} />
        </linearGradient>
        <clipPath id={`${id}c`}><path d={d} /></clipPath>
      </defs>
      <circle r="176" fill={`url(#${id}g)`} />
      <g transform={`rotate(${tilt})`}>
        <circle r="100" style={{ fill: 'var(--moon-dark)' }} />
        <circle r="100" fill="none" style={{ stroke: 'var(--moon-rim)' }} strokeWidth="1" />
        <g style={{ fill: 'var(--moon-pit)' }} opacity=".75">{CRATERS.map(([x, y, r]) => <circle key={`${x}${y}`} cx={x * 100} cy={y * 100} r={r * 100} />)}</g>
        <path d={d} fill={`url(#${id}l)`} />
        <g clipPath={`url(#${id}c)`} style={{ fill: 'var(--moon-mare)' }} opacity=".34">{CRATERS.map(([x, y, r]) => <circle key={`${x}${y}`} cx={x * 100} cy={y * 100} r={r * 100} />)}</g>
      </g>
      {children}
    </svg>
  );
};

/** 一把星星：同一个种子每次都落在同样的地方 */
export const Stars = ({ n = 46, seed = 77, className }: { n?: number; seed?: number; className?: string }) => {
  const list = useMemo(() => {
    let s = seed;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    return Array.from({ length: n }, () => ({ x: r() * 100, y: r() * 100, r: 0.5 + r() * 1.2, o: 0.25 + r() * 0.6 }));
  }, [n, seed]);
  return (
    <svg aria-hidden className={className} width="100%" height="100%" style={{ display: 'block' }}>
      {list.map((s, i) => <circle key={i} cx={`${s.x.toFixed(2)}%`} cy={`${s.y.toFixed(2)}%`} r={s.r.toFixed(2)} fill="var(--tn-star, #dff6ff)" opacity={s.o.toFixed(2)} />)}
    </svg>
  );
};

/** 白天那两页的蓝底板：夜空（颜色在 setup.css 的 .bd-night） */
export const NightBed = () => <em className="bd-sky"><Stars n={54} seed={19} /></em>;

let noiseUrl: string | null = null;
/** 电视雪花：现画一小张 128×128 的噪点，平铺。一次画好一直用；画不了（没有 canvas）就没有雪花 */
export function tvNoise(): string {
  if (noiseUrl !== null) return noiseUrl;
  noiseUrl = '';
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    if (g) {
      const img = g.createImageData(128, 128);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() < 0.5 ? Math.random() * 70 : 130 + Math.random() * 125;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      noiseUrl = c.toDataURL('image/png');
    }
  } catch { /* 就当信号很好 */ }
  return noiseUrl;
}

/**
 * 连续的一轮：第几场走到哪了。蓝 / 粉 / 自定义是小月亮，黄是实心圆，红是星。
 * cur = 正在走的那一场的进度；歇着的时候传 0（只有已经过了的亮着）。
 */
export const RoundMarks = ({ skin, done, total, cur, size = 18 }: { skin: string; done: number; total: number; cur: number; size?: number }) => (
  <>
    {Array.from({ length: total }, (_, i) => {
      const f = i < done ? 1 : i === done ? cur : 0;
      if (skin === 'p5') {
        const on = i < done, now = i === done && cur > 0;
        return (
          <svg key={i} width={size + 1} height={size + 1} viewBox="0 0 24 24" aria-hidden style={{ display: 'block', flex: 'none' }}>
            <polygon points={starPts(12, 12, 11)} fill={on ? 'var(--tn-mark)' : now ? 'var(--k5-red, #d40010)' : 'none'} stroke="var(--tn-mark)" strokeOpacity={on || now ? 1 : 0.55} strokeWidth="2" />
          </svg>
        );
      }
      return <MoonDot key={i} f={skin === 'p4' && f > 0 ? 1 : f} size={size} on={skin === 'p4' && i === done ? 'var(--tn-mark-now, #f9a11b)' : 'var(--tn-mark)'} off="var(--tn-mark-off)" />;
    })}
  </>
);
