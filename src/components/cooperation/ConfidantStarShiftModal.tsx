import { useState, useEffect, useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Mark } from '@/ui/Mark';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import type { Confidant } from '@/types';
import { TAROT_BY_ID } from '@/constants/tarot';
import { starShiftConfidant, type StarShiftResult } from '@/utils/confidantAI';
import { INTIMACY_LABELS, formatBuffDisplay } from '@/utils/confidantLevels';
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { SheetModal } from '@/components/SheetModal';
import { Field, SheetActions } from '@/ui/dialog/parts';
import { Waiting } from './ConfidantCreateModal';
import { Lead, Notice } from './PactModals';

type Stage = 'celebrate' | 'input' | 'thinking' | 'preview' | 'done' | 'error';

interface Props {
  isOpen: boolean;
  confidant: Confidant | null;
  /**
   * 'celebrate' = 刚升级，进入恭喜界面，可选是否使用星移
   * 'shift'     = 用户从详情页点击"星移"按钮，直接进入输入阶段
   */
  initialMode: 'celebrate' | 'shift';
  onClose: () => void;
}

export function ConfidantStarShiftModal({ isOpen, confidant, initialMode, onClose }: Props) {
  const { settings, consumeStarShift, confidantEvents, activities } = useAppStore(useShallow(s => ({ settings: s.settings, consumeStarShift: s.consumeStarShift, confidantEvents: s.confidantEvents, activities: s.activities })));
  const shouldReduceMotion = useReducedMotion();

  const [stage, setStage] = useState<Stage>('celebrate');
  const [changeNote, setChangeNote] = useState('');
  const [result, setResult] = useState<StarShiftResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStage(initialMode === 'celebrate' ? 'celebrate' : 'input');
      setChangeNote('');
      setResult(null);
      setErr(null);
    }
  }, [isOpen, initialMode, confidant?.id]);

  // 截取最近 6 条与此同伴"一起做的事" ——
  // 严格只用 conversation 事件里用户自己输入的原话 + 当时馆长给的建议；
  // 不把 AI 的解读 narrative 再发回去，避免 AI 被自己之前的叙述带偏
  const recentActs = useMemo(() => {
    if (!confidant) return [] as Array<{ date: string; text: string }>;
    const convs = confidantEvents
      .filter(e => e.confidantId === confidant.id && e.type === 'conversation' && typeof e.userInput === 'string' && e.userInput!.trim())
      .slice(0, 10);
    const merged: Array<{ when: number; date: string; text: string }> = [];
    for (const e of convs) {
      const pieces = [`事件：${(e.userInput as string).trim()}`];
      if (e.advice && e.advice.trim()) pieces.push(`当时的建议：${e.advice.trim()}`);
      merged.push({
        when: new Date(e.createdAt).getTime(),
        date: e.date,
        text: pieces.join('\n'),
      });
    }
    // 另外补充一些"记录"里用户明确关联到 Ta 的条目（category=confidant）作为外部线索
    const related = activities
      .filter(a => a.confidantId === confidant.id)
      .slice(0, 10);
    for (const a of related) {
      // 活动 description 形如 `[同伴] 名字：事件`，这里只拿冒号后的事件
      const text = a.description.includes('：') ? a.description.split('：').slice(1).join('：') : a.description;
      merged.push({
        when: new Date(a.date).getTime(),
        date: new Date(a.date).toLocaleDateString('zh-CN'),
        text: `事件：${text}`,
      });
    }
    merged.sort((a, b) => b.when - a.when);
    return merged.slice(0, 6).map(m => ({ date: m.date, text: m.text }));
  }, [confidant, activities, confidantEvents]);

  // 数据空着时壳也得挂着，才放得出退场（退场时的内容由 AnimatePresence 留着）
  if (!confidant) return <SheetModal isOpen={false} onClose={onClose}>{null}</SheetModal>;

  const card = TAROT_BY_ID[confidant.arcanaId];
  const accent = card?.accent || 'rgb(var(--color-bond-rgb))';
  const charges = confidant.starShiftCharges ?? 0;

  const handleStartShift = async () => {
    if (charges <= 0) return;
    setErr(null);
    setStage('thinking');
    try {
      const r = await starShiftConfidant({
        settings,
        confidantName: confidant.name,
        arcanaName: card?.name ?? '塔罗',
        orientation: confidant.orientation,
        currentLevel: confidant.intimacy,
        previousDescription: confidant.description,
        previousInterpretation: confidant.aiInterpretation,
        previousAdvice: confidant.aiAdvice,
        changeNote: changeNote.trim(),
        recentActivities: recentActs,
      });
      setResult(r);
      setStage('preview');
    } catch (e) {
      setErr(e instanceof Error ? e.message : '星移失败');
      setStage('error');
    }
  };

  const handleConfirm = async () => {
    if (!result) return;
    try {
      await consumeStarShift(confidant.id, {
        description: result.description,
        interpretation: result.interpretation,
        advice: result.advice,
        orientation: result.orientation,
        summary: result.summary,
      });
      setStage('done');
      setTimeout(() => onClose(), 1400);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '保存失败');
      setStage('error');
    }
  };

  // 升级时新解锁的能力（按当前 buffs 对比）
  const latestLevelUpEvent = [...confidantEvents]
    .filter(e => e.confidantId === confidant.id && e.type === 'level_up')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
  const recentUnlocks = confidant.buffs.filter(b => b.unlockAtLevel === confidant.intimacy);

  const footer =
    stage === 'celebrate' ? (charges > 0
      ? <SheetActions ok="使用星移" onOk={() => setStage('input')} cancel="稍后再说" onCancel={onClose} />
      : <SheetActions ok="欣然接受" onOk={onClose} />)
    : stage === 'input' ? <SheetActions ok="重新落墨" onOk={() => void handleStartShift()} onCancel={onClose} disabled={charges <= 0} />
    : stage === 'preview' ? <SheetActions ok="落墨" onOk={() => void handleConfirm()} cancel="再想想" onCancel={() => setStage('input')} />
    : stage === 'error' ? <SheetActions ok="返回重试" onOk={() => setStage('input')} />
    : undefined;

  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title={stage === 'celebrate' ? '亲密度升级' : '星移'} busy={stage === 'thinking'} footer={footer}>
      <div>
        <motion.div key={stage} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.16 }} className="space-y-4">
          {/* ── 恭喜阶段 ─────────────────────────── */}
          {stage === 'celebrate' && (
            <>
              <div className="relative space-y-3 text-center">
                {/* 背景光晕 */}
                <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(circle at 50% 38%, ${accent}55, transparent 62%)` }} />
                {/* 星星粒子 */}
                <Sparkles accent={accent} reduceMotion={shouldReduceMotion} />
                <motion.div
                  initial={{ scale: 0.4, opacity: 0, rotate: -20 }}
                  animate={{ scale: 1, opacity: 1, rotate: 0 }}
                  transition={{ type: 'spring', damping: 10, stiffness: 180 }}
                  className="relative inline-block"
                >
                  {card && <TarotCardSVG card={card} orientation={confidant.orientation} width={120} staticCard showOrientationTag={false} />}
                </motion.div>
                <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3 }} className="relative">
                  <div className="text-3xl font-black text-gray-900 dark:text-white">Lv.{confidant.intimacy}</div>
                  <div className="mt-0.5 text-base font-black text-gray-900 dark:text-white">{confidant.name}</div>
                  <div className="text-sm opacity-80">《{card?.name}》· {INTIMACY_LABELS[confidant.intimacy]}</div>
                  {latestLevelUpEvent?.narrative && <p className="mt-1.5 text-xs leading-relaxed opacity-80">{latestLevelUpEvent.narrative}</p>}
                </motion.div>
              </div>

              {recentUnlocks.length > 0 && (
                <Field label="新解锁的能力" group>
                  <div className="vf-group space-y-2">
                    {recentUnlocks.map(b => {
                      const d = formatBuffDisplay(b, confidant.arcanaId, settings.attributeNames);
                      return (
                        <div key={b.id}>
                          <div className="text-sm font-black text-gray-900 dark:text-white">{d.title}</div>
                          <div className="text-xs leading-relaxed opacity-80">{d.description}</div>
                        </div>
                      );
                    })}
                  </div>
                </Field>
              )}

              <Field label={`获得一次星移机会（余 ${charges}）`} group>
                <p className="text-xs leading-relaxed opacity-80">
                  星移可以以当前的相处状态，为这段关系重新撰写描述、解读与未来；若关系发生质变（上一阶段 vs 现在），很值得用一次。
                </p>
              </Field>
            </>
          )}

          {(stage === 'input' || stage === 'preview') && (
            <Lead title={confidant.name}>《{card?.name}》· Lv.{confidant.intimacy} · {stage === 'input' ? `星移余 ${charges} 次` : '预览新的落墨'}</Lead>
          )}

          {/* ── 星移输入阶段 ─────────────────────── */}
          {stage === 'input' && (
            <>
              <Field label="你觉得你们的关系发生了什么变化？（可不填）" hint={`${changeNote.length} / 300 · 落墨会用掉 1 次星移`}>
                <textarea
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  rows={5}
                  maxLength={300}
                  placeholder="例如：最近几次见面 Ta 愿意和我谈更深入的事情了 / 吵了一架之后我们之间多了一份小心翼翼……"
                  className="w-full px-4 py-2.5 resize-none"
                />
              </Field>
              {recentActs.length > 0 && (
                <Field label={`一同纳入推演的 ${recentActs.length} 条记录`} group>
                  <div className="vf-group max-h-40 space-y-2 overflow-y-auto">
                    {recentActs.map((a, i) => (
                      <p key={i} className="text-xs leading-relaxed text-gray-700 dark:text-gray-200">
                        <span className="mr-2 tabular-nums opacity-80">{a.date}</span>{a.text}
                      </p>
                    ))}
                  </div>
                </Field>
              )}
            </>
          )}

          {/* ── AI 生成中 ────────────────────────── */}
          {stage === 'thinking' && <Waiting title="星移中……" hint="星象正在重写这段关系" />}

          {/* ── 预览（新旧对比） ──────────────────── */}
          {stage === 'preview' && result && (
            <>
              {result.summary && (
                <Field label="这次的变化" group><p className="text-base font-black leading-snug text-gray-900 dark:text-white">{result.summary}</p></Field>
              )}
              <DiffBlock title="关系描述" prev={confidant.description} next={result.description} />
              <DiffBlock title="解读" prev={confidant.aiInterpretation} next={result.interpretation} />
              <DiffBlock title="未来" prev={confidant.aiAdvice} next={result.advice} />
              {result.orientation !== confidant.orientation && (
                <p className="vf-group text-center text-sm text-gray-700 dark:text-gray-200">
                  牌面将从 <b>{confidant.orientation === 'upright' ? '正位' : '逆位'}</b> 调整为 <b>{result.orientation === 'upright' ? '正位' : '逆位'}</b>
                </p>
              )}
              {result.source === 'offline' && <p className="text-center text-xs opacity-80">本次为离线星移</p>}
            </>
          )}

          {/* ── 完成 ──────────────────────────────── */}
          {stage === 'done' && (
            <div role="status" className="space-y-3 py-10 text-center">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1, rotate: [0, 15, 0] }}
                transition={{ type: 'spring', damping: 10, stiffness: 200 }}
                className="mx-auto flex h-16 w-16 items-center justify-center rounded-full text-white"
                style={{ background: accent }}
              ><Mark name="gleam" size={32} /></motion.div>
              <p className="text-base font-black text-gray-900 dark:text-white">这一次的落墨已经收进档案</p>
            </div>
          )}

          {/* ── 错误 ──────────────────────────────── */}
          {stage === 'error' && <Notice icon="cloud">{err || '出了点问题'}</Notice>}
        </motion.div>
      </div>
    </SheetModal>
  );
}

/** 一段文字的新旧对比：旧的划掉放在上面，新的垫一块底 */
function DiffBlock({ title, prev, next }: { title: string; prev: string; next: string }) {
  return (
    <Field label={title} group>
      <p className="text-xs leading-relaxed line-through opacity-70">{prev || '（无）'}</p>
      <p className="vf-group mt-2 text-sm leading-relaxed text-gray-800 dark:text-gray-100">{next}</p>
    </Field>
  );
}

const LEVEL_UP_SPARKLES = [
  { id: 0, top: 11, left: 18, size: 12, delay: 0.04 },
  { id: 1, top: 16, left: 75, size: 9, delay: 0.18 },
  { id: 2, top: 31, left: 10, size: 8, delay: 0.32 },
  { id: 3, top: 38, left: 86, size: 13, delay: 0.12 },
  { id: 4, top: 55, left: 20, size: 7, delay: 0.46 },
  { id: 5, top: 63, left: 78, size: 10, delay: 0.28 },
  { id: 6, top: 75, left: 36, size: 8, delay: 0.58 },
  { id: 7, top: 82, left: 66, size: 11, delay: 0.4 },
] as const;

function Sparkles({ accent, reduceMotion }: { accent: string; reduceMotion: boolean | null }) {
  if (reduceMotion) return null;

  return (
    <>
      {LEVEL_UP_SPARKLES.map(s => (
        <motion.span
          key={s.id}
          aria-hidden
          className="absolute pointer-events-none select-none"
          style={{
            top: `${s.top}%`,
            left: `${s.left}%`,
            fontSize: s.size,
            color: accent,
          }}
          initial={{ opacity: 0, scale: 0.6, rotate: 0 }}
          animate={{ opacity: [0, 0.95, 0], scale: [0.65, 1.15, 0.9], rotate: 90 }}
          transition={{ duration: 1.9, delay: s.delay, ease: 'easeOut' }}
        ><Mark name="gleam" size="1em" /></motion.span>
      ))}
    </>
  );
}
