import { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import { RankUp } from '@/components/cheer/RankUp';
import { copyText, t } from '@/i18n/core';
import { Mark } from '@/ui/Mark';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import type { Confidant } from '@/types';
import { TAROT_BY_ID, cardNameOf } from '@/constants/tarot';
import { starShiftConfidant, type StarShiftResult } from '@/utils/confidantAI';
import { useUiChannel } from '@/ui/useUiChannel';
import { INTIMACY_LABELS, MAX_INTIMACY, formatBuffDisplay } from '@/utils/confidantLevels';
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { SheetModal } from '@/components/SheetModal';
import { Field, SheetActions } from '@/ui/dialog/parts';
import { Waiting } from './ConfidantCreateModal';
import { Lead, Notice } from './PactModals';
import { copyFill } from '@/i18n/source';
import { forOthers } from '@/utils/healthBorn';

type Stage = 'celebrate' | 'input' | 'thinking' | 'preview' | 'done' | 'error';

interface Props {
  isOpen: boolean;
  confidant: Confidant | null;
  /**
   * 'celebrate' = 刚升级，先放整屏的「羁绊升级」，可选是否使用星移
   * 'shift'     = 用户从详情页点击"星移"按钮，直接进入输入阶段
   */
  initialMode: 'celebrate' | 'shift';
  /** 从哪一级升上来的。一口气升了两级，两级里拿到的能力都要列出来 */
  from?: number;
  onClose: () => void;
}

export function ConfidantStarShiftModal({ isOpen, confidant, initialMode, from, onClose }: Props) {
  const { settings, consumeStarShift, confidantEvents, activities } = useAppStore(useShallow(s => ({ settings: s.settings, consumeStarShift: s.consumeStarShift, confidantEvents: s.confidantEvents, activities: s.activities })));
  const channel = useUiChannel();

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
      const pieces = [copyFill('事件：{0}', (e.userInput as string).trim())];
      if (e.advice && e.advice.trim()) pieces.push(copyFill('当时的建议：{0}', e.advice.trim()));
      merged.push({
        when: new Date(e.createdAt).getTime(),
        date: e.date,
        text: pieces.join('\n'),
      });
    }
    // 另外补充一些"记录"里用户明确关联到 Ta 的条目（category=confidant）作为外部线索
    const related = forOthers(activities) // 手机记的不给出去（第 38 批 kk）
      .filter(a => a.confidantId === confidant.id)
      .slice(0, 10);
    for (const a of related) {
      // 活动 description 形如 `[同伴] 名字：事件`，这里只拿冒号后的事件
      const text = a.description.includes('：') ? a.description.split('：').slice(1).join('：') : a.description;
      merged.push({
        when: new Date(a.date).getTime(),
        date: new Date(a.date).toLocaleDateString('zh-CN'),
        text: copyFill('事件：{0}', text),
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

  // 这一趟拿到的：升上来的这几级里解锁的能力，再加一次星移
  const rank = confidant.intimacy, was = Math.min(from ?? rank - 1, rank - 1);
  const gifts = [
    ...confidant.buffs.filter(b => b.unlockAtLevel > was && b.unlockAtLevel <= rank).map(b => {
      const d = formatBuffDisplay(b, confidant.arcanaId, settings.attributeNames);
      return { word: t(channel === 'p4' ? 'mate.rank.get' : 'mate.rank.new'), title: d.title, text: d.description };
    }),
    { word: t('mate.rank.shift'), title: t(rank - was > 1 ? 'mate.rank.shift.names' : 'mate.rank.shift.name', { k: rank - was, n: charges }), text: t('mate.rank.shift.what') },
  ];

  const footer =
    stage === 'input' ? <SheetActions ok="重新落墨（消耗 1 次）" onOk={() => void handleStartShift()} onCancel={onClose} disabled={charges <= 0} />
    : stage === 'preview' ? <SheetActions ok="落墨" onOk={() => void handleConfirm()} cancel="再想想" onCancel={() => setStage('input')} />
    : stage === 'error' ? <SheetActions ok="返回重试" onOk={() => setStage('input')} />
    : undefined;

  return (
    <>
    <RankUp
      isOpen={isOpen && stage === 'celebrate'} onClose={onClose} onShift={charges > 0 ? () => setStage('input') : undefined}
      name={confidant.name} arcana={copyText(card?.name ?? '塔罗')} latin={copyText(card?.nameEn ?? '').replace(/^The /, '')} tag={INTIMACY_LABELS[rank]}
      from={was} rank={rank} max={MAX_INTIMACY} gifts={gifts} photo={confidant.customAvatarDataUrl || confidant.linkedProfile?.avatarUrl}
      face={(w) => card && <TarotCardSVG card={card} orientation={confidant.orientation} width={w} staticCard showOrientationTag={false} />}
    />
    <SheetModal isOpen={isOpen && stage !== 'celebrate'} onClose={onClose} title="星移" busy={stage === 'thinking'} footer={footer}>
      <div>
        <motion.div key={stage} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.16 }} className="space-y-4">
          {(stage === 'input' || stage === 'preview') && (
            <Lead title={confidant.name}>《{card && cardNameOf(card)}》· Lv.{confidant.intimacy} · {stage === 'input' ? `星移余 ${charges} 次` : '预览新的落墨'}</Lead>
          )}

          {/* ── 星移输入阶段 ─────────────────────── */}
          {stage === 'input' && (
            <>
              <p className="text-[13px] leading-relaxed opacity-85">星移可以以当前的相处状态，为这段关系重新撰写描述、解读与未来；若关系发生质变（上一阶段 vs 现在），很值得用一次。</p>
              <Field label="你觉得你们的关系发生了什么变化？（可不填）" hint={`${changeNote.length} / 300`}>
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
                <Field label={`${recentActs.length} 条与 Ta 相关的记录（一同纳入星象推演）`} group>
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
    </>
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
