/**
 * 星象：今日塔罗 / 中长期占卜 / 占卜档案。三个页签踩在同一块底上（ArcanaGround），换页签只换台面上的东西。
 */
import { useEffect, useLayoutEffect, useState } from 'react';
import { DailyDraw } from '@/components/astrology/DailyDraw';
import { LongReadingFlow } from '@/components/astrology/LongReadingFlow';
import { ReadingArchive } from '@/components/astrology/ReadingArchive';
import { SevenDays } from '@/components/astrology/SevenDays';
import { ArcanaGround } from '@/components/astrology/Table';
import { HeadKey } from '@/components/HeadKey';
import { PagePanel } from '@/components/PageTabs';
import { TabbedPage } from '@/components/TabbedPage';
import { copyText } from '@/i18n/core';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import type { LongReading } from '@/types';
import { Mark } from '@/ui/Mark';
import { consumeAIJobFocus, peekAIJobFocus, useAIJobFocus } from '@/utils/aiJobs';
import { useTarotJobs } from '@/utils/tarotJobs';
import { pageScroller } from '@/ui/pageScroll';

type Tab = 'daily' | 'long' | 'archive';
const ORDER: readonly Tab[] = ['daily', 'long', 'archive'];

export const Astrology = () => {
  const { setCurrentPage, loadDailyDivination, loadLongReadings, sweepExpiredReadings, longReadings } = useAppStore(useShallow((s) => ({
    setCurrentPage: s.setCurrentPage, loadDailyDivination: s.loadDailyDivination, loadLongReadings: s.loadLongReadings, sweepExpiredReadings: s.sweepExpiredReadings, longReadings: s.longReadings,
  })));
  const [tab, setTab] = useState<Tab>('daily'), [opened, setOpened] = useState<LongReading | null>(null);
  useEffect(() => { void loadDailyDivination(); void loadLongReadings().then(() => sweepExpiredReadings()); }, [loadDailyDivination, loadLongReadings, sweepExpiredReadings]);

  // 从顶部横幅、通知点进来：翻到那件事所在的页签，归档的直接打开那一条
  const jobFocus = useAIJobFocus((s) => s.request);
  useEffect(() => {
    const r = peekAIJobFocus(['daily', 'long', 'follow', 'fate']);
    if (!r) return;
    // 窥探命运那条由 SevenDays 自己取走（它要顺手把仪式打开）
    if (r.key === 'daily' || r.key === 'fate') { if (r.key === 'daily') consumeAIJobFocus(['daily']); setTab('daily'); setOpened(null); return; }
    if (r.key === 'long') {
      consumeAIJobFocus(['long']);
      if (useTarotJobs.getState().long) { setTab('long'); setOpened(null); return; }
      setTab('archive'); setOpened((r.ref ? longReadings.find((x) => x.id === r.ref) : undefined) ?? null);
      return;
    }
    const owner = r.ref ? longReadings.find((x) => x.id === r.ref) : undefined;
    // 档案还没从库里读出来：等下一轮（longReadings 变了会再来）
    if (r.ref && !owner && longReadings.length === 0) return;
    consumeAIJobFocus(['follow']); setTab('archive'); setOpened(owner ?? null);
  }, [jobFocus, longReadings]);

  useLayoutEffect(() => { const at = pageScroller(); if (at?.scrollTop) at.scrollTop = 0; }, [tab, opened]);
  const pick = (t: Tab) => { setTab(t); setOpened(null); };

  return (
    <TabbedPage
      name="astro" label="今日塔罗、中长期占卜，还是翻档案" word="ARCANA" big={{ title: copyText('星象'), ghost: 'ARCANA' }} value={tab} onPick={pick} onBack={() => setCurrentPage('dashboard')} seed={317}
      items={[{ id: 'daily', label: copyText('塔罗'), aria: copyText('今日塔罗') }, { id: 'long', label: copyText('占卜'), aria: copyText('中长期占卜') }, { id: 'archive', label: copyText('档案'), aria: copyText('占卜档案') }]}
      side={opened ? <HeadKey label="回到档案列表" onTap={() => setOpened(null)}><Mark name="list" size={18} /></HeadKey> : undefined}
    >
      <ArcanaGround quiet={tab !== 'daily'}>
        <PagePanel name="astro" value={tab} order={ORDER}>
          {tab === 'daily' && <DailyDraw><SevenDays /></DailyDraw>}
          {tab === 'long' && <LongReadingFlow onBack={() => setTab('archive')} />}
          {tab === 'archive' && (opened ? <LongReadingFlow key={opened.id} initialReading={opened} onBack={() => setOpened(null)} /> : <ReadingArchive onOpen={setOpened} onNew={() => pick('long')} />)}
        </PagePanel>
      </ArcanaGround>
    </TabbedPage>
  );
};
