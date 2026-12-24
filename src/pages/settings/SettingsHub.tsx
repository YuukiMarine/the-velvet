/**
 * 设置中心：八块宫格 + 搜索 + 账号入口，点一块进它的子页。默认给用户看的是竖排的那一版（pages/Settings.tsx），
 * 打开「使用新版设置」（settings.newSettingsUi，见 utils/settingsUi）才走这里。卡片两边是同一批（sections/）。
 */
import { useEffect, useMemo, useState } from 'react';
import type { ComponentType } from 'react';
import { useAppStore } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import { Card, Glyph, HeadBar, HubContext, HubTile, Panel, Row, Say, SearchBox, useJumpToRow, type SearchHit } from './kit';
import { SettingsFrame } from './Frame';
import { SEARCH_INDEX, SECTIONS, useSummaries } from './meta';
import { SettingsNavContext, useAskedSection, type SettingsNav, type SettingsSectionId } from './nav';
import { AppearanceSection } from './sections/AppearanceSection';
import { DisplaySection } from './sections/DisplaySection';
import { GrowthSection } from './sections/GrowthSection';
import { PlaySection } from './sections/PlaySection';
import { SummarySection } from './sections/SummarySection';
import { AIServiceSection } from './sections/AIServiceSection';
import { AssistantSection } from './sections/AssistantSection';
import { NotificationsSection } from './sections/NotificationsSection';
import { copyText } from '@/i18n/core';

const BODY: Record<SettingsSectionId, ComponentType> = {
  appearance: AppearanceSection, display: DisplaySection, ai: AIServiceSection, summary: SummarySection,
  assistant: AssistantSection, notifications: NotificationsSection, growth: GrowthSection, play: PlaySection,
};

const findHits = (query: string): SearchHit[] => {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const has = (...texts: string[]) => texts.some((x) => x.toLowerCase().includes(q));
  return [
    ...SECTIONS.filter((s) => has(s.title, s.desc)).map((s) => ({ sectionId: s.id, label: s.title, sectionTitle: copyText('分区') })),
    ...SEARCH_INDEX.filter((e) => (!e.when || e.when()) && has(e.label, e.keys)).map((e) => ({ sectionId: e.sectionId, rowId: e.rowId, label: e.label, sectionTitle: SECTIONS.find((s) => s.id === e.sectionId)?.title ?? '' })),
  ].slice(0, 12);
};

export const SettingsHub = () => {
  const setCurrentPage = useAppStore((s) => s.setCurrentPage), summaries = useSummaries(), jump = useJumpToRow();
  const [active, setActive] = useState<SettingsSectionId | null>(null), [aiJump, setAiJump] = useState(false), [query, setQuery] = useState('');
  // 宫格上「助手」那块要写自定义人格的名字：进设置就读一次名册（读过的话是空转）
  useEffect(() => { void useNavigatorStore.getState().loadPresets(); }, []);
  const go = (id: SettingsSectionId | null) => { setActive(id); setQuery(''); document.getElementById('root')?.scrollTo({ top: 0 }); };
  const nav: SettingsNav = { aiJump, open: (id, opts) => { setAiJump(!!opts?.aiJump); go(id); jump(opts?.row); } };
  useAskedSection(nav.open);
  const back = () => { setAiJump(false); go(null); };
  const hits = useMemo(() => findHits(query), [query]);
  const at = SECTIONS.find((s) => s.id === active), Body = active && BODY[active];

  return (
    <SettingsNavContext.Provider value={nav}>
      <HubContext.Provider value>
        <SettingsFrame title={!at} hub={active ?? 'hub'}>
          {at && Body ? (
            <div key={at.id} className="cg-sub">
              <h1><HeadBar back label={at.title} note={at.desc} icon={<Glyph name={at.glyph} />} onTap={back} /></h1>
              <Panel foot={{ label: '返回', back: true, onTap: back }}>
                <Body />
                {at.id !== 'appearance' && <Card index={9}><Row><Say>想回旧版竖排设置：外观与声音 → 最下面关掉「使用新版设置」。</Say></Row></Card>}
              </Panel>
            </div>
          ) : (
            <div key="hub" className="cg-hub">
              <SearchBox value={query} onChange={setQuery} hits={hits} onPick={(h) => nav.open(h.sectionId as SettingsSectionId, { row: h.rowId })} />
              <div className="cg-tiles">{SECTIONS.map((s, i) => <HubTile key={s.id} section={s} index={i} summary={summaries[s.id].text} status={summaries[s.id].status} onOpen={() => nav.open(s.id)} />)}</div>
              <div className="cg-list"><HeadBar label="账号与数据" note="云同步 · 数据管理 · 备份导出" icon={<Glyph name="cloud" />} onTap={() => setCurrentPage('account')} /></div>
            </div>
          )}
        </SettingsFrame>
      </HubContext.Provider>
    </SettingsNavContext.Provider>
  );
};
