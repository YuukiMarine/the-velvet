import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

/**
 * 量一量下面那一摞（血条、自己、状态签、指令盘或面板）和上面那块名牌实际多高，写成 .bt-root 上的变量：
 *   --pad    那一摞的高度（扣掉 --more，两样在 battle.css 里总是加在一起用）
 *   --perch  状态签下沿离屏幕底多远，蝴蝶、电视、短刀站在这条线上
 *   --own    自己的状态签占多高，技能列表按它让位（最矮的手机上它挪到头像左边，不占高）
 *   --crown  名牌和敌人的状态签到哪为止，影子的头不能越过它
 * 状态签有几行、面具列表有几条、对话占几行都不一定，按估的数排，一多就全挤在一起。
 */
/** 血条、自己、状态签跟着台面一起挪：指令盘换成面板时那一摞一下变高，它们会先蹦上去压住影子，台面过几帧才到。时长和曲线同 .bt-scene 的 transition */
const RIDE: KeyframeAnimationOptions = { duration: 260, easing: 'cubic-bezier(.2, .8, .3, 1)', composite: 'add' };

export const useStack = () => {
  const root = useRef<HTMLDivElement>(null), line = useRef<number | null>(null);
  const fit = useCallback(() => {
    const el = root.current, pad = el?.querySelector<HTMLElement>('.bt-pad'), top = el?.querySelector<HTMLElement>('.bt-top');
    if (!el || !pad || !top) return;
    const own = pad.querySelector<HTMLElement>('.bt-buffs'), me = pad.querySelector<HTMLElement>('.bt-me');
    const end = (e: HTMLElement | null) => (e ? e.offsetTop + e.offsetHeight : 0), all = pad.offsetHeight;
    const aside = !!own && getComputedStyle(own).position === 'absolute';
    const put = (name: string, value: string) => { if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value); };
    put('--pad', `calc(${all}px - var(--more))`);
    put('--perch', `${all - Math.max(aside ? 0 : end(own), end(me))}px`);
    put('--own', `${aside ? 0 : own?.offsetHeight ?? 0}px`);
    put('--crown', `${end(top)}px`);
    const target = pad.querySelector<HTMLElement>('.bt-target'), now = target ? all - target.offsetTop : null, was = line.current;
    line.current = now;
    if (now === null || was === null || Math.abs(now - was) < 8 || el.closest('[data-still]') || el.hasAttribute('data-hard')) return;
    for (const e of [target, me, own]) if (e && typeof e.animate === 'function') e.animate([{ transform: `translateY(${now - was}px)` }, { transform: 'translateY(0)' }], RIDE);
  }, []);
  useLayoutEffect(fit);
  // 没有重新渲染、大小却变了的时候（转屏、字体到了）再量一次；挪到下一帧，免得一边量一边改
  useEffect(() => {
    const pad = root.current?.querySelector('.bt-pad'), top = root.current?.querySelector('.bt-top');
    if (!pad || !top || typeof ResizeObserver === 'undefined') return;
    let raf = 0;
    const watch = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); });
    watch.observe(pad); watch.observe(top);
    return () => { cancelAnimationFrame(raf); watch.disconnect(); };
  }, [fit]);
  return root;
};
