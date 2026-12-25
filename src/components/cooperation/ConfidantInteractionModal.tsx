import { useState, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Mark } from '@/ui/Mark';
import { useAppStore, toLocalDateKey } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { useCloudStore } from '@/store/cloud';
import type { AttributeId, AttributeNames, Confidant } from '@/types';
import { TAROT_BY_ID, cardNameOf } from '@/constants/tarot';
import { evaluateInteraction, type InteractionEvalResult } from '@/utils/confidantAI';
import { INTIMACY_LABELS, MAX_INTIMACY } from '@/utils/confidantLevels';
import { triggerSuccessFeedback } from '@/utils/feedback';
import { MusicalNotes } from '@/components/MusicalNotes';
import { useBackHandler } from '@/utils/useBackHandler';
import { zClass } from '@/utils/zIndex';
import { SheetModal } from '@/components/SheetModal';
import { Stepper } from '@/components/Stepper';
import { CheckRow, Chips, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { Waiting } from './ConfidantCreateModal';
import { Lead, Notice } from './PactModals';

type Stage = 'input' | 'thinking' | 'result' | 'done' | 'error';

const ATTR_ORDER: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  confidant: Confidant | null;
}

const DELTA_LABELS: Record<number, string> = {
  0: '波澜未起',
  1: '日常维系',
  2: '稳稳升温',
  3: '明显推进',
  4: '深度共享',
  5: '关键节点',
};

/** 「同步到记录」：写之前和看完解读都能改，两处是同一份选择 */
const SyncToLog = ({ on, onToggle, attr, onAttr, points, onPoints, names, hint }: {
  on: boolean; onToggle: (v: boolean) => void; attr: AttributeId | null; onAttr: (a: AttributeId | null) => void; points: number; onPoints: (n: number) => void; names: AttributeNames; hint: ReactNode;
}) => (
  <>
    <CheckRow checked={on} onChange={onToggle} title="同步到「记录」（带「同伴」标签）" hint={hint} />
    {on && (
      <Field label="选择加点属性（可不选）" group>
        <Chips items={ATTR_ORDER.map(id => ({ value: id, label: names[id] ?? id }))} value={attr ? [attr] : []} onPick={id => onAttr(attr === id ? null : id)} label="选择加点属性" />
        {attr && (
          <div className="mt-2.5 flex items-center justify-between gap-3">
            <span className="min-w-0 truncate text-sm font-bold text-gray-700 dark:text-gray-200">{names[attr] ?? attr} 加点</span>
            <Stepper value={points} onChange={onPoints} min={1} max={3} aria-label={`${names[attr] ?? attr}加几点`} />
          </div>
        )}
      </Field>
    )}
  </>
);

/**
 * "今日互动" 弹窗：
 * 1. 用户输入今天和 Ta 发生的事
 * 2. AI 判断关系走向 + 给出 0–5 的加点建议
 * 3. 用户可覆盖建议值后确认
 * 4. 可选：同步到"记录"（category = confidant）
 * 5. 一天仅限一次
 */
export function ConfidantInteractionModal({ isOpen, onClose, confidant }: Props) {
  const { settings, recordConfidantInteraction, confidantEvents } = useAppStore(useShallow(s => ({ settings: s.settings, recordConfidantInteraction: s.recordConfidantInteraction, confidantEvents: s.confidantEvents })));
  const cloudUser = useCloudStore(s => s.cloudUser);
  const [stage, setStage] = useState<Stage>('input');
  const [description, setDescription] = useState('');
  const [evalResult, setEvalResult] = useState<InteractionEvalResult | null>(null);
  const [pickedDelta, setPickedDelta] = useState<number>(1);
  const [syncToActivity, setSyncToActivity] = useState<boolean>(false);
  const [activityAttr, setActivityAttr] = useState<AttributeId | null>(null);
  const [activityPoints, setActivityPoints] = useState<number>(1);

  // 等解读的时候，返回键和点遮罩都不关（一碰就把写好的那段丢了），真想走还有 ✕。
  // 登记得比 SheetModal 自己那个晚，先轮到它
  useBackHandler(isOpen && stage === 'thinking', () => {});
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStage('input');
      setDescription('');
      setEvalResult(null);
      setPickedDelta(1);
      setSyncToActivity(false);
      setActivityAttr(null);
      setActivityPoints(1);
      setErr(null);
    }
  }, [isOpen]);

  // 数据空着时壳也得挂着，才放得出退场（退场时的内容由 AnimatePresence 留着）
  if (!confidant) return <><SheetModal isOpen={false} onClose={onClose}>{null}</SheetModal></>;

  const card = TAROT_BY_ID[confidant.arcanaId];
  const accent = card?.accent || 'rgb(var(--color-bond-rgb))';
  const alreadyToday = confidant.lastInteractionDate === toLocalDateKey();

  const handleEval = async () => {
    if (!description.trim() || description.trim().length < 4) {
      setErr('请再多描述一点，星象才能洞悉');
      return;
    }
    setErr(null);
    setStage('thinking');
    try {
      // 最近 2 条"一起做的事"——取用户原话，不包含 AI 解读
      const recentUserInputs = confidantEvents
        .filter(e => e.confidantId === confidant.id && e.type === 'conversation' && typeof e.userInput === 'string' && e.userInput!.trim())
        .slice(0, 2)
        .map(e => ({ date: e.date, text: (e.userInput as string).trim() }));

      // 在线同伴 + 未登录云端 → 不允许走 AI 解读（避免白嫖）。
      // 此时会 fallback 到模板文案，但本地仍然可以记录这次互动。
      const allowAI = confidant.source !== 'online' || !!cloudUser;
      const r = await evaluateInteraction(
        {
          settings,
          confidantName: confidant.name,
          arcanaName: card?.name ?? '塔罗',
          orientation: confidant.orientation,
          currentLevel: confidant.intimacy,
          description: description.trim(),
          relationshipSummary: confidant.description,
          recentUserInputs,
        },
        undefined,
        allowAI,
      );
      setEvalResult(r);
      setPickedDelta(r.delta);
      setStage('result');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'AI 判断失败');
      setStage('error');
    }
  };

  const handleConfirm = async () => {
    if (!evalResult) return;
    try {
      await recordConfidantInteraction({
        id: confidant.id,
        description: description.trim(),
        delta: pickedDelta,
        narrative: evalResult.narrative,
        advice: evalResult.advice,
        createActivity: syncToActivity,
        activityAttribute: syncToActivity && activityAttr ? activityAttr : undefined,
        activityPoints: syncToActivity && activityAttr ? activityPoints : 0,
      });
      // 复用 TodoComplete / SaveSuccess 那套音符 + 主题化成功反馈
      if (syncToActivity && activityAttr && activityPoints > 0) {
        triggerSuccessFeedback();
      }
      setStage('done');
      // 存在时间：延长 0.6 秒，让粒子和音符播完
      setTimeout(() => {
        onClose();
      }, syncToActivity ? 2600 : 1800);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '保存失败');
      setStage('error');
    }
  };

  // 是否需要在 done 阶段渲染音符：勾选同步 + 选了属性 + ≥1 点
  const showMusicalNotes =
    stage === 'done' && syncToActivity && !!activityAttr && activityPoints > 0;

  const sync = (
    <SyncToLog
      on={syncToActivity} onToggle={(v) => { setSyncToActivity(v); if (!v) setActivityAttr(null); }}
      attr={activityAttr} onAttr={setActivityAttr} points={activityPoints} onPoints={setActivityPoints} names={settings.attributeNames}
      hint={stage === 'result' ? <>勾选后可选任一属性加 1–3 点，确认时会有音符弹起～</> : <>会在记录列表里生成一条专属条目；可选择将这次相处经验换算为某一属性的加点（最多 +3）。</>}
    />
  );

  const footer =
    stage === 'input' ? <SheetActions ok="解读这一段" onOk={() => void handleEval()} onCancel={onClose} disabled={alreadyToday || !description.trim()} />
    : stage === 'result' ? <SheetActions ok="就这样记下" onOk={() => void handleConfirm()} cancel="修改描述" onCancel={() => setStage('input')} />
    : stage === 'error' ? <SheetActions ok="返回重试" onOk={() => setStage('input')} />
    : undefined;

  return (
    <>
      <SheetModal isOpen={isOpen} onClose={onClose} title="今日互动" closeOnBackdrop={stage !== 'thinking'} footer={footer}>
        <div>
          <motion.div key={stage} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.16 }} className="space-y-4">
            {(stage === 'input' || stage === 'result') && (
              <Lead title={confidant.name}>《{card && cardNameOf(card)}》{confidant.orientation === 'reversed' ? '逆位' : '正位'} · Lv.{confidant.intimacy} · 每日一次</Lead>
            )}

            {stage === 'input' && (
              <>
                {alreadyToday && <p className="vf-group text-sm leading-relaxed text-gray-700 dark:text-gray-200">今天已经记录过和 Ta 的互动了。同一天反复加点容易失真，明天再来吧。</p>}
                {/* 在线同伴 + 未登录 → AI 走不起来；明确告诉用户 */}
                {confidant.source === 'online' && !cloudUser && (
                  <p className="vf-group text-sm leading-relaxed text-gray-700 dark:text-gray-200">这是一位在线同伴 —— 需要登录云端后才能让 AI 读懂你们之间的互动。当前会退回到通用模板记录，不会调 AI。</p>
                )}
                <Field label="今天和 Ta 做了什么？发生了什么？" hint={`${description.length} / 400`}>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={6}
                    maxLength={400}
                    disabled={alreadyToday}
                    placeholder="可以很具体——一起吃了什么饭、聊了什么话题、Ta 说了一句让你印象深刻的话……也可以写下一次小小的矛盾。"
                    className="w-full px-4 py-2.5 resize-none disabled:opacity-50"
                  />
                </Field>
                {sync}
                <FormError>{err}</FormError>
              </>
            )}

            {stage === 'thinking' && <Waiting title="水晶球散发出了淡蓝色的微光……" />}

            {stage === 'result' && evalResult && (
              <>
                <Field label="解读" group><p className="text-sm leading-relaxed text-gray-700 dark:text-gray-200">{evalResult.narrative}</p></Field>
                <Field label="未来" group><p className="text-sm leading-relaxed text-gray-700 dark:text-gray-200">{evalResult.advice}</p></Field>
                {/* 加点选择（0–5），AI 荐的那个写在下面 */}
                <Field
                  label={<>建议加点（可调整）：{confidant.intimacy < MAX_INTIMACY ? `+${pickedDelta} · ${DELTA_LABELS[pickedDelta]}` : '已达圆满'}</>}
                  hint={<>AI 荐 +{evalResult.delta} · {INTIMACY_LABELS[confidant.intimacy]}（当前）{confidant.intimacy < MAX_INTIMACY && <> → Lv.{confidant.intimacy} + {pickedDelta} 点</>}</>}
                  group
                >
                  <Chips items={[0, 1, 2, 3, 4, 5].map(n => ({ value: n, label: `+${n}` }))} value={pickedDelta} onPick={setPickedDelta} label="亲密度加点" cols={6} />
                </Field>
                {sync}
                {evalResult.source === 'offline' && <p className="text-center text-xs opacity-80">本次为离线评估</p>}
              </>
            )}

            {stage === 'done' && (
              <div role="status" className="relative space-y-3 py-10 text-center">
                {/* 背景辐射粒子 */}
                <DoneSparkles accent={accent} />
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', damping: 10, stiffness: 200 }}
                  className="relative z-10 mx-auto flex h-16 w-16 items-center justify-center rounded-full text-white"
                  style={{ background: accent }}
                >
                  <Mark name="tick" size={32} />
                  {/* 脉冲光环 */}
                  <motion.span
                    className="pointer-events-none absolute inset-0 rounded-full"
                    style={{ border: `2px solid ${accent}` }}
                    initial={{ scale: 1, opacity: 0.6 }}
                    animate={{ scale: 2.2, opacity: 0 }}
                    transition={{ duration: 1.4, ease: 'easeOut', repeat: 1, repeatDelay: 0.2 }}
                  />
                </motion.div>
                <p className="relative z-10 text-base font-black text-gray-900 dark:text-white">今日的这一页被写进了你们的故事里</p>
                {syncToActivity && activityAttr && (
                  <p className="relative z-10 text-sm opacity-80"><Mark inline name="note" /> {settings.attributeNames[activityAttr] ?? activityAttr} +{activityPoints}</p>
                )}
              </div>
            )}

            {stage === 'error' && <Notice icon="cloud">{err || '出了点问题'}</Notice>}
          </motion.div>
        </div>
      </SheetModal>
      {/* 音符（同步到记录且选了属性时，数量 = 加点数）要飞出弹窗，单独挂一层全屏的 */}
      {isOpen && showMusicalNotes && createPortal(
        <div aria-hidden className={`pointer-events-none fixed inset-0 ${zClass.toast}`}><MusicalNotes count={activityPoints} delay={0.3} /></div>,
        document.body,
      )}
    </>
  );
}

/**
 * 成功页背景粒子：从中心向四周辐射 12 粒，带主题 accent 色晕。
 */
function DoneSparkles({ accent }: { accent: string }) {
  const particles = Array.from({ length: 14 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2;
    const r = 70 + (i % 3) * 14;
    return {
      id: i,
      x: Math.cos(angle) * r,
      y: Math.sin(angle) * r,
      size: 4 + (i % 3) * 2,
      delay: 0.05 + (i % 4) * 0.08,
      dot: i % 3 === 2,
    };
  });

  return (
    <div className="pointer-events-none absolute inset-0 z-0">
      {particles.map(p => (
        <motion.span
          key={p.id}
          className="absolute left-1/2 top-1/2 -ml-2 -mt-2 select-none"
          style={{
            color: accent,
            fontSize: p.size * 2.2,
            textShadow: `0 0 6px ${accent}cc`,
          }}
          initial={{ x: 0, y: 0, opacity: 0, scale: 0 }}
          animate={{
            x: [0, p.x * 0.3, p.x],
            y: [0, p.y * 0.3, p.y],
            opacity: [0, 1, 0],
            scale: [0, 1.4, 0.6],
          }}
          transition={{
            duration: 1.8,
            delay: p.delay,
            times: [0, 0.4, 1],
            ease: 'easeOut',
          }}
        >
          {p.dot ? '·' : <Mark name="gleam" size="1em" />}
        </motion.span>
      ))}
    </div>
  );
}
