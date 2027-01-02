/**
 * 能拖着排、能开能关的一列（设置 → 排版和手势）。开着的在上面、按先后排；关掉的沉到下面。
 * 按住左边的把手拖；键盘、读屏在把手上按上下键挪。拖到屏幕边上页面自己滚。
 */
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { Toggle } from '@/components/Toggle';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { pageScroller } from '@/ui/pageScroll';
import { triggerLightHaptic } from '@/utils/feedback';
import './sort.css';

export interface SortItem { id: string; label: string; note?: string; on: boolean; /** 关不掉的 */ fixed?: boolean; /** 现在开不了（已经满了） */ full?: boolean; /** 开关前面挂的小键 */ side?: ReactNode }

export const SortList = ({ items, label, onChange }: { items: SortItem[]; label: string; onChange: (ids: string[], /** 关掉的 */ off: string[]) => void }) => {
  const on = items.filter((x) => x.on), off = items.filter((x) => !x.on), box = useRef<HTMLUListElement>(null);
  const [held, setHeld] = useState<{ id: string; at: number; to: number; dy: number; h: number } | null>(null);
  const grab = useRef<{ y: number; top: number; last: number; raf: number } | null>(null);
  const save = (next: SortItem[], rest = off) => onChange(next.map((x) => x.id), rest.map((x) => x.id));
  const move = (from: number, to: number) => { if (to < 0 || to >= on.length || to === from) return; const next = [...on]; next.splice(to, 0, next.splice(from, 1)[0]); save(next); };
  const flip = (x: SortItem) => (x.on ? save(on.filter((y) => y !== x), [x, ...off]) : save([...on, x], off.filter((y) => y !== x)));

  const scrolled = () => pageScroller(box.current)?.scrollTop ?? 0;
  const follow = (y: number) => setHeld((h) => {
    const g = grab.current;
    if (!h || !g) return h;
    const dy = y - g.y + scrolled() - g.top, to = Math.min(on.length - 1, Math.max(0, h.at + Math.round(dy / h.h)));
    if (to !== h.to) triggerLightHaptic();
    return { ...h, dy, to };
  });
  const roll = () => {
    const g = grab.current, root = pageScroller(box.current);
    if (!g || !root) return;
    const step = g.last < 110 ? -7 : g.last > window.innerHeight - 130 ? 7 : 0;
    if (step) { root.scrollTop += step; follow(g.last); }
    g.raf = requestAnimationFrame(roll);
  };
  useEffect(() => () => { if (grab.current) cancelAnimationFrame(grab.current.raf); }, []);
  const down = (e: PointerEvent<HTMLButtonElement>, x: SortItem, at: number) => {
    if (e.button !== 0) return;
    const row = e.currentTarget.closest('li')!;
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { y: e.clientY, top: scrolled(), last: e.clientY, raf: requestAnimationFrame(roll) };
    setHeld({ id: x.id, at, to: at, dy: 0, h: row.offsetHeight });
    triggerLightHaptic();
  };
  const drop = (keep: boolean) => { const h = held; if (grab.current) cancelAnimationFrame(grab.current.raf); grab.current = null; setHeld(null); if (keep && h) move(h.at, h.to); };
  const key = (e: KeyboardEvent, at: number) => { const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (d) { e.preventDefault(); move(at, at + d); } };

  return (
    <ul ref={box} className="srt" aria-label={label} data-drag={held ? '' : undefined}>
      {[...on, ...off].map((x, i) => {
        const shift = !held || !x.on ? 0 : x.id === held.id ? held.dy : i > held.at && i <= held.to ? -held.h : i < held.at && i >= held.to ? held.h : 0;
        return (
          <li key={x.id} data-on={x.on || undefined} data-held={held?.id === x.id || undefined} data-sort={x.id} style={shift ? { transform: `translate3d(0, ${shift}px, 0)` } : undefined}>
            {x.on
              ? <button type="button" className="srt-grip" aria-label={copyFill('{0}，第 {1} 个。按住拖着排，或者按上下键', x.label, i + 1)} onPointerDown={(e) => down(e, x, i)} onPointerMove={(e) => { if (grab.current) { grab.current.last = e.clientY; follow(e.clientY); } }} onPointerUp={() => drop(true)} onPointerCancel={() => drop(false)} onKeyDown={(e) => key(e, i)}><i aria-hidden /></button>
              : <span aria-hidden className="srt-grip" />}
            <span className="srt-say"><b>{x.label}</b>{x.note && <small>{x.note}</small>}</span>
            {x.side}
            {x.fixed ? <em>{copyText('一直在')}</em> : <Toggle checked={x.on} disabled={!x.on && x.full} onChange={() => flip(x)} aria-label={x.label} />}
          </li>
        );
      })}
    </ul>
  );
};
