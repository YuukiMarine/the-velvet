/** 战场页的底、页头和三个页签。战场是「异空间」：底不跟主题走，蓝、粉、自定义都是深紫虚空，黄是关了灯的电视台，红是本来就黑的那座舞台 */
import { BackButton } from '@/components/BackButton';
import { PageTitle } from '@/components/PageTitle';
import { NoiseLayer } from '@/components/battle/warKit';
import { GhostWords, P3PageHeader } from '@/components/p3r/kit';
import { P5Collage, P5Dots, P5R, P5Slab, P5Star, P5StarOutline } from '@/components/p5r/kit';
import { copyTable, copyText, useT } from '@/i18n/core';
import type { UIChannel } from '@/ui/channel';
import { P4CautionStripes, P4Magnifier, P4Scanlines, P4Sparkle } from '@/ui/p4Kit';
import { useShellChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import './head.css';

export type ArenaTab = 'battle' | 'persona' | 'settings';
const TABS = copyTable<{ id: ArenaTab; label: string }[]>([{ id: 'battle', label: '进入战场' }, { id: 'persona', label: 'Persona' }, { id: 'settings', label: '设置' }]);
const cls = (channel: UIChannel) => (channel === 'neutral' ? '0' : channel[1]);

export const ArenaStage = () => {
  const channel = useShellChannel();
  if (channel === 'p5') return null;
  return (
    <div aria-hidden className={`ah-stage ah-s${channel === 'p4' ? '4' : '0'} pointer-events-none fixed inset-0 -z-10 overflow-hidden`}>
      <NoiseLayer opacity={0.05} />
      <i /><i />
      {channel === 'p4' && (
        <>
          <P4Sparkle size={20} color="rgba(var(--p4-cream-rgb,255,246,208),0.4)" className="absolute" style={{ left: '12%', top: '22%' }} />
          <P4Sparkle size={14} color="rgba(var(--p4-orange-rgb,249,161,27),0.45)" className="absolute" style={{ right: '16%', top: '58%' }} />
          <P4Scanlines opacity={0.55} line="rgba(var(--p4-cream-rgb, 255, 246, 208), 0.09)" />
          <P4CautionStripes height={8} className="absolute inset-x-0 bottom-0 opacity-80" />
        </>
      )}
    </div>
  );
};

const RED = P5R.red, INK = P5R.ink, PAPER = P5R.paper;
/** 红：两行剪贴字，底下垫两块红纸板 */
const Title5 = ({ word, onBack }: { word: string; onBack: () => void }) => (
  <>
    <div aria-hidden className="pointer-events-none absolute -inset-x-4 -top-8 h-[230px]" style={{ zIndex: -1 }}>
      <P5Slab color={RED} seed={601} rot={-10} style={{ left: -70, top: -16, width: 250, height: 140 }} />
      <P5Slab color={P5R.redDeep} seed={602} rot={12} style={{ right: -80, top: 26, width: 220, height: 160 }} />
      <P5Dots className="absolute" style={{ left: 0, top: 86, width: 74, height: 130 }} color="#4a4741" />
      <P5Star size={30} fill={PAPER} rot={-12} className="absolute" style={{ right: 40, top: 62 }} />
      <P5StarOutline size={22} color="#57534c" rot={16} className="absolute" style={{ right: 8, top: 132 }} />
    </div>
    <button type="button" onClick={onBack} aria-label="返回" className="ah-back"><i aria-hidden /></button>
    <div className="min-w-0 flex-1">
      <P5Collage size={42} gap={4} rows={2} tiles={[...'逆影战场'].map((ch, i) => ({ ch, bg: i % 2 ? PAPER : RED, fg: i % 2 ? INK : PAPER, rot: [-3.6, 2.6, -2, 3][i % 4], dy: [0, 7, 2, 8][i % 4] }))} />
      <div className="ah-sub mt-2.5 pl-7"><P5Collage size={21} gap={2} delay={0.2} tiles={[...word].map((ch, i) => ({ ch, bg: PAPER, fg: i % 4 ? INK : RED, rot: [-4, 2, -2.5, 3, -3, 2.4][i % 6], dy: [2, 0, 3, 1, 4, 1][i % 6] }))} /></div>
    </div>
  </>
);

/** open：现在是影时间，页头右边亮一枚小签 */
export const ArenaHead = ({ open, tab, onTab, onBack }: { open: boolean; tab: ArenaTab; onTab: (tab: ArenaTab) => void; onBack: () => void }) => {
  const t = useT(), channel = useShellChannel(), bold = useBoldness(), word = t('battle.word');
  return (
    <div className={`ah ah${cls(channel)}`} data-still={!bold || undefined}>
      {channel === 'p3' && <GhostWords words={[word]} className="right-[8px] top-[-14px] text-right text-[72px]" style={{ color: 'rgba(160,150,255,0.13)' }} />}
      <div className={`ah-row ${channel === 'p5' ? '' : 'battle-void-head vt-night'}`}>
        {channel === 'p5' ? <Title5 word={word} onBack={onBack} /> : channel === 'p3' ? <P3PageHeader title="逆影战场" onBack={onBack} className="min-w-0 flex-1 pt-2" /> : (
          <>
            <BackButton onClick={onBack} className="-ml-1 mt-1" />
            {channel === 'p4' ? <div className="ah-t4"><h1>逆影战场</h1><p>{t('battle.midnight')}</p></div> : <div className="min-w-0 flex-1"><PageTitle title="逆影战场" en={word.charAt(0) + word.slice(1).toLowerCase()} /></div>}
            {channel === 'p4' && <P4Magnifier size={30} rim="rgba(var(--p4-cream-rgb,255,246,208),0.85)" glass="rgba(var(--p4-orange-rgb,249,161,27),0.35)" className="ah-lens mt-1" />}
          </>
        )}
        {open && <span className="ah-now">{channel === 'p4' ? <P4Sparkle size={12} color="currentColor" /> : channel === 'p5' ? <P5Star size={13} fill="currentColor" /> : channel === 'p3' && <i aria-hidden />}影时间</span>}
      </div>
      <div role="tablist" aria-label="逆影战场" className="ah-tabs">
        {TABS.map((x) => <button key={x.id} type="button" role="tab" aria-selected={x.id === tab} onClick={() => onTab(x.id)}><b>{copyText(x.label)}</b></button>)}
      </div>
    </div>
  );
};
