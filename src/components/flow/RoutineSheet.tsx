/** 编一份流程：叫什么、几点到几点出来、走哪几步、走完说一句什么（设置 → 排版和手势） */
import { useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { copyText } from '@/i18n/core';
import { actOpen } from '@/flow/acts';
import { stepName } from '@/flow/names';
import { STEP_ACT } from '@/flow/steps';
import { useAppStore } from '@/store';
import { FLOW_LIMITS, STEPS } from '@/themepack/contract';
import type { Routine, Step } from '@/themepack/contract';
import { DangerButton, SheetActions } from '@/ui/dialog/parts';
import { SortList, type SortItem } from './SortList';
import './flow-sheet.css';

/** 不和现有的撞 */
export const freshId = (base: string, taken: readonly string[]): string => { let n = 1; while (taken.includes(`${base}-${n}`)) n++; return `${base}-${n}`; };
const blank = (taken: readonly string[]): Routine => ({ id: freshId('mine', taken), name: '', from: '06:00', to: '11:00', steps: [{ do: 'tarot' }, { do: 'today' }] });

export const RoutineSheet = ({ routine, taken, onClose, onSave, onDrop }: { routine: Routine | 'new' | null; taken: readonly string[]; onClose: () => void; onSave: (r: Routine) => void; onDrop: (id: string) => void }) => {
  const [was, setWas] = useState<typeof routine>(null), [r, setR] = useState<Routine>(() => blank(taken)), [told, setTold] = useState('');
  if (routine !== was) { setWas(routine); if (routine) { setR(routine === 'new' ? blank(taken) : routine); setTold(''); } }
  const settings = useAppStore((s) => s.settings), set = (p: Partial<Routine>) => { setR((x) => ({ ...x, ...p })); setTold(''); };
  const on = r.steps.map((s) => s.do), all = (Object.keys(STEPS) as Step[]).filter((s) => actOpen(STEP_ACT[s], settings) || on.includes(s));
  const items = [...on, ...all.filter((s) => !on.includes(s))].map((id): SortItem => ({ id, label: stepName(id), on: on.includes(id), full: on.length >= FLOW_LIMITS.steps }));
  const save = () => {
    const name = r.name.trim();
    if (!name) { setTold(copyText('先起个名字')); return; }
    if (!r.steps.length) { setTold(copyText('至少留一步')); return; }
    if (r.from === r.to) { setTold(copyText('开始和结束不能是同一刻')); return; }
    onSave({ ...r, name, ...(r.done?.trim() ? { done: r.done.trim() } : { done: undefined }) });
  };
  return (
    <SheetModal isOpen={!!routine} onClose={onClose} title={was === 'new' ? copyText('加一份流程') : copyText('改这份流程')} footer={<SheetActions ok={copyText('存下')} onOk={save} onCancel={onClose} />}>
      <div className="fls">
        <label className="fls-f"><span>叫什么</span><input value={r.name} maxLength={FLOW_LIMITS.title} placeholder="比如：早上" onChange={(e) => set({ name: e.target.value })} data-testid="routine-name" /></label>
        <div className="fls-two">
          <label className="fls-f"><span>几点出来</span><input type="time" value={r.from} onChange={(e) => set({ from: e.target.value || r.from })} /></label>
          <label className="fls-f"><span>几点收起</span><input type="time" value={r.to} onChange={(e) => set({ to: e.target.value || r.to })} /></label>
        </div>
        {r.to < r.from && <p className="fls-tip">跨过零点，收在第二天的 {r.to}。</p>}
        <div className="fls-f"><span>走哪几步</span><SortList label="走哪几步" items={items} onChange={(ids) => set({ steps: ids.map((id) => r.steps.find((s) => s.do === id) ?? { do: id as Step }) })} /></div>
        <label className="fls-f"><span>走完说一句（可以不写）</span><input value={r.done ?? ''} maxLength={FLOW_LIMITS.text} placeholder="比如：今天开始了" onChange={(e) => set({ done: e.target.value })} /></label>
        {told && <p role="alert" className="fls-bad">{told}</p>}
        {was !== 'new' && was && <DangerButton onClick={() => onDrop(was.id)}>删掉这份流程</DangerButton>}
      </div>
    </SheetModal>
  );
};
