/** 组织资料：名字、口号、徽记。建立的时候填，队长在据点设置里改 */
import { copyText } from '@/i18n/core';
import { Chips, Field } from '@/ui/dialog/parts';
import { ORG_EMBLEMS, ORG_MOTTO_MAX, ORG_NAME_MAX } from '@/utils/orgLogic';
import { OrgEmblem } from './OrgEmblem';
import './sheets.css';

export interface OrgDraft { name: string; motto: string; emblem: string }
const clip = (v: string, n: number) => Array.from(v.replace(/\n/g, ' ')).slice(0, n).join('');

export const OrgForm = ({ value, onChange }: { value: OrgDraft; onChange: (v: OrgDraft) => void }) => (
  <>
    <Field label="组织名" hint={`${Array.from(value.name).length} / ${ORG_NAME_MAX}`}><input className="w-full px-3 py-2.5" placeholder="比如：夜读小队" value={value.name} onChange={(e) => onChange({ ...value, name: clip(e.target.value, ORG_NAME_MAX) })} /></Field>
    <Field label="口号（可以不写）" hint={`${Array.from(value.motto).length} / ${ORG_MOTTO_MAX}`}><input className="w-full px-3 py-2.5" placeholder="一句大家都认的话" value={value.motto} onChange={(e) => onChange({ ...value, motto: clip(e.target.value, ORG_MOTTO_MAX) })} /></Field>
    <Field group label="徽记"><Chips cols={6} label="徽记" className="os-marks" value={value.emblem} onPick={(emblem) => onChange({ ...value, emblem })} items={ORG_EMBLEMS.map((e) => ({ value: e.id as string, aria: copyText(e.label), label: <OrgEmblem id={e.id} size={23} /> }))} /></Field>
  </>
);
