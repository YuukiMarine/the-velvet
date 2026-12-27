/**
 * 「技能与成就」页：成就 / 技能 / 图鉴（塔罗、岁时两本册子放这页，不单开）。三个词就是页面标题（PageTabs），内容各在各的组件里。
 */
import { useState } from 'react';
import { motion } from 'motion/react';
import { AchievementsTab } from '@/components/awards/AchievementsTab';
import { SkillsTab } from '@/components/awards/SkillsTab';
import { CodexTab } from '@/components/codex/CodexTab';
import { PagePanel, PageTabs } from '@/components/PageTabs';
import { GhostWords, P3RPage } from '@/components/p3r/kit';
import { P5Dots, P5R, P5RPage, P5Slab, P5Star } from '@/components/p5r/kit';
import { copyText } from '@/i18n/core';
import { useAppStore } from '@/store';
import { P4_HEADER_BLEED, P4SkyCircle } from '@/ui/p4Kit';
import { useClassic, useShellChannel } from '@/ui/useUiChannel';

const ORDER = ['achievements', 'skills', 'codex'] as const;
type Tab = (typeof ORDER)[number];

export const Achievements = () => {
  const setCurrentPage = useAppStore((s) => s.setCurrentPage), channel = useShellChannel(), classic = useClassic();
  const [tab, setTab] = useState<Tab>('achievements');

  const tabs = (className: string) => (
    <PageTabs
      name="awards" label="成就、技能还是图鉴" value={tab} onPick={setTab} className={className} onBack={() => setCurrentPage('menu')}
      items={[{ id: 'achievements', label: copyText('成就') }, { id: 'skills', label: copyText('技能') }, { id: 'codex', label: copyText('图鉴') }]}
      word={channel === 'p4' ? 'AWARD SHOW' : 'awards'} big={{ title: copyText('成就') }}
    />
  );
  const panel = (
    <PagePanel name="awards" value={tab} order={ORDER} className={channel === 'p5' ? 'p5-body-sans' : undefined}>
      {tab === 'achievements' ? <AchievementsTab /> : tab === 'skills' ? <SkillsTab /> : <CodexTab />}
    </PagePanel>
  );
  const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } };

  if (channel === 'p5') {
    return (
      <motion.div {...fade}>
        <P5RPage>
          <div className="p5-reskin relative">
            <div aria-hidden className="pointer-events-none absolute -inset-x-4 -top-4 h-[160px]" style={{ zIndex: -1 }}>
              <P5Slab color={P5R.red} seed={281} rot={-9} style={{ left: -60, top: -30, width: 210, height: 120 }} />
              <P5Slab color={P5R.redDeep} seed={282} rot={11} style={{ right: -70, top: 10, width: 220, height: 120 }} />
              <P5Star size={30} fill={P5R.red} ring2={P5R.paper} rot={-14} className="absolute" style={{ right: 26, top: 4 }} />
              <P5Dots className="absolute" style={{ right: 0, top: 84, width: 74, height: 60 }} color="#4a4741" />
            </div>
            {tabs('relative z-10 mb-3')}
            {panel}
          </div>
        </P5RPage>
      </motion.div>
    );
  }
  if (channel === 'p3') {
    return (
      <motion.div {...fade}>
        <P3RPage>
          <GhostWords words={['ARCHIVE']} className={classic ? 'right-[2px] top-[8px] text-[60px]' : 'right-[8px] top-[58px] text-[62px]'} />
          {tabs('mb-5')}
          {panel}
        </P3RPage>
      </motion.div>
    );
  }
  return (
    <motion.div {...fade}>
      {channel === 'p4' ? (
        <div className="relative -mx-4 mb-1 min-h-[104px] px-4 wide:-mx-8 wide:px-8" style={P4_HEADER_BLEED}>
          <P4SkyCircle size={132} className="absolute -right-7 -top-9" />
          {tabs('')}
        </div>
      ) : tabs('mb-5')}
      {panel}
    </motion.div>
  );
};
