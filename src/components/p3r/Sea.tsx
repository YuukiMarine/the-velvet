/**
 * P3R 的「海」：从水面往下看，越深越暗。主菜单、开屏这类整屏演出共用。
 * 水面的光斑是现算的（没有贴图），低分辨率画好再放大，每秒八帧，进来半秒以后才开始动——刚换页那会儿手机正忙；
 * 弹层盖上来、页面切到后台、动效关着时只画一帧。光柱和碎片不动：会动的东西每个都要单独占一层显存，还逼着它前面的字也各占一层。
 */
import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { useAnyOverlayOpen } from '@/ui/overlayPause';
import './sea.css';
import { usePageLive } from '@/ui/pageLive';
const W = 200, H = 84, TAU = Math.PI * 2;
const LUT = Float32Array.from({ length: 1024 }, (_, i) => Math.sin((i / 1024) * TAU));
const sin = (a: number) => LUT[((a * 162.97466) | 0) & 1023];
const cos = (a: number) => sin(a + Math.PI / 2 + TAU * 64);

/** 一帧水面：y 越往下越远（透视压扁），亮的地方是几层波叠起来的焦线 */
const paint = (ctx: CanvasRenderingContext2D, img: ImageData, t: number) => {
  const d = img.data;
  let o = 0;
  for (let y = 0; y < H; y++) {
    const depth = 1 / (0.16 + ((H - y) / H) * 1.05), fade = Math.min(1, (H - y) / (H * 0.5));
    const v = depth * 5.2;
    for (let x = 0; x < W; x++) {
      const u = ((x - W / 2) / W) * depth * 6.4;
      let i = u, j = v, c = 0;
      for (let n = 1; n < 4; n++) {
        const s = t * (1.15 - 0.42 * n) + 400;
        const i2 = u + cos(s - i + 60) + sin(s + j + 60);
        j = v + sin(s - j + 60) + cos(s + i + 60);
        i = i2;
        const a = u / (sin(i + s + 60) * 180 + 0.001), b = v / (cos(j + s + 60) * 180 + 0.001);
        c += 0.022 / Math.sqrt(a * a + b * b + 0.00002);
      }
      const l = Math.min(1, Math.max(0, c - 0.32) * 0.95);
      d[o] = 120 + l * 135; d[o + 1] = 245; d[o + 2] = 255; d[o + 3] = l * l * 255 * fade;
      o += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
};

/** 水里悬着的碎片：位置、大小、颜色、角度都定死 */
const BITS: Array<[left: number, top: number, size: number, tone: number, rot: number, shape: number]> = [
  [8, 64, 13, 0, 40, 0], [38, 22, 8, 1, 120, 1], [58, 31, 13, 1, 200, 0], [47, 76, 8, 0, 95, 1], [66, 12, 7, 2, 20, 2], [90, 25, 16, 0, 300, 1], [95, 58, 11, 1, 160, 2],
];

export const Sea = ({ live = true, className = '', style, stairs = true }: { live?: boolean; className?: string; style?: CSSProperties; stairs?: boolean }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const covered = useAnyOverlayOpen();
  const shown = usePageLive(), run = live && shown && !covered;
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(W, H);
    paint(ctx, img, performance.now() / 1000);
    if (!run) return;
    let tick = 0;
    const wait = window.setTimeout(() => { tick = window.setInterval(() => { if (!document.hidden) paint(ctx, img, performance.now() / 1000); }, 125); }, 500);
    return () => { clearTimeout(wait); clearInterval(tick); };
  }, [run]);
  return (
    <div aria-hidden className={`sea ${className}`} data-still={run ? undefined : ''} style={style}>
      <i className="sea-ray" /><i className="sea-ray sea-ray2" />
      {stairs && (
        <svg className="sea-stairs" viewBox="0 0 390 520" preserveAspectRatio="xMidYMax slice">
          {Array.from({ length: 15 }, (_, i) => {
            const k = (i / 14) ** 1.55, y = 40 + k * 480, half = 24 + k * 236, h = 5 + k * 34;
            return <g key={i} opacity={0.35 + k * 0.5}><path d={`M${212 - half} ${y}H${212 + half}V${y + h * 0.42}H${212 - half}Z`} className="sea-tread" /><path d={`M${212 - half} ${y + h * 0.42}H${212 + half}V${y + h}H${212 - half}Z`} className="sea-riser" /></g>;
          })}
          <path className="sea-wall" d="M186 40 0 420V300L174 26ZM238 40 390 360V250L250 26Z" />
          <path className="sea-pillar" d="M318 0h34l-3 14v196l7 12v10h-42v-10l7-12V14Z" />
        </svg>
      )}
      {BITS.map(([left, top, size, tone, rot, shape], i) => (
        <i key={i} className={`sea-bit sea-bit${shape} sea-tone${tone}`} style={{ left: `${left}%`, top: `${top}%`, width: size, height: size * 1.3, transform: `rotate(${rot}deg)` }} />
      ))}
      {/* 会动的放最后：它单独占一层，排在它后面的就都得另起一层 */}
      <canvas ref={ref} width={W} height={H} className="sea-top" />
    </div>
  );
};
