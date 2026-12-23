/** 试炼白天那两页的页头（立约 / 战绩）：四套皮各有各的标题，右边放一两个入口。 */
import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { BackButton } from '@/components/BackButton';
import { PageTitle } from '@/components/PageTitle';
import { P3PageHeader } from '@/components/p3r/kit';
import { P5Collage, P5CollageTitle, P5R, P5Slab, P5Star, P5SubBar, type CollageTile } from '@/components/p5r/kit';
import type { Skin } from './shared';

const TILES: Record<string, CollageTile[]> = {
  逆境试炼: [
    { ch: '逆', bg: P5R.red, fg: P5R.ink, scale: 1.06, rot: -4, dy: 0 }, { ch: '境', bg: P5R.paper, fg: P5R.ink, rot: 3, dy: 6 },
    { ch: '试', bg: '#9b9791', fg: P5R.ink, rot: -2, dy: 2 }, { ch: '炼', bg: P5R.paper, fg: P5R.red, rot: 2.5, dy: 8 },
  ],
  战绩: [{ ch: '战', bg: P5R.red, fg: P5R.ink, scale: 1.06, rot: -4, dy: 0 }, { ch: '绩', bg: P5R.paper, fg: P5R.ink, rot: 3, dy: 6 }],
};

export function TrialHeader({ skin, title, en, onBack, side }: { skin: Skin; title: '逆境试炼' | '战绩'; en: string; onBack: () => void; side?: ReactNode }) {
  const rise = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.26 } };
  const right = side && <div className="tr-side">{side}</div>;
  if (skin === 'p5') {
    return (
      <>
        <div aria-hidden className="pointer-events-none absolute -inset-x-4 -top-6 h-[200px]" style={{ zIndex: -1 }}>
          <P5Slab color={P5R.red} seed={271} rot={8} style={{ right: -64, top: -20, width: 236, height: 146 }} />
          <P5Star size={24} fill={P5R.red} rot={-12} className="absolute" style={{ right: 6, top: 84 }} />
        </div>
        <motion.div {...rise} className="tr-head pt-1">
          <button
            type="button" onClick={onBack} aria-label="返回" className="relative mt-2 flex h-9 w-9 shrink-0 items-center justify-center"
            style={{ background: P5R.paper, border: '2.5px solid #050505', boxShadow: '3px 3px 0 #000000', clipPath: 'polygon(2px 1px, calc(100% - 1px) 3px, calc(100% - 3px) calc(100% - 1px), 1px calc(100% - 3px))' }}
          >
            <span aria-hidden className="h-0 w-0 border-y-[7px] border-y-transparent border-r-[11px]" style={{ borderRightColor: '#050505' }} />
          </button>
          <div className="t">
            {/* 主题包改过名字的，查不到配好的那几块，按通用排法剪 */}
            {TILES[title] ? <P5Collage size={30} tiles={TILES[title]} /> : <P5CollageTitle text={title} size={30} />}
            <div className="mt-2 pl-9"><P5SubBar segs={[{ t: en.toUpperCase() }]} star={false} rot={-1.2} className="!px-2.5 !py-0.5" /></div>
          </div>
          {right}
        </motion.div>
      </>
    );
  }
  if (skin === 'p4') {
    return (
      <motion.div {...rise} className="tr-head">
        <BackButton onClick={onBack} className="mt-3 -ml-1" />
        <div className="t">
          <h1 className="text-[42px] font-black leading-[1.05] tracking-tight text-[color:var(--lk-ink)]" style={{ fontFamily: 'var(--p4-display-font, serif)' }}>{title}</h1>
          <div className="mt-0.5 text-xs font-black uppercase tracking-[0.22em] text-[color:var(--lk-sub)]">{en}</div>
        </div>
        {right}
      </motion.div>
    );
  }
  if (skin === 'p3') {
    return (
      <motion.div {...rise} className="tr-head">
        <div className="t"><P3PageHeader ticks title={title} onBack={onBack} className="pt-2" /></div>
        <div className="mt-2">{right}</div>
      </motion.div>
    );
  }
  return (
    <motion.div {...rise} className="tr-head">
      <BackButton onClick={onBack} className="mt-1 -ml-1" />
      <div className="t"><PageTitle title={title} en={en} /></div>
      {right}
    </motion.div>
  );
}
