/**
 * 名单沿着一条斜线排：P3R 的社群列表越往下越往右错，P5R 的 COOPERATION 越往下越往左错。
 * 整列斜切一刀、每一行再切回来，行就落在斜线上；页面滚多少，整列就横着让多少——
 * 屏幕上那条斜线始终停在原处，行是沿着它滑过去的，和原作翻列表一样。
 *
 * fan：P4R 的人格一览是一块侧过去的面板，上面的行往下斜、下面的行往上斜。这里按每行此刻在屏幕
 * 多高的地方给一个角度，滚动时行跟着转。
 *
 * 只写 transform，不写 CSS 变量：变量会让底下几百个节点跟着重算样式。
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { pageScroller } from '@/ui/pageScroll';

/** 行在屏幕高度的几成处 → 斜几度（顶上 +1.2，底下 -2.8） */
const fanAt = (y: number) => Math.max(-3, Math.min(1.6, 1.2 - (y - 0.22) * 5.7));

export const useRail = (deg: number, fan = false): RefObject<HTMLDivElement> => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current, page = pageScroller(el);
    if (!el) return;
    const rows = () => Array.from(el.getElementsByClassName('rw-in')) as HTMLElement[];
    if (!deg || !page) { el.style.transform = ''; rows().forEach((x) => { x.style.transform = ''; }); return; }
    const lean = Math.tan((deg * Math.PI) / 180);
    let frame = 0;
    const put = () => {
      frame = 0;
      // 先读后写：高度只读一遍，不来回逼浏览器排版
      const list = fan ? rows() : [], top = fan ? el.getBoundingClientRect().top : 0, tall = window.innerHeight;
      const turn = list.map((x) => (top + (x.parentElement?.offsetTop ?? 0) + x.offsetHeight / 2) / tall);
      el.style.transform = `translate3d(${(-page.scrollTop * lean).toFixed(2)}px, 0, 0) skewX(${deg}deg)`;
      list.forEach((x, k) => { if (turn[k] > -0.2 && turn[k] < 1.2) x.style.transform = `skewX(${-deg}deg) rotate(${fanAt(turn[k]).toFixed(3)}deg)`; });
    };
    const later = () => { frame ||= requestAnimationFrame(put); };
    put();
    page.addEventListener('scroll', later, { passive: true });
    // 换筛选、多出一行标签：行的位置变了，角度要重算
    const watch = fan && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(later) : null;
    watch?.observe(el);
    return () => { page.removeEventListener('scroll', later); watch?.disconnect(); cancelAnimationFrame(frame); };
  }, [deg, fan]);
  return ref;
};
