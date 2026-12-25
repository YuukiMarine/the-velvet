/**
 * 愿望：「行动 · 任务」页里「今日任务 ⇄ 愿望」的另一面。愿望不进今日任务，它是远处的灯，不是今天要打的卡。
 * 上面一颗入口是给别人写鼓励（有机会、或有在审的稿子时才出现），下面一条一个愿望：点开看还差多远，长按或点「⋯」是能做的事。
 */
import { useEffect, useMemo, useState } from 'react';
import { ActionSheet } from '@/components/ActionSheet';
import type { ActionSheetAction } from '@/components/ActionSheet';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ArchiveIcon, EditIcon, MoreIcon, ShoutIcon, StarIcon, TrashIcon } from '@/components/icons';
import { DanmakuCompose } from '@/components/danmaku/DanmakuCompose';
import { QuestAct, QuestEmpty, QuestEntries, QuestEntry, QuestList, QuestRow, QuestStar } from '@/components/todo/QuestRow';
import { copyText, t } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { pendingDanmakuCount } from '@/services/danmakuWatch';
import { useAppStore } from '@/store';
import type { Wish } from '@/types';
import { WishFulfillDialog } from './WishFulfillDialog';
import { WishPanel } from './WishPanel';

export const WishBoard = ({ onAdd }: { onAdd: () => void }) => {
  const wishes = useAppStore((s) => s.wishes), cheers = useAppStore((s) => s.settings.terminalDanmakuTokens ?? 0), ringOf = useAppStore((s) => s.getWishRing);
  const setWishStatus = useAppStore((s) => s.setWishStatus), deleteWish = useAppStore((s) => s.deleteWish);
  const [menuId, setMenuId] = useState<string | null>(null), [panelId, setPanelId] = useState<string | null>(null), [won, setWon] = useState<Wish | null>(null), [dropId, setDropId] = useState<string | null>(null), [writing, setWriting] = useState(false);
  // 在审的条数记在本机、不进 store：投完稿关窗时重算一次就够
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const waiting = useMemo(() => pendingDanmakuCount(), [writing]);
  const list = wishes.filter((w) => w.status === 'active' && !w.parentId), menu = list.find((w) => w.id === menuId), drop = list.find((w) => w.id === dropId);
  const actions: ActionSheetAction[] = menu ? [
    { label: copyText('拆子任务'), icon: <EditIcon />, onClick: () => setPanelId(menu.id) },
    { label: copyText('愿望已实现'), icon: <StarIcon />, onClick: () => setWon(menu) },
    { label: copyText('收起'), icon: <ArchiveIcon />, onClick: () => void setWishStatus(menu.id, 'archived') },
    { label: copyText('删除'), icon: <TrashIcon />, tone: 'danger', onClick: () => setDropId(menu.id) },
  ] : [];
  return (
    <>
      {(cheers > 0 || waiting > 0) && <QuestEntries><QuestEntry wide icon={<ShoutIcon />} label={cheers > 0 ? t('wish.cheer', { n: cheers }) : t('wish.cheer.wait', { n: waiting })} onTap={() => setWriting(true)} /></QuestEntries>}
      <QuestList ghost={t('wish.word')} slots={3}>
        {list.length === 0 && <QuestEmpty text={t('wish.none')} action={t('wish.none.add')} onTap={onAdd} />}
        {list.map((w, i) => {
          const r = ringOf(w.id);
          return (
            <QuestRow key={w.id} i={i} name={t('quest.wish')} glyph={<QuestStar />} title={w.title} tail={r.evaluated ? { big: r.pct, small: '%' } : { big: '?' }} fill={r.evaluated ? r.pct / 100 : 0}
              notes={[r.times > 0 ? t('wish.times', { n: r.times }) : '', r.total > 0 ? t('wish.steps', { done: r.done, n: r.total }) : r.times > 0 ? '' : t('wish.idle')].filter(Boolean)}
              side={<QuestAct label={copyFill('「{0}」的操作', w.title)} onClick={() => setMenuId(w.id)}><MoreIcon /></QuestAct>} onTap={() => setPanelId(w.id)} onHold={() => setMenuId(w.id)} />
          );
        })}
      </QuestList>
      <ActionSheet isOpen={!!menu} onClose={() => setMenuId(null)} title={menu?.title} actions={actions} />
      <ConfirmDialog isOpen={!!drop} tone="danger" title="删除这个愿望？" description={drop ? `「${drop.title}」和它的子任务会永久删除。挂在它上面的记录还在，只是不再算进它。` : undefined} confirmText="删除"
        onConfirm={() => { if (drop) void deleteWish(drop.id); setDropId(null); }} onCancel={() => setDropId(null)} />
      <WishFulfillDialog wish={won} onClose={() => setWon(null)} />
      <WishPanel wishId={panelId} onClose={() => setPanelId(null)} />
      <DanmakuCompose isOpen={writing} onClose={() => setWriting(false)} />
    </>
  );
};

/** 「今日任务 ⇄ 愿望」的开关。只在这次停留里有效：离开任务页再回来一律是今日任务（记住的话，用户会以为今日任务没了） */
export const useWishPane = () => {
  const wishes = useAppStore((s) => s.wishes), page = useAppStore((s) => s.currentPage), [isWishPane, setPane] = useState(false);
  // 行动页切子页时任务页不一定卸载，也要回到今日任务
  useEffect(() => { if (page !== 'todos') setPane(false); }, [page]);
  return { isWishPane, togglePane: () => setPane((v) => !v), paneLabel: copyText(isWishPane ? '愿望（点击切回今日任务）' : '今日任务（点击切到愿望）'), activeWishCount: wishes.filter((w) => w.status === 'active' && !w.parentId).length };
};
