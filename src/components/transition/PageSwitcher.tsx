/**
 * 换页。
 *
 * **每页一块屏**：外壳不滚，页自己滚（ui/pageScroll.ts）。底栏那几页常驻：第一次备好以后不拆，离开只是收起来，
 * 再点就在——以前点一下才把整页搭起来，手机上要将近半秒。
 *
 * **底栏切页走圆环**（12-27 作者定的：环里露出新页，环外还是旧页，不能先用一整块颜色盖满）：
 *   手指一落，当场溅起一小朵 → 新页摆到最上面、几乎全透明地画一遍 → 缩进落点上的一个窗里，窗跟着环一起放大。
 * 窗放大的同时里头反着缩小，页自己一动不动；环是几块画好的颜色跟着放大。从头到尾只改 transform：
 * 走的时候不重画，走完也不撤什么图层，旧页那块屏收起来就行。
 * 以前是每帧改新页的裁切边，等于整页每帧重画一遍，走完撤裁切又重画一遍；安卓网页组件给画面留的内存有上限，
 * 没画完的格子就露出旧页（12-27 作者真机录像）。
 *
 * 没有环（菜单里点进去、返回、动效降级）：当场换。常驻的页没有重新挂载，入场动画要自己从头放一遍（replay）。
 */
import { createContext, memo, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { MotionGlobalConfig } from 'motion/react';
import { consumeCurtainMidpoint, cutAtMenu, takeRing } from '@/ui/transitionDirector';
import { PageData, PageDataContext } from '@/ui/pageData';
import { PageLive, PageStale } from '@/ui/pageLive';
import { useBoldness } from '@/utils/boldness';
import { paceNow } from '@/utils/motion';
import { holeR, lensOf, WAVE_MS } from './pageWave';
import { RingStage } from './ringStage';
import './page-switcher.css';

/** 旧路由 id todos / activities 与 actions 同页，归一避免瞬间误 remount */
export const pageKey = (id: string): string => (id === 'todos' || id === 'activities' ? 'actions' : id);
/** 常驻的几页。别的页照旧：点进去才搭，离开就拆 */
const RESIDENT = ['dashboard', 'actions', 'cooperation', 'menu'];
const resident = (key: string) => RESIDENT.includes(key);

/** live 屏上这张 · old 正要离开 · next 正要来 · warm 备着、先把版排好 · rest 收起来 */
export type Place = 'live' | 'old' | 'next' | 'warm' | 'rest';
/** again：当场换到一张备好的页，入场动画从头放一遍 */
export interface Page { key: string; id: string; place: Place; cut?: boolean; again?: boolean }

/** 顺序不动：换位置会让浏览器把整页重新挂一遍，滚动也丢了。新来的一律排在最后 */
const put = (pages: Page[], to: { key: string; id: string }, place: Place, cut?: boolean): Page[] =>
  pages.some((p) => p.key === to.key) ? pages.map((p) => (p.key === to.key ? { ...p, id: to.id, place, cut } : p)) : [...pages, { ...to, place, cut }];
/** 当场换：要去的上屏，常驻的收起来，别的拆掉。again = 要去的那页是备好的、又没有环盖着，入场动画从头放 */
export const swap = (pages: Page[], to: { key: string; id: string }, cut?: boolean, again?: boolean): Page[] =>
  put(pages.filter((p) => p.key === to.key || resident(p.key)).map((p) => (p.key === to.key ? { ...p, again } : { ...p, place: p.place === 'warm' ? 'warm' : 'rest', cut: undefined, again: undefined })), to, 'live', cut);
/** 走环：屏上那张先留着，要去的摆上来 */
export const bring = (pages: Page[], from: string, to: { key: string; id: string }): Page[] =>
  put(pages.filter((p) => p.key === from || p.key === to.key || resident(p.key)).map((p) => (p.key === from ? { ...p, place: 'old' } : p.key === to.key || p.place === 'warm' ? p : { ...p, place: 'rest' })), to, 'next');

/** 新页最多等这么久（分包没下完、机器特别慢），到点就先换上来 */
const READY_CAP = 600;
const Arrived = createContext<(() => void) | null>(null);
/** 放在 lazy 页的 Suspense 里头：它挂上了，说明这一页的内容真的出来了，不是「加载中」 */
export const PageArrived = () => { const say = useContext(Arrived); useEffect(() => { say?.(); }, [say]); return null; };

interface Frame { lens: HTMLElement; inner: HTMLElement; body: HTMLElement }
const frame = () => new Promise<void>((r) => { let done = false; const go = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(go); window.setTimeout(go, 160); });
/** 把这一页里还在走的入场动画直接推到终点。没完没了转的不动 */
const settle = (el: HTMLElement) => {
  for (const a of el.getAnimations?.({ subtree: true }) ?? []) { try { if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish(); } catch { /* 有的动画不让推，随它走 */ } }
};
/** 这一页的入场动画从头放：先全部掐掉，算一遍样式，再放开。当场换到一张备好的页时用（以前每次来都是新挂的，自然会放） */
const replay = (el: HTMLElement) => { el.setAttribute('data-rewind', ''); void el.offsetWidth; el.removeAttribute('data-rewind'); };
/** 窗收回成整块屏：只撤走环时写上去的那几条，底色是 React 管的，别碰 */
const WINDOWED = ['left', 'top', 'right', 'bottom', 'width', 'height', 'border-radius', 'clip-path', 'transform', 'transform-origin', 'opacity'];
const rest = ({ lens, inner }: Frame) => { for (const el of [lens, inner]) for (const name of WINDOWED) if (el.style.getPropertyValue(name)) el.style.removeProperty(name); };

export interface PageSwitcherProps {
  current: string;
  render: (page: string) => ReactNode;
  /** 页长什么样还取决于什么（频道、开关……）。它没变，已经搭好的页就不跟着外壳重算 */
  version: string;
  /** 每块屏底下铺什么：颜色写在 className / style，图和装饰放 ground */
  ground?: ReactNode;
  groundClass?: string;
  groundStyle?: CSSProperties;
  /** 页外面那一圈留白（底栏、侧栏、状态栏占掉的地方） */
  pad: string;
  /** false = 别在后台备页（安全模式） */
  ahead?: boolean;
}

type ScreenProps = Omit<PageSwitcherProps, 'current' | 'ahead'> & { page: Page; arrive: (key: string) => void; drop: (key: string, wait: number) => void; hold: (key: string, el: Frame | null) => void };
const Screen = memo(({ page, render, version, ground, groundClass, groundStyle, pad, arrive, drop, hold }: ScreenProps) => {
  const { key, id, place } = page, lens = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null);
  const say = useCallback(() => arrive(key), [arrive, key]), stale = useCallback((wait: number) => drop(key, wait), [drop, key]);
  useLayoutEffect(() => { if (lens.current && inner.current && body.current) hold(key, { lens: lens.current, inner: inner.current, body: body.current }); return () => hold(key, null); }, [hold, key]);
  // 每次上屏都从头看起
  const shown = place === 'live' || place === 'next' || place === 'old';
  // 收起来的时候不跟着数据重画；要露面了先补上
  const [data] = useState(() => new PageData(shown));
  useLayoutEffect(() => { if (shown) data.show(); else data.hide(); }, [data, shown]);
  useLayoutEffect(() => { if (page.again && place === 'live' && lens.current) replay(lens.current); }, [page.again, place]);
  useLayoutEffect(() => { if (shown && body.current?.scrollTop) body.current.scrollTop = 0; }, [shown]);
  // 「当场换页」只管进场这一下：过了就撤，别把这一页以后切标签时的淡入淡出也按死（menu-pass.css）
  const [cutting, setCutting] = useState(!!page.cut);
  useEffect(() => { if (!page.cut) { setCutting(false); return; } setCutting(true); const t = window.setTimeout(() => setCutting(false), 700); return () => clearTimeout(t); }, [page.cut]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- render 每次都是新的，页长什么样只看 id 和 version
  const content = useMemo(() => render(id), [id, version]);
  return (
    <div ref={lens} className={`lens ${groundClass ?? ''}`} style={groundStyle} data-place={place} data-cut={cutting || undefined} aria-hidden={place !== 'live' || undefined}>
      <div ref={inner} className="lens-in">
        {ground && <div aria-hidden className="lens-ground">{ground}</div>}
        <div ref={body} className="screen" data-screen={place}>
          <div className={pad} data-page-pad style={{ overflowX: 'clip', overflowY: 'visible' }}>
            <PageDataContext.Provider value={data}><PageStale.Provider value={stale}><PageLive.Provider value={place === 'live'}><Arrived.Provider value={say}>{content}</Arrived.Provider></PageLive.Provider></PageStale.Provider></PageDataContext.Provider>
          </div>
        </div>
      </div>
    </div>
  );
}, (a, b) => a.version === b.version && a.ground === b.ground && a.groundStyle === b.groundStyle && a.groundClass === b.groundClass && a.pad === b.pad && a.page.id === b.page.id && a.page.place === b.page.place && a.page.cut === b.page.cut && a.page.again === b.page.again);
Screen.displayName = 'Screen';

export const PageSwitcher = ({ current, ahead = true, ...look }: PageSwitcherProps) => {
  const bold = useBoldness(), boldRef = useRef(bold);
  boldRef.current = bold;
  const [pages, setPages] = useState<Page[]>(() => [{ key: pageKey(current), id: current, place: 'live' }]);
  const last = useRef(pageKey(current)), frames = useRef(new Map<string, Frame>());
  /** 哪几页的内容已经出来了；谁在等哪一页 */
  const here = useRef(new Set<string>()), waiting = useRef<{ key: string; go: () => void } | null>(null);
  const arrive = useCallback((key: string) => {
    here.current.add(key); if (waiting.current?.key === key) waiting.current.go();
    // 备着的页排完版就收起来；入场动画先推到终点，不然会停在半路
    window.setTimeout(() => { const el = frames.current.get(key); if (el?.lens.dataset.place === 'warm') settle(el.body); setPages((p) => (p.some((e) => e.key === key && e.place === 'warm') ? p.map((e) => (e.key === key ? { ...e, place: 'rest' } : e)) : p)); }, 160);
  }, []);
  const hold = useCallback((key: string, el: Frame | null) => { if (el) frames.current.set(key, el); else { frames.current.delete(key); here.current.delete(key); seen.current.delete(key); } }, []);

  const under = useRef<HTMLDivElement>(null), over = useRef<HTMLDivElement>(null), bead = useRef<HTMLCanvasElement>(null), stage = useRef<RingStage | null>(null);
  useEffect(() => { if (under.current && over.current && bead.current) stage.current = new RingStage(under.current, over.current, bead.current); }, []);
  /** 要重搭的页：等它收起来了再拆，拆了后台会重新备一份。还没给人看过的不用拆——那是它一挂上来就要开的，留着等人来 */
  const stale = useRef(new Set<string>()), seen = useRef(new Set<string>());
  const drop = useCallback((key: string, wait: number) => { if (resident(key) && seen.current.has(key)) window.setTimeout(() => { stale.current.add(key); setPages((p) => [...p]); }, wait); }, []);
  /** 正在走的那一圈。中途又点了别处，就让它当场走完 */
  const running = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    const to = { key: pageKey(current), id: current }, from = last.current;
    last.current = to.key;
    if (from === to.key) { setPages((p) => (p.some((e) => e.key === to.key && e.id !== to.id) ? p.map((e) => (e.key === to.key ? { ...e, id: to.id } : e)) : p)); return; }
    running.current?.();
    const at = boldRef.current && stage.current ? takeRing() : null, curtain = consumeCurtainMidpoint();
    // 旧页里还开着输入框的话，键盘收起来
    const active = document.activeElement; if (active instanceof HTMLElement && frames.current.get(from)?.body.contains(active)) active.blur();
    if (!at) {
      const pass = boldRef.current && !curtain && (from === 'menu' || to.key === 'menu') && cutAtMenu(from === 'menu');
      setPages((p) => swap(p, to, pass && from === 'menu', boldRef.current));
      return;
    }

    const ring = stage.current as RingStage, { x, y, skin } = at, W = window.innerWidth, H = window.innerHeight;
    const u = Math.min(1.5, Math.max(0.8, Math.min(W, H) / 390)), R = Math.hypot(Math.max(x, W - x), Math.max(y, H - y));
    let live = true, raf = 0;
    ring.splash(skin, x, y, u);
    // 摆上来这会儿挂上来的东西直接站到终点：窗打开时不该再看着它们一个个浮出来
    MotionGlobalConfig.skipAnimations = true;
    const awake = window.setTimeout(() => { MotionGlobalConfig.skipAnimations = false; }, READY_CAP + 600);
    const finish = () => {
      if (!live) return;
      live = false; running.current = null; cancelAnimationFrame(raf); clearTimeout(awake); MotionGlobalConfig.skipAnimations = false;
      ring.hide(); setPages((p) => swap(p, to));
    };
    running.current = finish;
    setPages((p) => bring(p, from, to));
    void (async () => {
      if (!here.current.has(to.key)) await new Promise<void>((go) => { waiting.current = { key: to.key, go }; window.setTimeout(go, READY_CAP); });
      const el = frames.current.get(to.key);
      if (!live) return;
      if (!el) { finish(); return; }
      settle(el.body); ring.prepare(skin);
      const { half, base, pts } = lensOf(skin, R);
      Object.assign(el.lens.style, { left: `${x - half}px`, top: `${y - half}px`, right: 'auto', bottom: 'auto', width: `${half * 2}px`, height: `${half * 2}px`, borderRadius: pts ? '0' : '50%', clipPath: pts ? `polygon(${pts.map(([a, b]) => `${a.toFixed(1)}px ${b.toFixed(1)}px`).join(',')})` : '' });
      Object.assign(el.inner.style, { left: `${half - x}px`, top: `${half - y}px`, width: `${W}px`, height: `${H}px`, transformOrigin: `${x}px ${y}px` });
      const open = (r: number) => { const s = Math.max(0.004, r / base); el.lens.style.transform = `scale(${s})`; el.inner.style.transform = `scale(${1 / s})`; };
      // 先开到最大、几乎全透明地画一遍。每帧都动一下环的位置，逼着浏览器一帧一帧交差：上一帧的格子没画完，下一帧不会来
      open(R * 1.2); ring.show(x, y);
      for (let i = 0; i < 3; i++) { ring.put({ k: 0, r: 0, u, R: R + i }); await frame(); if (!live) return; }
      open(0); el.lens.style.opacity = '1';
      const ms = WAVE_MS[skin] * paceNow(); let t0 = 0, spent = 0;
      const step = (now: number) => {
        // 一帧最多算走了两帧的路：中途卡一下是顿一顿，不是跳过去一截
        spent += t0 ? Math.min(34, now - t0) : 0; t0 = now;
        const k = Math.min(1, spent / ms), r = holeR(skin, k, R);
        open(r); ring.put({ k, r, u, R });
        if (k >= 1) finish(); else raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
      // 切到后台时画布帧会停，到点就收
      window.setTimeout(finish, ms + 1500);
    })();
  }, [current]);
  useEffect(() => () => { running.current?.(); }, []);
  // 走完了：窗收回成整块屏。等新的样子落到页面上再收，不然会露一帧
  const liveKey = pages.find((p) => p.place === 'live')?.key;
  useLayoutEffect(() => { if (!liveKey || running.current) return; for (const el of frames.current.values()) rest(el); }, [liveKey, pages]);

  // 停稳以后，趁没事把底栏另外几页备好，一页一页来；走环的时候让开
  const warm = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!ahead) return;
    let timer = 0;
    const next = () => {
      timer = 0;
      const key = RESIDENT.find((k) => k !== last.current && !frames.current.has(k));
      if (!key) return;
      if (!running.current) startTransition(() => setPages((p) => (p.some((e) => e.key === key) ? p : [...p, { key, id: key, place: 'warm' }])));
      timer = window.setTimeout(next, 320);
    };
    warm.current = () => { timer ||= window.setTimeout(next, 600); };
    warm.current();
    return () => { clearTimeout(timer); warm.current = null; };
  }, [ahead]);
  // 要重搭的那几页收起来了：拆掉，后台重新备一份
  useEffect(() => {
    for (const p of pages) if (p.place === 'live') seen.current.add(p.key);
    if (running.current || !stale.current.size) return;
    const out = pages.filter((p) => stale.current.has(p.key) && (p.place === 'rest' || p.place === 'warm')).map((p) => p.key);
    if (!out.length) return;
    out.forEach((key) => stale.current.delete(key));
    setPages((p) => p.filter((e) => !out.includes(e.key) || (e.place !== 'rest' && e.place !== 'warm')));
    warm.current?.();
  }, [pages]);

  return (
    <>
      {pages.map((page) => <Screen key={page.key} page={page} arrive={arrive} drop={drop} hold={hold} {...look} />)}
      <div ref={under} aria-hidden className="ring ring-under" />
      <div ref={over} aria-hidden className="ring ring-over" />
      <canvas ref={bead} aria-hidden width={0} height={0} className="ring-drop" />
    </>
  );
};
