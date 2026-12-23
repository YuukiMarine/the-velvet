/**
 * toast — 记账顶上那条小提示（第 38 批 s）：「已添加「建行储蓄卡」　撤销」。
 *
 * 加错账户 / 滑错删除是常事，做完给几秒反悔，比每次先弹一个确认框顺手。
 * 一次只有一条，后来的顶掉前面的。谁挂了 <LkToastHost/> 谁显示；几处同时挂着时只有最先挂的那个画。
 * 一处都没挂的时候（开屏动画还在放）先攒着，等挂上了才开始倒数（第 38 批 ii）——不然画面还没出来它就过期了。
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { zClass } from '@/utils/zIndex';
import { LkIcon, type LkIconName } from './icons';
import './ledger-ui.css';

export interface LkToast {
  text: string;
  icon?: LkIconName;
  action?: { label: string; run: () => unknown };
  /** 停多久（毫秒） */
  ms?: number;
}
interface Live extends LkToast { id: number }

let live: Live | null = null;
let seq = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const hosts: symbol[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());

export function hideLkToast(id?: number): void {
  if (!live || (id != null && live.id !== id)) return;
  if (timer) clearTimeout(timer);
  timer = null; live = null; emit();
}
export function showLkToast(t: LkToast): number {
  if (timer) clearTimeout(timer);
  timer = null;
  const id = ++seq;
  live = { ...t, id };
  countDown();
  emit();
  return id;
}
/** 有地方显示了才开始数 */
function countDown(): void {
  if (!live || timer || !hosts.length) return;
  const { id, ms, action } = live;
  timer = setTimeout(() => hideLkToast(id), ms ?? (action ? 5000 : 2600));
}

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export function LkToastHost() {
  const t = useSyncExternalStore(subscribe, () => live);
  const first = useSyncExternalStore(subscribe, () => hosts[0]);
  const [me] = useState(() => Symbol('lk-toast-host'));
  useEffect(() => {
    hosts.push(me); countDown(); emit();
    return () => { hosts.splice(hosts.indexOf(me), 1); emit(); };
  }, [me]);
  return createPortal(
    <AnimatePresence>
      {t && first === me && (
        <motion.div
          key={t.id} className={`lk lk-toastwrap ${zClass.toast}`} role="status"
          initial={{ y: -28, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -18, opacity: 0 }} transition={{ duration: 0.2 }}
        >
          <div className="lk-toast lk-s" data-testid="ledger-toast">
            <LkIcon name={t.icon ?? 'check'} size={18} sw={2.2} />
            <span className="min-w-0">{t.text}</span>
            {t.action && <button type="button" className="act" onClick={() => { const run = t.action!.run; hideLkToast(t.id); void run(); }}>{t.action.label}</button>}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
