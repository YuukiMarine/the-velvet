/**
 * P4R 的大圆环：黄色铺满，中间挖一个很大的圆洞，洞边由里到外是「半透明黄 → 细黄 → 红 → 白」。
 * 进场分两段：右下角先冒出一个黄圆盖满屏幕，圆洞再从右边开出来，停成左下角的一道大弧。
 */
const clamp = (x: number) => Math.max(0, Math.min(1, x));

/** 停稳时的圆：过左边 (0, top)、右边 (w, top + drop)，往左下鼓 */
export const restRing = (w: number, top: number, drop: number) => {
  const c = Math.hypot(w, drop), s = c * 0.088, r = (c * c / 4 + s * s) / (2 * s), k = (r - s) / c;
  return { x: w / 2 + drop * k, y: top + drop / 2 - w * k, r };
};

/** k：0 → 1 的进场进度；boxTop：内容块顶边（弧从它上面一截开始） */
export const drawRing = (ctx: CanvasRenderingContext2D, w: number, h: number, boxTop: number, k: number, css: CSSStyleDeclaration) => {
  const v = (n: string, d: string) => css.getPropertyValue(n).trim() || d;
  const face = v('--c4-face', '#fdf200'), rest = restRing(w, boxTop - 58, w * 0.3);
  ctx.clearRect(0, 0, w, h);
  const grow = clamp(k / 0.34), open = clamp((k - 0.24) / 0.76), e = 1 - (1 - open) ** 3;
  ctx.fillStyle = face;
  if (grow < 1) { ctx.beginPath(); ctx.arc(w * 0.86, h * 0.9, Math.hypot(w, h) * 1.05 * grow * grow, 0, 7); ctx.fill(); } else ctx.fillRect(0, 0, w, h);
  if (!open) return;
  const x = w * 1.04 + (rest.x - w * 1.04) * e, y = h * 0.4 + (rest.y - h * 0.4) * e, r = Math.max(1, rest.r * e);
  ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.restore();
  const band = (off: number, lw: number, color: string) => { ctx.beginPath(); ctx.arc(x, y, Math.max(1, r + off), 0, 7); ctx.lineWidth = lw; ctx.strokeStyle = color; ctx.stroke(); };
  band(15, 13, v('--c4-white', '#ffffff')); band(6.5, 5, v('--c4-red', '#e2000f')); band(2, 4, v('--c4-rim', '#ffe600')); band(-13, 26, v('--c4-veil', 'rgba(250, 226, 0, .3)'));
};
