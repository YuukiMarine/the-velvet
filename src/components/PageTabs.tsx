/**
 * 页面顶上并排的几个大词（行动：记录 / 任务；羁绊：同伴 / 组织；成就：成就 / 技能 / 图鉴）。它们就是页面标题，选中的那个最大。
 *   蓝 —— 蓝斜块压白字，右下一颗洋红小角
 *   黄 —— 衬线大字，背后一轮橙色太阳，下面一行英文
 *   红 —— 一字一块的剪字，中间红斜杠
 *   自定义 —— 大小字，底下一道会滑过去的斜线
 * 点另一个词切过去，横着拖一下也行。三个词的时候字号各小一档，320 宽也排得下；
 * 主题包、别的语言把词换长了，整排一起缩，不伸出屏幕、不压右边的小键。
 */
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import { BackButton } from '@/components/BackButton';
import { wordEm } from '@/components/cheer/fit';
import { ClassicTabs, type BigHead } from '@/components/classic/ClassicTabs';
import { P3R, slantClip } from '@/components/p3r/kit';
import { P5R, P5_TITLE_FONT } from '@/components/p5r/kit';
import { useClassic, useShellChannel } from '@/ui/useUiChannel';
import { triggerNavFeedback } from '@/utils/feedback';
import { springSnappy, TAP } from '@/utils/motion';
import { usePageLive } from '@/ui/pageLive';
import { usePack } from '@/themepack/runtime';
export interface PageTab<T extends string> { id: T; label: string; /** 里面有新动静：右上角一颗红点 */ dot?: boolean; /** 读屏念什么 */ aria?: string; testId?: string }

/** 红频道选中的那个词，一字一种底 */
const TILES = [
  { bg: 'var(--p5-paper, #f0e9df)', fg: 'var(--p5-red, #c00008)' },
  { bg: '#050505', fg: '#f8f8f6' },
  { bg: 'var(--p5-red, #c00008)', fg: '#f8f8f6' },
  { bg: '#9b9791', fg: '#050505' },
];
const SERIF = { fontFamily: 'var(--p4-display-font, serif)' };

export const PageTabs = <T extends string>({ items, value, onPick, label, name, word, big, onBack, className = '' }: {
  items: PageTab<T>[]; value: T; onPick: (id: T) => void; /** 读屏用：这一排是干什么的 */ label: string;
  /** 和 PagePanel 对上号的前缀；换一整页的（同伴 / 组织）不用给 */ name?: string;
  /** 黄频道标题下面、自定义频道角上的那行英文 */ word?: ReactNode;
  /** 朴素界面 + 蓝：上一版这一页的大标题和背后的英文；不给就还是这排词 */ big?: BigHead; onBack?: () => void; className?: string;
}) => {
  const classic = useClassic(), channel = useShellChannel(), at = items.findIndex((x) => x.id === value), many = items.length > 2, solo = items.length < 2;
  const pick = (x?: PageTab<T>) => { if (!x || x.id === value) return; triggerNavFeedback(); onPick(x.id); };
  const onDragEnd = (_e: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => { if (Math.abs(info.offset.x) > 40) pick(items[at + (info.offset.x < 0 ? 1 : -1)]); };
  const list = { role: 'tablist', 'aria-label': label };
  // 默认的词都是两个字，照 320 宽排过；只有换长了才量一次剩多宽、按字宽估出要缩多少
  // 主题包能把大标题整个放大缩小（type.displayScale）：放大了也得量一次，别顶出屏幕
  const scale = usePack()?.type.displayScale ?? 1;
  const root = useRef<HTMLDivElement>(null), long = scale > 1 || items.some((x) => x.label.length > (solo ? 5 : 2)), [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    if (!long) return;
    const read = () => setRoom((root.current?.clientWidth ?? 0) - (onBack ? 44 : 0) - (channel === 'p4' ? 48 : 8));
    read(); window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, [long, channel, onBack]);
  // letter = 每个字左右跟着字号缩的留白，still = 不跟着缩的宽（描边、缝、底块两头）
  const fit = (on: number, rest: number, gap: number, still: (on: boolean, letters: number) => number, letter: (on: boolean) => number = () => 0) => {
    let give = 0, hold = gap * (items.length - 1);
    for (const x of items) { const own = x.id === value, n = Array.from(x.label).length; give += (own ? on : rest) * wordEm(x.label) + n * letter(own); hold += still(own, n); }
    return long && room > 0 ? Math.max(0.5, Math.min(scale, (room - hold) / give)) : Math.min(1, scale);
  };
  const drag = { drag: solo ? (false as const) : ('x' as const), dragConstraints: { left: 0, right: 0 }, dragElastic: 0.15, onDragEnd };
  const tab = (x: PageTab<T>) => ({
    type: 'button' as const, role: 'tab', id: name && `${name}-tab-${x.id}`, 'aria-selected': x.id === value, 'aria-controls': name && `${name}-panel-${x.id}`, 'aria-label': x.aria, 'data-testid': x.testId, onClick: () => pick(x),
  });
  const dot = (x: PageTab<T>, on: string, ring: string) => x.dot && x.id !== value
    ? <span aria-hidden className="absolute -right-1.5 -top-1 z-10 h-2.5 w-2.5 rounded-full" style={{ background: on, boxShadow: `0 0 0 2px ${ring}` }} /> : null;

  if (classic && big) return <ClassicTabs big={big} items={items} value={value} tab={tab} label={label} onBack={onBack} className={className} />;

  if (channel === 'p5') {
    const k = fit(many ? 25 : 27, many ? 15 : 17, many ? 10 : 42, (_, n) => n * 9, (on) => (on ? (many ? 14 : 16) : many ? 10 : 12)), z = (px: number) => `${Math.round(px * k * 10) / 10}px`;
    return (
      <div ref={root} className={`flex items-end gap-2.5 ${className}`}>
        {onBack && (
          <button type="button" onClick={onBack} aria-label="返回" className="relative mb-1 grid h-9 w-9 shrink-0 place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p5-red,#c00008)]" style={{ background: P5R.paper, border: '2.5px solid #050505', boxShadow: '3px 3px 0 #000000', clipPath: 'polygon(2px 1px, calc(100% - 1px) 3px, calc(100% - 3px) calc(100% - 1px), 1px calc(100% - 3px))' }}>
            <span aria-hidden className="h-0 w-0 border-y-[7px] border-r-[11px] border-y-transparent" style={{ borderRightColor: '#050505' }} />
          </button>
        )}
        <motion.div {...list} {...drag} className={`relative inline-flex min-w-0 select-none items-end pt-2 ${many ? 'gap-2.5' : 'gap-3'}`}>
          {items.map((x, i) => {
            const on = x.id === value;
            return (
              <Fragment key={x.id}>
                {i > 0 && !many && <span aria-hidden className="pb-2 text-[32px] font-black leading-none" style={{ color: P5R.red, fontFamily: P5_TITLE_FONT, transform: 'rotate(10deg)', textShadow: '2px 2px 0 #000000' }}>/</span>}
                <motion.button {...tab(x)} whileTap={TAP} className="relative cursor-pointer">
                  <span className="inline-flex items-start gap-[3px]">
                    {Array.from(x.label).map((c, k) => (
                      <motion.span
                        key={k}
                        animate={{ fontSize: z(on ? (many ? 25 : 27) : many ? 15 : 17), rotate: on ? (k % 2 ? 2.6 : -3) : k % 2 ? -2 : 2, y: on ? (k % 2 ? 5 : 0) : k % 2 ? 3 : 0 }}
                        transition={springSnappy}
                        className="inline-flex items-center justify-center font-black leading-none"
                        style={{ padding: on ? (many ? `6px ${z(7)}` : `7px ${z(8)}`) : many ? `4px ${z(5)}` : `5px ${z(6)}`, background: on ? TILES[k % 4].bg : P5R.paper, color: on ? TILES[k % 4].fg : P5R.grey, border: '3px solid #050505', boxShadow: '0 0 0 2.5px var(--p5-paper, #f0e9df), 5px 6px 0 #000000', fontFamily: P5_TITLE_FONT }}
                      >
                        {c}
                      </motion.span>
                    ))}
                  </span>
                  {dot(x, P5R.red, P5R.paper)}
                </motion.button>
              </Fragment>
            );
          })}
        </motion.div>
      </div>
    );
  }

  if (channel === 'p3') {
    const size = { color: P3R.ink, fontSize: 22 * fit(22, 22, many ? 16 : 20, (on) => (on ? (many ? 48 : 56) : 0)) };
    return (
      <div ref={root} className={`relative flex min-w-0 items-center ${className}`}>
        {onBack && (
          <button type="button" onClick={onBack} aria-label="返回" className="-ml-1 mr-1 grid h-11 w-8 shrink-0 place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p3r-blue,#1b57ff)]">
            <span aria-hidden className="h-[17px] w-[14px]" style={{ background: P3R.ink, clipPath: 'polygon(100% 0, 100% 100%, 0 50%)' }} />
          </button>
        )}
        <div {...list} className={`flex min-w-0 items-center pt-1 ${many ? 'gap-4' : 'gap-5'}`}>
          {items.map((x) => {
            const on = x.id === value;
            return (
              <button key={x.id} {...tab(x)} className="relative select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p3r-blue,#1b57ff)] focus-visible:ring-offset-2">
                {on ? (
                  <span className={`relative inline-block py-2.5 ${many ? 'px-6' : 'px-7'}`} style={{ clipPath: slantClip(12), background: P3R.blue }}>
                    <span className="whitespace-nowrap font-black leading-none" style={{ ...size, color: P3R.on }}>{x.label}</span>
                    <span aria-hidden className="absolute bottom-0 right-[10px] h-[7px] w-[12px]" style={{ background: P3R.magenta, clipPath: 'polygon(30% 0, 100% 0, 70% 100%, 0 100%)' }} />
                  </span>
                ) : <span className="whitespace-nowrap font-black leading-none" style={size}>{x.label}</span>}
                {dot(x, P3R.magenta, '#ffffff')}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (channel === 'p4') {
    // 三个词、单独一个长词在 360 以下的窄屏再收一号，不压到右上角那轮天
    const tight = many || (solo && items[0].label.length > 4);
    const [wide, slim] = !tight ? [50, 28] : window.innerWidth < 360 ? [34, 20] : [42, 24], k = fit(wide, slim, many ? 30 : 34, () => 0);
    const big = `${Math.round(wide * k)}px`, rest = `${Math.round(slim * k)}px`;
    return (
      <div ref={root} className={`relative flex min-w-0 items-start ${className}`}>
        {onBack && <BackButton onClick={onBack} className="-ml-2.5 mr-0.5 mt-1.5" />}
        <div className="min-w-0">
          <motion.div {...list} {...drag} className="relative inline-flex select-none items-end gap-2.5">
            {items.map((x, i) => {
              const on = x.id === value;
              return (
                <Fragment key={x.id}>
                  {i > 0 && <span aria-hidden className={`pb-1 font-black leading-none text-[var(--p4-orange,#f9a11b)] ${many ? 'text-[24px]' : 'text-[30px]'}`} style={SERIF}>/</span>}
                  <motion.button {...tab(x)} whileTap={TAP} className="relative">
                    {on && <span aria-hidden className={`absolute -left-4 -top-4 rounded-full ${many ? 'h-[66px] w-[66px]' : 'h-[76px] w-[76px]'}`} style={{ background: 'radial-gradient(circle at 45% 38%, #ffc23f 0 45%, var(--p4-orange, #f9a11b) 46% 100%)', opacity: 0.92 }} />}
                    <motion.span animate={{ fontSize: on ? big : rest }} transition={springSnappy} className="relative block whitespace-nowrap font-black leading-none tracking-tight text-[#131313]" style={SERIF}>{x.label}</motion.span>
                    {dot(x, '#f43f5e', '#ffffff')}
                  </motion.button>
                </Fragment>
              );
            })}
          </motion.div>
          {word && <div className="relative mt-1.5 text-xs font-black tracking-[0.22em] text-[#131313]">{word}</div>}
        </div>
      </div>
    );
  }

  const k = fit(30, 20, 40, () => 0);
  return (
    // 定高：选中的词换字号时下面的内容不跟着跳
    <div ref={root} className={`relative flex h-10 min-w-0 items-start ${className}`}>
      {onBack && <BackButton onClick={onBack} className="-ml-2.5 mr-0.5 -mt-0.5" />}
      <motion.div {...list} {...drag} className="relative inline-flex select-none items-baseline gap-2.5">
        {items.map((x, i) => {
          const on = x.id === value;
          return (
            <Fragment key={x.id}>
              {i > 0 && <span aria-hidden className="text-xl font-bold leading-none text-gray-300 dark:text-gray-600">／</span>}
              <motion.button {...tab(x)} whileTap={TAP} className="relative flex flex-col items-start">
                <motion.span animate={{ fontSize: `${Math.round((on ? 30 : 20) * k)}px` }} transition={springSnappy} className={`whitespace-nowrap leading-none tracking-tight transition-colors ${on ? 'font-black text-primary' : 'font-semibold text-gray-400 dark:text-gray-500'}`}>{x.label}</motion.span>
                <span aria-hidden className="mt-1 block h-1.5 w-9">
                  {on && <motion.span layoutId={`${name ?? label}-underline`} transition={springSnappy} className="block h-1.5 w-9"><span className="block h-full w-full bg-primary" style={{ transform: 'skewX(var(--ui-skew-ui))' }} /></motion.span>}
                </span>
                {dot(x, '#f43f5e', '#ffffff')}
              </motion.button>
            </Fragment>
          );
        })}
        {/* 起笔在下划线（36px）右边：最后一个词选中时两样东西不叠 */}
        {word && <span aria-hidden className="pointer-events-none absolute whitespace-nowrap text-lg leading-none text-primary" style={{ fontFamily: "'Caveat', cursive", fontWeight: 600, left: 'calc(100% - 20px)', bottom: -10 }}>{word}</span>}
      </motion.div>
    </div>
  );
};

type SlideHow = { way: number; ms: number };
const SLIDE = {
  enter: ({ way }: SlideHow) => ({ opacity: 0, x: way * 24 }),
  on: ({ ms }: SlideHow) => ({ opacity: 1, x: 0, transition: { duration: ms } }),
  leave: ({ way, ms }: SlideHow) => ({ opacity: 0, x: way * -24, transition: { duration: ms } }),
};
/** 切换头底下那块：去右边的词，新的从右边进、旧的往左边出 */
export const PagePanel = <T extends string>({ name, value, order, className, children }: { name: string; value: T; order: readonly T[]; className?: string; children: ReactNode }) => {
  const at = order.indexOf(value);
  const [was, setWas] = useState(at), [way, setWay] = useState(1);
  if (was !== at) { setWas(at); setWay(at > was ? 1 : -1); }
  // 从别处直接指定了哪一面（点通知、首页的宣告卡）：人刚到这一页，当场就该是那一面，别再滑一次给人看
  const live = usePageLive(), [fresh, setFresh] = useState(true);
  useEffect(() => { if (!live) { setFresh(true); return; } const timer = setTimeout(() => setFresh(false), 420); return () => clearTimeout(timer); }, [live]);
  const custom = { way, ms: fresh ? 0 : 0.18 };
  return (
    <AnimatePresence mode="wait" initial={false} custom={custom}>
      <motion.div
        key={value} role="tabpanel" id={`${name}-panel-${value}`} aria-labelledby={`${name}-tab-${value}`} className={className} custom={custom}
        variants={SLIDE} initial="enter" animate="on" exit="leave"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
};
