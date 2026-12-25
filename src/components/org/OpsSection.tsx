/**
 * 作战：几个人一起做一件事。小的叫「目标」，谁都能发；大的叫「作战」，每人一份子任务，只有队长能发。
 *   蓝 —— P3R 的 REQUEST 委托表：白条标题、右边状态牌，底下 Task 一条条列；黄 —— 选中的那条深灰，人是奶油色长条；红 —— 白框黑牌的标题，人照 STATS 一行行排
 * 我那一行是亮的，直接去任务里完成；作战里没分到的写下自己那一份。结束了的收在最下面，留 30 天。
 */
import { useMemo, useState } from 'react';
import { ActionSheet } from '@/components/ActionSheet';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { cancelOpFromUi, optOutFromUi, writeMyPartFromUi } from '@/services/orgOpsSync';
import { setMemberBlocked } from '@/services/orgSync';
import { useAppStore } from '@/store';
import type { OrgPost, OrgView } from '@/types';
import { AltButton, Field, Fold } from '@/ui/dialog/parts';
import { displayCodename } from '@/utils/orgLogic';
import { OP_KIND_LABEL, ORG_OP_TASK_MAX, opEndedDay, opsForBoard, type OpProgress } from '@/utils/orgOps';
import { useSkin } from './base/Base';
import { dueText, errText, md } from './feed';
import { OpCreateSheet } from './OpCreateSheet';
import { SecHead } from './OrgHome';
import { useMinuteTick } from './useRaid';
import { ReportSheet } from './ReportSheet';
import { Team } from './Team';
import './plan.css';

const Op = ({ view, p, i, blocked, busy, onOut, onCancel, onWrite, onMore }: {
  view: OrgView; p: OpProgress; i: number; blocked: Set<string>; busy: boolean; onOut: () => void; onCancel: () => void; onWrite: (text: string) => Promise<boolean>; /** 别人发起的才有：举报、屏蔽 */ onMore?: () => void;
}) => {
  const skin = useSkin(), go = useAppStore((s) => s.setCurrentPage), attr = useAppStore((s) => s.settings.attributeNames[p.op.attr] ?? p.op.attr), [draft, setDraft] = useState<string | null>(null);
  const me = view.me.userId, mine = p.rows.find((r) => r.userId === me), by = view.members.find((m) => m.userId === p.op.initiatorId), big = p.op.kind === 'big', kind = copyText(OP_KIND_LABEL[p.op.kind]);
  const can = p.op.initiatorId === me || view.org.leaderId === me, todo = mine?.state === 'todo';
  return (
    <li className={`oj oj-${skin}`} data-kind={p.op.kind} data-hot={p.daysLeft <= 1 || undefined}>
      <header data-more={onMore && ''}>
        <b aria-hidden className="oj-no">{String(i + 1).padStart(2, '0')}</b><h3>{p.op.title}</h3><em>{dueText(p.daysLeft)}</em>
        {onMore && <button type="button" className="of-more" aria-label="更多操作" onClick={onMore}><i /></button>}
      </header>
      <p className="oj-facts"><b>{kind}</b><span>{md(p.op.deadline)} 截止</span><span>练 {attr}</span><span>{by ? copyFill('{0} 发起', displayCodename(by)) : '发起人已离开'}</span></p>
      <p className="oj-bar" style={{ '--p': p.counted ? p.done / p.counted : 0 } as React.CSSProperties}><span aria-hidden>Task</span><b>{p.done} / {p.counted} 人做完</b><i aria-hidden /></p>
      <Team
        label={copyFill('{0}的分工', kind)}
        rows={p.rows.map((r) => ({
          id: r.userId, m: r.member, name: r.userId === me ? copyFill('{0}（我）', r.codename) : r.codename, mine: r.userId === me, dim: blocked.has(r.userId), state: r.state === 'done' ? 'done' : r.state === 'todo' ? 'wait' : 'off',
          text: big && (r.state === 'done' || r.state === 'todo') ? (r.source === 'goal' ? copyText('还没写自己那一份') : r.task) : undefined, tag: r.state === 'done' ? copyText('做完了') : r.state === 'out' ? copyText('不参加') : r.state === 'gone' ? copyText('已离开') : copyText('进行中'),
          children: r.userId === me && todo && draft === null && <><button type="button" className="bg-primary vf-sm font-bold" onClick={() => go('todos')}>去任务里完成</button>{big && r.source !== 'assigned' && <AltButton className="vf-sm" onClick={() => setDraft(r.source === 'plan' ? r.task : '')}>{r.source === 'plan' ? '改写我的一份' : '写下我的一份'}</AltButton>}</>,
        }))}
      />
      {draft !== null && (
        <form className="om-form" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) void onWrite(draft.trim()).then((ok) => ok && setDraft(null)); }}>
          <Field label="我负责的那一份" hint={`${Array.from(draft).length} / ${ORG_OP_TASK_MAX}`}><input className="w-full px-3 py-2.5" placeholder="比如：整理第三章的笔记" value={draft} onChange={(e) => setDraft(Array.from(e.target.value).slice(0, ORG_OP_TASK_MAX).join(''))} /></Field>
          <div className="om-keys"><AltButton disabled={busy} onClick={() => setDraft(null)}>取消</AltButton><button type="submit" className="bg-primary font-bold" disabled={busy || !draft.trim()}>{busy ? '保存中…' : '保存'}</button></div>
        </form>
      )}
      {(todo || can) && <p className="oj-foot">{todo && <AltButton className="vf-sm" disabled={busy} onClick={onOut}>这次不参加</AltButton>}{can && <AltButton className="vf-sm" disabled={busy} onClick={onCancel}>{copyFill('取消{0}', kind)}</AltButton>}</p>}
    </li>
  );
};

export const OpsSection = ({ view, blocked, onFlash }: { view: OrgView; blocked: Set<string>; onFlash: (s: string) => void }) => {
  const skin = useSkin(), tick = useMinuteTick(), board = useMemo(() => { void tick; return view.ops ? opsForBoard(view, new Date()) : null; }, [view, tick]);
  const [create, setCreate] = useState(false), [past, setPast] = useState(false), [ask, setAsk] = useState<{ out: boolean; p: OpProgress } | null>(null), [busy, setBusy] = useState(false);
  const [menuFor, setMenuFor] = useState<OpProgress | null>(null), [reportFor, setReportFor] = useState<OrgPost | null>(null), kindOf = (p?: OpProgress) => (p ? copyText(OP_KIND_LABEL[p.op.kind]) : '');
  const run = async (work: Promise<void>, ok: string, bad: string) => {
    setBusy(true);
    try { await work; onFlash(ok); return true; } catch (e) { onFlash(errText(e, bad)); return false; } finally { setBusy(false); }
  };
  const confirm = () => {
    const a = ask; setAsk(null);
    if (a?.out) void run(optOutFromUi(view.org.id, a.p.op.id), copyText('这次不参加了，任务里那条已经收起来'), copyText('没退出成，稍后再试'));
    else if (a) void run(cancelOpFromUi(view.org.id, a.p.op.id), copyFill('{0}已取消', kindOf(a.p)), copyText('没取消成，稍后再试'));
  };
  if (!board) return <><SecHead id="ops" /><p className="og-none">{view.opsFailed ? '作战暂时拉不到，稍后点右上角刷新再试。' : '正在拉作战…'}</p></>;
  const menuOff = !!menuFor && blocked.has(menuFor.op.initiatorId);

  return (
    <>
      <SecHead id="ops" note={board.active.length ? copyFill('进行中 {0} 项', board.active.length) : copyText('现在没有进行中的目标或作战')} side={<button type="button" className="bg-primary font-bold" onClick={() => setCreate(true)}>发起</button>} />
      {board.active.length ? (
        <ul className="ojs">
          {board.active.map((p, i) => (
            <Op
              key={p.op.id} view={view} p={p} i={i} blocked={blocked} busy={busy} onOut={() => setAsk({ out: true, p })} onCancel={() => setAsk({ out: false, p })} onMore={p.op.initiatorId === view.me.userId ? undefined : () => setMenuFor(p)}
              onWrite={(text) => run(writeMyPartFromUi(view.org.id, p.op.id, text), copyText('写好了，任务里那条也跟着改了'), copyText('没存上，稍后再试'))}
            />
          ))}
        </ul>
      ) : (
        <div className="og-blank">
          <h3>一起做一件事</h3>
          <dl className="vf-kv">
            <div><dt>目标</dt><dd>一句话 + 截止日，选几个人，谁都能发。</dd></div>
            <div><dt>作战</dt><dd>一个作战目标，每人分一条子任务（可以让 AI 拆），只有队长能发。</dd></div>
            <div><dt>达成</dt><dd>发出去之后，每个人的任务里会多一条；做完一次就算，全员做完就是达成：每人 +6 SP，公告板上出一张达成卡。</dd></div>
          </dl>
        </div>
      )}
      {board.history.length > 0 && (
        <Fold title={copyFill('最近 30 天结束的 {0} 项', board.history.length)} open={past} onToggle={() => setPast((v) => !v)}>
          <ul className={`oj-old oj-${skin}`}>
            {board.history.map((p) => <li key={p.op.id} data-state={p.status}><b>{p.op.title}</b><small>{kindOf(p)} · {p.done} / {Math.max(p.counted, p.done)} 人 · {md(opEndedDay(p, view.org.tz))}</small><em>{p.status === 'achieved' ? '达成' : p.status === 'failed' ? '未达成' : '已取消'}</em></li>)}
          </ul>
        </Fold>
      )}

      <OpCreateSheet view={view} open={create} onClose={() => setCreate(false)} onDone={(text) => { setCreate(false); onFlash(text); }} />
      <ActionSheet
        isOpen={!!menuFor} onClose={() => setMenuFor(null)} title={menuFor ? `「${menuFor.op.title}」` : undefined}
        actions={menuFor ? [
          // 原话副本：那句话加分工，管理员在后台看得到
          { label: copyFill('举报这个{0}', kindOf(menuFor)), onClick: () => setReportFor({ id: menuFor.op.id, orgId: view.org.id, userId: menuFor.op.initiatorId, kind: 'moment', text: [menuFor.op.title, ...Object.values(menuFor.op.assignments)].join(' / '), snapshot: null, minutes: null, createdAt: menuFor.op.createdAt }) },
          { label: menuOff ? copyText('解除屏蔽发起人') : copyText('屏蔽发起人（只在本机生效）'), onClick: () => { setMemberBlocked(menuFor.op.initiatorId, !menuOff); onFlash(menuOff ? copyText('已解除屏蔽') : copyText('已屏蔽，不再显示 Ta 的动态')); } },
        ] : []}
      />
      <ReportSheet post={reportFor} done={copyText('已举报，会在 2 天内处理')} onClose={() => setReportFor(null)} onSay={onFlash} />
      <ConfirmDialog
        isOpen={!!ask} tone="danger" title={ask?.out ? '这次不参加？' : copyFill('取消这个{0}？', kindOf(ask?.p))} cancelText="再想想" confirmText={ask?.out ? '不参加了' : copyFill('取消{0}', kindOf(ask?.p))} onCancel={() => setAsk(null)} onConfirm={confirm}
        description={ask?.out ? '你会从这场作战的名单里退出，任务里那条会收起来。退出之后不能再回来。' : copyFill('「{0}」：所有人任务里的这一条都会收起来，已经做完的不受影响。这一步不能撤销。', ask?.p.op.title ?? '')}
      />
    </>
  );
};
