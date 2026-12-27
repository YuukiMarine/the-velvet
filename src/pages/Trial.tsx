/**
 * 逆境试炼（番茄钟）——第 38 批 v 起，这个文件只管「现在该是哪一屏」：
 *   白天的页：立约 / 战绩（长在普通页面里）；
 *   整屏的：试炼中（入夜）/ 通过 / 歇（天亮）——盖住底栏，收起来以后由底栏上沿那一条接着走。
 * 怎么算在 utils/trial，钟和结算在 utils/trialRun，每一屏长什么样在 components/trial。
 */
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { HeadKey } from '@/components/HeadKey';
import { PagePanel } from '@/components/PageTabs';
import { TabbedPage } from '@/components/TabbedPage';
import { SlantBoard } from '@/components/p3r/SlantBoard';
import { LkToastHost, showLkToast } from '@/components/ledger/ui/toast';
import { FocusView, type FocusProps } from '@/components/trial/FocusView';
import { PassView } from '@/components/trial/PassView';
import { RecordsView } from '@/components/trial/RecordsView';
import { RestView } from '@/components/trial/RestView';
import { SetupView } from '@/components/trial/SetupView';
import { TrialStage, type Enter, type Scene } from '@/components/trial/Stage';
import { SoundPop } from '@/components/trial/SoundPop';
import { NightBed } from '@/components/trial/art';
import { TargetPop } from '@/components/trial/TargetPicker';
import { useIdle, useNow, useSettleWhenDue, useWakeLock, wakeLockSupported } from '@/components/trial/hooks';
import { keyOfTarget, useFineBlock, useNames, useSkin, useTargets, useTrialDay } from '@/components/trial/shared';
import { EndPop, NotesPop, RulesPop, ShortenPop } from '@/components/trial/sheets';
import { leaveTrial } from '@/components/trial/where';
import { copyText } from '@/i18n/core';
import { Mark } from '@/ui/Mark';
import { useBoldness } from '@/utils/boldness';
import { useBackHandler } from '@/utils/useBackHandler';
import { TRIAL_MIN_RECORD_MIN, isPaused, targetOf, trialDayKey } from '@/utils/trial';
import {
  clearTrialResult, pauseTrial, reopenTrialResult, resumeTrial, retargetNext, setTrialDraft, setTrialPrefs, skipRest, startRest, stopSeries, useTrialStore,
} from '@/utils/trialRun';
import { useTrialNotes } from '@/utils/trialNotes';
import { pageScroller } from '@/ui/pageScroll';

/** 一轮里到点的那一屏自己停多久：没人动它就让出来，露出歇着的钟 */
const PASS_HOLD_MS = 9000;
/** 离发生多近算「刚发生」：走整套入场 */
const JUST_MS = 2500;
const ORDER = ['setup', 'records'] as const;

export const Trial = () => {
  const { run, result, last, prefs, settling, notifBlocked, nativeSide } = useTrialStore(useShallow((s) => ({
    run: s.run, result: s.result, last: s.last, prefs: s.prefs, settling: s.settling, notifBlocked: s.notifBlocked, nativeSide: s.nativeSide,
  })));
  // 离开试炼页的过场里这一页还挂着半秒多：整屏的那几层要立刻收，不跟着外壳走
  const here = useAppStore((s) => s.currentPage === 'trial');
  const skin = useSkin();
  const names = useNames();
  const anim = useBoldness();
  const now = useNow(run);
  useSettleWhenDue(run, now);
  const { totals, tides } = useTrialDay(now);
  const notes = useTrialNotes((s) => s.notes.length);
  const fineOff = useFineBlock(run?.attribute ?? prefs.attribute, trialDayKey(run?.startedAt ?? now));

  const setCurrentPage = useAppStore((s) => s.setCurrentPage);
  const [view, setView] = useState<(typeof ORDER)[number]>('setup');
  const [pop, setPop] = useState<'end' | 'notes' | 'swap' | 'shorten' | 'rules' | 'sound' | null>(null);
  const close = () => setPop(null);
  // 立约页和战绩是同一页里换的内容，滚动条不会自己回去：换了就回到顶上，不然标题会切掉半截
  useLayoutEffect(() => { const at = pageScroller(); if (at?.scrollTop) at.scrollTop = 0; }, [view]);

  const paused = !!run && isPaused(run);
  const resting = run?.phase === 'rest';
  // 自己点的「不留记录」、不满十分钟就收工：不必摆一整屏，提一句就好
  const quiet = result?.kind === 'discard' && result.end === 'hand';
  useEffect(() => {
    if (!quiet || !result) return;
    const text = result.minutes >= TRIAL_MIN_RECORD_MIN ? '结束了，这一场没留记录' : `不满 ${TRIAL_MIN_RECORD_MIN} 分钟，没有留下记录`;
    showLkToast({ text: result.fine === 'taken' ? `${text}，扣了 1 点${names[result.attribute]}` : text, icon: 'info' });
    clearTrialResult();
  }, [quiet, result, names]);

  const showResult = !!result && !quiet && run?.phase !== 'focus';
  const scene: Scene | null = !here ? null : showResult ? 'pass' : run ? (resting ? 'rest' : 'focus') : null;

  // 入场：刚开始 / 刚到点 / 刚歇下走整套；从别的页回来只淡进来
  const justNow = scene === 'focus' ? !!run && run.pausedMs === 0 && Date.now() - run.startedAt < JUST_MS
    : scene === 'pass' ? !!result && Date.now() - result.endedAt < JUST_MS * 2
      : scene === 'rest' ? !!run && Date.now() - run.startedAt < JUST_MS : false;
  const enter: Enter = !anim ? 'none' : justNow ? 'full' : 'quick';

  // 一轮里到点：盖上来的结果自己会让开。人在看（碰过屏幕、开着面板）就不催
  const [held, setHeld] = useState(false);
  useEffect(() => { setHeld(false); }, [result?.runId]);
  const autoHide = scene === 'pass' && !!run?.series && resting && !held && !pop;
  useEffect(() => {
    if (!autoHide) return;
    const t = window.setTimeout(clearTrialResult, PASS_HOLD_MS);
    const keep = () => setHeld(true);
    window.addEventListener('pointerdown', keep, { once: true });
    return () => { window.clearTimeout(t); window.removeEventListener('pointerdown', keep); };
  }, [autoHide]);

  // 场面换了：上一屏开着的面板不留到这一屏（「收工」开着的时候到点了，就是到点）
  useEffect(() => { setPop((p) => (p === 'rules' ? p : null)); }, [scene, run?.id]);
  // 看过结果再离开这一页：收起来，不留在底栏上反复提
  useEffect(() => () => { if (useAppStore.getState().currentPage !== 'trial' && useTrialStore.getState().result) clearTrialResult(); }, []);

  useWakeLock(prefs.keepAwake && scene !== null && !!run && !paused);
  const idle = useIdle(scene === 'focus' && !paused && !pop);
  useBackHandler(scene === 'focus' || scene === 'rest', leaveTrial);
  useBackHandler(scene === 'pass', clearTrialResult);
  useBackHandler(here && scene === null && view === 'records', () => setView('setup'));

  const options = useTargets(run?.attribute ?? prefs.attribute);
  const tools = useMemo<FocusProps['tools']>(() => [
    { key: 'sound', icon: 'music', label: '音律', on: !!prefs.sound, onClick: () => setPop('sound') },
    { key: 'note', icon: 'note', label: '随手记', badge: notes, onClick: () => setPop('notes') },
    ...(wakeLockSupported() || nativeSide ? [{ key: 'awake', icon: 'bulb' as const, label: '常亮', on: prefs.keepAwake, pressed: prefs.keepAwake, onClick: () => setTrialPrefs({ keepAwake: !prefs.keepAwake }) }] : []),
  ], [notes, prefs.keepAwake, prefs.sound, nativeSide]);

  return (
    <TabbedPage
      name="trial" label="开一场，还是看战绩" value={view} onPick={setView} onBack={() => setCurrentPage('menu')} seed={271} word={skin === 'p4' ? 'TRIAL HOUR' : 'trial'} big={{ title: copyText('逆境试炼') }}
      items={[{ id: 'setup', label: copyText('试炼') }, { id: 'records', label: copyText('战绩'), testId: 'trial-records' }]}
      side={<HeadKey label="怎么算" onTap={() => setPop('rules')}><Mark name="ask" size={18} /></HeadKey>}
    >
      <SlantBoard word={view === 'setup' ? 'TRIAL' : 'RECORDS'} className={`bd-night${view === 'setup' ? ' bd-fit' : ''}`} bed={<NightBed />}>
        <PagePanel name="trial" value={view} order={ORDER}>
          {view === 'records'
            ? <RecordsView skin={skin} onStart={() => setView('setup')} onAgainst={(id) => { setTrialDraft({ attribute: id }); setView('setup'); }} />
            : <SetupView skin={skin} onSound={() => setPop('sound')} />}
        </PagePanel>
      </SlantBoard>

      <TrialStage
        scene={scene} skin={skin} enter={enter} idle={idle} paused={scene === 'focus' && paused}
        label={scene === 'pass' ? '这一场的结果' : scene === 'rest' ? '歇一会儿' : '试炼中'}
      >
        {scene === 'focus' && run && (
          <FocusView
            run={run} now={now} skin={skin} names={names} totals={totals} nth={totals.sessions + 1} settling={settling} fining={!!run.fine && !fineOff} notifBlocked={notifBlocked} tools={tools}
            onLeave={leaveTrial} onPause={pauseTrial} onResume={resumeTrial} onEnd={() => setPop('end')}
          />
        )}
        {scene === 'rest' && run && (
          <RestView
            run={run} now={now} skin={skin} passedToday={totals.passed} hasLast={last?.kind === 'record'}
            onLeave={leaveTrial} onSkip={skipRest} onStop={stopSeries} onSwap={() => setPop('swap')} onLast={reopenTrialResult}
          />
        )}
        {scene === 'pass' && result && (
          <PassView
            result={result} skin={skin} names={names} seriesResting={!!resting && !!run?.series}
            onClose={clearTrialResult} onRest={(m) => { startRest(m); }} onShorten={() => setPop('shorten')}
            onStop={() => { if (resting) stopSeries(); clearTrialResult(); }}
            onAgain={() => { useTrialStore.setState({ draft: targetOf(result) }); if (resting) stopSeries(); clearTrialResult(); setView('setup'); }}
          />
        )}
      </TrialStage>

      <EndPop open={pop === 'end'} run={run} now={now} names={names} onClose={close} />
      <NotesPop open={pop === 'notes'} onClose={close} />
      <SoundPop open={pop === 'sound'} onClose={close} />
      <ShortenPop open={pop === 'shorten'} result={result ?? last} names={names} onClose={close} />
      <RulesPop open={pop === 'rules'} onClose={close} nativeSide={nativeSide} />
      <TargetPop
        open={pop === 'swap'} onClose={close} title="下一场换一件" options={options} tides={tides} free={run ?? prefs}
        selected={run ? keyOfTarget(run) : undefined}
        onPick={(t) => { retargetNext(t); showLkToast({ text: `下一场：${t.label}`, ...(run ? { ms: 2200 } : {}) }); }}
      />
      <LkToastHost />
    </TabbedPage>
  );
};
