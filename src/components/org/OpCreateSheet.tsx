/**
 * 发起目标 / 作战（PRD §13.1 / §13.3；small = 目标，谁都能发；big = 作战，只有队长）。
 *   · 一句话（≤20 字，过屏蔽词）、截止日（组织时区的今天到 30 天后，带几个快捷档）、练哪个属性（参与者那条待办的默认属性）；
 *   · 参与者：默认全员，至少 2 人；
 *   · 作战多一栏「分工」：每人一行，空着 = Ta 自己写；「AI 拆解」一键填，没配 AI 时说清楚去哪儿配。
 * 还差什么写在底下那颗键上面，键先灰着。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { SheetModal } from '@/components/SheetModal';
import { copyText, t } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { createOpFromUi } from '@/services/orgOpsSync';
import { useAppStore } from '@/store';
import type { AttributeId, OrgOpKind, OrgView } from '@/types';
import { AltButton, Chips, Field, FormError, SheetActions, WhenInput } from '@/ui/dialog/parts';
import { displayCodename, shiftDayKey } from '@/utils/orgLogic';
import { OP_KIND_LABEL, ORG_OP_MIN_PEOPLE, ORG_OP_TASK_MAX, ORG_OP_TITLE_MAX, checkOpDraft, normalizeOpDraft, opDeadlineRange, type OpDraft } from '@/utils/orgOps';
import { hasOpsAI, splitOperationAI } from '@/utils/orgOpsAI';
import { Face, useSkin } from './base/Base';
import { errText } from './feed';
import './sheets.css';

const ATTRS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];
const clip = (v: string, n: number) => Array.from(v.replace(/\n/g, ' ')).slice(0, n).join('');

export function OpCreateSheet({ view, open, onClose, onDone }: { view: OrgView; open: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const skin = useSkin(), settings = useAppStore((s) => s.settings), leader = view.org.leaderId === view.me.userId;
  const range = useMemo(() => opDeadlineRange(view.org.tz), [view.org.tz, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const [kind, setKind] = useState<OrgOpKind>('small'), [title, setTitle] = useState(''), [deadline, setDeadline] = useState(range.min), [attr, setAttr] = useState<AttributeId>('knowledge');
  const [people, setPeople] = useState<string[]>([]), [tasks, setTasks] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false), [aiBusy, setAiBusy] = useState(false), [error, setError] = useState('');
  const ai = useRef<AbortController | null>(null);

  // 每次打开都是新的一张：默认全员、截止一周后
  useEffect(() => {
    if (!open) { ai.current?.abort(); return; }
    setKind('small'); setTitle(''); setDeadline(shiftDayKey(range.min, 7)); setAttr('knowledge'); setPeople(view.members.map((m) => m.userId)); setTasks({}); setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const draft: OpDraft = { kind, attr, title, deadline, participants: people, assignments: tasks }, problem = checkOpDraft(normalizeOpDraft(draft, view.members), view);
  const chosen = view.members.filter((m) => people.includes(m.userId)), big = kind === 'big', aiOk = hasOpsAI(settings), said = !!title.trim();
  const daysLeft = Math.round((Date.parse(`${deadline}T00:00:00Z`) - Date.parse(`${range.min}T00:00:00Z`)) / 86400000);
  const toggle = (id: string) => setPeople((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const split = async () => {
    if (aiBusy || !said || chosen.length < ORG_OP_MIN_PEOPLE) return;
    setAiBusy(true); setError('');
    const ac = new AbortController(); ai.current = ac;
    try {
      const out = await splitOperationAI(settings, { goal: title.trim(), daysLeft, deadline, people: chosen }, ac.signal);
      if (!ac.signal.aborted) setTasks((cur) => ({ ...cur, ...out }));
    } catch (e) { if (!ac.signal.aborted) setError(errText(e, copyText('AI 拆解没成功，稍后再试，或者自己写'))); }
    setAiBusy(false);
  };
  const submit = async () => {
    if (busy || problem) return;
    setBusy(true); setError('');
    try {
      const op = await createOpFromUi(view.org.id, draft);
      onDone(op.participants.includes(view.me.userId) ? copyText('发出去了：你的任务里也多了一条') : copyText('发出去了'));
    } catch (e) { setError(errText(e, copyText('没发出去，稍后再试'))); }
    setBusy(false);
  };

  return (
    <SheetModal
      isOpen={open} onClose={() => { if (!busy) onClose(); }} title={big ? '发起作战' : '发起目标'} busy={busy} ghost={t('org.word.ops')} maxHeightClass="max-h-[92dvh]"
      footer={<>{problem && said && <p className="os-why" role="status">{copyText(problem)}</p>}<SheetActions ok={busy ? '发出中…' : '发起'} onOk={() => void submit()} onCancel={onClose} busy={busy} disabled={!!problem} /></>}
    >
      <div className={`og-dlg og-${skin} space-y-5`} data-op-create>
        <Field group label="类型">
          <Chips big cols={2} label="类型" value={kind} onPick={setKind} items={[
            { value: 'small', label: <><b>{copyText(OP_KIND_LABEL.small)}</b><small>一句话，大家做同一件事</small></> },
            { value: 'big', disabled: !leader, label: <><b>{copyText(OP_KIND_LABEL.big)}</b><small>{leader ? '一个作战目标，每人分一份' : '只有队长能发'}</small></> },
          ]} />
        </Field>
        <Field label={big ? '作战目标' : '这次一起做什么'} hint={`${Array.from(title).length} / ${ORG_OP_TITLE_MAX}`}>
          <input className="w-full px-3 py-2.5" value={title} onChange={(e) => setTitle(clip(e.target.value, ORG_OP_TITLE_MAX))} placeholder={big ? '比如：一起做完期末复习' : '比如：这周每人跑一次 5 公里'} />
        </Field>
        <Field group label="截止日" hint={daysLeft <= 0 ? '今天截止' : `${daysLeft} 天后`}>
          <Chips label="截止日" className="mb-2.5" value={daysLeft} onPick={(n) => setDeadline(shiftDayKey(range.min, n))}
            items={[{ value: 0, label: '今天' }, { value: 3, label: '3 天' }, { value: 7, label: '一周' }, { value: 14, label: '两周' }, { value: 30, label: '30 天' }]} />
          <WhenInput label="截止日" date={deadline} min={range.min} max={range.max} onDate={(v) => setDeadline(v || range.min)} />
        </Field>
        <Field group label="这次练哪个属性" hint="每个人任务里那一条默认加这个属性（+3），自己可以改。">
          <Chips cols={5} label="这次练哪个属性" className="os-attrs" value={attr} onPick={setAttr} items={ATTRS.map((a) => ({ value: a, label: <><P5AttrGlyph id={a} size={20} color="currentColor" /><span>{settings.attributeNames[a] ?? a}</span></> }))} />
        </Field>
        <Field group label={`参与者 · ${chosen.length} / ${view.members.length}`} hint={`至少 ${ORG_OP_MIN_PEOPLE} 人；你自己可以不参加。发出去之后名单就定了。`}>
          <Chips cols={2} label="参与者" className="os-people" value={people} onPick={toggle}
            items={view.members.map((m) => ({ value: m.userId, aria: displayCodename(m), label: <><Face m={m} /><span>{displayCodename(m)}{m.userId === view.me.userId && '（我）'}</span></> }))} />
        </Field>
        {big && (
          <Field group label="分工（可以空着）" hint="空着的人会在作战里「写下我的一份」；没写之前，Ta 的任务就是作战目标本身。">
            <div className="os-ai">
              <AltButton className="vf-sm" onClick={() => void split()} disabled={!aiOk || aiBusy || !said || chosen.length < ORG_OP_MIN_PEOPLE}>{aiBusy ? '拆解中…' : 'AI 拆解分工'}</AltButton>
              <small>{!aiOk ? '要先在「设置 → AI 服务」里填好 API Key' : said ? '按作战目标和每个人的代表牌、面具拆，拆完还能改' : '先写作战目标'}</small>
            </div>
            <ul className="os-tasks">
              {chosen.map((m) => (
                <li key={m.id}><Face m={m} /><b>{displayCodename(m)}</b>
                  <input className="w-full px-3 py-2" value={tasks[m.userId] ?? ''} onChange={(e) => setTasks((cur) => ({ ...cur, [m.userId]: clip(e.target.value, ORG_OP_TASK_MAX) }))} placeholder="空着 = Ta 自己写" aria-label={copyFill('{0} 的子任务', displayCodename(m))} />
                </li>
              ))}
            </ul>
          </Field>
        )}
        <FormError>{error}</FormError>
      </div>
    </SheetModal>
  );
}
