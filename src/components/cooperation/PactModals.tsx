/**
 * 一起进步（v2.7.0.6）的两个弹层：发起约定 / 回应邀请。
 *
 * 发起：选「每日打卡 / 一次性目标」×「共同目标 / 不同目标」，写任务，选天数或截止日，
 *       再选自己这条待办加到哪个属性、几点（本机偏好，不上服务器）。
 * 回应：看清对方的约定；不同目标时写自己要做的事；选属性和点数；接受或婉拒。
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useAppStore, toLocalDateKey } from '@/store';
import { proposePact, answerPact, DEFAULT_PACT_PREFS, type PactPrefs } from '@/services/pactSync';
import { PACT_TITLE_MAX } from '@/services/coopPacts';
import { PACT_DAYS_OPTIONS, addDays, partnerNameOf } from '@/utils/pactLogic';
import { Z } from '@/utils/zIndex';
import type { AttributeId, CoopPact, PactKind, PactMode } from '@/types';
import { SheetModal } from '@/components/SheetModal';
import { Stepper } from '@/components/Stepper';
import { Chips, Field, FormError, SheetActions } from '@/ui/dialog/parts';

const ATTRS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

const md = (k: string) => { const d = new Date(`${k}T12:00:00`); return `${d.getMonth() + 1}月${d.getDate()}日`; };

/** 一份约定的一句话说明（邀请 / 面板 / 通知共用） */
export function describePactTerms(p: { kind: PactKind; mode: PactMode; days: number; deadline?: string }): string {
  const when = p.kind === 'daily' ? (p.days ? `每天打卡 · ${p.days} 天` : '每天打卡 · 不设期限') : `一次性目标 · ${p.deadline ? `${md(p.deadline)}前` : '无截止日'}`;
  return `${when} · ${p.mode === 'same' ? '共同目标' : '各做各的'}`;
}

/**
 * 放在弹窗内容里的隐形记号：把所在那层抬到同伴详情（z-150）和通知（z-180）上面。
 * 那两个还是自己铺的高层，标准弹窗（z-50 / 60）从它们里面点开会被整张盖住；等它们也换成 SheetModal，这个就能删。
 */
export const OverDetail = () => {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const layer = ref.current?.closest<HTMLElement>('.vs, .vd');
    if (layer) layer.style.zIndex = String(Z.system + (layer.matches('.vd') ? 60 : 50));
  }, []);
  return <i ref={ref} hidden />;
};

/** 只有一句话的那几屏：送出了、没成、已经处理过 */
export const Notice = ({ icon, title, children }: { icon: ReactNode; title?: ReactNode; children?: ReactNode }) => (
  <div role="status" className="py-8 text-center">
    <div aria-hidden className="text-5xl leading-none" style={{ color: 'var(--fr-on)' }}>{icon}</div>
    {title && <p className="mt-4 text-base font-black text-gray-900 dark:text-white">{title}</p>}
    {children && <p className={`text-sm leading-relaxed opacity-80 [text-wrap:balance] ${title ? 'mt-1' : 'mt-4'}`}>{children}</p>}
  </div>
);

/** 标题条只放得下几个字：带名字的那句话和说明写在正文最前面。小字继承抽屉的字色再淡一档，不写灰阶：夜间的灰是给藏青页面调的，压在青绿抽屉上看不清 */
export const Lead = ({ title, children }: { title: ReactNode; children?: ReactNode }) => (
  <div>
    <p className="text-base font-black leading-snug text-gray-900 dark:text-white">{title}</p>
    {children && <p className="mt-1 text-xs leading-relaxed opacity-80">{children}</p>}
  </div>
);

/** 「一起进步」三张弹窗共用的壳（详情那张是 PactPanel.PactPanelModal） */
export function PactShell({ open, onClose, title, subtitle, children, footer, busy }: {
  open: boolean; onClose: () => void; eyebrow?: string; title: string; subtitle?: string; children: ReactNode; footer?: ReactNode; busy?: boolean;
}) {
  return (
    <SheetModal isOpen={open} onClose={onClose} title="一起进步" position={footer ? 'bottom' : 'center'} footer={footer} busy={busy}>
      <div className="space-y-4">
        <OverDetail />
        {title && <Lead title={title}>{subtitle}</Lead>}
        {children}
      </div>
    </SheetModal>
  );
}

/** 自己这条待办加到哪些属性：最多两个，各自几点（第二个落成待办的副奖励） */
function PrefsPicker({ value, onChange }: { value: PactPrefs; onChange: (v: PactPrefs) => void }) {
  const names = useAppStore(s => s.settings.attributeNames);
  const picked: Array<{ attribute: AttributeId; points: number }> = [
    { attribute: value.attribute, points: value.points },
    ...(value.extra ? [value.extra] : []),
  ];
  const emit = (list: typeof picked) => onChange({
    attribute: list[0].attribute,
    points: list[0].points,
    ...(list[1] ? { extra: list[1] } : {}),
  });
  const toggle = (a: AttributeId) => {
    const idx = picked.findIndex(x => x.attribute === a);
    if (idx >= 0) {
      if (picked.length > 1) emit(picked.filter((_, i) => i !== idx)); // 至少留一个
      return;
    }
    // 已经选了两个：换掉后选的那个
    emit(picked.length >= 2 ? [picked[0], { attribute: a, points: picked[1].points }] : [...picked, { attribute: a, points: 1 }]);
  };
  const setPoints = (i: number, n: number) =>
    emit(picked.map((x, j) => (j === i ? { ...x, points: Math.max(1, Math.min(5, n)) } : x)));
  return (
    <Field label="完成时加到（最多两项）" group>
      <Chips items={ATTRS.map(a => ({ value: a, label: names[a] }))} value={picked.map(x => x.attribute)} onPick={toggle} label="完成时加到" />
      {picked.map((x, i) => (
        <div key={x.attribute} className="mt-2.5 flex items-center justify-between gap-3">
          <span className="min-w-0 truncate text-sm font-bold text-gray-700 dark:text-gray-200">{names[x.attribute]} 每次加点</span>
          <Stepper value={x.points} onChange={n => setPoints(i, n)} min={1} max={5} aria-label={`${names[x.attribute]}每次加几点`} />
        </div>
      ))}
    </Field>
  );
}

// ── 发起 ─────────────────────────────────────────────────────────────────────

export function PactProposeModal({ open, onClose, partnerId, partnerName, isConfidant }: {
  open: boolean; onClose: () => void; partnerId: string; partnerName: string; isConfidant: boolean;
}) {
  const today = toLocalDateKey();
  const [kind, setKind] = useState<PactKind>('daily');
  const [mode, setMode] = useState<PactMode>('same');
  const [title, setTitle] = useState('');
  const [days, setDays] = useState<number>(7);
  const [deadline, setDeadline] = useState(addDays(today, 7));
  const [message, setMessage] = useState('');
  const [prefs, setPrefs] = useState<PactPrefs>(DEFAULT_PACT_PREFS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!open) return;
    setKind('daily'); setMode('same'); setTitle(''); setDays(7); setDeadline(addDays(toLocalDateKey(), 7));
    setMessage(''); setPrefs(DEFAULT_PACT_PREFS); setBusy(false); setError(''); setSent(false);
  }, [open]);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await proposePact({ toId: partnerId, kind, mode, title, days: kind === 'daily' ? days : 0, deadline: kind === 'once' ? deadline : undefined, message }, prefs);
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败');
    } finally {
      setBusy(false);
    }
  };

  const canSend = title.trim().length > 0 && (kind === 'daily' || deadline >= today);

  return (
    <PactShell
      open={open}
      onClose={onClose}
      busy={busy}
      title={sent ? '' : `和 ${partnerName} 一起进步`}
      subtitle={isConfidant
        ? '约好一件事各自去做。同一天两人都完成，你们的亲密度 +1；连续同步满 7 天再 +2。'
        : '约好一件事各自去做，互相看得到进度，没完成可以催一下。（普通好友不涨亲密度）'}
      footer={sent
        ? <SheetActions ok="好的" onOk={onClose} />
        : <SheetActions ok={busy ? '发送中…' : '发出邀请'} onOk={() => void submit()} cancel="再想想" onCancel={onClose} busy={busy} disabled={!canSend} />}
    >
      {sent ? (
        <Notice icon="✦" title="邀请已送出">
          {partnerName} 接受后，这件事会出现在你们各自的今日任务里。<br />3 天没回应会自动过期。
        </Notice>
      ) : (
        <>
          <Field label="怎么约" group>
            <Chips big cols={2} label="怎么约" value={kind} onPick={setKind} items={[
              { value: 'daily', label: <><b>每日打卡</b><small>每天各做一次</small></> },
              { value: 'once', label: <><b>一次性目标</b><small>截止日前各完成一次</small></> },
            ]} />
          </Field>
          <Field label="目标" hint={mode === 'different' ? `${partnerName} 接受时写 Ta 自己的那份` : undefined} group>
            <Chips big cols={2} label="目标" value={mode} onPick={setMode} items={[
              { value: 'same', label: <><b>共同目标</b><small>两人做同一件事</small></> },
              { value: 'different', label: <><b>不同目标</b><small>各做各的</small></> },
            ]} />
          </Field>
          <Field label={mode === 'same' ? '一起做的事' : '你这边要做的事'}>
            <input
              className="w-full px-3 py-2"
              value={title}
              maxLength={PACT_TITLE_MAX}
              onChange={e => setTitle(e.target.value)}
              placeholder={kind === 'daily' ? (mode === 'same' ? '比如：背 50 个单词' : '比如：晨跑 3 公里') : (mode === 'same' ? '比如：读完一本书' : '比如：把简历改完')}
            />
          </Field>
          {kind === 'daily' ? (
            <Field label="约多久" group>
              <Chips cols={PACT_DAYS_OPTIONS.length} label="约多久" value={days} onPick={setDays} items={PACT_DAYS_OPTIONS.map(d => ({ value: d as number, label: d ? `${d} 天` : '不设期限' }))} />
            </Field>
          ) : (
            <Field label="截止日">
              <input type="date" className="w-full px-3 py-2" value={deadline} min={today} onChange={e => setDeadline(e.target.value)} />
            </Field>
          )}
          <PrefsPicker value={prefs} onChange={setPrefs} />
          <Field label={`对 ${partnerName} 说一句（可选）`}>
            <input className="w-full px-3 py-2" value={message} maxLength={120} onChange={e => setMessage(e.target.value)} placeholder="比如：这次一起坚持下来" />
          </Field>
          <FormError>{error}</FormError>
        </>
      )}
    </PactShell>
  );
}

// ── 回应 ─────────────────────────────────────────────────────────────────────

export function PactAcceptModal({ open, onClose, pact }: { open: boolean; onClose: () => void; pact: CoopPact | null }) {
  const [titleTo, setTitleTo] = useState('');
  const [prefs, setPrefs] = useState<PactPrefs>(DEFAULT_PACT_PREFS);
  const [busy, setBusy] = useState<'' | 'accept' | 'decline'>('');
  const [error, setError] = useState('');
  const [done, setDone] = useState<'' | 'accepted' | 'declined'>('');

  useEffect(() => {
    if (!open) return;
    setTitleTo(''); setPrefs(DEFAULT_PACT_PREFS); setBusy(''); setError(''); setDone('');
  }, [open, pact?.id]);

  // 关上时 pact 会被清空，壳得一直挂着才放得出退场（退场时的内容由 AnimatePresence 留着）
  if (!pact) return <PactShell open={false} onClose={onClose} title="">{null}</PactShell>;
  const name = partnerNameOf(pact);
  const expired = pact.status !== 'pending';

  const answer = async (accept: boolean) => {
    if (busy) return;
    setBusy(accept ? 'accept' : 'decline');
    setError('');
    try {
      await answerPact(pact.id, accept, { titleTo, prefs });
      setDone(accept ? 'accepted' : 'declined');
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy('');
    }
  };

  return (
    <PactShell
      open={open}
      onClose={onClose}
      busy={!!busy}
      title={done ? '' : `${name} 想和你一起进步`}
      subtitle={describePactTerms(pact)}
      footer={done || expired
        ? <SheetActions ok="好的" onOk={onClose} />
        : <SheetActions
            ok={busy === 'accept' ? '处理中…' : '接受'} onOk={() => void answer(true)}
            cancel={busy === 'decline' ? '…' : '婉拒'} onCancel={() => void answer(false)}
            busy={!!busy} disabled={pact.mode === 'different' && !titleTo.trim()}
          />}
    >
      {done ? (
        <Notice icon={done === 'accepted' ? '✦' : '·'} title={done === 'accepted' ? '约好了' : '已婉拒'}>
          {done === 'accepted' ? '这件事已经放进你的今日任务，完成就算打卡。' : `${name} 会收到你的回应。`}
        </Notice>
      ) : expired ? (
        <p className="py-6 text-center text-sm opacity-80">这份邀请已经不能回应了（已处理或过期）。</p>
      ) : (
        <>
          <div className="vf-group">
            <div className="text-xs font-bold opacity-80">{pact.mode === 'same' ? '一起做的事' : `${name} 要做的事`}</div>
            <div className="mt-1 text-base font-black text-gray-900 dark:text-white">「{pact.titleFrom}」</div>
            {pact.message && <div className="mt-2 text-sm opacity-80">「{pact.message}」</div>}
          </div>
          {pact.mode === 'different' && (
            <Field label="你这边要做的事">
              <input className="w-full px-3 py-2" value={titleTo} maxLength={PACT_TITLE_MAX} onChange={e => setTitleTo(e.target.value)} placeholder="比如：每天读 20 页书" />
            </Field>
          )}
          <PrefsPicker value={prefs} onChange={setPrefs} />
          <FormError>{error}</FormError>
        </>
      )}
    </PactShell>
  );
}
