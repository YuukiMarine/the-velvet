/**
 * 音律（第 38 批 w）：试炼的时候放点什么——白噪音（utils/noise 现算）或者自己导入的歌（utils/bgm 那一路放）。
 *
 * 口径：
 *   · 跟着「这一场」走：试炼中才响，暂停、歇着都停，收工了慢慢收声。
 *   · 试炼中首页那套背景音乐让位：没选音律就是安静的。歇着的时候它回来。
 *   · 切到后台 / 锁屏也接着放（安卓、网页）。苹果锁屏后系统会停掉，回来接着放。
 *   · 一轮连着几场，人不在也按钟点走：到点停，歇完自己接着响。
 *   · 歌就是「导入音乐」里的那些，不看「背景音乐」的开关。那首歌被删了 = 当没选。
 *   · 面板开着的时候点哪个响哪个（试听），哪怕还没开始。
 */
import { create } from 'zustand';
import { useAppStore } from '@/store';
import { borrowBgmContext, getBgmState, holdBgmContext, isBgmHeldForRecording, listBgmTracks, setBgmOverride, subscribeBgm, type BgmOverride } from '@/utils/bgm';
import { isSystemMuted, subscribeSystemMute } from '@/utils/nativeAudio';
import { synthNoise } from '@/utils/noise';
import { TRIAL_MUSIC_ALL, nextTrack, soundPlanOf, type TrialNoise, type TrialSound } from '@/utils/trial';
import { onTrialNative } from '@/utils/trialNative';
import { setTrialPrefs, useTrialStore } from '@/utils/trialRun';

// @copy
export const NOISE_NAMES: Record<TrialNoise, string> = { rain: '雨', wind: '风', sea: '海浪', fire: '柴火' };

interface SoundState {
  /** 现在真在响的那一种（白噪音还在算、等首次手势、静音里 = null） */
  live: TrialSound['kind'] | null;
  /** 正在放哪一首（轮着放的时候会换） */
  trackId: string | null;
  /** 这几首放不出来 */
  broken: readonly string[];
}
export const useTrialSound = create<SoundState>(() => ({ live: null, trackId: null, broken: [] }));
const patchState = (p: Partial<SoundState>): void => {
  const s = useTrialSound.getState();
  if ((Object.keys(p) as Array<keyof SoundState>).some((k) => s[k] !== p[k])) useTrialSound.setState(p);
};

const muted = (): boolean => !!useAppStore.getState().settings.soundMuted || isSystemMuted();

// ── 白噪音 ────────────────────────────────────────────────────────────

interface Playing { kind: TrialNoise; ctx: AudioContext; gain: GainNode; srcs: AudioBufferSourceNode[] }
let noise: Playing | null = null;
let noiseWant: TrialNoise | null = null;
/** 算好的采样留着（一种 7–11 MB）：只留最近两种，来回比着听不用重算 */
const buffers = new Map<TrialNoise, Promise<AudioBuffer[]>>();

/** 切成 8 毫秒一片地算：手机上一种要几百毫秒，一口气算完会卡住动画 */
async function makeBuffers(kind: TrialNoise, ctx: AudioContext): Promise<AudioBuffer[]> {
  const it = synthNoise(kind);
  const lane = new MessageChannel(); // 不用 setTimeout：页面在后台时它一秒才走一次
  const breathe = () => new Promise<void>((ok) => { lane.port1.onmessage = () => ok(); lane.port2.postMessage(0); });
  try {
    for (;;) {
      const t0 = performance.now();
      do {
        const step = it.next();
        if (!step.done) continue;
        return step.value.map((l) => {
          const b = ctx.createBuffer(2, l.left.length, l.rate);
          b.getChannelData(0).set(l.left);
          b.getChannelData(1).set(l.right);
          return b;
        });
      } while (performance.now() - t0 < 8);
      await breathe();
    }
  } finally { lane.port1.close(); }
}
export function buffersOf(kind: TrialNoise, ctx: AudioContext): Promise<AudioBuffer[]> {
  const had = buffers.get(kind);
  if (had) { buffers.delete(kind); buffers.set(kind, had); return had; }
  const job = makeBuffers(kind, ctx);
  job.catch(() => buffers.delete(kind));
  buffers.set(kind, job);
  while (buffers.size > 2) buffers.delete(buffers.keys().next().value as TrialNoise);
  return job;
}

const noiseLevel = (): number => (muted() || isBgmHeldForRecording() ? 0 : (useTrialStore.getState().prefs.soundVolume / 100) * 0.9);

function ramp(p: Playing, to: number, sec: number): void {
  try {
    const t = p.ctx.currentTime;
    p.gain.gain.cancelScheduledValues(t);
    p.gain.gain.setValueAtTime(p.gain.gain.value, t);
    p.gain.gain.linearRampToValueAtTime(to, t + sec);
  } catch { /* 上下文关了 */ }
}
function stopNoise(sec: number): void {
  const p = noise;
  if (!p) return;
  noise = null;
  holdBgmContext(false);
  ramp(p, 0, sec);
  for (const s of p.srcs) { try { s.stop(p.ctx.currentTime + sec + 0.05); } catch { /* 上下文关了 */ } }
  window.setTimeout(() => { try { p.gain.disconnect(); } catch { /* ignore */ } }, (sec + 0.3) * 1000);
}

async function playNoise(kind: TrialNoise | null, quick: boolean): Promise<void> {
  noiseWant = kind;
  if (noise && noise.ctx.state === 'closed') noise = null; // 蓝牙耳机一插一拔，那边会换一个新的上下文
  if (noise && noise.kind !== kind) stopNoise(quick ? 0.35 : 1.2);
  if (!kind) return;
  if (noise) { ramp(noise, noiseLevel(), 0.15); return; }
  const ctx = borrowBgmContext();
  if (!ctx) return; // 还没有过手势：点第一下屏幕的时候再来
  let bufs: AudioBuffer[];
  try { bufs = await buffersOf(kind, ctx); } catch (e) { console.warn('[trial] 白噪音没算出来', e); return; }
  if (noiseWant !== kind || noise || ctx.state === 'closed') return; // 算的工夫又换主意了
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  const srcs = bufs.map((b) => {
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.loop = true;
    s.connect(gain);
    s.start(0, Math.random() * b.duration); // 每次从不同的地方起，不总是同一个浪
    return s;
  });
  noise = { kind, ctx, gain, srcs };
  holdBgmContext(true);
  ramp(noise, noiseLevel(), quick ? 0.4 : 1.8);
  report();
}

// ── 音乐 ──────────────────────────────────────────────────────────────

/** 轮着放放到哪一首了：收工再开，接着上次的往下放 */
let cursor: string | null = null;
/** 正在放的是哪一个选择；换了选择、那边报告停了才重新查一遍歌单，拖音量不查 */
let music: { id: string; opts: BgmOverride } | null = null;
let musicJob = 0;

// @copy
async function playMusic(id: string, volume: number, fresh = false): Promise<void> {
  if (music?.id === id && !fresh) {
    music.opts = { ...music.opts, volume };
    setBgmOverride(music.opts);
    return;
  }
  const job = ++musicJob;
  const tracks = await listBgmTracks();
  if (job !== musicJob) return;
  const ids = tracks.map((t) => t.id);
  const all = id === TRIAL_MUSIC_ALL;
  if (all ? !ids.length : !ids.includes(id)) { setTrialPrefs({ sound: null }); return; } // 歌删了：当没选
  const { broken } = useTrialSound.getState();
  if (all && (!cursor || !ids.includes(cursor) || broken.includes(cursor))) cursor = nextTrack(ids, cursor, broken);
  const track = all ? cursor : broken.includes(id) ? null : id;
  const step = () => { cursor = nextTrack(ids, cursor, useTrialSound.getState().broken); void playMusic(id, useTrialStore.getState().prefs.soundVolume, true); };
  music = {
    id,
    opts: {
      trackId: track, volume,
      ...(all && ids.length - broken.length > 1 ? { onEnded: step } : {}),
      onBroken: () => {
        if (track) useTrialSound.setState((s) => (s.broken.includes(track) ? s : { broken: [...s.broken, track] }));
        step();
      },
    },
  };
  setBgmOverride(music.opts);
  // 锁屏 / 耳机上看到的歌名（浏览器给，壳里没有就算了）
  try {
    const name = tracks.find((t) => t.id === track)?.name;
    if ('mediaSession' in navigator && name) navigator.mediaSession.metadata = new MediaMetadata({ title: name, artist: '逆境试炼' });
  } catch { /* ignore */ }
}
function stopMusic(rest: BgmOverride | null): void {
  musicJob += 1;
  if (music) { try { if ('mediaSession' in navigator) navigator.mediaSession.metadata = null; } catch { /* ignore */ } }
  music = null;
  setBgmOverride(rest);
}

// ── 合到一处 ──────────────────────────────────────────────────────────

let previewing = false;
let timer: number | null = null;
let wanted: TrialSound | null = null;

/** 面板开着：点哪个响哪个。关上面板，没在试炼就收声 */
export function previewTrialSound(on: boolean): void {
  if (previewing === on) return;
  previewing = on;
  sync();
}

function sync(): void {
  if (timer) { window.clearTimeout(timer); timer = null; }
  const { run, prefs } = useTrialStore.getState();
  const now = Date.now();
  const plan = soundPlanOf(run, prefs.sound, now);
  const sound = plan.sound ?? (previewing ? prefs.sound : null);
  const hush = plan.hush || !!sound;
  if (plan.next) timer = window.setTimeout(sync, Math.max(250, plan.next - now + 80));

  const quick = previewing;
  wanted = sound;
  if (sound?.kind === 'music') {
    void playNoise(null, quick);
    void playMusic(sound.id, prefs.soundVolume);
  } else {
    stopMusic(hush ? { trackId: null, volume: prefs.soundVolume } : null);
    void playNoise(sound?.id ?? null, quick);
  }
  report();
}

/** 告诉界面现在真在响的是什么 */
function report(): void {
  const b = getBgmState();
  const song = wanted?.kind === 'music' && b.taken ? b.trackId : null;
  patchState({
    live: muted() ? null : wanted?.kind === 'music' ? (song && b.playing ? 'music' : null) : wanted && noise && noise.ctx.state === 'running' ? 'noise' : null,
    trackId: song,
  });
}

let inited = false;
/** App 起来以后叫一次 */
export function initTrialSound(): void {
  if (inited) return;
  inited = true;
  useTrialStore.subscribe((s, p) => {
    if (s.run === p.run && s.prefs.sound === p.prefs.sound && s.prefs.soundVolume === p.prefs.soundVolume) return;
    sync();
  });
  let mute = muted();
  const volume = () => { if (noise) ramp(noise, noiseLevel(), 0.12); report(); };
  useAppStore.subscribe(() => { const m = muted(); if (m !== mute) { mute = m; volume(); } });
  subscribeSystemMute(() => { mute = muted(); volume(); });
  window.addEventListener('velvet-bgm-hold', () => window.setTimeout(volume, 0));
  // 那一路有动静：第一次点屏幕（可以出声了）/ 换了上下文 / 歌被删了
  subscribeBgm(() => {
    report();
    const b = getBgmState();
    if (!b.unlocked) return;
    if (noiseWant && (!noise || noise.ctx.state === 'closed')) void playNoise(noiseWant, previewing);
    // 该放的那首没了（多半是刚在设置里删掉）：重新看一眼歌单
    if (music?.opts.trackId && b.taken && !b.trackId) void playMusic(music.id, useTrialStore.getState().prefs.soundVolume, true);
  });
  // 锁着屏歇完了：网页的定时器跟着手机一起睡着了，安卓那边到点叫一声
  void onTrialNative(sync);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (noise) borrowBgmContext(); // 苹果切走会把上下文挂起，回来拉一把
    sync();
  });
  sync();
}
