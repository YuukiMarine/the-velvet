/** 助手：人格名册、聊天、记忆、主动找你、预算提醒、进阶（对话模型 / 原生工具试验） */
import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import { getAIConfig, getDeliberateAIConfig } from '@/utils/aiClient';
import { getProviderConfig, DEFAULT_PROVIDER } from '@/utils/aiProviders';
import { finalizeStaleSessions } from '@/utils/navigatorMemory';
import { mergedNavigatorPresets, resolveNavigatorPreset } from '@/constants/navigatorPresets';
import { PresetAvatar } from '@/components/navigator/PresetAvatar';
import { NavigatorNotebook } from '@/components/navigator/NavigatorNotebook';
import { usePersonaEditor } from '@/components/navigator/usePersonaEditor';
import { usePaceReadout } from '@/components/navigator/usePaceReadout';
import { ModelPickerSheet } from '@/components/ai/ModelPickerSheet';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RECORDS_LEVELS, RECORDS_LEVEL_DESC, RECORDS_LEVEL_LABELS, recordsLevelOf, recordsLevelPatch } from '@/utils/navigatorBriefing';
import { MANUAL_TEMPERAMENTS, TEMPERAMENT_DESC, TEMPERAMENT_LABELS, TEMPERAMENT_MODE_LABELS, TEMPERAMENT_MODES, manualTemperamentFrom, temperamentModeOf, temperamentSettingOf } from '@/utils/navigatorPace';
import { CONTEXT_SIZES, CONTEXT_SIZE_DESC, CONTEXT_SIZE_LABELS, contextSizeOf } from '@/utils/navigatorThread';
import { webSearchDesc, webSearchState } from '@/utils/navigatorWeb';
import { ALERT_LIMITS, ALERT_WHEN, alertPrefsOf } from '@/utils/ledgerAlerts';
import type { LedgerAlertPrefs, NavigatorPreset } from '@/types';
import { Btn, Card, Chip, ChipRow, Choice, ChoiceList, IconKey, LinkValue, Note, Row, Say, Segmented, Toggle } from '../kit';
import { DayTrack } from '../dayTrack';
import { useSettingsNav } from '../nav';
import { PersonaSheet } from './PersonaSheet';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';

const useSettings = () => useAppStore(useShallow((s) => ({ settings: s.settings, updateSettings: s.updateSettings })));
/** 要先打开每日提醒，手机上的通知才发得出来 */
const NeedNotif = ({ children }: { children: string }) => {
  const nav = useSettingsNav();
  return <Note tone="warn" action={<Btn small tone="soft" onClick={() => nav.open('notifications', { row: 'notificationsEnabled' })}>去打开</Btn>}>{children}</Note>;
};

const PersonasCard = ({ hasAI, index }: { hasAI: boolean; index: number }) => {
  const { settings } = useSettings(), presets = useNavigatorStore((s) => s.presets), nav = useSettingsNav(), editor = usePersonaEditor();
  const [doomed, setDoomed] = useState<NavigatorPreset | null>(null);
  // 和 store.activePreset() 同一个解析（自定义人格缺失时回落到第一位内置的），直接用订阅到的设置和名册算，换人格立刻跟上
  const now = resolveNavigatorPreset(settings.navigatorPresetId, presets);
  const store = useNavigatorStore.getState;
  const blurb = (p: NavigatorPreset) => p.personaPrompt.replace(/^你是「[^」]*」—*/, '').replace(/\s+/g, ' ').slice(0, 60);
  const side = (p: NavigatorPreset) => !p.isBuiltin
    ? <><IconKey name="pen" label={`编辑 ${p.name}`} onTap={() => editor.openEditor(p)} /><IconKey name="trash" label={`删除 ${p.name}`} onTap={() => setDoomed(p)} /></>
    // 内置人格的「影子行」（换过头像等）：删掉影子就恢复默认
    : presets.some((c) => c.id === p.id) ? <IconKey name="refresh" label={`恢复 ${p.name} 默认`} onTap={() => void store().deletePreset(p.id).then(() => store().loadPresets())} /> : undefined;
  return (
    <Card title="人格" meta={now.name} index={index}>
      <Row id="navigatorPersonas">
        <div className="cg-stack">
          <Say>点一下就换人格，会开启（或恢复）它今天的对话。能力不变，变的只是性格和嘴。</Say>
          <ChoiceList label="人格">
            {mergedNavigatorPresets(presets).map((p) => (
              <Choice key={p.id} on={now.id === p.id} onPick={() => { if (now.id !== p.id) void store().switchPreset(p.id); }} aria={`${p.name}${now.id === p.id ? '（当前）' : ''}`} attrs={{ 'data-persona-card': p.id }}
                label={p.name} tag={p.isBuiltin ? '内置' : undefined} desc={blurb(p)} side={side(p)} art={<PresetAvatar avatar={p.avatar} className={p.avatar?.startsWith('data:') ? 'h-10 w-10' : 'h-[23px] w-[23px]'} />} />
            ))}
          </ChoiceList>
          {hasAI
            ? <Btn onClick={() => editor.openEditor()}>新建人格（AI 生成）</Btn>
            : <Note action={<Btn small tone="soft" onClick={() => nav.open('ai', { aiJump: true })}>去配置</Btn>}>配好 AI 服务的 Key 之后才能创建自定义人格。</Note>}
        </div>
      </Row>
      <PersonaSheet editor={editor} hasAI={hasAI} />
      <ConfirmDialog isOpen={!!doomed} tone="danger" title={`删除人格「${doomed?.name ?? ''}」？`} description="它的历史会话仍会保留。" confirmText="删除" cancelText="取消"
        onConfirm={() => { if (doomed) void store().deletePreset(doomed.id); setDoomed(null); }} onCancel={() => setDoomed(null)} />
    </Card>
  );
};

/** 自适应：现在摸到哪了、凭什么，以及从头再摸。账在本机，见 navigatorPace */
const PaceReadout = () => {
  const { readout, reset, resetDone } = usePaceReadout();
  return (
    <div className="cg-stack" data-testid="pace-readout">
      <Say><b>现在：{readout.bandLabel}</b>　<span role="status">{resetDone ? '已清零。' : ''}{readout.summary}</span></Say>
      <Say>{readout.channels.map((c) => <span key={c.id} className="mr-3 inline-block whitespace-nowrap">{c.label}：{c.text}</span>)}</Say>
      <div className="cg-acts"><Btn small tone="soft" onClick={reset}>重新摸索</Btn></div>
      <Say>只在这台设备上算，只记次数、不记聊了什么。</Say>
    </div>
  );
};

const ChatCard = ({ index }: { index: number }) => {
  const { settings, updateSettings } = useSettings();
  const records = recordsLevelOf(settings), temper = temperamentSettingOf(settings), web = webSearchState(settings);
  return (
    <Card title="聊天" index={index}>
      <Row id="navigatorImmersive" label="拟真增强" desc="回复像真人打字：一句句冒出来，括号里的颜文字不拆开；低性能模式下自动停用"
        control={<Toggle checked={!!settings.navigatorImmersive} onChange={(v) => updateSettings({ navigatorImmersive: v })} aria-label="拟真增强" />} />
      <Row id="navigatorBriefing" attrs={{ 'data-testid': 'records-level' }} label="让助手了解你的记录" desc={`${RECORDS_LEVEL_LABELS[records]}：${RECORDS_LEVEL_DESC[records]}`}>
        <Segmented ariaLabel="让助手了解你的记录" size="sm" value={records} onChange={(v) => updateSettings(recordsLevelPatch(v))} options={RECORDS_LEVELS.map((v) => ({ value: v, label: RECORDS_LEVEL_LABELS[v], hint: RECORDS_LEVEL_DESC[v] }))} />
      </Row>
      {/* 用各家自带的联网：在用的服务商都不带联网时开关是灰的 */}
      <Row id="navigatorWebSearch" attrs={{ 'data-testid': 'web-search' }} label="联网搜索" desc={webSearchDesc(web)}
        control={<Toggle checked={web.on} disabled={!web.available} onChange={(v) => updateSettings({ navigatorWebSearch: v })} aria-label="联网搜索" />} />
      <Row id="navigatorTemperament" attrs={{ 'data-testid': 'temperament' }} label="性格" desc={`${temper === 'auto' ? '自适应' : `手动调整 · ${TEMPERAMENT_LABELS[temper]}`}：${TEMPERAMENT_DESC[temper]}。读空气不受它管`}>
        <div className="cg-stack">
          {/* 点了手动才出三档；第一次切过去先选自适应此刻落在的那一档 */}
          <Segmented ariaLabel="性格" size="sm" value={temperamentModeOf(temper)} onChange={(m) => updateSettings({ navigatorTemperament: m === 'auto' ? 'auto' : manualTemperamentFrom(temper) })} options={TEMPERAMENT_MODES.map((m) => ({ value: m, label: TEMPERAMENT_MODE_LABELS[m] }))} />
          {temper === 'auto' ? <PaceReadout /> : (
            <div data-testid="temperament-manual"><Segmented ariaLabel="手动调整" size="sm" value={temper} onChange={(v) => updateSettings({ navigatorTemperament: v })} options={MANUAL_TEMPERAMENTS.map((v) => ({ value: v, label: TEMPERAMENT_LABELS[v], hint: TEMPERAMENT_DESC[v] }))} /></div>
          )}
        </div>
      </Row>
      <Row id="navigatorDaydream" attrs={{ 'data-testid': 'daydream' }} label="走神" desc="闲聊时偶尔像真人那样想起一件旧事；你心情不好、在倾诉时不会，五轮内不重复">
        <Segmented ariaLabel="走神" size="sm" value={settings.navigatorDaydream ?? 'sometimes'} onChange={(v) => updateSettings({ navigatorDaydream: v })} options={[{ value: 'off', label: '不走神' }, { value: 'sometimes', label: '偶尔' }, { value: 'often', label: '经常' }]} />
      </Row>
      <Row id="wishAgentProposals" label="主动提议更新愿望进度" desc="你提到某个愿望有推进时问一句要不要更新；同一个愿望 6 小时内最多一次，落库永远要你点确认"
        control={<Toggle checked={settings.wishAgentProposals !== false} onChange={(v) => updateSettings({ wishAgentProposals: v })} aria-label="主动提议更新愿望进度" />} />
    </Card>
  );
};

const MemoryCard = ({ index }: { index: number }) => {
  const { settings, updateSettings } = useSettings();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [done, setDone] = useState<string | null>(null);
  const size = contextSizeOf(settings), auto = settings.navigatorProfileAuto !== false;
  const archive = async () => {
    setBusy(true); setDone(null);
    const last = await finalizeStaleSessions();
    setBusy(false);
    setDone(last ? copyFill('已归档，最近摘要：{0}…', last.summary.slice(0, 40)) : copyText('没有待归档的会话'));
  };
  return (
    <Card title="记忆" index={index}>
      <Row id="navigatorNotebook" label="记事本" desc="它记住的关于你的事：长期画像 + 零散记忆，可改可删，只存本机" onClick={() => setOpen(true)} control={<LinkValue>打开</LinkValue>} />
      <Row id="navigatorProfileAuto" label="画像自动更新" desc="开着：聊天收进记忆时，它会按对话更新记事本里的画像（长期目标、偏好与雷区…），锁住的块不动。关掉：画像只有你自己改，它只记零散的事"
        control={<Toggle checked={auto} onChange={(v) => updateSettings({ navigatorProfileAuto: v })} aria-label="画像自动更新" />} />
      {auto && (
        <Row id="navigatorProfileFromRecords" label="画像参考我的记录" desc={recordsLevelOf(settings) === 'off' ? '「让助手了解你的记录」关着，这一项不生效' : '每 5 天按你的愿望、倒计时、宣告卡、做成的大事、坚持的每日任务和本周目标，整理一次「长期目标」和「近况」；偏好与雷区只认你在聊天里亲口说的'}
          control={<Toggle checked={settings.navigatorProfileFromRecords !== false} onChange={(v) => updateSettings({ navigatorProfileFromRecords: v })} aria-label="画像参考我的记录" />} />
      )}
      <Row id="navigatorMemoryIsolated" label="记忆按人格隔离" desc="关着：所有人格共用一本记事本。开着：各记各的，像换了个人；以前没标人格的算「共享」，谁都读得到。关掉不会丢东西"
        control={<Toggle checked={!!settings.navigatorMemoryIsolated} onChange={(v) => updateSettings({ navigatorMemoryIsolated: v })} aria-label="记忆按人格隔离" />} />
      {/* 跨天不断，超出的最早一段收成前情提要；聊天记录本身不删 */}
      <Row id="navigatorContextSize" attrs={{ 'data-testid': 'context-size' }} label="对话记多长" desc={`${CONTEXT_SIZE_LABELS[size]}：${CONTEXT_SIZE_DESC[size]}。过了零点也接着记；超出的最早一段它只记大意。聊天记录本身一直留在这台设备上，往上翻都在`}>
        <Segmented ariaLabel="对话记多长" size="sm" value={size} onChange={(v) => updateSettings({ navigatorContextSize: v })} options={CONTEXT_SIZES.map((v) => ({ value: v, label: CONTEXT_SIZE_LABELS[v], hint: CONTEXT_SIZE_DESC[v] }))} />
      </Row>
      <Row id="navigatorShowRecall" label="显示「想起了几件事」" desc="在回复下面标出这句话用到了哪几条记忆，点开能改、删、别再提。默认不显示"
        control={<Toggle checked={!!settings.navigatorShowRecall} onChange={(v) => updateSettings({ navigatorShowRecall: v })} aria-label="显示想起了几件事" />} />
      <Row id="navigatorArchive" label="整理旧对话" desc="把之前没归档的聊天收进记忆（平时它会自己做）" control={<Btn small tone="soft" disabled={busy} onClick={() => void archive()} ariaLabel="整理旧对话">{busy ? '整理中…' : '整理'}</Btn>}>{done && <Note>{done}</Note>}</Row>
      <NavigatorNotebook isOpen={open} onClose={() => setOpen(false)} />
    </Card>
  );
};

/** 预算提醒：什么时候说、怎么说。数在本机算；没设预算就不会说 */
const BudgetAlertCard = ({ name, index }: { name: string; index: number }) => {
  const { settings, updateSettings } = useSettings(), p = alertPrefsOf(settings);
  const set = (patch: Partial<LedgerAlertPrefs>) => updateSettings({ ledgerAlert: { ...settings.ledgerAlert, ...patch } });
  return (
    <Card title="记账" index={index}>
      <Row id="ledgerAlert" label="预算提醒" desc={`花得快了，${name}会在对话里说一声。设了预算才会说`} control={<Toggle checked={p.on} onChange={(v) => set({ on: v })} aria-label="预算提醒" />} />
      {p.on && (
        <>
          <Row attrs={{ 'data-testid': 'budget-alert-prefs' }} label="什么时候说" desc={`${copyText(ALERT_LIMITS)}。${p.push ? '通知里会写出花了多少，锁屏上看得见。' : ''}`}>
            <ChipRow label="什么时候说">{ALERT_WHEN.map((w) => <Chip key={w.key} on={p[w.key]} onClick={() => set({ [w.key]: !p[w.key] })}>{w.label}</Chip>)}</ChipRow>
          </Row>
          <Row label="怎么说">
            <div className="cg-stack">
              <Segmented ariaLabel="怎么说" size="sm" value={p.push ? 'push' : 'chat'} onChange={(v) => set({ push: v === 'push' })} options={[{ value: 'chat', label: '只在对话里' }, { value: 'push', label: '也发通知' }]} />
              {p.push && !settings.notificationsEnabled && <NeedNotif>要先打开「每日提醒」，通知才发得出来。</NeedNotif>}
            </div>
          </Row>
        </>
      )}
    </Card>
  );
};

export const AssistantSection = () => {
  const { settings, updateSettings } = useSettings(), nav = useSettingsNav(), presets = useNavigatorStore((s) => s.presets);
  const name = resolveNavigatorPreset(settings.navigatorPresetId, presets).name;
  const hasAI = !!getAIConfig(settings), own = settings.assistantModel?.trim();
  const [picking, setPicking] = useState(false);
  useEffect(() => { void useNavigatorStore.getState().loadPresets(); }, []);
  const model = own
    ? `${getProviderConfig(settings.assistantProvider ?? settings.summaryApiProvider ?? DEFAULT_PROVIDER).label} · ${own}`
    : `跟随深思熟虑档${hasAI ? `（${getDeliberateAIConfig(settings)?.model ?? '未配置'}）` : ''}`;
  return (
    <>
      <PersonasCard hasAI={hasAI} index={0} />
      <ChatCard index={1} />
      <MemoryCard index={2} />
      <Card title="主动找你" index={3}>
        <Row id="navigatorPush" label="主动找你" desc={`每天最多一条：约好的事过后问一句结果、认识满一个月这样的日子、好几天没见时说一次想念。锁屏上只写「${name}有话想跟你说」`}
          control={<Toggle checked={settings.navigatorPushEnabled !== false} onChange={(v) => updateSettings({ navigatorPushEnabled: v })} aria-label="主动找你" />}>
          <div className="cg-stack">
            {settings.navigatorPushEnabled !== false && <DayTrack ariaLabel="夜里 22:30 到早上 8:30 不发" bands={[{ from: '22:30', to: '08:30', label: '22:30–08:30 不打扰' }]} />}
            {!settings.notificationsEnabled && <NeedNotif>要先打开「每日提醒」，它才发得出来。</NeedNotif>}
          </div>
        </Row>
      </Card>
      {settings.ledgerEnabled !== false && <BudgetAlertCard name={name} index={4} />}
      <Card title="进阶" index={5}>
        <Row id="assistantModel" label="对话模型" desc={<>只给助手（对话 / 问候 / 人格生成）单独指定，可跨服务商；不影响其它走深思熟虑的功能。<b data-testid="assistant-model-value">现在：{model}</b></>}
          onClick={() => (hasAI ? setPicking(true) : nav.open('ai', { aiJump: true }))} control={<LinkValue>{hasAI ? (own ? '已指定' : '跟随') : '先配 Key'}</LinkValue>}>
          {own && <div className="cg-acts" data-end><Btn small tone="soft" onClick={() => updateSettings({ assistantModel: undefined, assistantProvider: undefined })}>恢复跟随深思熟虑档</Btn></div>}
        </Row>
        <Row id="navigatorNativeTools" attrs={{ 'data-testid': 'native-tools' }} label="实验：原生工具调用" desc="开着：判断要不要开卡、要不要先查你的记录时改用厂商的工具调用接口（最多两步）；回复不受影响，不支持会自动退回。只在 OpenAI 兼容接口上生效"
          control={<Toggle checked={!!settings.navigatorNativeTools} onChange={(v) => updateSettings({ navigatorNativeTools: v })} aria-label="实验：原生工具调用" />} />
      </Card>
      <ModelPickerSheet mode="assistant" isOpen={picking} onClose={() => setPicking(false)} />
    </>
  );
};
