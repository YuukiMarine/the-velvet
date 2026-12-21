/**
 * AccountDetailSheet — 一个账户的详情（第 38 批 s 从 AccountBoard 拆出来重画）。
 *
 *   · 金额单独一行大字，不再和图标、名字挤成一团被截断；
 *   · 信用账户：额度用了几成、还能用多少，账单日 / 还款日各一格，快到的那个标橙；
 *   · 就地转账 / 还款 / 对账 / 编辑；右上「…」里是停用、合并、删除；
 *   · 流水不再重复自己的名字（人就在这个账户里），转账写「从 / 到 谁」。
 */
import { useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import { SheetModal } from '@/components/SheetModal';
import { LedgerRow } from '@/components/ledger/LedgerRow';
import { LkIcon, accountIcon } from '@/components/ledger/ui/icons';
import { LkBar, LkBtn, LkIc, cx } from '@/components/ledger/ui/parts';
import { LkPop } from '@/components/ledger/ui/Pop';
import { showLkToast } from '@/components/ledger/ui/toast';
import { accountTone, creditInfo, kindMeta, type AccountBalance } from '@/utils/ledgerAccounts';
import { nearDayName } from '@/utils/ledgerCalendar';
import { fmtMoney, fmtSigned, roundMoney } from '@/utils/ledgerFormat';
import { entryOrder, replayBalancesCached } from '@/utils/ledgerMath';
import type { LedgerEntry } from '@/types';

const RECENT_LIMIT = 30;
/** 离账单日 / 还款日还有几天算「快到了」 */
const SOON = 3;

/** 「12/21」「今天」；去年的带年份 */
const shortDay = (day: string, today: string): string => {
  const near = nearDayName(day, today);
  if (near) return near;
  const [y, m, d] = day.split('-').map(Number);
  return y === Number(today.slice(0, 4)) ? `${m}/${d}` : `${y}/${m}/${d}`;
};
const inDays = (n: number): string => (n === 0 ? '就是今天' : n === 1 ? '明天' : `${n} 天后`);

export function AccountDetailSheet({ detail: live, $, onClose, onEdit, onTransfer, onAdjust, onOpenEntry, onShowEntries }: {
  detail?: AccountBalance;
  $: string;
  onClose: () => void;
  /** 打开编辑；then = 顺手直接到合并 / 删除那一步 */
  onEdit: (id: string, then?: 'merge' | 'delete') => void;
  onTransfer: (preset: { channel?: string; toChannel?: string }) => void;
  onAdjust: (name: string) => void;
  onOpenEntry: (entry: LedgerEntry) => void;
  /** 去流水里看这个账户的全部 */
  onShowEntries: (name: string) => void;
}) {
  const { ledgerEntries, ledgerAccounts, updateLedgerAccount } = useAppStore(useShallow(s => ({
    ledgerEntries: s.ledgerEntries, ledgerAccounts: s.ledgerAccounts, updateLedgerAccount: s.updateLedgerAccount,
  })));
  const today = toLocalDateKey();
  const [menu, setMenu] = useState(false);
  // 收起动画期间外面已经把选中的账户清掉了：留着最后一次的内容，别让抽屉在收起时闪空
  const last = useRef<AccountBalance | undefined>(live);
  if (live) last.current = live;
  const detail = live ?? last.current;
  const a = detail?.account;
  const name = a?.name ?? '';
  const book = useMemo(() => replayBalancesCached(ledgerEntries, ledgerAccounts.map(x => x.name)), [ledgerEntries, ledgerAccounts]);

  const mine = useMemo(() => (!name ? [] : ledgerEntries
    .filter(e => (e.channel ?? '') === name || (e.direction === 'transfer' && (e.toChannel ?? '') === name))
    .sort((x, y) => entryOrder(y, x))), [ledgerEntries, name]);

  // 这个月进了多少、出了多少（对账的校准不算）
  const month = useMemo(() => {
    let inflow = 0; let outflow = 0;
    for (const e of mine) {
      if (e.date.slice(0, 7) !== today.slice(0, 7) || e.direction === 'adjust') continue;
      const into = e.direction === 'income' || !!e.refund || (e.direction === 'transfer' && (e.toChannel ?? '') === name);
      if (into) inflow += e.amount; else outflow += e.amount;
    }
    return { inflow: roundMoney(inflow), outflow: roundMoney(outflow) };
  }, [mine, name, today]);

  if (!detail || !a) return <SheetModal isOpen={false} onClose={onClose}>{null}</SheetModal>;

  const debt = detail.isDebt;
  const credit = debt ? creditInfo(a, detail.balance, today) : null;
  const owing = debt && detail.balance <= 0;
  const ratio = credit?.usedRatio;
  const about = [kindMeta(a.kind).label, a.archived && '已停用', a.aliases?.length ? `也叫${a.aliases.map(x => `「${x}」`).join('')}` : ''].filter(Boolean).join(' · ');

  /** 账单日 / 还款日的一格 */
  const dayCell = (label: string, day: number | undefined, left: number | undefined, mind: boolean) => day != null && (
    <div className={cx('lk-cell lk-s', mind && left != null && left <= SOON && 'soon')}>
      <span className="lk-lbl">{label}</span>
      <span className="v"><b className="lk-tn">每月 {day} 号</b>{left != null && <i className="lk-tn">{inDays(left)}</i>}</span>
    </div>
  );
  const setArchived = async (archived: boolean) => {
    setMenu(false);
    const r = await updateLedgerAccount(a.id, { archived });
    if (!r.ok) { showLkToast({ text: r.error, icon: 'alert' }); return; }
    showLkToast({
      text: archived ? `「${a.name}」停用了，记账时不再出现` : `「${a.name}」又能用了`,
      action: { label: '撤销', run: async () => { await updateLedgerAccount(a.id, { archived: !archived }); } },
    });
  };

  return (
    <>
      <SheetModal
        isOpen={!!live} onClose={onClose} title={a.name} tight
        titleSide={(
          <div className="lk flex flex-none items-center gap-2.5">
            {a.tail && <span className="lk-tn text-[15px] font-extrabold" style={{ color: 'var(--lk-sub)' }}>尾号 {a.tail}</span>}
            <button type="button" className="lk-toolbtn lk-s sq" aria-label="更多：停用、合并、删除" aria-haspopup="dialog" onClick={() => setMenu(true)}><LkIcon name="dots" size={20} /></button>
          </div>
        )}
      >
        <div className="lk lk-form space-y-3" data-testid="account-detail">
          <div className="lk-card lk-s lk-li" style={{ paddingTop: 13, paddingBottom: 13 }}>
            <LkIc name={accountIcon(a)} tone={accountTone(a.kind)} />
            <div className="mid">
              <span className="lk-lbl block">{owing ? '当前欠款' : debt ? '多还了，余额' : '余额'}</span>
              <b className="lk-num lk-balance" style={{ color: detail.balance < 0 ? 'var(--lk-bad)' : 'var(--lk-ink)' }} data-testid="account-balance">
                {owing ? `${$}${fmtMoney(-detail.balance)}` : fmtSigned(detail.balance, $)}
              </b>
              <span className="lk-fine block lk-cut">{about}</span>
            </div>
          </div>

          {credit && (ratio != null || a.billDay != null || a.dueDay != null) && (
            <div className="lk-card lk-s space-y-3">
              {ratio != null && (
                <div className="space-y-2">
                  <div className="lk-hd lk-tn text-[13px]" style={{ color: 'var(--lk-sub)' }}>
                    <span>额度 {$}{fmtMoney(a.creditLimit ?? 0)} · 用了 {Math.round(ratio * 100)}%</span>
                    <span>还能用 <b className="lk-strong">{$}{fmtMoney(Math.max(0, credit.available ?? 0))}</b></span>
                  </div>
                  <LkBar value={ratio} tone={ratio >= 0.9 ? 'bad' : ratio >= 0.7 ? 'warn' : undefined} />
                </div>
              )}
              {(a.billDay != null || a.dueDay != null) && (
                <div className="lk-duo">
                  {dayCell('账单日', a.billDay, credit.billIn, false)}
                  {dayCell('还款日', a.dueDay, credit.dueIn, credit.owed > 0)}
                </div>
              )}
            </div>
          )}

          <div className="lk-btns">
            {debt
              ? <LkBtn size="sm" tone="pri" onClick={() => onTransfer({ toChannel: a.name })}>还款</LkBtn>
              : <><LkBtn size="sm" tone="pri" onClick={() => onTransfer({ channel: a.name })}>转出</LkBtn><LkBtn size="sm" onClick={() => onTransfer({ toChannel: a.name })}>转入</LkBtn></>}
            <LkBtn size="sm" onClick={() => onAdjust(a.name)}>对账</LkBtn>
            <LkBtn size="sm" onClick={() => onEdit(a.id)}>编辑</LkBtn>
          </div>

          <div className="lk-duo">
            <div className="lk-card lk-s lk-sum"><span className="lk-lbl">{Number(today.slice(5, 7))} 月进</span><b className="lk-num" style={{ color: 'var(--lk-good)' }}>{$}{fmtMoney(month.inflow)}</b></div>
            <div className="lk-card lk-s lk-sum"><span className="lk-lbl">{Number(today.slice(5, 7))} 月出</span><b className="lk-num">{$}{fmtMoney(month.outflow)}</b></div>
          </div>

          {mine.length === 0 ? <div className="lk-empty"><span>这个账户还没有流水</span></div> : (
            <div>
              <div className="lk-hd pb-1.5">
                <b className="text-[14px]">最近的流水</b>
                <button type="button" className="lk-link" onClick={() => onShowEntries(a.name)}>全部 {mine.length} 笔<LkIcon name="right" size={15} sw={2.2} /></button>
              </div>
              <div className="lk-list lk-s"><div className="lk-rows">
                {mine.slice(0, RECENT_LIMIT).map(e => (
                  <div key={e.id}><LedgerRow entry={e} $={$} book={book} perspective={a.name} lead={shortDay(e.date, today)} onOpen={onOpenEntry} /></div>
                ))}
              </div></div>
            </div>
          )}
        </div>
      </SheetModal>

      <LkPop open={menu && !!live} onClose={() => setMenu(false)} title={a.name} testId="account-menu">
        <div className="space-y-2">
          <button type="button" className="lk-linkrow lk-s" onClick={() => void setArchived(!a.archived)}>
            <LkIcon name={a.archived ? 'okc' : 'pause'} size={19} />
            <span className="min-w-0 flex-1 py-2">{a.archived ? '重新启用' : '停用'}<span className="lk-fine block font-medium">{a.archived ? '记账时又能选到它' : '记账时不再出现；流水和余额都留着'}</span></span>
          </button>
          {ledgerAccounts.length > 1 && (
            <button type="button" className="lk-linkrow lk-s" onClick={() => { setMenu(false); onEdit(a.id, 'merge'); }}>
              <LkIcon name="merge" size={19} />
              <span className="min-w-0 flex-1 py-2">并进另一个账户<span className="lk-fine block font-medium">两个其实是同一张卡；{mine.length > 0 ? `${mine.length} 笔流水一起过去` : '名下没有流水'}</span></span>
            </button>
          )}
          <button type="button" className="lk-link dng" onClick={() => { setMenu(false); onEdit(a.id, 'delete'); }}><LkIcon name="trash" size={17} />删除这个账户</button>
        </div>
      </LkPop>
    </>
  );
}
