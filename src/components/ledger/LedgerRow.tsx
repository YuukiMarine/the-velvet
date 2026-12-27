/**
 * LedgerRow — 流水里的一行（记账页的流水、账户详情、搜索结果共用）。
 *
 * 第 38 批 s 重画：彩色小方块 + 两行字 + 右边一列金额。金额那列永远完整；名字是用户自己写的，当正文排、长了就换行，不省略（12-27）。怎么写见 utils/ledgerRow。
 */
import { memo } from 'react';
import { useAppStore } from '@/store';
import { entryLine } from '@/utils/ledgerRow';
import type { BalanceBook } from '@/utils/ledgerMath';
import type { LedgerEntry } from '@/types';
import { LkIcon, entryIcon } from './ui/icons';
import { LkIc, cx } from './ui/parts';
import { useCopyVersion } from '@/i18n/core';

export const LedgerRow = memo(function LedgerRow({ entry: e, $, book, perspective, lead, tail, fresh, onOpen, onEdit, onDelete }: {
  entry: LedgerEntry;
  $: string;
  book?: BalanceBook;
  /** 站在哪个账户看（账户详情里） */
  perspective?: string;
  /** 第二行最前 / 最后加的话：日期、「算回 11 月」 */
  lead?: string;
  tail?: string;
  /** 刚记下的：淡淡亮几秒 */
  fresh?: boolean;
  onOpen: (e: LedgerEntry) => void;
  /** 有它才能左滑（外面要套 useRowSwipe） */
  onEdit?: (e: LedgerEntry) => void;
  onDelete?: (e: LedgerEntry) => void;
}) {
  useCopyVersion();
  const accounts = useAppStore(s => s.ledgerAccounts);
  const line = entryLine(e, { $, accounts, book, perspective, lead, tail });
  const books = e.direction === 'adjust';
  const face = (
    <button type="button" data-face data-ledger-row={e.direction} className={cx('lk-li', books ? 'book' : 'own', fresh && 'new')} onClick={() => onOpen(e)}>
      <LkIc name={entryIcon(e)} tone={line.tone} sm={books} className={cx(line.flow === 'in' && 'hot', line.flow === 'move' && 'off')} />
      <span className="mid">
        {fresh ? <span className="t1 tag"><span className="lk-cut">{line.title}</span><i className="lk-new">刚记</i></span> : <span className="t1">{line.title}</span>}
        {line.sub && <span className="t2 lk-tn">{line.sub}</span>}
      </span>
      <b className={cx('am lk-tn', line.flow === 'in' && 'in', line.flow === 'move' && 'move')}>{line.amount}</b>
    </button>
  );
  if (!onDelete) return face;
  // 滑出来的按钮和点开之后表里的是同一件事：读屏和键盘走那条路，这里不重复报
  return (
    <div className="lk-swipe" data-swipe={onEdit && !books ? 128 : 64}>
      <div className="acts" aria-hidden>
        {onEdit && !books && <button type="button" tabIndex={-1} onClick={() => onEdit(e)}><LkIcon name="pen" size={18} />改</button>}
        <button type="button" tabIndex={-1} className="del" onClick={() => onDelete(e)}><LkIcon name="trash" size={18} />删</button>
      </div>
      {face}
    </div>
  );
});
