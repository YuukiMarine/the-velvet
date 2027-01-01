/**
 * 跟我来（第 48 批 c）：要点的那一块亮着，别的压暗，旁边一句话说做什么。亮着的那一块照常能点——带着人真的做一遍，不是看图。
 *
 * 步骤在 utils/guide 的 CoachStep：有 until 的等做到了自己往下走，没有的点「知道了」。弹窗、表单开在它上面的时候它自己让开。
 * 那一块会动（滚动、键盘、入场动画），所以每一帧看一眼它在哪，挪了才重画。样子按频道换，都在 coach.css。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { overlayOpenCount } from '@/ui/overlayPause';
import { useUiChannel } from '@/ui/useUiChannel';
import type { UIChannel } from '@/ui/channel';
import { useBoldness } from '@/utils/boldness';
import { triggerLightHaptic } from '@/utils/feedback';
import { stopCoach, type CoachRun, type CoachStep } from '@/utils/guide';
import { useBackHandler } from '@/utils/useBackHandler';
import { zClass } from '@/utils/zIndex';
import './coach.css';

/** 正在看的那一页上（别的页也搭着，只是收起来了）、真有大小的那一个 */
const shown = (el: HTMLElement): boolean => {
  const r = el.getBoundingClientRect(), page = el.closest('[data-screen]');
  return r.width > 3 && r.height > 3 && (!page || page.getAttribute('data-screen') === 'live') && getComputedStyle(el).visibility !== 'hidden';
};
/** first = 只认写在最前面的那个：页面刚换过来，想要的那块可能还在搭，先别急着退到后面的 */
const find = (at: CoachStep['at'], first: boolean): HTMLElement | null => {
  for (const name of first ? [at].flat().slice(0, 1) : [at].flat()) for (const el of document.querySelectorAll<HTMLElement>(/^[[.#]/.test(name) ? name : `[data-coach~="${name}"]`)) if (shown(el)) return el;
  return null;
};

type Box = { l: number; t: number; r: number; b: number };
/** 亮出来的那一块是什么形状：小的、差不多方的画圆，别的按频道（蓝斜、黄圆角、红剪歪） */
const hole = ({ l, t, r, b }: Box, channel: UIChannel, grow: number): string => {
  const x1 = l - grow, y1 = t - grow, x2 = r + grow, y2 = b + grow, w = x2 - x1, h = y2 - y1;
  if (channel === 'p5') return `M${x1 - 3} ${y1 + 4}L${x2 - 2} ${y1 - 3}L${x2 + 4} ${y2 - 2}L${x1 + 2} ${y2 + 4}Z`;
  if (w / h < 1.35 && h / w < 1.35 && Math.max(w, h) < 150) { const q = Math.max(w, h) / 2 + 2, cx = (x1 + x2) / 2, cy = (y1 + y2) / 2; return `M${cx - q} ${cy}a${q} ${q} 0 1 0 ${q * 2} 0a${q} ${q} 0 1 0 ${-q * 2} 0Z`; }
  if (channel === 'p3') { const s = Math.min(14, h * 0.24); return `M${x1 + s} ${y1}H${x2 + s * 0.4}L${x2 - s} ${y2}H${x1 - s * 0.4}Z`; }
  const q = Math.min(channel === 'p4' ? 24 : 16, h / 2);
  return `M${x1 + q} ${y1}H${x2 - q}a${q} ${q} 0 0 1 ${q} ${q}V${y2 - q}a${q} ${q} 0 0 1 ${-q} ${q}H${x1 + q}a${q} ${q} 0 0 1 ${-q} ${-q}V${y1 + q}a${q} ${q} 0 0 1 ${q} ${-q}Z`;
};

export default function Coach({ run }: { run: CoachRun }) {
  const channel = useUiChannel(), bold = useBoldness();
  const [i, setI] = useState(0), step = run.steps[i] as CoachStep | undefined;
  /** 找到了没有；lost = 找了一阵没有 */
  const [spot, setSpot] = useState<'look' | 'on' | 'lost'>('look');
  const [away, setAway] = useState(false), [nudge, setNudge] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  const next = useCallback(() => {
    triggerLightHaptic();
    if (i + 1 < run.steps.length) { setSpot('look'); setI(i + 1); } else { run.done?.(); stopCoach(); }
  }, [i, run]);
  useBackHandler(true, stopCoach);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !overlayOpenCount()) stopCoach(); }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, []);

  useEffect(() => {
    if (!step) return;
    step.go?.();
    let raf = 0, target: HTMLElement | null = null, was = '', last = 0, placed = false;
    /** 从什么时候开始找的；找到过又不见了（人去了别的页），重新去一趟、重新找 */
    let from = performance.now();
    const put = (k: string, v: number) => root.current?.style.setProperty(k, `${Math.round(v * 10) / 10}px`);
    const paint = (r: DOMRect) => {
      const el = root.current;
      if (!el) return;
      const W = window.innerWidth, H = window.innerHeight, box = { l: r.left, t: r.top, r: r.right, b: r.bottom }, d = hole(box, channel, 8);
      el.querySelector('.co-dim')?.setAttribute('d', `M0 0H${W}V${H}H0Z${d}`);
      el.querySelectorAll('.co-edge').forEach((p) => p.setAttribute('d', d));
      el.querySelector('.co-wave')?.setAttribute('d', hole(box, channel, 15));
      put('--l', r.left - 8); put('--t', r.top - 8); put('--r', r.right + 8); put('--b', r.bottom + 8);
      put('--cx', (r.left + r.right) / 2); put('--cy', (r.top + r.bottom) / 2);
      const say = el.querySelector<HTMLElement>('.co-say');
      if (say) {
        // 话放在宽敞的那一边；那块太高、上下都放不下（手机横过来看日历），就压在屏幕下沿上
        const h = say.offsetHeight, up = r.top - 28 - h, down = r.bottom + 28, fits = { up: up >= 10, down: down + h <= H - 10 }, first = (r.top + r.bottom) / 2 > H * 0.52 ? 'up' : 'down', second = first === 'up' ? 'down' : 'up';
        const side = fits[first] ? first : fits[second] ? second : 'over';
        el.dataset.side = side;
        put('--y', side === 'up' ? up : side === 'down' ? down : H - h - 14);
        const w = say.offsetWidth, x = Math.min(Math.max((r.left + r.right) / 2 - w / 2, 14), W - w - 14); put('--x', x); put('--tip', Math.min(Math.max((r.left + r.right) / 2 - x, 26), w - 26));
      }
    };
    const tick = (at: number) => {
      raf = requestAnimationFrame(tick);
      if (at - last > 140) {
        last = at;
        if (step.until?.()) { cancelAnimationFrame(raf); next(); return; }
        setAway(overlayOpenCount() > 0 || !!document.querySelector('[data-radial]'));
        const best = find(step.at, at - from < 900);
        if (best ? best !== target : target && (!target.isConnected || !shown(target))) {
          const had = !!target;
          target = best; placed = false; was = '';
          if (had && !target) { from = at; setSpot('look'); step.go?.(); }
        }
        if (!target && at - from > 3500) setSpot((s) => (s === 'look' ? 'lost' : s));
      }
      if (!target) return;
      const r = target.getBoundingClientRect(), H = window.innerHeight;
      if (!placed) { placed = true; if (r.top < 84 || r.bottom > H - 110) target.scrollIntoView({ block: 'center', behavior: bold ? 'smooth' : 'auto' }); setSpot('on'); }
      const key = `${r.left.toFixed(1)},${r.top.toFixed(1)},${r.width.toFixed(1)},${r.height.toFixed(1)},${window.innerWidth},${H},${root.current?.dataset.spot}`;
      if (key !== was) { was = key; paint(r); }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [step, channel, bold, next]);

  // 找不到、也没写找不到怎么说：这一步跳过去
  useEffect(() => { if (spot === 'lost' && !step?.lost) next(); }, [spot, step, next]);
  if (!step) return null;
  const lost = spot === 'lost', task = !!step.until && !step.soft && !lost, n = run.steps.length;
  /** 点在暗处：要做的那种晃一下那句话，只是看看的就当知道了 */
  const miss = () => { if (task) setNudge((v) => v + 1); else next(); };
  return createPortal(
    <div ref={root} className={`co co-${channel === 'neutral' ? 'p0' : channel} ${zClass.coach}`} data-spot={spot} data-away={away || undefined} data-still={!bold || undefined} data-coach-open="">
      {spot === 'on' && (
        <svg key={`s${i}`} className="co-art" aria-hidden width="100%" height="100%">
          <path className="co-dim" fillRule="evenodd" />
          <g className="co-pop"><path className="co-edge" /><path className="co-edge co-edge2" /></g>
          {step.hand !== 'swipe' && <path className="co-wave" pathLength={1} data-hand={step.hand ?? 'tap'} />}
        </svg>
      )}
      {spot === 'on' && ['t', 'b', 'l', 'r'].map((k) => <i key={k} aria-hidden className="co-wall" data-k={k} onClick={miss} />)}
      {spot === 'on' && step.hand === 'swipe' && <i aria-hidden className="co-swipe"><svg viewBox="0 0 64 24"><path d="M13 4 4 12l9 8M4 12h56M51 4l9 8-9 8" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg></i>}
      {spot !== 'look' && (
        <div key={`b${i}-${nudge}`} className="co-say" role="dialog" aria-label="跟我来" data-nudge={nudge > 0 || undefined}>
          <i aria-hidden className="co-bg" /><i aria-hidden className="co-tip" />
          <p aria-live="polite"><b>{lost ? step.lost : step.text}</b>{!lost && step.note && <small>{step.note}</small>}</p>
          <div>
            {n > 1 && <em aria-hidden>{i + 1}/{n}</em>}
            <button type="button" data-quiet={task || undefined} onClick={task ? stopCoach : next}>{task ? '先不做了' : i + 1 < n ? '下一个' : '知道了'}</button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
