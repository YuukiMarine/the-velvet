import { useState, useEffect, useMemo, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { Mark } from '@/ui/Mark';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { useBackHandler } from '@/utils/useBackHandler';
import { matchConfidant, type ConfidantMatchResult } from '@/utils/confidantAI';
import { TAROT_BY_ID, cardNameOf } from '@/constants/tarot';
import { INTIMACY_LABELS, MAJOR_ARCANA_IDS, MAX_INTIMACY } from '@/utils/confidantLevels';
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { SheetModal } from '@/components/SheetModal';
import { CheckRow, Chips, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { aiConfigured } from '@/utils/aiClient';
import { Notice } from './PactModals';
import { copyText } from '@/i18n/core';

type Stage =
  | 'basic'        // 模式 + 名字（+ 在线邮箱）
  | 'description'  // 关系描述
  | 'trait'        // 4 个补充性格/相处问题（stageStep 0..3）
  | 'matching'     // AI 正在匹配
  | 'result'       // 展示结果 + 自选等级 + 确认
  | 'error';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (id: string) => void;
  /** 用户在 basic 页点"在线"tab 时的回调 —— 由父组件打开 AddOnlineConfidantModal */
  onPickOnline?: () => void;
}

interface TraitQ {
  question: string;
  short: string;
  options: string[];
}

export const TRAIT_QUESTIONS: TraitQ[] = [
  {
    question: 'Ta 给你的整体印象更接近：',
    short: '性格基调',
    options: [
      '温和包容，让人安心',
      '直率有棱角，说话不绕圈',
      '慢热敏感，需要时间打开',
      '情绪丰富，起伏鲜明',
      '稳重克制，什么都先留一手',
    ],
  },
  {
    question: '你们在一起时，你通常感觉：',
    short: '相处压力',
    options: [
      '完全放松，什么都能说',
      '大致轻松，偶有小心翼翼',
      '有些绷着，但依然珍贵',
      '常觉得累，但离不开',
      '像在博弈，时时权衡',
    ],
  },
  {
    question: '这段关系里，你更多是：',
    short: '关系位置',
    options: [
      '我更多是给予的那一方',
      '我更多是被陪伴/照顾的一方',
      '相互依赖，彼此撑着',
      '不常联系，但互相信任',
      '暧昧不定，角色在变',
    ],
  },
  {
    question: '你们已经认识：',
    short: '认识时长',
    options: [
      '不到半年',
      '半年到两年',
      '两到五年',
      '五年以上',
      '记不清了，反正很久',
    ],
  },
];

/** 五个一排，最多 10 级 */
const LEVELS = Array.from({ length: MAX_INTIMACY }, (_, i) => ({ value: i + 1, label: i + 1 }));

/* 下面几块「约同伴」的星象匹配（CoopAiMatchModal）也在用：两边问的是同一套问题 */

/** 走到第几步。颜色和两头的斜口跟着频道的滑条（--fr-*） */
export const StepBar = ({ at, of, note }: { at: number; of: number; note?: ReactNode }) => (
  <div className="flex items-center gap-3">
    <div aria-hidden className="flex flex-1 gap-1">
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className="h-1.5 flex-1 transition-colors" style={{ background: i <= at ? 'var(--fr-on)' : 'var(--fr-off)', borderRadius: 'var(--fr-radius)', clipPath: 'var(--fr-clip)' }} />
      ))}
    </div>
    {note && <span className="shrink-0 text-xs font-bold opacity-80">{note}</span>}
  </div>
);

/** 四个小问题里的一题，点一下就算答完 */
export const TraitQuestion = ({ step, answer, onPick }: { step: number; answer: string | null; onPick: (answer: string) => void }) => {
  const { question, options } = TRAIT_QUESTIONS[step];
  return (
    <Field label={question} group>
      <Chips big cols={1} items={options.map((o) => ({ value: o, label: o }))} value={answer ?? ''} onPick={onPick} label={question} />
    </Field>
  );
};

/** 等结果的那一屏 */
export const Waiting = ({ title, hint }: { title: ReactNode; hint?: ReactNode }) => (
  <div role="status" className="py-12 text-center">
    <motion.div
      aria-hidden animate={{ rotate: 360 }} transition={{ duration: 4, repeat: Infinity, ease: 'linear' }}
      className="mx-auto w-fit" style={{ color: 'var(--fr-on)' }}
    ><Mark name="gleam" size={56} /></motion.div>
    <p className="mt-5 text-base font-black text-gray-900 dark:text-white">{title}</p>
    {hint && <p className="mt-1 text-xs opacity-80">{hint}</p>}
  </div>
);

/** 抽到的那张牌 */
export const MatchedCard = ({ match, coop = false }: { match: ConfidantMatchResult; coop?: boolean }) => {
  const card = TAROT_BY_ID[match.arcanaId];
  if (!card) return null;
  return (
    <div className="text-center">
      <div className="mb-3 flex justify-center">
        <TarotCardSVG card={card} orientation={match.orientation} width={140} staticCard />
      </div>
      <div className="text-lg font-black text-gray-900 dark:text-white">《{cardNameOf(card)}》{match.orientation === 'reversed' ? '逆位' : '正位'}</div>
      <div className="text-xs tracking-wider opacity-80">{copyText(card.nameEn)}</div>
      <div className="mt-1.5 text-sm font-bold text-gray-700 dark:text-gray-200">{coop ? '星象建议起点' : '星象建议'} Lv.{match.initialIntimacy} · {INTIMACY_LABELS[match.initialIntimacy]}</div>
      {match.source === 'offline' && <div className="text-xs opacity-80">本次为离线匹配</div>}
    </div>
  );
};

/** 牌的两段解读 */
export const MatchReading = ({ match }: { match: ConfidantMatchResult }) => (
  <>
    <Field label="为什么是这张牌" group><p className="text-sm leading-relaxed text-gray-700 dark:text-gray-200">{match.interpretation}</p></Field>
    <Field label="未来" group><p className="text-sm leading-relaxed text-gray-700 dark:text-gray-200">{match.advice}</p></Field>
  </>
);

/** 起点等级自己定 */
export const LevelField = ({ level, onPick, hint, coop = false }: { level: number; onPick: (lv: number) => void; hint?: ReactNode; coop?: boolean }) => (
  <Field label={<>{coop ? '起点羁绊（你最终决定）' : '当前亲密度（由你决定）'}：Lv.{level} · {INTIMACY_LABELS[level]}</>} hint={hint} group>
    <Chips items={LEVELS} value={level} onPick={onPick} label="亲密度" cols={5} />
  </Field>
);

export function ConfidantCreateModal({ isOpen, onClose, onCreated, onPickOnline }: Props) {
  const { settings, confidants, addConfidant } = useAppStore(useShallow(s => ({ settings: s.settings, confidants: s.confidants, addConfidant: s.addConfidant })));

  const [stage, setStage] = useState<Stage>('basic');
  const [traitStep, setTraitStep] = useState(0);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [traitAnswers, setTraitAnswers] = useState<Array<string | null>>(
    () => TRAIT_QUESTIONS.map(() => null)
  );
  const [decayEnabled, setDecayEnabled] = useState(false);
  const [matchResult, setMatchResult] = useState<ConfidantMatchResult | null>(null);
  const [pickedLevel, setPickedLevel] = useState<number>(1);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStage('basic');
      setTraitStep(0);
      setName('');
      setDescription('');
      setTraitAnswers(TRAIT_QUESTIONS.map(() => null));
      setDecayEnabled(false);
      setMatchResult(null);
      setPickedLevel(1);
      setErr(null);
    }
  }, [isOpen]);

  const takenIds = useMemo(
    () => confidants.filter(c => !c.archivedAt).map(c => c.arcanaId),
    [confidants]
  );
  const remaining = MAJOR_ARCANA_IDS.length - takenIds.length;
  const hasApiKey = aiConfigured(settings);

  // 一共六步：名字、描述、四个小问题。匹配和结果不算在里面
  const step = stage === 'basic' ? 0 : stage === 'description' ? 1 : stage === 'trait' ? 2 + traitStep : -1;

  const handleBack = () => {
    if (stage === 'description') setStage('basic');
    else if (stage === 'trait' && traitStep > 0) setTraitStep(traitStep - 1);
    else if (stage === 'trait' && traitStep === 0) setStage('description');
    else if (stage === 'result') setStage('trait');
    else onClose();
  };

  // 安卓返回键退一步，不整个关掉（登记得比 SheetModal 自己那个晚，所以先轮到它）；匹配途中不响应
  useBackHandler(isOpen, () => {
    if (stage === 'matching') return;
    handleBack();
  });

  const basicValid = name.trim().length > 0;
  const descriptionValid = description.trim().length >= 6;

  const handleNextFromBasic = () => {
    if (!basicValid) {
      setErr('请先告诉我 Ta 叫什么名字');
      return;
    }
    setErr(null);
    setStage('description');
  };

  const handleNextFromDescription = () => {
    if (!descriptionValid) {
      setErr('请用至少几个字描述 Ta，让塔罗有内容可参考');
      return;
    }
    if (takenIds.length >= MAJOR_ARCANA_IDS.length) {
      setErr('22 张大阿卡纳都已占用，请先归档一位同伴再添加');
      return;
    }
    setErr(null);
    setStage('trait');
    setTraitStep(0);
  };

  const handleTraitPick = (answer: string) => {
    const next = [...traitAnswers];
    next[traitStep] = answer;
    setTraitAnswers(next);
    // 自动进入下一题
    if (traitStep < TRAIT_QUESTIONS.length - 1) {
      setTraitStep(traitStep + 1);
    } else {
      // 最后一题回答完毕 → 匹配
      void startMatch(next);
    }
  };

  const startMatch = async (answers: Array<string | null>) => {
    setErr(null);
    setStage('matching');
    try {
      let result: ConfidantMatchResult | null = null;
      const traits = TRAIT_QUESTIONS.map((q, i) => ({
        question: q.question,
        answer: answers[i] || '（未选择）',
      }));
      for (let i = 0; i < 3; i++) {
        const r = await matchConfidant({
          settings,
          name: name.trim(),
          description: description.trim(),
          takenArcanaIds: takenIds,
          traits,
        });
        if (!takenIds.includes(r.arcanaId)) {
          result = r;
          break;
        }
      }
      if (!result) throw new Error(copyText('未能找到合适的阿卡纳，请调整描述后再试'));
      setMatchResult(result);
      setPickedLevel(Math.max(1, result.initialIntimacy));
      setStage('result');
    } catch (e) {
      setErr(e instanceof Error ? e.message : '匹配失败');
      setStage('error');
    }
  };

  const handleConfirm = async () => {
    if (!matchResult) return;
    try {
      const c = await addConfidant({
        name: name.trim(),
        description: description.trim(),
        match: matchResult,
        source: 'offline',
        initialLevel: pickedLevel,
      });
      if (decayEnabled) {
        await useAppStore.getState().updateConfidant(c.id, { decayEnabled: true });
      }
      onCreated?.(c.id);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '保存失败');
      setStage('error');
    }
  };

  const footer =
    stage === 'basic' ? <SheetActions ok="下一步" onOk={handleNextFromBasic} disabled={!basicValid} onCancel={onClose} />
    : stage === 'description' ? <SheetActions ok="下一步（还有 4 个小问题）" onOk={handleNextFromDescription} disabled={!descriptionValid} cancel="上一步" onCancel={handleBack} />
    : stage === 'trait' ? <button type="button" onClick={handleBack} className="w-full rounded-xl bg-gray-100 dark:bg-gray-800">{traitStep > 0 ? '上一题' : '上一步'}</button>
    : stage === 'result' ? <SheetActions ok="就是 Ta 了" onOk={() => void handleConfirm()} cancel="回去改一改" onCancel={() => { setStage('trait'); setTraitStep(TRAIT_QUESTIONS.length - 1); }} />
    : stage === 'error' ? <SheetActions ok="返回修改" onOk={() => setStage('trait')} />
    : undefined;

  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title={stage === 'result' ? '塔罗的回响' : '结识一位同伴'} closeOnBackdrop={stage !== 'matching'} footer={footer}>
      <div>
        {step >= 0 && (
          <div className="mb-4">
            <StepBar at={step} of={2 + TRAIT_QUESTIONS.length} note={stage === 'trait' ? `第 ${traitStep + 1} / ${TRAIT_QUESTIONS.length} 问 · ${TRAIT_QUESTIONS[traitStep].short}` : `剩余阿卡纳：${remaining} / ${MAJOR_ARCANA_IDS.length}`} />
          </div>
        )}
        <motion.div key={stage === 'trait' ? `trait-${traitStep}` : stage} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.16 }} className="space-y-4">
          {stage === 'basic' && (
            <>
              {/* 离线就是这张表自己；点在线由父组件换成「按 UserID 邀请」那张 */}
              <Chips
                big cols={2} label="同伴类型" value="offline" onPick={(v) => { if (v === 'online') onPickOnline?.(); }}
                items={[
                  { value: 'offline', label: <><i aria-hidden><Mark name="person" size={22} /></i><b>离线同伴</b><small>本地塔罗匹配<br />身边的人 / 自己的关系</small></> },
                  { value: 'online', disabled: !onPickOnline, label: <><i aria-hidden><Mark name="pair" size={24} /></i><b>在线同伴</b><small>按 UserID 邀请<br />缔结双向羁绊</small></> },
                ]}
              />
              <Field label="Ta 的名字 / 称呼" hint={hasApiKey ? undefined : '未配置 AI API，将使用离线模式进行匹配'}>
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="朋友、家人、老师、恋人……" className="w-full px-4 py-2.5" />
              </Field>
              <CheckRow checked={decayEnabled} onChange={setDecayEnabled} title="开启「逆流」模式" hint="连续 3 天无互动，亲密度每日 -1。" />
            </>
          )}

          {stage === 'description' && (
            <Field label="你们的关系 / Ta 是什么样的人？" hint={<>{description.length} / 300{!descriptionValid && <> · 至少几个字，让塔罗有内容可参考</>}</>}>
              <textarea
                value={description} onChange={(e) => setDescription(e.target.value)} rows={6} maxLength={300} autoFocus
                placeholder="比如：一起长大的朋友，现在在外地上班，过年才见得上。打游戏很菜瘾还大……"
                className="w-full px-4 py-2.5 resize-none"
              />
            </Field>
          )}

          {stage === 'trait' && <TraitQuestion step={traitStep} answer={traitAnswers[traitStep]} onPick={handleTraitPick} />}

          {stage === 'matching' && <Waiting title="品尝命运的果实吧……" hint="一段关系的倒影，正从 22 张牌里浮现" />}

          {stage === 'result' && matchResult && (
            <>
              <MatchedCard match={matchResult} />
              <LevelField level={pickedLevel} onPick={setPickedLevel} hint="AI 只给参考，最终等级由你判断。不同等级会立即解锁对应的日常/战斗能力。" />
              <MatchReading match={matchResult} />
            </>
          )}

          {stage === 'error' && <Notice icon="cloud">{err || '出了点问题'}</Notice>}
        </motion.div>
        {(stage === 'basic' || stage === 'description') && <FormError>{err}</FormError>}
      </div>
    </SheetModal>
  );
}
