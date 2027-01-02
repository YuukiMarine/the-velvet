/** 拼一张小卡片：上面是它现在的样子，下面一行行加、一行行改（设置 → 排版和手势） */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { copyText } from '@/i18n/core';
import { actName, actOpen, pageOpen } from '@/flow/acts';
import { factName, listName } from '@/flow/names';
import { useAppStore } from '@/store';
import { ACTS, CARD_LISTS, FACTS, FLOW_LIMITS, FLOW_PAGES } from '@/themepack/contract';
import type { Act, CardList, CardRow, Fact, FlowPage, PackCard } from '@/themepack/contract';
import { AltButton, DangerButton, SheetActions } from '@/ui/dialog/parts';
import { Mark } from '@/ui/Mark';
import { CardFace } from './FlowCard';
import { Plate } from './HomeSection';
import { freshId } from './RoutineSheet';
import './flow.css';
import './flow-sheet.css';

type Kind = 'text' | 'num' | 'bar' | 'buttons' | 'list';
const kindOf = (r: CardRow): Kind => ('text' in r ? 'text' : 'num' in r ? 'num' : 'bar' in r ? 'bar' : 'buttons' in r ? 'buttons' : 'list');
// @copy
const KIND_NAME: Record<Kind, string> = { text: '一句话', num: '一个数字', bar: '进度条', buttons: '按钮', list: '几行' };
// @copy
const FIRST: Record<Kind, CardRow> = {
  text: { text: '今天还剩 {today.left} 件' }, num: { num: 'streak', label: '连着记', unit: '天' }, bar: { bar: 'today.done', of: 'today.total', label: '今天的任务' }, buttons: { buttons: [{ label: '写一条', do: 'record' }] }, list: { list: 'todos', n: 3 },
};
const fresh = (k: Kind): CardRow => JSON.parse(JSON.stringify(FIRST[k])) as CardRow;
const blank = (taken: readonly string[]): PackCard => ({ id: freshId('mine', taken), title: '', rows: [fresh('num'), fresh('bar')] });

const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="fls-f"><span>{label}</span>{children}</label>;

const RowEditor = ({ row, onChange }: { row: CardRow; onChange: (r: CardRow) => void }) => {
  const names = useAppStore((s) => s.settings.attributeNames), settings = useAppStore((s) => s.settings);
  const facts = (Object.keys(FACTS) as Fact[]).filter((f) => !f.startsWith('ledger.') || settings.ledgerEnabled !== false);
  const options = facts.map((f) => <option key={f} value={f}>{factName(f, names)}</option>);
  if ('text' in row) return (
    <>
      <Field label="写什么"><textarea rows={2} value={row.text} maxLength={FLOW_LIMITS.text} onChange={(e) => onChange({ text: e.target.value })} /></Field>
      <Field label="在末尾加一个数"><select value="" onChange={(e) => { if (e.target.value) onChange({ text: `${row.text}{${e.target.value}}`.slice(0, FLOW_LIMITS.text) }); }}><option value="">挑一个</option>{options}</select></Field>
    </>
  );
  if ('num' in row) return (
    <>
      <Field label="哪个数"><select value={row.num} onChange={(e) => onChange({ ...row, num: e.target.value as Fact })}>{options}</select></Field>
      <div className="fls-two"><Field label="下面写"><input value={row.label ?? ''} maxLength={FLOW_LIMITS.label} onChange={(e) => onChange({ ...row, label: e.target.value })} /></Field><Field label="单位"><input value={row.unit ?? ''} maxLength={FLOW_LIMITS.unit} onChange={(e) => onChange({ ...row, unit: e.target.value })} /></Field></div>
    </>
  );
  if ('bar' in row) return (
    <>
      <Field label="叫什么"><input value={row.label ?? ''} maxLength={FLOW_LIMITS.label} onChange={(e) => onChange({ ...row, label: e.target.value })} /></Field>
      <div className="fls-two">
        <Field label="现在到哪"><select value={row.bar} onChange={(e) => onChange({ ...row, bar: e.target.value as Fact })}>{options}</select></Field>
        <Field label="满了是多少"><select value={typeof row.of === 'number' ? '#' : row.of} onChange={(e) => onChange({ ...row, of: e.target.value === '#' ? 30 : e.target.value as Fact })}><option value="#">自己填</option>{options}</select></Field>
      </div>
      {typeof row.of === 'number' && <Field label="填一个数"><input type="number" inputMode="numeric" min={1} value={row.of} onChange={(e) => onChange({ ...row, of: Math.max(1, Math.round(Number(e.target.value)) || 1) })} /></Field>}
    </>
  );
  if ('buttons' in row) return (
    <>
      {row.buttons.map((b, i) => (
        <div key={i} className="fls-key">
          <Field label="键上写"><input value={b.label} maxLength={FLOW_LIMITS.label} onChange={(e) => onChange({ buttons: row.buttons.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)) })} /></Field>
          <Field label="按下去"><select value={b.do} onChange={(e) => onChange({ buttons: row.buttons.map((x, k) => (k === i ? { ...x, do: e.target.value as Act } : x)) })}>
            {(Object.keys(ACTS) as Act[]).filter((a) => actOpen(a, settings)).map((a) => <option key={a} value={a}>{actName(a)}</option>)}
            {(Object.keys(FLOW_PAGES) as FlowPage[]).filter((p) => pageOpen(p, settings)).map((p) => <option key={p} value={`go.${p}`}>{actName(`go.${p}`)}</option>)}
          </select></Field>
          {row.buttons.length > 1 && <button type="button" className="fls-x" aria-label="去掉这个按钮" onClick={() => onChange({ buttons: row.buttons.filter((_, k) => k !== i) })}><Mark name="cross" size={12} /></button>}
        </div>
      ))}
      {row.buttons.length < FLOW_LIMITS.buttons && <AltButton className="vf-sm" onClick={() => onChange({ buttons: [...row.buttons, { label: copyText('去看看'), do: 'go.statistics' }] })}>再加一个按钮</AltButton>}
    </>
  );
  return (
    <div className="fls-two">
      <Field label="哪几行"><select value={row.list} onChange={(e) => onChange({ ...row, list: e.target.value as CardList })}>{(Object.keys(CARD_LISTS) as CardList[]).map((l) => <option key={l} value={l}>{listName(l)}</option>)}</select></Field>
      <Field label="最多几行"><select value={row.n ?? 3} onChange={(e) => onChange({ ...row, n: Number(e.target.value) })}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
    </div>
  );
};

/** 空着的名字、单位去掉；写空了的那一行不算 */
const tidy = (c: PackCard): PackCard => {
  const cut = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? (v.trim() ? [[k, v.trim()]] : []) : [[k, v]]))) as T;
  const rows = c.rows.flatMap((r): CardRow[] => ('text' in r ? (r.text.trim() ? [{ text: r.text.trim() }] : []) : 'buttons' in r ? (r.buttons.some((b) => b.label.trim()) ? [{ buttons: r.buttons.filter((b) => b.label.trim()).map(cut) }] : []) : [cut(r)]));
  return { ...cut({ id: c.id, title: c.title ?? '' }), rows, ...(c.tap ? { tap: c.tap } : {}) };
};

export const CardSheet = ({ card, taken, own, onClose, onSave, onDrop }: { card: PackCard | 'new' | null; taken: readonly string[]; /** 自己拼的才给删；主题包带的那张改了就变成自己的 */ own: boolean; onClose: () => void; onSave: (c: PackCard) => void; onDrop: (id: string) => void }) => {
  const [was, setWas] = useState<typeof card>(null), [c, setC] = useState<PackCard>(() => blank(taken)), [open, setOpen] = useState<number | null>(0), [told, setTold] = useState('');
  if (card !== was) { setWas(card); if (card) { setC(card === 'new' ? blank(taken) : card); setOpen(card === 'new' ? 0 : null); setTold(''); } }
  const rows = (next: CardRow[]) => { setC((x) => ({ ...x, rows: next })); setTold(''); };
  const good = tidy(c);
  const save = () => { if (!good.rows.length) { setTold(copyText('卡片上还什么都没有')); return; } onSave(good); };
  return (
    <SheetModal isOpen={!!card} onClose={onClose} title={was === 'new' ? copyText('拼一张小卡片') : copyText('改这张小卡片')} footer={<SheetActions ok={copyText('存下')} onOk={save} onCancel={onClose} />}>
      <div className="fls">
        <div className="fls-look" aria-label="现在的样子"><Plate className="hf-card">{good.rows.length ? <CardFace card={good} dead /> : <p className="hf-none">{copyText('卡片上还什么都没有')}</p>}</Plate></div>
        <Field label="标题（可以不写）"><input value={c.title ?? ''} maxLength={FLOW_LIMITS.title} placeholder="比如：今天" onChange={(e) => setC((x) => ({ ...x, title: e.target.value }))} data-testid="card-title" /></Field>
        {c.rows.map((r, i) => (
          <section key={i} className="fls-row" data-open={open === i || undefined}>
            <header>
              <button type="button" className="fls-head" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}><b>{copyText(KIND_NAME[kindOf(r)])}</b><i aria-hidden /></button>
              {i > 0 && <button type="button" className="fls-x" aria-label="往上挪一行" onClick={() => { const next = [...c.rows]; [next[i - 1], next[i]] = [next[i], next[i - 1]]; rows(next); setOpen(open === i ? i - 1 : open); }}><i aria-hidden className="fls-up" /></button>}
              <button type="button" className="fls-x" aria-label="去掉这一行" onClick={() => { rows(c.rows.filter((_, k) => k !== i)); setOpen(null); }}><Mark name="cross" size={12} /></button>
            </header>
            {open === i && <div className="fls-in"><RowEditor row={r} onChange={(x) => rows(c.rows.map((y, k) => (k === i ? x : y)))} /></div>}
          </section>
        ))}
        {c.rows.length < FLOW_LIMITS.cardRows && <div className="fls-f"><span>再加一行</span><div className="fls-add">{(Object.keys(KIND_NAME) as Kind[]).map((k) => <button key={k} type="button" className="vf-chip vf-sm" data-testid={`card-row-${k}`} onClick={() => { rows([...c.rows, fresh(k)]); setOpen(c.rows.length); }}>{copyText(KIND_NAME[k])}</button>)}</div></div>}
        {told && <p role="alert" className="fls-bad">{told}</p>}
        {own && was && was !== 'new' && <DangerButton onClick={() => onDrop(was.id)}>删掉这张卡片</DangerButton>}
      </div>
    </SheetModal>
  );
};
