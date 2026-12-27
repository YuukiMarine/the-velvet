/** 设置页的外框：页面底、标题、底板。竖排和设置中心共用 */
import type { ReactNode } from 'react';
import { useAppStore } from '@/store';
import { BackButton } from '@/components/BackButton';
import { PageTitle } from '@/components/PageTitle';
import { GhostWords, P3PageHeader, P3RPage, SeaWord } from '@/components/p3r/kit';
import { P5Collage, P5R, P5RPage, P5Rough, P5Star, P5_TITLE_FONT } from '@/components/p5r/kit';
import { P4ArcRings, P4SkyFan, P4Sparkle, P4_HEADER_BLEED } from '@/ui/p4Kit';
import { useClassic, useShellChannel } from '@/ui/useUiChannel';
import { SettingsBoard } from './kit';
import { copyText } from '@/i18n/core';

const Title = () => {
  const channel = useShellChannel(), classic = useClassic(), setCurrentPage = useAppStore((s) => s.setCurrentPage), word = copyText('SETTINGS');
  const back = () => setCurrentPage('menu');
  if (channel === 'p3' && !classic) return <><SeaWord word="CONFIG" /><P3PageHeader ticks title="设置" onBack={back} className="relative mb-4" /></>;
  if (channel === 'p3') {
    return (
      <div className="relative mb-5">
        {/* SYSTEM 比 CONFIG 小一档，两行右边才对得齐 */}
        <GhostWords words={['CONFIG', <span style={{ fontSize: '0.88em' }}>SYSTEM</span>]} className="right-[8px] top-[-14px] text-right text-[80px]" style={{ transform: 'rotate(0deg)', lineHeight: 1.04 }} />
        <P3PageHeader ticks title="设置" onBack={back} className="relative pt-2" />
      </div>
    );
  }
  if (channel === 'p4') {
    return (
      <div className="relative -mx-4 min-h-[122px] px-4 pb-1 pt-1 wide:-mx-8 wide:px-8" style={P4_HEADER_BLEED}>
        {/* 天空扇、弧环往上出血过页面顶边和刘海，不然上面会露一条底色，像被平切了一刀 */}
        <P4ArcRings size={230} className="absolute -right-20" style={{ top: 'calc(-6.5rem - var(--app-safe-top))' }} />
        <P4SkyFan size={140} className="wide:!top-[-2.25rem]" style={{ top: 'calc(-1.25rem - var(--app-safe-top))' }} />
        <P4Sparkle size={18} color="#ffffff" className="absolute right-[32%] top-2" />
        <P4Sparkle size={13} color="var(--ui-accent)" className="absolute right-[38%] top-[92px]" />
        <div className="flex items-start gap-2">
          <BackButton onClick={back} className="-ml-1 mt-3" />
          <div>
            <h1 data-vt="title" className="text-[52px] font-black leading-[1.02] tracking-tight text-[color:var(--ui-ink,#131313)]" style={{ fontFamily: 'var(--p4-display-font, serif)' }}>设置</h1>
            <div className="-mt-1.5 pl-10 text-[24px] font-bold italic leading-none text-[color:var(--p4-orange,#f9a11b)]" style={{ fontFamily: "'Caveat', 'Segoe Script', cursive" }}>Settings</div>
          </div>
        </div>
      </div>
    );
  }
  if (channel === 'p5') {
    return (
      <div className="relative mb-5 pt-1">
        <div aria-hidden className="pointer-events-none absolute -inset-x-4 -top-5 h-[170px]" style={{ zIndex: -1 }}>
          <span className="absolute" style={{ left: -30, top: -14, width: 250, height: 90, background: P5R.red, clipPath: 'polygon(0 0, 100% 18%, 82% 100%, 0 86%)', transform: 'rotate(-4deg)' }} />
          <span className="absolute" style={{ right: -40, top: -30, width: 300, height: 110, background: P5R.redDeep, clipPath: 'polygon(14% 0, 100% 0, 100% 74%, 0 100%)', transform: 'rotate(5deg)' }} />
          <P5Star size={16} fill={P5R.red} rot={16} className="absolute" style={{ right: 90, top: 96 }} />
          <P5Star size={12} fill="#3a3831" rot={-10} className="absolute" style={{ right: 40, top: 130 }} />
        </div>
        <div className="flex items-start gap-2">
          <button type="button" onClick={back} aria-label="返回" className="relative mt-2 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p5-red,#c00008)]">
            <P5Rough seed={533} jag={3.5} frame={2.5} />
            <span aria-hidden className="relative h-0 w-0 border-y-[7px] border-r-[11px] border-y-transparent" style={{ borderRightColor: '#050505' }} />
          </button>
          <div className="min-w-0">
            <h1 className="flex items-start gap-2">
              <span className="sr-only">设置</span>
              <span aria-hidden><P5Collage size={44} wide={Math.min(window.innerWidth, 460) - 120} tiles={[{ ch: '设', bg: P5R.paper, fg: P5R.ink, rot: -3.5, dy: 0 }, { ch: '置', bg: P5R.paper, fg: P5R.red, rot: 3, dy: 7 }]} /></span>
              <P5Star size={30} fill={P5R.red} ring2={P5R.paper} rot={-12} className="mt-1" />
            </h1>
            <div aria-hidden className="mt-2 pl-12">
              <span className="inline-flex select-none items-center px-3 py-1 text-[15px] font-black tracking-[0.14em]" style={{ background: P5R.paper, color: '#050505', transform: 'rotate(-1.4deg)', boxShadow: '0 0 0 2.5px #050505, 4px 4px 0 #000000', fontFamily: P5_TITLE_FONT }}>{word.slice(0, 1)}<span style={{ color: P5R.red }}>{word.slice(1, 2)}</span>{word.slice(2)}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }
  return <div className="mb-6 flex items-start gap-3"><BackButton onClick={back} className="-ml-1 mt-1" /><div className="flex-1"><PageTitle title="设置" en="Settings" /></div></div>;
};

/** title = false：设置中心的子页，页头那条自己就是标题。hub 是给测试认的钩子 */
export const SettingsFrame = ({ title = true, hub, children }: { title?: boolean; hub?: string; children: ReactNode }) => {
  const channel = useShellChannel();
  return (
    <P3RPage active={channel === 'p3'}>
      <P5RPage active={channel === 'p5'}>
        <div className="relative" data-settings-hub={hub}>
          {title && <Title />}
          <SettingsBoard>{children}</SettingsBoard>
        </div>
      </P5RPage>
    </P3RPage>
  );
};
