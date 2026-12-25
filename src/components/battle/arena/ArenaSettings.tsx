/** 战场页的「设置」：和设置页用同一套件（pages/settings/kit），开关、数字框、行的样子都一致 */
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { BOSS_ATTACK_BY_LEVEL } from '@/battle/numbers';
import { SETTING_INFO } from '@/components/settings/settingInfo';
import { copyTable, copyText } from '@/i18n/core';
import { Btn, Card, NumberBox, Note, Panel, Row, SettingsBoard, Toggle } from '@/pages/settings/kit';
import { useAppStore } from '@/store';
import type { Settings } from '@/types';
import { Chips } from '@/ui/dialog/parts';

/** 影时间开放日，周一打头 */
const WEEK = copyTable([{ value: 1, label: '一' }, { value: 2, label: '二' }, { value: 3, label: '三' }, { value: 4, label: '四' }, { value: 5, label: '五' }, { value: 6, label: '六' }, { value: 0, label: '日' }]);

/** 入口按钮灰着的时候，告诉人等到哪天几点 */
export const ShadowHours = ({ days = [5, 6, 0], from = 20 }: { days?: number[]; from?: number }) => {
  const on = WEEK.filter((d) => days.includes(d.value)), list = on.map((d) => copyText(d.label)).join('、');
  if (!on.length) return <>一个开放日都没选，去上面的「设置」里挑</>;
  return on.length === 7 ? <>每天 {from}:00 开门</> : <>周{list} {from}:00 开门</>;
};

/** 边打边改会存进半截数：离开输入框才存，填得不对就退回原来的 */
const Num = ({ now, min, max, unit, label, onSave }: { now: number; min: number; max: number; unit: string; label: string; onSave: (v: number) => void }) => {
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => {
    const v = parseInt(draft ?? '', 10);
    if (!Number.isNaN(v) && v >= min && v <= max && v !== now) onSave(v);
    setDraft(null);
  };
  return <NumberBox unit={unit} min={min} max={max} aria-label={label} value={draft ?? now} onChange={(e) => setDraft(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
};

export const ArenaSettings = ({ open, canShuffle, onShuffle, onReset }: { /** 现在是不是影时间 */ open: boolean; canShuffle: boolean; onShuffle: () => void; onReset: () => void }) => {
  const { settings, save } = useAppStore(useShallow((s) => ({ settings: s.settings, save: s.updateSettings })));
  /** 「数据」标题连点十下，出来两个调数值的格子 */
  const [taps, setTaps] = useState(0);
  const from = settings.battleShadowTimeStart ?? 20, to = settings.battleShadowTimeEnd ?? 7, days = settings.battleShadowTimeDays ?? [5, 6, 0];
  const set = (patch: Partial<Settings>) => void save(patch);
  return (
    <SettingsBoard>
      <Panel>
        <Card index={0}>
          <Row label="启用逆影战场" info={SETTING_INFO.battleEnabled} control={<Toggle checked={settings.battleEnabled !== false} onChange={(v) => set({ battleEnabled: v })} aria-label="启用逆影战场" />} />
          <Row label="影之评语" info={SETTING_INFO.battleVerdict} control={<Toggle checked={settings.battleCommentEnabled !== false} onChange={(v) => set({ battleCommentEnabled: v })} aria-label="影之评语" />} />
          {canShuffle && <Row label="Persona 洗牌" info={SETTING_INFO.battlePersonaShuffle} free control={<Btn small tone="soft" onClick={onShuffle}>洗牌</Btn>} />}
        </Card>

        <Card title="影时间" index={1}>
          <Row label="开放日"><Chips cols={7} label="开放日" value={days} onPick={(d) => set({ battleShadowTimeDays: days.includes(d) ? days.filter((x) => x !== d) : [...days, d] })} items={WEEK} /></Row>
          <Row label="从几点开始" control={<Num now={from} min={0} max={23} unit="点" label="影时间从几点开始" onSave={(v) => set({ battleShadowTimeStart: v })} />} />
          <Row label="到几点结束" desc={to <= from ? '第二天的这个钟点' : undefined} control={<Num now={to} min={0} max={23} unit="点" label="影时间到几点结束" onSave={(v) => set({ battleShadowTimeEnd: v })} />} />
          <Row><Note word={open ? '开着' : '还没到'}>{open ? `当前正处于影时间（${from}:00 – ${to}:00）` : '当前不在影时间范围内'}</Note></Row>
        </Card>

        {taps >= 10 && (
          <Card title="战斗参数" index={2}>
            <Row label="玩家基础 HP" desc="击败Shadow后会自动提升上限" control={<Num now={settings.battlePlayerMaxHp ?? 40} min={1} max={9999} unit="HP" label="玩家基础 HP" onSave={(v) => set({ battlePlayerMaxHp: v })} />} />
            <Row label="Shadow 攻击倍率" desc={`基础攻击按等级 ${BOSS_ATTACK_BY_LEVEL.join('/')}，此倍率整体缩放`} control={<Num now={settings.battleAttackScale ?? 100} min={1} max={500} unit="%" label="Shadow 攻击倍率" onSave={(v) => set({ battleAttackScale: v })} />} />
          </Card>
        )}

        <Card title={<span onClick={() => setTaps((n) => n + 1)}>数据</span>} index={3}>
          <Row label="重置战场数据" desc="清除所有 Persona、Shadow、击败史与 HP 上限加成；未使用的 SP 会保留。此操作不可撤销。"><Btn tone="danger" className="w-full" onClick={onReset}>重置战场数据</Btn></Row>
        </Card>
      </Panel>
    </SettingsBoard>
  );
};
