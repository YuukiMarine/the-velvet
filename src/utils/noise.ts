/**
 * 白噪音（第 38 批 w）：雨 / 风 / 海浪 / 柴火，全部在手机上现算——不带音频文件，不占包体，也没有版权问题。
 *
 * 每一种叠两圈循环：一圈是「底」（一直沙沙响的那一层），一圈是「点」（雨滴、噼啪、一个个浪）。两圈长短互质，
 * 叠在一起好几分钟才会重样，听不出「又来一遍」。
 * 每一圈都**首尾严丝合缝**：滤波器先拿结尾那一段预热，事件写过了末尾就绕回开头——循环点上没有咔哒声。
 *
 * 这里只管算采样，不碰 Web Audio（所以能写单测）。写成生成器、一遍一遍地 yield：调用方按时间片跑，不卡界面。
 */
import type { TrialNoise } from './trial';

export interface NoiseLoop {
  rate: number;
  left: Float32Array;
  right: Float32Array;
}

const TAU = Math.PI * 2;
/** 滤波器预热多少个采样：最慢的那只（褐噪声）几百个采样就稳了，留足 */
const WARM = 6000;
/** 音量曲线每隔多少个采样一个点，中间直线过渡 */
const STRIDE = 64;

/** 固定种子的随机数：每次算出来都一样，听着合适的那一版不会变 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rnd = () => number;
type Making = Generator<void, NoiseLoop[], void>;

function white(n: number, rnd: Rnd): Float32Array {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) b[i] = rnd() * 2 - 1;
  return b;
}

// ── 滤波器：一只一遍，就地改写；都是绕圈的（先用结尾那段把状态跑热，再从头写） ──

/** 粉红噪声（Paul Kellet 的三极点近似）：每高一个八度弱 3 dB，自然界的「沙沙」大多是这个底子 */
function pink(b: Float32Array): void {
  const n = b.length;
  let p = 0, q = 0, r = 0;
  for (let i = Math.max(0, n - WARM); i < n; i++) { const x = b[i]; p = 0.99765 * p + x * 0.099046; q = 0.963 * q + x * 0.2965164; r = 0.57 * r + x * 1.0526913; }
  for (let i = 0; i < n; i++) {
    const x = b[i];
    p = 0.99765 * p + x * 0.099046; q = 0.963 * q + x * 0.2965164; r = 0.57 * r + x * 1.0526913;
    b[i] = (p + q + r + x * 0.1848) * 0.32;
  }
}
/** 褐噪声：更闷，炉膛、远处的浪那种 */
function brown(b: Float32Array): void {
  const n = b.length;
  let y = 0;
  for (let i = Math.max(0, n - WARM); i < n; i++) y = 0.994 * y + b[i] * 0.11;
  for (let i = 0; i < n; i++) { y = 0.994 * y + b[i] * 0.11; b[i] = y; }
}
/** 滤掉 hz 以上 / 以下的（一阶，坡缓，听着自然） */
function cut(b: Float32Array, side: 'above' | 'below', hz: number, rate: number): void {
  const n = b.length, k = 1 - Math.exp((-TAU * hz) / rate);
  let y = 0;
  for (let i = Math.max(0, n - WARM); i < n; i++) y += k * (b[i] - y);
  if (side === 'above') for (let i = 0; i < n; i++) { y += k * (b[i] - y); b[i] = y; }
  else for (let i = 0; i < n; i++) { y += k * (b[i] - y); b[i] -= y; }
}
/** 只留 hz 附近的一段（二阶带通，峰值不变） */
function band(b: Float32Array, hz: number, q: number, rate: number): void {
  const n = b.length, w = (TAU * hz) / rate, al = Math.sin(w) / (2 * q), a0 = 1 + al;
  const b0 = al / a0, a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = Math.max(0, n - WARM); i < n; i++) { const x = b[i], y = b0 * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; }
  for (let i = 0; i < n; i++) { const x = b[i], y = b0 * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; b[i] = y; }
}

// ── 音量曲线 ──

const points = (n: number): number => Math.ceil(n / STRIDE);
/** 0–1 之间慢慢起伏的一条：几个不同快慢的正弦叠起来再拉满。cycles = 一圈里各来几回（都是整数，所以首尾相接） */
function drift(n: number, cycles: readonly number[], rnd: Rnd): Float32Array {
  const m = points(n), out = new Float32Array(m + 1);
  const waves = cycles.map((c, k) => ({ c, p: rnd() * TAU, w: 1 / (k * 0.55 + 1) }));
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < m; j++) {
    let v = 0;
    for (const w of waves) v += w.w * Math.sin(TAU * w.c * (j / m) + w.p);
    out[j] = v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (let j = 0; j < m; j++) out[j] = (out[j] - lo) / (hi - lo || 1);
  out[m] = out[0];
  return out;
}
const shape = (c: Float32Array, f: (v: number, j: number) => number): Float32Array => {
  const out = c.map(f);
  out[out.length - 1] = out[0];
  return out;
};

/**
 * 把 src 加到 dst 上：音量是一个数，或者一条曲线。
 * shift = 从 src 的哪儿读起（绕圈）。左右耳读同一段噪声的不同位置，听着就是两路不相干的声音，省一半的活。
 */
function pour(dst: Float32Array, src: Float32Array, gain: number | Float32Array, shift = 0): void {
  const n = dst.length;
  let k = shift % n;
  for (let i = 0; i < n; i += STRIDE) {
    const j = i / STRIDE;
    const g0 = typeof gain === 'number' ? gain : gain[j];
    const d = typeof gain === 'number' ? 0 : (gain[j + 1] - g0) / STRIDE;
    const end = Math.min(STRIDE, n - i);
    for (let s = 0; s < end; s++) {
      dst[i + s] += src[k] * (g0 + d * s);
      if (++k === n) k = 0;
    }
  }
}

/** 一记衰减的短响（雨点 / 噼啪）：音高滑 bend、tau 秒衰到 1/e、grit = 掺多少沙；写过末尾绕回开头 */
function ping(o: NoiseLoop, e: { t: number; freq: number; bend: number; tau: number; amp: number; pan: number; grit: number }, rnd: Rnd): void {
  const n = o.left.length, rate = o.rate;
  const len = Math.min(n, Math.ceil(e.tau * 7 * rate));
  const start = Math.floor(e.t * rate) % n;
  // 等响声像：0 = 全左，1 = 全右
  const gl = Math.cos((e.pan * Math.PI) / 2) * e.amp, gr = Math.sin((e.pan * Math.PI) / 2) * e.amp;
  const attack = Math.max(2, rate * 0.00035);
  let ph = rnd() * TAU;
  for (let k = 0; k < len; k++) {
    const u = k / (e.tau * rate);
    ph += (TAU * e.freq * (1 + e.bend * u)) / rate;
    const s = (Math.sin(ph) * (1 - e.grit) + (rnd() * 2 - 1) * e.grit) * Math.exp(-u) * (k < attack ? k / attack : 1);
    const i = (start + k) % n;
    o.left[i] += s * gl;
    o.right[i] += s * gr;
  }
}

const loop = (sec: number, rate: number): NoiseLoop => ({ rate, left: new Float32Array(Math.round(sec * rate)), right: new Float32Array(Math.round(sec * rate)) });
/** 右耳从半圈以后读起 */
const half = (n: number): number => (n / 2) | 0;

// ── 四种 ──

function* rain(rnd: Rnd): Making {
  const rate = 32_000;
  // 底：密密的一片沙沙，下面垫一点屋檐上的闷响
  const bed = loop(11, rate), n = bed.left.length;
  const hiss = white(n, rnd); yield;
  pink(hiss); yield;
  cut(hiss, 'below', 420, rate); cut(hiss, 'below', 260, rate); yield;
  cut(hiss, 'above', 7200, rate); yield;
  const slow = drift(n, [1, 3, 4, 7], rnd);
  pour(bed.left, hiss, shape(slow, (v) => 0.142 + 0.045 * v));
  pour(bed.right, hiss, shape(slow, (v) => 0.142 + 0.045 * v), half(n)); yield;
  const roof = white(n, rnd); yield;
  brown(roof); cut(roof, 'above', 210, rate); cut(roof, 'below', 45, rate); yield;
  pour(bed.left, roof, 0.085); pour(bed.right, roof, 0.085, half(n)); yield;
  // 点：近处一颗一颗的雨滴。小的又脆又多，偶尔一颗大的砸出个水泡声
  const span = 17, drops = loop(span, rate);
  for (let k = 0; k < span * 80; k++) {
    ping(drops, { t: rnd() * span, freq: 1800 + 4600 * rnd(), bend: 0.12, tau: 0.0012 + 0.0032 * rnd(), amp: 0.016 + 0.36 * rnd() ** 5, pan: rnd(), grit: 0.35 }, rnd);
    if (k % 340 === 339) yield;
  }
  for (let k = 0; k < span * 4; k++) {
    ping(drops, { t: rnd() * span, freq: 620 + 900 * rnd(), bend: 0.22, tau: 0.007 + 0.012 * rnd(), amp: 0.022 + 0.12 * rnd() ** 2.4, pan: 0.15 + 0.7 * rnd(), grit: 0.04 }, rnd);
  }
  return [bed, drops];
}

function* wind(rnd: Rnd): Making {
  const rate = 24_000;
  // 底：一阵一阵的风。三段音高，风越大越往高的那段走，合起来就是「呼——」地扬上去又落下来
  const gusts = loop(37, rate), n = gusts.left.length;
  const force = drift(n, [2, 3, 5, 8, 13], rnd);
  // 右耳比左耳晚小半秒：风是从一边吹过来的
  const lag = Math.round((0.4 * rate) / STRIDE), m = force.length - 1;
  const later = shape(force, (_, j) => force[(j - lag + m) % m]);
  for (const [hz, q, vol] of [
    [210, 0.8, (v: number) => 0.12 + 0.2 * v],
    [430, 0.9, (v: number) => 0.02 + 0.37 * v ** 1.7],
    [960, 0.8, (v: number) => 0.008 + 0.23 * v ** 2.6],
  ] as const) {
    const a = white(n, rnd); yield;
    pink(a); yield;
    band(a, hz, q, rate); yield;
    pour(gusts.left, a, shape(force, vol)); yield;
    pour(gusts.right, a, shape(later, vol), half(n)); yield;
  }
  // 点：树叶子跟着沙沙响，和风错开一点
  const leaves = loop(23, rate), k = leaves.left.length;
  const a = white(k, rnd); yield;
  pink(a); cut(a, 'below', 2100, rate); yield;
  cut(a, 'above', 6500, rate); yield;
  const rustle = drift(k, [2, 5, 7, 11], rnd), flick = drift(k, [97, 131, 173, 211], rnd);
  const vol = shape(rustle, (v, j) => 0.13 * v ** 2 * (0.5 + 0.5 * flick[j]));
  pour(leaves.left, a, vol); pour(leaves.right, a, vol, half(k)); yield;
  return [gusts, leaves];
}

function* sea(rnd: Rnd): Making {
  const rate = 24_000, span = 43;
  // 点：五个浪，大小、间隔都不一样。一个浪 = 涌上来（闷）→ 拍下去（亮）→ 退下去（细沙一样的嘶嘶声慢慢没了）
  const surf = loop(span, rate), n = surf.left.length, m = points(n);
  const waves = [0.55, 1, 0.72, 0.9, 0.6].map((size, k) => ({ size, t: (k + 0.5 + (rnd() - 0.5) * 0.32) * (span / 5), pan: 0.3 + 0.4 * rnd() }));
  /** 五个浪合起来的一条音量曲线（u = 离拍下去那一刻几秒）；浪从偏左或偏右的地方来 */
  const curve = (right: boolean, f: (u: number) => number, extra?: Float32Array): Float32Array => {
    const out = new Float32Array(m + 1);
    for (let j = 0; j < m; j++) {
      for (const w of waves) {
        let u = (j / m) * span - w.t;
        // 绕圈：算离得最近的那一次
        if (u > span * 0.62) u -= span;
        if (u < -span * 0.38) u += span;
        out[j] += f(u) * w.size * (0.72 + 0.56 * (right ? w.pan : 1 - w.pan));
      }
      if (extra) out[j] *= 0.76 + 0.24 * extra[j];
    }
    out[m] = out[0];
    return out;
  };
  const rise = (u: number, len: number) => { const x = Math.min(1, Math.max(0, 1 + u / len)); return x * x * (3 - 2 * x); };
  const fizz = drift(n, [401, 557, 719, 887], rnd);
  const swell = white(n, rnd); yield;
  brown(swell); cut(swell, 'above', 300, rate); yield;
  cut(swell, 'below', 40, rate); yield;
  const up = (u: number) => 0.42 * (u < 0 ? rise(u, 4) ** 1.7 : Math.exp(-u / 1.6));
  pour(surf.left, swell, curve(false, up)); pour(surf.right, swell, curve(true, up), half(n)); yield;
  const crash = white(n, rnd); yield;
  pink(crash); yield;
  cut(crash, 'below', 260, rate); cut(crash, 'above', 1500, rate); yield;
  const hit = (u: number) => 0.62 * (u < 0 ? rise(u, 2.2) ** 2.4 : Math.exp(-u / 1.35));
  pour(surf.left, crash, curve(false, hit)); pour(surf.right, crash, curve(true, hit), half(n)); yield;
  const wash = white(n, rnd); yield;
  pink(wash); yield;
  cut(wash, 'below', 1500, rate); cut(wash, 'above', 6800, rate); yield;
  const ebb = (u: number) => 0.42 * (u < 0.45 ? rise(u - 0.45, 1.9) ** 2.2 : Math.exp(-(u - 0.45) / 2.7));
  pour(surf.left, wash, curve(false, ebb, fizz)); pour(surf.right, wash, curve(true, ebb, fizz), half(n)); yield;
  // 底：远处一直有的海
  const far = loop(13, rate), k = far.left.length;
  const a = white(k, rnd); yield;
  pink(a); cut(a, 'above', 620, rate); cut(a, 'below', 70, rate); yield;
  const slow = shape(drift(k, [1, 2, 5], rnd), (v) => 0.1 + 0.05 * v);
  pour(far.left, a, slow); pour(far.right, a, slow, half(k)); yield;
  return [surf, far];
}

function* fire(rnd: Rnd): Making {
  const rate = 32_000;
  // 底：炉膛里呼呼的火，忽大忽小；上面浮一层很轻的嘶嘶
  const hearth = loop(13, rate), n = hearth.left.length;
  const flame = drift(n, [19, 31, 47, 71, 97], rnd), breath = drift(n, [1, 2, 5], rnd);
  const a = white(n, rnd); yield;
  brown(a); cut(a, 'above', 260, rate); cut(a, 'below', 60, rate); yield;
  const roar = shape(flame, (v, j) => 0.28 * (0.45 + 0.75 * v) * (0.7 + 0.3 * breath[j]));
  pour(hearth.left, a, roar); pour(hearth.right, a, roar, half(n)); yield;
  const b = white(n, rnd); yield;
  pink(b); cut(b, 'below', 700, rate); cut(b, 'above', 3600, rate); yield;
  const sizzle = shape(breath, (v, j) => 0.032 + 0.024 * v + 0.018 * flame[j]);
  pour(hearth.left, b, sizzle); pour(hearth.right, b, sizzle, half(n)); yield;
  // 点：一簇一簇的噼啪，隔一会儿爆一声大的
  const span = 31, cracks = loop(span, rate);
  for (let c = 0; c < span * 1.6; c++) {
    const t0 = rnd() * span, many = 2 + Math.floor(rnd() ** 2 * 11), pan = 0.2 + 0.6 * rnd(), loud = 0.35 + 0.65 * rnd();
    for (let k = 0; k < many; k++) {
      ping(cracks, { t: t0 + rnd() ** 1.6 * 0.42, freq: 1300 + 3600 * rnd(), bend: -0.05, tau: 0.0007 + 0.0024 * rnd(), amp: loud * (0.09 + 0.9 * rnd() ** 3), pan: pan + (rnd() - 0.5) * 0.2, grit: 0.6 }, rnd);
    }
    if (c % 16 === 15) yield;
  }
  for (let k = 0; k < 9; k++) {
    const t = ((k + rnd() * 0.8) * span) / 9, pan = 0.25 + 0.5 * rnd(), amp = 0.26 + 0.28 * rnd();
    ping(cracks, { t, freq: 380 + 420 * rnd(), bend: -0.12, tau: 0.009 + 0.008 * rnd(), amp, pan, grit: 0.25 }, rnd);
    ping(cracks, { t, freq: 2400 + 1500 * rnd(), bend: 0, tau: 0.0016, amp: amp * 0.9, pan, grit: 0.7 }, rnd);
  }
  return [hearth, cracks];
}

const MAKERS: Record<TrialNoise, { seed: number; make: (rnd: Rnd) => Making }> = {
  rain: { seed: 20250611, make: rain },
  wind: { seed: 20250612, make: wind },
  sea: { seed: 20250613, make: sea },
  fire: { seed: 20250614, make: fire },
};

/** 算一种：一片一片地 next()，最后一次拿到两圈循环 */
export const synthNoise = (kind: TrialNoise): Making => MAKERS[kind].make(mulberry32(MAKERS[kind].seed));

/** 一口气算完（单测、试听脚本用） */
export function renderNoise(kind: TrialNoise): NoiseLoop[] {
  const it = synthNoise(kind);
  for (;;) { const s = it.next(); if (s.done) return s.value; }
}
