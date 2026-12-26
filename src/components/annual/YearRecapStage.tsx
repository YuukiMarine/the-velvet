/**
 * 年终总结的开场（第 38 批 bb 重做）：一整夜的海（蓝 / 粉 / 自定义）、午夜电视（黄）、预告状（红）。
 *
 * 分工：YearRecap 是数（utils/yearRecap 在本机算好、存进归档，重温不重算）→ words.ts 拼成句子 → art/ 画布景 →
 * scenes.ts 写每一页怎么动 → show.ts 放映 → 这里只管壳子：量屏幕、翻页、进度、跳过、声音、拆信、存成一张图。
 *
 * 操作：点一下，动画没放完先摆好，放完了翻到下一页；点左边三成往回；方向键、空格一样。
 * 左右划：字跟着手走一点，划够远或者甩得够快就翻，没放完也直接翻，不用划两次。
 * 末页的信有四种样子（RecapLetterState）：还在写、写好了、没写成、这一份没有信。写好的时候人还停在那儿，信封会当着面合上、盖章。
 * 拆开就在这块舞台里看（LetterSheet），不跳回别的页面；看完存进归档，或者再放一遍。
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent, PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import type { YearRecap } from '@/types';
import { tarotArtUrl, tarotSetOf } from '@/constants/tarotArt';
import { db } from '@/db';
import { useAppStore } from '@/store';
import { useUiChannel } from '@/ui/useUiChannel';
import { getActivityImageData } from '@/utils/activityImages';
import { useBoldness } from '@/utils/boldness';
import { triggerLightHaptic } from '@/utils/feedback';
import { useFeedbackOnce } from '@/utils/useFeedbackOnce';
import { useDialogBase } from '@/ui/dialog/base';
import { zClass } from '@/utils/zIndex';
import { type LetterInfo, LetterSheet } from './LetterSheet';
import { PAGE_VIEW, type PageCtx, type RecapLetterState, SpeakerIcon } from './Pages';
import { PosterCanvas, PosterSheet } from './PosterSheet';
import { CAT_D, type View, W, viewOf } from './art/kit';
import { buildYearModel } from './art/model';
import { loadImage, painterOf, useRecapSkin, warmFonts } from './paint';
import type { PosterInit } from './poster';
import { buildScenes, cuesOf } from './scenes';
import { Show, type SkinId, worldOf } from './show';
import { readRecapSound, RecapSound, recapSoundAllowed } from './sound';
import { type PageKey, nextOf, recapPages, yearWords } from './words';
import type { WriterFace } from './writer';
import './stage.css';

export type { RecapLetterState } from './Pages';

export interface YearRecapStageProps {
  open: boolean;
  recap: YearRecap;
  /** 写信的是谁 */
  writer: WriterFace;
  userName?: string;
  letter: RecapLetterState;
  /** 信本身；还没动笔、或者这一份没有信，就没有 */
  paper?: LetterInfo;
  /** 一打开就停在末页（从「信写好了」点进来的） */
  atLetter?: boolean;
  onSaveLetter?: () => void;
  /** 断在半截的，接着写 */
  onContinue?: () => void;
  /** 没写成的，再写一次 */
  onRetry?: () => void;
  /** 只存开场（没有信、或者信没写成的时候） */
  onSaveRecap?: () => void;
  /** 放到末页了 / 信拆开看过了：首页那张卡据此收起来 */
  onReachEnd?: () => void;
  onRead?: () => void;
  onClose: () => void;
}

const SKY = `${import.meta.env.BASE_URL}assets/terminal/p4-cloud-sky-1200.webp`;
/** 拆信封那一下多长（样子在 stage.css 的 .env.opening） */
const OPEN_MS = 860;

interface Size { w: number; h: number; top: number; bottom: number }
interface Turn { cur: number; old: number | null; dir: number }

/** 记得住的那几天：先放缩略图，原图到了再换清楚的（配图只在这台设备上） */
function usePhotos(recap: YearRecap): ReadonlyMap<string, string> {
  const [map, setMap] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    const ids = recap.highlights.map(h => h.id).filter((x): x is string => !!x);
    if (!ids.length) return;
    let live = true;
    void (async () => {
      try {
        const rows = (await db.activityImages.where('activityId').anyOf(ids).toArray()).sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
        const first = new Map(rows.reverse().map(x => [x.activityId, x] as const));
        if (!live || !first.size) return;
        setMap(new Map([...first].map(([id, x]) => [id, x.thumbDataUrl])));
        const full = await Promise.all([...first].map(async ([id, x]) => [id, (await getActivityImageData(x.id)) ?? x.thumbDataUrl] as const));
        if (live) setMap(new Map(full));
      } catch { /* 取不到就只放字 */ }
    })();
    return () => { live = false; };
  }, [recap]);
  return map;
}

/** 黄色皮肤底下那条滚动字幕 */
function Ticker({ lines, V, wide }: { lines: string[]; V: View; wide: number }) {
  const one = lines.reduce((n, s) => n + [...s].reduce((m, c) => m + (/[\u2E80-\uFFFF]/.test(c) ? 15 : 8.6), 0) + 45, 0), times = Math.max(3, Math.ceil(wide / V.s / one) + 1);
  const style = { height: `${42 * V.s}px`, fontSize: `${15 * V.s}px`, animationDuration: `${one / 46}s`, '--far': `${-100 / times}%` } as CSSProperties;
  return (
    <div className="tick" style={{ height: `${42 * V.s + (V.B - V.E) * V.s}px` }} aria-hidden>
      <p key={lines.join('')} style={style}>{Array.from({ length: times }, (_, k) => lines.map((s, i) => <span key={`${k}-${i}`} className="tk"><span>{s}</span><i style={{ width: 9 * V.s, height: 9 * V.s, margin: `0 ${18 * V.s}px` }} /></span>))}</p>
    </div>
  );
}

function Stage({ recap, writer, userName, letter, paper, atLetter, onSaveLetter, onContinue, onRetry, onSaveRecap, onReachEnd, onRead, onClose, skin, anim }: YearRecapStageProps & { skin: SkinId; anim: boolean }) {
  const world = worldOf(skin), channel = useUiChannel(), customSet = useAppStore(s => s.settings.customTarotSet), set = tarotSetOf(channel, customSet);
  // 一打开就定下来是哪天、放哪几页：翻到一半过了零点也不会变
  const [now] = useState(() => new Date());
  const M = useMemo(() => buildYearModel(recap), [recap]);
  const pages = useMemo(() => recapPages(recap, now), [recap, now]);
  const words = useMemo(() => yearWords(recap, M, { user: userName, writer: writer.name }, world, pages, now), [recap, M, userName, writer.name, world, pages, now]);
  const stream = useMemo(() => recap.stream ?? [], [recap]);
  const photos = usePhotos(recap);
  const last = pages.length - 1;

  const probe = useRef<HTMLDivElement>(null), bg = useRef<HTMLCanvasElement>(null), fx = useRef<HTMLCanvasElement>(null), curEl = useRef<HTMLElement>(null), oldEl = useRef<HTMLElement>(null);
  const show = useRef<Show | null>(null), sound = useRef<RecapSound | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const V = useMemo(() => (size ? viewOf(size.w, size.h, size.top, size.bottom) : null), [size]);
  const [turn, setTurn] = useState<Turn>(() => ({ cur: atLetter ? last : 0, old: null, dir: 1 }));
  const [snd, setSnd] = useState(() => ({ can: recapSoundAllowed(), on: readRecapSound() }));
  const [opening, setOpening] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [poster, setPoster] = useState(false);
  const page = pages[turn.cur];
  /** 正露着脸的那一页：换页的一瞬间还是旧的，顶上那排的颜色跟它走 */
  const seen: PageKey = pages[turn.old ?? turn.cur];

  // ── 屏幕多大、上下各让出多少 ──
  useLayoutEffect(() => {
    const el = probe.current;
    if (!el) return;
    const look = () => {
      const s = getComputedStyle(el), next: Size = { w: el.offsetWidth, h: el.offsetHeight, top: parseFloat(s.paddingTop) || 0, bottom: parseFloat(s.paddingBottom) || 0 };
      if (!next.w || !next.h) return;
      setSize(p => (p && p.w === next.w && p.h === next.h && p.top === next.top && p.bottom === next.bottom ? p : next));
    };
    look();
    const ro = new ResizeObserver(look);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ── 声音 ──
  useEffect(() => {
    const look = () => { const s = sound.current; if (s) setSnd(p => { const can = recapSoundAllowed(); return p.can === can && p.on === s.on ? p : { can, on: s.on }; }); };
    sound.current = new RecapSound(world, words.weather.focus === 'rain', look);
    look();
    return () => { sound.current?.destroy(); sound.current = null; };
  }, [world, words.weather.focus]);
  const toggleSound = useCallback(() => { const s = sound.current; if (s) { triggerLightHaptic(); setSnd({ can: recapSoundAllowed(), on: s.toggle() }); } }, []);

  // ── 放映机：屏幕量好以后开机，转屏时重新摆 ──
  const latest = useRef({ words, stream });
  latest.current = { words, stream };
  useLayoutEffect(() => {
    if (!V || !size || !bg.current || !fx.current) return;
    if (!show.current) {
      const sky = world === 'tv' ? new Image() : null;
      if (sky) { sky.src = SKY; sky.onload = () => show.current?.render(true); }
      const w = recap.wishes, lit = (recap.countdown?.reachedCount ?? recap.countdown?.reached.length ?? 0) + (w?.fulfilledCount ?? w?.fulfilled.length ?? 0) || (w?.closer.length ?? 0);
      const painter = painterOf(skin, M, { sky, lit, waiting: !!nextOf(recap, now) });
      show.current = new Show({
        bg: bg.current, fx: fx.current, skin, painter, anim, scenes: buildScenes({ skin, M, w: words, V, town: painter.town }),
        cues: p => cuesOf(p, world, latest.current.words, latest.current.stream.length),
        sound: { play: (n, k) => sound.current?.play(n, k), page: (p, cam) => sound.current?.page(p, cam) },
      });
      void warmFonts(`${recap.year}`).then(() => show.current?.render(true));
    }
    const s = show.current;
    s.layout(V, size.w, size.h, window.devicePixelRatio || 1, buildScenes({ skin, M, w: words, V, town: s.town }));
  }, [V, size, skin, world, anim, M, words, recap, now]);
  useEffect(() => () => { show.current?.destroy(); show.current = null; }, []);

  const ready = !!V;
  useLayoutEffect(() => {
    const s = show.current, el = curEl.current;
    if (!s || !el) return;
    const o = turn.old !== null && oldEl.current ? { page: pages[turn.old], el: oldEl.current } : null;
    s.go(pages[turn.cur], el, o, turn.dir, () => setTurn(t => (t.old === null ? t : { ...t, old: null })));
  }, [turn.cur, ready]); // eslint-disable-line react-hooks/exhaustive-deps -- 只在换页时走一次；old / dir 和 cur 是一起变的

  // 牌面提前取好，翻到那一页不用等
  const card = tarotArtUrl(words.arcana.id, set);
  useEffect(() => { if (card) void loadImage(card); }, [card]);

  // ── 翻页 ──
  const goTo = useCallback((n: number, force = false) => {
    const s = show.current;
    if (s?.busy()) { s.finish(); if (!force) return; }
    setTurn(t => {
      const cur = Math.max(0, Math.min(last, n < 0 ? t.cur + n : n));
      return cur === t.cur ? t : { cur, old: t.cur, dir: cur > t.cur ? 1 : -1 };
    });
  }, [last]);
  const next = useCallback((force = false) => {
    if (turn.cur === 0) sound.current?.start();
    if (turn.cur < last) triggerLightHaptic();
    goTo(Math.min(last, turn.cur + 1), force);
  }, [turn.cur, last, goTo]);
  const prev = useCallback((force = false) => { if (turn.cur > 0) goTo(-1, force); else show.current?.finish(); }, [turn.cur, goTo]);
  const skip = useCallback(() => { sound.current?.start(); show.current?.finish(); setTurn(t => (t.cur === last ? t : { cur: last, old: t.cur, dir: 1 })); }, [last]);

  // ── 拆信：写好的先播拆信封那一下；还在写的信封本来就开着，直接看 ──
  const openTimer = useRef(0), isReady = letter.kind === 'ready', shut = useCallback(() => { setSheet(false); setOpening(false); }, []);
  useEffect(() => () => window.clearTimeout(openTimer.current), []);
  const openLetter = useCallback(() => {
    if (opening || sheet) return;
    show.current?.finish();
    triggerLightHaptic();
    if (!anim || !isReady) { setSheet(true); return; }
    setOpening(true);
    sound.current?.play('flip');
    openTimer.current = window.setTimeout(() => setSheet(true), OPEN_MS);
  }, [opening, sheet, anim, isReady]);
  const replay = useCallback(() => { shut(); setTurn({ cur: 0, old: last, dir: -1 }); }, [shut, last]);
  // 信把舞台整个盖住了，底下就先停一停，省电
  useEffect(() => {
    if (!sheet) return;
    const t = window.setTimeout(() => show.current?.hold(true), 800);
    return () => { window.clearTimeout(t); show.current?.hold(false); };
  }, [sheet]);
  // 正看着它写的时候没写成：信收回去，末页会说怎么办
  const lost = sheet && !paper;
  useEffect(() => { if (lost) shut(); }, [lost, shut]);

  const told = useRef({ end: onReachEnd, read: onRead });
  told.current = { end: onReachEnd, read: onRead };
  useEffect(() => { if (page === 'letter') told.current.end?.(); }, [page]);
  const readIt = sheet && !!paper && !paper.writing;
  useEffect(() => { if (readIt) told.current.read?.(); }, [readIt]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (poster || sheet) return;
      const t = e.target as HTMLElement | null;
      if ((e.key === 'Enter' || e.key === ' ') && t?.closest?.('button')) return;
      if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, poster, sheet]);

  // 点一下 / 横着划一下。stage.css 里关掉了系统自己的平移手势，不然手机上划到一半浏览器就把手势收走了
  const drag = useRef<{ id: number; x: number; y: number; t: number; on: boolean } | null>(null), swiped = useRef(false);
  /** 这一页的字跟着手歪过去多少；null = 弹回原位 */
  const lean = (dx: number | null) => {
    const el = curEl.current;
    if (!el || !anim) return;
    el.style.transition = dx === null ? 'transform .26s cubic-bezier(.2, .9, .3, 1), opacity .2s' : 'none';
    el.style.transform = dx === null ? '' : `translateX(${dx}px)`;
    el.style.opacity = dx === null ? '' : `${1 - Math.min(0.5, Math.abs(dx) / 260)}`;
  };
  const onDown = (e: PointerEvent) => { swiped.current = false; drag.current = e.button ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, on: false }; };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x;
    if (!d.on && (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(e.clientY - d.y) * 1.2)) return;
    d.on = true;
    // 第一页往回、最后一页往后都没有了：只让它歪一点点，像拉到头
    lean(dx * ((dx > 0 ? turn.cur === 0 : turn.cur === last) ? 0.1 : 0.36));
  };
  const onUp = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    if (!d.on) return;
    swiped.current = true;
    const dx = e.clientX - d.x, flick = Math.abs(dx) / Math.max(1, e.timeStamp - d.t) > 0.45, there = dx < 0 ? turn.cur < last : turn.cur > 0;
    if (e.type === 'pointercancel' || !there || Math.abs(dx) < (flick ? 24 : 56)) { lean(null); return; }
    if (dx < 0) next(true); else prev(true);
  };
  const onTap = (e: MouseEvent<HTMLDivElement>) => {
    if (swiped.current) { swiped.current = false; return; }
    const t = e.target as Element;
    if (t.closest('button')) return;
    // 信封自己就是按钮：火漆盖上了就能拆，不用等底下的按钮也滑进来；还没盖上就点，算「先摆好」
    const seal = page === 'letter' && letter.kind === 'ready' ? t.closest('.env')?.querySelector('.seal') : null;
    if (seal && Number(getComputedStyle(seal).opacity) > 0.9) { openLetter(); return; }
    const box = e.currentTarget.getBoundingClientRect();
    if (e.clientX - box.left < box.width * 0.3) prev(); else next();
  };

  const init = useMemo<PosterInit>(() => ({ skin, recap, M, user: userName, set }), [skin, recap, M, userName, set]);
  const openPoster = useCallback(() => { show.current?.finish(); setPoster(true); }, []);
  const ctx: PageCtx | null = V && {
    world, words, M, V, user: userName, writer, photos, stream, card, letter,
    sound: { ...snd, toggle: toggleSound }, opening, next: () => next(), openLetter, retry: onRetry, poster: openPoster, save: onSaveRecap, close: onClose,
    mini: <button type="button" onClick={() => { if (show.current?.busy()) show.current.finish(); else openPoster(); }} aria-label="看看这一年的图"><PosterCanvas init={init} k={1.4} /></button>,
  };
  const layers: Array<{ i: number; ref: typeof curEl }> = turn.old === null ? [{ i: turn.cur, ref: curEl }] : [{ i: turn.old, ref: oldEl }, { i: turn.cur, ref: curEl }];
  const barW = W - 22 - (snd.can ? 102 : 62), seg = (barW - 4 * last) / pages.length, ticker = world === 'tv' ? words.ticker[seen] : undefined;
  const col: CSSProperties | undefined = V && size ? ({ left: -V.L * V.s, top: size.top, height: V.E, transform: `scale(${V.s})`, '--dk': `${V.dk}px`, '--sh': `${Math.min(0, V.dk)}px`, '--ek': 1 + Math.min(0, V.dk) * 0.0011, '--sb': `${V.B - V.E}px`, '--side': `${V.L > -24 ? -V.L : 0}px` } as CSSProperties) : undefined;

  return (
    <div className={`yr w-${world} k-${skin}${anim ? '' : ' still'}${V && V.L < -24 ? ' wide' : ''}`} data-page={seen} data-testid="recap-stage" onClick={onTap} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <div className="probe" ref={probe} aria-hidden />
      <canvas className="bg" ref={bg} aria-hidden />
      {V && ctx && (
        <div className="col" style={col}>
          {layers.map(({ i, ref }) => {
            const View = PAGE_VIEW[pages[i]];
            return <section key={pages[i]} ref={ref} className={`pg p-${pages[i]}`} aria-label={`第 ${i + 1} 页，共 ${pages.length} 页`} aria-hidden={i !== turn.cur || undefined}><View {...ctx} /></section>;
          })}
          <div className={`ui${snd.can ? ' has-snd' : ''}`}>
            <div className="bar" aria-hidden>
              {pages.map((p, i) => <i key={p} className={i <= turn.cur ? 'on' : undefined}><b /></i>)}
              <svg viewBox="0 0 24 24" style={{ transform: `translateX(${turn.cur * (seg + 4) + seg / 2 - 8}px)` }}><path d={CAT_D} /></svg>
            </div>
            {snd.can && <button type="button" className="snd" onClick={toggleSound} aria-pressed={snd.on} aria-label={snd.on ? '关掉声音' : '打开声音'} data-testid="recap-sound"><SpeakerIcon on={snd.on} /></button>}
            <button type="button" className="x" onClick={onClose} aria-label="关掉" data-testid="recap-x"><svg viewBox="0 0 24 24" aria-hidden><path d="M5 5l14 14M19 5L5 19" /></svg></button>
            {page !== 'letter' && <button type="button" className="skip" onClick={skip} data-testid="recap-skip">跳过 ›</button>}
          </div>
        </div>
      )}
      {V && size && ticker && ticker.length > 0 && <Ticker lines={ticker} V={V} wide={size.w} />}
      <canvas className="fx" ref={fx} aria-hidden />
      {sheet && paper && V && size && <LetterSheet info={paper} skin={skin} recap={recap} user={userName} writer={writer} V={V} safeTop={size.top} safeBottom={size.bottom} anim={anim} onSave={onSaveLetter} onContinue={onContinue} onReplay={replay} onBack={shut} onClose={onClose} />}
      {poster && V && size && <PosterSheet init={init} V={V} safeTop={size.top} anim={anim} onClose={() => setPoster(false)} />}
      <p className="sr-only" role="status">{`第 ${turn.cur + 1} 页，共 ${pages.length} 页`}</p>
    </div>
  );
}

export default function YearRecapStage(props: YearRecapStageProps) {
  const { open, recap, onClose } = props;
  const skin = useRecapSkin(), anim = useBoldness();
  const { ref: root } = useDialogBase(open, onClose);
  useFeedbackOnce(open, triggerLightHaptic);
  // 焦点放在整块舞台上，不落到哪个按钮：空格和方向键才是翻页
  useEffect(() => { if (open) root.current?.focus({ preventScroll: true }); }, [open, root]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`${recap.year} 年度回顾`} className={`fixed inset-0 outline-none ${zClass.celebration}`}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
          <Stage key={`${skin}-${anim ? 1 : 0}`} {...props} skin={skin} anim={anim} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
