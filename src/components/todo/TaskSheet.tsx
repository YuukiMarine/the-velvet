/**
 * 添加 / 编辑任务。先写要做什么，再选怎么算完成（单次、计数、大事），再定奖励；不常用的收在「更多设置」里。
 * 跟着「一起进步」约定或组织作战走的任务，标题、日期、重置都由那边定，这里只能改属性、点数和重要。
 */
import { useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { SheetModal } from '@/components/SheetModal';
import { Stepper } from '@/components/Stepper';
import { Toggle } from '@/components/Toggle';
import { copyTable, copyText } from '@/i18n/core';
import { toLocalDateKey, useAppStore } from '@/store';
import type { AttributeId, Todo } from '@/types';
import { AltButton, CheckRow, Chips, Field, Fold, FormError, Lines, SheetActions, WhenInput } from '@/ui/dialog/parts';
import { STEP_GOAL, commas } from '@/utils/health';
import { useHealth } from '@/utils/healthRun';
import { minimalStep } from '@/utils/minimalStep';
import { maybeAutoCalendar } from '@/utils/nativeCalendar';
import type { ScheduleIntakeItem } from '@/utils/visionIntake';
import { ScheduleSheet, ScheduleShot } from './ScheduleImport';

type Mode = 'single' | 'count' | 'big';
interface Step { id?: string; title: string; attribute?: AttributeId; done?: boolean; doneAt?: string; source: 'manual' | 'ai' }
interface Form {
  title: string; mode: Mode; attribute: AttributeId; points: number; extras: { attribute: AttributeId; points: number }[]; target: number; long: boolean;
  /** 数步数：走到多少步。0 = 数次数 */
  goal: number; /** 切到「数步数」之前的「每日重置」：切回来时照旧 */ dailyBefore: boolean;
  daily: boolean; weekdays: number[]; active: boolean; important: boolean; startDate: string; /** 截止日；每日重置的任务没有 */ deadline: string; /** 'HH:MM'，有截止日才有 */ time: string;
  /** 大事：现在到哪一步了 */ now: string; steps: Step[];
}
const EMPTY: Form = { title: '', mode: 'single', attribute: 'knowledge', points: 2, extras: [], target: 1, long: false, goal: 0, dailyBefore: false, daily: false, weekdays: [], active: true, important: false, startDate: '', deadline: '', time: '', now: '', steps: [] };
const formOf = (x: Todo): Form => ({
  title: x.title, mode: x.isBigDeal ? 'big' : x.frequency === 'count' || x.stepGoal ? 'count' : 'single', attribute: x.attribute, points: x.points, extras: [...(x.extraBoosts ?? [])], target: x.targetCount || 1, long: !!x.isLongTerm, goal: x.stepGoal ?? 0, dailyBefore: false,
  daily: !!x.repeatDaily, weekdays: x.weekdays ?? [], active: x.isActive, important: !!x.important, startDate: x.startDate ?? '', deadline: x.deadline ?? '', time: x.deadlineTime ?? '', now: x.currentState ?? '', steps: (x.steps ?? []).map((s) => ({ ...s })),
});
const clamp = (n: number) => Math.max(1, Math.min(5, n));

/** 存进去的样子。link = 跟着约定 / 作战走的那条，这几项原样保留 */
const payloadOf = (f: Form, link: Todo | undefined) => {
  const big = f.mode === 'big', times = f.mode === 'count' && !f.goal, dated = (big || !f.daily) && !!f.deadline, extras = f.extras.map((b) => ({ attribute: b.attribute, points: clamp(b.points) }));
  return {
    title: link ? link.title : f.title.trim(), attribute: f.attribute, points: clamp(f.points), extraBoosts: extras.length ? extras : undefined, important: f.important,
    // 数步数的存成「单次」：勾、撤销、同步、小组件都走做一次的老路，老版本看到的也是一条普通任务
    frequency: times ? 'count' as const : 'single' as const, targetCount: times ? Math.max(1, f.target) : undefined, stepGoal: (f.mode === 'count' && f.goal) || undefined, isLongTerm: times && f.long,
    repeatDaily: !big && (link ? !!link.repeatDaily : f.daily), weekdays: big ? [] : link ? link.weekdays ?? [] : [...f.weekdays].sort(), isActive: link ? link.isActive : f.active, startDate: link ? link.startDate : f.startDate || undefined,
    deadline: link ? link.deadline : dated ? f.deadline : undefined, deadlineTime: link ? link.deadlineTime : dated && f.time ? f.time : undefined,
    // 大事：做过的小步带着编号和完成时间原样存回去，新写的补一个编号
    isBigDeal: big || undefined, currentState: big ? f.now.trim() || undefined : undefined,
    steps: big ? f.steps.map((s) => ({ ...s, title: s.title.trim() })).filter((s) => s.title).map((s) => ({ id: s.id ?? uuidv4(), title: s.title, attribute: s.attribute, done: s.done, doneAt: s.doneAt, source: s.source })) : undefined,
  };
};

const WEEK = copyTable(['日', '一', '二', '三', '四', '五', '六']);
const MODES = copyTable([
  { value: 'single', name: '单次', hint: '做完即归档', d: 'M2 10.500 7.500 16 18 4.500' },
  { value: 'count', name: '计数', hint: '重复 N 次', d: 'M10 10C8 6.500 6.500 5 4.700 5a4 5 0 0 0 0 10C6.500 15 8 13.500 10 10s3.500-5 5.300-5a4 5 0 0 1 0 10c-1.800 0-3.300-1.500-5.300-5Z' },
  { value: 'big', name: 'BIG DEAL', hint: '大事拆小步', d: 'M6 3.500h8l4 5L10 17.500 2 8.500ZM2 8.500h16M7.500 8.500 10 17.500l2.500-9' },
] as const);

export const TaskSheet = ({ open, todoId, onClose }: { open: boolean; /** 编辑哪一条；null = 新建 */ todoId: string | null; onClose: () => void }) => {
  const settings = useAppStore((s) => s.settings), todo = useAppStore((s) => (todoId ? s.todos.find((x) => x.id === todoId) : undefined)), names = settings.attributeNames, ids = Object.keys(names) as AttributeId[];
  const [f, setF] = useState<Form>(EMPTY), [more, setMore] = useState(false), [saving, setSaving] = useState(false), [was, setWas] = useState(false), [found, setFound] = useState<ScheduleIntakeItem[] | null>(null);
  const [thinking, setThinking] = useState(false), [aiError, setAiError] = useState('');
  // 每次打开重新填；关上以后还要放完退场，所以不在关的时候清
  if (open !== was) {
    setWas(open);
    if (open) {
      const x = todo ? formOf(todo) : EMPTY;
      setF(x); setAiError('');
      setMore(!!(x.important || x.daily || x.weekdays.length || !x.active || x.startDate || (x.deadline && x.mode !== 'big')));
    }
  }
  const set = (x: Partial<Form>) => setF((v) => ({ ...v, ...x })), link = todo && (todo.pact || todo.orgOp) ? todo : undefined, big = f.mode === 'big', today = toLocalDateKey();
  /** 截止日和每日重置二选一 */
  const setDeadline = (deadline: string) => setF((v) => ({ ...v, deadline, time: deadline ? v.time : '', daily: deadline ? false : v.daily }));
  // 数步数：这台手机数得了、又开着「步数和运动」，才让选；步数多半是每天都要走的，选上就顺手勾上「每日重置」
  const canCountSteps = useHealth((s) => s.on && !!s.device);
  const countBy = (what: 'times' | 'steps') => setF((v) => ((what === 'steps') === v.goal > 0 ? v : what === 'steps'
    ? { ...v, goal: useHealth.getState().goal, long: false, dailyBefore: v.daily, daily: v.daily || !v.deadline }
    : { ...v, goal: 0, daily: v.dailyBefore }));
  const when = <WhenInput id="todo-deadline" label="截止日" date={f.deadline} onDate={setDeadline} time={f.time} onTime={(time) => set({ time })} min={f.startDate > today ? f.startDate : today} />;

  const save = async () => {
    if (!f.title.trim() || saving) return;
    setSaving(true);
    try {
      const next = payloadOf(f, link), { addTodo, updateTodo } = useAppStore.getState();
      if (todo) await updateTodo(todo.id, next); else await addTodo(next);
      onClose();
      // 设置开着就顺手拉起系统日历（截止日、时刻是新的或变了才拉）
      void maybeAutoCalendar(next, todo ? { title: todo.title, deadline: todo.deadline, deadlineTime: todo.deadlineTime } : null);
    } finally { setSaving(false); }
  };

  /** 「帮我拆」：借愿望那套拆法；没接通就先放一条离线的 */
  const split = async () => {
    const title = f.title.trim();
    if (!title || thinking) return;
    setThinking(true); setAiError('');
    try {
      const parent = { id: 'draft', title, kind: f.deadline ? 'pressure' as const : 'long_term' as const, currentState: f.now.trim() || undefined, status: 'active' as const, source: 'manual' as const, createdAt: new Date() };
      const kids = f.steps.filter((s) => s.title.trim()).map((s, i) => ({ id: s.id ?? `draft-${i}`, parentId: 'draft', title: s.title.trim(), status: s.done ? 'done' as const : 'active' as const, source: s.source, createdAt: new Date() }));
      const list = await useAppStore.getState().decomposeWishAI(parent, kids);
      if (list.length) setF((v) => ({ ...v, steps: [...v.steps, ...list.map((x) => ({ title: x, source: 'ai' as const }))] })); else setAiError('这次没拆出来。换个说法，或者自己写一条');
    } catch {
      setF((v) => ({ ...v, steps: [...v.steps, { title: minimalStep(title), source: 'manual' }] }));
      setAiError('AI 没接通，先放了一条现成的，可以改也可以删');
    } finally { setThinking(false); }
  };

  return (
    <>
      <SheetModal isOpen={open} onClose={onClose} busy={saving} title={todoId ? '编辑任务' : '添加任务'} footer={<SheetActions ok={todoId ? '保存' : '添加'} onOk={() => void save()} onCancel={onClose} disabled={!f.title.trim()} busy={saving} />}>
        <div className="space-y-5">
          {!todoId && <ScheduleShot onItems={(items) => { onClose(); setFound(items); }} />}
          <Field label={big ? '想搞定的大事' : '要做什么'} hint={link && (link.orgOp
            ? `这条待办是「${link.orgOp.orgName}」${copyText(link.orgOp.kind === 'big' ? '一场作战' : '一个目标')}里你的那一份：标题、截止日由它决定，这里只能改属性、分值和「重要」。不想参加了，到组织的作战区里点「这次不参加」。`
            : `这条待办跟着和 ${link.pact?.partnerName ?? 'Ta'} 的「一起进步」约定走：标题、每日重置、截止日和执行日期都由约定决定，这里只能改属性、分值和「重要」。要停下，到羁绊页结束这个约定。`)}>
            <input type="text" value={f.title} readOnly={!!link} aria-readonly={!!link} onChange={(e) => { if (!link) set({ title: e.target.value }); }} placeholder={big ? '想搞定的一件大事…' : '今日要完成什么？'} className="w-full px-3.5 py-3 text-[16px] font-semibold" />
          </Field>
          <Field label="怎么算完成" hint={todoId ? '编辑中不可切换模式' : undefined} group>
            <Chips big cols={3} label="任务类型" value={f.mode} onPick={(mode) => set({ mode })} items={MODES.map((m) => ({
              value: m.value, disabled: !!todoId && f.mode !== m.value,
              label: <><svg viewBox="0 0 20 20" className="h-[19px] w-[19px]" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinejoin="round" aria-hidden><path d={m.d} /></svg><b>{copyText(m.name)}</b><small>{copyText(m.hint)}</small></>,
            }))} />
          </Field>

          {f.mode === 'count' && (
            <div className="space-y-3">
              {canCountSteps && !todoId && <Chips cols={2} label="数什么" value={f.goal ? 'steps' : 'times'} onPick={countBy} items={[{ value: 'times', label: '数次数' }, { value: 'steps', label: '数步数' }]} />}
              {f.goal ? (
                <Field label="走到多少步" hint="走够了自己勾上，不用你点" group row><Stepper value={f.goal} min={STEP_GOAL.min} max={STEP_GOAL.max} step={STEP_GOAL.step} format={commas} aria-label="走到多少步" onChange={(goal) => set({ goal })} /></Field>
              ) : (
                <>
                  <Field label="目标次数" group row><Stepper value={f.target} min={1} max={99} aria-label="目标次数" onChange={(target) => set({ target })} /></Field>
                  <CheckRow checked={f.long} onChange={(long) => setF((v) => ({ ...v, long, daily: long ? false : v.daily }))} title="长期任务" hint="进度一直留着，做完为止" />
                </>
              )}
            </div>
          )}
          {big && (
            <>
              <Field label="现在到哪一步了？" hint="一句话（可选，AI 拆解会参考）"><input type="text" value={f.now} onChange={(e) => set({ now: e.target.value })} className="w-full px-3 py-2" /></Field>
              <Field label="截止日（可选）" group>{when}</Field>
              <Field label="拆成小步" hint={`每完成一子步得主属性 +${f.points}；全部完成触发收官奖励（SP + 触及属性各 +1）`} group>
                <div className="space-y-3">
                  {f.steps.length > 0 && (
                    <Lines name={copyText('子步')} placeholder="这一步做什么…" items={f.steps.map((s, i) => ({ key: s.id ?? `new-${i}`, text: s.title, done: s.done, mark: s.source === 'ai' ? 'AI' : undefined }))}
                      onText={(i, title) => setF((v) => ({ ...v, steps: v.steps.map((s, k) => (k === i ? { ...s, title } : s)) }))} onRemove={(i) => setF((v) => ({ ...v, steps: v.steps.filter((_, k) => k !== i) }))} />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <AltButton className="vf-sm" onClick={() => setF((v) => ({ ...v, steps: [...v.steps, { title: '', source: 'manual' }] }))}>手写一步</AltButton>
                    <AltButton className="vf-sm" onClick={() => void split()} disabled={thinking || !f.title.trim()}>{thinking ? '正在拆…' : 'AI 帮我拆'}</AltButton>
                  </div>
                </div>
              </Field>
              <FormError>{aiError}</FormError>
            </>
          )}

          <Field label="奖励 · 主属性" group>
            <div className="space-y-3">
              <Chips cols={5} label="主属性" value={f.attribute} onPick={(attribute) => setF((v) => ({ ...v, attribute, extras: v.extras.filter((b) => b.attribute !== attribute) }))} items={ids.map((k) => ({ value: k, label: names[k] }))} />
              <Field label={`${names[f.attribute]}加几点`} group row><Stepper value={f.points} min={1} max={5} aria-label="主属性点数" onChange={(points) => set({ points })} /></Field>
            </div>
          </Field>
          <Field label="副奖励（可选，最多 2 条）" group>
            <div className="space-y-3">
              <Chips cols={4} label="副奖励" value={f.extras.map((b) => b.attribute)} items={ids.filter((k) => k !== f.attribute).map((k) => ({ value: k, label: names[k], disabled: f.extras.length >= 2 && !f.extras.some((b) => b.attribute === k) }))}
                onPick={(k) => setF((v) => ({ ...v, extras: v.extras.some((b) => b.attribute === k) ? v.extras.filter((b) => b.attribute !== k) : [...v.extras, { attribute: k, points: 1 }] }))} />
              {f.extras.map((b) => (
                <Field key={b.attribute} label={`${names[b.attribute]}加几点`} group row><Stepper value={b.points} min={1} max={5} aria-label={`${names[b.attribute]}点数`} onChange={(points) => setF((v) => ({ ...v, extras: v.extras.map((x) => (x.attribute === b.attribute ? { ...x, points } : x)) }))} /></Field>
              ))}
            </div>
          </Field>

          <Fold title="更多设置" open={more} onToggle={() => setMore((v) => !v)}>
            <div className="space-y-5">
              <div className="space-y-2">
                <CheckRow checked={f.important} onChange={(important) => set({ important })} title="标记为重要" hint="在首页置顶" />
                {!big && !link && <CheckRow checked={f.daily} onChange={(daily) => setF((v) => ({ ...v, daily, long: daily ? false : v.long, deadline: daily ? '' : v.deadline, time: daily ? '' : v.time }))} title="每日重置" hint="每天从头开始，进度也清零" />}
              </div>
              {!big && !link && <Field label="截止日 DDL（可选）" hint="列表里会显示「剩 N 天」，不弹通知。和「每日重置」只能选一个" group>{when}</Field>}
              {!big && !link && <Field label="每周几执行（可选）" group><Chips cols={7} label="每周几执行" value={f.weekdays} onPick={(d) => setF((v) => ({ ...v, weekdays: v.weekdays.includes(d) ? v.weekdays.filter((x) => x !== d) : [...v.weekdays, d] }))} items={WEEK.map((w, value) => ({ value, label: copyText(w) }))} /></Field>}
              {!link && <Field label="指定启用日期（可选）" hint="到这天才出现在今日任务里" group><WhenInput label="指定启用日期" date={f.startDate} onDate={(startDate) => set({ startDate })} min={today} /></Field>}
              {!link && <Field label="启用" group row><Toggle checked={f.active} onChange={(active) => set({ active })} aria-label="是否启用" /></Field>}
            </div>
          </Fold>
        </div>
      </SheetModal>
      <ScheduleSheet items={found} onClose={() => setFound(null)} />
    </>
  );
};
