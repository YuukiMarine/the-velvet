/**
 * 首页「今日任务」下面那张小卡（第 38 批 kk）：手机记到了什么，问一句要不要记。最多三行，记完一行折起来，后面的补上。
 *
 * 点右边的字 = 记下 / 勾掉，停几秒能撤回；点左边 = 先去改一改再记；点叉 = 不记，也不再问。
 * 没开、没读到、都处理过了，就整张不出现。
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { useAppStore } from '@/store';
import { P3R, slantClip } from '@/components/p3r/kit';
import { P5Panel, P5R } from '@/components/p5r/kit';
import { LkBtn, cx } from '@/components/ledger/ui/parts';
import { LkIcon } from '@/components/ledger/ui/icons';
import { showLkToast } from '@/components/ledger/ui/toast';
import { tight, type HealthHint } from '@/utils/health';
import { cut } from '@/utils/widgetAgenda';
import { acceptHint, pointsOf, skipHint, undoHint, unskipHint, useHealth, useHealthHints, type HintDone } from '@/utils/healthRun';
import { editHint } from '@/utils/healthDraft';
import { takeOutside } from '@/utils/outside';
import { HealthIcon } from './HealthIcon';
import './health.css';
import { usePageShown } from '@/ui/pageLive';
const MAX_ROWS = 3;
/** 记完停多久再折起来：来得及看一眼、来得及撤回 */
const DONE_MS = 6000;
/** 读数旧到这个份上，回到首页就再读一遍 */
const FRESH_MS = 60_000;

/** 正在记的、刚记完还能撤回的：读数那边已经不算「没处理」了，这里替它留着位置 */
interface Kept { hint: HealthHint; done?: HintDone }

/** 和上面「今日任务」那块隔多远 */
const GAP = { p3: 16, p4: 12, p5: 20, neutral: 12 } as const;

export function HealthHints() {
  const hints = useHealthHints(), anim = useBoldness(), gap = GAP[useUiChannel()];
  const [kept, setKept] = useState<Record<string, Kept>>({});
  const order = useRef<string[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  usePageShown(() => {
    const { on, readAt } = useHealth.getState();
    if (on && Date.now() - readAt > FRESH_MS) void takeOutside();
  });
  useEffect(() => { const all = timers.current; return () => all.forEach(clearTimeout); }, []);

  const rows = useMemo(() => {
    const fresh = new Map(hints.map(h => [h.id, h])), ids = order.current.filter(id => fresh.has(id) || kept[id]);
    hints.forEach((h, i) => { // 新来的插到它前一条后面，已经在眼前的不挪
      if (!ids.includes(h.id)) ids.splice(i ? ids.indexOf(hints[i - 1].id) + 1 : 0, 0, h.id);
    });
    order.current = ids;
    return ids.slice(0, MAX_ROWS).map(id => ({ hint: kept[id]?.hint ?? fresh.get(id)!, busy: !!kept[id] && !kept[id].done, done: kept[id]?.done }));
  }, [hints, kept]);

  const keep = (k: Kept) => setKept(all => ({ ...all, [k.hint.id]: k }));
  const drop = (id: string) => setKept(({ [id]: _gone, ...rest }) => rest);
  const failed = () => showLkToast({ text: '没成，再点一次试试', icon: 'alert' });

  const accept = async (hint: HealthHint) => {
    keep({ hint });
    try {
      const done = await acceptHint(hint);
      if (!done) return drop(hint.id);
      keep({ hint, done });
      timers.current.set(hint.id, setTimeout(() => drop(hint.id), DONE_MS));
    } catch (e) { console.warn('[velvet] 没记上', e); drop(hint.id); failed(); }
  };
  const undo = async (hint: HealthHint, done: HintDone) => {
    clearTimeout(timers.current.get(hint.id));
    keep({ hint });
    try { await undoHint(done); } catch (e) { console.warn('[velvet] 没撤回成', e); failed(); }
    drop(hint.id);
  };
  const skip = (hint: HealthHint) => {
    skipHint(hint);
    showLkToast({ text: '这条不记了', action: { label: '撤回', run: () => unskipHint(hint) } });
  };

  const fold = anim ? { duration: 0.26, ease: [0.22, 1, 0.36, 1] as const } : { duration: 0 };
  return (
    <AnimatePresence initial={false}>
      {rows.length > 0 && (
        <Fold key="card" gap={gap} transition={fold}>
          <Paper>
            <AnimatePresence initial={false}>
              {rows.map(({ hint, busy, done }) => (
                <motion.div key={hint.id} className="hh-fold" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={fold}>
                  <Line hint={hint} busy={busy} done={done} anim={anim} onAct={() => (done ? undo(hint, done) : accept(hint))} onSkip={() => skip(hint)} />
                </motion.div>
              ))}
            </AnimatePresence>
          </Paper>
        </Fold>
      )}
    </AnimatePresence>
  );
}

/** 任务名太长就收一收：这一行最多折成两行 */
const short = (s: string): string => (Array.from(s).length > 12 ? `${cut(s, 11)}…` : s);

function Line({ hint, busy, done, anim, onAct, onSkip }: { hint: HealthHint; busy: boolean; done?: HintDone; anim: boolean; onAct: () => void; onSkip: () => void }) {
  const names = useAppStore(s => s.settings.attributeNames);
  // 给了几点按记下来的那条说：塔罗、技能会多加
  const got = useAppStore(s => (done ? s.activities.find(a => a.id === done.activityId)?.pointsAwarded : undefined));
  const [a, n, b] = hint.head;
  const pop = anim ? { initial: { opacity: 0, y: 5 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.2 } } : {};
  return (
    <div className={cx('hh-row', done && 'done')} data-testid="health-hint" data-hint={hint.id}>
      <motion.span key={done ? 'ok' : 'ask'} className="hh-ic lk-s" aria-hidden {...(anim && done ? { initial: { scale: 0.7 }, animate: { scale: 1 }, transition: { type: 'spring', stiffness: 520, damping: 22 } } : {})}>
        {done ? <LkIcon name="check" size={23} sw={3} /> : <HealthIcon kind={hint.kind} />}
      </motion.span>
      {done ? (
        <motion.span key="said" className="hh-tx" role="status" {...pop}>
          <b>{done.ticked ? '勾掉了' : '记下了'}</b>
          <i>{tight(done.ticked ? `「${short(hint.todo!.title)}」` : `${a} ${n} ${b}`)}{got && <>，<em>{tight(pointsOf(got, names))}</em></>}</i>
        </motion.span>
      ) : (
        <button type="button" className="hh-tx" onClick={() => editHint(hint)} aria-label={`${a} ${n} ${b}，改一改再记`}>
          <b>{a}<u>{n}</u>{b}</b>
          <i>{tight(hint.note)}{hint.note && '，'}{hint.todo ? `正好是「${short(hint.todo.title)}」` : <em>{tight(pointsOf(hint.points, names))}</em>}</i>
        </button>
      )}
      <LkBtn size="xs" tone={done ? 'sec' : 'pri'} aria-busy={busy} onClick={() => { if (!busy) onAct(); }}>{done ? '撤回' : hint.todo ? '勾掉' : '记下'}</LkBtn>
      {!done && <button type="button" className="hh-x" aria-label="这条不记" disabled={busy} onClick={onSkip}><LkIcon name="x" size={15} sw={2.4} /></button>}
    </div>
  );
}

/** 整张卡展开 / 收起。动着的时候裁掉多出来的，停下来放开：红、黄的卡有露在外面的硬影子。回到首页时它本来就在，没有动画、也就没有「放完了」，所以按时间算 */
function Fold({ gap, transition, children }: { gap: number; transition: { duration: number }; children: ReactNode }) {
  const [still, setStill] = useState(false), ms = transition.duration * 1000 + 60;
  useEffect(() => { const t = setTimeout(() => setStill(true), ms); return () => clearTimeout(t); }, [ms]);
  return (
    <motion.section
      aria-label="手机记到的" className="hh-card" style={{ overflow: still ? 'visible' : 'hidden' }}
      initial={{ height: 0, opacity: 0, marginTop: 0 }} animate={{ height: 'auto', opacity: 1, marginTop: gap }} exit={{ height: 0, opacity: 0, marginTop: 0, overflow: 'hidden' }}
      transition={transition}
    >
      {children}
    </motion.section>
  );
}

/** 每张皮自己的那张纸 */
function Paper({ children }: { children: ReactNode }) {
  const skin = useUiChannel(), rows = <div className="lk hh" data-testid="health-hints">{children}</div>;
  if (skin === 'p5') return <P5Panel seed={167} jag={7} frame={4} keyline={0} shadow={{ x: 4, y: 5, color: P5R.red }} bodyClassName="px-4 py-0.5">{rows}</P5Panel>;
  const [cls, style]: [string, CSSProperties?] = skin === 'p3' ? ['', { clipPath: slantClip(12), background: P3R.panel, padding: '1px 20px 1px 24px' }]
    : skin === 'p4' ? ['rounded-[20px] bg-[var(--ui-paper)] px-4 py-0.5', { boxShadow: '0 3px 0 rgba(19,19,19,0.12)' }]
      : ['rounded-2xl border border-gray-100 bg-white px-4 py-0.5 shadow-sm dark:border-gray-800 dark:bg-gray-900'];
  return <div className={cls} style={style}>{rows}</div>;
}
