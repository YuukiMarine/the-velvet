/**
 * P3R 的水从上面泼下来：进主菜单那一下、换到蓝频道那道幕都用它。
 * 节奏照官方预告片里主菜单打开的那一秒：一上来就泼了大半屏，前沿冲到底只要 0.15 秒上下，后面的水慢慢退下去。
 * 12-27 按作者的意思重画：原来是一束束挂满泡沫团的水柱，太碎；现在和底栏切页那道浪是同一种水——青、蓝、深蓝三层平涂，
 * 前沿几道大起伏，最边上一条细白沫，只带两个气泡。
 * 只画形状，不管时间：p 从 0 到 1。
 */
const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** 先快后慢 */
const rush = (x: number, n = 2.6) => 1 - (1 - clamp(x)) ** n;

export interface SplashInk { rim: string; foam: string; core: string; mid: string; deep: string }

/** 水边：横着一道，几个大起伏；amp 是起伏多高，slip 让每一层错开 */
const edge = (w: number, y: number, amp: number, slip: number): Array<[number, number]> => Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [w * (t * 1.1 - 0.05), y + amp * (0.62 * Math.sin(t * 5.2 + slip) + 0.38 * Math.sin(t * 9.4 - slip * 1.7) + 0.5 * Math.sin(t * Math.PI))]; });
const along = (ctx: CanvasRenderingContext2D, p: Array<[number, number]>, start: boolean) => { if (start) ctx.moveTo(...p[0]); else ctx.lineTo(...p[0]); for (let i = 1; i < p.length - 1; i++) ctx.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); ctx.lineTo(...p[p.length - 1]); };

/** p：0 → 1 是一整次「泼下来、退干净」。flood 开着时不退，把整屏灌满（转场盖住旧页用） */
export const drawSplash = (ctx: CanvasRenderingContext2D, w: number, h: number, p: number, ink: SplashInk, flood = false) => {
  const amp = h * 0.05, front = -amp * 2 + (h + amp * 5 + h * 0.24) * rush(p / (flood ? 0.5 : 0.42)), slip = 0.6 + p * 2.4;
  /** 后沿：水退下去的那条边。灌满时没有 */
  const back = flood ? -amp * 4 : -amp * 3 + (h + amp * 7) * rush((p - 0.24) / 0.76, 1.9);
  if (back >= front) return;
  const sheet = (fill: string, low: number, high: number, lag: number) => {
    if (high >= low) return;
    ctx.fillStyle = fill; ctx.beginPath(); along(ctx, edge(w, low, amp, slip + lag), true); along(ctx, edge(w, high, amp * 0.8, slip + lag + 1.9).reverse(), false); ctx.closePath(); ctx.fill();
  };
  const thick = front - back, step = Math.min(h * 0.1, thick * 0.24);
  sheet(ink.foam, front, back - h * 0.01, 0);
  sheet(ink.rim, front - h * 0.012, back, 0.04);
  sheet(ink.mid, front - step, back + step * 0.12, 0.5);
  sheet(ink.deep, front - step * 2.1, back + step * 0.5, 1.1);
  for (const [x, r, late] of [[0.68, 0.026, 0.02], [0.24, 0.015, 0.07]]) {
    const k = clamp((p - late) / 0.5), f = r * w * clamp(k * 6) * (1 - clamp((k - 0.6) / 0.4)); if (f < 0.8) continue;
    const y = front + h * (0.03 + 0.08 * k); ctx.strokeStyle = ink.foam; ctx.lineWidth = Math.max(1.5, f * 0.2); ctx.beginPath(); ctx.arc(w * x, y, f, 0, 7); ctx.stroke();
  }
};

/** 从样式变量里读当前皮的水色（蓝 / 粉 / 夜间各一套，写在 sea.css） */
export const splashInk = (el: Element = document.documentElement): SplashInk => {
  const css = getComputedStyle(el), v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return { rim: v('--sea-0', '#21e2ff'), foam: v('--sea-foam', '#b8fbff'), core: v('--sea-core', '#ffffff'), mid: v('--sea-1', '#0fa3f2'), deep: v('--sea-3', '#0834c4') };
};
