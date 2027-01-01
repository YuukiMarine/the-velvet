/**
 * 「行动 · 记录」：总结入口、搜索、月历、按月日排开的记录。页头和切换由宿主 Actions.tsx 管，这里只画内容。
 * 月历、列表、筛选、记一笔的表单都在 components/records/ 里，这个文件只把它们接到一起。
 */
import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ActionSheet } from '@/components/ActionSheet';
import type { ActionSheetAction } from '@/components/ActionSheet';
import { ActivityImagesSheet } from '@/components/ActivityImagesSheet';
import { AddFab } from '@/components/AddFab';
import { SaveSuccessModal } from '@/components/cheer/shows';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CalendarIcon, CrossIcon, FilterIcon, FindIcon, ReportIcon, ShoutIcon, TrashIcon } from '@/components/icons';
import { LightboxFor } from '@/components/records/LightboxFor';
import { filterCount, filterRecords, isFiltering, NO_FILTER } from '@/components/records/filter';
import type { RecordFilter } from '@/components/records/filter';
import { FilterSheet, sourceName } from '@/components/records/FilterSheet';
import { dealSteps, pointsOf } from '@/components/records/kinds';
import { MonthCal } from '@/components/records/MonthCal';
import type { DueTask } from '@/components/records/MonthCal';
import { RecordList } from '@/components/records/RecordList';
import { RecordRow } from '@/components/records/RecordRow';
import { RecordSheet } from '@/components/records/RecordSheet';
import type { SavedRecord } from '@/components/records/RecordSheet';
import { useSummaryReminder } from '@/components/records/useSummaryReminder';
import { ImageIcon } from '@/components/settingsIcons';
import SummaryModal from '@/components/SummaryModal';
import { QuestCap, QuestEmpty, QuestEntries, QuestEntry, QuestList, QuestRow, QuestStar } from '@/components/todo/QuestRow';
import { t, useCopyVersion } from '@/i18n/core';
import { toLocalDateKey, useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { useCloudSocialStore } from '@/store/cloudSocial';
import type { Activity, AttributeId } from '@/types';
import { loadActivityImageIndex } from '@/utils/activityImages';
import { triggerNavFeedback } from '@/utils/feedback';
import type { HealthHint } from '@/utils/health';
import { useHealthDraft } from '@/utils/healthDraft';
import { canShareActivity } from '@/utils/orgLogic';
import { consumeOpenSummaryRequest, useSummaryOpenRequest } from '@/utils/reportNotice';
import { isSummaryJobRunning, useSummaryJobs } from '@/utils/summaryJobs';
import { prefetchWeather, weatherConfigOf } from '@/utils/weather';
import { usePageLive, usePageShown } from '@/ui/pageLive';
// 分享到据点只有在组织里的人才会用到，按需分包
const ShareToOrgSheet = lazy(() => import('@/components/org/ShareToOrgSheet').then((m) => ({ default: m.ShareToOrgSheet })));

const CAL_KEY = 'activities-calendar-open';
const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s);

export const ActivitiesView = () => {
  const { activities, settings, todos, setModalBlocker, deleteActivity, deleteActivityRecordOnly } = useAppStore(useShallow((s) => ({ activities: s.activities, settings: s.settings, todos: s.todos, setModalBlocker: s.setModalBlocker, deleteActivity: s.deleteActivity, deleteActivityRecordOnly: s.deleteActivityRecordOnly })));
  const names = settings.attributeNames;
  useCopyVersion();
  useEffect(() => { void loadActivityImageIndex(); }, []);

  // 天气跟着记录一起存：进记录页、回到前台都顺手取一次（缓存还新、没配天气、正在退避时什么也不做）
  const weatherKey = `${settings.weatherProvider ?? ''}|${settings.weatherApiHost ?? ''}|${settings.weatherCity?.lat ?? ''}|${settings.weatherCity?.lon ?? ''}|${settings.weatherApiKey ? 1 : 0}`;
  const here = usePageLive();
  useEffect(() => {
    if (!here) return;
    const warm = () => { if (document.visibilityState === 'visible') prefetchWeather(weatherConfigOf(useAppStore.getState().settings)); };
    warm();
    document.addEventListener('visibilitychange', warm);
    return () => document.removeEventListener('visibilitychange', warm);
  }, [weatherKey, here]);

  // ── 成长总结。别处（助手的「看总结」、点通知）要求打开某一份时，也从这里直达 ──
  const [summary, setSummary] = useState(false), [summaryId, setSummaryId] = useState<string | undefined>(undefined);
  const request = useSummaryOpenRequest((s) => s.request), { dot, period } = useSummaryReminder();
  // 只取「在写 / 有草稿」：整份任务每写一个字都在变，跟着它走的话整页一个字重画一遍，记录多了写信就卡
  const writing = useSummaryJobs((s) => isSummaryJobRunning(s.job)), drafted = useSummaryJobs((s) => s.job?.status === 'done');
  useEffect(() => {
    const r = request && consumeOpenSummaryRequest();
    if (r) { setSummaryId(r.summaryId); setSummary(true); }
  }, [request]);

  // ── 月历、筛选 ──
  const [showCal, setShowCal] = useState(() => { try { return localStorage.getItem(CAL_KEY) !== '0'; } catch { return true; } });
  const toggleCal = () => { const on = !showCal; setShowCal(on); try { localStorage.setItem(CAL_KEY, on ? '1' : '0'); } catch { /* 记不住就只管这一次 */ } };
  const [day, setDay] = useState<string | null>(null);
  // 桌面「月历」组件上点了某一天：月历收着也打开这一次（不改「平时开不开」的记忆），选中那天
  const wanted = useAppStore((s) => s.activitiesCalendarDay), calBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!wanted) return;
    setShowCal(true); setDay(wanted);
    const id = window.setTimeout(() => { calBox.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); useAppStore.getState().setActivitiesCalendarDay(null); }, 420);
    return () => window.clearTimeout(id);
  }, [wanted]);
  const dueTasks = useMemo<DueTask[]>(() => todos.filter((x) => x.deadline && x.isActive && !x.archivedAt).map((x) => ({ id: x.id, title: x.title, deadline: x.deadline!, deadlineTime: x.deadlineTime })), [todos]);

  const [filter, setFilter] = useState<RecordFilter>(NO_FILTER), [filterOpen, setFilterOpen] = useState(false), live = useDeferredValue(filter);
  const shown = useMemo(() => filterRecords(activities, live), [activities, live]), reset = () => setFilter(NO_FILTER);
  const dates = useMemo(() => activities.map((a) => new Date(a.date)), [activities]);
  const years = useMemo(() => [...new Set(dates.map((d) => d.getFullYear()))].sort((a, b) => b - a), [dates]);
  const months = useMemo(() => [...new Set(dates.filter((d) => d.getFullYear() === filter.year).map((d) => d.getMonth() + 1))].sort((a, b) => a - b), [dates, filter.year]);
  // 离开就复位：留着筛选，回来会以为记录少了；留着月历上点的那天，「+」会一直往那天补记
  usePageShown(() => () => { setFilter(NO_FILTER); setDay(null); });
  // 「当年今日」跳过来：先清掉筛选，列表自己会展开那个月、滚过去
  const jump = useAppStore((s) => s.activitiesJumpDate);
  useEffect(() => { if (jump) setFilter(NO_FILTER); }, [jump]);

  // ── 记一条。月历上点着过去七天里的某一天时，记的就是那天 ──
  const [writingNew, setWritingNew] = useState(false), [backdate, setBackdate] = useState<string | null>(null), [saved, setSaved] = useState<SavedRecord | null>(null), [cheer, setCheer] = useState(false);
  const today = toLocalDateKey(), since = new Date(); since.setDate(since.getDate() - 7);
  const past = showCal && day && day < today && day >= toLocalDateKey(since) ? day : null;
  const write = (on: string | null) => { triggerNavFeedback(); setBackdate(on); setWritingNew(true); };
  // 首页「手机记到的」点了字：带着那一句来改
  const draft = useHealthDraft((s) => s.hint), [phone, setPhone] = useState<HealthHint | null>(null);
  useEffect(() => { if (draft) { useHealthDraft.setState({ hint: null }); setPhone(draft); setBackdate(null); setWritingNew(true); } }, [draft]);

  // ── 点一条开的菜单、删除、照片、分享 ──
  const [menuId, setMenuId] = useState<string | null>(null), [removeId, setRemoveId] = useState<string | null>(null), [imagesId, setImagesId] = useState<string | null>(null);
  const [light, setLight] = useState<{ id: string; index: number } | null>(null), [shareId, setShareId] = useState<string | null>(null), [shareUsed, setShareUsed] = useState(false);
  const signedIn = useCloudStore((s) => !!s.cloudUser), inOrg = useCloudSocialStore((s) => s.orgs.length > 0);
  const find = (id: string | null) => (id ? activities.find((a) => a.id === id) : undefined), menu = find(menuId), target = find(removeId);
  const actions: ActionSheetAction[] = menu ? [
    ...(signedIn && inOrg && canShareActivity(menu) ? [{ label: '分享到据点', icon: <ShoutIcon className="h-4 w-4" />, onClick: () => { setShareUsed(true); setShareId(menu.id); } }] : []),
    { label: '图片', icon: <ImageIcon className="h-4 w-4" />, onClick: () => setImagesId(menu.id) },
    { label: '删除', icon: <TrashIcon className="h-4 w-4" />, tone: 'danger', onClick: () => setRemoveId(menu.id) },
  ] : [];
  const remove = (how: (id: string) => Promise<unknown>) => { const id = removeId; setRemoveId(null); if (id) void how(id); };

  const stepsOf = (deal: string) => dealSteps(activities, deal);
  const row = (a: Activity, i: number) => <RecordRow key={a.id} a={a} i={i} stepsOf={stepsOf} onMenu={() => setMenuId(a.id)} onImage={(index) => setLight({ id: a.id, index })} />;
  /** 月历里某一天到期的任务、记下的事 */
  const dayList = (on: string, due: DueTask[]) => {
    const [, m, d] = on.split('-').map(Number), list = activities.filter((a) => toLocalDateKey(new Date(a.date)) === on), pts = list.reduce((s, a) => s + pointsOf(a), 0);
    return (
      <div className="mc-list" key={on}>
        <QuestList own>
          <QuestCap>{[`${m}/${d}${on === today ? ` ${t('record.today')}` : ''}`, pts > 0 && `+${pts}`].filter(Boolean).join(' · ')}</QuestCap>
          {due.map((x, i) => <div key={x.id} data-cal-due-list><QuestRow i={i} title={x.title} name={t('record.day.due')} glyph={<QuestStar />} notes={[t('record.day.due')]} tail={x.deadlineTime ? { big: x.deadlineTime, hot: on === today } : undefined} /></div>)}
          {list.map((a, i) => row(a, i + due.length))}
          {!list.length && !due.length && <QuestEmpty text={t('record.day.none')} action={past ? t('record.day.add') : undefined} onTap={past ? () => write(past) : undefined} />}
        </QuestList>
      </div>
    );
  };

  const chips: { key: string; label: string; off: () => void }[] = [
    ...filter.attrs.map((k: AttributeId) => ({ key: k, label: names[k], off: () => setFilter((f) => ({ ...f, attrs: f.attrs.filter((x) => x !== k) })) })),
    ...(filter.source !== 'all' ? [{ key: 'source', label: sourceName(filter.source), off: () => setFilter((f) => ({ ...f, source: 'all' })) }] : []),
    ...(filter.year != null ? [{ key: 'year', label: filter.month != null ? t('record.cal.month', { y: filter.year, m: filter.month }) : t('record.year', { y: filter.year }), off: () => setFilter((f) => ({ ...f, year: null, month: null })) }] : []),
    ...(filter.key ? [{ key: 'key', label: '重要', off: () => setFilter((f) => ({ ...f, key: false })) }] : []),
  ];

  return (
    <div className="space-y-4 pb-28">
      <SummaryModal isOpen={summary} onClose={() => { setSummary(false); setSummaryId(undefined); }} defaultPeriod={period} openSummaryId={summaryId} />

      {/* p5-body-sans：红频道里这几颗选项按钮和月历的字走黑体正文（用户口径） */}
      <div className="p5-body-sans space-y-2.5">
        <QuestEntries tight>
          <QuestEntry wide busy={writing} dot={dot && !writing} icon={<ReportIcon className="h-5 w-5" />} label={t(writing ? 'record.summary.busy' : drafted ? 'record.summary.draft' : 'record.summary')} onTap={() => setSummary(true)} />
          <QuestEntry tight on={showCal} icon={<CalendarIcon className="h-5 w-5" />} label={t('record.cal')} coach="cal-key" onTap={toggleCal} />
          <QuestEntry tight on={filterCount(filter) > 0} count={filterCount(filter)} icon={<FilterIcon className="h-5 w-5" />} label={t('record.filter')} onTap={() => setFilterOpen(true)} />
        </QuestEntries>
        <div className="rc-find">
          <input type="search" enterKeyHint="search" value={filter.q} onChange={(e) => setFilter((f) => ({ ...f, q: e.target.value }))} placeholder="搜索记录内容…" aria-label="搜索记录内容" className="rounded-xl border border-gray-200 bg-white py-2.5 text-sm focus:border-primary focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white" />
          <FindIcon />
          {filter.q && <button type="button" aria-label="清空搜索" onClick={() => setFilter((f) => ({ ...f, q: '' }))}><CrossIcon /></button>}
        </div>
        {chips.length > 0 && (
          <div className="rc-chips">
            {chips.map((c) => <button key={c.key} type="button" className="vf-chip vf-sm" aria-pressed aria-label={`不再按「${c.label}」筛选`} onClick={c.off}>{c.label}<CrossIcon /></button>)}
            <button type="button" className="vf-alt vf-sm" onClick={reset}>清除全部</button>
          </div>
        )}
      </div>

      {showCal && <div ref={calBox} className="p5-body-sans mc-wrap scroll-mt-4"><MonthCal activities={activities} deadlines={dueTasks} selected={day} onSelect={setDay}>{dayList}</MonthCal></div>}

      <RecordList list={shown} all={activities} filtering={isFiltering(live)} onMenu={setMenuId} onImage={(id, index) => setLight({ id, index })} onReset={reset} onAdd={() => write(null)} />

      <AddFab label={past ? '补录历史记录' : '添加记录'} word={t(past ? 'record.back' : 'record.word')} mark={past ? t('record.back.mark') : undefined} onTap={() => write(past)} />

      <FilterSheet open={filterOpen} onClose={() => setFilterOpen(false)} value={filter} onChange={setFilter} found={shown.length} years={years} months={months} />
      <RecordSheet open={writingNew} backdate={backdate} phone={phone} onClose={() => { setWritingNew(false); setPhone(null); }} onSaved={(r) => { setWritingNew(false); setPhone(null); setSaved(r); setModalBlocker(true); setCheer(true); }} />
      <SaveSuccessModal isOpen={cheer} onClose={() => { setCheer(false); setModalBlocker(false); }} description={saved?.description ?? ''} pointsAwarded={saved?.points ?? {}} unlockHint={saved?.hint ?? { achievements: 0, skills: 0 }} important={saved?.important ?? false} />

      {light && <LightboxFor id={light.id} index={light.index} onIndex={(index) => setLight((l) => l && { ...l, index })} onClose={() => setLight(null)} />}
      <ActivityImagesSheet activityId={imagesId} title={imagesId ? `图片 · ${clip(find(imagesId)?.description ?? '', 16)}` : undefined} onClose={() => setImagesId(null)} />
      <ActionSheet isOpen={!!menu} onClose={() => setMenuId(null)} title={menu && clip(menu.description, 24)} actions={actions} />
      {shareUsed && <Suspense fallback={null}><ShareToOrgSheet activity={find(shareId) ?? null} onClose={() => setShareId(null)} /></Suspense>}
      <ConfirmDialog
        isOpen={!!target} tone="danger" title="确认删除这条记录？" onConfirm={() => setRemoveId(null)} onCancel={() => setRemoveId(null)}
        description={target ? `「${clip(target.description, 40)}」\n「删除并回档」会${target.category === 'countercurrent' ? '把扣掉的点数还回来' : '同时收回这条记录获得的点数'}；「仅删除条目」只移除记录本身。` : undefined}
        actions={[
          { label: '取消', tone: 'cancel', onClick: () => setRemoveId(null) },
          { label: '仅删除条目', onClick: () => remove(deleteActivityRecordOnly) },
          { label: '删除并回档', tone: 'danger', onClick: () => remove(deleteActivity) },
        ]}
      />
    </div>
  );
};
