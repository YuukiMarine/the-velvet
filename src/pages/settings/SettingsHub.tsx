/**
 * 设置中心：八块宫格 + 搜索 + 账号入口，点一块进它的子页。默认走这里；关掉「使用新版设置」
 * （settings.newSettingsUi，见 utils/settingsUi）就回到竖排的那一版（pages/Settings.tsx）。卡片两边是同一批（sections/）。
 */
import { useEffect, useMemo, useState } from 'react';
import type { ComponentType } from 'react';
import { useAppStore } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import { Glyph, HeadBar, HubContext, HubTile, Panel, SearchBox, useJumpToRow, type SearchHit } from './kit';
import { SettingsFrame } from './Frame';
import { FLOW_META, SEARCH_INDEX, SECTIONS, useSummaries } from './meta';
import { SettingsNavContext, useAskedSection, type SettingsNav, type SettingsSectionId } from './nav';
import { AppearanceSection } from './sections/AppearanceSection';
import { DisplaySection } from './sections/DisplaySection';
import { FlowSection } from './sections/FlowSection';
import { GrowthSection } from './sections/GrowthSection';
import { PlaySection } from './sections/PlaySection';
import { SummarySection } from './sections/SummarySection';
import { AIServiceSection } from './sections/AIServiceSection';
import { AssistantSection } from './sections/AssistantSection';
import { NotificationsSection } from './sections/NotificationsSection';
import { copyText } from '@/i18n/core';
import { pageScroller } from '@/ui/pageScroll';
import { openGuide } from '@/utils/guide';
import { GUIDE_ROWS, GuideRowBar } from './guideRows';

/** 八块宫格，加上底下那一条「排版和手势」 */
const ALL = [...SECTIONS, FLOW_META];
const BODY: Record<SettingsSectionId, ComponentType> = {
  appearance: AppearanceSection, display: DisplaySection, ai: AIServiceSection, summary: SummarySection,
  assistant: AssistantSection, notifications: NotificationsSection, growth: GrowthSection, play: PlaySection, flow: FlowSection,
};

const findHits = (query: string): SearchHit[] => {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const has = (...texts: string[]) => texts.some((x) => x.toLowerCase().includes(q));
  return [
    ...GUIDE_ROWS.filter((r) => has(r.label, r.keys)).map((r) => ({ sectionId: `guide:${r.sheet}`, label: r.label, sectionTitle: copyText('引导') })),
    ...ALL.filter((s) => has(s.title, s.desc)).map((s) => ({ sectionId: s.id, label: s.title, sectionTitle: copyText('分区') })),
    ...SEARCH_INDEX.filter((e) => (!e.when || e.when()) && has(e.label, e.keys)).map((e) => ({ sectionId: e.sectionId, rowId: e.rowId, label: e.label, sectionTitle: ALL.find((s) => s.id === e.sectionId)?.title ?? '' })),
  ].slice(0, 12);
};

export const SettingsHub = () => {
  const setCurrentPage = useAppStore((s) => s.setCurrentPage), summaries = useSummaries(), jump = useJumpToRow();
  const [active, setActive] = useState<SettingsSectionId | null>(null), [aiJump, setAiJump] = useState(false), [query, setQuery] = useState('');
  // 宫格上「助手」那块要写自定义人格的名字：进设置就读一次名册（读过的话是空转）
  useEffect(() => { void useNavigatorStore.getState().loadPresets(); }, []);
  const go = (id: SettingsSectionId | null) => { setActive(id); setQuery(''); pageScroller()?.scrollTo({ top: 0 }); };
  const nav: SettingsNav = { aiJump, open: (id, opts) => { setAiJump(!!opts?.aiJump); go(id); jump(opts?.row); } };
  useAskedSection(nav.open);
  const back = () => { setAiJump(false); go(null); };
  const hits = useMemo(() => findHits(query), [query]);
  const at = ALL.find((s) => s.id === active), Body = active && BODY[active];

  return (
    <SettingsNavContext.Provider value={nav}>
      <HubContext.Provider value>
        <SettingsFrame title={!at} hub={active ?? 'hub'}>
          {at && Body ? (
            <div key={at.id} className="cg-sub">
              <h1><HeadBar back label={at.title} note={at.desc} icon={<Glyph name={at.glyph} />} onTap={back} /></h1>
              <Panel foot={{ label: '返回', back: true, onTap: back }}>
                <Body />
              </Panel>
            </div>
          ) : (
            <div key="hub" className="cg-hub">
              <SearchBox value={query} onChange={setQuery} hits={hits} onPick={(h) => { const g = GUIDE_ROWS.find((r) => h.sectionId === `guide:${r.sheet}`); if (g) openGuide(g.sheet); else nav.open(h.sectionId as SettingsSectionId, { row: h.rowId }); }} />
              <div className="cg-tiles">{SECTIONS.map((s, i) => <HubTile key={s.id} section={s} index={i} summary={summaries[s.id].text} status={summaries[s.id].status} onOpen={() => nav.open(s.id)} />)}</div>
              <div className="cg-list"><HeadBar tile="flow" label={FLOW_META.title} note={summaries.flow.text} icon={<Glyph name={FLOW_META.glyph} />} onTap={() => nav.open('flow')} /><GuideRowBar sheet="widgets" /><HeadBar label="账号与数据" note="云同步 · 数据管理 · 备份导出" icon={<Glyph name="cloud" />} onTap={() => setCurrentPage('account')} /><GuideRowBar sheet="intro" /><GuideRowBar sheet="tips" /></div>
            </div>
          )}
        </SettingsFrame>
      </HubContext.Provider>
    </SettingsNavContext.Provider>
  );
};
