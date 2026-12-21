/**
 * AccountOrderPop — 「调整顺序」（第 38 批 s）：按住右边的把手拖。
 *
 * 以前是账户详情里两颗没有说明的 ↑ ↓，点了看不见发生了什么。现在整列一起看着排；
 * 分类型排（账户页就是按类型分的组），只有一个账户的类型不列。键盘：焦点在把手上时按上下键。
 */
import { useEffect, useState } from 'react';
import { Reorder, useDragControls } from 'motion/react';
import { useAppStore } from '@/store';
import { LkIcon, accountIcon } from '@/components/ledger/ui/icons';
import { LkIc } from '@/components/ledger/ui/parts';
import { LkPop } from '@/components/ledger/ui/Pop';
import { triggerLightHaptic } from '@/utils/feedback';
import { ACCOUNT_KINDS, accountTone, kindMeta, orderedAccounts } from '@/utils/ledgerAccounts';
import type { LedgerAccount } from '@/types';

function Item({ a, onStep, onDrop }: { a: LedgerAccount; onStep: (dir: -1 | 1) => void; onDrop: () => void }) {
  const drag = useDragControls();
  return (
    <Reorder.Item value={a.id} dragListener={false} dragControls={drag} onDragEnd={onDrop} className="lk-card lk-s lk-li lk-order" data-order-row={a.name}>
      <LkIc name={accountIcon(a)} tone={accountTone(a.kind)} sm />
      <span className="mid"><span className="t1">{a.name}{a.tail && <small className="lk-tn">{a.tail}</small>}</span></span>
      <button
        type="button" className="grab" aria-label={`拖动「${a.name}」；也可以按上下键移动`}
        onPointerDown={e => { triggerLightHaptic(); drag.start(e); }}
        onKeyDown={e => {
          const dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
          if (dir) { e.preventDefault(); onStep(dir); }
        }}
      >
        <LkIcon name="grip" size={20} />
      </button>
    </Reorder.Item>
  );
}

export function AccountOrderPop({ open, onClose }: { open: boolean; onClose: () => void }) {
  const accounts = useAppStore(s => s.ledgerAccounts);
  const reorder = useAppStore(s => s.reorderLedgerAccounts);
  // 整列的顺序（id）；停用的不列出来，但排的时候位置要留着
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => { if (open) setIds(orderedAccounts(accounts).map(a => a.id)); }, [open, accounts]);

  const byId = new Map(accounts.map(a => [a.id, a]));
  const shown = ids.map(id => byId.get(id)).filter((a): a is LedgerAccount => !!a && !a.archived);
  const save = (next: string[]) => { void reorder(next); };
  /** 只动这一类：把新顺序依次填回这一类原来占着的那几个位置 */
  const place = (kindIds: string[], all: string[]) => {
    const set = new Set(kindIds);
    let i = 0;
    return all.map(id => (set.has(id) ? kindIds[i++] : id));
  };
  const step = (group: string[], id: string, dir: -1 | 1) => {
    const i = group.indexOf(id);
    if (i + dir < 0 || i + dir >= group.length) return;
    const next = [...group];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    const all = place(next, ids);
    setIds(all);
    save(all);
  };

  return (
    <LkPop open={open} onClose={onClose} title="调整顺序" testId="account-order">
      <p className="lk-fine mb-2">按住右边的把手上下拖。这里管账户页的先后；记账时选账户，最近用过的自动排最前。</p>
      <div className="space-y-3.5">
        {ACCOUNT_KINDS.map(k => {
          const group = shown.filter(a => a.kind === k);
          if (group.length < 2) return null; // 只有一个的没什么好排
          const groupIds = group.map(a => a.id);
          return (
            <div key={k}>
              <div className="lk-dayhead"><b>{kindMeta(k).label}</b></div>
              <Reorder.Group axis="y" values={groupIds} onReorder={next => setIds(all => place(next, all))} className="space-y-2">
                {group.map(a => <Item key={a.id} a={a} onStep={dir => step(groupIds, a.id, dir)} onDrop={() => save(ids)} />)}
              </Reorder.Group>
            </div>
          );
        })}
      </div>
    </LkPop>
  );
}
