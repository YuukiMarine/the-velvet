/**
 * 记录列表：年 → 月 → 日。月份能收起来；最新的那个月默认开着，翻到底会自己接着开下一个月。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PaneHead } from '@/components/todo/PaneHead';
import { QuestCap, QuestEmpty, QuestList } from '@/components/todo/QuestRow';
import { getLocale, t, useCopyVersion } from '@/i18n/core';
import { toLocalDateKey, useAppStore } from '@/store';
import type { Activity } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { groupRecords, monthsToOpen } from './filter';
import type { DayGroup, MonthGroup } from './filter';
import { RecordRow } from './RecordRow';

/** 周几按语言各算一次：toLocaleDateString 一次约 0.05ms，几百天攒起来搜索时会卡手 */
const weekNames = new Map<string, string[]>();
const weekday = (d: Date): string => {
  const lang = getLocale() === 'zh-CN' ? 'zh-CN' : 'en-US';
  let names = weekNames.get(lang);
  if (!names) weekNames.set(lang, names = Array.from({ length: 7 }, (_, i) => new Date(2023, 0, 1 + i).toLocaleDateString(lang, { weekday: 'short' })));
  return names[d.getDay()];
};
/** 停在底部这么久就接着开下一个月 */
const LINGER = 1200;

export const RecordList = ({ list, all, filtering, onMenu, onImage, onReset, onAdd }: {
  /** 筛过的 */ list: Activity[]; /** 全部（大事的步骤要从这里找） */ all: Activity[]; filtering: boolean;
  onMenu: (id: string) => void; onImage: (id: string, index: number) => void; /** 清掉筛选 */ onReset: () => void; onAdd: () => void;
}) => {
  const channel = useUiChannel();
  useCopyVersion();
  const groups = useMemo(() => groupRecords(list), [list]), wide = useMemo(() => (filtering ? monthsToOpen(groups) : null), [groups, filtering]);
  const now = new Date(), today = toLocalDateKey(now), yesterday = toLocalDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const [years, setYears] = useState<Record<number, boolean>>({}), [months, setMonths] = useState<Record<string, boolean>>({});
  const first = groups[0]?.months[0]?.key;
  const yearOpen = (y: number) => years[y] !== false;
  const monthOpen = (g: MonthGroup) => months[g.key] ?? (wide ? wide.has(g.key) : g.key === first || g.days.some((d) => d.key === today || d.key === yesterday));
  const next = groups.filter((g) => yearOpen(g.y)).flatMap((g) => g.months.map((x) => ({ ...x, y: g.y }))).find((g) => !monthOpen(g));

  const stepsOf = useCallback((deal: string) => all.filter((a) => a.category === 'bigdeal_step' && a.bigDealId === deal).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()), [all]);

  // 「当年今日」跳过来：展开那个月、滚到那一天，然后把跳转记号消掉（筛选由页面清）
  const jump = useAppStore((s) => s.activitiesJumpDate), endJump = useAppStore((s) => s.setActivitiesJumpDate);
  useEffect(() => {
    if (!jump) return;
    const [y, m] = jump.split('-').map(Number);
    setYears((v) => ({ ...v, [y]: true })); setMonths((v) => ({ ...v, [`${y}-${m}`]: true }));
    const timer = window.setTimeout(() => {
      document.querySelector(`[data-day-key="${jump}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      endJump(null);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [jump, endJump]);

  // 翻到底停一会儿，接着开下一个月；中途往回翻就算了
  const [due, setDue] = useState(false), nextKey = next?.key, armed = useRef(true);
  const openNext = useCallback(() => { setDue(false); if (nextKey) setMonths((v) => ({ ...v, [nextKey]: true })); }, [nextKey]);
  useEffect(() => {
    armed.current = true;
    if (!nextKey) return;
    let timer = 0;
    const onScroll = () => {
      const bottom = window.innerHeight + window.scrollY >= document.body.scrollHeight - 32;
      if (!bottom) { window.clearTimeout(timer); timer = 0; armed.current = true; setDue(false); return; }
      if (!armed.current) return;
      armed.current = false; setDue(true);
      timer = window.setTimeout(openNext, LINGER);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); window.clearTimeout(timer); };
  }, [nextKey, openNext]);

  if (!list.length) {
    return (
      <QuestList slots={3}>
        <QuestEmpty undo={filtering} text={t(filtering ? 'record.miss' : 'record.none')} action={t(filtering ? 'record.miss.fix' : 'record.none.add')} onTap={filtering ? onReset : onAdd} />
      </QuestList>
    );
  }

  const day = (d: DayGroup) => (
    <div key={d.key} data-day-key={d.key} className="rc-day" data-today={d.key === today || undefined}>
      <QuestList ghost={String(d.date.getDate())}>
        <QuestCap>{[d.key === today ? t('record.today') : d.key === yesterday ? t('record.yesterday') : `${d.date.getMonth() + 1}/${d.date.getDate()} ${weekday(d.date)}`, d.pts > 0 && `+${d.pts}`].filter(Boolean).join(' · ')}</QuestCap>
        {d.items.map((a, i) => <RecordRow key={a.id} a={a} i={i} fresh={!filtering && i === 0 && d.key === today} stepsOf={stepsOf} onMenu={() => onMenu(a.id)} onImage={(n) => onImage(a.id, n)} />)}
      </QuestList>
    </div>
  );
  return (
    <div className={`rc rc-${channel === 'neutral' ? 'p0' : channel}`}>
      {groups.map((g) => (
        <section key={g.y} className={g.y === now.getFullYear() ? undefined : 'rc-year'}>
          {g.y !== now.getFullYear() && <PaneHead title={t('record.year', { y: g.y })} count={t('record.count', { n: g.count })} open={yearOpen(g.y)} onFold={() => setYears((v) => ({ ...v, [g.y]: !yearOpen(g.y) }))} />}
          {yearOpen(g.y) && g.months.map((x) => (
            <section key={x.key} className="rc-month">
              <PaneHead title={t('record.month', { m: x.m })} count={t('record.count', { n: x.count })} open={monthOpen(x)} onFold={() => setMonths((v) => ({ ...v, [x.key]: !monthOpen(x) }))} />
              {monthOpen(x) && x.days.map(day)}
            </section>
          ))}
        </section>
      ))}
      {next && <button type="button" className="rc-next" data-due={due || undefined} onClick={openNext}><span>{t('record.more', { month: next.y === now.getFullYear() ? t('record.month', { m: next.m }) : t('record.cal.month', { y: next.y, m: next.m }) })}</span></button>}
    </div>
  );
};
