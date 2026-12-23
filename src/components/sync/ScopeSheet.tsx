/**
 * 同步哪些内容（第 38 批 gg，原 SyncPrivacyPanel）：一类一个开关。
 *
 * 关掉的类别只留在这台上，上去下来都跳过它；已经在云端的那份不会跟着删。
 * 大多数写在 settings.syncExcludedTables（不同步的表名）里；同伴另外还有一个老开关 syncConfidantsToCloud，两处一起写；
 * 愿望、助手的性格和记忆、API Key 是「打开才上去」的，各有自己的字段。
 */
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SheetModal } from '@/components/SheetModal';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkSwitchRow } from '@/components/ledger/ui/parts';
import { showLkToast } from '@/components/ledger/ui/toast';
import { deleteAllCloudData } from '@/services/sync';
import { useAppStore } from '@/store';
import type { Settings } from '@/types';
import './sync.css';

type OptIn = 'syncCloudApiKey' | 'syncWishesToCloud' | 'syncNavigatorToCloud';
interface Scope { id: string; label: string; sub: string; tables?: readonly string[]; optIn?: OptIn }
const CONFIDANT = ['confidants', 'confidantEvents', 'counselArchives'] as const;

const SCOPES: readonly Scope[] = [
  { id: 'journal', label: '成长记录', sub: '每天的记录、成就、技能、岁时印章', tables: ['activities', 'achievements', 'skills', 'stamps'] },
  { id: 'todo', label: '任务与总结', sub: '任务、周目标、倒计时、委托、总结', tables: ['todos', 'todoCompletions', 'summaries', 'weeklyGoals', 'callingCards', 'quests'] },
  { id: 'arcana', label: '塔罗', sub: '每日塔罗、中长期占卜、窥探命运', tables: ['dailyDivinations', 'longReadings', 'fateGlimpses', 'dailyEvents'] },
  // 高塔（strata）和战场（battleStates）是一套，同开同关——分开的话新设备上「层数有、层没了」
  { id: 'battle', label: '逆影战场', sub: '面具、心魔、战场、高塔', tables: ['personas', 'shadows', 'battleStates', 'strata'] },
  { id: 'confidant', label: '同伴', sub: '同伴档案、来往、谏言摘要', tables: CONFIDANT },
];
const OPT_INS: readonly Scope[] = [
  { id: 'wishes', label: '愿望清单', sub: '终极目标和子愿望', optIn: 'syncWishesToCloud' },
  { id: 'navigator', label: '助手的性格和记忆', sub: '换了手机也认得你。聊天原文不上去', optIn: 'syncNavigatorToCloud' },
  { id: 'apiKey', label: 'AI 的 API Key', sub: '几台设备共用一把，不用重填', optIn: 'syncCloudApiKey' },
];

type Conf = Pick<Settings, 'syncExcludedTables' | 'syncConfidantsToCloud' | OptIn>;
function scopeOn(s: Scope, conf: Conf): boolean {
  if (s.optIn) return conf[s.optIn] === true;
  if (s.id === 'confidant' && conf.syncConfidantsToCloud === false) return false;
  // 一类里只要有一张表关着，就算关
  return !s.tables!.some(t => conf.syncExcludedTables?.includes(t));
}
/** 「同步 7 / 9 类」：档案和设置一直同步，算进去 */
export const scopeCount = (conf: Conf): { on: number; all: number } => {
  const list = [...SCOPES, ...OPT_INS];
  return { on: 1 + list.filter(s => scopeOn(s, conf)).length, all: 1 + list.length };
};

export function ScopeSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const settings = useAppStore(s => s.settings), updateSettings = useAppStore(s => s.updateSettings);
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false);
  const excluded = useMemo(() => settings.syncExcludedTables ?? [], [settings.syncExcludedTables]);

  const toggle = (s: Scope, on: boolean) => {
    if (s.optIn) { void updateSettings({ [s.optIn]: on } as Partial<Settings>); return; }
    const next = new Set(excluded);
    for (const t of s.tables!) if (on) next.delete(t); else next.add(t);
    void updateSettings({ syncExcludedTables: [...next], ...(s.id === 'confidant' ? { syncConfidantsToCloud: on } : {}) });
  };
  const wipe = async () => {
    setBusy(true);
    try {
      const { deleted } = await deleteAllCloudData();
      showLkToast({ text: deleted ? '云端的都删了，这台上的没动' : '云端本来就是空的', icon: 'okc' });
      onClose();
    } catch (e) {
      showLkToast({ text: e instanceof Error && e.message.length <= 16 ? `没删成：${e.message}` : '没删成，稍后再试', icon: 'alert' });
    } finally { setBusy(false); setAsking(false); }
  };
  const row = (s: Scope) => <LkSwitchRow key={s.id} label={s.label} sub={s.sub} checked={scopeOn(s, settings)} onChange={v => toggle(s, v)} />;

  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title="同步哪些内容" tight>
      <div className="lk lk-form sy-scope" data-testid="sync-scope">
        <div className="lk-card lk-s">
          <LkSwitchRow label="档案和设置" sub="名字、五项点数、设置。一直同步" checked disabled onChange={() => {}} />
          {SCOPES.map(row)}
        </div>
        <p className="lk-lbl">平时只留在这台上，打开才上去</p>
        <div className="lk-card lk-s">{OPT_INS.map(row)}</div>
        <p className="lk-fine">关掉的只留在这台上，以后上去下来都跳过它；已经在云端的那份不会删。</p>
        <button type="button" className="lk-link dng" data-testid="sync-wipe" onClick={() => setAsking(true)}><LkIcon name="trash" size={16} />删除云端的全部数据</button>
      </div>
      <ConfirmDialog
        isOpen={asking} tone="danger" busy={busy} title="删除云端的全部数据？"
        description={'这台上的一条都不会动，照常用。\n下次同步时，会把这台的重新传上去。'}
        confirmText={busy ? '正在删…' : '删除'} cancelText="取消" onConfirm={() => void wipe()} onCancel={() => setAsking(false)}
      />
    </SheetModal>
  );
}
