/**
 * 等级与称号（PRD §17.4）：据点设置里打开。
 *   · 队长：给六个等级起名字、给内置称号改名，也能像自定义成就那样加自己的称号（选一种条件、填一个数，最多 8 个）；
 *     都是改完一起存，存的时候名字过屏蔽词；
 *   · 成员：只看——每一级叫什么、每个称号怎么拿。
 * 改名只影响之后的纪要（发出去的纪要冻结的是当时的名字）；称号册按称号 id 归类，改名前后算同一个。
 */
import { useEffect, useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { Stepper } from '@/components/Stepper';
import { copyText, t } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { updateOrgCustomFromUi } from '@/services/orgSync';
import type { OrgCustomTitle, OrgTitleId, OrgView } from '@/types';
import { AltButton, Chips, Entry, Field, FormError, Ladder, MiniTag, SheetActions, TinyKey } from '@/ui/dialog/parts';
import { Mark } from '@/ui/Mark';
import { orgLevelOfView } from '@/utils/orgOps';
import { ORG_BUILTIN_TITLES, ORG_CUSTOM_TITLES_MAX, ORG_LEVEL_NAMES, ORG_LEVEL_NAME_MAX, ORG_TITLE_CONDS, ORG_TITLE_NAME_MAX, condDefOf, condText, newCustomTitleId, titleLabelOf } from '@/utils/orgTitles';
import { useSkin } from './base/Base';
import { errText } from './feed';
import './sheets.css';

const clip = (v: string, n: number) => Array.from(v.replace(/\n/g, ' ')).slice(0, n).join('');

/** 天数、等级能到几百，一下一下点太慢：直接填，离开时夹回范围里 */
const Amount = ({ value, min, max, label, onChange }: { value: number; min: number; max: number; label: string; onChange: (n: number) => void }) => {
  const [text, setText] = useState(String(value));
  const read = (v: string) => Math.max(min, Math.min(max, Math.round(Number(v)) || min));
  return <input type="number" inputMode="numeric" className="w-24 px-3 py-2 text-center" aria-label={label} value={text} onChange={(e) => { setText(e.target.value); onChange(read(e.target.value)); }} onBlur={() => setText(String(read(text)))} />;
};

export function OrgTitlesSheet({ view, open, onClose, onFlash }: { view: OrgView; open: boolean; onClose: () => void; onFlash: (s: string) => void }) {
  const skin = useSkin(), leader = view.org.leaderId === view.me.userId, level = orgLevelOfView(view).level, custom = view.org.custom;
  const [levels, setLevels] = useState<string[]>([]), [names, setNames] = useState<Partial<Record<OrgTitleId, string>>>({}), [titles, setTitles] = useState<OrgCustomTitle[]>([]);
  /** 正在加 / 改的那一个 */
  const [form, setForm] = useState<OrgCustomTitle | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    setLevels(ORG_LEVEL_NAMES.map((_, i) => custom?.levelNames?.[i] ?? '')); setNames({ ...custom?.titleNames }); setTitles([...(custom?.titles ?? [])]); setForm(null); setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await updateOrgCustomFromUi(view.org.id, { levelNames: levels, titleNames: names, titles }); onFlash(copyText('改好了：之后的纪要用新名字')); onClose(); }
    catch (e) { setError(errText(e, copyText('没存上，稍后再试'))); }
    setBusy(false);
  };
  const def = form && condDefOf(form.cond.type), known = !!form && titles.some((x) => x.id === form.id);
  const put = () => {
    if (!form?.name.trim()) return;
    const done = { ...form, name: form.name.trim() };
    setTitles((list) => (known ? list.map((x) => (x.id === done.id ? done : x)) : [...list, done])); setForm(null);
  };

  const range = (d: NonNullable<typeof def>) => copyFill('{0}（{1}–{2}）', copyText(d.label), d.min, d.max), setValue = (value: number) => setForm((f) => f && { ...f, cond: { ...f.cond, value } });

  const editor = form && def && (
    <div className="vf-group space-y-4" data-title-form>
      <Field label="称号名字" hint={`${Array.from(form.name).length} / ${ORG_TITLE_NAME_MAX}`}><input className="w-full px-3 py-2.5" placeholder={copyFill('称号名字（最多 {0} 个字）', ORG_TITLE_NAME_MAX)} aria-label="称号名字" value={form.name} onChange={(e) => setForm({ ...form, name: clip(e.target.value, ORG_TITLE_NAME_MAX) })} /></Field>
      <Field group label="条件"><Chips label="条件" value={form.cond.type} onPick={(type) => setForm({ ...form, cond: { type, value: condDefOf(type).def } })} items={ORG_TITLE_CONDS.map((c) => ({ value: c.type, label: copyText(c.label) }))} /></Field>
      {!def.noValue && <Field group row label={`${copyText(def.label)} ≥`}>{def.max > 30
        ? <Amount key={def.type} value={form.cond.value} min={def.min} max={def.max} label={range(def)} onChange={setValue} />
        : <Stepper value={form.cond.value} min={def.min} max={def.max} aria-label={range(def)} onChange={setValue} />}</Field>}
      <p className="vf-h">每周一发纪要时，{condText(form.cond)}的人拿到「{form.name.trim() || '…'}」，挂一周。</p>
      <SheetActions ok={known ? '改好了' : '加上'} onOk={put} onCancel={() => setForm(null)} busy={busy} disabled={!form.name.trim()} />
    </div>
  );

  return (
    <SheetModal
      isOpen={open} onClose={() => { if (!busy) onClose(); }} title="等级与称号" busy={busy} ghost={t('org.word.titles')} maxHeightClass="max-h-[92dvh]"
      footer={leader && !form && <SheetActions ok={busy ? '存着…' : '保存'} onOk={() => void save()} onCancel={onClose} busy={busy} />}
    >
      <div className={`og-dlg og-${skin} space-y-5`} data-org-titles>
        <p className="og-rules">{leader ? '队长可以给每一级起名字、给称号改名，也可以加自己的称号。改名只影响之后的纪要，称号册里改名前后算同一个称号。' : '据点每一级的名字、每周纪要里发的称号都在这里。名字由队长定。'}</p>
        <Field group label={`等级名字 · 现在 Lv.${level}`}>
          {leader ? (
            <ol className="os-lv">
              {ORG_LEVEL_NAMES.map((d, i) => <li key={d} data-now={i + 1 === level || undefined}><i>Lv.{i + 1}</i><input className="w-full px-3 py-2" value={levels[i] ?? ''} placeholder={copyText(d)} aria-label={copyFill('Lv.{0} 的名字（默认：{1}）', i + 1, copyText(d))} onChange={(e) => setLevels((l) => l.map((x, k) => (k === i ? clip(e.target.value, ORG_LEVEL_NAME_MAX) : x)))} />{i + 1 === level && <MiniTag hot>现在</MiniTag>}</li>)}
            </ol>
          ) : <Ladder rungs={ORG_LEVEL_NAMES.map((d, i) => ({ key: d, no: `Lv.${i + 1}`, text: custom?.levelNames?.[i] || copyText(d), side: i + 1 === level ? '现在' : undefined, state: i + 1 === level ? 'now' as const : i + 1 < level ? 'past' as const : 'next' as const }))} />}
        </Field>

        <Field group label={`称号 · ${ORG_BUILTIN_TITLES.length}`}>
          {leader ? <ul className="os-names">{ORG_BUILTIN_TITLES.map((d) => <li key={d.id}><input className="w-full px-3 py-2" value={names[d.id] ?? ''} placeholder={copyText(d.name)} aria-label={copyFill('称号「{0}」改名', copyText(d.name))} onChange={(e) => setNames((m) => ({ ...m, [d.id]: clip(e.target.value, ORG_TITLE_NAME_MAX) }))} /><small>{copyText(d.how)}</small></li>)}</ul>
            : <dl className="vf-kv">{ORG_BUILTIN_TITLES.map((d) => <div key={d.id}><dt>{titleLabelOf(custom, d.id)}</dt><dd>{copyText(d.how)}</dd></div>)}</dl>}
        </Field>

        <Field group label={`自定义称号 · ${titles.length} / ${ORG_CUSTOM_TITLES_MAX}`} className="os-list">
          {titles.map((x) => form?.id === x.id ? <div key={x.id}>{editor}</div> : (
            <Entry key={x.id} face={<Mark name="medal" size={19} />} text={x.name} note={condText(x.cond)}
              side={leader && !form && <span className="os-two"><TinyKey label={copyFill('改「{0}」', x.name)} onTap={() => { setError(''); setForm({ ...x }); }}><Mark name="pen" size={17} /></TinyKey><TinyKey label={copyFill('删掉「{0}」', x.name)} onTap={() => setTitles((list) => list.filter((y) => y.id !== x.id))}><Mark name="trash" size={17} /></TinyKey></span>} />
          ))}
          {!titles.length && !form && <p className="vf-h">{leader ? '还没有。比如「夜猫子」：这周记录天数 ≥ 6 天。' : '队长还没加。'}</p>}
          {form && !known && editor}
          {leader && !form && titles.length < ORG_CUSTOM_TITLES_MAX && <AltButton disabled={busy} onClick={() => setForm({ id: newCustomTitleId(), name: '', cond: { type: ORG_TITLE_CONDS[0].type, value: ORG_TITLE_CONDS[0].def } })}>加一个称号</AltButton>}
        </Field>
        <FormError>{error}</FormError>
      </div>
    </SheetModal>
  );
}
