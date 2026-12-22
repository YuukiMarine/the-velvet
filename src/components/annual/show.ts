/**
 * 放映机（第 38 批 bb）：翻页、转场、每页的时间线。画面在两张画布上（底下是布景，上面是换页那一下），字是普通的网页元素。
 *
 *   · React 管有哪几层（这一页 + 正在退场的上一页），这里只管让它们动；换页中点一下 = 直接跳到这一页摆好的样子。
 *   · 动效关着的时候不走时间线：布景直接摆好，字本来就是最后的样子。
 *   · 手机吃力就自己降：先少画倒影和柔光，再降画布精度，最后一秒只画三十帧。静下来的时候本来就是三十帧；
 *     120 / 144 赫兹的屏幕动着的时候也只画一半，不然白白发烫。
 */
import { gsap } from '@/utils/gsap';
import type { View } from './art/kit';
import type { Painter } from './art/painter';
import { BASE, type Scene, type SceneBit, type SceneKey } from './art/scene';
import { type SeaSkin, type SkyName, skyKeys } from './art/sea';
import type { Town } from './art/town';
import type { PageKey, World } from './words';

export type SkinId = SeaSkin | 'p4' | 'p5';
export const worldOf = (s: SkinId): World => (s === 'p4' ? 'tv' : s === 'p5' ? 'red' : 'sea');

type Timeline = gsap.core.Timeline;
type Pick = string | Element[];
export type StageBit = SceneBit & { sky?: SkyName };
export interface PageScene {
  to: StageBit;
  /** 进场那一刻和 to 不一样的地方 */
  pre?: StageBit;
  /** 镜头直接摇过去（秒）；不写就用这套皮肤的换页动作 */
  cam?: number;
  /** 摇镜头时先别动、留给这一页自己拧的几样 */
  live?: readonly SceneKey[];
  /** 换页之前这一页先做个收尾，返回要等多久 */
  leave?: (tl: Timeline, S: Scene, el: HTMLElement) => number;
  play: (h: Hand) => void;
}
export type SceneSet = Record<PageKey, PageScene>;
/** 时间线上响一声：什么声、高低 */
export type Cue = readonly [at: number, name: string, k?: number];

/** 一页的时间线。at 都从「这一页的字开始动」算起 */
export class Hand {
  private readonly world: World;
  constructor(readonly tl: Timeline, readonly el: HTMLElement, readonly S: Scene, private readonly skin: SkinId, public at = 0) { this.world = worldOf(skin); }
  q(s: string): HTMLElement | null { return this.el.querySelector<HTMLElement>(s); }
  qa(s: string): HTMLElement[] { return [...this.el.querySelectorAll<HTMLElement>(s)]; }
  private pick(p: Pick): Element[] { return typeof p === 'string' ? this.qa(p) : p; }
  /** 字进场：每套皮肤一种手势——斜着滑进来 / 弹出来 / 砸下来 / 浮上来 */
  inn(sel: Pick, at: number, o: { stagger?: number; d?: number; x?: number; r?: number; s?: number } = {}): this {
    const x = this.pick(sel);
    if (!x.length) return this;
    const stagger = o.stagger ?? 0.09, t = this.at + at;
    if (this.skin === 'n') this.tl.from(x, { y: 16, opacity: 0, duration: o.d ?? 0.6, ease: 'power2.out', stagger }, t);
    else if (this.world === 'sea') this.tl.from(x, { x: o.x ?? -46, opacity: 0, duration: o.d ?? 0.5, ease: 'power3.out', stagger }, t);
    else if (this.world === 'tv') this.tl.from(x, { scale: 0.5, y: 14, opacity: 0, rotation: o.r ?? -5, duration: o.d ?? 0.42, ease: 'back.out(2.1)', stagger }, t);
    else this.tl.from(x, { scale: o.s ?? 1.7, opacity: 0, rotation: o.r === undefined ? '-=9' : o.r, duration: o.d ?? 0.24, ease: 'power4.in', stagger }, t);
    return this;
  }
  /** 拧布景的旋钮 */
  to(o: SceneBit, at: number, d: number, ease = 'power2.inOut'): this { this.tl.to(this.S, { ...o, duration: d, ease }, this.at + at); return this; }
  /** 一个数从 a 走到 b，边走边回调（只改字，不碰 React 的节点） */
  run(a: number, b: number, at: number, d: number, put: (n: number) => void, ease = 'power1.inOut'): this {
    const v = { n: a };
    put(a);
    this.tl.to(v, { n: b, duration: d, ease, onUpdate: () => put(v.n) }, this.at + at);
    return this;
  }
  /** 数字滚到位 */
  num(sel: string, to: number, at: number, d: number, fmt: (n: number) => string = n => String(Math.round(n)), ease = 'power2.out'): this {
    const e = this.q(sel);
    if (!e) return this;
    return this.run(0, to, at, d, n => { e.textContent = fmt(n); }, ease);
  }
  /** 一个字一个字写出来（字已经拆成 .ch 了）；字多就写快一点，最多写两秒出头 */
  type(sel: string, at: number, gap = 0.05): this {
    const x = this.qa(`${sel} .ch`);
    if (x.length) this.tl.from(x, { opacity: 0, duration: 0.01, stagger: Math.min(gap, 2.2 / x.length) }, this.at + at);
    return this;
  }
  call(fn: () => void, at: number): this { this.tl.call(fn, undefined, this.at + at); return this; }
  from(sel: Pick, v: gsap.TweenVars, at: number): this { const x = this.pick(sel); if (x.length) this.tl.from(x, v, this.at + at); return this; }
  tw(sel: Pick, v: gsap.TweenVars, at: number): this { const x = this.pick(sel); if (x.length) this.tl.to(x, v, this.at + at); return this; }
  fromTo(sel: Pick, a: gsap.TweenVars, b: gsap.TweenVars, at: number): this { const x = this.pick(sel); if (x.length) this.tl.fromTo(x, a, b, this.at + at); return this; }
}

/** 换页那一下有多长、什么时候换布景、什么时候字开始动 */
const WIPE: Record<World | 'n', { len: number; mid: number; in: number }> = {
  sea: { len: 0.95, mid: 0.54, in: 0.62 }, n: { len: 0.9, mid: 0.45, in: 0.55 }, tv: { len: 0.46, mid: 0.17, in: 0.27 }, red: { len: 0.78, mid: 0.4, in: 0.5 },
};
/** 黄 / 红只有这几页之间是同一条街，可以摇镜头；海是同一片，哪页都行 */
const TOWN_PAGES: readonly PageKey[] = ['days', 'streak', 'night'];
/** 画布一共最多多少像素：再细手机也看不出来，只会烫手 */
const MAX_PIXELS = 2.2e6;

export interface ShowInit {
  bg: HTMLCanvasElement; fx: HTMLCanvasElement; skin: SkinId; painter: Painter; scenes: SceneSet; anim: boolean;
  /** 这一页响什么；null = 不出声 */
  cues: (page: PageKey) => readonly Cue[];
  sound: { play: (name: string, k?: number) => void; page: (page: PageKey, cam: boolean) => void } | null;
}

export class Show {
  readonly S: Scene = { ...BASE, ch: '' };
  scenes: SceneSet;
  private readonly init: ShowInit;
  private readonly world: World;
  private tl: Timeline | null = null;
  /** 换页那一下：走到几成、是不是正在走 */
  private F: { p: number; on: boolean } = { p: 0, on: false };
  private V: View | null = null;
  private px = 1;
  private cssW = 1; private cssH = 1; private dpr = 1;
  private level = 0; private slow = 0; private last = 0;
  private skipping = false;
  private fxDirty = false;
  private held = false;
  private readonly t0 = performance.now();
  private page: PageKey | null = null;
  private readonly tick = (): void => this.render(false);

  constructor(init: ShowInit) {
    this.init = init;
    this.scenes = init.scenes;
    this.world = worldOf(init.skin);
    if (init.anim) gsap.ticker.add(this.tick);
  }
  destroy(): void { gsap.ticker.remove(this.tick); this.tl?.kill(); gsap.killTweensOf(this.S); }
  /** 城的摆法：每一页的镜头要按它算 */
  get town(): Town { return this.init.painter.town; }

  /** 屏幕多大（css 像素）、版面怎么摆；转屏、键盘、分屏都会再来一次 */
  layout(V: View, cssW: number, cssH: number, dpr: number, scenes: SceneSet): void {
    this.V = V; this.cssW = cssW; this.cssH = cssH; this.dpr = dpr; this.scenes = scenes;
    this.resizeCanvas();
    if (this.page) { this.finish(); Object.assign(this.S, this.keys(scenes[this.page], 'to')); }
    this.render(true);
  }
  private resizeCanvas(): void {
    if (!this.V) return;
    const want = Math.min(2, this.dpr) * [1, 1, 0.78, 0.6][this.level], cap = Math.sqrt(MAX_PIXELS / (this.cssW * this.cssH)), k = Math.max(0.6, Math.min(want, cap));
    this.px = k * this.V.s;
    for (const c of [this.init.bg, this.init.fx]) {
      const w = Math.round(this.cssW * k), h = Math.round(this.cssH * k);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    }
  }
  private keys(sc: PageScene, which: 'pre' | 'to'): Scene {
    const { sky, ...v } = which === 'pre' ? { ...sc.to, ...sc.pre } : sc.to;
    return { ...BASE, ch: '', ...v, ...(this.world === 'sea' && sky ? skyKeys(this.init.skin as SeaSkin, sky) : {}) };
  }
  /** 正在动：点一下应该先把这一页摆好，而不是翻页 */
  busy(): boolean { return !!this.tl && this.tl.progress() < 1; }
  finish(): void {
    if (!this.busy()) return;
    this.skipping = true;
    this.tl?.progress(1);
    this.skipping = false;
  }
  /** 被别的东西整个盖住了：先停画 */
  hold(on: boolean): void { this.held = on; }
  /** 开场以来几秒 */
  now(): number { return (performance.now() - this.t0) / 1000; }

  /**
   * 翻到某一页。el 是新的一层（已经在页面里），old 是要退场的那一层；swap 在新的一页露面时叫一次（把旧的拆掉）。
   */
  go(page: PageKey, el: HTMLElement, old: { page: PageKey; el: HTMLElement } | null, dir: number, swap: () => void): void {
    this.finish();
    this.tl?.kill();
    gsap.killTweensOf(this.S);
    this.F.on = false;
    this.page = page;
    const sc = this.scenes[page], S = this.S, { sound, skin } = this.init;
    if (!this.init.anim) { Object.assign(S, this.keys(sc, 'to')); swap(); this.render(true); return; }

    const tl = (this.tl = gsap.timeline()), town = !!old && TOWN_PAGES.includes(old.page);
    const cam = dir > 0 && old && sc.cam && (this.world === 'sea' || town) ? sc.cam : 0;
    const enter = (at: number) => { tl.call(() => { if (old) old.el.style.visibility = 'hidden'; el.style.visibility = ''; swap(); }, undefined, at); };
    const h = new Hand(tl, el, S, skin);
    if (old) el.style.visibility = 'hidden';
    if (cam && old) {
      tl.to(old.el, { opacity: 0, duration: 0.28, ease: 'power1.in' }, 0);
      enter(0.3);
      const { ch, ...to } = this.keys(sc, 'pre');
      for (const k of sc.live ?? []) delete (to as SceneBit)[k];
      S.ch = ch;
      tl.to(S, { ...to, duration: cam, ease: 'power2.inOut' }, 0.05);
      h.at = 0.45;
    } else if (old) {
      const T = WIPE[skin === 'n' ? 'n' : this.world], F: { p: number; on: boolean } = (this.F = { p: 0, on: false }), L = dir > 0 ? this.scenes[old.page].leave?.(tl, S, old.el) ?? 0 : 0;
      tl.call(() => { F.on = true; }, undefined, L);
      tl.to(F, { p: 1, duration: T.len, ease: 'none', onComplete: () => { F.on = false; } }, L);
      tl.call(() => { Object.assign(S, this.keys(sc, 'pre')); }, undefined, L + T.mid);
      enter(L + T.mid);
      h.at = L + T.in;
    } else { Object.assign(S, this.keys(sc, 'pre')); swap(); h.at = 0.15; }
    sc.play(h);
    if (sound) {
      sound.page(page, !!cam || !old);
      for (const [at, name, k] of this.init.cues(page)) h.call(() => { if (!this.skipping) sound.play(name, k); }, at);
    }
    // 收尾：不管是放完的还是点一下跳过来的，最后都是同一个样子
    tl.call(() => { gsap.killTweensOf(S); Object.assign(S, this.keys(sc, 'to')); });
  }

  /** 画一帧。force：不管忙不忙都画（刚摆好、换了大小、图片或字体刚到） */
  render(force: boolean): void {
    const V = this.V;
    if (!V || (this.held && !force)) return;
    const now = performance.now(), gap = now - this.last, moving = this.busy() || this.F.on;
    if (!force) {
      if (gap < (moving && this.level < 3 ? 10 : 28)) return;
      if (moving && this.last) this.govern(gap);
    }
    this.last = now;
    const t = this.init.anim ? this.now() : 2.4, { painter, bg, fx } = this.init, c = bg.getContext('2d'), f = fx.getContext('2d');
    if (!c || !f) return;
    const k = this.px, frame = (x: CanvasRenderingContext2D) => { x.setTransform(k, 0, 0, k, -V.L * k, -V.T * k); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; };
    frame(c);
    painter.draw({ c, S: this.S, t, V, px: k, lite: this.level > 0 });
    if (this.F.on) { frame(f); f.clearRect(V.L, V.T, V.R - V.L, V.B - V.T); painter.over(f, this.F.p, V, t); this.fxDirty = true; }
    else if (this.fxDirty) { frame(f); f.clearRect(V.L, V.T, V.R - V.L, V.B - V.T); this.fxDirty = false; }
  }
  /** 连着慢了一小会儿就降一档；只降不升，免得来回跳 */
  private govern(gap: number): void {
    if (gap > 400) return; // 刚切回来
    const w = gap > 60 ? 0.14 : 0.06; // 慢得厉害的机器快点降，别让开头几秒干等
    this.slow = this.slow * (1 - w) + (gap > 30 ? w : 0);
    if (this.slow < 0.62 || this.level >= 3) return;
    this.level++;
    this.slow = 0;
    if (this.level === 2 || this.level === 3) this.resizeCanvas();
  }
}
