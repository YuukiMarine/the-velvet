/**
 * 每一页在三个世界里怎么摆、怎么动（第 38 批 bb）。
 *
 * 位置都写成「设计稿上的高度 + 屏高差 × 跟多少」，和 stage.css 里的 top 用同一组数：矮屏上布景和字一起往上收，不会各走各的。
 * 屋顶碰到字就把城缩小一点（fitTown）。
 */
import type { PageKey, World, YearWords } from './words';
import { W, clamp, type View } from './art/kit';
import { type YearModel, litUpTo } from './art/model';
import type { SceneBit } from './art/scene';
import { skyKeys, type SeaSkin } from './art/sea';
import { type TextBox, type Town, fitTown, streakCam } from './art/town';
import { cityTop } from './art/city';
import { GROW_X, growTip } from './art/figures';
import { streetTop } from './art/street';
import { redTop } from './art/redtown';
import { type Cue, type Hand, type SceneSet, type SkinId, worldOf } from './show';

export interface SceneCtx { skin: SkinId; M: YearModel; w: YearWords; V: View; town: Town }

const pad2 = (n: number): string => String(n).padStart(2, '0');
export const clockText = (n: number): string => { const m = Math.round(n) % 1440; return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`; };
const MID = { tcx: W / 2, sx: W / 2 };
/** 图形随屏高缩多少：最矮的屏八成 */
export const figK = (V: View): number => clamp(1 + (V.dk * 0.2) / 124, 0.78, 1.06);

/** 五项长成的那张图摆在哪、多大、名字离多远 */
export function growPlace(world: World, V: View): { gy: number; gk: number; extra: number } {
  if (world === 'tv') { // 标题底下（200）到那块板子（572，和 stage.css 的 .pan 是同一个数）之间都给星：上下各留一条名牌的地方，矮屏跟着收
    const room = 572 + V.dk * 0.85 - 200 - 78, gk = Math.min(1.1 + Math.max(0, V.dk) * 0.0008, room / 249);
    return { gy: 241 + 131 * gk + (room - 249 * gk) / 2, gk, extra: 0 };
  }
  const [gy, extra] = world === 'sea' ? [372, 34] : [398, 18];
  return { gy: gy + V.dk * (V.dk < 0 ? 0.28 : 0.35), gk: figK(V) * (world === 'sea' && V.dk < 0 ? 1 + V.dk * 0.0005 : 1), extra };
}
/** 第 i 项的名字写在哪（名牌正中，版面坐标）。half = 名牌半宽：名字是客人自己起的，长短不一定 */
export function growLabel(world: World, M: YearModel, i: number, V: View, half: number): { left: number; top: number } {
  const { gy, gk: k, extra } = growPlace(world, V), [x, y] = growTip(M, i, extra, world);
  // 往左还是往右；底下那两块别碰到一起；太靠边就往里收
  const low = i === 2 || i === 3, side = i === 0 ? 0 : i < 3 ? 1 : -1, wide = Math.abs(x) * k;
  const put = (dx: number, top: number, rim: number) => ({ left: clamp(GROW_X + side * (low ? Math.max(dx, half + 6) : dx), half + rim, W - half - rim), top });
  if (world === 'tv') { // 星的尖不能给名牌盖住：上头三个角的写在尖上面，底下两个的写在尖下面（影子也让开）；头顶那块总比两边的高一头
    const lid = (j: number): number => growTip(M, j, extra, world)[1] * k - 28;
    return put(wide + (low ? 6 : 24), gy + (low ? y * k + 20 + 12 * k : side ? lid(i) : Math.min(y * k - 24, lid(1) - 30, lid(4) - 30)), 8);
  }
  const q = Math.max(1, 64 / (Math.hypot(x, y) || 1)); // 离圆心太近就往外推一点
  return put(wide * q, gy + y * q * k, 4);
}

/** 来过的日子：一天一天点过去，数字跟着亮的窗走 */
function countDays(h: Hand, M: YearModel, total: number, at: number, d: number, ease?: string): void {
  const e = h.q('.num b'), all = Math.max(1, litUpTo(M, M.days.length));
  h.run(0, M.days.length, at, d, n => { h.S.lit = n; if (e) e.textContent = String(Math.round((total * litUpTo(M, n)) / all)); }, ease);
}
/** 没断过的一段：线连到哪儿，数字就到哪儿 */
function countStreak(h: Hand, wins: number, total: number, at: number, d: number, ease?: string): void {
  const e = h.q('.num b');
  h.run(0, 1, at, d, q => { h.S.th = q * wins; if (e) e.textContent = String(Math.floor(q * total + 0.001)); }, ease);
}
/** 努力的痕迹：一个月一圈 */
function countMonths(h: Hand, M: YearModel, w: YearWords, at: number, d: number, ease?: string): void {
  const mo = h.q('.mon b'), a = M.rings ? M.firstRing - 1 : 0, b = M.rings ? M.lastRing : 12;
  h.run(a, b, at, d, n => { h.S.growM = n; if (mo) mo.textContent = String(clamp(Math.ceil(n - 0.02), a + 1, b)); }, ease);
  h.num('.num b', w.growth.num, at, d, n => `+${Math.round(n)}`, ease ?? 'power1.inOut');
}
/** 快进：中间那些短句从下往上掠过去，右下角的日期跟着走。返回放了多久（没有短句就是 0） */
function fastForward(h: Hand, w: YearWords, at: number, world: World): number {
  const fl = h.qa('.fl'), run = h.q('.run'), { first, last } = w.memory;
  if (!fl.length || !last) return 0;
  const D = clamp(fl.length * 0.3, 1.5, 4.4), a = new Date(`${first.date}T12:00:00`).getTime(), b = new Date(`${last.date}T12:00:00`).getTime();
  // 掠过去的地方：第一条底下，到右下角的日期为止（第一条有长有短，得现量）
  const flow = h.q('.flow'), ends = h.q('.ends'), e1 = h.q('.e1');
  if (flow && ends && e1 && run) {
    const top = ends.offsetTop + e1.offsetTop + e1.offsetHeight + 16;
    flow.style.top = `${top}px`;
    flow.style.height = `${Math.max(200, run.offsetTop - (world === 'red' ? 0 : 36) - top)}px`;
  }
  const tall = flow?.offsetHeight ?? 440;
  if (run) {
    h.fromTo([run], { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2 }, at - 0.1);
    h.run(a, b, at, D, n => { const d = new Date(n); run.textContent = `${d.getMonth() + 1}/${d.getDate()}`; }, 'sine.inOut');
    h.tw([run], { autoAlpha: 0, duration: 0.25 }, at + D);
  }
  const life = world === 'red' ? 1.05 : 1.15;
  fl.forEach((e, i) => {
    const t = at + (i / fl.length) * (D - 0.75);
    let x0 = 0, x1 = 0;
    if (world === 'red') { // 纸条左右甩：长的少晃、短的多晃，都不出屏
      const sp = (W - e.offsetWidth) / 2, s = i % 2 ? 1 : -1, r = clamp(sp - 14, 0, 54), mid = sp - e.offsetLeft + clamp((((i * 37) % 5) - 2) * 14, -sp + 14 + r, Math.max(-sp + 14 + r, sp - 14 - r));
      x0 = mid + s * r; x1 = mid - s * r;
    } else { // 长句子往左挪；还放不下就把字收小，不出屏
      const over = e.offsetLeft + e.offsetWidth - (W - 22), dx = clamp(over, 0, Math.max(0, e.offsetLeft - 22));
      x0 = x1 = -dx;
      if (over > dx) e.style.fontSize = `${((parseFloat(getComputedStyle(e).fontSize) * (W - 44)) / e.offsetWidth).toFixed(1)}px`;
    }
    h.fromTo([e], { y: tall - 20, x: x0, opacity: 0 }, { y: -40, x: x1, duration: life, ease: 'none', immediateRender: true }, t);
    h.tw([e], { opacity: 1, duration: 0.2, ease: 'none' }, t + 0.05);
    h.tw([e], { opacity: 0, duration: 0.3, ease: 'none' }, t + life - 0.34);
  });
  return D;
}
/** 翻牌 */
const flip = (h: Hand, at: number, d: number, ease: string): void => { h.fromTo('.cd', { rotationY: 180 }, { rotationY: 360, duration: d, ease }, at); };

// ── 蓝 / 粉 / 自定义：一整夜的海 ─────────────────────────────────────────

function seaScenes({ skin, M, w, V, town: T }: SceneCtx): SceneSet {
  const y = (a: number, k: number): number => a + V.dk * k, days = M.days.length, gk = figK(V), gp = growPlace('sea', V);
  const num = (n: number, bottom: number): TextBox => ({ x0: 0, x1: 16 + String(n).length * 68 + 48, y: bottom });
  const night: SceneBit & { sky: 'night' } = { sky: 'night', stars: 0.8, lit: days };
  const dy = y(514, 0.32), sy = y(694, 1), ny = y(520, 0.2), wy = y(560, 0.55), sc = streakCam(T);
  const wx = w.weather.focus;
  const inn = (h: Hand, at = 0) => h.inn('.tag', at).inn('.lead span', at + 0.12, { stagger: 0.16 });
  return {
    cover: {
      to: { sky: 'dusk', town: 0, y0: 1, sun: 0.9, sunX: 322, sunY: 176, sunR: 27, sy: y(470, 0.5) },
      pre: { d0: 0, d1: 0, d2: 0, d3: 0, sun: 0.4 },
      play(h) {
        h.to({ sun: 0.9 }, 0, 1.6);
        for (let i = 0; i < 4; i++) h.to({ [`d${i}`]: 1 }, 0.35 + i * 0.17, 1.25, 'back.out(1.35)');
        h.inn('.tag', 0.15).inn('.lead span', 0.3, { stagger: 0.28 }).inn('.below span', 1.6, { stagger: 0.2 }).inn('.go', 2.2, { x: 80 }).inn('.tiny', 2.5);
      },
    },
    days: {
      to: { ...night, ma: 1, mx: 322, my: 104, mr: 25, mf: 0.24, mlabel: 1, sy: dy, cat: 1, ...fitTown(T, cityTop, dy, [num(w.days.num, 300)], 1, () => MID) },
      pre: { rise: 0, lit: 0, ma: 0, stars: 0, mlabel: 0 },
      play(h) {
        h.to({ ma: 1, stars: 0.8 }, 0, 1.4);
        inn(h).to({ rise: 12.6 }, 0.5, 2.7, 'power1.inOut').to({ mlabel: 1 }, 0.9, 0.6);
        countDays(h, M, w.days.num, 0.8, 3);
        h.inn('.num', 0.75).inn('.s1', 3.4).inn('.s2', 3.6).inn('.key', 3.8);
      },
    },
    streak: w.streak.thread ? {
      cam: 1.7, live: ['th', 'dim'],
      to: { ...night, ma: 0.9, mx: 330, my: 108, mr: 22, mf: 0.24, dim: 1, th: T.streak.length, sy, ...fitTown(T, cityTop, sy, [num(w.streak.num, 306), { x0: 0, x1: 250, y: 196 }], sc.max, sc.cam) },
      pre: { th: 0, dim: 0 },
      play(h) {
        inn(h).to({ dim: 1 }, 0.3, 1.1);
        countStreak(h, T.streak.length, w.streak.num, 1.1, 2.6);
        h.inn('.num', 0.95).inn('.s1', 3.6).inn('.s2', 3.85);
      },
    } : {
      cam: 1.4,
      to: { ...night, ma: 0.9, mx: 330, my: 108, mr: 22, mf: 0.24, sy: y(560, 0.4), ...fitTown(T, cityTop, y(560, 0.4), [num(w.streak.num, 306)], 1, () => MID) },
      play(h) { inn(h).inn('.num', 0.7).num('.num b', w.streak.num, 0.8, 1.8).inn('.s1', 2.4).inn('.s2', 2.65); },
    },
    night: {
      cam: 1.9, live: ['off', 'night1', 'glow', 'dim'],
      to: {
        sky: 'dark', stars: 0.35, ma: 1, mx: 330, my: 116, mr: 44, mf: 1, lit: days, off: 1, dim: 0, th: T.streak.length, tha: 0, sy: ny, night1: 1, glow: 1,
        ...fitTown(T, cityTop, ny, [{ x0: 0, x1: 316, y: 294 }, { x0: 0, x1: 206, y: 338 }], 1.12, () => ({ tcx: 195 + ((T.night?.cx ?? 195) - 195) * 0.12, sx: 195 })),
      },
      pre: { off: 0, night1: 0, glow: 0, dim: 1 },
      play(h) {
        h.to({ dim: 0 }, 0, 0.7);
        inn(h, 0.2).to({ off: 1 }, 0.9, 2.2, 'power1.in').to({ night1: 1, glow: 1 }, 2.6, 0.9);
        const e = h.q('.num b');
        h.run(w.night.from, w.night.to, 0.8, 2.5, n => { if (e) e.textContent = clockText(n); }, 'power2.inOut');
        h.inn('.num', 0.7).inn('.s0', 3.1).inn('.quote', 3.4, { d: 0.35 }).type('.quote', 3.7, 0.055).inn('.s2', 5.3);
      },
    },
    growth: {
      cam: 1.7, live: ['growM', 'growA'],
      to: { sky: 'deep', stars: 1, ma: 0, mx: 330, my: 60, mr: 30, mf: 1, lit: days, sy: 1300, growA: 1, growM: 12, shard: 0.7, gy: gp.gy, gk: gp.gk },
      pre: { growM: 0, growA: 0 },
      play(h) {
        inn(h, 0.2).to({ growA: 1 }, 0.6, 0.4);
        countMonths(h, M, w, 0.8, 3);
        h.inn('.mon', 0.8).inn('.num', 0.7).inn('.lab', 3.3, { stagger: 0.1, x: 0 }).inn('.s1', 3.8).inn('.s2', 4.05);
      },
    },
    trial: {
      cam: 1.3, live: ['dialT', 'dialA'],
      to: { sky: 'deep', stars: 0.9, ma: 1, mx: 195, my: y(372, 0.3), mr: 74 * gk, mf: 1, lit: days, sy: 1300, dialA: 1, dialT: 1, shard: 0.7, dy: y(372, 0.3), dk: gk },
      pre: { dialT: 0, dialA: 0 },
      play(h) {
        inn(h, 0.1).to({ dialA: 1 }, 0.7, 0.3).to({ dialT: 1 }, 0.8, 1.9, 'none');
        h.num('.num b', w.trial.num, 0.9, 1.9).inn('.num', 0.8, { x: 0 }).inn('.s1', 2.6).inn('.s2', 2.8).inn('.facts p', 3.1, { stagger: 0.1 });
      },
    },
    high: {
      to: { ...night, stars: 0.9, town: 0, sy: y(742, 0.7), ma: 1, mx: 330, my: 92, mr: 20, mf: 0.4 },
      pre: { stars: 0 },
      play(h) {
        inn(h).to({ stars: 0.9 }, 0, 0.8);
        h.qa('.hi').forEach((_, i) => {
          const s = i % 2 ? 1 : -1, at = 0.7 + i * 1.05, r = `.h${i} `;
          h.from(`${r}.ph`, { x: s * 260, opacity: 0, duration: 0.62, ease: 'power3.out' }, at).from(`${r}.ph i`, { scale: 1.35, duration: 1.7, ease: 'power2.out' }, at);
          h.from(`${r}.tx b`, { x: -s * 60, opacity: 0, duration: 0.45, ease: 'power3.out' }, at + 0.28).from(`${r}.tx p`, { x: -s * 40, opacity: 0, duration: 0.45, ease: 'power3.out' }, at + 0.4);
        });
      },
    },
    wait: {
      cam: 1.5, live: ['lampT', 'lampA'],
      to: { ...night, stars: 1, town: 0.9, tz: clamp(0.6 + (V.dk * 0.15) / 124, 0.42, 0.68), sy: y(476, 0.37), lampA: 1, lampT: 1, lampK: clamp(1 + (V.dk * 0.24) / 124, 0.74, 1), mirror: 0.7 },
      pre: { lampT: 0 },
      play(h) {
        inn(h).to({ lampT: 1 }, 0.7, 2.6, 'none').to({ lampA: 1 }, 0.4, 0.3);
        h.inn('.wl li', 0.9, { stagger: 0.32 }).from('.wl em', { scale: 1.8, opacity: 0, duration: 0.26, ease: 'back.out(2)', stagger: 0.32 }, 1.25);
        const a = h.qa('.wl li').length ? 2.7 : 1.4;
        h.inn('.wt', a).inn('.wi', a + 0.25, { stagger: 0.28 }).inn('.s2', a + (h.qa('.wi').length ? 1.1 : 0.3));
      },
    },
    weather: {
      cam: 1.4, live: ['rain', 'snow'],
      to: {
        sky: wx === 'sun' ? 'dusk' : wx === 'all' ? 'night' : 'rain', stars: wx === 'all' ? 0.8 : 0, lit: days, sy: wy, rain: wx === 'rain' ? 1 : 0, snow: wx === 'snow' ? 1 : 0,
        sun: wx === 'sun' ? 0.95 : 0, sunX: 304, sunY: wy - 236, sunR: 34, shard: wx === 'rain' || wx === 'snow' ? 0.3 : 1,
        ...fitTown(T, cityTop, wy, [num(w.weather.num, 300), { x0: 0, x1: 210, y: 356 }], 1, () => MID),
      },
      pre: { rain: 0, snow: 0 },
      play(h) {
        h.to({ rain: wx === 'rain' ? 1 : 0, snow: wx === 'snow' ? 1 : 0 }, 0.2, 1.2);
        inn(h, 0.1).num('.num b', w.weather.num, 0.9, 1.4).inn('.num', 0.8).inn('.s1', 2.1).inn('.sky p', 2.4, { stagger: 0.12 });
      },
    },
    memory: {
      to: { sky: 'pre', stars: 0.25, town: 0, sy: y(744, 1), shard: 0.7, sun: 0.35, sunX: 300, sunY: -20, sunR: 40 },
      play(h) {
        const S = h.S, deep = skyKeys(skin as SeaSkin, 'deep'), pre = skyKeys(skin as SeaSkin, 'pre');
        h.tl.set(S, { ...deep, sun: 0, stars: 1 }, h.at - 0.06);
        h.inn('.tag', 0).inn('.e1 b', 0.2).inn('.e1 p', 0.35, { d: 0.5 });
        const D = fastForward(h, w, 2, 'sea'), z = 2 + D;
        h.to({ ...pre, sun: 0.35, stars: 0.25 }, D ? 2 : 1.2, D || 1.6, 'none');
        h.from('.gap i', { scaleY: 0, duration: 0.7, ease: 'power2.inOut' }, z + 0.1).inn('.gap p', z + 0.4).inn('.e2 b', z + 0.55).inn('.e2 p', z + 0.7, { d: 0.5 });
      },
    },
    arcana: {
      to: { sky: 'pre', stars: 0.2, town: 0, sy: y(492, 0.5), sun: 0.5, sunX: 195, sunY: 70, sunR: 120 },
      pre: { sun: 0 },
      play(h) {
        h.to({ sun: 0.5 }, 0.2, 1.6);
        h.inn('.tag', 0).inn('.lead span', 0.12, { stagger: 0.2 });
        h.from('.cdw', { y: 690, rotation: -14, duration: 1.1, ease: 'power3.out' }, 0.8);
        flip(h, 1.9, 1, 'power2.inOut');
        h.inn('.nm', 2.75).inn('.s1', 3.1).inn('.s2', 3.35);
      },
    },
    letter: {
      to: { sky: 'dawn', day: 1, sy: y(560, 0.6), tz: 0.8, sun: 0.95, sunX: 292, sunY: 150, sunR: 34, mirror: 0.5 },
      pre: { sun: 0.1 },
      play(h) {
        h.to({ sun: 0.95 }, 0, 1.8).inn('.tag', 0.1).inn('.lead span', 0.25, { stagger: 0.3 });
        h.from('.env', { y: 260, rotation: 8, opacity: 0, duration: 1, ease: 'power3.out' }, 0.9).from('.seal', { scale: 2.4, opacity: 0, duration: 0.3, ease: 'power3.in' }, 1.95);
        h.inn('.say', 1.9).inn('.go', 2.4, { x: 80 }).inn('.two', 2.7);
      },
    },
  };
}

// ── 黄：午夜电视 ───────────────────────────────────────────────────────────

// @copy
function tvScenes({ M, w, V, town: T }: SceneCtx): SceneSet {
  const y = (a: number, k: number): number => a + V.dk * k, days = M.days.length, gk = figK(V), gp = growPlace('tv', V), sc = streakCam(T);
  const num = (n: number, bottom: number): TextBox => ({ x0: 0, x1: 18 + String(n).length * 70 + 46, y: bottom });
  const dy = y(604, 0.8), sy = y(704, 1), ny = y(566, 0.5), wx = w.weather.focus;
  const inn = (h: Hand, at = 0) => h.inn('.tag', at).inn('.lead span', at + 0.12, { stagger: 0.14, r: 0 });
  return {
    cover: {
      to: { ch: 'room', tvc: y(470, V.dk < 0 ? 0.74 : 0.5), tvk: clamp(1 + (V.dk * 0.16) / 124, 0.82, 1) },
      pre: { tvon: 0, tvp: 0, tvy: 60, d0: 0, d1: 0, d2: 0, d3: 0 },
      // 钻进屏幕
      leave: (tl, S, el) => { tl.to(el, { opacity: 0, duration: 0.25 }, 0); tl.to(S, { tvz: 1, duration: 0.62, ease: 'power2.in' }, 0.02); return 0.5; },
      play(h) {
        h.to({ tvy: 0 }, 0, 0.7, 'back.out(1.4)').to({ tvon: 1 }, 0.55, 0.5, 'power2.out').to({ tvp: 1 }, 1.25, 0.7, 'none');
        for (let i = 0; i < 4; i++) h.to({ [`d${i}`]: 1 }, 1.55 + i * 0.12, 0.5, 'back.out(2.6)');
        h.inn('.tag', 0.3).inn('.lead span', 0.5, { stagger: 0.2, r: 0 }).inn('.below span', 2.3, { stagger: 0.14, r: 0 }).inn('.go', 2.7, { r: 0 }).inn('.tiny', 2.95, { r: 0 });
      },
    },
    days: {
      to: { ch: 'town', lit: days, mlabel: 1, sy: dy, cat: 1, ...fitTown(T, streetTop, dy, [num(w.days.num, 308)], 1, () => MID) },
      pre: { rise: 0, lit: 0, mlabel: 0 },
      play(h) {
        inn(h).to({ rise: 12.6 }, 0.4, 2.5, 'power1.inOut').to({ mlabel: 1 }, 0.8, 0.5);
        countDays(h, M, w.days.num, 0.7, 2.8);
        h.inn('.num', 0.65).inn('.s1', 3.3, { r: 0 }).inn('.s2', 3.45, { r: 0 }).inn('.key', 3.6, { r: 0 });
      },
    },
    streak: w.streak.thread ? {
      cam: 1.7, live: ['th', 'dim'],
      to: { ch: 'town', lit: days, dim: 1, th: T.streak.length, sy, ...fitTown(T, streetTop, sy, [num(w.streak.num, 312), { x0: 0, x1: 250, y: 200 }], sc.max, sc.cam) },
      pre: { th: 0, dim: 0 },
      play(h) {
        inn(h).to({ dim: 1 }, 0.2, 0.9);
        countStreak(h, T.streak.length, w.streak.num, 1, 2.5);
        h.inn('.num', 0.9).inn('.s1', 3.4, { r: 0 }).inn('.s2', 3.6, { r: 0 });
      },
    } : {
      cam: 1.4,
      to: { ch: 'town', lit: days, sy: y(640, 0.85), ...fitTown(T, streetTop, y(640, 0.85), [num(w.streak.num, 312)], 1, () => MID) },
      play(h) { inn(h).inn('.num', 0.6).num('.num b', w.streak.num, 0.7, 1.7).inn('.s1', 2.2, { r: 0 }).inn('.s2', 2.4, { r: 0 }); },
    },
    night: {
      cam: 1.9, live: ['off', 'night1', 'glow', 'dim', 'snowA'],
      to: {
        ch: 'town', mid: 1, lit: days, off: 1, th: T.streak.length, tha: 0, sy: ny, night1: 1, glow: 1, snowA: 1,
        ...fitTown(T, streetTop, ny, [{ x0: 0, x1: 316, y: 300 }, { x0: 0, x1: 206, y: 342 }], 1.12, () => ({ tcx: 195 + ((T.night?.cx ?? 195) - 195) * 0.12, sx: 195 })),
      },
      pre: { off: 0, night1: 0, glow: 0, dim: 1, snowA: 0 },
      play(h) {
        h.to({ dim: 0 }, 0, 0.6).to({ snowA: 1 }, 0.4, 1.5);
        inn(h, 0.2).to({ off: 1 }, 0.8, 2.1, 'power1.in').to({ night1: 1, glow: 1 }, 2.5, 0.8);
        const e = h.q('.num b');
        h.run(w.night.from, w.night.to, 0.7, 2.4, n => { if (e) e.textContent = clockText(n); }, 'power2.inOut');
        h.inn('.num', 0.6).inn('.s0', 2.9, { r: 0 }).inn('.quote', 3.2, { r: -2 }).type('.quote', 3.5).inn('.s2', 5, { r: 0 });
      },
    },
    growth: {
      to: { ch: 'cloud', growA: 1, growM: 12, gy: gp.gy, gk: gp.gk },
      pre: { growM: 0 },
      play(h) {
        inn(h, 0.1).from('.pan', { y: 320, duration: 0.6, ease: 'back.out(1.2)' }, 0.3);
        countMonths(h, M, w, 0.7, 2.9);
        h.inn('.mon', 0.6).inn('.lab', 3.1, { stagger: 0.08 }).inn('.s1', 3.6, { r: 0 }).inn('.s2', 3.8, { r: 0 });
      },
    },
    trial: {
      to: { ch: 'rays', ry: y(384, 0.3), dialA: 1, dialT: 1, dy: y(384, 0.3), dk: gk },
      pre: { dialT: 0 },
      play(h) {
        inn(h, 0.1).to({ dialT: 1 }, 0.6, 1.8, 'none').num('.num b', w.trial.num, 0.7, 1.7).inn('.num', 0.6, { r: 0 });
        h.inn('.s1', 2.3, { r: 0 }).inn('.s2', 2.5, { r: 0 }).inn('.facts p', 2.8, { stagger: 0.1 });
      },
    },
    high: {
      to: { ch: 'replay' },
      play(h) {
        inn(h);
        h.qa('.hi').forEach((_, i) => {
          const s = i % 2 ? 1 : -1, at = 0.6 + i * 0.95;
          h.from(`.h${i}`, { x: s * 420, rotation: s * 14, duration: 0.62, ease: 'back.out(1.3)' }, at).from(`.h${i} .ph i`, { scale: 1.3, duration: 1.6, ease: 'power2.out' }, at).from(`.h${i} .tx b`, { scale: 0, duration: 0.35, ease: 'back.out(2.5)' }, at + 0.4);
        });
      },
    },
    wait: {
      to: { ch: 'leader' },
      pre: { cnt: 3 },
      play(h) {
        const a = 1.75, n = h.qa('.wl li').length;
        h.to({ cnt: 0 }, 0, 1.8, 'none');
        inn(h, a).inn('.wl li', a + 0.5, { stagger: 0.22, r: -3 }).from('.wl em', { scale: 2.4, opacity: 0, duration: 0.22, ease: 'power3.in', stagger: 0.22 }, a + 0.85);
        const b = a + (n ? 1.5 : 0.6);
        h.from('.wish', { y: 430, duration: 0.55, ease: 'back.out(1.2)' }, b).inn('.wi', b + 0.4, { stagger: 0.2 }).inn('.nx', b + (h.qa('.wi').length ? 1 : 0.4), { r: 0 });
      },
    },
    weather: {
      to: { ch: 'weather', rain: wx === 'rain' ? 1 : 0, snow: wx === 'snow' ? 1 : 0, sunA: wx === 'sun' ? 1 : 0 },
      pre: { rain: 0, snow: 0 },
      play(h) {
        h.to({ rain: wx === 'rain' ? 1 : 0, snow: wx === 'snow' ? 1 : 0 }, 0, 0.8);
        inn(h, 0.1).num('.num b', w.weather.num, 0.7, 1.2).inn('.num', 0.6).inn('.s1', 1.8, { r: 0 });
        h.from('.sky', { y: 320, duration: 0.6, ease: 'back.out(1.2)' }, 1.5).inn('.sky p:not(.wh)', 1.95, { stagger: 0.12 });
      },
    },
    memory: {
      to: { ch: 'vhs' },
      pre: { x1: 1 },
      play(h) {
        const osd = h.q('.osd'), say = (a: string, b: string) => () => { if (osd) osd.innerHTML = `<b>${a}</b> ${b}`; };
        h.call(say('◀\uFE0E◀\uFE0E', '倒带'), 0).to({ x1: 0 }, 0.7, 0.25).call(say('▶\uFE0E', '播放'), 0.9).inn('.tag', 0.5).inn('.e1', 0.9, { r: -2 });
        const D = fastForward(h, w, 2.4, 'tv'), z = 2.4 + D;
        if (D) h.call(say('▶\uFE0E▶\uFE0E', '快进'), 2.3).to({ x1: 1 }, 2.3, 0.2).to({ x1: 0 }, z, 0.25).call(say('▶\uFE0E', '播放'), z);
        h.inn('.gap p', z + 0.15, { r: 0 }).inn('.e2', z + 0.35, { r: 2 });
      },
    },
    arcana: {
      to: { ch: 'rays', ry: y(366, 0.25) },
      play(h) {
        h.inn('.tag', 0).inn('.lead span', 0.12, { stagger: 0.18, r: 0 }).from('.cdw', { y: 700, rotation: -24, duration: 0.8, ease: 'back.out(1.1)' }, 0.7);
        flip(h, 1.6, 0.8, 'back.inOut(1.3)');
        h.inn('.nm', 2.35).inn('.s1', 2.7, { r: 0 }).inn('.s2', 2.9, { r: 0 });
      },
    },
    letter: {
      to: { ch: 'cloud', sunA: 1, skyUp: 60 },
      pre: { sunA: 0 },
      play(h) {
        h.to({ sunA: 1 }, 0, 0.6).inn('.tag', 0.1).inn('.lead span', 0.25, { stagger: 0.25, r: 0 });
        h.from('.env', { y: V.B - (412 + V.dk * 0.62) + 80, rotation: 26, duration: 0.8, ease: 'back.out(1.2)' }, 0.8).from('.seal', { scale: 2.6, opacity: 0, duration: 0.26, ease: 'power3.in' }, 1.7);
        h.inn('.say', 1.8, { r: 0 }).inn('.go', 2.1, { r: 0 }).inn('.two', 2.35, { r: 0 });
      },
    },
  };
}

// ── 红：预告状 ─────────────────────────────────────────────────────────────

function redScenes({ M, w, V, town: T }: SceneCtx): SceneSet {
  const y = (a: number, k: number): number => a + V.dk * k, days = M.days.length, gk = figK(V), gp = growPlace('red', V), sc = streakCam(T);
  const num = (n: number, bottom: number): TextBox => ({ x0: 0, x1: 16 + String(n).length * 70 + 46, y: bottom });
  const dy = y(596, 0.75), sy = y(704, 1), ny = y(566, 0.5), wx = w.weather.focus;
  const tiles = (h: Hand, at: number) => h.from('.tag b', { scale: 2.6, opacity: 0, rotation: '-=40', duration: 0.2, ease: 'power3.in', stagger: 0.05 }, at);
  const strips = (h: Hand, at: number, stagger = 0.12) => h.from('.lead span', { x: -430, duration: 0.3, ease: 'power3.out', stagger }, at);
  const flat = { r: 0, s: 1.3 } as const;
  return {
    cover: {
      to: { ch: 'card', x1: 1 },
      pre: { x1: 0, d0: 0, d1: 0, d2: 0, d3: 0 },
      play(h) {
        h.to({ x1: 1 }, 0, 0.45, 'power4.out'); tiles(h, 0.35); strips(h, 0.55);
        for (let i = 0; i < 4; i++) h.to({ [`d${i}`]: 1 }, 0.95 + i * 0.13, 0.22, 'power3.in');
        h.inn('.below span', 1.75, { stagger: 0.12, r: 0, s: 1.2 }).from('.go', { x: 420, duration: 0.4, ease: 'back.out(1.3)' }, 2.1).inn('.tiny', 2.4, { r: 0, s: 1 });
      },
    },
    days: {
      to: { ch: 'town', lit: days, mlabel: 1, sy: dy, ...fitTown(T, redTop, dy, [num(w.days.num, 322)], 1, () => MID) },
      pre: { rise: 0, lit: 0, mlabel: 0 },
      play(h) {
        tiles(h, 0); strips(h, 0.25);
        h.to({ rise: 12.6 }, 0.4, 2, 'power1.inOut').to({ mlabel: 1 }, 0.7, 0.3);
        countDays(h, M, w.days.num, 0.6, 2.4, 'steps(24)');
        h.inn('.num', 0.55, { r: -8 }).inn('.s1', 2.95, flat).inn('.s2', 3.15, flat).inn('.key', 3.35, { r: 0, s: 1 });
      },
    },
    streak: w.streak.thread ? {
      cam: 1.5, live: ['th', 'dim'],
      to: { ch: 'town', lit: days, dim: 1, th: T.streak.length, sy, ...fitTown(T, redTop, sy, [num(w.streak.num, 326), { x0: 0, x1: 260, y: 216 }], sc.max, sc.cam) },
      pre: { th: 0, dim: 0 },
      play(h) {
        tiles(h, 0); strips(h, 0.2);
        h.to({ dim: 1 }, 0.2, 0.6);
        countStreak(h, T.streak.length, w.streak.num, 0.8, 2.1, `steps(${clamp(w.streak.num, 3, 60)})`);
        h.inn('.num', 0.7, { r: -8 }).inn('.s1', 3, flat).inn('.s2', 3.2, flat);
      },
    } : {
      cam: 1.2,
      to: { ch: 'town', lit: days, sy: y(640, 0.85), ...fitTown(T, redTop, y(640, 0.85), [num(w.streak.num, 326)], 1, () => MID) },
      play(h) { tiles(h, 0); strips(h, 0.2); h.inn('.num', 0.5, { r: -8 }).num('.num b', w.streak.num, 0.6, 1.4).inn('.s1', 1.9, flat).inn('.s2', 2.1, flat); },
    },
    night: {
      cam: 1.6, live: ['off', 'night1', 'glow', 'dim'],
      to: {
        ch: 'town', mid: 1, lit: days, off: 1, th: T.streak.length, tha: 0, sy: ny, night1: 1, glow: 1,
        ...fitTown(T, redTop, ny, [{ x0: 0, x1: 350, y: 322 }, { x0: 0, x1: 206, y: 364 }], 1.12, () => ({ tcx: 195 + ((T.night?.cx ?? 195) - 195) * 0.12, sx: 195 })),
      },
      pre: { off: 0, night1: 0, glow: 0, dim: 1 },
      play(h) {
        h.to({ dim: 0 }, 0, 0.5); tiles(h, 0.1); strips(h, 0.35);
        h.to({ off: 1 }, 0.7, 1.7, 'steps(12)').to({ night1: 1, glow: 1 }, 2.3, 0.3, 'power3.in');
        const ds = h.qa('.dg b');
        h.run(w.night.from, w.night.to, 0.6, 2, n => { const s = clockText(n).replace(':', ''); ds.forEach((d, i) => { d.textContent = s[i]; }); }, 'power2.inOut');
        h.inn('.dg u', 0.62, { r: 0 }).from('.dg b', { scale: 2.2, opacity: 0, rotation: -26, duration: 0.24, ease: 'power3.in', stagger: 0.07 }, 0.5);
        h.inn('.s0', 2.7, flat).from('.quote', { x: 440, duration: 0.34, ease: 'power3.out' }, 2.9).type('.quote', 3.15, 0.045).inn('.s2', 4.6, { r: 0, s: 1.2 });
      },
    },
    growth: {
      to: { ch: 'star', growA: 1, growM: 12, x1: 1, gy: gp.gy, gk: gp.gk },
      pre: { growM: 0, x1: 0 },
      play(h) {
        tiles(h, 0); strips(h, 0.2);
        h.to({ x1: 1 }, 0.1, 0.4, 'power4.out');
        countMonths(h, M, w, 0.6, 2.4, `steps(${M.rings ? Math.max(1, M.lastRing - M.firstRing + 1) : 6})`);
        h.inn('.mon', 0.5).inn('.num', 0.5, { r: -6 }).inn('.lab', 2.9, { stagger: 0.07 }).inn('.s1', 3.3, flat).inn('.s2', 3.5, flat);
      },
    },
    trial: {
      to: { ch: 'burst', ry: y(384, 0.3), dialA: 1, dialT: 1, dy: y(384, 0.3), dk: gk },
      pre: { dialT: 0 },
      play(h) {
        tiles(h, 0); strips(h, 0.2);
        h.to({ dialT: 1 }, 0.5, 1.4, 'none').num('.num b', w.trial.num, 0.6, 1.4).inn('.num', 0.5, { r: 0 });
        h.inn('.s1', 1.9, flat).inn('.s2', 2.1, flat).inn('.facts p', 2.35, { stagger: 0.09 });
      },
    },
    high: {
      to: { ch: 'desk' },
      play(h) {
        tiles(h, 0); strips(h, 0.2);
        h.qa('.hi').forEach((_, i) => {
          const at = 0.6 + i * 0.9;
          h.from(`.h${i} .ph`, { scale: 2.4, opacity: 0, rotation: i % 2 ? 30 : -30, duration: 0.26, ease: 'power3.in' }, at).from(`.h${i} .dt b`, { scale: 2.6, opacity: 0, duration: 0.16, ease: 'power3.in', stagger: 0.05 }, at + 0.28).from(`.h${i} .tx`, { x: i % 2 ? -300 : 300, duration: 0.32, ease: 'power3.out' }, at + 0.4);
        });
      },
    },
    wait: {
      to: { ch: 'black' },
      play(h) {
        tiles(h, 0); strips(h, 0.2);
        const n = h.qa('.wl li').length, a = n ? 0.95 + n * 0.34 : 0.6;
        h.from('.wl li', { x: 420, duration: 0.3, ease: 'power3.out', stagger: 0.34 }, 0.6).from('.wl em', { scale: 3.4, opacity: 0, rotation: -50, duration: 0.18, ease: 'power3.in', stagger: 0.34 }, 0.95);
        h.from('.wish', { x: -430, duration: 0.35, ease: 'power3.out' }, a).inn('.wi', a + 0.35, { stagger: 0.16, r: 0 }).inn('.s2', a + 0.95, { r: 0, s: 1.2 });
      },
    },
    weather: {
      to: { ch: 'red', rain: wx === 'rain' ? 1 : 0, snow: wx === 'snow' ? 1 : 0 },
      pre: { rain: 0, snow: 0 },
      play(h) {
        h.to({ rain: wx === 'rain' ? 1 : 0, snow: wx === 'snow' ? 1 : 0 }, 0, 0.4);
        tiles(h, 0.1); strips(h, 0.3);
        h.num('.num b', w.weather.num, 0.7, 1).inn('.num', 0.6, { r: -8 }).inn('.s1', 1.5, flat).inn('.sky p', 1.8, { stagger: 0.1 });
      },
    },
    memory: {
      to: { ch: 'black' },
      play(h) {
        tiles(h, 0);
        h.from('.e1', { scale: 2.2, opacity: 0, rotation: -20, duration: 0.26, ease: 'power3.in' }, 0.45);
        const z = 1.9 + fastForward(h, w, 1.9, 'red');
        h.fromTo('.rope path', { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.5, ease: 'power2.inOut' }, z + 0.05);
        h.inn('.gap p', z + 0.35, { stagger: 0.12 }).from('.e2', { scale: 2.2, opacity: 0, rotation: 20, duration: 0.26, ease: 'power3.in' }, z + 0.55);
      },
    },
    arcana: {
      to: { ch: 'burst', ry: y(366, 0.25) },
      play(h) {
        tiles(h, 0); strips(h, 0.2);
        h.from('.cdw', { scale: 2.8, opacity: 0, rotation: 40, duration: 0.3, ease: 'power3.in' }, 0.8);
        flip(h, 1.5, 0.5, 'power3.inOut');
        h.inn('.nm', 2.05).inn('.s1', 2.35, { r: 0, s: 1.2 }).inn('.s2', 2.55, { r: 0, s: 1.2 });
      },
    },
    letter: {
      to: { ch: 'paper' },
      play(h) {
        tiles(h, 0); strips(h, 0.2, 0.2);
        h.from('.env', { scale: 2.6, opacity: 0, rotation: 34, duration: 0.3, ease: 'power3.in' }, 0.9).from('.seal', { scale: 3, opacity: 0, duration: 0.2, ease: 'power3.in' }, 1.4);
        h.inn('.say', 1.6, { r: 0, s: 1.2 }).from('.go', { x: 420, duration: 0.4, ease: 'back.out(1.3)' }, 1.8).inn('.two', 2.1, { r: 0, s: 1 });
      },
    },
  };
}

export function buildScenes(ctx: SceneCtx): SceneSet {
  const w = worldOf(ctx.skin);
  return w === 'tv' ? tvScenes(ctx) : w === 'red' ? redScenes(ctx) : seaScenes(ctx);
}

// ── 每一页响什么（时刻从这一页的字开始算）──────────────────────────────

const seq = (n: number, a: number, b: number, name: string, k: (i: number) => number = i => i): Cue[] => (n <= 0 ? [] : Array.from({ length: n }, (_, i) => [a + ((b - a) * i) / Math.max(1, n - 1), name, k(i)] as const));
export function cuesOf(page: PageKey, world: World, w: YearWords, streamed: number): readonly Cue[] {
  const by = (sea: Cue[], tv: Cue[], red: Cue[]): Cue[] => (world === 'sea' ? sea : world === 'tv' ? tv : red);
  const D = streamed ? clamp(streamed * 0.3, 1.5, 4.4) : 0;
  switch (page) {
    case 'cover': return by(seq(4, 0.4, 0.92, 'low'), [[0.55, 'zap'], ...seq(4, 1.55, 1.91, 'pop')], [[0, 'slash'], ...seq(4, 1.12, 1.52, 'stamp')]);
    case 'days': return seq(12, 0.95, 3.4, 'note', i => i % 8);
    case 'streak': return w.streak.thread ? [...seq(clamp(w.streak.num, 3, 40), 1.1, 3.4, 'tick', i => Math.floor(i / 3)), [3.6, 'ding', 3]] : [...seq(8, 0.7, 2.2, 'tick'), [2.4, 'ding', 3]];
    case 'night': return [...seq(9, 1, 2.6, 'off', i => 9 - i), [2.9, 'low', 4], ...seq(Math.min(20, w.night.quote.length), 3.6, 4.7, 'type')];
    case 'growth': return [...seq(12, 0.8, 3.2, 'low', i => Math.floor(i * 0.75)), [3.5, 'chord']];
    case 'trial': return [...seq(8, 0.7, 2.3, 'tock'), [2.5, 'ding', 1]];
    case 'high': return seq(w.high.rows.length, 0.75, 0.75 + (w.high.rows.length - 1) * (world === 'sea' ? 1.05 : world === 'tv' ? 0.95 : 0.9), 'shutter');
    case 'wait': { const n = w.wait.reached.length; return by(seq(n, 1.3, 1.3 + (n - 1) * 0.32, 'ding', i => i * 2), [...seq(3, 0, 1.2, 'pop', () => 0), ...seq(n, 2.7, 2.7 + (n - 1) * 0.22, 'ding', i => i * 2)], seq(n, 1.1, 1.1 + (n - 1) * 0.34, 'stamp')); }
    case 'weather': return [[1.9, 'low', 2]];
    case 'memory': return by([...(D ? [[2, 'whir', D] as const] : []), [2.6 + D, 'chord']], [[0, 'whir', 0.8], ...(D ? [[2.4, 'whir', D] as const] : []), [2.7 + D, 'chord']], [[0.65, 'stamp'], ...(D ? [[1.9, 'whir', D] as const] : []), [2.65 + D, 'stamp']]);
    case 'arcana': return by([[2.1, 'flip'], [2.75, 'chord']], [[1.8, 'flip'], [2.4, 'chord']], [[1.05, 'stamp'], [1.6, 'flip'], [2.1, 'chord']]);
    default: return by([[0.6, 'bird'], [2.2, 'stamp'], [3, 'bird']], [[0.6, 'bird'], [1.9, 'stamp']], [[1.15, 'stamp'], [1.55, 'stamp']]);
  }
}
