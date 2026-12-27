/**
 * 刻度尺（第 38 批 v）：拨一下选多少分钟。
 *
 * 用浏览器自己的横向滚动 + 吸附，惯性和手感都是系统的；指针固定，尺子在底下走。
 * 鼠标没有「滑」：按住拖、点某一格、方向键都行。值由外面给（旁边那排常用档一点，尺子自己滑过去）。
 */
import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { cx } from '@/components/ledger/ui/parts';
import { triggerLightHaptic } from '@/utils/feedback';
import { copyFill } from '@/i18n/source';

/** 一格多宽 */
const STEP = 23;

export function Ruler({ values, value, onChange, onMoving, tall = false, label, ptr = 62, big = (v) => v % 15 === 0, text = (v) => copyFill('{0} 分钟', v) }: {
  /** 每一格的值，从小到大 */
  values: readonly number[];
  value: number;
  onChange: (v: number) => void;
  /** 尺子动起来 / 停稳了 */
  onMoving?: (on: boolean) => void;
  /** 指针就是那一格自己：画得又粗又长。不然是一枚小三角 */
  tall?: boolean;
  label: string;
  /** 指针离左边多远。只能往小了选的时候靠右放，小的那一头才看得见 */
  ptr?: number;
  /** 哪些格画长、底下写数字 */
  big?: (v: number) => boolean;
  /** 读屏念什么 */
  text?: (v: number) => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const at = Math.max(0, values.indexOf(value));
  /** 正在自己滑去的那一格：滑到之前路过的格子不算数 */
  const going = useRef<number | null>(null);
  const seen = useRef(at);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  const move = (i: number, smooth: boolean) => {
    const el = box.current;
    if (!el) return;
    going.current = i;
    el.scrollTo({ left: i * STEP, behavior: smooth ? 'smooth' : 'auto' });
  };
  // 外面换了值（点常用档 / 沿用上次的）：滑过去。自己滚出来的那次值已经对上了，不动
  const first = useRef(true);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (first.current) { first.current = false; el.scrollLeft = at * STEP; going.current = at; seen.current = at; return; }
    if (seen.current !== at) { seen.current = at; move(at, true); }
  }, [at]);

  const calm = useRef(0);
  useEffect(() => () => window.clearTimeout(calm.current), []);
  const stir = () => {
    if (!onMoving) return;
    if (!calm.current) onMoving(true);
    window.clearTimeout(calm.current);
    calm.current = window.setTimeout(() => { calm.current = 0; onMoving(false); }, 130);
  };

  const onScroll = () => {
    const el = box.current;
    if (!el) return;
    stir();
    const i = Math.max(0, Math.min(values.length - 1, Math.round(el.scrollLeft / STEP)));
    if (going.current !== null) {
      if (Math.abs(el.scrollLeft - going.current * STEP) < 1.5) going.current = null;
      return;
    }
    if (i === seen.current) return;
    seen.current = i;
    triggerLightHaptic();
    onChange(values[i]);
  };
  const step = (d: number) => {
    const i = Math.max(0, Math.min(values.length - 1, at + d));
    if (i !== at) { seen.current = i; move(i, false); onChange(values[i]); }
  };

  const width = ptr + (values.length - 1) * STEP;
  const art = useMemo(() => values.map((v, i) => {
    const x = ptr + i * STEP;
    const long = big(v);
    return { v, x, long };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [values, ptr]);

  return (
    <div className="tr-ruler" style={{ '--ptr': `${ptr}px` } as CSSProperties}>
      <div
        ref={box} className="run" role="slider" tabIndex={0} aria-label={label} aria-valuemin={values[0]} aria-valuemax={values[values.length - 1]} aria-valuenow={value} aria-valuetext={text(value)}
        data-testid="trial-ruler"
        onScroll={onScroll}
        onPointerDown={(e) => {
          going.current = null;
          if (e.pointerType === 'mouse' && e.button === 0) drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          if (!d.moved && Math.abs(e.clientX - d.x) < 4) return;
          if (!d.moved) { d.moved = true; e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.classList.add('drag'); }
          e.currentTarget.scrollLeft = d.left - (e.clientX - d.x);
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d?.moved) return;
          e.currentTarget.classList.remove('drag');
          move(seen.current, true);
        }}
        onPointerCancel={(e) => { drag.current = null; e.currentTarget.classList.remove('drag'); }}
        onClick={(e) => {
          // 点某一格：直接过去（拖完松手的那一下不算）
          const el = e.currentTarget;
          const i = Math.round((e.clientX - el.getBoundingClientRect().left + el.scrollLeft - ptr) / STEP);
          if (going.current !== null || i < 0 || i >= values.length || i === at) return;
          triggerLightHaptic();
          onChange(values[i]);
        }}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'PageUp' ? 3 : e.key === 'PageDown' ? -3 : 0;
          if (!d) return;
          e.preventDefault();
          step(d);
        }}
      >
        {/* 右边留到「指针右侧那么宽」：最后一格也走得到指针底下 */}
        <div className="scale" style={{ width: `calc(100% + ${width - ptr}px)` }} aria-hidden>
          {art.map((t) => <i key={t.v} style={{ left: t.x }} />)}
          <svg width={width + 40} height="60">
            {art.map((t, i) => (
              <line key={t.v} x1={t.x + (tall && i === at ? 5 : 3)} x2={t.x - (tall && i === at ? 5 : t.long ? 4 : 2)} y1={tall && i === at ? 7 : 16} y2={tall && i === at ? 43 : t.long ? 38 : 30} strokeWidth={i === at ? (tall ? 7 : 4) : t.long ? 3 : 2} className={cx('tick', i === at ? 'now' : i < at && 'in')} />
            ))}
            {art.map((t, i) => t.long && i !== at && <text key={t.v} x={t.x - 5} y="55" textAnchor="middle" className="num">{t.v}</text>)}
          </svg>
        </div>
      </div>
      <i className="ptr" aria-hidden />
    </div>
  );
}
