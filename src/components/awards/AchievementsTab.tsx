/**
 * 「成就」：上面一块总览，下面一份名单。能领的排最前，点一下就领；其余点开看差多少，按住直接改。
 * 名单和任务、记录是同一行组件（QuestRow），行首画的是这枚成就的图形。
 */
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { PaneTabs } from '@/components/todo/PaneHead';
import { QuestCap, QuestEmpty, QuestList, QuestRow } from '@/components/todo/QuestRow';
import { t, useCopyVersion } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { Achievement } from '@/types';
import { AltButton } from '@/ui/dialog/parts';
import { IconMark } from '@/ui/Mark';
import { useUiChannel } from '@/ui/useUiChannel';
import { deedCounter } from '@/utils/achievements';
import { triggerNavFeedback } from '@/utils/feedback';
import { AwardForm } from './AwardForm';
import { AwardSheet } from './AwardSheet';
import { canEditAward, sortAwards, toAward, type Award } from './awards';
import { Plate, type PlateChip } from './Plate';

type Filter = 'all' | 'locked' | 'unlocked';
const FILTERS: Filter[] = ['all', 'locked', 'unlocked'], KEY = 'pg_achievements_filter';
const readFilter = (): Filter => { try { const v = localStorage.getItem(KEY); return v === 'locked' || v === 'unlocked' ? v : 'all'; } catch { return 'all'; } };
/** 行首那格多大，图形就画多大 */
const GLYPH = { p3: 17, p4: 25, p5: 18, neutral: 15 };

/** 行尾写哪天拿到的；不是今年的后面补上年份 */
const gotOn = (d?: Date | string) => { if (!d) return undefined; const x = new Date(d), y = x.getFullYear(); return { big: `${x.getMonth() + 1}/${x.getDate()}`, small: y === new Date().getFullYear() ? undefined : y }; };

export const AchievementsTab = () => {
  const s = useAppStore(useShallow((x) => ({
    achievements: x.achievements, activities: x.activities, attributes: x.attributes, names: x.settings.attributeNames, todoCompletions: x.todoCompletions, battle: x.battleState,
    weeklyGoals: x.weeklyGoals, confidants: x.confidants, quests: x.questClaimedTotal, unlock: x.unlockAchievement,
  })));
  const channel = useUiChannel(), version = useCopyVersion();
  const [filter, setFilter] = useState<Filter>(readFilter);
  const [seen, setSeen] = useState<string | null>(null), [form, setForm] = useState<{ open: boolean; id: string | null }>({ open: false, id: null });
  useEffect(() => { try { localStorage.setItem(KEY, filter); } catch { /* 存储不可用 */ } }, [filter]);

  const list = useMemo(() => {
    void version;
    const count = deedCounter({ attributes: s.attributes, activities: s.activities, todoCompletions: s.todoCompletions, weeklyGoals: s.weeklyGoals, confidants: s.confidants, shadows: s.battle?.defeatedShadowLog?.length ?? 0, feats: s.battle?.battleFeats ?? [], quests: s.quests });
    return sortAwards(s.achievements.map((a) => toAward(a, count, s.names)));
  }, [s.achievements, s.activities, s.attributes, s.names, s.todoCompletions, s.battle, s.weeklyGoals, s.confidants, s.quests, version]);
  const { ready, open, got } = list, total = s.achievements.length, half = Math.ceil(total / 2) - got.length;
  const state = ready.length ? 'ready' : got.length === total ? 'full' : half > 0 ? 'half' : 'rest', left = { n: ready.length || (half > 0 ? half : total - got.length) };
  const chips: PlateChip[] = [...ready.slice(0, 3), ...got.slice(0, 5)].slice(0, 5).map((x) => ({ key: x.a.id, icon: <IconMark icon={x.icon} size={18} />, hot: !x.a.unlocked }));

  const edit = (a: Achievement) => { setSeen(null); setForm({ open: true, id: a.id }); };
  const row = (x: Award, i: number) => {
    const isReady = !x.a.unlocked && x.n >= x.goal, first = isReady && x === ready[0], can = canEditAward(x.a);
    const tap = isReady ? () => { triggerNavFeedback(); void s.unlock(x.a.id); } : x.masked ? undefined : () => setSeen(x.a.id);
    return (
      <QuestRow
        key={x.a.id} i={i} full title={x.title} name={x.kind} attr={x.a.condition.type === 'attribute_level' ? x.a.condition.attribute : undefined}
        glyph={<IconMark icon={x.icon} size={GLYPH[channel]} className="qr-mark-icon" />} testId={`award-${x.a.id}`}
        state={x.a.unlocked ? 'got' : first ? 'next' : 'open'} stamp={t('award.new')} fill={x.a.unlocked || x.masked ? undefined : x.n / x.goal}
        tail={x.a.unlocked ? gotOn(x.a.unlockedDate) : isReady ? { big: t('award.claim'), hot: true } : x.masked ? { big: '？' } : { big: x.n, small: `/${x.goal}` }}
        notes={[x.why]}
        onTap={tap} onHold={can ? () => edit(x.a) : undefined}
      />
    );
  };

  const show = filter === 'locked' ? { ready, open, got: [] } : filter === 'unlocked' ? { ready: [], open: [], got } : list;
  const rows = show.ready.length + show.open.length + show.got.length, both = filter === 'all';
  let i = 0;
  const part = (cap: string, items: Award[]) => items.length > 0 && [<QuestCap key={cap}>{cap}</QuestCap>, ...items.map((x) => row(x, i++))];
  return (
    <div className="space-y-4">
      <Plate
        word={t('award.word')} title={t('award.name')} done={got.length} total={total} shout={ready.length ? t('award.shout') : undefined} names={[t('award.got'), t('award.all')]} mark="medal" chips={chips}
        say={t(`award.say.${state}`, left)} ask={[t('award.ask.a'), t('award.ask.b'), t('award.ask.c')]} anon={t(`award.anon.${state}`, left)}
      />
      <div className="flex items-center justify-between gap-2">
        <PaneTabs label="筛选成就" value={filter} onPick={setFilter} items={FILTERS.map((id) => ({ id, label: t(`award.tab.${id}`) }))} />
        <AltButton className="vf-sm shrink-0" aria-label={t('award.add.title')} onClick={() => setForm({ open: true, id: null })}>＋ {t('award.add')}</AltButton>
      </div>
      <QuestList ghost={t('award.word')} ratio={total ? got.length / total : 0} slots={5}>
        {part(t('award.cap.ready'), show.ready)}
        {show.ready.length > 0 || (both && show.got.length > 0) ? part(t('award.cap.open'), show.open) : show.open.map((x) => row(x, i++))}
        {both ? part(t('award.cap.got'), show.got) : show.got.map((x) => row(x, i++))}
        {rows === 0 && <QuestEmpty text={t(filter === 'unlocked' ? 'award.none.unlocked' : 'award.none.locked')} />}
      </QuestList>
      <AwardSheet award={[...ready, ...open, ...got].find((x) => x.a.id === seen) ?? null} onClose={() => setSeen(null)} onEdit={edit} />
      <AwardForm open={form.open} award={s.achievements.find((a) => a.id === form.id) ?? null} onClose={() => setForm((f) => ({ ...f, open: false }))} />
    </div>
  );
};
