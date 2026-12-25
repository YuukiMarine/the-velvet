/**
 * 一件大事：做到第几步、一步一步打勾（每步发点数）、撤回、增删、AI 接着拆；全做完了还没收官的，底下是「收官」。
 * 首页的大事卡和「行动」页的都点到这里来。
 */
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CrossIcon, HourglassIcon } from '@/components/icons';
import { SheetModal } from '@/components/SheetModal';
import { QuestAct, QuestEmpty, QuestList, QuestRow } from '@/components/todo/QuestRow';
import { TrialLiveTag } from '@/components/trial/TrialStrip';
import { copyText, t } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { useAppStore, toLocalDateKey } from '@/store';
import type { TodoStep } from '@/types';
import { AddLine, AltButton, Field, FormTold, Meter, MiniTag, SheetActions } from '@/ui/dialog/parts';
import type { Told } from '@/ui/dialog/parts';
import { triggerSuccessFeedback } from '@/utils/feedback';
import { fmtMinutes, todoTarget } from '@/utils/trial';
import { trialsOnDeal } from '@/utils/trialReport';
import { openTrialWith, useTrialFocusing } from '@/utils/trialRun';
import { BigDealStepCutIn } from './BigDealStepCutIn';
import type { BigDealStepCutInPayload } from './BigDealStepCutIn';

/** 软时限：只提示，不惩罚 */
const dueOf = (deadline?: string): { text: string; hot: boolean } | null => {
  if (!deadline) return null;
  const days = Math.round((new Date(`${deadline}T00:00:00`).getTime() - new Date(`${toLocalDateKey()}T00:00:00`).getTime()) / 86400000);
  return days > 0 ? { text: `截止还剩 ${days} 天`, hot: days <= 2 } : days === 0 ? { text: '今天截止', hot: true } : { text: `已过截止 ${-days} 天 · 完成都算数`, hot: false };
};

export const BigDealPanel = ({ todoId, onClose }: { /** null = 关着 */ todoId: string | null; onClose: () => void }) => {
  // 面板在首页常驻挂着，逐个字段订阅，免得每次写库都跟着重画
  const found = useAppStore((s) => (todoId ? s.todos.find((x) => x.id === todoId) : undefined)), names = useAppStore((s) => s.settings.attributeNames), trialOn = useAppStore((s) => s.settings.trialEnabled !== false);
  const [cut, setCut] = useState<BigDealStepCutInPayload | null>(null), [asking, setAsking] = useState(false), [rebuilding, setRebuilding] = useState(false), [busy, setBusy] = useState(false), [aiBusy, setAiBusy] = useState(false), [closing, setClosing] = useState(false), [told, setTold] = useState<Told | null>(null);
  // 关上以后还要放完退场，内容先留着
  const [todo, setTodo] = useState(found);
  if (found && found !== todo) { if (found.id !== todo?.id) setTold(null); setTodo(found); }
  const focusing = useTrialFocusing(), activities = useAppStore((s) => (todoId && trialOn ? s.activities : null)), trials = useMemo(() => (todoId && activities ? trialsOnDeal(activities, todoId) : null), [todoId, activities]);
  const S = useAppStore.getState, steps = todo?.steps ?? [], done = steps.filter((s) => s.done).length, next = steps.find((s) => !s.done), cleared = !!todo?.clearedActivityId, ready = steps.length > 0 && !next && !cleared, due = dueOf(todo?.deadline);

  const toggle = async (s: TodoStep) => {
    if (!todo || busy || cleared || (!s.done && !todo.isActive)) return;
    setBusy(true);
    try {
      if (s.done) { await S().undoTodoStep(todo.id, s.id); return; }
      const r = await S().completeTodoStep(todo.id, s.id);
      // 末步的收官演出由全局那张接手；中间的步子补一张短卡，说整件事推到哪了
      if (r && !r.collapsed) { const all = S().todos.find((x) => x.id === todo.id)?.steps ?? []; setCut({ dealTitle: todo.title, stepTitle: s.title, done: all.filter((x) => x.done).length, total: all.length }); }
    } finally { setBusy(false); }
  };
  const split = async () => {
    if (!todo || aiBusy) return;
    setAiBusy(true); setTold(null);
    try {
      const list = await S().decomposeBigDealAI(todo.id);
      for (const x of list) await S().addTodoStep(todo.id, x, { source: 'ai' });
      setTold(list.length ? { kind: 'ok', text: copyFill('AI 又拆了 {0} 条，不合适的删掉就行', list.length) } : { kind: 'info', text: 'AI 这次没拆出新的，手写一条也行' });
    } catch (e) { setTold({ kind: 'bad', text: e instanceof Error ? e.message : 'AI 没接通，手写一条也行' }); } finally { setAiBusy(false); }
  };
  const collapse = async () => { if (!todo || closing) return; setClosing(true); try { await S().collapseBigDeal(todo.id); } finally { setClosing(false); } };
  const rebuild = async () => { if (!todo || rebuilding) return; setRebuilding(true); try { await S().rebuildBigDeal(todo.id); triggerSuccessFeedback(); setAsking(false); onClose(); } finally { setRebuilding(false); } };

  return (
    <SheetModal isOpen={!!found} onClose={onClose} busy={closing} title={todo?.title ?? ''} footer={ready ? <SheetActions ok={closing ? '结算中…' : `收官 · 领取奖励（SP +${Math.min(20, steps.length * 3)}）`} onOk={() => void collapse()} busy={closing} /> : undefined}>
      {todo && (
        <div className="space-y-5">
          <Meter big={done} small={`/${steps.length}`} ratio={steps.length ? done / steps.length : 0} tags={<><MiniTag>BIG DEAL</MiniTag>{cleared && <MiniTag>已收官</MiniTag>}{due && !cleared && <MiniTag hot={due.hot}>{copyText(due.text)}</MiniTag>}</>}>
            <p>{names[todo.attribute]} · 每步 +{todo.points}</p>
            {trials && trials.sessions > 0 && <small data-testid="deal-trials">试炼过 {trials.sessions} 场，共 {fmtMinutes(trials.minutes)}</small>}
            {todo.currentState && <small>{todo.currentState}</small>}
          </Meter>
          <QuestList ghost={t('step.word')} ratio={steps.length ? done / steps.length : undefined}>
            {steps.length === 0 && <QuestEmpty text={t('step.none')} action={t('step.none.add')} />}
            {steps.map((s, i) => {
              const attr = s.attribute ?? todo.attribute, tried = trials?.steps.get(s.id), open = !s.done && !cleared;
              return (
                <QuestRow key={s.id} i={i} full check attr={attr} name={names[attr] ?? attr} points={todo.points} title={s.title} state={s.done ? 'done' : s === next ? 'next' : 'open'} tags={<TrialLiveTag todoId={todo.id} stepId={s.id} />}
                  notes={[s.source === 'ai' ? t('step.ai') : '', tried ? t('quest.tried', { n: tried }) : ''].filter(Boolean)} onTap={cleared || (!s.done && !todo.isActive) ? undefined : () => void toggle(s)}
                  side={open && (
                    <>
                      {trialOn && !focusing && todo.isActive && <QuestAct label={copyFill('对着「{0}」开一场试炼', s.title)} testId="step-trial" onClick={() => { onClose(); openTrialWith(todoTarget(todo, s)); }}><HourglassIcon /></QuestAct>}
                      <QuestAct label={copyText('删除子步')} onClick={() => void S().removeTodoStep(todo.id, s.id)}><CrossIcon /></QuestAct>
                    </>
                  )} />
              );
            })}
          </QuestList>
          {cleared ? <AltButton className="w-full" onClick={() => setAsking(true)}>重建这件大事</AltButton> : (
            <Field label="追加子步" group>
              <div className="space-y-3">
                <AddLine label="追加子步" placeholder="追加一个够得着的小步…" ok="添加" onAdd={(x) => void S().addTodoStep(todo.id, x)} />
                <AltButton className="vf-sm" onClick={() => void split()} disabled={aiBusy}>{aiBusy ? '正在续拆…' : 'AI 续拆下一组'}</AltButton>
              </div>
            </Field>
          )}
          <FormTold told={told} />
        </div>
      )}
      <ConfirmDialog isOpen={asking} title="重建这件大事？" description="会新立一条同名同步骤的大事，子步全部重置为未完成；当前这条原样归档，已领的奖励和历史记录都不受影响。" confirmText={rebuilding ? '重建中…' : '确认重建'} onConfirm={() => void rebuild()} onCancel={() => setAsking(false)} />
      <BigDealStepCutIn payload={cut} onClose={() => setCut(null)} />
    </SheetModal>
  );
};
