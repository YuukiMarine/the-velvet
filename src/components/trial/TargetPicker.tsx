/**
 * 挑一件来试炼（第 38 批 v）：立约时那三条、「更多」那张面板、歇着的时候「换一件」。
 *
 * 大事件的下一步、今天的任务、最近自己写过的，放在同一处；每条写着「试炼过几场」，正在逆流的那几项带一道波纹。
 */
import { useState } from 'react';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkPop } from '@/components/ledger/ui/Pop';
import { LkBtn, LkField } from '@/components/ledger/ui/parts';
import type { AttributeId } from '@/types';
import { attrsOf, type TrialTarget } from '@/utils/trial';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { attrBrief, targetFrom, useNames, type TargetOption } from './shared';

const GROUPS: ReadonlyArray<[TargetOption['group'], string]> = [['big', '大事件的下一步'], ['todo', '今天的任务'], ['recent', '最近试炼过的']];

/** 右边那句：挑了它会记在哪几项，试炼过的再写上几场。bare = 立约页上的那几条，样子在 setup.css，不套弹层里的底 */
export const TargetRow = ({ o, tides, on, bare, onPick }: { o: TargetOption; tides: readonly AttributeId[]; on?: boolean; bare?: boolean; onPick: (o: TargetOption) => void }) => {
  const names = useNames();
  const attrs = attrsOf(o);
  return (
  <button type="button" className={bare ? 'tr-row' : 'tr-row lk-s'} aria-pressed={!!on} onClick={() => onPick(o)}>
    <span className="g" aria-hidden><P5AttrGlyph id={attrs[0]} size={18} color="currentColor" /></span>
    <span className="n lk-cut">{o.label}</span>
    {o.group === 'big' && <span className="tr-tag lk-s">大事件</span>}
    <span className="c">
      {attrs.some((k) => tides.includes(k)) && <span className="w" aria-label="正在逆流"><LkIcon name="tide" size={16} sw={2.8} /></span>}
      {attrBrief(names, attrs)}{o.sessions > 0 && ` · 试炼过 ${o.sessions} 场`}
    </span>
  </button>
  );
};

/** 全部能挑的。free = 顶上再给一个自己写的输入框（歇着的时候换一件用），记在它说的那几项上 */
export function TargetPop({ open, onClose, title, options, tides, selected, free, onPick }: {
  open: boolean;
  onClose: () => void;
  title: string;
  options: readonly TargetOption[];
  tides: readonly AttributeId[];
  selected?: string;
  free?: Pick<TrialTarget, 'attribute' | 'more'>;
  onPick: (t: TrialTarget) => void;
}) {
  const [text, setText] = useState('');
  const go = (t: TrialTarget) => { onPick(t); setText(''); onClose(); };
  return (
    <LkPop open={open} onClose={onClose} title={title} testId="trial-targets">
      <div className="tr-pop">
        {free && (
          <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) go({ label: text.trim(), attribute: free.attribute, more: free.more }); }}>
            <LkField aria-label="自己写一件" placeholder="自己写一件" value={text} maxLength={60} enterKeyHint="done" onChange={(e) => setText(e.target.value)}
              suf={text.trim() ? <LkBtn type="submit" tone="pri" size="xs">就这件</LkBtn> : undefined} />
          </form>
        )}
        {GROUPS.map(([g, name]) => {
          const list = options.filter((o) => o.group === g);
          return list.length > 0 && (
            <div key={g}>
              <div className="tr-grp">{name}</div>
              <div className="tr-rows" style={{ marginTop: 12 }}>{list.map((o) => <TargetRow key={o.key} o={o} tides={tides} on={o.key === selected} onPick={(x) => go(targetFrom(x))} />)}</div>
            </div>
          );
        })}
        {options.length === 0 && <p className="tr-empty">今天没有待办，也还没有试炼过什么。{free ? '在上面写一件就行。' : ''}</p>}
      </div>
    </LkPop>
  );
}
