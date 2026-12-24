/**
 * AI 服务的状态与动作：连接（服务商 / Key / 地址 / 测试）、模型分档、余额、用量、诊断。画面在 pages/settings/sections/AIServiceSection。
 * 这些是全 App 共用的——助手、塔罗、记账、战场都走这把钥匙。
 */
import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useAppStore } from '@/store';
import type { ModelPickerMode } from '@/components/ai/ModelPickerSheet';
import {
  AI_PROVIDERS, getProviderConfig, testAIConnection, fetchAvailableModels, cleanApiKey,
  type TestResult, type ApiProvider, DEFAULT_PROVIDER, CUSTOM_PRESETS, type CustomProviderPreset,
} from '@/utils/aiProviders';
import { hostOfUrl } from '@/utils/aiTransport';
import { autoFillVisionPatch, refreshAllProviderModels } from '@/utils/aiModelCatalog';
import {
  getAIConfig, getAssistantAIConfig, getDeliberateAIConfig, getVisionAIConfig, type AIConfig,
} from '@/utils/aiClient';
import { buildAIDiagnostics, readAIDiag, summarizeAIUsage } from '@/utils/aiDiagnostics';
import { balanceEndpoint, fetchProviderBalance, type ProviderBalance } from '@/utils/aiBalance';

export interface TierResult { id: string; label: string; model: string; ok?: boolean; text: string }

// @copy
export function useAIService() {
  const settings = useAppStore(s => s.settings);
  const updateSettings = useAppStore(s => s.updateSettings);

  const [justSaved, setJustSaved] = useState(false);
  const [keyDraft, setKeyDraft] = useState(settings.summaryApiKey ?? '');
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'ok' | 'error'>('idle');
  const [testMessage, setTestMessage] = useState<string>('');
  // 可选模型列表：按当前 provider + Key + baseUrl 从 /models 拉取，拉到就变下拉，
  // 拉不到（网关不支持 / CORS）保持手填输入框兜底
  const [modelFetchStatus, setModelFetchStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [modelFetchMessage, setModelFetchMessage] = useState<string>('');
  // 模型选择面板（四档共用一个 Sheet，靠 mode 区分）
  const [modelPicker, setModelPicker] = useState<ModelPickerMode | null>(null);
  /** 自定义服务商先拉列表、待选模型时的提示 */
  const [customModelNote, setCustomModelNote] = useState('');
  /** 换了 Key / 地址 / 模型 / 协议：上一次的测试结果作废 */
  const resetTest = () => { setTestStatus('idle'); setTestMessage(''); };

  // 一键刷新**所有**已配 Key 的服务商的模型列表，按家落进 aiProfiles[].models
  //（用户口径：重新拉取 = 全 provider 同步更新；不支持 /models 的跳过并注明）。
  // 列表持久化在 settings 里，跨刷新/跨服务商切换都在，深思熟虑档的跨平台下拉直接读它。
  const refreshModels = async () => {
    setModelFetchStatus('loading');
    setModelFetchMessage('');
    const out = await refreshAllProviderModels(settings, keyDraft);
    if (!out) {
      setModelFetchStatus('error');
      setModelFetchMessage('还没有任何服务商配好 Key');
      return;
    }
    // 视觉档空缺 + 表里识别到能看图的模型 → 自动填上（用户口径：表更新完就直接填）
    const auto = autoFillVisionPatch(settings, out.profiles);
    updateSettings({ aiProfiles: out.profiles, ...(auto?.patch ?? {}) });
    setModelFetchStatus(out.okParts.length ? 'ok' : 'error');
    setModelFetchMessage([
      out.okParts.length ? `已更新：${out.okParts.join('、')}` : '',
      out.skipped.length ? `跳过：${out.skipped.join('；')}` : '',
      auto ? `视觉档原来空着，已自动填入 ${auto.label}（可在「视觉」档更换或停用）` : '',
      out.stale.length ? `这些档在用的模型已不在官方最新列表里，可能下线了，建议换一个：${out.stale.join('；')}` : '',
    ].filter(Boolean).join('\n'));
  };

  const testConnection = async () => {
    const rawKey = keyDraft.trim() || (settings.summaryApiKey ?? '');
    if (!rawKey) {
      setTestStatus('error');
      setTestMessage('请先填写 API 密钥');
      return;
    }
    // 密钥里混进看不见的字符 / 全角字母时，fetch 发都发不出去，以前报成「没放行 CORS」
    const cleaned = cleanApiKey(rawKey);
    const keyToTest = cleaned.key;
    if (cleaned.removed > 0) setKeyDraft(keyToTest);
    const cleanNote = cleaned.removed > 0 ? `密钥里混进了 ${cleaned.removed} 个看不见的空格 / 全角字符，已自动清理——测完记得点保存。\n` : '';
    setTestStatus('testing');
    setTestMessage('');
    // 自定义服务商还没选模型（它没有默认模型）：先用地址 + Key 拉一次列表，拉到就把选模型的面板打开
    if (settings.summaryApiProvider === 'custom' && !settings.summaryModel?.trim()) {
      if (!settings.summaryApiBaseUrl?.trim()) { setTestStatus('error'); setTestMessage('先填 API 地址（或点上面的预设）'); return; }
      const listed = await fetchAvailableModels({ provider: 'custom', apiKey: keyToTest, baseUrl: settings.summaryApiBaseUrl, nativeHosts: settings.aiNativeHosts, protocol: customProto });
      if (listed.ok) {
        updateSettings({
          aiProfiles: {
            ...(settings.aiProfiles ?? {}),
            custom: { ...(settings.aiProfiles?.custom ?? {}), key: keyToTest, models: listed.models, modelCaps: listed.caps },
          },
        });
        setTestStatus('idle');
        setTestMessage('');
        setCustomModelNote(`${cleanNote}地址和 Key 都没问题，拉到 ${listed.models.length} 个模型：挑一个，再点一次「测试连接」。`);
        setModelPicker('fast');
      } else {
        setTestStatus('error');
        setTestMessage(`${cleanNote}${listed.error}\n它要是不给模型列表，就在「模型分档 → 快速响应」里直接手填模型名。`);
      }
      return;
    }
    setCustomModelNote('');
    const result: TestResult = await testAIConnection({
      provider: settings.summaryApiProvider ?? DEFAULT_PROVIDER,
      apiKey: keyToTest,
      baseUrl: settings.summaryApiBaseUrl,
      model: settings.summaryModel,
      nativeHosts: settings.aiNativeHosts,
      ...(settings.summaryApiProvider === 'custom' ? { protocol: customProto } : {}),
    });
    // 原生通道：浏览器发不出去（对方不放行跨域预检）、App 原生层才通 → 把这台主机登记下来，之后的请求都走原生通道；
    // 反过来，登记过的主机这次浏览器通道直接通了（对方放行了）→ 注销，恢复流式
    const hostsNow = settings.aiNativeHosts ?? [];
    let nativeHosts = hostsNow;
    let nativeNote = '';
    if (result.nativeHost) {
      nativeNote = '这个地址不放行跨域，已改走 App 原生通道（不支持流式，回复会整段出现）。\n';
      if (!hostsNow.includes(result.nativeHost)) nativeHosts = [...hostsNow, result.nativeHost];
    } else if (result.ok && hostsNow.includes(hostOfUrl(result.baseUrlUsed))) {
      nativeNote = '这个地址现在放行跨域了，已改回普通通道（恢复流式）。\n';
      nativeHosts = hostsNow.filter((h) => h !== hostOfUrl(result.baseUrlUsed));
    }
    if (nativeHosts !== hostsNow) updateSettings({ aiNativeHosts: nativeHosts });
    if (result.ok) {
      setTestStatus('ok');
      setBalanceTick(t => t + 1); // 测通了顺手刷新余额
      // 地址少写了 /v1、补上才通（中转站最常见）：把校正后的地址替换进设置，之后所有请求都用它
      if (result.corrected) updateSettings({ summaryApiBaseUrl: result.baseUrlUsed });
      // 成功顺手拉一次该家的模型列表（用户口径）；不支持 /models 的注明跳过，不算失败
      const pv = settings.summaryApiProvider ?? DEFAULT_PROVIDER;
      const listed = await fetchAvailableModels({ provider: pv, apiKey: keyToTest, baseUrl: result.baseUrlUsed, nativeHosts, ...(pv === 'custom' ? { protocol: customProto } : {}) });
      setTestMessage(
        cleanNote + nativeNote + `连接成功 · ${result.model} · ${result.latencyMs} ms` +
        (listed.ok ? ` · 模型列表已更新（${listed.models.length} 个）` : ' · 该服务商不支持拉取列表，模型请手填') +
        (result.corrected ? `\n地址少了 /v1，已自动补上并替换为 ${result.baseUrlUsed}` : '') +
        (result.notes?.length ? `\n${result.notes.join('\n')}` : ''),
      );
      // 成功即落库：绿灯要能跨刷新/跨切换保留（用户口径「已配置」感知太弱）
      updateSettings({
        aiProfiles: {
          ...(settings.aiProfiles ?? {}),
          [pv]: {
            ...(settings.aiProfiles?.[pv] ?? {}),
            key: keyToTest,
            verifiedAt: Date.now(),
            ...(listed.ok ? { models: listed.models, modelCaps: listed.caps } : {}),
          },
        },
      });
    } else {
      setTestStatus('error');
      setTestMessage(cleanNote + nativeNote + result.error);
    }
  };

  // ── 多服务商存档：切胶囊 = 存回旧家 + 载入新家（生效位仍是 summaryApi* 四项）──
  const provider = settings.summaryApiProvider ?? DEFAULT_PROVIDER;
  const switchProvider = (next: ApiProvider) => {
    if (next === provider) return;
    const profiles = { ...(settings.aiProfiles ?? {}) };
    profiles[provider] = {
      ...(profiles[provider] ?? {}),
      key: cleanApiKey(keyDraft).key || cleanApiKey(settings.summaryApiKey).key || undefined,
      baseUrl: settings.summaryApiBaseUrl,
      model: settings.summaryModel,
      navModel: settings.navigatorModel,
      navProvider: settings.navigatorProvider,
    };
    const inc = profiles[next] ?? {};
    updateSettings({
      aiProfiles: profiles,
      summaryApiProvider: next,
      summaryApiKey: inc.key ?? '',
      summaryApiBaseUrl: inc.baseUrl,
      summaryModel: inc.model,
      // 深思熟虑档的「指向哪家 + 哪个模型」成对载入：以前只换模型、指向还留着旧家，
      // 设置页写「跟随快速响应」，实际调用的却是旧家（用户反馈「换了好模型，风格还是差的那家」）
      navigatorModel: inc.navModel,
      navigatorProvider: inc.navModel ? inc.navProvider : undefined,
    });
    setKeyDraft(inc.key ?? '');
    resetTest();
  };

  /** 该服务商是否已存过 Key（胶囊上打勾） */
  const providerHasKey = (id: ApiProvider) =>
    id === provider
      ? !!(keyDraft.trim() || settings.summaryApiKey?.trim())
      : !!settings.aiProfiles?.[id]?.key?.trim();
  /** 该服务商是否验证过（胶囊亮绿点） */
  const providerVerified = (id: ApiProvider) =>
    id === provider
      ? testStatus === 'ok' || !!settings.aiProfiles?.[id]?.verifiedAt
      : !!settings.aiProfiles?.[id]?.verifiedAt;

  const savedProviderCount = AI_PROVIDERS.filter(p => providerHasKey(p.id)).length;
  const keyDirty = keyDraft.trim() !== (settings.summaryApiKey ?? '').trim();
  const saveActiveKey = () => {
    const k = cleanApiKey(keyDraft).key; // 落库前清掉看不见的字符 / 全角字母
    updateSettings({
      summaryApiKey: k,
      aiProfiles: {
        ...(settings.aiProfiles ?? {}),
        // 改了 Key 就作废这家的绿灯，必须重新测
        [provider]: { ...(settings.aiProfiles?.[provider] ?? {}), key: k || undefined, verifiedAt: undefined },
      },
    });
    setJustSaved(true);
    resetTest();
  };

  // ── 逐档测一遍 / 余额提醒 / 诊断 ──
  const [tierTesting, setTierTesting] = useState(false);
  const [tierResults, setTierResults] = useState<TierResult[] | null>(null);
  const [diagCopied, setDiagCopied] = useState<'idle' | 'ok' | 'fail'>('idle');
  const diagCount = readAIDiag().length;
  // 最近用量：本机算，不上云；用途标签只有助手一类的调用打了，没打的归「其他」
  const usage = summarizeAIUsage(7);

  // 余额（DeepSeek / Kimi / 硅基流动的官方地址才查得到）：有 Key 就取一次，测通后再刷新。
  // 只在快用完（< ¥0.5 / $0.5）时显示——平时不露，免得让人老惦记着看（用户口径）
  const [balance, setBalance] = useState<ProviderBalance | null>(null);
  const [balanceTick, setBalanceTick] = useState(0);
  const balanceUrlBase = getAIConfig(settings)?.baseUrl ?? '';
  const savedKey = settings.summaryApiKey?.trim() ?? '';
  useEffect(() => {
    setBalance(null);
    if (!savedKey || !balanceEndpoint(balanceUrlBase)) return;
    const ac = new AbortController();
    void fetchProviderBalance(provider, savedKey, balanceUrlBase, ac.signal).then((b) => { if (!ac.signal.aborted) setBalance(b); });
    return () => ac.abort();
  }, [provider, savedKey, balanceUrlBase, balanceTick]);

  /** 每档发一个 ping，按顺序测，免得低档位账号并发被限流 */
  const runTierTests = async () => {
    if (tierTesting) return;
    setTierTesting(true);
    const defs: Array<{ id: string; label: string; cfg: AIConfig | null; skip: string }> = [
      { id: 'fast', label: '快速响应', cfg: getAIConfig(settings), skip: '还没填 Key' },
      { id: 'deliberate', label: '深思熟虑', cfg: settings.navigatorModel?.trim() ? getDeliberateAIConfig(settings) : null, skip: '跟随快速响应' },
      { id: 'assistant', label: '助手', cfg: settings.assistantModel?.trim() ? getAssistantAIConfig(settings) : null, skip: '跟随深思熟虑' },
      { id: 'vision', label: '视觉', cfg: getVisionAIConfig(settings), skip: settings.visionModel?.trim() ? '那家没存 Key' : '未启用' },
    ];
    const out: TierResult[] = [];
    let hosts = settings.aiNativeHosts ?? [];
    for (const d of defs) {
      if (!d.cfg) { out.push({ id: d.id, label: d.label, model: '', text: d.skip }); setTierResults([...out]); continue; }
      const pv = (d.cfg.provider ?? DEFAULT_PROVIDER) as ApiProvider;
      const r = await testAIConnection({ provider: pv, apiKey: d.cfg.apiKey, baseUrl: d.cfg.baseUrl, model: d.cfg.model, nativeHosts: hosts, ...(d.cfg.protocol ? { protocol: d.cfg.protocol } : {}) });
      if (r.nativeHost && !hosts.includes(r.nativeHost)) hosts = [...hosts, r.nativeHost];
      out.push({
        id: d.id, label: d.label, model: `${getProviderConfig(pv).label} · ${d.cfg.model}`, ok: r.ok,
        text: r.ok ? `通了 · ${r.latencyMs} ms${r.transport === 'native' ? ' · 走原生通道' : ''}${r.notes?.length ? ` · ${r.notes.join('；')}` : ''}` : `${r.error}`,
      });
      setTierResults([...out]);
    }
    out.push({ id: 'audio', label: '听觉', model: settings.audioModel?.trim() ?? '', text: settings.audioModel?.trim() ? '要按住话筒说一句才测得了：在助手输入栏试' : '未启用' });
    setTierResults([...out]);
    if (hosts !== (settings.aiNativeHosts ?? [])) updateSettings({ aiNativeHosts: hosts });
    setTierTesting(false);
  };

  const copyDiagnostics = async () => {
    const text = buildAIDiagnostics(settings, { version: String(import.meta.env.PACKAGE_VERSION ?? ''), platform: Capacitor.getPlatform() });
    try { await navigator.clipboard.writeText(text); setDiagCopied('ok'); } catch { setDiagCopied('fail'); }
    window.setTimeout(() => setDiagCopied('idle'), 2500);
  };

  // ── 自定义服务商 ──
  const customProto: 'openai' | 'anthropic' = settings.customProviderProtocol === 'anthropic' ? 'anthropic' : 'openai';
  const activePreset = CUSTOM_PRESETS.find(p => p.id === (settings.customProviderPreset ?? 'relay'));
  /** 自定义还差什么（地址 / 模型都没有默认值） */
  const customMissing = provider === 'custom'
    ? [!settings.summaryApiBaseUrl?.trim() && '地址', !settings.summaryModel?.trim() && '模型'].filter(Boolean) as string[]
    : [];
  const applyPreset = (pr: CustomProviderPreset) => {
    const prev = CUSTOM_PRESETS.find(p => p.id === settings.customProviderPreset);
    // 显示名没手改过（空 / 等于上一个预设名）就跟着换
    const nameFollows = !settings.customProviderName?.trim() || settings.customProviderName.trim() === prev?.name;
    const platformChanged = (!!prev && prev.id !== pr.id) || (!!pr.baseUrl && pr.baseUrl !== settings.summaryApiBaseUrl);
    updateSettings({
      customProviderPreset: pr.id,
      customProviderProtocol: pr.protocol,
      ...(nameFollows ? { customProviderName: pr.id === 'relay' ? undefined : pr.name } : {}),
      ...(pr.baseUrl ? { summaryApiBaseUrl: pr.baseUrl } : {}),
      // 换了平台：上一家的模型名、模型列表、绿灯都对不上了 → 清掉，测通后从新拉的列表里重选
      ...(platformChanged ? {
        summaryModel: undefined,
        aiProfiles: { ...(settings.aiProfiles ?? {}), custom: { ...(settings.aiProfiles?.custom ?? {}), models: undefined, modelCaps: undefined, verifiedAt: undefined } },
      } : {}),
    });
    resetTest();
  };

  /** 敲 Key：保存态和上次的测试结果都作废 */
  const typeKey = (v: string) => { setKeyDraft(v); setJustSaved(false); resetTest(); };
  const setProtocol = (v: 'openai' | 'anthropic') => { if (v !== customProto) { updateSettings({ customProviderProtocol: v }); resetTest(); } };
  const setCustomName = (v: string) => {
    const next = v.trim() || undefined;
    if (next !== (settings.customProviderName?.trim() || undefined)) updateSettings({ customProviderName: next });
  };
  const setFastModel = (v: string) => { updateSettings({ summaryModel: v || undefined }); resetTest(); };
  /** 失焦时没改就不动；换了地址：绿灯作废（要重新测），自定义的模型列表属于旧地址，一并清掉 */
  const setBaseUrl = (v: string) => {
    const next = v.trim() || undefined;
    if (next === (settings.summaryApiBaseUrl?.trim() || undefined)) return;
    const prof = settings.aiProfiles?.[provider] ?? {};
    updateSettings({
      summaryApiBaseUrl: next,
      aiProfiles: { ...(settings.aiProfiles ?? {}), [provider]: { ...prof, verifiedAt: undefined, ...(provider === 'custom' ? { models: undefined, modelCaps: undefined } : {}) } },
    });
    resetTest();
  };
  const hasKey = !!settings.summaryApiKey?.trim();
  const onNativeHost = (settings.aiNativeHosts ?? []).includes(hostOfUrl((settings.summaryApiBaseUrl ?? '').trim() || getProviderConfig(provider).defaultBaseUrl));

  return {
    settings, updateSettings, provider, switchProvider, providerHasKey, providerVerified, savedProviderCount,
    hasKey, keyDraft, typeKey, keyDirty, justSaved, saveKey: saveActiveKey,
    testStatus, testMessage, testConnection, customModelNote,
    customProto, setProtocol, activePreset, applyPreset, customMissing, setCustomName, setBaseUrl, onNativeHost,
    modelPicker, setModelPicker, setFastModel, refreshModels, modelFetchStatus, modelFetchMessage,
    tierTesting, tierResults, runTierTests, balance, usage, diagCount, diagCopied, copyDiagnostics,
  };
}
export type AIService = ReturnType<typeof useAIService>;
