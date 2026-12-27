/**
 * 首页钉着的那张宣告卡 / 倒计时，三种情况：钉了一张、有但没钉、从来没建过（可以关掉不再提示）。
 *   蓝 —— P3R 换曲页底下那条白带：黑斜体 SET、曲名，后面压一个巨大的灰斜体字
 *   黄 —— P4R 日期牌下面那条任务追踪：星盘 + 黄描边标题，次行是深色半透明条
 *   红 —— P5 名单旁边那面红旗：白纸条上写标题，红旗尖朝左指着它，旗上是还剩几天
 * 整条点下去跳到行动页的宣告卡那一栏。三天以内的，每天第一次进首页提醒一声。
 */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { LkToastHost, showLkToast } from '@/components/ledger/ui/toast';
import { t, useCopyVersion } from '@/i18n/core';
import { useAppStore } from '@/store';
import { useShellChannel, useUiChannel } from '@/ui/useUiChannel';
import { fitPx } from '@/components/cheer/fit';
import { useBoldness } from '@/utils/boldness';
import { useNow } from '@/utils/dayTime';
import { playSound } from '@/utils/feedback';
import './goal.css';
import { usePageLive } from '@/ui/pageLive';
const HIDE = 'velvet_cc_hint_dismissed';
const read = (k: string) => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };
const keep = (k: string) => { try { localStorage.setItem(k, '1'); } catch { /* 隐私模式记不住，下次再提醒 */ } };

/** 跳到行动页，打开宣告卡那一栏 */
const jump = () => {
  try { sessionStorage.setItem('velvet:todos-goal-panel', 'countdown'); } catch { /* 记不住就停在行动页顶上 */ }
  const store = useAppStore.getState();
  store.setActionsSubTab('todos'); store.setCurrentPage('actions');
  // 行动页可能早就备好了（那就只差翻面），也可能正停在「记录」上，要等任务那一面挂出来
  let left = 40;
  const go = () => {
    const el = document.getElementById('calling-card-section');
    if (!el) { if (left--) requestAnimationFrame(go); return; }
    window.dispatchEvent(new CustomEvent('velvet:open-calling-card-panel'));
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  requestAnimationFrame(() => requestAnimationFrame(go));
};

export const PinnedGoal = ({ className = '' }: { className?: string }) => {
  const cards = useAppStore((s) => s.callingCards), progress = useAppStore((s) => s.getCallingCardProgress);
  // 进度是现算的：任务、打卡记录变了，或者过了零点，都要重算
  useAppStore((s) => s.todos); useAppStore((s) => s.todoCompletions); useNow(); useCopyVersion();
  const channel = useUiChannel(), blue = useShellChannel() === 'p3', still = !useBoldness();
  const [hidden, setHidden] = useState(() => read(HIDE)), shown = usePageLive();

  const mine = cards.filter((c) => !c.terminal), live = mine.filter((c) => !c.archived), card = live.find((c) => c.pinned);
  const p = card ? progress(card.id) : null, days = card?.targetDate ? p?.daysLeft : undefined;

  useEffect(() => {
    // 首页不在屏上就先不提醒：每天只有一次，别用在没人看的时候
    if (!shown || !card || !days || days > 3) return;
    const day = new Date(), k = `velvet_cc_urgent_${card.id}_${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`;
    if (read(k)) return;
    keep(k);
    // 提示只有一行：标题长了先截短，「还剩几天」不能被挤出屏幕
    const name = Array.from(card.title);
    showLkToast({ text: t('home.goal.soon', { title: name.length > 10 ? `${name.slice(0, 9).join('')}…` : card.title, n: days }), icon: 'clock', ms: 3600 });
    playSound('/themec-switch.mp3', 0.6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id, days, shown]);

  const kind = card ? 'set' : live.length ? 'loose' : mine.length || hidden ? null : 'new';
  if (!kind) return null;

  const title = card ? card.title : t(kind === 'loose' ? 'home.goal.loose' : blue ? 'home.goal.new.p3' : 'home.goal.new', { n: live.length });
  const tasks = card && days === undefined && p?.todosTotal ? p : null;
  const note = card ? card.subtitle : kind === 'new' ? t(blue ? 'home.goal.why.p3' : 'home.goal.why') : t('home.goal.pin');
  /** 右边那个大数：还剩几天，或者完成了几项 */
  const big: ReactNode = days === 0 ? <b className="pg-now">{t('home.goal.now')}</b>
    : days !== undefined ? <><small>{t('home.goal.left')}</small><b>{days}</b><small>{t('home.goal.days')}</small></>
      : tasks ? <><b>{tasks.todosDone}</b><small>/{tasks.todosTotal}</small></> : null;
  const said = [title, days === 0 ? t('home.goal.now') : days !== undefined ? `${t('home.goal.left')} ${days} ${t('home.goal.days')}` : tasks ? `${tasks.todosDone}/${tasks.todosTotal}` : note].filter(Boolean).join(' · ');

  return (
    <div className={`pg-root pg-${channel === 'neutral' ? 'p0' : channel} ${className}`} data-kind={kind} data-hot={(days !== undefined && days <= 3) || undefined} data-still={still || undefined}>
      {channel === 'p3' && <span aria-hidden className="pg3-ghost">{t('home.goal.word')}</span>}
      <button type="button" className="pg-go" onClick={jump} aria-label={said}>
        {channel === 'p3' && <span aria-hidden className="pg3-set">{t(kind === 'set' ? 'home.goal.set' : 'home.goal.open')}</span>}
        {channel === 'p4' ? (
          <>
            <span className="pg4-head"><i aria-hidden className="pg4-star" /><b className="pg-title" style={{ fontSize: fitPx(title, 236, 19) }}>{title}</b></span>
            {(note || big) && <span className="pg4-line">{big && <span className="pg-big">{big}</span>}{note && <span className="pg-note">『{note}』</span>}</span>}
          </>
        ) : (
          <>
            <span className="pg-text"><b className="pg-title">{title}</b>{note && <span className="pg-note">{note}</span>}</span>
            {big ? <span className="pg-big">{big}</span> : kind !== 'new' && <i aria-hidden className="pg-arrow" />}
          </>
        )}
        {channel === 'neutral' && p && <span aria-hidden className="pg0-bar"><i style={{ transform: `scaleX(${p.overallProgress})` }} /></span>}
      </button>
      {kind === 'new' && <button type="button" className="pg-x" aria-label="不再提示" onClick={() => { keep(HIDE); setHidden(true); }}><i aria-hidden /></button>}
      <LkToastHost />
    </div>
  );
};
