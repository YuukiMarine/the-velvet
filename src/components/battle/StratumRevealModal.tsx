/**
 * 影时间高塔 · 区层显形仪式（批2 §7.1）
 *
 * 三句审判问答（定调 tone）→ 单次 AI 调用产出 区层名/描述/主影 → 显形。
 * 无 Key / 失败 → 手动模式（名称+弱点，模板区层名）。
 * 替代旧「识破暗影」流程（ShadowCreateModal 已退役）。
 *
 * v2.7.0.6：生成挪到 utils/revealJobs（流式 + 后台任务）——
 *   - 仪式卡里复用召唤人格面具的滚动窗口（LiveStreamPreview）看它在想什么；
 *   - 30 秒后才露出「转到后台 / 改用手动」，之前和原来一样锁着；
 *   - 截断 → 「让它说完」续写；
 *   - 显形动画（封印音 + ShadowWarningOverlay）只在任务真正完成时放，绝不提前。
 */
import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { Shadow, AttributeId } from '@/types';
import { SHADOW_LEVEL_CONFIG } from '@/constants';
import { BOSS_ATTACK_BY_LEVEL } from '@/battle/numbers';
import { rollThemeAttribute, weekKeyOf } from '@/battle/tower';
import { playSound } from '@/utils/feedback';
import { ShadowWarningOverlay } from '@/components/battle/ShadowWarningOverlay';
import { LiveStreamPreview } from '@/components/battle/AwakeningOverlay';
import { ModalPortal } from '@/components/ModalPortal';
import { useDialogBase } from '@/ui/dialog/base';
import { zClass } from '@/utils/zIndex';
import {
  useRevealJobs, startStratumJob, resumeStratumJob, retryStratumJob, cancelStratumJob, ackStratumJob,
  REVEAL_EXIT_AFTER_MS, REVEAL_RESUME_LIMIT,
} from '@/utils/revealJobs';
import { useWatchAIJob } from '@/utils/aiJobs';
import { v4 as uuidv4 } from 'uuid';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** 显形的区层等级（= 已通关最高区层 + 1，1-5） */
  level: number;
}

const REVEAL_QA: Array<{ q: string; opts: string[] }> = [
  { q: '塔的上方传来低语：「你为何而登？」', opts: ['为了证明自己', '为了寻找答案', '只是不想停下'] },
  { q: '「你最怕在塔里遇见什么？」', opts: ['停滞不前的自己', '徒劳无功的夜晚', '无人同行的孤独'] },
  { q: '「……很好。那就上来吧。」黑暗在上方张开——', opts: ['回以沉默', '报上名号', '提剑就走'] },
];

const FALLBACK_LINES = [
  '你以为这就能击败我？',
  '这点伤害不过如此。',
  '有趣，继续吧。',
  '你真的了解自己吗？',
  '我是你内心的一部分！',
  '就这点实力还妄想战胜我？',
  '你在变强……但还不够。',
  '小心……我也在变强。',
];

/** 生成阶段：每秒刷新一次经过时间（只在 running 时挂计时器） */
function useElapsed(startedAt: number | undefined, active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active, startedAt]);
  return startedAt ? Math.max(0, now - startedAt) : 0;
}

const fmtElapsed = (ms: number): string => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function StratumRevealModal({ isOpen, onClose, level }: Props) {
  const { settings, attributes, battleState, revealStratum } = useAppStore(useShallow(s => ({ settings: s.settings, attributes: s.attributes, battleState: s.battleState, revealStratum: s.revealStratum })));
  const job = useRevealJobs(s => s.stratum);
  const generating = job?.status === 'running';
  // 第 27 批：仪式卡开着 = 人在看显形（顶部横幅不再提、写完不另发通知）
  useWatchAIJob('stratum', isOpen);
  const [step, setStep] = useState<'qa' | 'choose' | 'manual'>('qa');
  const [qaIndex, setQaIndex] = useState(0);
  const [answers, setAnswers] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualWeak, setManualWeak] = useState<AttributeId>('knowledge');
  const [warn, setWarn] = useState<{ name: string; weakAttribute: AttributeId } | null>(null);
  /** 已经为哪个任务放过显形演出（StrictMode / 重渲染都不该放两遍） */
  const playedForRef = useRef<string | null>(null);
  const elapsed = useElapsed(job?.startedAt, !!generating && isOpen);
  const canLeave = !!generating && elapsed >= REVEAL_EXIT_AFTER_MS;

  const attrNames = settings.attributeNames as Record<AttributeId, string>;
  const attrValues = Object.fromEntries(attributes.map(a => [a.id, a.points])) as Record<AttributeId, number>;
  const lastWeak = battleState?.lastDefeatedWeakAttribute;
  // 主塔区层只到 5（Lv6 顶阙走 FinalBossRevealModal）；钳按表长写，别再钉死数字
  const cfg = SHADOW_LEVEL_CONFIG[Math.min(level, SHADOW_LEVEL_CONFIG.length) - 1];

  // 批4 §6.7 主影主题：本周（周一起）五维成长点数最少者 65% 成为主题属性
  const rollTheme = (): AttributeId => {
    const weekStart = new Date(weekKeyOf(new Date()) + 'T00:00:00').getTime();
    const acts = useAppStore.getState().activities.filter(a => new Date(a.date).getTime() >= weekStart);
    const weekPoints = Object.fromEntries(
      (Object.keys(attrNames) as AttributeId[]).map(attr => [
        attr,
        acts.reduce((s, a) => s + (a.pointsAwarded?.[attr] ?? 0), 0),
      ]),
    ) as Record<AttributeId, number>;
    return rollThemeAttribute(weekPoints);
  };

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setManualName('');
    const j = useRevealJobs.getState().stratum;
    if (j && (j.status === 'truncated' || j.status === 'error')) {
      // 后台跑完但没成：回到选择页，把原因摆出来
      setStep('choose');
      setError(j.error ?? '显形失败，请重试');
      setAnswers(j.answers);
      setQaIndex(REVEAL_QA.length - 1);
    } else if (!j) {
      setStep('qa'); setQaIndex(0); setAnswers([]);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // 任务完成 → 只在弹层打开时放演出（封印音 + 预警浮层），且每个任务只放一次
  useEffect(() => {
    if (!isOpen || !job || job.status !== 'done' || !job.result) return;
    if (playedForRef.current === job.id) return;
    playedForRef.current = job.id;
    playSound('/battle-seal.mp3');
    setWarn({ name: job.result.name, weakAttribute: job.result.weakAttribute });
  }, [isOpen, job]);

  // 后台跑完没成 → 弹层还开着的话，同步到选择页
  useEffect(() => {
    if (!isOpen || !job) return;
    if (job.status === 'truncated' || job.status === 'error') {
      setStep('choose');
      setError(job.error ?? '显形失败，请重试');
    }
  }, [isOpen, job]);

  // 生成的头 30 秒退不出去；预警演出那一段的返回键交给 ShadowWarningOverlay（onBack）
  const { ref } = useDialogBase(isOpen && !warn, onClose, generating && !canLeave);

  const buildBoss = (data: {
    name: string; description: string;
    invertedAttributes: Record<AttributeId, string>;
    responseLines: string[]; weakAttribute: AttributeId;
  }): Shadow => ({
    id: uuidv4(),
    level,
    name: data.name,
    description: data.description,
    invertedAttributes: data.invertedAttributes,
    weakAttribute: data.weakAttribute,
    maxHp: cfg.maxHp,
    currentHp: cfg.maxHp,
    maxHp2: cfg.maxHp2,
    currentHp2: cfg.maxHp2,
    responseLines: data.responseLines,
    attackPower: BOSS_ATTACK_BY_LEVEL[level - 1],
    createdAt: new Date(),
  });

  const answerQa = (opt: string) => {
    playSound('/ui-menu.mp3', 0.5);
    const next = [...answers, opt];
    setAnswers(next);
    if (qaIndex < REVEAL_QA.length - 1) {
      setQaIndex(qaIndex + 1);
    } else {
      doGenerate(next);
    }
  };

  const doGenerate = (toneAnswers: string[]) => {
    setError('');
    try {
      startStratumJob({
        settings, attrNames, level, attrValues, lastWeak, answers: toneAnswers, themeAttribute: rollTheme(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '显形失败，请重试');
      setStep('choose');
    }
  };

  const doManual = async () => {
    if (!manualName.trim()) return;
    cancelStratumJob();
    const attrs = Object.keys(attrNames) as AttributeId[];
    const boss = buildBoss({
      name: manualName.trim(),
      description: `${manualName}从你内心的阴暗面诞生，盘踞在区层之巅。`,
      invertedAttributes: Object.fromEntries(attrs.map(a => [a, `缺乏${attrNames[a]}`])) as Record<AttributeId, string>,
      responseLines: [...FALLBACK_LINES],
      weakAttribute: manualWeak,
    });
    await revealStratum({
      level,
      name: `${manualName.trim().slice(0, 6)}之域`,
      description: '月光稀薄的塔层，影子在栏杆间低语。',
      themeAttribute: rollTheme(),
      boss,
    });
    playSound('/battle-seal.mp3');
    setWarn({ name: boss.name, weakAttribute: boss.weakAttribute });
  };

  const handleWarnDone = () => {
    setWarn(null);
    ackStratumJob();
    onClose();
  };

  const canResume = job?.status === 'truncated' && !!job.partial && job.resumes < REVEAL_RESUME_LIMIT;

  // portal 到 body：战场页活在 PageShell 的 stacking context 里，页内浮层对外
  // 只等效 z=1，底部导航（z-40）会盖住它（用户上报「区层显形仪式被底部栏挡住」）。
  // 见 components/ModalPortal.tsx。
  return (
    <ModalPortal>
      <ShadowWarningOverlay
        isOpen={!!warn}
        shadowName={warn?.name ?? ''}
        level={level}
        weakAttribute={warn?.weakAttribute}
        weakAttributeName={warn ? attrNames[warn.weakAttribute] : undefined}
        onDone={handleWarnDone}
        onBack={() => setWarn(null)}
      />
      <AnimatePresence>
        {isOpen && !warn && (
          <motion.div
            ref={ref} role="dialog" aria-modal="true" aria-label="区层显形仪式"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className={`fixed inset-0 ${zClass.modal} flex items-end sm:items-center justify-center p-4 outline-none`}
            style={{ background: 'rgba(0,0,0,0.87)' }}
            onClick={e => { if (generating && !canLeave) return; if (e.target === e.currentTarget) onClose(); }}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-md rounded-2xl overflow-hidden"
              style={{
                background: 'linear-gradient(160deg, #0c0628 0%, #1b1042 55%, #0a0824 100%)',
                border: '1px solid rgb(var(--color-battle-bright-rgb) / 0.4)',
              }}
            >
              <div className="p-6">
                <h2 className="text-xl font-bold text-white mb-1 text-center">🗼 区层显形仪式</h2>
                <p className="text-center text-xs text-indigo-200/60 mb-4">第 {level} 区层 · 高塔上方的黑暗正在成形</p>

                {generating ? (
                  <div className="py-4">
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                      className="w-10 h-10 rounded-full border-2 border-indigo-400 border-t-transparent mx-auto mb-3"
                    />
                    <p className="text-indigo-200 text-sm text-center">区层正在显形……</p>
                    <p className="mt-1 text-center text-[10px] tabular-nums text-indigo-200/40">{fmtElapsed(elapsed)}</p>
                    {/* 召唤人格面具同款滚动窗口：看它在想什么（思维链 + 正文都进来） */}
                    <div className="mt-3">
                      <LiveStreamPreview text={job?.shown ?? ''} variant="inline" tone="violet" />
                    </div>
                    {/* 30 秒后才露出出口：纯淡入，不做任何"显形"感的动效，免得像提前弹了 */}
                    <div
                      aria-hidden={!canLeave}
                      className="mt-4 space-y-2 transition-opacity duration-700"
                      style={{ opacity: canLeave ? 1 : 0, pointerEvents: canLeave ? 'auto' : 'none' }}
                    >
                      <p className="text-center text-[11px] text-indigo-200/50">它还在想。可以先去别处，显形时会回来找你。</p>
                      <div className="flex gap-2">
                        <button
                          disabled={!canLeave}
                          onClick={onClose}
                          className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-indigo-100"
                          style={{ background: 'rgb(var(--color-battle-bright-rgb) / 0.16)', border: '1px solid rgb(var(--color-battle-bright-rgb) / 0.4)' }}
                        >
                          转到后台
                        </button>
                        <button
                          disabled={!canLeave}
                          onClick={() => { cancelStratumJob(); setStep('manual'); }}
                          className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-gray-300"
                          style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.18)' }}
                        >
                          改用手动
                        </button>
                      </div>
                    </div>
                  </div>
                ) : step === 'qa' ? (
                  <div className="space-y-4">
                    <div className="flex justify-center gap-1.5 mb-1">
                      {REVEAL_QA.map((_, i) => (
                        <span key={i} className="h-1 w-8 rounded-full" style={{ background: i <= qaIndex ? 'rgb(var(--color-battle-bright-rgb))' : 'rgba(255,255,255,0.12)' }} />
                      ))}
                    </div>
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={qaIndex}
                        initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }}
                        transition={{ duration: 0.18 }}
                        className="space-y-3"
                      >
                        <p className="text-gray-200 text-sm leading-relaxed text-center py-2">{REVEAL_QA[qaIndex].q}</p>
                        {REVEAL_QA[qaIndex].opts.map(opt => (
                          <button
                            key={opt}
                            onClick={() => answerQa(opt)}
                            className="w-full py-2.5 rounded-xl text-sm font-semibold text-indigo-100 transition-all active:scale-[0.98]"
                            style={{ background: 'rgb(var(--color-battle-bright-rgb) / 0.16)', border: '1px solid rgb(var(--color-battle-bright-rgb) / 0.4)' }}
                          >
                            {opt}
                          </button>
                        ))}
                      </motion.div>
                    </AnimatePresence>
                    <p className="text-center text-[10px] text-[#6b7280]">
                      心魔 HP {cfg.maxHp}{cfg.maxHp2 ? ` + ${cfg.maxHp2}` : ''} · 攻击 {BOSS_ATTACK_BY_LEVEL[level - 1]}
                    </p>
                  </div>
                ) : step === 'choose' ? (
                  <div className="space-y-4">
                    {error && (
                      <div className="rounded-xl px-3 py-2 space-y-1" style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.35)' }}>
                        <p className="text-red-300 text-xs leading-relaxed">{error}</p>
                        {canResume ? (
                          <p className="text-red-400/60 text-[10px]">它说到一半断了。可以让它接着说完，或者重来一遍；也可以选「手动」自行命名心魔。</p>
                        ) : job?.modelLabel ? (
                          // 写明这一步用的是哪一档、哪个模型（第 16 批）：用户以前以为跟着「快速响应」走，换了那一档还是同一个错
                          <p className="text-red-400/60 text-[10px]" data-testid="reveal-model">
                            这一步用的是「深思熟虑」档：{job.modelLabel}。可以在「设置 → AI 服务 → 模型分档」换个模型再点重试（会用新的），或选「手动」自行命名心魔。
                          </p>
                        ) : (
                          <p className="text-red-400/60 text-[10px]">请确认 API 配置可用后重试，或选「手动」自行命名心魔。</p>
                        )}
                      </div>
                    )}
                    {canResume && (
                      <button
                        onClick={() => resumeStratumJob()}
                        className="w-full py-3 rounded-xl text-white text-sm font-semibold"
                        style={{ background: 'linear-gradient(90deg, rgb(var(--color-battle-rgb)), rgb(var(--color-battle-indigo-rgb)))' }}
                      >
                        ▶ 让它说完
                      </button>
                    )}
                    <div className="flex gap-3">
                      <button
                        onClick={() => { if (job) retryStratumJob(); else doGenerate(answers); }}
                        className="flex-1 py-3 rounded-xl text-white text-sm font-semibold"
                        style={canResume
                          ? { background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)' }
                          : { background: 'linear-gradient(90deg, rgb(var(--color-battle-rgb)), rgb(var(--color-battle-indigo-rgb)))' }}
                      >
                        🔄 重试显形
                      </button>
                      <button
                        onClick={() => setStep('manual')}
                        className="flex-1 py-3 rounded-xl text-sm font-semibold"
                        style={{ background: 'rgba(255,255,255,0.1)', color: 'white', border: '1px solid rgba(255,255,255,0.2)' }}
                      >
                        ✏️ 手动
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <input data-plain
                      value={manualName}
                      onChange={e => setManualName(e.target.value)}
                      placeholder="心魔名称…"
                      className="w-full px-4 py-3 rounded-xl text-white placeholder-gray-500 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)' }}
                      onKeyDown={e => e.key === 'Enter' && void doManual()}
                    />
                    <div>
                      <p className="text-[#9ca3af] text-xs mb-1.5">弱点属性（受到该属性技能×1.5伤害）</p>
                      <div className="flex flex-wrap gap-1.5">
                        {(Object.keys(attrNames) as AttributeId[]).map(attr => (
                          <button
                            key={attr}
                            onClick={() => setManualWeak(attr)}
                            className="px-3 py-1 rounded-lg text-xs font-semibold transition-all"
                            style={{
                              background: manualWeak === attr ? 'rgb(var(--color-battle-bright-rgb) / 0.4)' : 'rgba(255,255,255,0.1)',
                              color: manualWeak === attr ? '#c4b5fd' : '#9ca3af',
                              border: manualWeak === attr ? '1px solid rgb(var(--color-battle-bright-rgb) / 0.6)' : '1px solid transparent',
                            }}
                          >
                            {attrNames[attr]}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setStep('choose')}
                        className="py-2 px-4 rounded-xl text-gray-300 text-sm"
                        style={{ background: 'rgba(255,255,255,0.1)' }}
                      >
                        返回
                      </button>
                      <button
                        onClick={() => void doManual()}
                        className="flex-1 py-2 rounded-xl text-white text-sm font-semibold"
                        style={{ background: 'linear-gradient(90deg, rgb(var(--color-battle-rgb)), rgb(var(--color-battle-indigo-rgb)))' }}
                      >
                        显形
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ModalPortal>
  );
}
