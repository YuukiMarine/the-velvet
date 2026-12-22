/**
 * P3R 的水花：一束束水柱从上往下砸开，边缘是赛璐璐那种硬边，外面一层青、里面一层近白、最里面全白，四周甩出气泡圈。
 * 对着官方预告片里主菜单打开的那一秒逐帧描的节奏：砸下来约 0.12 秒，撑住约 0.2 秒，再从中间裂开、变淡。
 * 只画形状，不管时间：p 从 0 到 1。形状由固定种子算出来，每次都一样。
 */
const rand = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const ease = (x: number) => 1 - (1 - x) ** 3;
const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** 每束：横向位置、宽（都按屏宽）、长（按屏高）、晚多少开始 */
const JETS: Array<[x: number, w: number, len: number, late: number]> = [
  [0.46, 0.36, 1.1, 0], [0.15, 0.27, 0.86, 0.03], [0.79, 0.34, 0.98, 0.02], [1.0, 0.2, 0.62, 0.06], [-0.02, 0.18, 0.6, 0.07], [0.62, 0.12, 0.66, 0.06],
];
/** 柱尖上挂着的泡沫团：每束七个圆，挤在一起 */
const PUFFS = JETS.flatMap((_, j) => Array.from({ length: 8 }, (_v, i) => ({ j, dx: (rand(j * 40 + i) - 0.5) * 0.3, dy: (rand(j * 40 + i + 11) - 0.62) * 0.2, r: 0.026 + rand(j * 40 + i + 23) * 0.058 })));
const DROPS = Array.from({ length: 62 }, (_, i) => ({ x: rand(i), y: rand(i + 80), r: 0.008 + rand(i + 160) ** 2.2 * 0.062, vx: rand(i + 240) - 0.5, vy: rand(i + 320), ring: rand(i + 400) > 0.5, late: rand(i + 480) * 0.18 }));

export interface SplashInk { rim: string; foam: string; core: string }

/** 一束水柱的轮廓：上宽下尖，边缘是一鼓一鼓的泡沫，不是光滑的锥子 */
const column = (ctx: CanvasRenderingContext2D, cx: number, lean: number, half: number, len: number, seed: number, wob: number) => {
  const N = 15, pts: Array<[number, number]> = [];
  for (let s = 0; s < 2; s++) for (let i = 0; i <= N; i++) {
    const j = s ? N - i : i, k = j / N, body = 1 - k ** 2.6 * 0.94;
    // 大起伏（整束歪着走）+ 小起伏（边上的泡沫），越往下小起伏越碎
    const n = Math.sin(k * 7.5 + seed * 1.7 + s * 2.1) * 0.16 + (rand(seed * 31 + s * 57 + j) - 0.5) * wob * (0.45 + k * 0.7);
    pts.push([cx + lean * k * k + Math.sin(k * 5 + seed) * half * 0.12 + (s ? 1 : -1) * half * Math.max(0.02, body + n * (k > 0.97 ? 0.1 : 1)), k * len - 12]);
  }
  ctx.beginPath();
  ctx.moveTo((pts[0][0] + pts[pts.length - 1][0]) / 2, -12);
  for (let i = 0; i < pts.length; i++) { const [x, y] = pts[i], [nx, ny] = pts[(i + 1) % pts.length]; ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2); }
  ctx.closePath();
};

/** p：0 → 1 是一整次「砸下、撑住、裂开」。flood 开着时不裂开，把整屏灌满（转场盖住旧页用） */
export const drawSplash = (ctx: CanvasRenderingContext2D, w: number, h: number, p: number, ink: SplashInk, flood = false) => {
  const fade = flood ? 1 : 1 - clamp((p - 0.5) / 0.5) ** 1.3;
  if (fade <= 0) return;
  const jet = JETS.map(([x, jw, len, late]) => {
    const k = ease(clamp((p - late) / 0.24)), spread = (x - 0.5) * w * 0.3 * k;
    const thin = flood ? 1 + clamp((p - 0.24) / 0.5) * 2.6 : 1 - clamp((p - 0.42) / 0.5) * 0.66;
    return { k, x: x * w, spread, half: jw * w * 0.5 * thin * (0.5 + 0.5 * k), len: h * len * k * (flood ? 1 + clamp((p - 0.3) / 0.4) : 1) };
  });
  const puffs = (color: string, grow: number) => {
    ctx.fillStyle = color;
    for (const q of PUFFS) {
      const j = jet[q.j], pop = ease(clamp((p - 0.05) / 0.2)) * (1 - clamp((p - 0.36) / 0.34) ** 1.5);
      if (j.k <= 0 || pop <= 0) continue;
      ctx.beginPath(); ctx.arc(j.x + j.spread + q.dx * w * (0.5 + p * 1.5), j.len * 0.9 + (q.dy - p * 0.06) * h, q.r * w * pop + grow, 0, 7); ctx.fill();
    }
  };
  ctx.globalAlpha = fade;
  puffs(ink.rim, Math.max(2, w * 0.008));
  ctx.fillStyle = ink.rim;
  ctx.globalAlpha = 0.6 * fade;
  jet.forEach((j, i) => { if (j.k > 0) { column(ctx, j.x + w * 0.012, j.spread, j.half * 1.14, j.len * 1.01, i * 7 + 3, 0.5); ctx.fill(); } });
  ctx.globalAlpha = fade;
  ctx.fillStyle = ink.foam;
  jet.forEach((j, i) => { if (j.k > 0) { column(ctx, j.x, j.spread, j.half, j.len, i * 7 + 3, 0.5); ctx.fill(); } });
  puffs(ink.foam, 0);
  // 最里面那道白往下渐隐，没有硬边
  const glow = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  glow.addColorStop(0, ink.core); glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  jet.slice(0, 3).forEach((j, i) => { if (j.k > 0) { column(ctx, j.x, j.spread, j.half * 0.62, j.len * 0.8, i * 7 + 3, 0.35); ctx.fill(); } });
  // 裂开：每束中间掏一条越来越宽的缝，剩下的就成了几缕
  if (!flood && p > 0.42) {
    ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.globalAlpha = 1;
    jet.forEach((j, i) => { column(ctx, j.x + j.spread * 0.3 + (i % 2 ? 1 : -1) * j.half * 0.24, j.spread, JETS[i][1] * w * 0.42 * clamp((p - 0.42) / 0.4), j.len * 1.24, i * 13 + 5, 0.9); ctx.fill(); });
    ctx.restore();
  }
  for (const d of DROPS) {
    const k = clamp((p - d.late) / (1 - d.late));
    if (k <= 0) continue;
    const e = ease(k), x = (0.5 + (d.x - 0.5) * (0.5 + e * 0.9) + d.vx * 0.12 * e) * w, y = (0.2 + d.y * 0.7 + d.vy * 0.28 * e) * h, r = d.r * w * (0.4 + 0.6 * ease(clamp(k * 3)));
    ctx.globalAlpha = (1 - k ** 2.2) * 0.92;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.82 + d.vx * 0.3), d.vx * 3, 0, 7);
    if (d.ring && r > 4) { ctx.strokeStyle = ink.foam; ctx.lineWidth = Math.max(1.5, r * 0.24); ctx.stroke(); }
    else { ctx.fillStyle = d.vx > 0.2 ? ink.rim : ink.foam; ctx.fill(); }
  }
  ctx.globalAlpha = 1;
};

/** 从样式变量里读当前皮的水色（蓝 / 粉 / 夜间各一套，写在 sea.css） */
export const splashInk = (el: Element = document.documentElement): SplashInk => {
  const css = getComputedStyle(el), v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return { rim: v('--sea-1', '#1adffe'), foam: v('--sea-foam', '#b8fbff'), core: v('--sea-core', '#ffffff') };
};
