/**
 * 页面顶上并排的几个大词（行动：记录 / 任务；羁绊：同伴 / 组织；成就：成就 / 技能 / 图鉴）。它们就是页面标题，选中的那个最大。
 *   蓝 —— 蓝斜块压白字，右下一颗洋红小角
 *   黄 —— 衬线大字，背后一轮橙色太阳，下面一行英文
 *   红 —— 一字一块的剪字，中间红斜杠
 *   自定义 —— 大小字，底下一道会滑过去的斜线
 * 点另一个词切过去，横着拖一下也行。三个词的时候字号各小一档，320 宽也排得下。
 */
import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import { BackButton } from '@/components/BackButton';
import { P3R, slantClip } from '@/components/p3r/kit';
import { P5R, P5_TITLE_FONT } from '@/components/p5r/kit';
import { useUiChannel } from '@/ui/useUiChannel';
import { triggerNavFeedback } from '@/utils/feedback';
import { springSnappy, TAP } from '@/utils/motion';

export interface PageTab<T extends string> { id: T; label: string; /** 里面有新动静：右上角一颗红点 */ dot?: boolean; /** 读屏念什么 */ aria?: string; testId?: string }

/** 红频道选中的那个词，一字一种底 */
const TILES = [
  { bg: 'var(--p5-paper, #f0e9df)', fg: 'var(--p5-red, #c00008)' },
  { bg: '#050505', fg: '#f8f8f6' },
  { bg: 'var(--p5-red, #c00008)', fg: '#f8f8f6' },
  { bg: '#9b9791', fg: '#050505' },
];
const SERIF = { fontFamily: 'var(--p4-display-font, serif)' };

export const PageTabs = <T extends string>({ items, value, onPick, label, name, word, onBack, className = '' }: {
  items: PageTab<T>[]; value: T; onPick: (id: T) => void; /** 读屏用：这一排是干什么的 */ label: string;
  /** 和 PagePanel 对上号的前缀；换一整页的（同伴 / 组织）不用给 */ name?: string;
  /** 黄频道标题下面、自定义频道角上的那行英文 */ word?: ReactNode; onBack?: () => void; className?: string;
}) => {
  const channel = useUiChannel(), at = items.findIndex((x) => x.id === value), many = items.length > 2, solo = items.length < 2;
  const pick = (x?: PageTab<T>) => { if (!x || x.id === value) return; triggerNavFeedback(); onPick(x.id); };
  const onDragEnd = (_e: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => { if (Math.abs(info.offset.x) > 40) pick(items[at + (info.offset.x < 0 ? 1 : -1)]); };
  const list = { role: 'tablist', 'aria-label': label };
  const drag = { drag: solo ? (false as const) : ('x' as const), dragConstraints: { left: 0, right: 0 }, dragElastic: 0.15, onDragEnd };
  const tab = (x: PageTab<T>) => ({
    type: 'button' as const, role: 'tab', id: name && `${name}-tab-${x.id}`, 'aria-selected': x.id === value, 'aria-controls': name && `${name}-panel-${x.id}`, 'aria-label': x.aria, 'data-testid': x.testId, onClick: () => pick(x),
  });
  const dot = (x: PageTab<T>, on: string, ring: string) => x.dot && x.id !== value
    ? <span aria-hidden className="absolute -right-1.5 -top-1 z-10 h-2.5 w-2.5 rounded-full" style={{ background: on, boxShadow: `0 0 0 2px ${ring}` }} /> : null;

  if (channel === 'p5') {
    return (
      <div className={`flex items-end gap-2.5 ${className}`}>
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
                        animate={{ fontSize: on ? (many ? '25px' : '27px') : many ? '15px' : '17px', rotate: on ? (k % 2 ? 2.6 : -3) : k % 2 ? -2 : 2, y: on ? (k % 2 ? 5 : 0) : k % 2 ? 3 : 0 }}
                        transition={springSnappy}
                        className="inline-flex items-center justify-center font-black leading-none"
                        style={{ padding: on ? (many ? '6px 7px' : '7px 8px') : many ? '4px 5px' : '5px 6px', background: on ? TILES[k % 4].bg : P5R.paper, color: on ? TILES[k % 4].fg : P5R.grey, border: '3px solid #050505', boxShadow: '0 0 0 2.5px var(--p5-paper, #f0e9df), 5px 6px 0 #000000', fontFamily: P5_TITLE_FONT }}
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
    return (
      <div className={`relative flex min-w-0 items-center ${className}`}>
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
                    <span className="text-[22px] font-black leading-none" style={{ color: P3R.on }}>{x.label}</span>
                    <span aria-hidden className="absolute bottom-0 right-[10px] h-[7px] w-[12px]" style={{ background: P3R.magenta, clipPath: 'polygon(30% 0, 100% 0, 70% 100%, 0 100%)' }} />
                  </span>
                ) : <span className="text-[22px] font-black leading-none" style={{ color: P3R.ink }}>{x.label}</span>}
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
    const [big, rest] = !tight ? ['50px', '28px'] : window.innerWidth < 360 ? ['34px', '20px'] : ['42px', '24px'];
    return (
      <div className={`relative flex min-w-0 items-start ${className}`}>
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
                    <motion.span animate={{ fontSize: on ? big : rest }} transition={springSnappy} className="relative block font-black leading-none tracking-tight text-[#131313]" style={SERIF}>{x.label}</motion.span>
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

  return (
    // 定高：选中的词换字号时下面的内容不跟着跳
    <div className={`relative flex h-10 min-w-0 items-start ${className}`}>
      {onBack && <BackButton onClick={onBack} className="-ml-2.5 mr-0.5 -mt-0.5" />}
      <motion.div {...list} {...drag} className="relative inline-flex select-none items-baseline gap-2.5">
        {items.map((x, i) => {
          const on = x.id === value;
          return (
            <Fragment key={x.id}>
              {i > 0 && <span aria-hidden className="text-xl font-bold leading-none text-gray-300 dark:text-gray-600">／</span>}
              <motion.button {...tab(x)} whileTap={TAP} className="relative flex flex-col items-start">
                <motion.span animate={{ fontSize: on ? '30px' : '20px' }} transition={springSnappy} className={`leading-none tracking-tight transition-colors ${on ? 'font-black text-primary' : 'font-semibold text-gray-400 dark:text-gray-500'}`}>{x.label}</motion.span>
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

/** 切换头底下那块：去右边的词，新的从右边进、旧的往左边出 */
export const PagePanel = <T extends string>({ name, value, order, className, children }: { name: string; value: T; order: readonly T[]; className?: string; children: ReactNode }) => {
  const at = order.indexOf(value);
  const [was, setWas] = useState(at), [way, setWay] = useState(1);
  if (was !== at) { setWas(at); setWay(at > was ? 1 : -1); }
  return (
    <AnimatePresence mode="wait" initial={false} custom={way}>
      <motion.div
        key={value} role="tabpanel" id={`${name}-panel-${value}`} aria-labelledby={`${name}-tab-${value}`} className={className} custom={way}
        variants={{ enter: (d: number) => ({ opacity: 0, x: d * 24 }), on: { opacity: 1, x: 0 }, leave: (d: number) => ({ opacity: 0, x: d * -24 }) }}
        initial="enter" animate="on" exit="leave" transition={{ duration: 0.18 }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
};
