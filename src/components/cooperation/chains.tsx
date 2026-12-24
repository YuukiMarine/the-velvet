/**
 * P5R 协力者升级那一屏的锁链：灰色、粗黑边、像剪刀剪出来的。
 * 正对着的一节是歪四边形的环，侧着的一节是一根两头削尖的条；一环一条交替着画，后画的压在前面，就穿起来了。
 * 顶点按序号抖一点：同一节每次都一个样。
 */
const jitter = (seed: number, k: number): number => { const s = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return (s - Math.trunc(s)) * 2; };
const poly = (p: [number, number][]) => `M${p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;

/** 环：中心，两条半轴，铁有多粗 */
export const ring = (cx: number, cy: number, ux: number, uy: number, vx: number, vy: number, t: number, seed = 1): string => {
  const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy), a = 1 - t / lu, b = 1 - t / lv, w = t * 0.12, c = 0.16, d = (c * lu) / lv;
  const at = ([s, r]: number[], ku: number, kv: number, k: number): [number, number] => [cx + s * ux * ku + r * vx * kv + jitter(seed, k) * w, cy + s * uy * ku + r * vy * kv + jitter(seed, k + 9) * w];
  return poly([[-1, d - 1], [c - 1, -1], [1 - c, -1], [1, d - 1], [1, 1 - d], [1 - c, 1], [c - 1, 1], [-1, 1 - d]].map((p, k) => at(p, 1, 1, k)))
    + poly([[-1, -1], [-1, 1], [1, 1], [1, -1]].map((p, k) => at(p, a, b, k + 10)));
};
/** 条：中心，半长（带方向），半粗 */
export const bar = (cx: number, cy: number, ux: number, uy: number, t: number, seed = 1): string => {
  const l = Math.hypot(ux, uy), nx = (-uy / l) * t, ny = (ux / l) * t, w = t * 0.16;
  return poly([[-1, 0.1], [-0.86, -1], [0.8, -0.86], [1, -0.1], [0.84, 1], [-0.78, 0.9]].map(([s, r], k): [number, number] => [cx + s * ux + r * nx + jitter(seed, k) * w, cy + s * uy + r * ny + jitter(seed, k + 9) * w]));
};

/** 一串：每节先画一圈黑边，再填灰 */
export const Links = ({ links, edge = 11, className }: { links: string[]; edge?: number; className?: string }) => (
  <g className={className} fill="var(--rk5-iron, #4a4a4a)" fillRule="evenodd" strokeLinejoin="bevel">
    {links.map((d, i) => <g key={i}><path d={d} stroke="#000" strokeWidth={edge} /><path d={d} /></g>)}
  </g>
);

/** P5R 的 MAX：A 中间那个洞是一颗星。lit 用的是字的颜色 */
export const MaxStar = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 78 40" role="img" aria-label="MAX">
    <g transform="translate(1 11) rotate(-8)">
      {[1, 0].map((k) => (
        <g key={k} fill={k ? '#000' : 'currentColor'} stroke={k ? '#000' : 'none'} strokeWidth="7" strokeLinejoin="miter" strokeMiterlimit="2">
          <path d="M1 29 7 3h7l2.500 12L23 3h7.500L25 29h-7l3.200-14-6 10.500h-3L10 15 7.600 29Z" /><path d="M27 29 40 3h7.500l1.800 26h-7l-.2-4.300h-6.300L33.800 29Z" /><path d="m47 29 9.700-13.400L51.500 3h7l2.700 7.300L66.300 3h7.900l-9.900 12.600L69.700 29h-7.300l-2.900-8L54.700 29Z" />
        </g>
      ))}
      <path d="m41.600 10.800 1.200 4.300 4.500-.2-3.700 2.600 1.600 4.200-3.500-2.800-3.700 2.600 1.500-4.300-3.500-2.800 4.500.1Z" fill="#000" />
    </g>
  </svg>
);
