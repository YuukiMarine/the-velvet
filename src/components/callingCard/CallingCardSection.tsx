/**
 * 行动页的倒计时（宣告卡）：每张一条，行尾是还剩几天；置顶的那张盖 SET（P3R 换曲页里正在放的那首就是这样）。
 * 点一下（或长按）出菜单：置顶、编辑、归档、删除。归档的收在最下面，点开才列。
 */
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { IconMark } from '@/ui/Mark';
import { ActionSheet, type ActionSheetAction } from '@/components/ActionSheet';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ArchiveIcon, EditIcon, RestoreIcon, TrashIcon } from '@/components/icons';
import { QuestCap, QuestEmpty, QuestList, QuestRow, QuestStar } from '@/components/todo/QuestRow';
import { copyText, t, useCopyVersion } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { CallingCard } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { useNow } from '@/utils/dayTime';
import { CallingCardEditor } from './CallingCardEditor';

const at = (d?: Date | string) => new Date(d ?? 0).getTime();
/** 旧数据里纹理存的是颜色名 */
const WEAVE = { red: 'lines', blue: 'grid', gold: 'dots' } as Record<string, string>;

/** 用户给这张卡挑的纹理，淡淡铺在行底上，颜色跟着行走 */
const Weave = ({ card }: { card: CallingCard }) => {
  const kind = WEAVE[card.tone] ?? card.tone, id = `weave-${card.id}`;
  if (kind === 'plain') return null;
  return (
    <svg className="qr-skin" aria-hidden>
      <defs>
        {kind === 'lines' && <pattern id={id} patternUnits="userSpaceOnUse" width="10" height="10" patternTransform="rotate(-45)"><path d="M0 0v10" stroke="currentColor" strokeWidth="5" /></pattern>}
        {kind === 'grid' && <pattern id={id} patternUnits="userSpaceOnUse" width="14" height="14"><path d="M14 0H0v14" fill="none" stroke="currentColor" strokeWidth="1.2" /></pattern>}
        {kind === 'dots' && <pattern id={id} patternUnits="userSpaceOnUse" width="12" height="12"><circle cx="3" cy="3" r="1.700" fill="currentColor" /></pattern>}
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
};

export function CallingCardSection() {
  const { cards, progress, pin, archive, unarchive, drop } = useAppStore(useShallow((s) => ({
    cards: s.callingCards, progress: s.getCallingCardProgress, pin: s.pinCallingCard, archive: s.archiveCallingCard, unarchive: s.unarchiveCallingCard, drop: s.deleteCallingCard,
  })));
  // 进度是现算的：任务、打卡记录变了，或者过了零点，都要重算
  useAppStore((s) => s.todos); useAppStore((s) => s.todoCompletions); useNow(); useCopyVersion();
  const channel = useUiChannel();
  const [editor, setEditor] = useState<{ open: boolean; card: CallingCard | null }>({ open: false, card: null });
  const [menuId, setMenuId] = useState<string | null>(null), [doomedId, setDoomedId] = useState<string | null>(null), [openKept, setOpenKept] = useState(false);

  // F3 终端任务也存在这张表里，但有自己的入口，不在这里列
  const mine = cards.filter((c) => !c.terminal);
  const live = mine.filter((c) => !c.archived).sort((a, b) => Number(b.pinned) - Number(a.pinned) || at(b.createdAt) - at(a.createdAt));
  const kept = mine.filter((c) => c.archived).sort((a, b) => at(b.archivedAt) - at(a.archivedAt));
  const create = () => setEditor({ open: true, card: null });

  const menuCard = mine.find((c) => c.id === menuId), doomed = mine.find((c) => c.id === doomedId);
  const acts = (c: CallingCard): ActionSheetAction[] => [
    ...(c.archived ? [{ label: copyText('取消归档'), icon: <RestoreIcon />, onClick: () => void unarchive(c.id) }] : [
      { label: copyText(c.pinned ? '不再钉在首页' : '钉到首页'), icon: <QuestStar />, onClick: () => void pin(c.pinned ? null : c.id) },
      { label: copyText('编辑'), icon: <EditIcon />, onClick: () => setEditor({ open: true, card: c }) },
      { label: copyText('归档'), icon: <ArchiveIcon />, onClick: () => void archive(c.id) },
    ]),
    { label: copyText('删除'), icon: <TrashIcon />, tone: 'danger', onClick: () => setDoomedId(c.id) },
  ];

  const plain = channel === 'p3' || channel === 'neutral';
  const row = (c: CallingCard, i: number) => {
    const [, m, d] = (c.targetDate ?? '').split('-').map(Number), day = d ? `${m}/${d}` : '';
    const p = progress(c.id), days = c.targetDate ? p?.daysLeft : undefined, open = () => setMenuId(c.id);
    const tasks = p?.todosTotal ? t('goal.card.tasks', { a: p.todosDone ?? 0, b: p.todosTotal }) : '';
    const glyph = c.icon && c.icon !== '✦' ? <IconMark icon={c.icon} size={channel === 'p4' ? 24 : 18} /> : <QuestStar />, share = p?.overallProgress ?? 0;
    const base = { i, glyph, name: day || t('goal.card.name'), title: c.title, skin: <Weave card={c} />, onTap: open, onHold: open };
    if (c.archived) {
      const how = t(c.archiveReason === 'auto_todos' ? 'goal.card.won' : c.archiveReason === 'auto_date' ? 'goal.card.over' : 'goal.card.saved');
      return <QuestRow key={c.id} {...base} state={c.archiveReason === 'manual' ? 'off' : 'done'} lead={how} notes={[c.subtitle, plain && day].filter(Boolean)} />;
    }
    const tail = days === undefined
      ? p?.todosTotal ? { big: p.todosDone ?? 0, small: `/${p.todosTotal}` } : undefined
      : days > 0 ? { big: days, small: t('home.goal.days'), hot: days <= 3 } : { big: t('goal.card.today'), hot: true };
    return <QuestRow key={c.id} {...base} state={c.pinned ? 'next' : 'open'} stamp={t('home.goal.set')} tail={tail} fill={share} notes={[c.subtitle, plain && day, days === undefined ? '' : tasks, `${Math.round(share * 100)}%`].filter(Boolean)} />;
  };

  return (
    <>
      <QuestList ghost={t('goal.card.word')}>
        {live.map(row)}
        {live.length === 0
          ? <QuestEmpty text={t('goal.card.none')} action={t('goal.card.first')} onTap={create} />
          : <QuestCap key="add" plus onTap={create}>{t('goal.card.add')}</QuestCap>}
        {kept.length > 0 && <QuestCap key="kept" open={openKept} onTap={() => setOpenKept((v) => !v)}>{t('goal.card.kept', { n: kept.length })}</QuestCap>}
        {openKept && kept.map(row)}
      </QuestList>
      <ActionSheet isOpen={!!menuCard} onClose={() => setMenuId(null)} title={menuCard?.title} actions={menuCard ? acts(menuCard) : []} />
      <ConfirmDialog
        isOpen={!!doomed}
        tone="danger"
        title={`删除「${doomed?.title ?? ''}」？`}
        description={'倒计时删掉就找不回来了。\n历史里「留下记录」的那条不动。'}
        confirmText="删除"
        cancelText="取消"
        onConfirm={() => { if (doomed) void drop(doomed.id); setDoomedId(null); }}
        onCancel={() => setDoomedId(null)}
      />
      <CallingCardEditor isOpen={editor.open} initialCard={editor.card} onClose={() => setEditor((e) => ({ ...e, open: false }))} />
    </>
  );
}
