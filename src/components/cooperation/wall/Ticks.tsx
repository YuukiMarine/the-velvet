/**
 * 卡墙底下的刻度：一张牌一格，空白牌是个空圈；整条都能点、能拖，按横向位置落到最近一格。
 * 当前那格：蓝 = 斜刻度伸长、黄 = 四角星、红 = 白边红星。样式在 bond-wall.css。
 */
import { useRef, type PointerEvent } from 'react';
import { useUiChannel } from '@/ui/useUiChannel';
import { TickStar } from './BondStage';

export const Ticks = ({ count, index, add, off, label, text, onJump }: { count: number; index: number; /** 最后一格是空白牌 */ add?: boolean; /** 这一格淡下去（选不了） */ off?: (i: number) => boolean; label: string; /** 读屏念的当前那张 */ text?: string; onJump: (i: number) => void }) => {
  const box = useRef<HTMLDivElement>(null), held = useRef(false), star = useUiChannel() === 'p5';
  const jump = (e: PointerEvent) => {
    const r = box.current?.getBoundingClientRect();
    if (r?.width) onJump(Math.max(0, Math.min(count - 1, Math.floor(((e.clientX - r.left) / r.width) * count))));
  };
  return (
    <div
      ref={box} className="bw-ticks" role="slider" tabIndex={0} aria-label={label} aria-valuemin={1} aria-valuemax={count} aria-valuenow={index + 1} aria-valuetext={text}
      onPointerDown={(e) => { held.current = true; jump(e); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ } }}
      onPointerMove={(e) => { if (held.current) jump(e); }}
      onPointerUp={() => { held.current = false; }}
      onPointerCancel={() => { held.current = false; }}
      onKeyDown={(e) => {
        const to = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: count - 1 }[e.key];
        if (to !== undefined) { e.preventDefault(); onJump(to); }
      }}
    >
      {Array.from({ length: count }, (_, i) => {
        const on = i === index, blank = add && i === count - 1;
        return <span key={i} aria-hidden className="bw-tick" data-on={on || undefined} data-add={blank || undefined} data-off={off?.(i) || undefined}>{on && star && !blank ? <TickStar /> : <i />}</span>;
      })}
    </div>
  );
};
