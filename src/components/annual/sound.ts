/**
 * 年终总结的声音（第 38 批 bb）：点亮、盖章、翻牌这些小动静，加底下一层海浪 / 雨 / 电视的沙沙声。全部现场合成，不带音频文件。
 *
 *   · 点过「翻开」才出声，右上角随时能关，关没关记在这台设备上。
 *   · 放着自己的歌（背景音乐、试炼的音律）、录着音、整个软件静音的时候一律不响；歌停了接着响。
 *   · 借背景音乐那一路的 AudioContext（首次点击时已经拉起来了），不另开一个。
 *   · 海浪和雨就是试炼「音律」里的那两种，算过的采样两边共用。
 */
import { useAppStore } from '@/store';
import { borrowBgmContext, getBgmState, holdBgmContext, isBgmHeldForRecording, subscribeBgm } from '@/utils/bgm';
import { isSystemMuted, subscribeSystemMute } from '@/utils/nativeAudio';
import { buffersOf, useTrialSound } from '@/utils/trialSound';
import type { TrialNoise } from '@/utils/trial';
import type { PageKey, World } from './words';

type Play = (x: BaseAudioContext, out: AudioNode, t: number, k: number) => void;

const PENTA = [0, 2, 4, 7, 9];
/** 五声音阶第 k 个音 */
const hz = (k: number, base = 392): number => base * Math.pow(2, (Math.floor(k / 5) * 12 + PENTA[((k % 5) + 5) % 5]) / 12);

const whites = new WeakMap<BaseAudioContext, AudioBuffer>();
/** 三秒白噪声，所有「沙」「唰」都从这里滤出来 */
function white(x: BaseAudioContext): AudioBuffer {
  const had = whites.get(x);
  if (had) return had;
  const b = x.createBuffer(1, x.sampleRate * 3, x.sampleRate), d = b.getChannelData(0);
  let s = 7;
  for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1; }
  whites.set(x, b);
  return b;
}
function env(x: BaseAudioContext, out: AudioNode, t: number, peak: number, a: number, d: number): GainNode {
  const g = x.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  g.connect(out);
  return g;
}
function hiss(x: BaseAudioContext, out: AudioNode, t: number, o: { f0: number; f1?: number; q?: number; peak: number; a: number; d: number }): void {
  const s = x.createBufferSource(), f = x.createBiquadFilter();
  s.buffer = white(x); s.loop = true;
  f.type = 'bandpass'; f.Q.value = o.q ?? 1;
  f.frequency.setValueAtTime(o.f0, t);
  f.frequency.exponentialRampToValueAtTime(o.f1 ?? o.f0, t + o.a + o.d);
  s.connect(f); f.connect(env(x, out, t, o.peak, o.a, o.d));
  s.start(t, (t * 0.37) % 2); s.stop(t + o.a + o.d + 0.05);
}
/** 一个音；h：上面再叠一个高八度的泛音，占多少 */
function tone(x: BaseAudioContext, out: AudioNode, t: number, o: { f: number; f1?: number; peak: number; a?: number; d: number; type?: OscillatorType; h?: number }): void {
  const one = (f: number, peak: number, d: number) => {
    const osc = x.createOscillator(), a = o.a ?? 0.006;
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(f, t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime((o.f1 * f) / o.f, t + a + d);
    osc.connect(env(x, out, t, peak, a, d));
    osc.start(t); osc.stop(t + a + d + 0.05);
  };
  one(o.f, o.peak, o.d);
  const h = o.h ?? 0.25;
  if (h) one(o.f * 2.01, o.peak * h, o.d * 0.5);
}

export const EFFECTS: Record<string, Play> = {
  note: (x, o, t, k) => tone(x, o, t, { f: hz(k), peak: 0.085, d: 1.1 }),
  low: (x, o, t, k) => tone(x, o, t, { f: hz(k, 196), peak: 0.1, d: 1.6 }),
  tick: (x, o, t, k) => tone(x, o, t, { f: hz(k, 523), peak: 0.03, d: 0.12, h: 0 }),
  off: (x, o, t, k) => tone(x, o, t, { f: hz(k, 262), peak: 0.05, d: 0.5, h: 0 }),
  ding: (x, o, t, k) => tone(x, o, t, { f: hz(k + 5), peak: 0.09, d: 1.4, h: 0.4 }),
  pop: (x, o, t, k) => tone(x, o, t, { f: 330 * Math.pow(1.12, k), f1: 520 * Math.pow(1.12, k), peak: 0.12, d: 0.13, h: 0 }),
  swish: (x, o, t) => hiss(x, o, t, { f0: 500, f1: 2600, q: 0.8, peak: 0.13, a: 0.16, d: 0.42 }),
  slash: (x, o, t) => { hiss(x, o, t, { f0: 5200, f1: 700, q: 0.9, peak: 0.24, a: 0.02, d: 0.24 }); hiss(x, o, t + 0.09, { f0: 4200, f1: 500, q: 0.9, peak: 0.18, a: 0.02, d: 0.26 }); },
  zap: (x, o, t) => { hiss(x, o, t, { f0: 2600, f1: 2200, q: 0.3, peak: 0.13, a: 0.01, d: 0.46 }); tone(x, o, t, { f: 90, peak: 0.12, d: 0.1, h: 0, type: 'square' }); },
  stamp: (x, o, t) => { tone(x, o, t, { f: 150, f1: 52, peak: 0.34, a: 0.002, d: 0.2, h: 0 }); hiss(x, o, t, { f0: 1500, f1: 400, q: 0.7, peak: 0.16, a: 0.002, d: 0.08 }); },
  tock: (x, o, t, k) => hiss(x, o, t, { f0: k % 2 ? 1500 : 2100, q: 9, peak: 0.42, a: 0.001, d: 0.05 }),
  shutter: (x, o, t) => { hiss(x, o, t, { f0: 3200, q: 1.4, peak: 0.2, a: 0.001, d: 0.04 }); hiss(x, o, t + 0.09, { f0: 2300, q: 1.4, peak: 0.16, a: 0.001, d: 0.05 }); },
  whir: (x, o, t, d) => {
    const n = 26, len = d || 3;
    for (let i = 0; i < n; i++) { const p = i / n; tone(x, o, t + len * p, { f: 260 + 420 * Math.sin(p * Math.PI), peak: 0.02, d: 0.09, h: 0 }); }
    hiss(x, o, t, { f0: 900, f1: 1300, q: 1.2, peak: 0.05, a: len * 0.4, d: len * 0.6 });
  },
  flip: (x, o, t) => hiss(x, o, t, { f0: 1200, f1: 3600, q: 1, peak: 0.12, a: 0.05, d: 0.16 }),
  chord: (x, o, t) => [0, 2, 4, 6].forEach((k, i) => tone(x, o, t + i * 0.07, { f: hz(k, 294), peak: 0.07, d: 2.2 })),
  bird: (x, o, t) => [0, 0.13, 0.31, 0.42].forEach((d, i) => tone(x, o, t + d, { f: 2500 + i * 170, f1: 3300 - i * 140, peak: 0.022, a: 0.01, d: 0.07, h: 0 })),
  type: (x, o, t) => hiss(x, o, t, { f0: 2600, q: 5, peak: 0.05, a: 0.001, d: 0.025 }),
};

type BedKind = 'sea' | 'rain' | 'tv';
const BED_LEVEL: Record<BedKind, number> = { sea: 0.62, rain: 0.5, tv: 0.012 };
const TURN: Record<World, string> = { sea: 'swish', tv: 'zap', red: 'slash' };

const PREF = 'velvet-recap-sound';
export const readRecapSound = (): boolean => { try { return localStorage.getItem(PREF) !== '0'; } catch { return true; } };
const saveRecapSound = (on: boolean): void => { try { localStorage.setItem(PREF, on ? '1' : '0'); } catch { /* 存不了就只管这一次 */ } };

/** 能不能出声：放着自己的歌、录着音、整个软件静音都不行 */
export function recapSoundAllowed(): boolean {
  return !useAppStore.getState().settings.soundMuted && !isSystemMuted() && !isBgmHeldForRecording() && !getBgmState().playing && !useTrialSound.getState().live;
}

export class RecapSound {
  /** 用户自己开着没有 */
  on = readRecapSound();
  /** 点过「翻开」没有：没点之前一声不响 */
  private started = false;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bedOn: { kind: BedKind; ctx: AudioContext; gain: GainNode; srcs: AudioBufferSourceNode[]; dead: boolean } | null = null;
  private want: BedKind | null = null;
  private readonly offs: Array<() => void>;
  constructor(private readonly world: World, private readonly rainy: boolean, onChange: () => void) {
    // 歌停了、耳机换了、静音开关动了：重新看一眼该不该响
    const look = () => { this.refresh(); onChange(); };
    this.offs = [subscribeBgm(look), subscribeSystemMute(look), useTrialSound.subscribe(look), useAppStore.subscribe((s, p) => { if (s.settings.soundMuted !== p.settings.soundMuted || s.settings.soundVolume !== p.settings.soundVolume) look(); })];
    document.addEventListener('visibilitychange', this.look);
  }
  private readonly look = (): void => this.refresh();
  private get audible(): boolean { return this.on && this.started && !document.hidden && recapSoundAllowed(); }

  private out(): { x: AudioContext; out: GainNode } | null {
    const x = borrowBgmContext();
    if (!x) return null;
    if (this.ctx !== x || !this.master) {
      this.ctx = x;
      this.master = x.createGain();
      this.master.connect(x.destination);
    }
    this.master.gain.value = Math.min(1, 0.9 * ((useAppStore.getState().settings.soundVolume ?? 80) / 80));
    return { x, out: this.master };
  }
  toggle(): boolean {
    this.on = !this.on;
    saveRecapSound(this.on);
    if (this.on) this.started = true;
    this.refresh();
    return this.on;
  }
  /** 点「翻开」：从这里开始有声音 */
  start(): void { this.started = true; }
  /** 换到哪一页：底下那层该放什么；不是摇镜头过去的，再加一声换页 */
  page(page: PageKey, cam: boolean): void {
    this.want = this.world === 'red' ? null : page === 'weather' && this.rainy ? 'rain' : this.world;
    this.refresh();
    if (!cam && page !== 'cover') this.play(TURN[this.world]);
  }
  play(name: string, k = 0): void {
    if (!this.audible) return;
    const o = this.out(), fn = EFFECTS[name];
    if (!o || !fn) return;
    try { fn(o.x, o.out, o.x.currentTime + 0.01, k); } catch { /* 上下文正好关了 */ }
  }
  private refresh(): void {
    const kind = this.audible ? this.want : null;
    if (this.bedOn && (this.bedOn.kind !== kind || this.bedOn.ctx.state === 'closed')) this.stopBed();
    if (kind && !this.bedOn) void this.startBed(kind);
  }
  private async startBed(kind: BedKind): Promise<void> {
    const o = this.out();
    if (!o) return;
    const { x, out } = o, gain = x.createGain(), me = { kind, ctx: x, gain, srcs: [] as AudioBufferSourceNode[], dead: false };
    gain.gain.value = 0;
    gain.connect(out);
    this.bedOn = me;
    holdBgmContext(true);
    let bufs: AudioBuffer[];
    try { bufs = kind === 'tv' ? [white(x)] : await buffersOf(kind as TrialNoise, x); } catch (e) { console.warn('[annual] 底噪没算出来', e); return; }
    if (me.dead || x.state === 'closed') return;
    for (const b of bufs) {
      const s = x.createBufferSource();
      s.buffer = b; s.loop = true;
      if (kind === 'tv') { const f = x.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; s.connect(f); f.connect(gain); } else s.connect(gain);
      s.start(0, kind === 'tv' ? 0 : Math.random() * b.duration);
      me.srcs.push(s);
    }
    const t = x.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(BED_LEVEL[kind], t + 1.4);
  }
  private stopBed(): void {
    const b = this.bedOn;
    if (!b) return;
    this.bedOn = null;
    b.dead = true;
    holdBgmContext(false);
    try {
      const t = b.ctx.currentTime;
      b.gain.gain.cancelScheduledValues(t);
      b.gain.gain.setValueAtTime(b.gain.gain.value, t);
      b.gain.gain.linearRampToValueAtTime(0, t + 0.7);
      for (const s of b.srcs) s.stop(t + 0.75);
    } catch { /* 上下文关了 */ }
    window.setTimeout(() => { try { b.gain.disconnect(); } catch { /* ignore */ } }, 1100);
  }
  destroy(): void {
    this.started = false;
    this.stopBed();
    document.removeEventListener('visibilitychange', this.look);
    for (const f of this.offs) f();
    const m = this.master;
    this.master = null;
    window.setTimeout(() => { try { m?.disconnect(); } catch { /* ignore */ } }, 2600);
  }
}
