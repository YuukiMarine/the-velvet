/**
 * FAB 让位（第 22 批 · 用户反馈「+ 号挡住已完成任务的恢复 / 删除」）。
 *
 * 右下角的「+」是 fixed 定位，归档区卡片右侧那排小钮（编辑 / 删除 / 恢复）贴卡片右缘，
 * 条目少、页面不滚的时候正好落在它底下，点不到。给会被盖的那排钮打 `data-fab-avoid`，
 * FAB 一旦和它们相交就往上滑到那排钮上面，离开再滑回；只动 FAB 自己的 transform，不改卡片布局。
 *
 * 还有一类是「最好别压着」的字：行尾的时间和进度、小节头的件数，打 `data-fab-shy`。这些一屏里到处都是，
 * 一路滚一路躲反而晃眼，所以只在手停下来以后挪一次：在底栏上沿到往上 84px 之间找一处压得最少、离原位最近的。
 *
 * 测量时机：滚动（capture，任何滚动容器都收得到）、窗口尺寸变化、内容高度变化（ResizeObserver）、
 * 列表增删（MutationObserver 只看 childList）。全部合并到一帧里算，避免抖。
 * 用法：把返回的 ref / style 挂在 FAB 的 fixed 外壳上（motion 元件自己管 transform，外壳要是普通 div）；
 * 「+」不是方的就把轮廓也给进来，字落在星角之间的空处不算压着。
 */
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { usePageLive } from './pageLive';

const GAP = 10;
/** 最多抬这么高：几排钮叠在一起时抬过两排就够用了，再高「+」就像飞走了 */
const MAX_SHIFT = 200;
const SELECTOR = '[data-fab-avoid]', SHY = '[data-fab-shy]';
/** 停下来以后：往下贴到底栏上沿留 FOOT；还压着字的话可以再挤一点，最少留 SQUEEZE。往上最多挪 SHY_UP；这么久没动静才算停下来 */
const FOOT = 8, SQUEEZE = 2, SHY_UP = 84, IDLE_MS = 170;
/** 停下来那次量的时候，列表的进场动画可能还没放完，字还没落到位：再等一会儿补量一次 */
const LATE_MS = 900;

interface Box { left: number; right: number; top: number; bottom: number }
/** 「+」的轮廓：从上到下 [高度, 从正中往两边各伸出多远]，都按整颗的高和宽算（0.5 = 伸到边） */
export type FabShape = readonly (readonly [y: number, half: number])[];
const SQUARE: FabShape = [[0, 0.5], [1, 0.5]];
const halfAt = (shape: FabShape, y: number) => {
  const i = shape.findIndex(([at]) => at >= y);
  if (i < 0 || (i === 0 && shape[0][0] > y)) return -1;
  if (i === 0) return shape[0][1];
  const [y0, a] = shape[i - 1], [y1, b] = shape[i];
  return a + ((b - a) * (y - y0)) / (y1 - y0);
};
/** 「+」的顶在 top 的时候，这处字被它盖掉几成；room = 轮廓外面再放宽几像素 */
const covered = (t: DOMRect, base: Box, top: number, shape: FabShape, room: number) => {
  const w = base.right - base.left, h = base.bottom - base.top, mid = (base.left + base.right) / 2, rows = 8;
  let sum = 0;
  for (let i = 0; i < rows; i++) {
    const y = t.top + ((i + 0.5) * t.height) / rows, half = Math.max(halfAt(shape, (y - top) / h), room ? halfAt(shape, (y - room - top) / h) : -1, room ? halfAt(shape, (y + room - top) / h) : -1);
    if (half >= 0) sum += Math.max(0, Math.min(t.right, mid + half * w + room) - Math.max(t.left, mid - half * w - room));
  }
  return sum / rows / t.width;
};
/** 同一页里、和「+」同一竖条里的那些。几页同时在，别的页收着的不算 */
const inLane = (home: ParentNode, selector: string, base: Box, pad: number) => Array.from(home.querySelectorAll<HTMLElement>(selector))
  .map((el) => el.getBoundingClientRect())
  .filter((t) => t.width > 0 && t.height > 0 && t.left < base.right + pad && t.right > base.left - pad);

/** 停下来以后站哪儿（往上为正）：不碰小钮，压住的字越少越好，挨得太紧的也算一点，挪远一点算一小笔。没有地方站返回 null */
function restAt(home: ParentNode, base: Box, buttons: DOMRect[], shape: FabShape): number | null {
  const words = inLane(home, SHY, base, -3);
  // 侧栏也带着这个标记（宽屏用，手机上收着），只认真的垫在脚下的那条
  const nav = Array.from(document.querySelectorAll('[data-vt="nav"]')).map((el) => el.getBoundingClientRect().top).find((top) => top >= base.bottom);
  const room = (foot: number) => (nav === undefined ? 0 : Math.max(0, Math.floor(nav - foot - base.bottom)));
  const loose = room(FOOT), down = room(SQUEEZE), up = Math.min(SHY_UP, base.top - 8);
  let best: number | null = null, least = Infinity;
  for (let s = -down; s <= up; s++) {
    const top = base.top - s, bottom = base.bottom - s;
    if (buttons.some((t) => t.top < bottom + 2 && t.bottom > top - 2)) continue;
    const cost = words.reduce((n, t) => n + covered(t, base, top, shape, 0) * 600 + covered(t, base, top, shape, 6) * 60, Math.abs(s) * 1.5 + (-s > loose ? 24 : 0))
      + buttons.reduce((n, t) => n + (t.top < bottom + 6 && t.bottom > top - 6 ? 40 : 0), 0);
    if (cost < least) { least = cost; best = s; }
  }
  return best;
}

export function useFabDodge(shape: FabShape = SQUARE, on = true): { ref: RefObject<HTMLDivElement>; style: CSSProperties } {
  // 这一页收起来的时候不用量，也别动它：正在离开的那页还看得见
  const live = usePageLive(), enabled = live && on;
  const ref = useRef<HTMLDivElement>(null);
  const shiftRef = useRef(0);
  const [shift, setShift] = useState(0);

  useEffect(() => {
    if (!enabled) { if (live) { shiftRef.current = 0; setShift(0); } return; }
    let raf = 0, still = 0;
    const measure = (idle: boolean) => {
      raf = 0;
      const fab = ref.current;
      if (!fab) return;
      const r = fab.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      // 壳上带着位移（还可能正在 220ms 的滑动过渡中）：按**此刻实际生效**的 transform 还原成「不让位」时的位置，
      // 不能拿 shiftRef 去减——过渡中途矩形和目标位移对不上，会一路叠加着往上飞
      let live = 0;
      try {
        const tf = getComputedStyle(fab).transform;
        if (tf && tf !== 'none') live = new DOMMatrixReadOnly(tf).m42;
      } catch { live = -shiftRef.current; }
      const base = { left: r.left, right: r.right, top: r.top - live, bottom: r.bottom - live };
      let next = 0;
      // 从下往上推：每找到一排挡住的钮，就把 FAB 抬到它上面，再看抬完会不会撞上更上面的那排
      const home = fab.closest('[data-screen]') ?? document, targets = inLane(home, SELECTOR, base, GAP).sort((a, b) => b.top - a.top), now = shiftRef.current;
      const rest = idle ? restAt(home, base, targets, shape) : null;
      // 还在滚：现在站的地方没碰着小钮就不动
      if (!idle && !targets.some(t => t.top < base.bottom - now + 2 && t.bottom > base.top - now - 2)) return;
      // 一行一颗钮的名单里，两颗之间放得下「+」、放不下它外面那圈空：先按宽松的找，找不着就贴近一点再找
      if (rest === null) for (const gap of [GAP, 2]) {
        next = 0;
        let clear = false;
        for (let pass = 0; pass < 4 && !clear; pass++) {
          const top = base.top - next, bottom = base.bottom - next;
          const hit = targets.find(t => t.top < bottom + gap && t.bottom > top - gap);
          if (hit) next = base.bottom - hit.top + gap; else clear = true;
        }
        if (clear && next <= MAX_SHIFT) break;
      }
      // 别抬出屏幕、也别飞太高
      next = rest ?? Math.max(0, Math.min(next, MAX_SHIFT, base.top - 8));
      if (Math.abs(next - shiftRef.current) < 0.5) return;
      shiftRef.current = next;
      setShift(next);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(() => measure(false));
      window.clearTimeout(still);
      still = window.setTimeout(() => { measure(true); still = window.setTimeout(() => measure(true), LATE_MS - IDLE_MS); }, IDLE_MS);
    };

    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    // 页面在自己那块屏里滚，html 的高度不会变：内容长高、字体换上、图片载完，要看这一页的内容有多高
    ro?.observe(ref.current?.closest('[data-page-pad]') ?? document.documentElement);
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true });
    schedule();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(still);
      window.removeEventListener('scroll', schedule, { capture: true } as EventListenerOptions);
      window.removeEventListener('resize', schedule);
      ro?.disconnect();
      mo.disconnect();
    };
  }, [enabled, shape]);

  return {
    ref,
    style: shift ? { transform: `translateY(${-shift}px)`, transition: 'transform 220ms ease' } : { transition: 'transform 220ms ease' },
  };
}
