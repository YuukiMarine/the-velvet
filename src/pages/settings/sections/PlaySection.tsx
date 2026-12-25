/** 玩法扩展：记账、逆境试炼、步数和运动、委托板的 AI 卡、关键词规则、逆影战场重开。每张卡单独导出，旧版竖排按自己的顺序拼 */
import { useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { Mark } from '@/ui/Mark';
import { useAppStore, toLocalDateKey } from '@/store';
import { cycleDayLabel, cycleInForce } from '@/utils/ledgerPeriods';
import type { KeywordRule } from '@/types';
import { copyTable, copyText } from '@/i18n/core';
import { Btn, Card, Input, LinkValue, Row, Select, Toggle } from '../kit';
import { ATTRIBUTE_META } from '../pickers';
import { HealthCard } from '@/components/health/HealthCard';
import { SETTING_INFO } from '@/components/settings/settingInfo';

const useSettings = () => useAppStore(useShallow((s) => ({ settings: s.settings, updateSettings: s.updateSettings })));
const CURRENCIES = copyTable([
  { value: 'CNY', label: '¥ 人民币' }, { value: 'USD', label: '$ 美元' }, { value: 'EUR', label: '€ 欧元' }, { value: 'JPY', label: '¥ 日元' }, { value: 'GBP', label: '£ 英镑' }, { value: 'HKD', label: 'HK$ 港币' }, { value: 'KRW', label: '₩ 韩元' },
]);

export const LedgerCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings();
  const cycle = cycleInForce(useAppStore((s) => s.ledgerCycleRules), toLocalDateKey());
  const setCurrentPage = useAppStore((s) => s.setCurrentPage), setLedgerJump = useAppStore((s) => s.setLedgerJump);
  const on = settings.ledgerEnabled !== false;
  return (
    <Card title="记账" meta={on ? undefined : '已关闭'} index={index}>
      <Row id="ledgerEnabled" label="记账" info={SETTING_INFO.ledger} control={<Toggle checked={on} onChange={(v) => updateSettings({ ledgerEnabled: v })} aria-label="记账" />} />
      {on && (
        <>
          <Row id="currency" label="货币" control={<Select value={settings.currency ?? 'CNY'} aria-label="货币" onChange={(e) => updateSettings({ currency: e.target.value })}>{CURRENCIES.map((x) => <option key={x.value} value={x.value}>{copyText(x.label)}</option>)}</Select>} />
          <Row id="spendEvalEnabled" label="消费评估" info={SETTING_INFO.spendEval} control={<Toggle checked={!!settings.spendEvalEnabled} onChange={(v) => updateSettings({ spendEvalEnabled: v })} aria-label="消费评估" />} />
          <Row id="ledgerCycle" label="预算周期" desc={cycle.pending ? `下一期起改成${cycleDayLabel(cycle.pending.day)}` : undefined}
            onClick={() => { setLedgerJump('budget'); setCurrentPage('ledger'); }} control={<LinkValue>{cycleDayLabel(cycle.day)}</LinkValue>} />
        </>
      )}
    </Card>
  );
};

export const TrialCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings(), on = settings.trialEnabled !== false;
  return (
    <Card title="逆境试炼" meta={on ? undefined : '已关闭'} index={index}>
      <Row id="trialEnabled" label="逆境试炼" info={SETTING_INFO.trial}
        control={<Toggle checked={on} onChange={(v) => updateSettings({ trialEnabled: v })} aria-label="逆境试炼" />} />
      {on && (
        <Row id="trialFineEnabled" label="没走满扣 1 点" info={SETTING_INFO.trialFine}
          control={<Toggle checked={!!settings.trialFineEnabled} onChange={(v) => updateSettings({ trialFineEnabled: v })} aria-label="没走满扣 1 点" />} />
      )}
    </Card>
  );
};

export const QuestCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings();
  return (
    <Card title="委托板" index={index}>
      <Row id="lifeQuestAiCard" label="今日委托多一张 AI 写的" info={SETTING_INFO.lifeQuestAiCard}
        control={<Toggle checked={!!settings.lifeQuestAiCard} onChange={(v) => updateSettings({ lifeQuestAiCard: v })} aria-label="今日委托多一张 AI 写的" />} />
    </Card>
  );
};

/** 一项属性的关键词：点词移除；回车或点 + 添加，加完还停在框里接着打 */
const RuleBox = ({ rule, name, index, onWords }: { rule: KeywordRule; name: string; index: number; onWords: (words: string[]) => void }) => {
  const [draft, setDraft] = useState(''), meta = ATTRIBUTE_META.find((m) => m.id === rule.attribute);
  const add = () => {
    const word = draft.trim();
    if (!word) return;
    if (!rule.keywords.some((k) => k.toLowerCase() === word.toLowerCase())) onWords([...rule.keywords, word]);
    setDraft('');
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add(); }
    if (e.key === 'Escape') { setDraft(''); e.currentTarget.blur(); }
  };
  return (
    <div className="cg-attr" style={{ '--hue': meta?.color ?? '#6B7280', '--i': index } as CSSProperties}>
      <i aria-hidden className="cg-bg" />
      <span aria-hidden className="cg-attr-i">{meta ? <P5AttrGlyph id={meta.id} size={24} color="currentColor" /> : <Mark name="tag" size={22} />}</span>
      <span className="cg-attr-n"><b>{name}</b><small>命中后 +{rule.points} 点 · {rule.keywords.length} 词</small></span>
      <div className="cg-attr-b">
        {rule.keywords.length === 0 ? <p className="vf-h !mt-0">暂无关键词，下方输入回车添加</p> : (
          <div className="vf-chips">
            {rule.keywords.map((word, i) => <button key={`${word}-${i}`} type="button" className="vf-chip vf-sm" aria-label={`移除「${word}」`} onClick={() => onWords(rule.keywords.filter((_, at) => at !== i))}><span className="inline-flex max-w-[150px] items-center gap-1.5"><span className="truncate">{word}</span><Mark name="cross" size={10} /></span></button>)}
          </div>
        )}
        <div className="cg-ask"><Input type="text" value={draft} aria-label={`${name}关键词`} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} placeholder="输入关键词后回车 / 点 +" /><Btn tone="soft" ariaLabel="添加关键词" disabled={!draft.trim()} onClick={add}>添加</Btn></div>
      </div>
    </div>
  );
};

export const KeywordCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings(), [open, setOpen] = useState(false);
  const rules = settings.keywordRules, total = rules.reduce((n, r) => n + r.keywords.length, 0);
  return (
    <Card title="关键词规则" index={index}>
      <Row id="keywordRules" open={open} onClick={() => setOpen(!open)} label="记录里出现关键词就自动加分" control={<LinkValue>{total} 个词</LinkValue>}>
        <div className="cg-attrs">
          {rules.map((rule, i) => (
            <RuleBox key={i} rule={rule} index={i} name={settings.attributeNames[rule.attribute] || ATTRIBUTE_META.find((m) => m.id === rule.attribute)?.defaultLabel || rule.attribute}
              onWords={(keywords) => updateSettings({ keywordRules: rules.map((r, at) => (at === i ? { ...r, keywords } : r)) })} />
          ))}
        </div>
      </Row>
    </Card>
  );
};

export const BattleCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings();
  if (settings.battleEnabled) return null;
  return (
    <Card title="逆影战场" meta="已关闭" index={index}>
      <Row id="battleEnabled" label="逆影战场" info={SETTING_INFO.battle} control={<Btn small onClick={() => updateSettings({ battleEnabled: true })}>开启</Btn>} />
    </Card>
  );
};

export const PlaySection = () => (
  <>
    <LedgerCard index={0} />
    <TrialCard index={1} />
    <HealthCard index={2} />
    <QuestCard index={3} />
    <KeywordCard index={4} />
    <BattleCard index={5} />
  </>
);
