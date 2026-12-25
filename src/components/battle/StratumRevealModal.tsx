/**
 * 影时间高塔 · 区层显形仪式（批2 §7.1）
 *
 * 三句审判问答（定调 tone）→ 单次 AI 调用产出 区层名/描述/主影 → 显形。
 * 无 Key / 失败 → 手动模式（名称+弱点，模板区层名）。
 *
 * v2.7.0.6：生成挪到 utils/revealJobs（流式 + 后台任务）——
 *   - 仪式里复用召唤人格面具的滚动窗口（LiveStreamPreview）看它在想什么；
 *   - 30 秒后才露出「转到后台 / 改用手动」，之前锁着；
 *   - 截断 → 「让它说完」续写；
 *   - 显形动画（封印音 + ShadowWarningOverlay）只在任务真正完成时放，绝不提前。
 * 第 38 批：改用标准弹窗，画面和说话的方式在 rite/Rite.tsx，和顶阙共用一份。
 */
import { useState, useEffect, useRef } from 'react';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { Shadow, AttributeId } from '@/types';
import { SHADOW_LEVEL_CONFIG } from '@/constants';
import { BOSS_ATTACK_BY_LEVEL } from '@/battle/numbers';
import { rollThemeAttribute, weekKeyOf } from '@/battle/tower';
import { playSound } from '@/utils/feedback';
import { ShadowWarningOverlay } from '@/components/battle/ShadowWarningOverlay';
import { ModalPortal } from '@/components/ModalPortal';
import { SheetModal } from '@/components/SheetModal';
import { copyTable, copyText } from '@/i18n/core';
import type { DialogOption } from '@/ui/dialog/choice';
import { Choices } from '@/ui/dialog/confirmViews';
import { Chips, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import {
  useRevealJobs, startStratumJob, resumeStratumJob, retryStratumJob, cancelStratumJob, ackStratumJob, REVEAL_RESUME_LIMIT,
} from '@/utils/revealJobs';
import { useWatchAIJob } from '@/utils/aiJobs';
import { aiConfigured } from '@/utils/aiClient';
import { v4 as uuidv4 } from 'uuid';
import { RiteHint, RiteTalk, RiteThinking, RiteTrouble, RiteView, useRiteClock } from './rite/Rite';
import { copyFill } from '@/i18n/source';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** 显形的区层等级（= 已通关最高区层 + 1，1-5） */
  level: number;
}

/** lead 是旁白，q 是它说的话。选的那句原样写进提示词 */
const REVEAL_QA: { lead?: string; q: string; opts: string[] }[] = copyTable([
  { lead: '塔的上方传来低语。', q: '你为何而登？', opts: ['为了证明自己', '为了寻找答案', '只是不想停下'] },
  { q: '你最怕在塔里遇见什么？', opts: ['停滞不前的自己', '徒劳无功的夜晚', '无人同行的孤独'] },
  { lead: '黑暗在上方张开。', q: '……很好。那就上来吧。', opts: ['回以沉默', '报上名号', '提剑就走'] },
]);

const FALLBACK_LINES = copyTable([
  '你以为这就能击败我？',
  '这点伤害不过如此。',
  '有趣，继续吧。',
  '你真的了解自己吗？',
  '我是你内心的一部分！',
  '就这点实力还妄想战胜我？',
  '你在变强……但还不够。',
  '小心……我也在变强。',
]);
const FAILED = '显形失败，请重试';

export function StratumRevealModal({ isOpen, onClose, level }: Props) {
  const { settings, attributes, battleState, revealStratum } = useAppStore(useShallow(s => ({ settings: s.settings, attributes: s.attributes, battleState: s.battleState, revealStratum: s.revealStratum })));
  const job = useRevealJobs(s => s.stratum);
  const generating = job?.status === 'running';
  // 第 27 批：仪式开着 = 人在看显形（顶部横幅不再提、写完不另发通知）
  useWatchAIJob('stratum', isOpen);
  const [step, setStep] = useState<'qa' | 'choose' | 'manual'>('qa');
  const [answers, setAnswers] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualWeak, setManualWeak] = useState<AttributeId>('knowledge');
  const [saving, setSaving] = useState(false);
  const [warn, setWarn] = useState<{ name: string; weakAttribute: AttributeId; level: number } | null>(null);
  /** 放预警时这一层已经存进去了，外面传来的 level 是「下一层」，会多出一级 */
  const risen = () => useAppStore.getState().stratum?.level ?? level;
  /** 已经为哪个任务放过显形演出（StrictMode / 重渲染都不该放两遍） */
  const playedForRef = useRef<string | null>(null);
  const { canLeave, clock } = useRiteClock(job?.startedAt, !!generating && isOpen);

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
      setError(j.error ?? FAILED);
      setAnswers(j.answers);
    } else if (!j) {
      setStep('qa'); setAnswers([]);
    }
  }, [isOpen]);

  // 任务完成 → 只在弹层打开时放演出（封印音 + 预警浮层），且每个任务只放一次
  useEffect(() => {
    if (!isOpen || !job || job.status !== 'done' || !job.result) return;
    if (playedForRef.current === job.id) return;
    playedForRef.current = job.id;
    playSound('/battle-seal.mp3');
    setWarn({ name: job.result.name, weakAttribute: job.result.weakAttribute, level: risen() });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, job]);

  // 后台跑完没成 → 弹层还开着的话，同步到选择页
  useEffect(() => {
    if (!isOpen || !job) return;
    if (job.status === 'truncated' || job.status === 'error') {
      setStep('choose');
      setError(job.error ?? FAILED);
    }
  }, [isOpen, job]);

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
    if (next.length >= REVEAL_QA.length) doGenerate(next);
  };

  const doGenerate = (toneAnswers: string[]) => {
    setError('');
    try {
      startStratumJob({
        settings, attrNames, level, attrValues, lastWeak, answers: toneAnswers, themeAttribute: rollTheme(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : FAILED);
      setStep('choose');
    }
  };

  const doManual = async () => {
    const name = manualName.trim();
    if (!name || saving) return;
    setSaving(true);
    cancelStratumJob();
    const attrs = Object.keys(attrNames) as AttributeId[];
    const boss = buildBoss({
      name,
      description: copyFill('{0}从你内心的阴暗面诞生，盘踞在区层之巅。', name),
      invertedAttributes: Object.fromEntries(attrs.map(a => [a, copyFill('缺乏{0}', attrNames[a])])) as Record<AttributeId, string>,
      responseLines: FALLBACK_LINES.map(copyText),
      weakAttribute: manualWeak,
    });
    try {
      await revealStratum({
        level,
        name: copyFill('{0}之域', name.slice(0, 6)),
        description: copyText('月光稀薄的塔层，影子在栏杆间低语。'),
        themeAttribute: rollTheme(),
        boss,
      });
    } catch {
      setError('没能存下来，请再点一次「显形」');
      return;
    } finally {
      setSaving(false);
    }
    playSound('/battle-seal.mp3');
    setWarn({ name: boss.name, weakAttribute: boss.weakAttribute, level: risen() });
  };

  const handleWarnDone = () => {
    setWarn(null);
    ackStratumJob();
    onClose();
  };

  const canResume = job?.status === 'truncated' && !!job.partial && job.resumes < REVEAL_RESUME_LIMIT;
  const at = Math.min(answers.length, REVEAL_QA.length - 1), qa = REVEAL_QA[at];
  const asking = step === 'qa' && !generating, naming = step === 'manual' && !generating;
  const toManual = () => { cancelStratumJob(); setError(''); setStep('manual'); };
  // 没填 Key 时再试也是同一个结果，亮着的那项换成手动（亮着的一直排最后）
  const noKey = !aiConfigured(settings);
  const byHand: DialogOption = { label: copyText('手动'), kind: noKey ? 'primary' : 'plain', onClick: () => { setError(''); setStep('manual'); } };
  const again: DialogOption = { label: copyText('重试显形'), kind: canResume || noKey ? 'plain' : 'primary', onClick: () => { if (job) retryStratumJob(); else doGenerate(answers); } };
  const trouble: DialogOption[] = noKey ? [again, byHand] : [byHand, again, ...(canResume ? [{ label: copyText('让它说完'), kind: 'primary' as const, onClick: () => resumeStratumJob() }] : [])];

  return (
    <>
      <ModalPortal>
        <ShadowWarningOverlay
          isOpen={!!warn}
          shadowName={warn?.name ?? ''}
          level={warn?.level ?? level}
          weakAttribute={warn?.weakAttribute}
          weakAttributeName={warn ? attrNames[warn.weakAttribute] : undefined}
          onDone={handleWarnDone}
          onBack={() => setWarn(null)}
        />
      </ModalPortal>
      {/* 生成的头 30 秒退不出去；预警演出那一段的返回键交给 ShadowWarningOverlay（onBack） */}
      <SheetModal
        isOpen={isOpen && !warn} onClose={onClose} busy={(!!generating && !canLeave) || saving} title="区层显形仪式" stage="rite" ghost="SHADOW"
        titleSide={generating ? <span className="tk-clock">{clock}</span> : undefined} closable={!generating || canLeave}
        footer={naming ? <SheetActions ok="显形" onOk={() => void doManual()} onCancel={() => { setError(''); setStep('choose'); }} cancel="返回" busy={saving} disabled={!manualName.trim()} /> : undefined}
      >
        <RiteView
          level={level} seen={generating ? 3 : asking ? at : naming ? 2 : 1} busy={generating}
          place={<>第 {level} 区层</>} name={<>尚未显形</>} step={asking ? [at + 1, REVEAL_QA.length] : undefined}
          facts={[<>HP {cfg.maxHp}{cfg.maxHp2 ? ` + ${cfg.maxHp2}` : ''}</>, <>攻击 {BOSS_ATTACK_BY_LEVEL[level - 1]}</>]}
        />
        <div className="ri-body">
          {generating ? (
            <RiteThinking
              line={copyText('区层正在显形……')} text={job?.shown ?? ''} canLeave={canLeave} note="它还在想。可以先去别处，显形时会回来找你。"
              options={[{ label: copyText('改用手动'), kind: 'plain', onClick: toManual }, { label: copyText('转到后台'), kind: 'primary', onClick: onClose }]}
            />
          ) : asking ? (
            <div key={at} className="ri-ask">
              {qa.lead && <RiteHint>{copyText(qa.lead)}</RiteHint>}
              <RiteTalk>{copyText(qa.q)}</RiteTalk>
              <Choices first={0} options={qa.opts.map((opt) => ({ label: copyText(opt), kind: 'plain', onClick: () => answerQa(opt) }))} />
            </div>
          ) : naming ? (
            <>
              <Field>
                <input className="w-full px-3 py-2.5" aria-label="心魔名称" value={manualName} onChange={e => setManualName(e.target.value)} placeholder="心魔名称…" onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void doManual(); }} />
              </Field>
              <Field label="弱点属性" hint="受到该属性技能 ×1.5 伤害" group>
                <Chips items={(Object.keys(attrNames) as AttributeId[]).map(a => ({ value: a, label: attrNames[a] }))} value={manualWeak} onPick={setManualWeak} label="弱点属性" />
              </Field>
              <FormError>{error}</FormError>
            </>
          ) : (
            <RiteTrouble
              error={error}
              hint={canResume
                ? <>它说到一半断了。可以让它接着说完，或者重来一遍；也可以选「手动」自行命名心魔。</>
                // 写明这一步用的是哪一档、哪个模型（第 16 批）：用户以前以为跟着「快速响应」走，换了那一档还是同一个错
                : job?.modelLabel ? undefined : <>请确认 API 配置可用后重试，或选「手动」自行命名心魔。</>}
              model={!canResume && job?.modelLabel ? <>这一步用的是「深思熟虑」档：<span className="inline-block">{job.modelLabel}</span>。可以在「设置 → AI 服务 → 模型分档」换个模型再点重试（会用新的），或选「手动」自行命名心魔。</> : undefined}
              options={trouble}
            />
          )}
        </div>
      </SheetModal>
    </>
  );
}
