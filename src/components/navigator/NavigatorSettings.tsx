/**
 * NavigatorSettings — 设置 → 黑猫区（F6 Batch3 终段，落位已拍板）。
 *
 * 三块：人格管理（内置 3 + 自定义，切换=开/恢复该人格今日会话）·
 * 人格生成器（**仅有 Key 可见**；偏好 chips + 自由描述 → AI 生成 → 预览可改再保存；
 * 头像 = 剪影集默认 + 可选本地上传裁切，local-only）· 记事本（原子记忆查看/编辑/删除/置顶）。
 * 另含手动归档（compact 主泵的手动入口备份）。
 */
import { useEffect, useRef, useState } from 'react';
import { snapshotFile } from '@/utils/imageCrop';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { DiamondMarkIcon, NotebookIcon } from '@/components/settingsIcons';
import { useNavigatorStore } from '@/store/navigator';
import { getAIConfig, getDeliberateAIConfig } from '@/utils/aiClient';
import { getProviderConfig, DEFAULT_PROVIDER } from '@/utils/aiProviders';
import { ModelPickerSheet } from '@/components/ai/ModelPickerSheet';
import { finalizeStaleSessions } from '@/utils/navigatorMemory';
import { mergedNavigatorPresets } from '@/constants/navigatorPresets';
import { RECORDS_LEVELS, RECORDS_LEVEL_DESC, RECORDS_LEVEL_LABELS, recordsLevelOf, recordsLevelPatch } from '@/utils/navigatorBriefing';
import { MANUAL_TEMPERAMENTS, TEMPERAMENT_DESC, TEMPERAMENT_LABELS, TEMPERAMENT_MODE_LABELS, TEMPERAMENT_MODES, manualTemperamentFrom, temperamentModeOf, temperamentSettingOf } from '@/utils/navigatorPace';
import { usePaceReadout } from './usePaceReadout';
import { CONTEXT_SIZES, CONTEXT_SIZE_DESC, CONTEXT_SIZE_LABELS, contextSizeOf } from '@/utils/navigatorThread';
import { webSearchDesc, webSearchState } from '@/utils/navigatorWeb';
import { ALERT_WHEN, alertPrefsOf } from '@/utils/ledgerAlerts';
import { TONE_WORDS, closedGenerator, usePersonaEditor } from './usePersonaEditor';
import { Toggle } from '@/components/Toggle';
import { InfoLine } from '@/components/settings/InfoHint';
import { SETTING_INFO } from '@/components/settings/settingInfo';
import { PresetAvatar, PRESET_GLYPH_IDS } from './PresetAvatar';
import { NavigatorNotebook } from './NavigatorNotebook';
import { ImageCropDialog } from '@/components/ImageCropDialog';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { LedgerAlertPrefs, NavigatorPreset } from '@/types';

// 编辑器的状态与动作在 usePersonaEditor（第 30 批 b：新版设置页共用）

const ROW_TITLE = 'text-sm font-semibold text-gray-700 dark:text-gray-200';
const FIELD_TITLE = 'text-xs text-gray-400 dark:text-gray-500';

export const NavigatorSettings = () => {
  const { settings, updateSettings } = useAppStore(useShallow(s => ({ settings: s.settings, updateSettings: s.updateSettings })));
  const recordsLevel = recordsLevelOf(settings);
  const temperament = temperamentSettingOf(settings);
  const pace = usePaceReadout();
  const contextSize = contextSizeOf(settings);
  const web = webSearchState(settings);
  const alerts = alertPrefsOf(settings);
  const setAlerts = (patch: Partial<LedgerAlertPrefs>) => updateSettings({ ledgerAlert: { ...settings.ledgerAlert, ...patch } });
  const nav = useNavigatorStore();
  const hasAI = !!getAIConfig(settings);
  const activeId = nav.activePreset().id;
  const activePresetName = nav.activePreset().name;

  const { gen, setGen, openEditor, editingBuiltin, runGenerate, runExamples, savePreset } = usePersonaEditor();
  // 深思熟虑档选择面板（与设置页共用 ModelPickerSheet，列表读 aiProfiles 缓存）
  const [pickerOpen, setPickerOpen] = useState(false);
  const [notebookOpen, setNotebookOpen] = useState(false);
  // 对话模型是副入口：默认收起，不跟人格/记事本抢注意力
  const [modelCardOpen, setModelCardOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'preset'; id: string; label: string } | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [archiveDone, setArchiveDone] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void nav.loadPresets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 人格（影子行覆盖内置后去重） ──

  const allPresets: NavigatorPreset[] = mergedNavigatorPresets(nav.presets);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    await nav.deletePreset(deleteTarget.id);
    setDeleteTarget(null);
  };

  const runArchive = async () => {
    setArchiving(true);
    setArchiveDone(null);
    const last = await finalizeStaleSessions();
    setArchiving(false);
    setArchiveDone(last ? '已归档，最近摘要：' + last.summary.slice(0, 40) + '…' : '没有待归档的会话');
  };

  const chip = (active: boolean) =>
    `rounded-full px-3 py-1.5 text-xs font-medium transition ${active
      ? 'bg-primary text-white shadow-sm shadow-primary/20'
      : 'border border-gray-200 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'}`;

  return (
    <div className="space-y-5">
      {/* ── 拟真增强 ── */}
      <InfoLine
        className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700"
        title="拟真增强"
        titleClassName={ROW_TITLE}
        info={SETTING_INFO.navigatorImmersive}
        control={<Toggle checked={!!settings.navigatorImmersive} onChange={(v) => updateSettings({ navigatorImmersive: v })} aria-label="拟真增强" />}
      />

      {/* ── 联网搜索（第 38 批 e；第 38 批 q 起用各家自带的联网）：在用的服务商都不带联网时开关是灰的 ── */}
      <InfoLine
        className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700"
        testId="web-search"
        title="联网搜索"
        titleClassName={ROW_TITLE}
        info={web.available ? `${webSearchDesc(web)}。` : undefined}
        control={<Toggle checked={web.on} disabled={!web.available} onChange={(v) => updateSettings({ navigatorWebSearch: v })} aria-label="联网搜索" />}
      >
        {/* 用不了的原因直接写出来（开关是灰的，得说清为什么） */}
        {!web.available && <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{webSearchDesc(web)}。</p>}
      </InfoLine>

      {/* ── 愿望进度的主动提议（PRD_V2.6 §8）──
          关掉之后它照旧读得到愿望（聊天时能自然接话），只是不再弹确认卡 */}
      <InfoLine
        className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700"
        title="主动提议更新愿望进度"
        titleClassName={ROW_TITLE}
        info={SETTING_INFO.wishAgentProposals}
        control={<Toggle checked={settings.wishAgentProposals !== false} onChange={(v) => updateSettings({ wishAgentProposals: v })} aria-label="主动提议更新愿望进度" />}
      />

      {/* ── 助手找你（第二批 C）：和提醒设置里那个是同一个开关 ── */}
      <InfoLine
        className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700"
        title="主动找你"
        titleClassName={ROW_TITLE}
        info={SETTING_INFO.navigatorPush(activePresetName)}
        control={<Toggle checked={settings.navigatorPushEnabled !== false} onChange={(v) => updateSettings({ navigatorPushEnabled: v })} aria-label="主动找你" />}
      >
        {!settings.notificationsEnabled && <p className="mt-0.5 text-xs leading-relaxed text-amber-600 dark:text-amber-400">要先在「通知提醒」里打开每日提醒。</p>}
      </InfoLine>

      {/* ── 预算提醒（第 38 批 t）── */}
      {settings.ledgerEnabled !== false && (
        <div className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700" data-testid="budget-alert-prefs">
          <InfoLine
            title="预算提醒"
            titleClassName={ROW_TITLE}
            info={SETTING_INFO.ledgerAlert(activePresetName)}
            control={<Toggle checked={alerts.on} onChange={(v) => setAlerts({ on: v })} aria-label="预算提醒" />}
          />
          {alerts.on && (
            <div className="mt-3 space-y-3 border-t border-gray-100 pt-3 dark:border-gray-700/60">
              <div className="flex flex-wrap gap-2" role="group" aria-label="什么时候说">
                {[...ALERT_WHEN, { key: 'push' as const, label: '也发通知' }].map((w) => (
                  <button key={w.key} type="button" aria-pressed={alerts[w.key]} onClick={() => setAlerts({ [w.key]: !alerts[w.key] })}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold ${alerts[w.key] ? 'bg-primary text-white' : 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300'}`}>
                    {w.label}
                  </button>
                ))}
              </div>
              {alerts.push && (
                <p className={`text-xs leading-relaxed ${settings.notificationsEnabled ? 'text-gray-500 dark:text-gray-400' : 'text-amber-600 dark:text-amber-400'}`}>
                  {settings.notificationsEnabled ? '通知里会写出花了多少，锁屏上看得见。' : '要先在「通知提醒」里打开每日提醒，通知才发得出来。'}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── 人格管理 ── */}
      <InfoLine
        className="pb-2 border-b border-gray-200 dark:border-gray-700/80"
        as="h4"
        lead={<span aria-hidden className="text-gray-500 dark:text-gray-300"><DiamondMarkIcon className="h-[18px] w-[18px]" /></span>}
        title="人格"
        titleClassName="text-sm font-bold text-gray-800 dark:text-white tracking-wide"
        info={SETTING_INFO.personas}
      />
      {/* ── 画像自动更新 / 参考我的记录（第 33 批）── */}
      <div className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700" data-testid="profile-auto">
        <InfoLine
          title="画像自动更新"
          titleClassName={ROW_TITLE}
          info={SETTING_INFO.navigatorProfileAuto}
          control={<Toggle checked={settings.navigatorProfileAuto !== false} onChange={(v) => updateSettings({ navigatorProfileAuto: v })} aria-label="画像自动更新" />}
        />
        {settings.navigatorProfileAuto !== false && (
          <InfoLine
            className="mt-3 border-t border-gray-100 pt-3 dark:border-gray-700/60"
            title="画像参考我的记录"
            titleClassName={ROW_TITLE}
            info={SETTING_INFO.navigatorProfileFromRecords}
            control={<Toggle checked={settings.navigatorProfileFromRecords !== false} onChange={(v) => updateSettings({ navigatorProfileFromRecords: v })} aria-label="画像参考我的记录" />}
          >
            {recordsLevel === 'off' && <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">「让助手了解你的记录」关着，这一项不生效。</p>}
          </InfoLine>
        )}
      </div>
      {/* ── 记忆按人格隔离（第 23 批）── */}
      <InfoLine
        className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700"
        title="记忆按人格隔离"
        titleClassName={ROW_TITLE}
        info={SETTING_INFO.navigatorMemoryIsolated}
        control={<Toggle checked={!!settings.navigatorMemoryIsolated} onChange={(v) => updateSettings({ navigatorMemoryIsolated: v })} aria-label="记忆按人格隔离" />}
      />
      {/* ── 对话记多长（第 38 批 · 连续上下文）：跨天不断，超出的最早一段收成前情提要；聊天记录本身不删 ── */}
      <div className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700" data-testid="context-size">
        <InfoLine title="对话记多长" titleClassName={ROW_TITLE} info={SETTING_INFO.navigatorContextSize} />
        <div className="mt-2 flex gap-1.5" role="radiogroup" aria-label="对话记多长">
          {CONTEXT_SIZES.map((v) => {
            const on = contextSize === v;
            return (
              <button key={v} type="button" role="radio" aria-checked={on} title={CONTEXT_SIZE_DESC[v]} onClick={() => updateSettings({ navigatorContextSize: v })}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${on ? 'bg-primary text-white' : 'border border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300'}`}>
                {CONTEXT_SIZE_LABELS[v]}
              </button>
            );
          })}
        </div>
      </div>
      {/* ── 显示「想起了几件事」（第 38 批：默认不显示）── */}
      <InfoLine
        className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700"
        title="显示「想起了几件事」"
        titleClassName={ROW_TITLE}
        info={SETTING_INFO.navigatorShowRecall}
        control={<Toggle checked={!!settings.navigatorShowRecall} onChange={(v) => updateSettings({ navigatorShowRecall: v })} aria-label="显示想起了几件事" />}
      />
      {/* ── 性格（第 36 批 · LIVE MODE）：对用户只开这一个分档 ── */}
      <div className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700" data-testid="temperament">
        <InfoLine title="性格" titleClassName={ROW_TITLE} info={SETTING_INFO.navigatorTemperament} />
        {/* 两项：自适应 / 手动调整；点了手动才出三档（第一次切过去先选自适应此刻落在的那一档） */}
        <div className="mt-2 flex gap-1.5" role="radiogroup" aria-label="性格">
          {TEMPERAMENT_MODES.map((m) => {
            const on = temperamentModeOf(temperament) === m;
            return (
              <button key={m} type="button" role="radio" aria-checked={on}
                onClick={() => updateSettings({ navigatorTemperament: m === 'auto' ? 'auto' : manualTemperamentFrom(temperament) })}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${on ? 'bg-primary text-white' : 'border border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300'}`}>
                {TEMPERAMENT_MODE_LABELS[m]}
              </button>
            );
          })}
        </div>
        {temperament !== 'auto' && (
          <div className="mt-2 flex gap-1.5 border-t border-gray-100 pt-2 dark:border-gray-700/60" role="radiogroup" aria-label="手动调整" data-testid="temperament-manual">
            {MANUAL_TEMPERAMENTS.map((v) => {
              const on = temperament === v;
              return (
                <button key={v} type="button" role="radio" aria-checked={on} title={TEMPERAMENT_DESC[v]} onClick={() => updateSettings({ navigatorTemperament: v })}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${on ? 'bg-primary text-white' : 'border border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300'}`}>
                  {TEMPERAMENT_LABELS[v]}
                </button>
              );
            })}
          </div>
        )}
        {/* 自适应（第 38 批 p）：现在摸到哪了、凭什么，以及从头再摸 */}
        {temperament === 'auto' && (
          <div className="mt-3 border-t border-gray-100 pt-3 dark:border-gray-700/60" data-testid="pace-readout">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-gray-700 dark:text-gray-200">现在：{pace.readout.bandLabel}{pace.readout.exploring ? ' · 还在摸索' : ''}</span>
              <button type="button" onClick={pace.reset}
                className="shrink-0 rounded-full border border-gray-200 px-2.5 py-1 text-[11px] font-bold text-gray-500 dark:border-gray-700 dark:text-gray-300">
                重新摸索
              </button>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400" role="status">{pace.resetDone ? '已清零。' : ''}{pace.readout.summary}</p>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs leading-relaxed text-gray-400 dark:text-gray-500">
              {pace.readout.channels.map((c) => <span key={c.id} className="whitespace-nowrap">{c.label}：{c.text}</span>)}
            </p>
          </div>
        )}
      </div>
      {/* ── 走神（第 26 批 · 联想）：闲聊时偶尔顺口想起一条不那么相关的旧事 ── */}
      <div className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700" data-testid="daydream">
        <InfoLine title="走神" titleClassName={ROW_TITLE} info={SETTING_INFO.navigatorDaydream} />
        <div className="mt-2 flex gap-1.5">
          {([['off', '不走神'], ['sometimes', '偶尔'], ['often', '经常']] as const).map(([v, label]) => {
            const on = (settings.navigatorDaydream ?? 'sometimes') === v;
            return (
              <button key={v} type="button" aria-pressed={on} onClick={() => updateSettings({ navigatorDaydream: v })}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${on ? 'bg-primary text-white' : 'border border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300'}`}>
                {label}
              </button>
            );
          })}
        </div>
      </div>
      {/* ── 让助手了解你的记录（第 25 批 · 用户简报；第 35 批 f 改三档）── */}
      <div className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700" data-testid="records-level">
        <InfoLine title="让助手了解你的记录" titleClassName={ROW_TITLE} info={SETTING_INFO.navigatorBriefing} />
        <div className="mt-2 flex gap-1.5" role="radiogroup" aria-label="让助手了解你的记录">
          {RECORDS_LEVELS.map((v) => {
            const on = recordsLevel === v;
            return (
              <button key={v} type="button" role="radio" aria-checked={on} title={RECORDS_LEVEL_DESC[v]} onClick={() => updateSettings(recordsLevelPatch(v))}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${on ? 'bg-primary text-white' : 'border border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300'}`}>
                {RECORDS_LEVEL_LABELS[v]}
              </button>
            );
          })}
        </div>
      </div>
      {/* ── 实验：原生工具调用（第 28 批 · PRD §24.10.4，默认关）── */}
      <InfoLine
        className="rounded-xl border border-dashed border-gray-300 px-4 py-3 dark:border-gray-600"
        testId="native-tools"
        title="实验：原生工具调用"
        titleClassName={ROW_TITLE}
        info={SETTING_INFO.navigatorNativeTools}
        control={<Toggle checked={!!settings.navigatorNativeTools} onChange={(v) => updateSettings({ navigatorNativeTools: v })} aria-label="实验：原生工具调用" />}
      />
      <div className="space-y-2">
        {allPresets.map((p) => (
          <div key={p.id} className={`flex items-center gap-3 rounded-xl border-2 px-3 py-2.5 transition ${activeId === p.id ? 'border-primary/60 bg-primary/5 dark:bg-primary/10' : 'border-gray-200 dark:border-gray-700'}`}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <PresetAvatar avatar={p.avatar} className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-bold text-gray-800 dark:text-white">{p.name}</span>
                {p.isBuiltin && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-400 dark:bg-gray-700 dark:text-gray-400">内置</span>}
                {activeId === p.id && <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary">当前</span>}
              </div>
              <p className="mt-0.5 truncate text-xs text-gray-400 dark:text-gray-500">{p.personaPrompt.replace(/^你是「[^」]*」—*/, '').slice(0, 40)}…</p>
            </div>
            {activeId !== p.id && (
              <button type="button" onClick={() => void nav.switchPreset(p.id)}
                className="shrink-0 rounded-full border border-primary/40 px-3 py-1 text-xs font-semibold text-primary hover:bg-primary/10">
                切换
              </button>
            )}
            {!p.isBuiltin ? (
              <>
                <button type="button" onClick={() => openEditor(p)} aria-label={`编辑 ${p.name}`}
                  className="shrink-0 rounded p-1 text-xs text-gray-400 hover:text-primary">编辑</button>
                <button type="button" onClick={() => setDeleteTarget({ kind: 'preset', id: p.id, label: p.name })} aria-label={`删除 ${p.name}`}
                  className="shrink-0 rounded p-1 text-xs text-gray-400 hover:text-red-400">删除</button>
              </>
            ) : nav.presets.some((c) => c.id === p.id) && (
              // 内置人格的"影子行"（个性化头像等覆盖）——删除影子即恢复默认
              <button type="button" onClick={() => void nav.deletePreset(p.id).then(() => nav.loadPresets())} aria-label={`恢复 ${p.name} 默认`}
                className="shrink-0 rounded p-1 text-xs text-gray-400 hover:text-primary">恢复默认</button>
            )}
          </div>
        ))}
      </div>

      {/* 生成器入口：仅有 Key 可见（已拍板） */}
      {hasAI ? (
        !gen.open && (
          <button type="button" onClick={() => openEditor()}
            className="w-full rounded-xl border-2 border-dashed border-gray-300 px-4 py-3 text-sm font-semibold text-gray-500 transition hover:border-primary/50 hover:text-primary dark:border-gray-600 dark:text-gray-400">
            ＋ 新建人格（AI 生成）
          </button>
        )
      ) : (
        <p className="text-xs text-gray-400 dark:text-gray-500">配置 AI 密钥后可创建自定义人格。</p>
      )}

      {/* ── 生成器 ── */}
      {gen.open && (
        <div className="space-y-3 rounded-2xl border border-gray-200 bg-gray-50/70 p-4 dark:border-gray-700 dark:bg-gray-800/60">
          <div className="flex items-center justify-between">
            <h5 className="text-sm font-bold text-gray-800 dark:text-white">{gen.editId ? '编辑人格' : '新建人格'}</h5>
            <button type="button" onClick={() => setGen(closedGenerator)} aria-label="关闭" className="text-gray-400 hover:text-gray-600">✕</button>
          </div>
          <input
            value={gen.name}
            onChange={(e) => setGen((s) => ({ ...s, name: e.target.value }))}
            placeholder="名字（如：白手套 / 老班长…）"
            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          />
          {/* 头像：剪影集 + 本地上传（local-only） */}
          <div>
            <InfoLine className="mb-1.5" title="头像" titleClassName={FIELD_TITLE} info={SETTING_INFO.personaAvatar} />
            <div className="flex flex-wrap items-center gap-2">
              {PRESET_GLYPH_IDS.map((g) => (
                <button key={g} type="button" onClick={() => setGen((s) => ({ ...s, avatar: g }))} aria-label={`剪影 ${g}`}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${gen.avatar === g ? 'bg-primary text-white' : 'bg-gray-100 text-gray-400 dark:bg-gray-700'}`}>
                  <PresetAvatar avatar={g} className="h-5 w-5" />
                </button>
              ))}
              {gen.avatar.startsWith('data:') && (
                <span className="flex h-9 w-9 items-center justify-center rounded-lg ring-2 ring-primary">
                  <PresetAvatar avatar={gen.avatar} className="h-8 w-8" />
                </span>
              )}
              <button type="button" onClick={() => fileRef.current?.click()}
                className="rounded-lg border border-dashed border-gray-300 px-2.5 py-2 text-xs text-gray-400 hover:border-primary/50 hover:text-primary dark:border-gray-600">
                上传
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void snapshotFile(f).then(setCropFile).catch(() => setCropFile(f)); }} />
            </div>
          </div>
          {!gen.editId && (
            <>
              <input
                value={gen.callUser}
                onChange={(e) => setGen((s) => ({ ...s, callUser: e.target.value }))}
                placeholder="它怎么称呼你？（可空，如：老板 / 小朋友）"
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              />
              <div>
                <div className="mb-1.5 text-xs text-gray-400 dark:text-gray-500">语气关键词（多选）</div>
                <div className="flex flex-wrap gap-1.5">
                  {TONE_WORDS.map((w) => (
                    <button key={w} type="button" className={chip(gen.toneWords.includes(w))}
                      onClick={() => setGen((s) => ({ ...s, toneWords: s.toneWords.includes(w) ? s.toneWords.filter((x) => x !== w) : [...s.toneWords, w] }))}>
                      {w}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                value={gen.freeText}
                onChange={(e) => setGen((s) => ({ ...s, freeText: e.target.value }))}
                placeholder="自由描述（可空）：口头禅、背景设定、想避免的说话方式…"
                rows={2}
                className="w-full resize-none rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              />
              <button type="button" disabled={gen.generating} onClick={() => void runGenerate()}
                className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white shadow-sm shadow-primary/30 disabled:opacity-50">
                {gen.generating ? '生成中…' : gen.personaPrompt ? '换一版' : 'AI 生成人格设定'}
              </button>
            </>
          )}
          {(gen.personaPrompt || gen.editId) && (
            <>
              <div className="text-xs text-gray-400 dark:text-gray-500">人格设定</div>
              <textarea
                value={gen.personaPrompt}
                onChange={(e) => setGen((s) => ({ ...s, personaPrompt: e.target.value }))}
                rows={5}
                className="w-full resize-none rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm leading-relaxed outline-none focus:border-primary dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              />
              <div className="space-y-1.5" data-persona-examples>
                <InfoLine
                  title="口吻示例"
                  titleClassName={FIELD_TITLE}
                  info={SETTING_INFO.personaExamples}
                  control={hasAI ? (
                    <button type="button" disabled={gen.examplesBusy || !gen.personaPrompt.trim()} onClick={() => void runExamples()}
                      className="text-xs font-bold text-primary disabled:opacity-40">
                      {gen.examplesBusy ? '写着…' : '让 AI 写三句'}
                    </button>
                  ) : undefined}
                />
                <textarea
                  value={gen.examples}
                  onChange={(e) => setGen((s) => ({ ...s, examples: e.target.value }))}
                  aria-label="口吻示例"
                  rows={3}
                  placeholder={'嗯，我在听。\n书架第三排，慢慢找。'}
                  className="w-full resize-none rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm leading-relaxed outline-none focus:border-primary dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                />
              </div>
              {/* 相处方式（第 25 批）：督促型会提「断了 / 没做」的事，陪伴型只提好事和快到的事；生成设定时也按它写 */}
              <div className="space-y-1.5" data-persona-coach>
                <InfoLine title="相处方式" titleClassName={FIELD_TITLE} info={SETTING_INFO.personaCoach} />
                <div className="flex gap-1.5">
                  <button type="button" className={chip(gen.coach === 'accompany')} onClick={() => setGen((s) => ({ ...s, coach: 'accompany' }))}>陪伴型</button>
                  <button type="button" className={chip(gen.coach === 'push')} onClick={() => setGen((s) => ({ ...s, coach: 'push' }))}>督促型</button>
                </div>
              </div>
              {!editingBuiltin && (
                <div className="space-y-1.5" data-persona-know-since>
                  <InfoLine title="认识你多久了" titleClassName={FIELD_TITLE} info={SETTING_INFO.personaKnowSince} />
                  <div className="flex gap-1.5">
                    <button type="button" className={chip(gen.knowSince === 'always')} onClick={() => setGen((s) => ({ ...s, knowSince: 'always' }))}>一直都在</button>
                    <button type="button" className={chip(gen.knowSince === 'fresh')} onClick={() => setGen((s) => ({ ...s, knowSince: 'fresh' }))}>刚认识</button>
                  </div>
                </div>
              )}
              {!editingBuiltin && (
                <div className="space-y-2" data-persona-traits>
                  <InfoLine title="喜好" titleClassName={FIELD_TITLE} info={SETTING_INFO.personaTraits} />
                  {([['likes', '喜欢'], ['dislikes', '讨厌'], ['habits', '小习惯']] as const).map(([k, label]) => (
                    <label key={k} className="flex items-center gap-2">
                      <span className="w-12 shrink-0 text-xs font-bold text-gray-500 dark:text-gray-400">{label}</span>
                      <input
                        value={gen[k]}
                        onChange={(e) => setGen((s) => ({ ...s, [k]: e.target.value }))}
                        aria-label={`${label}（用「、」隔开）`}
                        placeholder={k === 'likes' ? '晒太阳、热可可' : k === 'dislikes' ? '下雨、闹钟' : '下雨天话变少'}
                        className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                      />
                    </label>
                  ))}
                </div>
              )}
            </>
          )}
          {gen.error && <p className="text-xs text-red-400">{gen.error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => void savePreset()} disabled={!gen.personaPrompt.trim() || !gen.name.trim()}
              className="flex-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">
              保存
            </button>
            <button type="button" onClick={() => setGen(closedGenerator)}
              className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm text-gray-500 dark:border-gray-700 dark:text-gray-300">
              取消
            </button>
          </div>
        </div>
      )}

      {/* ── 记事本（弹窗；含 AI 维护的用户画像 + 原子记忆） ── */}
      <InfoLine
        className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700"
        lead={<span aria-hidden className="text-gray-700 dark:text-gray-200"><NotebookIcon className="h-4 w-4" /></span>}
        title="记事本"
        titleClassName={ROW_TITLE}
        info={SETTING_INFO.navigatorNotebook}
        control={
          <button type="button" onClick={() => setNotebookOpen(true)}
            className="rounded-full border border-primary/40 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10">
            打开
          </button>
        }
      />

      {/* ── 手动归档（compact 主泵手动入口） ── */}
      <InfoLine
        className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-700"
        title="整理旧对话"
        titleClassName={ROW_TITLE}
        info={SETTING_INFO.navigatorArchive}
        control={
          <button type="button" disabled={archiving} onClick={() => void runArchive()}
            className="rounded-full border border-primary/40 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10 disabled:opacity-50">
            {archiving ? '整理中…' : '整理'}
          </button>
        }
      />
      {archiveDone && <p className="text-xs text-gray-400 dark:text-gray-500">{archiveDone}</p>}

      {/* ── 对话模型（副入口，默认收起）──
          正式入口在「设置 → AI 服务 → 模型分档」；这里留一个就近快捷位，
          按用户口径放在助手区最下方并默认折叠，不占日常视线。 */}
      <div className="rounded-xl border border-gray-200 dark:border-gray-700">
        <button
          type="button"
          onClick={() => setModelCardOpen((v) => !v)}
          aria-expanded={modelCardOpen}
          className="flex w-full items-center gap-2 px-4 py-3 text-left"
        >
          <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">对话模型</span>
          <span className="min-w-0 flex-1 truncate text-xs text-gray-400 dark:text-gray-500">
            {settings.assistantModel?.trim()
              ? `${getProviderConfig(settings.assistantProvider ?? settings.summaryApiProvider ?? DEFAULT_PROVIDER).label} · ${settings.assistantModel.trim()}`
              : '跟随深思熟虑档'}
          </span>
          <span aria-hidden className={`shrink-0 text-gray-400 transition-transform ${modelCardOpen ? 'rotate-180' : ''}`}>▾</span>
        </button>
        {modelCardOpen && (
        <div className="border-t border-gray-200 px-4 py-3 dark:border-gray-700">
        {hasAI ? (
          <div className="space-y-2">
            {/* 折叠头整行是按钮，「!」放不进去，挂在展开后的第一行 */}
            <InfoLine title="单独给助手挑一个模型" titleClassName={FIELD_TITLE} info={SETTING_INFO.assistantModel} />
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="flex w-full items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
            >
              <span className="min-w-0 flex-1 truncate text-left">
                {settings.assistantModel?.trim()
                  ? `${getProviderConfig(settings.assistantProvider ?? settings.summaryApiProvider ?? DEFAULT_PROVIDER).label} · ${settings.assistantModel}`
                  : `跟随深思熟虑档（${getDeliberateAIConfig(settings)?.model ?? '未配置'}）`}
              </span>
              <span className="shrink-0 text-xs font-bold text-primary">选择模型 ›</span>
            </button>
            {settings.assistantModel && (
              <button
                type="button"
                onClick={() => updateSettings({ assistantModel: undefined, assistantProvider: undefined })}
                className="text-xs font-semibold text-primary"
              >
                恢复跟随深思熟虑档
              </button>
            )}
            <ModelPickerSheet mode="assistant" isOpen={pickerOpen} onClose={() => setPickerOpen(false)} />
          </div>
        ) : (
          <p className="text-xs text-gray-500 dark:text-gray-400">先在「AI 服务」里填好 API Key，这里才能选模型。</p>
        )}
        </div>
        )}
      </div>

      {/* 上传裁切（复用全站头像管线，输出 dataUrl，local-only） */}
      <ImageCropDialog
        isOpen={!!cropFile}
        file={cropFile}
        title="调整人格头像"
        onCancel={() => setCropFile(null)}
        onConfirm={(dataUrl) => { setGen((s) => ({ ...s, avatar: dataUrl })); setCropFile(null); }}
      />
      <ConfirmDialog
        isOpen={!!deleteTarget}
        tone="danger"
        title={`删除人格「${deleteTarget?.label ?? ''}」？`}
        description="它的历史会话仍会保留。"
        confirmText="删除"
        cancelText="取消"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
      <NavigatorNotebook isOpen={notebookOpen} onClose={() => setNotebookOpen(false)} />
    </div>
  );
};
