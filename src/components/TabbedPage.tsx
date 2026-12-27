/**
 * 用一排大词当标题的页面：频道自己的页面底、页头角上的装饰，加上那排词（PageTabs，只有一个词就是普通标题）。
 *   蓝 —— 大词后面一行很淡的英文（ghost）；页面自己铺底板的不用给
 *   黄 —— 右上角一轮蓝天出血
 *   红 —— 两块红碎片、一颗星、一片网点
 */
import type { ComponentProps, ReactNode } from 'react';
import { motion } from 'motion/react';
import { PageTabs } from '@/components/PageTabs';
import { GhostWords, P3RPage, SeaWord } from '@/components/p3r/kit';
import { P5Dots, P5R, P5RPage, P5Slab, P5Star } from '@/components/p5r/kit';
import { P4_HEADER_BLEED, P4SkyCircle } from '@/ui/p4Kit';
import { useClassic, useShellChannel } from '@/ui/useUiChannel';

const FADE = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } };

export const TabbedPage = <T extends string>({ ghost, side, seed = 281, sky = true, className = '', children, ...tabs }: Omit<ComponentProps<typeof PageTabs<T>>, 'className'> & {
  ghost?: string;
  /** 页头右边的一两颗小键（HeadKey） */
  side?: ReactNode;
  /** 红频道碎片的形状：每页给一个不一样的数，边缘就不会一模一样 */
  seed?: number;
  /** 黄频道右上角那轮蓝天：页面自己在那一块放了画就不要 */
  sky?: boolean;
  className?: string;
  children: ReactNode;
}) => {
  const channel = useShellChannel(), classic = useClassic();
  // 红频道一个字一块牌：窄屏上右边有小键、或者单独一个长词时缩一号，最后一块不贴到屏幕边
  const less = channel === 'p5' && window.innerWidth < 360 && (side || (tabs.items.length < 2 && tabs.items[0].label.length > 4)) ? 'origin-left scale-90' : '';
  const head = (cls: string) => side && classic && tabs.big
    ? <div className={`relative ${cls}`}><PageTabs {...tabs} /><div className="absolute right-0 top-1 z-10 flex items-center gap-1.5">{side}</div></div>
    : side
    ? <div className={`flex items-start justify-between gap-2 ${cls}`}><PageTabs {...tabs} className={`min-w-0 flex-1 ${less}`} /><div className="flex shrink-0 items-center gap-1.5 pt-2">{side}</div></div>
    : <PageTabs {...tabs} className={`${cls} ${less}`} />;
  if (channel === 'p5') {
    return (
      <motion.div {...FADE}>
        <P5RPage stars={false}>
          <div className={`p5-reskin relative ${className}`}>
            <div aria-hidden className="pointer-events-none absolute -inset-x-4 -top-4 h-[160px] wide:-inset-x-8" style={{ zIndex: -1 }}>
              <P5Slab color={P5R.red} seed={seed} rot={-9} style={{ left: -60, top: -30, width: 210, height: 120 }} />
              <P5Slab color={P5R.redDeep} seed={seed + 1} rot={11} style={{ right: -70, top: 10, width: 220, height: 120 }} />
              {!side && <P5Star size={30} fill={P5R.red} ring2={P5R.paper} rot={-14} className="absolute" style={{ right: 26, top: 4 }} />}
              <P5Dots className="absolute" style={{ right: 0, top: 84, width: 74, height: 60 }} color="#4a4741" />
            </div>
            {head('mb-3')}
            {children}
          </div>
        </P5RPage>
      </motion.div>
    );
  }
  if (channel === 'p3') {
    return (
      <motion.div {...FADE}>
        <P3RPage>
          {ghost && (classic ? <GhostWords words={[ghost]} className="right-[8px] top-[58px] text-[62px]" /> : <SeaWord word={ghost} />)}
          <div className={`relative ${className}`}>{head(ghost || classic ? 'mb-5' : '')}{children}</div>
        </P3RPage>
      </motion.div>
    );
  }
  return (
    <motion.div {...FADE} className={className}>
      {channel === 'p4' ? (
        <div className={`relative -mx-4 mb-1 px-4 wide:-mx-8 wide:px-8 ${sky ? 'min-h-[104px]' : 'min-h-[84px]'}`} style={P4_HEADER_BLEED}>
          {sky && <P4SkyCircle size={window.innerWidth < 360 ? 96 : 132} className="absolute -right-7 -top-9" />}
          {head('')}
        </div>
      ) : head('mb-5')}
      {children}
    </motion.div>
  );
};
