/**
 * COOP AI 匹配 modal —— 仿离线"问答 + 星象推荐"流程，
 * 给出推荐的塔罗 / 正逆位 / 初始亲密度 / 解读，让用户一键应用到 propose / accept 表单。
 *
 * 工作流：
 *   1. description（你眼中的 Ta）
 *   2. 4 道补充问题
 *   3. 匹配中（AI 调用）
 *   4. 结果展示 → "用这个" 把结果返给父组件
 */

import { motion } from 'motion/react';
import { useState, useEffect, useMemo } from 'react';
import { useAppStore } from '@/store';
import { matchConfidant } from '@/utils/confidantAI';
import { getArcanaAttribute } from '@/utils/confidantLevels';
import type { AttributeId, AttributeNames } from '@/types';
import type { ArcanaPickerValue } from './ArcanaPickerForm';
import type { ConfidantMatchResult } from '@/utils/confidantAI';
import { aiConfigured } from '@/utils/aiClient';
import { useBackHandler } from '@/utils/useBackHandler';
import { SheetModal } from '@/components/SheetModal';
import { Chips, Field, SheetActions } from '@/ui/dialog/parts';
import { LevelField, MatchedCard, MatchReading, StepBar, TRAIT_QUESTIONS, TraitQuestion, Waiting } from './ConfidantCreateModal';
import { Lead, Notice } from './PactModals';
import { copyText } from '@/i18n/core';

const ATTR_ORDER: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** 对方昵称，用于 prompt 上下文 */
  targetName: string;
  /** 用户已占用的阿卡纳（不能选这些） */
  takenArcanaIds: string[];
  /** 用户自定义的五维属性名（用于属性按钮标签） */
  attributeNames: AttributeNames;
  /** 结果屏"用这个" —— 回传完整的选项值（含属性 / 留一句话），父组件直接走提交 */
  onApply: (value: ArcanaPickerValue) => void;
}

type Stage = 'description' | 'trait' | 'matching' | 'result' | 'error';

export function CoopAiMatchModal({ isOpen, onClose, targetName, takenArcanaIds, attributeNames, onApply }: Props) {
  const settings = useAppStore(s => s.settings);

  const [stage, setStage] = useState<Stage>('description');
  const [traitStep, setTraitStep] = useState(0);
  const [description, setDescription] = useState('');
  const [traitAnswers, setTraitAnswers] = useState<Array<string | null>>(
    () => TRAIT_QUESTIONS.map(() => null),
  );
  const [matchResult, setMatchResult] = useState<ConfidantMatchResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pickedLevel, setPickedLevel] = useState(1);
  // 能力加成属性：AI 不返回，默认跟随塔罗花色；用户可改
  const [skillAttribute, setSkillAttribute] = useState<AttributeId>('knowledge');
  // 独立的"留一句话"（给对方看，和给 AI 参考的 description 不是一个东西）
  const [userMessage, setUserMessage] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setStage('description');
    setTraitStep(0);
    setDescription('');
    setTraitAnswers(TRAIT_QUESTIONS.map(() => null));
    setMatchResult(null);
    setErr(null);
    setPickedLevel(1);
    setSkillAttribute('knowledge');
    setUserMessage('');
  }, [isOpen]);

  const hasApiKey = useMemo(() => aiConfigured(settings), [settings]);

  const startMatch = async (answers: Array<string | null>) => {
    setErr(null);
    setStage('matching');
    try {
      const traits = TRAIT_QUESTIONS.map((q, i) => ({
        question: q.question,
        answer: answers[i] || '（未选择）',
      }));
      let result: ConfidantMatchResult | null = null;
      for (let i = 0; i < 3; i++) {
        const r = await matchConfidant({
          settings,
          name: targetName,
          description: description.trim(),
          takenArcanaIds,
          traits,
        });
        if (!takenArcanaIds.includes(r.arcanaId)) {
          result = r;
          break;
        }
      }
      if (!result) throw new Error(copyText('未能找到合适的阿卡纳，请调整描述后再试'));
      setMatchResult(result);
      setPickedLevel(Math.max(1, result.initialIntimacy || 1));
      // 能力属性默认跟随塔罗花色（AI 推荐，用户可改）
      setSkillAttribute(getArcanaAttribute(result.arcanaId));
      setStage('result');
    } catch (e) {
      setErr(e instanceof Error ? e.message : '匹配失败');
      setStage('error');
    }
  };

  const handleTraitPick = (answer: string) => {
    const next = [...traitAnswers];
    next[traitStep] = answer;
    setTraitAnswers(next);
    if (traitStep < TRAIT_QUESTIONS.length - 1) {
      setTraitStep(traitStep + 1);
    } else {
      void startMatch(next);
    }
  };

  const handleApply = () => {
    if (!matchResult) return;
    onApply({
      arcanaId: matchResult.arcanaId,
      orientation: matchResult.orientation,
      intimacyLevel: pickedLevel,
      skillAttribute,
      message: userMessage,
      // 紧急修复 #5：以前这里把第一页的关系描述丢了，物化同伴卡时只好拿「写给对方的话」当关系描述
      description: description.trim(),
    });
    onClose();
  };

  const descriptionValid = description.trim().length >= 6;
  const stepBack = () => { if (traitStep > 0) setTraitStep(traitStep - 1); else setStage('description'); };
  // 安卓返回键在答题途中只退一题，不把前面写的全丢掉（登记得比 SheetModal 自己那个晚，先轮到它）
  useBackHandler(isOpen && stage === 'trait', stepBack);

  const footer =
    stage === 'description' ? <SheetActions ok="下一步（4 个小问题）" onOk={() => { setErr(null); setStage('trait'); setTraitStep(0); }} disabled={!descriptionValid} onCancel={onClose} />
    : stage === 'trait' ? <button type="button" onClick={stepBack} className="w-full rounded-xl bg-gray-100 dark:bg-gray-800">{traitStep > 0 ? '上一题' : '上一步'}</button>
    : stage === 'result' ? <SheetActions ok="就用这份" onOk={handleApply} cancel="重新匹配" onCancel={() => { setStage('description'); setMatchResult(null); }} />
    : stage === 'error' ? <SheetActions ok="回去改一改" onOk={() => { setStage('description'); setErr(null); }} />
    : undefined;

  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title="星象匹配" busy={stage === 'matching'} footer={footer}>
      <div>
        {(stage === 'description' || stage === 'trait') && (
          <div className="mb-4 space-y-3">
            <Lead title={`星象为 ${targetName} 推演一张塔罗`} />
            <StepBar at={stage === 'trait' ? 1 + traitStep : 0} of={1 + TRAIT_QUESTIONS.length} note={stage === 'trait' ? `第 ${traitStep + 1} / ${TRAIT_QUESTIONS.length} 问 · ${TRAIT_QUESTIONS[traitStep].short}` : undefined} />
          </div>
        )}
        <motion.div key={stage === 'trait' ? `trait-${traitStep}` : stage} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.16 }} className="space-y-4">
          {stage === 'description' && (
            <Field
              label={`你眼中的 ${targetName} 是怎样的人？`}
              hint={<>
                {description.length} / 300{!descriptionValid && <> · 至少几个字，让塔罗有内容可参考</>}
                <br />这段不会发给对方，只用来推荐塔罗。<br />对方看到的"留一句话"在结果页填。
                {!hasApiKey && <><br />未配置 AI API，将使用离线模式进行匹配</>}
              </>}
            >
              <textarea
                value={description} onChange={(e) => setDescription(e.target.value)} rows={6} maxLength={300} autoFocus
                placeholder="比如：跟我一起十年的朋友，会在我说不出话的夜里发一段没头没尾的语音……"
                className="w-full px-4 py-2.5 resize-none"
              />
            </Field>
          )}

          {stage === 'trait' && <TraitQuestion step={traitStep} answer={traitAnswers[traitStep]} onPick={handleTraitPick} />}

          {stage === 'matching' && <Waiting title="品尝命运的果实吧……" hint="一段关系的倒影，正从 22 张牌里浮现" />}

          {stage === 'result' && matchResult && (
            <>
              <MatchedCard match={matchResult} coop />
              <MatchReading match={matchResult} />
              <LevelField level={pickedLevel} onPick={setPickedLevel} coop />
              {/* 默认跟随塔罗花色，可改 */}
              <Field label="能力加成属性" hint="默认来自塔罗花色。Lv2 日常加点、Lv7 战斗固伤、Lv10 SP 道具都会指向这个属性。" group>
                <Chips items={ATTR_ORDER.map((id) => ({ value: id, label: attributeNames[id]?.slice(0, 4) || id }))} value={skillAttribute} onPick={setSkillAttribute} label="能力加成属性" cols={5} />
              </Field>
              {/* 给对方看的，和第一页写给 AI 的描述是两回事 */}
              <Field label="留一句话（给对方看，可选，≤ 200 字）" hint={`${userMessage.length} / 200`}>
                <textarea value={userMessage} onChange={(e) => setUserMessage(e.target.value.slice(0, 200))} rows={2} placeholder={`想对 ${targetName} 说的话……`} className="w-full px-3 py-2 resize-none" />
              </Field>
            </>
          )}

          {stage === 'error' && <Notice icon="cloud">{err || '出了点问题'}</Notice>}
        </motion.div>
      </div>
    </SheetModal>
  );
}
