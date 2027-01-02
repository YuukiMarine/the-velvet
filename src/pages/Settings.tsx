/**
 * 设置（竖排）：六个分区一条条往下排，点开一个、别的收起。教程视频拍的是这一版，所以默认是它；
 * 分区的先后是用户定的：AI 总结紧跟在主题和 AI 服务后面，「账号与数据」在最底下。
 * 每一组都是 settings/sections/ 里的卡片，和设置中心（settings/SettingsHub）是同一批，这里只排顺序。
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useAppStore } from '@/store';
import { Glyph, HeadBar, Section, useJumpToRow, type GlyphName } from './settings/kit';
import { SettingsFrame } from './settings/Frame';
import { useSummaries } from './settings/meta';
import { GuideRowBar } from './settings/guideRows';
import { SettingsNavContext, useAskedSection, type SettingsNav, type SettingsSectionId } from './settings/nav';
import { LayoutSwitchCard, MusicCard, NightCard, PackCard, SoundCard, ThemeCard } from './settings/sections/AppearanceSection';
import { BgImageCard, BottomBarCard, InstallCard, SidebarCard, SplashCard, WeatherCard } from './settings/sections/DisplaySection';
import { FlowSection } from './settings/sections/FlowSection';
import { AttributeNamesCard, CountercurrentCard, LevelsCard } from './settings/sections/GrowthSection';
import { BattleCard, KeywordCard, LedgerCard, QuestCard, TrialCard } from './settings/sections/PlaySection';
import { SummarySection } from './settings/sections/SummarySection';
import { AIServiceSection } from './settings/sections/AIServiceSection';
import { HealthCard } from '@/components/health/HealthCard';
import { AssistantSection } from './settings/sections/AssistantSection';
import { NotificationsSection } from './settings/sections/NotificationsSection';

type Slot = 'theme' | 'flow' | 'ai' | 'summary' | 'personalize' | 'navigator' | 'notifications';
/** 设置中心的八块，在这一版里分别住在哪个分区 */
const HOME: Record<SettingsSectionId, Slot> = { appearance: 'theme', display: 'theme', flow: 'flow', ai: 'ai', summary: 'summary', growth: 'personalize', play: 'personalize', assistant: 'navigator', notifications: 'notifications' };

export const Settings = () => {
  const setCurrentPage = useAppStore((s) => s.setCurrentPage), now = useSummaries(), jump = useJumpToRow();
  const [open, setOpen] = useState<Slot | null>('theme'), [aiJump, setAiJump] = useState(false);
  const nav: SettingsNav = {
    aiJump,
    open: (id, opts) => {
      const slot = HOME[id];
      setAiJump(!!opts?.aiJump); setOpen(slot);
      // 换区以后上面会变矮：等这一帧画完再滚过去
      if (opts?.row) jump(opts.row, 120);
      else window.setTimeout(() => document.querySelector(`[data-settings-section="${slot}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    },
  };
  useAskedSection(nav.open);
  const flip = (id: Slot) => { setAiJump(false); setOpen(open === id ? null : id); };
  const list: { id: Slot; label: string; icon: GlyphName; note: string; body: ReactNode }[] = [
    { id: 'theme', label: '主题', icon: 'palette', note: now.appearance.text, body: <><ThemeCard index={0} /><PackCard index={1} /><SoundCard index={2} /><NightCard index={3} /><InstallCard index={3} /><SidebarCard index={4} /><BottomBarCard index={4} /><SplashCard index={5} /><WeatherCard index={6} /><BgImageCard index={6} /><MusicCard index={6} /><LayoutSwitchCard index={6} /></> },
    { id: 'flow', label: '排版和手势', icon: 'sidebar', note: now.flow.text, body: <FlowSection /> },
    { id: 'ai', label: 'AI 服务', icon: 'key', note: now.ai.text, body: <AIServiceSection /> },
    { id: 'summary', label: 'AI 总结', icon: 'spark', note: now.summary.text, body: <SummarySection /> },
    { id: 'personalize', label: '体验个性化', icon: 'sliders', note: now.growth.text, body: <><CountercurrentCard index={0} /><LedgerCard index={1} /><TrialCard index={2} /><HealthCard index={2} /><AttributeNamesCard index={3} /><LevelsCard index={4} /><QuestCard index={5} /><KeywordCard index={6} /><BattleCard index={6} /></> },
    { id: 'navigator', label: '助手', icon: 'mask', note: now.assistant.text, body: <AssistantSection /> },
    { id: 'notifications', label: '通知提醒', icon: 'bell', note: now.notifications.text, body: <NotificationsSection /> },
  ];
  return (
    <SettingsNavContext.Provider value={nav}>
      <SettingsFrame>
        <div className="cg-list">
          {list.map((s, i) => <Section key={s.id} id={s.id} at={i} open={open === s.id} onToggle={() => flip(s.id)} label={s.label} note={s.note} icon={<Glyph name={s.icon} />}>{s.body}</Section>)}
          <GuideRowBar sheet="widgets" />
          <HeadBar label="账号与数据" note="云同步 · 数据管理 · 备份导出" icon={<Glyph name="cloud" />} onTap={() => setCurrentPage('account')} />
          <GuideRowBar sheet="intro" />
          <GuideRowBar sheet="tips" />
        </div>
      </SettingsFrame>
    </SettingsNavContext.Provider>
  );
};
