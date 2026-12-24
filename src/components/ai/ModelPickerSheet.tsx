/**
 * ModelPickerSheet —— 模型选择面板（快速响应 / 深思熟虑 两档共用）。
 *
 * 取代原生 <select>：optgroup 在移动端选择器里视觉极弱，且聚合平台（千问 237 个）
 * 的大列表在一维下拉里没法收拾。这里做成 SheetModal：
 *   · 按**平台**分区（谁计费/用哪把 Key），聚合平台打「聚合」标；
 *   · 区内给**血统徽标**——托管的外族模型标出身（千问里的 deepseek-r1 → 「DeepSeek 系」），
 *     一眼分清"DeepSeek 官方"和"别家托管的开源版"；
 *   · 默认「只看对话模型」（滤掉 embedding/语音/图像等，237 → 几十）；
 *   · 搜索框子串过滤；上面一颗「刷新列表」把配好 Key 的几家都拉一遍。
 *
 * mode='fast'：只列当前连接那家，写 summaryModel；
 * mode='deliberate'：列所有已配 Key 的家，写 navigatorModel + navigatorProvider；
 * mode='assistant'：同上但写 assistantModel + assistantProvider——助手那条线单独指定，
 *   不连带改中长期占卜（用户口径：快捷入口只该管它自己）。
 * mode='vision' / 'audio'（FS3）：同 deliberate 的跨平台结构，写 visionModel / audioModel；
 *   默认筛选换成「只看能看图 / 能听写的」，两档都允许留空 = 不启用该能力。
 * 除 fast 外，选当前连接那家时 provider 存 undefined，保持"跟随连接"的老语义。
 */
import { useMemo, useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { useAppStore } from '@/store';
import type { Settings } from '@/types';
import { Mark } from '@/ui/Mark';
import { AltButton, Chips, Entry, Field, FormError, FormNote, MiniTag, PartHead } from '@/ui/dialog/parts';
import { AI_PROVIDERS, DEFAULT_PROVIDER, effectiveModelName, getProviderConfig, type ApiProvider } from '@/utils/aiProviders';
import { autoFillVisionPatch, familyBadge, isAggregatorList, isAudioModel, isChatModel, isVisionModel, liveModelOf, refreshAllProviderModels } from '@/utils/aiModelCatalog';
import { useShallow } from 'zustand/react/shallow';
import './model-picker.css';

export type ModelPickerMode = 'fast' | 'deliberate' | 'assistant' | 'vision' | 'audio';

/** 每一档写哪两个字段。fast 没有平台那一格：它就是当前连接 */
const KEYS = {
  fast: ['summaryModel', null],
  deliberate: ['navigatorModel', 'navigatorProvider'],
  assistant: ['assistantModel', 'assistantProvider'],
  vision: ['visionModel', 'visionProvider'],
  audio: ['audioModel', 'audioProvider'],
} as const satisfies Record<ModelPickerMode, readonly [keyof Settings, keyof Settings | null]>;

const Intro = ({ mode }: { mode: ModelPickerMode }) => (
  <>
    {mode === 'assistant' && <p>这里只改<b>助手</b>（对话 / 每日问候 / 人格生成）用的模型，不影响中长期占卜等其它走「深思熟虑」的功能。</p>}
    {mode === 'vision' && <p>拍小票记账等<b>看图</b>任务用这档。服务商在模型列表里标明能看图的（如 DeepSeek）带「能看图」标、按官方说法筛；没标的按名字猜——猜错了调用会报错，不影响别的功能；关掉筛选可以看全量、也能直接手填。</p>}
    {mode === 'audio' && <p><b>语音转写</b>用这档（走 /audio/transcriptions 端点）。配好后助手输入栏会出现话筒，按住说话、松手转成文字填进输入框——发不发还是你决定。</p>}
    <p>按<b>平台</b>分区——模型跑在哪家、用哪把 Key 计费；条目右侧的徽标是模型<b>出身</b>：聚合平台（如千问）会托管别家的开源版，带「DeepSeek 系」徽标的是托管版，官方 API 请去 DeepSeek 分区选。</p>
  </>
);

export const ModelPickerSheet = ({ mode, isOpen, onClose }: { mode: ModelPickerMode; isOpen: boolean; onClose: () => void }) => {
  const { settings, updateSettings } = useAppStore(useShallow((s) => ({ settings: s.settings, updateSettings: s.updateSettings })));
  const [query, setQuery] = useState(''), [only, setOnly] = useState(true);
  const [refreshing, setRefreshing] = useState(false), [said, setSaid] = useState(''), [error, setError] = useState('');

  const active = settings.summaryApiProvider ?? DEFAULT_PROVIDER, fast = mode === 'fast';
  const [modelKey, providerKey] = KEYS[mode];
  const currentModel = settings[modelKey] ?? '';
  const currentPv: ApiProvider = (providerKey && settings[providerKey]) || (mode === 'assistant' && settings.navigatorProvider) || active;

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    /** 本档的默认筛选（「只看…」按下时生效）。视觉档先看 /models 给的能力，再按名字猜 */
    const fits = (pv: ApiProvider, m: string) => (mode === 'vision' ? isVisionModel(m, settings.aiProfiles?.[pv]?.modelCaps?.[m]) : mode === 'audio' ? isAudioModel(m) : isChatModel(m));
    const pvs = fast ? [active] : AI_PROVIDERS.map((p) => p.id).filter((id) => id === active || settings.aiProfiles?.[id]?.key?.trim());
    return pvs.map((pv) => {
      const all = settings.aiProfiles?.[pv]?.models ?? [];
      return { pv, all, shown: all.filter((m) => (!only || fits(pv, m)) && (!q || m.toLowerCase().includes(q))), aggregator: isAggregatorList(all) };
    });
  }, [mode, fast, active, settings.aiProfiles, only, query]);

  const pick = (pv: ApiProvider | null, model: string | null) => {
    // 选当前连接那家时平台存 undefined，保持「跟随连接」的老语义
    void updateSettings({ [modelKey]: model || undefined, ...(providerKey ? { [providerKey]: model && pv !== active ? pv ?? undefined : undefined } : {}) });
    onClose();
  };

  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true); setSaid(''); setError('');
    const out = await refreshAllProviderModels(settings);
    setRefreshing(false);
    if (!out) { setError(copyText('还没有任何服务商配好 Key——先去「连接」卡填 Key')); return; }
    // 视觉档空缺 + 列表里识别到能看图的模型 → 自动填上（用户口径：表更新完就直接填）
    const auto = autoFillVisionPatch(settings, out.profiles);
    void updateSettings({ aiProfiles: out.profiles, ...(auto?.patch ?? {}) });
    setSaid([
      out.okParts.length ? copyFill('已更新：{0}', out.okParts.join('、')) : '',
      auto ? copyFill('视觉档原来空着，已自动填入 {0}（可在「视觉」档更换或停用）', auto.label) : '',
    ].filter(Boolean).join('\n'));
    setError([
      out.skipped.length ? copyFill('跳过：{0}', out.skipped.join('；')) : '',
      out.stale.length ? copyFill('这些档在用的模型已不在官方最新列表里，可能下线了，建议换一个：{0}', out.stale.join('；')) : '',
    ].filter(Boolean).join('\n'));
  };

  const filterLabel = copyText(mode === 'vision' ? '只看能看图' : mode === 'audio' ? '只看能听写' : '只看对话');
  const fastModel = liveModelOf(settings, active);
  const follow = (): string => {
    if (fast) return copyFill('默认（{0}）', getProviderConfig(active).defaultModel);
    if (mode === 'vision') return copyText('不启用（拍照记账退回本地 OCR / 手输）');
    if (mode === 'audio') return copyText('不启用（不显示语音话筒）');
    if (mode === 'deliberate') return copyFill('跟随快速响应（{0}）', fastModel);
    return copyFill('跟随深思熟虑档（{0}）', settings.navigatorModel?.trim() ? `${getProviderConfig(settings.navigatorProvider ?? active).label} · ${effectiveModelName(settings.navigatorModel)}` : fastModel);
  };
  const tick = <Mark name="tick" size={18} />;
  const title = copyText(fast ? '快速响应 · 选择模型' : mode === 'assistant' ? '助手专属模型' : mode === 'vision' ? '视觉 · 选择模型' : mode === 'audio' ? '听觉 · 选择模型' : '深思熟虑 · 选择模型');

  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title={title}>
      <div className="space-y-5">
        <div className="mp-say"><Intro mode={mode} /></div>
        <Field label="搜索模型名"><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="比如 deepseek" className="w-full px-3 py-2" /></Field>
        <div className="mp-tools">
          <Chips label="筛选" value={only ? 1 : 0} onPick={() => setOnly((v) => !v)} items={[{ value: 1, label: filterLabel }]} />
          <AltButton className="vf-sm" onClick={() => void refresh()} disabled={refreshing} aria-busy={refreshing || undefined}>{refreshing ? '拉取中…' : '刷新列表'}</AltButton>
        </div>
        {/* 拉到了几家、跳过几家是一次说完的，分成好消息和要留意的两段 */}
        <FormNote>{said && <span className="whitespace-pre-wrap">{said}</span>}</FormNote>
        <FormError>{error && <span className="whitespace-pre-wrap">{error}</span>}</FormError>

        {/* 跟随 / 默认（自定义服务商没有默认模型：快速响应档必须选一个，不给「默认」这一行） */}
        {!(fast && active === 'custom') && <Entry on={!currentModel} onTap={() => pick(null, null)} text={follow()} side={!currentModel && tick} />}

        {sections.map(({ pv, all, shown, aggregator }) => (
          <section key={pv} className="mp-part">
            <PartHead label={getProviderConfig(pv).label} note={all.length === 0 ? '未拉取' : shown.length < all.length ? <>{shown.length} / {all.length} 个</> : <>{all.length} 个</>}>
              {pv === active && <MiniTag>当前连接</MiniTag>}
              {aggregator && <MiniTag>聚合平台</MiniTag>}
            </PartHead>
            {all.length === 0 ? (
              <p className="vf-h">还没拉过这家的模型列表——点上面的「刷新列表」（不支持 /models 的第三方网关会提示跳过，直接手填即可）。</p>
            ) : shown.length === 0 ? (
              <p className="vf-h">没有匹配的条目（试试关掉「{filterLabel}」或换个关键词）。</p>
            ) : shown.map((m) => {
              // 存档里若是退役名（如 deepseek-v4-flash），按它的继任者对号
              const on = !!currentModel && effectiveModelName(currentModel) === m && currentPv === pv, born = familyBadge(pv, m), sees = settings.aiProfiles?.[pv]?.modelCaps?.[m]?.image === true;
              return (
                <Entry
                  key={m} on={on} onTap={() => pick(pv, m)} text={m}
                  side={(sees || born || on) && <span className="mp-side">{sees && <MiniTag>能看图</MiniTag>}{born && <MiniTag>{born}</MiniTag>}{on && tick}</span>}
                />
              );
            })}
          </section>
        ))}
        {!sections.some((s) => s.all.length) && <p className="vf-h">「测试连接」成功时会自动拉一次当前家的列表。</p>}
      </div>
    </SheetModal>
  );
};
