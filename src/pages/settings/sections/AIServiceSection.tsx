/** AI 服务：连接（服务商 / Key / 地址）、模型分档、最近用量、诊断。状态和动作在 useAIService */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Mark } from '@/ui/Mark';
import type { MarkName } from '@/ui/marks';
import { BufferedTextInput } from '@/components/ui/BufferedTextInput';
import { ModelPickerSheet, type ModelPickerMode } from '@/components/ai/ModelPickerSheet';
import { useAIService, type AIService } from '@/components/settings/useAIService';
import { AI_PROVIDERS, CUSTOM_PRESETS, effectiveModelName, getProviderConfig } from '@/utils/aiProviders';
import { isModelStale, liveModelOf } from '@/utils/aiModelCatalog';
import { SETTING_INFO } from '@/components/settings/settingInfo';
import { copyTable, copyText } from '@/i18n/core';
import { Btn, Card, Chip, ChipRow, Input, LinkValue, Note, Pick, PickGrid, Row, Say, Segmented, Toggle, inputClass } from '../kit';
import { useSettingsNav } from '../nav';

const PURPOSE_LABEL: Record<string, string> = copyTable({
  triage: '助手 · 分诊', perform: '助手 · 对话', web: '助手 · 联网查证', greet: '助手 · 问候', compact: '助手 · 归档', sniff: '助手 · 约定嗅探',
  ownday: '助手 · 自己的一天', 'early-summary': '助手 · 早些时候摘要', 'persona-anchor': '人格 · 人设锚', 'persona-examples': '人格 · 口吻示例',
  persona: '人格 · 生成', traits: '人格 · 喜好', counsel: '谏言 · 对话', 'counsel-sum': '谏言 · 归档', vision: '视觉 · 看图', notifvoice: '推送 · 文案', 其他: '其他',
});
const fmtTok = (n: number): string => (n >= 10000 ? `${(n / 10000).toFixed(1)} 万` : String(n));

/** 接哪一家 / 显示名 / 协议 */
const CustomProvider = ({ ai }: { ai: AIService }) => (
  <Row attrs={{ 'data-testid': 'custom-provider' }} label="接哪一家" desc={ai.activePreset?.hint}>
    <div className="cg-stack">
      <ChipRow label="接哪一家">{CUSTOM_PRESETS.map((x) => <Chip key={x.id} testId={`custom-preset-${x.id}`} on={(ai.settings.customProviderPreset ?? 'relay') === x.id} onClick={() => ai.applyPreset(x)}>{x.name}</Chip>)}</ChipRow>
      <BufferedTextInput value={ai.settings.customProviderName ?? ''} onCommit={ai.setCustomName} aria-label="自定义服务商名字" className={inputClass()}
        placeholder={ai.activePreset && ai.activePreset.id !== 'relay' ? ai.activePreset.name : '起个名字，如「我的中转站」'} />
    </div>
  </Row>
);
const Protocol = ({ ai }: { ai: AIService }) => (
  <Row label="协议" info={SETTING_INFO.aiProtocol}>
    <Segmented ariaLabel="请求协议" size="sm" value={ai.customProto} onChange={ai.setProtocol} options={[{ value: 'openai', label: 'OpenAI 兼容', testId: 'custom-protocol-openai' }, { value: 'anthropic', label: 'Anthropic', testId: 'custom-protocol-anthropic' }]} />
  </Row>
);

const Connection = ({ ai, jump }: { ai: AIService; jump: boolean }) => {
  // 默认展开；从别处「去配置」跳进来也确保是开着的——来的人多半是在找填 Key 的地方
  const [open, setOpen] = useState(true);
  useEffect(() => { if (jump) setOpen(true); }, [jump]);
  const { settings, provider } = ai, at = getProviderConfig(provider), custom = provider === 'custom', verified = ai.providerVerified(provider), saved = !ai.keyDirty && ai.hasKey;
  const more = ai.savedProviderCount > 1 ? ` · 共存了 ${ai.savedProviderCount} 家的 Key` : '';
  const state = !ai.hasKey ? '未配置 —— 展开填写 API Key' : ai.customMissing.length > 0 ? <span data-testid="custom-missing">还差{ai.customMissing.join('和')}，展开填写</span> : `${verified ? '连接正常' : '待测试'}${more}`;
  return (
    <Card title="连接" index={0}>
      {/* 灯：绿 = 这家测过且通；灰 = 存了 Key 还没测；橙 = 还差东西 */}
      <Row id="aiService" open={open} onClick={() => setOpen(!open)} label="正在用的" desc={state}
        control={<LinkValue lamp={!ai.hasKey || ai.customMissing.length > 0 ? 'warn' : verified ? 'ok' : 'idle'}>{at.label}</LinkValue>} />
      {/* 余额快用完了：收着也看得见；平时不显示 */}
      {ai.balance?.low && <Row><Note tone="warn" testId="ai-balance" action={<Btn small tone="soft" href={ai.balance.topUpUrl}>去充值</Btn>}>{at.label} 账户余额只剩 {ai.balance.text}，用完后 AI 功能会停下</Note></Row>}
      {open && (
        <>
          {/* 一家都没配时，最卡人的不是「填哪儿」而是「去哪儿拿」 */}
          {ai.savedProviderCount === 0 && (
            <Row><Note word="还没有 API Key？" action={<Btn small href={getProviderConfig('deepseek').keyUrl} onClick={() => ai.switchProvider('deepseek')}>打开 platform.deepseek.com</Btn>}>去 DeepSeek 注册一个，复制 Key 回来粘进下面的输入框就能用。国内可直连，按量计费，日常用量一个月通常也就几块钱。</Note></Row>
          )}
          <Row label="提供商" info={SETTING_INFO.aiProvider}>
            <PickGrid cols={3} label="提供商">
              {AI_PROVIDERS.map((p) => {
                const mine = p.id === 'custom', live = liveModelOf(settings, p.id), stale = isModelStale(settings, p.id, live), name = mine ? getProviderConfig('custom').label : p.label;
                return (
                  <Pick key={p.id} testId={`provider-${p.id}`} on={provider === p.id} onPick={() => ai.switchProvider(p.id)} wide={mine} label={name}
                    hint={stale ? `${live} 已不在这家最新的模型列表里，可能下线了` : live} badge={ai.providerHasKey(p.id) && <i aria-hidden className="cg-tick" data-ok={ai.providerVerified(p.id) || undefined}><Mark name="tick" size={10} /></i>}
                    sub={mine && !live ? '中转站 · 硅基流动 · 智谱 · OpenRouter · Anthropic…' : <>{stale && <span role="img" aria-label="可能已下线"><Mark inline name="warn" /> </span>}{live}</>} />
                );
              })}
            </PickGrid>
          </Row>
          {custom && <><CustomProvider ai={ai} /><Protocol ai={ai} /></>}
          <Row label={`${at.label} 的 API 密钥`} info={SETTING_INFO.aiKey} free control={at.keyUrl ? <Btn small tone="soft" href={at.keyUrl}>去申请</Btn> : undefined}>
            <div className="cg-stack">
              <div className="cg-ask">
                <Input type="password" aria-label="API 密钥" value={ai.keyDraft} onChange={(e) => ai.typeKey(e.target.value)} placeholder="sk-..." />
                {/* 「草稿 = 已存的值」就是存过了，切页回来也不会变回「保存」 */}
                <Btn tone={saved ? 'soft' : 'primary'} disabled={saved} onClick={ai.saveKey}>{saved ? (ai.justSaved ? '已保存' : '已存') : '保存'}</Btn>
              </div>
              <Btn tone="soft" disabled={ai.testStatus === 'testing'} onClick={() => void ai.testConnection()}>{ai.testStatus === 'testing' ? '测试中…' : ai.testStatus === 'ok' ? '连接正常' : ai.testStatus === 'error' ? '连接失败' : '测试连接'}</Btn>
              {ai.testMessage && <Note tone={ai.testStatus === 'ok' ? 'info' : 'warn'} word={ai.testStatus === 'ok' ? '通了' : '没通'}><span className="whitespace-pre-wrap break-words">{ai.testMessage}</span></Note>}
              {ai.customModelNote && custom && <Note testId="custom-model-note">{ai.customModelNote}</Note>}
            </div>
          </Row>
          <Row label={custom ? 'API 地址（必填）' : '自定义 API 地址（可选）'} info={custom && ai.customProto === 'anthropic' ? SETTING_INFO.aiBaseUrlAnthropic : SETTING_INFO.aiBaseUrl}>
            <div className="cg-stack">
              <BufferedTextInput type="url" inputMode="url" aria-label="自定义 API 地址" value={settings.summaryApiBaseUrl ?? ''} onCommit={ai.setBaseUrl} className={inputClass()} placeholder={custom ? (ai.activePreset?.baseUrl || 'https://…/v1') : at.defaultBaseUrl} />
              {ai.onNativeHost && <Note tone="warn" testId="native-host-note">这个地址不放行跨域，App 里走原生通道：能用，但没有流式，回复会整段出现。对方放行后再点一次「测试连接」即可改回。</Note>}
            </div>
          </Row>
        </>
      )}
    </Card>
  );
};

/** 一档：现在是哪个模型，点整行去挑；下面那格可以手写模型名 */
const Tier = ({ id, label, info, now, typed, hint, onType, onPick, children }: {
  id: string; label: string; info: ReactNode; now: string; typed?: string; hint: string; onType: (v: string) => void; onPick: () => void; children?: ReactNode;
}) => (
  <Row id={id} label={label} info={info} onClick={onPick} attrs={{ 'data-grow': '' }} control={<LinkValue>{now}</LinkValue>}>
    <div className="cg-stack"><BufferedTextInput value={typed ?? ''} onCommit={onType} placeholder={hint} aria-label={`手写${label}的模型名`} className={inputClass()} />{children}</div>
  </Row>
);

const Tiers = ({ ai }: { ai: AIService }) => {
  // 配完连接的人平时不用来这儿：默认收着，一行话报四档现在各是谁
  const [open, setOpen] = useState(false);
  const { settings, updateSettings, provider } = ai, at = getProviderConfig(provider), fast = liveModelOf(settings, provider), pick = (m: ModelPickerMode) => () => ai.setModelPicker(m);
  const from = (pv: typeof settings.visionProvider, model: string) => `${getProviderConfig(pv ?? provider).label} · ${model}`;
  const digest: [MarkName, string][] = [
    ['bolt', fast], ['moon', settings.navigatorModel?.trim() ? effectiveModelName(settings.navigatorModel) : copyText('跟随')],
    ['eye', settings.visionModel?.trim() ? effectiveModelName(settings.visionModel) : copyText('未启用')], ['mic', settings.audioModel?.trim() || copyText('未启用')],
  ];
  return (
    <Card title="模型" index={1}>
      <Row id="aiTiers" open={open} onClick={() => setOpen(!open)} label="模型分档" desc={<span className="cg-digest">{digest.map(([mark, text]) => <span key={mark}><Mark name={mark} size={13} />{text}</span>)}</span>} control={<LinkValue>4 档</LinkValue>} />
      {open && (
        <>
          <Row>
            <div className="cg-stack">
              {!ai.hasKey && <Note tone="warn">先在上方「连接」卡里配好 API Key，再来选模型。</Note>}
              <div className="cg-acts">
                <Btn small tone="soft" testId="ai-tier-test" disabled={ai.tierTesting || !ai.hasKey} onClick={() => void ai.runTierTests()}>{ai.tierTesting ? '逐档测试中…' : '逐档测一遍'}</Btn>
                <Btn small tone="soft" disabled={ai.modelFetchStatus === 'loading'} onClick={() => void ai.refreshModels()}>{ai.modelFetchStatus === 'loading' ? '拉取中…' : '刷新全部模型列表'}</Btn>
              </div>
              {ai.tierResults && (
                <dl className="cg-table" data-testid="ai-tier-results">
                  {ai.tierResults.map((r) => <div key={r.id} data-ok={r.ok === true || undefined} data-bad={r.ok === false || undefined}><dt>{r.label}{r.model && <small>{r.model}</small>}</dt><dd>{r.text}</dd></div>)}
                </dl>
              )}
              {ai.modelFetchMessage && <Note tone={ai.modelFetchStatus === 'ok' ? 'info' : 'warn'}><span className="whitespace-pre-wrap break-words">{ai.modelFetchMessage}</span></Note>}
            </div>
          </Row>
          <Tier id="aiFast" label="快速响应" info={SETTING_INFO.tierFast(at.label)}
            now={settings.summaryModel?.trim() ? effectiveModelName(settings.summaryModel) : provider === 'custom' ? '还没选（必填）' : at.defaultModel}
            typed={settings.summaryModel} hint={provider === 'custom' ? '模型名（必填）：测通后从「选择模型」里挑，或直接手填' : `留空 = 默认（${at.defaultModel}）`} onType={ai.setFastModel} onPick={pick('fast')} />
          <Row id="tarotDailyDeliberate" label="每日塔罗改走深思熟虑" info={SETTING_INFO.tarotDailyDeliberate} control={<Toggle checked={!!settings.tarotDailyDeliberate} onChange={(v) => updateSettings({ tarotDailyDeliberate: v })} aria-label="每日塔罗改走深思熟虑" />} />
          <Row id="summaryDeliberate" label="成长总结改走深思熟虑" info={SETTING_INFO.summaryDeliberate} control={<Toggle checked={!!settings.summaryDeliberate} onChange={(v) => updateSettings({ summaryDeliberate: v })} aria-label="成长总结改走深思熟虑" />} />
          <Tier id="aiDeliberate" label="深思熟虑" info={SETTING_INFO.tierDeliberate}
            now={settings.navigatorModel?.trim() ? settings.navigatorModel : '跟随快速响应'} typed={settings.navigatorModel} hint={`留空 = 跟随快速响应（${fast}）`} onType={(v) => updateSettings({ navigatorModel: v || undefined })} onPick={pick('deliberate')}>
            {/* 跨平台时写清楚到底调的是哪家，免得「以为在用 A 其实在用 B」 */}
            <Say>实际调用：{settings.navigatorModel
              ? `${from(settings.navigatorProvider, settings.navigatorModel)}${settings.navigatorProvider && !settings.aiProfiles?.[settings.navigatorProvider]?.key?.trim() ? '（该家没存 Key，已临时回落快速响应）' : ''}`
              : `跟随快速响应（${at.label} · ${fast}）`}</Say>
          </Tier>
          {/* 没配就是没配，不回落文本模型：发图过去只会报错 */}
          <Tier id="aiVision" label="视觉" info={SETTING_INFO.tierVision}
            now={settings.visionModel?.trim() ? from(settings.visionProvider, settings.visionModel) : '未启用'} typed={settings.visionModel} hint="留空 = 不启用（如 deepseek-flash / qwen-vl-plus / gpt-6-luna）" onType={(v) => updateSettings({ visionModel: v || undefined })} onPick={pick('vision')} />
          <Tier id="aiAudio" label="听觉" info={SETTING_INFO.tierAudio}
            now={settings.audioModel?.trim() ? from(settings.audioProvider, settings.audioModel) : '未启用'} typed={settings.audioModel} hint="留空 = 不启用（如 whisper-1 / qwen3-asr-flash）" onType={(v) => updateSettings({ audioModel: v || undefined })} onPick={pick('audio')} />
        </>
      )}
    </Card>
  );
};

const Usage = ({ ai }: { ai: AIService }) => {
  const [open, setOpen] = useState(false), { usage } = ai;
  return (
    <Card title="用量与诊断" index={2}>
      {usage.calls > 0 && (
        <Row id="aiUsage" attrs={{ 'data-testid': 'ai-usage' }} open={open} onClick={() => setOpen(!open)} label="最近 7 天用量" desc={usage.metered > 0 ? `输入 ${fmtTok(usage.inTok)} · 输出 ${fmtTok(usage.outTok)}` : undefined} control={<LinkValue>{usage.calls} 次请求</LinkValue>}>
          <div className="cg-stack">
            <dl className="cg-table">
              {usage.byPurpose.slice(0, 8).map((p) => (
                <div key={p.purpose}><dt>{copyText(PURPOSE_LABEL[p.purpose] ?? p.purpose)}</dt>
                  <dd>{p.calls} 次 · {p.avgMs >= 1000 ? `${(p.avgMs / 1000).toFixed(1)}s` : `${p.avgMs}ms`}{p.avgIn > 0 && ` · 输入 ${p.avgIn}${p.hitRate !== null ? `（命中 ${Math.round(p.hitRate * 100)}%）` : ''} · 输出 ${p.avgOut}`}</dd></div>
              ))}
            </dl>
            <Say>{[
              usage.metered > 0 && usage.inTok > 0 && `输入 ${fmtTok(usage.inTok)}（命中缓存 ${Math.round((usage.cacheTok / usage.inTok) * 100)}%）`,
              usage.metered > 0 && usage.reasonTok > 0 && `输出 ${fmtTok(usage.outTok)}（其中思考 ${fmtTok(usage.reasonTok)}）`,
              '只在本机统计',
            ].filter(Boolean).join(' · ')}</Say>
          </div>
        </Row>
      )}
      <Row id="aiDiagnostics" attrs={{ 'data-testid': 'ai-diagnostics' }} label="复制 AI 诊断信息" info={SETTING_INFO.aiDiagnostics(ai.diagCount)}
        control={<Btn small tone="soft" onClick={() => void ai.copyDiagnostics()}>{ai.diagCopied === 'ok' ? '已复制' : ai.diagCopied === 'fail' ? '复制失败' : '复制'}</Btn>} />
    </Card>
  );
};

export const AIServiceSection = () => {
  const { aiJump } = useSettingsNav(), ai = useAIService();
  return (
    <div className="cg-cards" data-testid="ai-service">
      <Connection ai={ai} jump={aiJump} />
      <Tiers ai={ai} />
      <Usage ai={ai} />
      <ModelPickerSheet mode={ai.modelPicker ?? 'fast'} isOpen={ai.modelPicker !== null} onClose={() => ai.setModelPicker(null)} />
    </div>
  );
};
