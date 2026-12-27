/**
 * 换页。规矩只有一条：**屏上任何时候只有一张页在画**。
 *
 * 以前是两张叠着：旧页垫底，新页一边改裁切边一边露出来，露完再撤裁切、撤垫底、撤旧页。安卓网页组件给整页的
 * 画布内存有上限（约二十张整屏），两张长页加上「撤一样、重画一遍」就会超，画不下的格子空着，底下的旧页一块块露出来
 * （12-27 作者真机录像：切完闪一下旧页 / 一块白）。现在：
 *
 *   有浪（底栏切页）：浪先从落点铺满整屏，新页趁这会儿在底下排好版但不画（.page-next）
 *     → 盖满、也排好了：同一下里旧页撤掉、新页换上
 *     → 新页画好了，浪从同一个点打开。露出来就是完整的一页：入场那套淡入、错落都在盖着的时候走完了
 *   没有浪（菜单里点进去、返回、动效降级）：当场换。
 *
 * 每个 key 至多一张；换到一半又点了别处，就换要备的那张，屏上那张不动。
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { MotionGlobalConfig } from 'motion/react';
import { consumeCurtainMidpoint, cutAtMenu, takePageWave, type PageWaveHandle } from '@/ui/transitionDirector';
import './page-switcher.css';
import { useBoldness } from '@/utils/boldness';

interface Entry { key: string; id: string; cut?: boolean }
interface Pages { live: Entry; next: Entry | null }

/** 旧路由 id todos / activities 与 actions 同页，归一避免瞬间误 remount */
export const pageKey = (id: string): string => (id === 'todos' || id === 'activities' ? 'actions' : id);
/** 新页最多等这么久（分包没下完、机器特别慢），到点就先换上来 */
const READY_CAP = 600;

/** 去 to 之后屏上和底下各是谁：屏上那张不动，底下换成要去的；要去的就是屏上这张，底下那张就不要了 */
export const retarget = ({ live }: Pages, to: Entry): Pages => (live.key === to.key ? { live: { ...live, id: to.id }, next: null } : { live, next: to });

const Arrived = createContext<(() => void) | null>(null);
/** 放在 lazy 页的 Suspense 里头：它挂上了，说明这一页的内容真的出来了，不是「加载中」 */
export const PageArrived = () => { const say = useContext(Arrived); useEffect(() => { say?.(); }, [say]); return null; };

const frame = () => new Promise<void>((r) => { let done = false; const go = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(go); window.setTimeout(go, 120); });
/** 把这一页里还在走的入场动画直接推到终点。没完没了转的不动 */
const settle = (el: HTMLElement | null) => {
  for (const a of el?.getAnimations?.({ subtree: true }) ?? []) { try { if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish(); } catch { /* 有的动画不让推，随它走 */ } }
};

const PageShell = ({ page, staged, cut, arrive, hold, children }: { page: string; staged: boolean; cut?: boolean; arrive: (key: string) => void; hold: (key: string, el: HTMLElement | null) => void; children: ReactNode }) => {
  const box = useRef<HTMLDivElement>(null), say = useCallback(() => arrive(page), [arrive, page]);
  useLayoutEffect(() => { hold(page, box.current); return () => hold(page, null); }, [hold, page]);
  // 「当场换页」只管进场这一下：过了就撤，别把这一页以后切标签时的淡入淡出也按死（menu-pass.css）
  const [cutting, setCutting] = useState(!!cut);
  useEffect(() => { if (!cutting) return; const id = window.setTimeout(() => setCutting(false), 700); return () => clearTimeout(id); }, [cutting]);
  useLayoutEffect(() => {
    const el = box.current, root = document.getElementById('root'), main = document.querySelector('main');
    if (!el) return;
    if (!staged) { el.style.top = el.style.left = el.style.width = ''; if (root && root.scrollTop !== 0) root.scrollTop = 0; return; }
    // 备着的时候就钉在换上来以后的位置和宽度上：各处挂载时量的尺寸、位置都是真的，换上来也不用重排
    if (!main) return;
    const r = main.getBoundingClientRect(), css = getComputedStyle(main), left = parseFloat(css.paddingLeft) || 0;
    el.style.top = `${r.top + (root?.scrollTop ?? 0) + (parseFloat(css.paddingTop) || 0)}px`; el.style.left = `${r.left + left}px`; el.style.width = `${main.clientWidth - left - (parseFloat(css.paddingRight) || 0)}px`;
  }, [staged]);
  return (
    <div ref={box} className={staged ? 'page-next' : 'page-live'} aria-hidden={staged || undefined} data-cut={cutting || undefined}>
      <div><Arrived.Provider value={say}>{children}</Arrived.Provider></div>
    </div>
  );
};

export const PageSwitcher = ({ current, render }: { current: string; render: (page: string) => ReactNode }) => {
  const bold = useBoldness(), boldRef = useRef(bold);
  boldRef.current = bold;
  const [pages, setPages] = useState<Pages>(() => ({ live: { key: pageKey(current), id: current }, next: null }));
  const last = useRef(pageKey(current)), job = useRef(0), shells = useRef(new Map<string, HTMLElement>());
  /** 领了还没打开的那道浪 */
  const held = useRef<PageWaveHandle | null>(null);
  /** 哪几页的内容已经出来了；谁在等哪一页 */
  const here = useRef(new Set<string>()), waiting = useRef<{ key: string; go: () => void } | null>(null);
  const arrive = useCallback((key: string) => { here.current.add(key); if (waiting.current?.key === key) waiting.current.go(); }, []);
  const hold = useCallback((key: string, el: HTMLElement | null) => { if (el) shells.current.set(key, el); else { shells.current.delete(key); here.current.delete(key); } }, []);

  useEffect(() => {
    const to: Entry = { key: pageKey(current), id: current }, from = last.current, id = ++job.current;
    last.current = to.key;
    const wave = boldRef.current ? takePageWave() : null, curtain = consumeCurtainMidpoint();
    if (from === to.key) { setPages((p) => { const same = <E extends Entry | null>(e: E): E => (e && e.key === to.key && e.id !== to.id ? { ...e, id: to.id } : e); const live = same(p.live), next = same(p.next); return live === p.live && next === p.next ? p : { live, next }; }); return; }
    if (!wave) {
      const pass = boldRef.current && !curtain && (from === 'menu' || to.key === 'menu') && cutAtMenu(from === 'menu');
      setPages({ live: { ...to, cut: pass && from === 'menu' }, next: null });
      // 浪还盖着，又从别处当场换了页：没有谁会再来叫它打开，这里放它走
      const over = held.current; held.current = null; void over?.covered.then(over.open);
      return;
    }
    let live = true;
    wave.claim(); held.current = wave;
    // 盖着的这会儿挂上来的东西直接站到终点：打开时不该再看着它们一个个浮出来
    MotionGlobalConfig.skipAnimations = true;
    const awake = window.setTimeout(() => { MotionGlobalConfig.skipAnimations = false; }, READY_CAP + 400);
    const wake = () => { clearTimeout(awake); MotionGlobalConfig.skipAnimations = false; };
    setPages((p) => retarget(p, to));
    const ready = new Promise<void>((go) => {
      if (here.current.has(to.key)) { go(); return; }
      waiting.current = { key: to.key, go }; window.setTimeout(go, READY_CAP);
    });
    void (async () => {
      await Promise.all([wave.covered, ready]);
      const mine = () => live && job.current === id;
      if (!mine()) return;
      settle(shells.current.get(to.key) ?? null);
      setPages((p) => (p.next ? { live: p.next, next: null } : p)); await frame();
      wake();
      if (mine()) { held.current = null; wave.open(); }
    })();
    return () => { live = false; wake(); };
  }, [current]);

  return (
    <div className="relative">
      {[pages.live, pages.next].map((p) => p && (
        <PageShell key={p.key} page={p.key} staged={p === pages.next} cut={p.cut} arrive={arrive} hold={hold}>
          {render(p.id)}
        </PageShell>
      ))}
    </div>
  );
};
