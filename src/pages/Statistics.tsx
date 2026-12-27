/**
 * 统计页。页头四个频道各一种（标题是用户定过稿的，不动），下面三块：人物牌、五项属性、成长轨迹，都在 components/status。
 */
import { motion } from 'motion/react';
import { useState } from 'react';
import { AttributeDossier } from '@/components/AttributeDossier';
import { BackButton } from '@/components/BackButton';
import { PageTitle } from '@/components/PageTitle';
import { P3R, P3RPage, GhostWords, P3PageHeader, SeaWord } from '@/components/p3r/kit';
import { P5R, P5Collage, P5SubBar, P5Star, P5Dots, P5Slab, P5RPage } from '@/components/p5r/kit';
import { FiveStats } from '@/components/status/FiveStats';
import { StatusPlate } from '@/components/status/StatusPlate';
import { Track } from '@/components/status/Track';
import type { Who } from '@/components/status/track';
import { useStatus } from '@/components/status/useStatus';
import { copyText, t, useCopyVersion } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { P4Sparkle, P4SkyCircle, P4ArcRings, P4_HEADER_BLEED } from '@/ui/p4Kit';
import { useClassic, useShellChannel } from '@/ui/useUiChannel';

/** 纸片方键和两块剪贴字：红频道的页头 */
const HeadP5 = ({ onBack }: { onBack: () => void }) => (
  <div className="relative flex items-start gap-2 pt-1">
    <button type="button" onClick={onBack} aria-label="返回" className="relative mt-2 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p5-red,#c00008)]" style={{ background: P5R.paper, border: '2.5px solid #050505', boxShadow: '3px 3px 0 #000000', clipPath: 'polygon(2px 1px, calc(100% - 1px) 3px, calc(100% - 3px) calc(100% - 1px), 1px calc(100% - 3px))' }}>
      <span aria-hidden className="h-0 w-0 border-y-[7px] border-y-transparent border-r-[11px]" style={{ borderRightColor: '#050505' }} />
    </button>
    <div className="min-w-0">
      <P5Collage size={38} wide={Math.min(window.innerWidth, 460) - 100} tiles={[{ ch: '统', bg: P5R.paper, fg: P5R.ink, rot: -3.5, dy: 0 }, { ch: '计', bg: P5R.red, fg: P5R.ink, rot: 3, dy: 7 }]} />
      <div className="mt-2 pl-8"><P5SubBar segs={[{ t: copyText('STATISTICS') }]} star={false} rot={-1.2} className="!px-2.5 !py-0.5" /></div>
    </div>
  </div>
);
const HeadP4 = ({ onBack }: { onBack: () => void }) => (
  <div className="relative -mx-4 min-h-[118px] px-4 pb-1 pt-1 wide:-mx-8 wide:px-8" style={P4_HEADER_BLEED}>
    <P4Sparkle size={18} color="#ffffff" className="absolute right-[34%] top-2" />
    <div className="flex items-start gap-2">
      <BackButton onClick={onBack} className="mt-3 -ml-1" />
      <div>
        <h1 data-vt="title" className="text-[52px] font-black leading-[1.02] tracking-tight text-[#131313]" style={{ fontFamily: 'var(--p4-display-font, serif)' }}>统计</h1>
        <div className="mt-1 text-xs font-black tracking-[0.24em] text-[#131313]">STATUS CHECK</div>
      </div>
    </div>
  </div>
);
const HeadP3 = ({ onBack }: { onBack: () => void }) => {
  if (!useClassic()) return <P3PageHeader ticks title="统计" note="命运轨迹" onBack={onBack} className="relative mb-1" />;
  return (
    <div className="relative">
      <P3PageHeader ticks title="统计" onBack={onBack} className="pt-2" />
      <div className="mt-1.5 inline-block pl-1">
        <span className="text-[15px] font-black" style={{ color: P3R.blue }}>命运轨迹</span>
        <span aria-hidden className="mt-0.5 block h-[3px] w-full" style={{ background: 'rgba(var(--p3r-cyan-rgb,53,209,232),0.7)', transform: 'skewX(-24deg)' }} />
      </div>
    </div>
  );
};

export const Statistics = () => {
  useCopyVersion();
  const setCurrentPage = useAppStore((s) => s.setCurrentPage), channel = useShellChannel(), classic = useClassic(), { members, activities } = useStatus();
  const [who, setWho] = useState<Who>('all'), [dossier, setDossier] = useState<AttributeId | null>(null);
  const back = () => setCurrentPage('menu'), at = Math.max(0, members.findIndex((m) => m.id === who)), p3 = channel === 'p3', p4 = channel === 'p4', p5 = channel === 'p5';
  return (
    <P3RPage active={p3}>
    <P5RPage active={p5}>
    <motion.div data-pagefade initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className={`relative ${p5 ? 'p5-reskin' : ''}`}>
      {p5 && (
        <div aria-hidden className="pointer-events-none absolute -inset-x-4 -top-6 h-[180px]" style={{ zIndex: -1 }}>
          <P5Slab color={P5R.red} seed={251} rot={-8} style={{ left: -50, top: -20, width: 210, height: 120 }} />
          <P5Slab color={P5R.redDeep} seed={252} rot={10} style={{ right: -60, top: 10, width: 200, height: 130 }} />
          <P5Star size={30} fill={P5R.red} ring2={P5R.paper} rot={-12} className="absolute" style={{ right: 60, top: 20 }} />
          <P5Star size={16} fill="#3a3831" rot={10} className="absolute" style={{ right: 24, top: 96 }} />
          <P5Dots className="absolute" style={{ left: 0, top: 90, width: 76, height: 70 }} color="#4a4741" />
        </div>
      )}
      {p3 && (classic ? <GhostWords words={['TRACE']} className="right-[8px] top-[-12px] text-right text-[78px]" style={{ transform: 'rotate(0deg)' }} /> : <SeaWord word="TRACE" />)}
      {p4 && (
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0" style={{ zIndex: -1 }}>
          <P4ArcRings size={250} className="absolute" style={{ right: '-4.5rem', top: 'calc(-6.5rem - var(--app-safe-top))' }} />
          <P4SkyCircle size={150} style={{ right: '-2.75rem', top: 'calc(-2.25rem - var(--app-safe-top))' }} />
        </div>
      )}
      {p5 ? <HeadP5 onBack={back} /> : p4 ? <HeadP4 onBack={back} /> : p3 ? <HeadP3 onBack={back} /> : <div className="flex items-start gap-3"><BackButton onClick={back} className="mt-1 -ml-1" /><PageTitle title="统计" en="Statistics" /></div>}
      <StatusPlate members={members} at={at} onStep={(way) => setWho(members[(at + way + members.length) % members.length].id)} act={who === 'all' ? { label: t('stat.act.all'), onTap: () => setCurrentPage('achievements') } : { label: t('stat.act.one'), onTap: () => setDossier(who) }} />
      <FiveStats five={members.slice(1)} who={who} onPick={setWho} />
      <Track activities={activities} members={members} who={who} onPick={setWho} />
      {classic && (
        <div aria-hidden className="relative mt-3 h-12">
          <GhostWords words={['STATISTICS']} className="left-[6px] top-0 text-[46px]" style={{ transform: 'rotate(0deg)', color: 'rgba(var(--p3r-cyan-rgb,53,209,232),0.28)' }} />
        </div>
      )}
      <AttributeDossier attrId={dossier} onClose={() => setDossier(null)} />
    </motion.div>
    </P5RPage>
    </P3RPage>
  );
};
