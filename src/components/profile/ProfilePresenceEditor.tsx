/**
 * 用户资料里的「状态 · 目标」（v2.7.0.6 第 6 项）。平时只是两样小东西，点了才展开编辑：
 *
 *   PresencePills    LV 旁边：状态小胶囊（没设是空心的「＋状态」）
 *   PresenceGoalBar  头部下面一条 GOAL 进度条（纯色，只标百分比）；没挂目标时是一颗「挂一张宣告卡」
 *   PresencePanels   展开的编辑面板：状态预设（24 小时后自动消失）/ 挑一张宣告卡 + 对外显示为
 *
 * 目标只能挂宣告卡；「对外显示为」是挂着卡时才能写的那一句（别人眼里你的目标叫什么），过一道屏蔽词。
 * 改完立刻推一次云端（只推这两样）。三块共享「哪个面板开着」，由 PresenceEditorProvider 包住。
 */
import { createContext, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { IconMark } from '@/ui/Mark';
import { AltButton, Chips, DangerButton, Entry, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { useAppStore } from '@/store';
import { STATUS_PRESETS, liveStatus, statusAgeText } from '@/constants/profileStatus';
import { PROFILE_GOAL_MAX, buildGoalSnapshot, goalPercent, goalSnapshotIssue } from '@/utils/profilePresence';
import { auditText } from '@/utils/textAudit';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';

type Panel = 'status' | 'goal' | null;
const Ctx = createContext<{ panel: Panel; setPanel: (p: Panel) => void }>({ panel: null, setPanel: () => {} });

export function PresenceEditorProvider({ children }: { children: ReactNode }) {
  const [panel, setPanel] = useState<Panel>(null);
  return <Ctx.Provider value={{ panel, setPanel }}>{children}</Ctx.Provider>;
}

const pushPresence = () => {
  void import('@/services/sync').then(({ pushProfilePresence }) => pushProfilePresence()).catch(() => { /* 未登录 / 离线：下次同步再推 */ });
};

/** 自己的目标快照（跟着宣告卡、待办完成记录刷新） */
function useMyGoal() {
  const profileGoal = useAppStore(s => s.settings.profileGoal);
  const callingCards = useAppStore(s => s.callingCards);
  const todos = useAppStore(s => s.todos);
  const completions = useAppStore(s => s.todoCompletions);
  return useMemo(
    () => (profileGoal ? buildGoalSnapshot(useAppStore.getState()) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profileGoal, callingCards, todos, completions],
  );
}

export function PresencePills() {
  const { panel, setPanel } = useContext(Ctx);
  const preset = liveStatus(useAppStore(s => s.settings.profileStatus));
  return (
    <button type="button" className="me-pill" data-on={!!preset || undefined} aria-expanded={panel === 'status'} onClick={() => setPanel(panel === 'status' ? null : 'status')}>
      {preset ? <><IconMark inline icon={preset.emoji} /><span>{copyText(preset.label)}</span></> : '＋状态'}
    </button>
  );
}

export function PresenceGoalBar() {
  const { panel, setPanel } = useContext(Ctx);
  const profileGoal = useAppStore(s => s.settings.profileGoal);
  const goal = useMyGoal();
  const open = () => setPanel(panel === 'goal' ? null : 'goal');
  const state = { 'aria-expanded': panel === 'goal', onClick: open };
  if (!profileGoal) return <AltButton className="w-full" {...state}>＋ 挂一张宣告卡作为目标</AltButton>;
  // 两种算不出来：卡不在本机 / 文字过不了屏蔽词（后者不静默下架，云端留着上次那句，这里提示改）
  if (!goal) return <AltButton className="w-full" {...state}>{goalSnapshotIssue(useAppStore.getState()) === 'audit' ? '目标的文字需要稍微调整下措辞 · 点这里改' : '挂着的宣告卡不在这台设备上 · 点这里重新挑'}</AltButton>;
  const pct = goalPercent(goal);
  return (
    <button type="button" className="me-goal" aria-label={`目标进度 ${pct}%，点开修改`} style={{ '--p': pct / 100 } as CSSProperties} {...state}>
      <em>GOAL</em><span aria-hidden><i /></span><b>{pct}<small>%</small></b>
    </button>
  );
}

export function PresencePanels() {
  const { panel, setPanel } = useContext(Ctx);
  const settings = useAppStore(s => s.settings);
  const updateSettings = useAppStore(s => s.updateSettings);
  const callingCards = useAppStore(s => s.callingCards);
  const preset = liveStatus(settings.profileStatus);

  const activeCards = useMemo(
    () => callingCards.filter(c => !c.archived).sort((a, b) => Number(b.pinned) - Number(a.pinned)),
    [callingCards],
  );
  const [cardId, setCardId] = useState('');
  const [alias, setAlias] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (panel !== 'goal') return;
    const cur = settings.profileGoal;
    setCardId(cur && activeCards.some(c => c.id === cur.cardId) ? cur.cardId : (activeCards[0]?.id ?? ''));
    setAlias(cur?.alias ?? '');
    setError('');
    // 只在面板打开的那一刻取当前值
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel]);

  const setStatus = async (id: string | null) => {
    await updateSettings({ profileStatus: id ? { id, at: new Date().toISOString() } : undefined });
    setPanel(null);
    pushPresence();
  };

  const selected = activeCards.find(c => c.id === cardId);
  const saveGoal = async () => {
    if (!selected) { setError(copyText('先挑一张宣告卡')); return; }
    const a = alias.trim().slice(0, PROFILE_GOAL_MAX);
    // 别人看到的是哪几句，就查哪几句
    const shown = a ? [a] : [selected.title, selected.subtitle ?? ''];
    const bad = shown.map(auditText).find(r => !r.ok);
    if (bad && !bad.ok) { setError(a ? bad.reason : copyFill('{0}（这是宣告卡上的文字——可以在下面写一个对外的说法）', bad.reason)); return; }
    await updateSettings({ profileGoal: { kind: 'card', cardId: selected.id, ...(a ? { alias: a } : {}) } });
    setPanel(null);
    pushPresence();
  };
  const clearGoal = async () => {
    await updateSettings({ profileGoal: undefined });
    setPanel(null);
    pushPresence();
  };

  if (!panel) return null;
  if (panel === 'status') {
    return (
      <div key="status" className="vf-group me-panel">
        <Field group label="状态" hint={preset && settings.profileStatus ? <>{statusAgeText(settings.profileStatus)}设的 · 24 小时后自动消失</> : '24 小时后自动消失'}>
          <Chips label="状态" value={preset?.id ?? ''} onPick={(id) => void setStatus(id)} items={STATUS_PRESETS.map(p => ({ value: p.id, label: <><IconMark inline icon={p.emoji} className="mr-1.5" />{copyText(p.label)}</> }))} />
        </Field>
        {preset && <DangerButton onClick={() => void setStatus(null)}>清除状态</DangerButton>}
      </div>
    );
  }
  const progressOf = (id: string) => Math.round(Math.max(0, Math.min(1, useAppStore.getState().getCallingCardProgress(id)?.overallProgress ?? 0)) * 100);
  return (
    <div key="goal" className="vf-group me-panel">
      <Field group label="目标" hint={activeCards.length ? '挂一张宣告卡，进度跟着它走' : '还没有进行中的宣告卡——先去首页立一张，再回来把它挂上名片。'}>
        <div className="me-cards">
          {activeCards.map(c => (
            <Entry key={c.id} on={cardId === c.id} onTap={() => { setCardId(c.id); setError(''); }} face={<IconMark icon={c.icon || '✦'} size={18} />} text={c.title} side={<b className="me-pct">{progressOf(c.id)}%</b>} />
          ))}
        </div>
      </Field>
      {activeCards.length > 0 && (
        <Field label="对外显示为" hint="可选：别人眼里你的目标叫什么">
          <input value={alias} maxLength={PROFILE_GOAL_MAX} onChange={e => { setAlias(e.target.value); setError(''); }} placeholder={selected?.title || copyText('不写就用宣告卡的标题')} className="w-full px-3 py-2" />
        </Field>
      )}
      <FormError>{error}</FormError>
      {activeCards.length > 0
        ? <SheetActions ok="挂上名片" onOk={() => void saveGoal()} onCancel={() => setPanel(null)} />
        : <AltButton className="w-full" onClick={() => setPanel(null)}>知道了</AltButton>}
      {settings.profileGoal && <DangerButton onClick={() => void clearGoal()}>取下目标</DangerButton>}
    </div>
  );
}
