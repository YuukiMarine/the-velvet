import { Suspense, lazy, useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import type { ButtonHTMLAttributes } from 'react';
import { motion } from 'motion/react';
import { Mark } from '@/ui/Mark';
import { useAppStore, toLocalDateKey, DEFAULT_SUMMARY_PROMPT_PRESETS, FAMILIAR_FACE_PRESETS } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { PeriodSummary, PeriodSummaryFollowUp, SummaryPeriod } from '@/types';
import DOMPurify from 'dompurify';
import { SheetModal } from '@/components/SheetModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AltButton, CheckRow, Chips, Field, FormError } from '@/ui/dialog/parts';
import { aiConfigured, chatStream, type AIConfig } from '@/utils/aiClient';
import { effectiveModelName } from '@/utils/aiProviders';
import { renderMarkdown } from '@/utils/markdown';
import { ThinkingCircle } from '@/components/astrology/ThinkingCircle';
import { useThinkProgress } from '@/utils/thinkProgress';
import { FAMILIAR_FACE_ICONS, NAVIGATOR_VOICE_ID, SUMMARY_FOLLOWUP_LIMIT, SUMMARY_FOLLOWUP_MAX_TOKENS, followUpsOf, isNavigatorVoice, visibleSummaryText, parseSummaryResult, summaryKindOf, annualWindowYear, annualTeaserYear, annualSummaryOf, isLocalRecap, voiceNameOf } from '@/utils/summaryAI';
import { useNavigatorStore } from '@/store/navigator';
import { archiveDraft, archiveRecap } from '@/utils/annualRun';
import { freshUnreadSummary, markAnnualEntrySeen } from '@/utils/reportNotice';
import {
  useSummaryJobs, startSummaryJob, continueSummaryJob, cancelSummaryJob, discardSummaryJob,
  restoreSummaryDraft, attachDraftFollowUp, isSummaryJobRunning, resolveKeyFor,
  SUMMARY_CONTINUE_LIMIT, type SummaryJob,
} from '@/utils/summaryJobs';
import { useWatchAIJob } from '@/utils/aiJobs';
import { copyText, latinName, copyTable, dateLang } from '@/i18n/core';

// 年终总结的几块（第 38 批 bb）：入口卡、归档卡、信纸。用到才下载；高度先占好，卡来了不跳
const annual = () => import('@/components/annual/SummaryAnnual');
const AnnualEntry = lazy(() => annual().then(m => ({ default: m.AnnualEntry })));
const AnnualTease = lazy(() => annual().then(m => ({ default: m.YearTeaseCard })));
const AnnualKept = lazy(() => annual().then(m => ({ default: m.YearKeptCard })));
const AnnualJobCard = lazy(() => annual().then(m => ({ default: m.AnnualJobCard })));
const AnnualPaper = lazy(() => annual().then(m => ({ default: m.AnnualPaper })));
const hold = (h: number) => <div style={{ height: h }} />;
const yearOf = (s: { startDate: string }): number => Number(s.startDate.slice(0, 4));

// ── 错误信息格式化（识别 CORS / 网络类错误）────────────────
function formatApiError(e: unknown): string {
  if (!(e instanceof Error)) return '生成失败，请重试';
  // CORS 或网络中断时浏览器抛出 TypeError: Failed to fetch
  if (e instanceof TypeError && /failed to fetch|network/i.test(e.message)) {
    return '网络请求失败：无法连接到 API 服务。\n若在浏览器中使用，部分 API 可能因跨域（CORS）限制无法直接访问，建议在 Android 客户端或支持 CORS 的接口下使用此功能。';
  }
  return e.message;
}

// ── 打字光标 ─────────────────────────────────────────────
function Cursor() {
  return (
    <motion.span
      animate={{ opacity: [1, 0] }}
      transition={{ repeat: Infinity, duration: 0.6, ease: 'linear' }}
      className="inline-block w-0.5 h-4 bg-primary align-middle ml-0.5"
    />
  );
}

/** 思考中的魔法阵。颜色借勾选框那支（--fk-on）：每个频道、白天夜间都压得住面板；它要自己算透明度，得给 #rrggbb，所以现读 */
function Thinking({ progress, label }: { progress: number; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [color, setColor] = useState<string>();
  useLayoutEffect(() => {
    const v = box.current ? getComputedStyle(box.current).getPropertyValue('--fk-on').trim() : '';
    if (/^#[0-9a-f]{6}$/i.test(v)) setColor(v);
  }, []);
  return (
    <div ref={box} className="flex flex-col items-center py-4">
      <ThinkingCircle progress={progress} size={128} color={color} textColor="inherit" variant="spokes" label={label} />
    </div>
  );
}

// ── 周期选择器 ────────────────────────────────────────────
interface PeriodSelectorProps {
  value: { period: SummaryPeriod; startDate: string; endDate: string };
  onChange: (v: { period: SummaryPeriod; startDate: string; endDate: string }) => void;
}

function getWeekRange(offset = 0) {
  const now = new Date();
  const dow = now.getDay();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((dow + 6) % 7) + offset * 7);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return {
    startDate: toLocalDateKey(monday),
    endDate: toLocalDateKey(sunday),
  };
}

function getMonthRange(offset = 0) {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const last = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
  return {
    startDate: toLocalDateKey(first),
    endDate: toLocalDateKey(last),
  };
}

function PeriodSelector({ value, onChange }: PeriodSelectorProps) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [monthOffset, setMonthOffset] = useState(0);

  const handleWeekChange = (delta: number) => {
    const next = weekOffset + delta;
    setWeekOffset(next);
    onChange({ period: 'week', ...getWeekRange(next) });
  };
  const handleMonthChange = (delta: number) => {
    const next = monthOffset + delta;
    setMonthOffset(next);
    onChange({ period: 'month', ...getMonthRange(next) });
  };
  const switchPeriod = (p: SummaryPeriod) => {
    if (p === 'week') { setWeekOffset(0); onChange({ period: 'week', ...getWeekRange(0) }); }
    else { setMonthOffset(0); onChange({ period: 'month', ...getMonthRange(0) }); }
  };
  const fmt = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`;
  const label = (() => {
    const s = new Date(value.startDate), e = new Date(value.endDate);
    return s.getFullYear() === e.getFullYear()
      ? `${s.getFullYear()}年 ${fmt(s)} ~ ${fmt(e)}`
      : `${value.startDate} ~ ${value.endDate}`;
  })();

  const week = value.period === 'week';

  return (
    <Field label="选择时间范围" group>
      <Chips cols={2} label="周期" value={value.period} onPick={switchPeriod} items={[{ value: 'week', label: <span>周总结</span> }, { value: 'month', label: <span>月总结</span> }]} />
      <div className="mt-2.5 flex items-center gap-2">
        <AltButton className="vf-sm" aria-label="上一期" onClick={() => week ? handleWeekChange(-1) : handleMonthChange(-1)}>‹</AltButton>
        <div className="min-w-0 flex-1 text-center text-sm font-bold tabular-nums">{label}</div>
        <AltButton className="vf-sm" aria-label="下一期" disabled={(week ? weekOffset : monthOffset) >= 0} onClick={() => week ? handleWeekChange(1) : handleMonthChange(1)}>›</AltButton>
      </div>
    </Field>
  );
}

// ── 归档列表 ───────────────────────────────────────────────
function ArchiveList({ summaries, onSelect, onDelete }: {
  summaries: PeriodSummary[];
  onSelect: (s: PeriodSummary) => void;
  onDelete: (s: PeriodSummary) => void;
}) {
  if (summaries.length === 0) {
    return (
      <div className="py-12 text-center">
        <Mark name="folder" size={44} className="mx-auto mb-3 opacity-70" />
        <p className="text-sm font-bold">暂无归档总结</p>
        <p className="mt-1 text-xs opacity-80">生成的总结保存后将在此显示</p>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {summaries.map(s => { const kind = summaryKindOf(s); return kind === 'year' ? (
        <div key={s.id}>
          <Suspense fallback={hold(104)}><AnnualKept summary={s} onRead={() => onSelect(s)} /></Suspense>
          <div className="mt-1.5 flex items-center gap-2 pl-1 text-xs">
            <span className="min-w-0 flex-1 truncate opacity-80">
              {isLocalRecap(s) ? '只有开场，没有信' : <>{FAMILIAR_FACE_ICONS[s.promptPresetId] && <><Mark inline name={FAMILIAR_FACE_ICONS[s.promptPresetId]} /> </>}{voiceNameOf({ id: s.promptPresetId, name: s.promptPresetName })}写的信</>}
              {' · '}{new Date(s.createdAt).toLocaleDateString(dateLang())}{followUpsOf(s).length > 0 ? ` · 追问 ${followUpsOf(s).length}` : ''}
            </span>
            <AltButton className="vf-sm" onClick={() => onDelete(s)}>删除</AltButton>
          </div>
        </div>
      ) : (
        <div key={s.id} className="vf-group relative flex items-center gap-3 overflow-hidden">
          <VelvetWatermark />
          <div className="relative min-w-0 flex-1 cursor-pointer" onClick={() => onSelect(s)}>
            <div className="mb-1.5 flex items-center gap-2">
              <span className="vf-l !mb-0 shrink-0">{kind === 'week' ? '周' : '月'}</span>
              {s.autoWritten && <span className="shrink-0 text-xs opacity-80">自动</span>}
              {!s.viewedAt && <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" aria-label="未读" />}
            </div>
            <div className="text-sm font-bold leading-snug">{s.label}</div>
            <div className="mt-1 flex flex-wrap gap-x-3 text-xs leading-relaxed opacity-80">
              <span>+{s.totalPoints} 点</span><span>{s.activityCount} 条记录</span>
              <span>{FAMILIAR_FACE_ICONS[s.promptPresetId] && <><Mark inline name={FAMILIAR_FACE_ICONS[s.promptPresetId]} /> </>}{voiceNameOf({ id: s.promptPresetId, name: s.promptPresetName })}</span>
              {followUpsOf(s).length > 0 && <span>追问 {followUpsOf(s).length}</span>}
              <span>{new Date(s.createdAt).toLocaleDateString(dateLang())}</span>
            </div>
          </div>
          <div className="relative flex shrink-0 flex-col gap-2">
            <AltButton className="vf-sm" onClick={() => onSelect(s)}>查看</AltButton>
            <AltButton className="vf-sm" onClick={() => onDelete(s)}>删除</AltButton>
          </div>
        </div>
      ); })}
    </div>
  );
}

// ── 正文 ──────────────────────────────────────────────────
function SummaryBody({ text, streaming }: { text: string; streaming: boolean }) {
  return (
    <div className="vf-group relative overflow-hidden text-sm leading-relaxed">
      <VelvetWatermark />
      <div className="relative md-body" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(renderMarkdown(text)) }} />
      {streaming && <Cursor />}
    </div>
  );
}

/** 底下那排按钮：和 SheetActions 一个样子。要挂 testid、有时只有一个，所以自己摆 */
const FootButton = ({ quiet = false, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { quiet?: boolean }) => (
  <button type="button" {...rest} className={`min-w-0 flex-1 rounded-xl disabled:opacity-50 ${quiet ? 'bg-gray-100 dark:bg-gray-800' : 'bg-primary text-white'}`} />
);

// ── 追问区（v2.7.0.6：多轮，上限 SUMMARY_FOLLOWUP_LIMIT；角色的问题当默认输入）──
interface FollowUpAreaProps {
  cfg: AIConfig | null;
  /** system + user 原始消息 */
  baseMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> | null;
  content: string;
  followUps: PeriodSummaryFollowUp[];
  question?: string;
  onFollowUpComplete: (fu: PeriodSummaryFollowUp) => void;
}

/** 一问一答 */
const Turn = ({ no, q, a, live = false }: { no: number; q: string; a: string; live?: boolean }) => (
  <Field group label={`追问 ${no}`}>
    <p className="text-sm font-bold leading-relaxed">{q}</p>
    <div className="vf-group mt-2 text-sm leading-relaxed">
      <div className="md-body" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(renderMarkdown(a)) }} />
      {live && <Cursor />}
    </div>
  </Field>
);

function FollowUpArea({ cfg, baseMessages, content, followUps, question, onFollowUpComplete }: FollowUpAreaProps) {
  const [input, setInput] = useState('');
  const [liveQ, setLiveQ] = useState('');
  const [liveA, setLiveA] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const remaining = SUMMARY_FOLLOWUP_LIMIT - followUps.length;
  const canAsk = !!cfg && !!baseMessages && remaining > 0;

  const ask = useCallback(async (q: string) => {
    const question = q.trim();
    if (!question || !cfg || !baseMessages || streaming) return;
    setError(null);
    setStreaming(true);
    setLiveQ(question);
    setLiveA('');
    const ac = new AbortController();
    abortRef.current = ac;
    let answer = '';
    try {
      const messages = [
        ...baseMessages,
        { role: 'assistant' as const, content },
        ...followUps.flatMap(f => [
          { role: 'user' as const, content: f.question },
          { role: 'assistant' as const, content: f.answer },
        ]),
        // 系统提示里的写法规则要求正文后带 META 行；追问不需要（就算模型照写了，下面也会剥掉）
        { role: 'user' as const, content: `${question}\n\n（直接回答即可，不需要 ${'<<<META>>>'} 那两行。）` },
      ];
      for await (const chunk of chatStream(cfg, messages, { temperature: 0.7, maxTokens: SUMMARY_FOLLOWUP_MAX_TOKENS, signal: ac.signal })) {
        answer += chunk;
        setLiveA(visibleSummaryText(answer));
      }
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) setError(formatApiError(e));
    } finally {
      setStreaming(false);
    }
    const clean = parseSummaryResult(answer).content;
    if (clean.trim()) {
      onFollowUpComplete({ question, answer: clean, createdAt: new Date() });
      setLiveQ('');
      setLiveA('');
      setInput('');
    }
  }, [cfg, baseMessages, content, followUps, streaming, onFollowUpComplete]);

  const showQuestionChip = followUps.length === 0 && !!question && !input && !streaming;

  return (
    <div className="space-y-4">
      {followUps.map((f, i) => <Turn key={`${f.createdAt instanceof Date ? f.createdAt.getTime() : String(f.createdAt)}-${i}`} no={i + 1} q={f.question} a={f.answer} />)}
      {(streaming || liveA) && <Turn no={followUps.length + 1} q={liveQ} a={liveA} live={streaming} />}

      {canAsk && !streaming && (
        <Field group label={followUps.length === 0 ? '还有疑问？可以追问' : `还可以追问 ${remaining} 次`}>
          {showQuestionChip && (
            <AltButton className="vf-sm mb-2 !block max-w-full truncate" title={question} onClick={() => setInput(question!)}>
              <span>回答对方的问题：{question}</span>
            </AltButton>
          )}
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && !streaming && void ask(input)}
              placeholder={question && followUps.length === 0 ? '回答上面的问题，或者问点别的' : '例如：如何具体提升知识属性？'}
              className="min-w-0 flex-1 px-3 py-2"
            />
            <AltButton className="shrink-0" onClick={() => void ask(input)} disabled={!input.trim()}>发送</AltButton>
          </div>
        </Field>
      )}

      {!cfg && baseMessages && remaining > 0 && <p className="text-xs leading-relaxed opacity-80">当前没有这份总结所用平台的 API Key，无法在此追问。</p>}
      {!baseMessages && <p className="text-xs leading-relaxed opacity-80">这条归档生成于较早版本，没有保留追问所需的上下文，无法在此追问。</p>}
      {remaining <= 0 && followUps.length > 0 && <p className="text-xs opacity-80">追问机会已用完。</p>}
      {error && <FormError><span className="whitespace-pre-line">{error}</span></FormError>}
    </div>
  );
}

// ── 流式期间的主题色粒子 ──────────────────────────────────
function StreamingParticles() {
  const particles = useMemo(() => Array.from({ length: 14 }, (_, i) => ({
    id: i,
    leftPct: Math.random() * 100,
    size: 2 + Math.random() * 3,
    duration: 6 + Math.random() * 5,
    delay: Math.random() * 6,
    opacity: 0.22 + Math.random() * 0.28,
    rise: 400 + Math.random() * 200,
    drift: (Math.random() - 0.5) * 40,
  })), []);
  // 贴着滚动区的底边（sticky + 零高）：正文怎么滚都在眼前，也不会把内容撑高
  return (
    <div aria-hidden="true" className="pointer-events-none sticky bottom-0 h-0">
      <div className="absolute -inset-x-4 -bottom-4 h-[60vh] overflow-hidden">
        {particles.map(p => (
          <motion.div
            key={p.id}
            className="absolute rounded-full bg-primary"
            style={{ left: `${p.leftPct}%`, bottom: -10, width: p.size, height: p.size, opacity: p.opacity, boxShadow: '0 0 8px var(--color-primary)' }}
            animate={{ y: [0, -p.rise], opacity: [0, p.opacity, p.opacity, 0], x: [0, p.drift] }}
            transition={{ duration: p.duration, delay: p.delay, repeat: Infinity, ease: 'easeOut' }}
          />
        ))}
      </div>
    </div>
  );
}

// ── THE VELVET 水印 ──────────────────────────────────────
function VelvetWatermark() {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 flex items-center justify-center overflow-hidden pointer-events-none select-none"
    >
      <span
        className="text-5xl font-black tracking-[0.3em] text-gray-900 dark:text-white opacity-[0.04] dark:opacity-[0.06] rotate-[-12deg] whitespace-nowrap"
        style={{ fontFamily: 'sans-serif' }}
      >
        {latinName()}
      </span>
    </div>
  );
}

// ── 风格快速切换器 ────────────────────────────────────────

interface StyleQuickSwitcherProps {
  activeId: string;
  onPick: (id: string) => void;
  customPresets: Array<{ id: string; name: string; isBuiltin?: boolean }>;
  /** 当前助手人格的名字（第 35 批 i）：「助手 · 名字」那枚胶囊 */
  navigatorName: string;
  /** 开着「深思熟虑」档 */
  deliberate: boolean;
}

/** 风格选择：上面 4 位「熟悉的人」只留图形（用户口径：去掉名字更有意思），选中了名字写在标签上；下面是其他内置 / 自定义风格 */
function StyleQuickSwitcher({ activeId, onPick, customPresets, navigatorName, deliberate }: StyleQuickSwitcherProps) {
  const familiars = FAMILIAR_FACE_PRESETS.filter(p => FAMILIAR_FACE_ICONS[p.id]);
  const familiarIds = new Set(familiars.map(f => f.id));
  const otherPresets = [
    ...FAMILIAR_FACE_PRESETS.filter(p => !familiarIds.has(p.id)),
    ...DEFAULT_SUMMARY_PROMPT_PRESETS,
    ...customPresets,
  ].reduce<Array<{ id: string; name: string }>>((acc, p) => {
    if (familiarIds.has(p.id)) return acc;
    if (acc.some(x => x.id === p.id)) return acc;
    acc.push({ id: p.id, name: voiceNameOf(p) });
    return acc;
  }, []);
  const activeFamiliar = familiars.find(f => f.id === activeId);

  return (
    <Field
      group label={activeFamiliar ? `当前风格 · ${voiceNameOf(activeFamiliar)}` : '当前风格'}
      hint={<>
        {isNavigatorVoice(activeId)
          ? `由你现在的助手「${navigatorName}」来写：它平时的口吻，但是一封信（可以有标题和表格）；信不会进它的聊天记录`
          : '点击切换；在设置「AI 总结」里可新增 / 编辑自定义风格'}
        {deliberate ? '。已开启深思熟虑档：更贴，但要多等一会儿' : ''}
      </>}
    >
      <Chips
        label="熟悉的人" value={activeId} onPick={onPick}
        items={familiars.map(f => ({ value: f.id, label: <><span aria-hidden title={voiceNameOf(f)}><Mark name={FAMILIAR_FACE_ICONS[f.id]} size={19} /></span><span className="sr-only">{voiceNameOf(f)}</span></> }))}
      />
      {/* 最前面一枚是「用当前助手的口吻写」（第 35 批 i） */}
      <Chips
        className="mt-2" label="其他风格" value={activeId} onPick={onPick}
        items={[{ value: NAVIGATOR_VOICE_ID, label: <span>助手 · {navigatorName}</span> }, ...otherPresets.map(p => ({ value: p.id, label: p.name }))]}
      />
    </Field>
  );
}

// ── 主 SummaryModal ────────────────────────────────────────
interface SummaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultPeriod?: SummaryPeriod;
  /** 打开时直达这份总结（助手的「看总结」/ 通知点击）；找不到就照常进生成页 */
  openSummaryId?: string;
}

type ModalView = 'generate' | 'result' | 'archive' | 'view';

const StatsGrid = ({ items }: { items: Array<{ label: string; value: string }> }) => (
  <div className="grid grid-cols-3 gap-2">
    {items.map(item => (
      <div key={item.label} className="vf-group !px-1.5 !py-3 text-center">
        <div className="text-xs opacity-80">{item.label}</div>
        <div className="mt-0.5 truncate text-sm font-bold">{item.value}</div>
      </div>
    ))}
  </div>
);

export default function SummaryModal({ isOpen, onClose, defaultPeriod = 'week', openSummaryId }: SummaryModalProps) {
  const { settings, summaries, saveSummary, deleteSummary, loadSummaries, updateSettings, markSummaryViewed } = useAppStore(useShallow(s => ({ settings: s.settings, summaries: s.summaries, saveSummary: s.saveSummary, deleteSummary: s.deleteSummary, loadSummaries: s.loadSummaries, updateSettings: s.updateSettings, markSummaryViewed: s.markSummaryViewed })));
  const job = useSummaryJobs(s => s.job);
  // 当前助手人格的名字（第 35 批 i）：风格条那枚「助手 · 名字」
  const navigatorName = useNavigatorStore(s => s.activePreset().name);
  const running = isSummaryJobRunning(job);
  // 第 27 批：弹层开着 = 人在看总结（顶部横幅不再提、写完不另发通知）
  useWatchAIJob('summary', isOpen);
  const progress = useThinkProgress(job?.tracker ?? null, job?.status === 'thinking');

  const [view, setView] = useState<ModalView>('generate');
  const [periodState, setPeriodState] = useState<{ period: SummaryPeriod; startDate: string; endDate: string }>(() =>
    defaultPeriod === 'month' ? { period: 'month', ...getMonthRange(0) } : { period: 'week', ...getWeekRange(0) }
  );
  // 年终总结的卡：12/24～1 月底挂出来（一月里说的是去年），点开直接放；12 月前三周是一张预告
  const annualYear = annualWindowYear();
  const teaserYear = annualYear === null ? annualTeaserYear() : null;
  const [selectedSummary, setSelectedSummary] = useState<PeriodSummary | null>(null);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [doomed, setDoomed] = useState<PeriodSummary | null>(null);
  const [saving, setSaving] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  const noApiKey = !aiConfigured(settings);

  useEffect(() => {
    if (!isOpen) return;
    loadSummaries();
    setConfirmRegen(false);
    setDoomed(null);
    setSelectedSummary(null);
    // 年度入口挂着的时候开过弹层 = 看到入口了：记录页的红点不必再亮（以前只能靠归档一份年度总结来消）
    const windowYear = annualWindowYear();
    if (windowYear !== null) markAnnualEntrySeen(windowYear);
    // 指定了某份总结（看总结 / 通知点开）→ 由下面那个 effect 直达；否则有在跑的任务 / 草稿就进结果页
    if (openSummaryId) { setView('generate'); return; }
    const had = !!useSummaryJobs.getState().job || restoreSummaryDraft();
    setView(had ? 'result' : 'generate');
  }, [isOpen, loadSummaries, openSummaryId]);

  // 直达指定总结：summaries 加载到了就打开它（只跳一次）
  const jumpedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isOpen) { jumpedRef.current = null; return; }
    if (!openSummaryId || jumpedRef.current === openSummaryId) return;
    const target = summaries.find(x => x.id === openSummaryId);
    if (!target) return;
    jumpedRef.current = openSummaryId;
    void markSummaryViewed(target.id);
    setSelectedSummary(target.viewedAt ? target : { ...target, viewedAt: new Date() });
    setView('view');
  }, [isOpen, openSummaryId, summaries, markSummaryViewed]);

  const freshReport = freshUnreadSummary(summaries);
  const writtenAnnual = annualYear !== null ? annualSummaryOf(summaries, annualYear) : undefined;
  const genDisabled = noApiKey || running;
  const openArchived = (s: PeriodSummary) => { void markSummaryViewed(s.id); setSelectedSummary(s.viewedAt ? s : { ...s, viewedAt: new Date() }); setView('view'); };
  const autoWrite = settings.summaryAutoWrite !== false;

  // 能滚的是弹窗的正文区，不是这里的根。换一页从头看起；流式时跟着滚到底
  const scroller = () => bodyRef.current?.closest('.vs-body');
  useLayoutEffect(() => { scroller()?.scrollTo(0, 0); }, [view]);
  useEffect(() => {
    const el = scroller();
    if (el && view === 'result' && job?.status === 'streaming') el.scrollTop = el.scrollHeight;
  }, [job?.text, job?.status, view]);

  const handleGenerate = () => {
    startSummaryJob({ settings, ...periodState });
    setView('result');
  };

  /** 失败后重试：按**这份任务**的周期重来（不读弹层上的选择）；年度的数字用刚才放过的那一份 */
  const retryJob = () => {
    if (!job) return;
    const { period, startDate, endDate, recap } = job;
    cancelSummaryJob();
    startSummaryJob({ settings, period, startDate, endDate, recap });
    setView('result');
  };

  const handleSave = async () => {
    if (!job?.draft || saving) return;
    setSaving(true);
    try {
      const toSave = await archiveDraft(job.draft);
      setSelectedSummary(toSave);
      setView('view');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerate = () => {
    if (job?.draft) { setConfirmRegen(true); return; }
    cancelSummaryJob();
    setView('generate');
  };

  const handleStop = () => {
    cancelSummaryJob();
    setView('generate');
  };

  /** 归档视图里完成一次追问 → 立刻写回该 summary */
  const handleArchivedFollowUpSaved = async (fu: PeriodSummaryFollowUp) => {
    if (!selectedSummary) return;
    const updated: PeriodSummary = { ...selectedSummary, followUps: [...followUpsOf(selectedSummary), fu], followUp: undefined };
    await saveSummary(updated);
    setSelectedSummary(updated);
  };

  const cfgFor = (rc: PeriodSummary['reqContext'] | undefined): AIConfig | null => {
    if (!rc) return null;
    const key = resolveKeyFor(settings, rc.provider);
    // 存档里的模型名可能已退役：追问前换成继任者（effectiveModelName），不然 404
    return key ? { apiKey: key, baseUrl: rc.baseUrl, model: effectiveModelName(rc.model), provider: rc.provider } : null;
  };

  const jobStats = (j: SummaryJob) => {
    const src = j.req ?? j.draft;
    return [
      { label: '总加点', value: src ? `+${src.totalPoints}` : '…' },
      { label: '记录数', value: src ? `${src.activityCount}` : '…' },
      { label: '风格', value: j.req ? voiceNameOf(j.req.preset) : j.draft ? voiceNameOf({ id: j.draft.promptPresetId, name: j.draft.promptPresetName }) : '…' },
    ];
  };

  /** 标题条只放得下几个字：是哪一期写在正文第一行 */
  const title = (() => {
    if (view === 'generate') return copyText('成长总结');
    if (view === 'archive') return copyText('历史总结');
    if (view === 'view') return copyText(selectedSummary ? copyTable({ week: '周总结', month: '月总结', year: '年终总结' })[summaryKindOf(selectedSummary)] : '总结详情');
    if (!job) return copyText('总结预览');
    if (job.status === 'preparing') return copyText('正在整理');
    if (job.status === 'thinking') return copyText('正在读记录');
    if (job.status === 'streaming') return copyText('正在书写');
    if (job.status === 'error') return copyText('生成失败');
    return copyText('总结草稿');
  })();

  /** 手上有一份在写 / 没归档的，先回到它那里 */
  const backToJob = <FootButton onClick={() => setView(job ? 'result' : 'generate')}>{job ? (running ? '回到进行中的总结' : '回到草稿') : '生成新总结'}</FootButton>;

  const footer = (
    <div className="flex gap-3">
      {view === 'generate' && <>
        <FootButton quiet onClick={() => setView('archive')}>历史总结</FootButton>
        <FootButton disabled={genDisabled} onClick={handleGenerate} data-testid="summary-generate">生成总结</FootButton>
      </>}
      {view === 'result' && job && (job.status === 'error' ? <>
        <FootButton quiet onClick={handleStop}>返回</FootButton>
        <FootButton onClick={retryJob} data-testid="summary-retry">重试</FootButton>
      </> : <>
        {running ? <FootButton quiet onClick={handleStop}>停止</FootButton> : <FootButton quiet onClick={handleRegenerate}>重新生成</FootButton>}
        <FootButton disabled={running || !job.draft || saving} onClick={() => void handleSave()}>{running ? '生成中…' : saving ? '保存中…' : '归档保存'}</FootButton>
      </>)}
      {view === 'result' && !job && <FootButton onClick={() => setView('generate')}>生成新总结</FootButton>}
      {view === 'archive' && <>
        {job && <FootButton quiet onClick={() => setView('generate')}>返回</FootButton>}
        {backToJob}
      </>}
      {view === 'view' && <>
        <FootButton quiet onClick={() => setView('archive')}>历史总结</FootButton>
        {backToJob}
      </>}
    </div>
  );

  return (
    <>
      <SheetModal isOpen={isOpen} onClose={onClose} title={title} ghost="REVIEW" footer={footer}>
        {/* 字色写在这一层：自定义主题的弹窗正文没有默认字色，夜间会成深底黑字。信里的小标题也换成面板上看得清的那支强调色（琥珀压浅黄太淡） */}
        <div key={view} ref={bodyRef} className={`text-gray-800 dark:text-gray-100 [&_.text-primary]:text-[color:var(--fk-on)] ${view === 'generate' ? 'space-y-5' : 'space-y-4'}`}>

          {/* ── 生成视图 ── */}
          {view === 'generate' && <>
            {noApiKey && (
              <div className="vf-group">
                <p className="text-sm font-bold">未配置 AI API</p>
                <p className="mt-1 text-xs leading-relaxed opacity-80">
                  请前往「设置 → AI 服务」配置 API 密钥后再使用此功能{annualYear !== null ? '。年终总结不用配也能看：点下面那张卡就行。' : ''}
                </p>
              </div>
            )}
            {/* 新写好、还没看的总结：顶部一条，点了直接打开 */}
            {freshReport && (
              <AltButton className="w-full !justify-between text-left" onClick={() => openArchived(freshReport)}>
                <span className="min-w-0">
                  <span className="block">「{freshReport.label}」写好了</span>
                  <span className="mt-0.5 block text-xs font-normal opacity-80">{freshReport.autoWritten ? '按你的设置在后台写好的，' : ''}还没看过</span>
                </span>
                <span className="shrink-0">查看 ›</span>
              </AltButton>
            )}

            {/* 年终总结（第 38 批 bb）：12/1～12/23 是预告，12/24～1 月底点开直接放 */}
            {teaserYear !== null && <Suspense fallback={hold(116)}><AnnualTease year={teaserYear} /></Suspense>}
            {annualYear !== null && <Suspense fallback={hold(writtenAnnual ? 104 : 178)}><AnnualEntry year={annualYear} saved={writtenAnnual} canWrite={!noApiKey} onRead={openArchived} /></Suspense>}

            <PeriodSelector value={periodState} onChange={setPeriodState} />
            <StyleQuickSwitcher
              activeId={settings.summaryActivePresetId ?? 'igor'}
              onPick={(id) => updateSettings({ summaryActivePresetId: id })}
              customPresets={settings.summaryPromptPresets ?? DEFAULT_SUMMARY_PROMPT_PRESETS}
              navigatorName={navigatorName}
              deliberate={!!settings.summaryDeliberate}
            />

            <div className="space-y-2.5">
              {/* 自动撰写上一期（v2.7.0.6，默认开） */}
              <CheckRow
                checked={autoWrite} onChange={v => updateSettings({ summaryAutoWrite: v })}
                title="自动撰写上一期总结" hint="新的一周、一个月第一次打开时，上一期还没写就在后台写好，写完提醒你一次。用当前选的风格。"
              />
              {/* 是否统计特殊条目：勾上了才说包括哪些 */}
              <CheckRow
                checked={settings.summaryIncludeSpecial === true} onChange={v => updateSettings({ summaryIncludeSpecial: v })}
                title={'同时统计"特殊条目"'}
                hint={settings.summaryIncludeSpecial === true && '包括：逆影战场击破、本周目标、逆流、升级 / 成就 / 技能解锁等。同伴（带"同伴"标签的条目）始终会被统计。'}
              />
            </div>
          </>}

          {/* ── 结果视图（后台任务驱动：流式 / 草稿 / 追问）── */}
          {view === 'result' && job && <>
            {running && <p className="text-xs opacity-80">关掉也没关系，它会在后台写完，回来就能看。</p>}
            {job.draft?.label && <p className="text-base font-black leading-snug">{job.draft.label}</p>}
            {/* 年度的：信还没影子时给一张卡，回开场里去看（有了信，纸上头自己就有那座城）；周 / 月的照旧是三格数字 */}
            {job.period !== 'year' ? <StatsGrid items={jobStats(job)} />
              : job.status !== 'streaming' && job.status !== 'done' && <Suspense fallback={hold(104)}><AnnualJobCard year={yearOf(job)} /></Suspense>}

            {job.status === 'preparing' && (
              <div className="flex items-center justify-center gap-2 py-8 text-sm opacity-80">
                <Mark name="ring" size={15} className="animate-spin" />
                正在整理这一期的简报…
              </div>
            )}

            {job.status === 'thinking' && <Thinking progress={progress} label={job.req?.deliberate ? '深思熟虑中' : '正在读你的记录'} />}

            {(job.status === 'streaming' || job.status === 'done') && (job.period === 'year'
              ? <Suspense fallback={<SummaryBody text={job.text} streaming={job.status === 'streaming'} />}><AnnualPaper year={yearOf(job)} recap={job.recap} text={job.text} date={job.draft?.createdAt} writing={job.status === 'streaming'} unsigned={job.truncated && job.continues < SUMMARY_CONTINUE_LIMIT} /></Suspense>
              : <SummaryBody text={job.text} streaming={job.status === 'streaming'} />)}

            {job.status === 'error' && <>
              <FormError><span className="whitespace-pre-line">{job.error}</span></FormError>
              {/* 年度：信没写成，开场的数字还在——先单独存下来，免得返回 / 重试时一起丢了 */}
              {job.period === 'year' && job.recap && (
                <AltButton
                  className="w-full" data-testid="summary-save-recap"
                  onClick={() => { const recap = job.recap!; void archiveRecap(recap).then(saved => { cancelSummaryJob(); setSelectedSummary(saved); setView('view'); }); }}
                >
                  只把开场存进归档（没有信）
                </AltButton>
              )}
            </>}

            {job.status === 'done' && job.truncated && (
              <div className="vf-group flex items-center gap-3">
                <p className="min-w-0 flex-1 text-xs leading-relaxed">
                  {job.continues >= SUMMARY_CONTINUE_LIMIT
                    ? '已经续写了三次，剩下的就这样吧；可以直接归档，或者重新生成。'
                    : job.error ? `没接上：${job.error}` : '这封信写到一半断了（输出被截断或连接中途断开）。可以让它从断处接着写。'}
                </p>
                {job.continues < SUMMARY_CONTINUE_LIMIT && <AltButton className="vf-sm shrink-0" onClick={() => continueSummaryJob(settings)}>接着写</AltButton>}
              </div>
            )}

            {job.status === 'done' && !job.truncated && job.draft && (
              <FollowUpArea
                cfg={job.req ? { apiKey: job.req.apiKey, baseUrl: job.req.baseUrl, model: job.req.model, provider: job.req.provider } : cfgFor(job.draft.reqContext)}
                baseMessages={job.req?.messages ?? job.draft.reqContext?.messages ?? null}
                content={job.draft.content}
                followUps={job.draft.followUps ?? []}
                question={job.draft.question}
                onFollowUpComplete={attachDraftFollowUp}
              />
            )}
          </>}
          {view === 'result' && !job && <p className="py-10 text-center text-sm">没有正在进行的总结。</p>}

          {/* ── 归档列表 ── */}
          {view === 'archive' && <ArchiveList summaries={summaries} onSelect={openArchived} onDelete={setDoomed} />}

          {/* ── 单条查看 ── */}
          {view === 'view' && selectedSummary && <>
            <div>
              <p className="text-base font-black leading-snug">{selectedSummary.label}</p>
              <p className="mt-1 text-xs leading-relaxed opacity-80">
                {selectedSummary.startDate} ~ {selectedSummary.recap?.asOf ?? selectedSummary.endDate} · 生成于 {new Date(selectedSummary.createdAt).toLocaleDateString(dateLang())}
                {selectedSummary.deliberate ? ' · 深思熟虑' : ''}
              </p>
            </div>
            {summaryKindOf(selectedSummary) === 'year'
              ? isLocalRecap(selectedSummary) && <Suspense fallback={hold(104)}><AnnualKept summary={selectedSummary} /></Suspense>
              : (
                <StatsGrid items={[
                  { label: '总加点', value: `+${selectedSummary.totalPoints}` },
                  { label: '记录数', value: `${selectedSummary.activityCount}` },
                  { label: '风格', value: voiceNameOf({ id: selectedSummary.promptPresetId, name: selectedSummary.promptPresetName }) },
                ]} />
              )}
            {summaryKindOf(selectedSummary) === 'year' && !isLocalRecap(selectedSummary)
              ? <Suspense fallback={<SummaryBody text={selectedSummary.content} streaming={false} />}><AnnualPaper year={yearOf(selectedSummary)} saved={selectedSummary} recap={selectedSummary.recap} text={selectedSummary.content} date={selectedSummary.createdAt} /></Suspense>
              : <SummaryBody text={selectedSummary.content} streaming={false} />}
            {/* 归档里的追问：
                - 已落库的按轮展示
                - 还有次数 + 有 reqContext → 显示输入框，发送后立即落库 */}
            {isLocalRecap(selectedSummary) ? (
              <p className="text-xs leading-relaxed opacity-80">
                这一份只存了开场的数字，没有信。
                {annualYear !== null && selectedSummary.startDate === `${annualYear}-01-01`
                  ? `${noApiKey ? '配好 AI 服务后，' : ''}回到生成页，在那张卡下面点「写一封信」；写好归档后会替掉这一份。`
                  : ''}
              </p>
            ) : (
              <FollowUpArea
                cfg={cfgFor(selectedSummary.reqContext)}
                baseMessages={selectedSummary.reqContext?.messages ?? null}
                content={selectedSummary.content}
                followUps={followUpsOf(selectedSummary)}
                question={selectedSummary.question}
                onFollowUpComplete={handleArchivedFollowUpSaved}
              />
            )}
          </>}
        </div>
        {view === 'result' && running && <StreamingParticles />}
      </SheetModal>

      <ConfirmDialog
        isOpen={isOpen && confirmRegen} tone="danger" title="重新生成？" description="这份草稿还没归档，重新生成会把它丢掉。" confirmText="丢弃并重新生成"
        onCancel={() => setConfirmRegen(false)} onConfirm={() => { setConfirmRegen(false); discardSummaryJob(); setView('generate'); }}
      />
      <ConfirmDialog
        isOpen={isOpen && !!doomed} tone="danger" title="删除这份总结？" description={`「${doomed?.label ?? ''}」删除后不可恢复。`} confirmText="删除"
        onCancel={() => setDoomed(null)} onConfirm={() => { if (doomed) void deleteSummary(doomed.id); setDoomed(null); }}
      />
    </>
  );
}
