/**
 * 一个愿望：离它还有多远、拆出来的小步。和大事面板长得一样，要做的是同一件事——把一件远的事拆到够得着。差两点：
 *   勾掉小步不加点（愿望不占任务位，要点数就去建今日任务挂上来）；上面那个百分数是主观距离（AI 或自己给的），不是做完了几步。
 */
import { useState } from 'react';
import { CrossIcon } from '@/components/icons';
import { SheetModal } from '@/components/SheetModal';
import { QuestAct, QuestEmpty, QuestList, QuestRow } from '@/components/todo/QuestRow';
import { BufferedTextInput } from '@/components/ui/BufferedTextInput';
import { copyText, t } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { useAppStore } from '@/store';
import { AddLine, AltButton, CheckRow, Field, FormTold, Meter } from '@/ui/dialog/parts';
import type { Told } from '@/ui/dialog/parts';
import { Range } from '@/ui/components/Range';
import { triggerLightHaptic } from '@/utils/feedback';

export const WishPanel = ({ wishId, onClose }: { /** null = 关着 */ wishId: string | null; onClose: () => void }) => {
  const found = useAppStore((s) => (wishId ? s.wishes.find((w) => w.id === wishId) : undefined)), ringOf = useAppStore((s) => s.getWishRing), auto = useAppStore((s) => s.settings.wishAutoEvaluate !== false);
  const [aiBusy, setAiBusy] = useState(false), [evalBusy, setEvalBusy] = useState(false), [told, setTold] = useState<Told | null>(null), [byHand, setByHand] = useState(false), [drag, setDrag] = useState<number | null>(null);
  // 关上以后还要放完退场，内容先留着；换一个愿望就把上一个的话收掉
  const [wish, setWish] = useState(found);
  if (found && found !== wish) { if (found.id !== wish?.id) { setTold(null); setByHand(false); setDrag(null); } setWish(found); }
  const S = useAppStore.getState, ring = wish ? ringOf(wish.id) : { pct: 0, evaluated: false, done: 0, total: 0, times: 0 }, steps = wish?.steps ?? [], nextId = steps.find((x) => !x.done)?.id, pct = drag ?? ring.pct;

  const split = async () => {
    if (!wish || aiBusy) return;
    setAiBusy(true); setTold(null);
    try {
      const list = await S().decomposeWishStepsAI(wish.id);
      for (const x of list) await S().addWishStep(wish.id, x, { source: 'ai' });
      setTold(list.length ? { kind: 'ok', text: copyFill('AI 拆了 {0} 条，不合适的删掉就行', list.length) } : { kind: 'info', text: 'AI 这次没拆出新的，手写一条也行' });
    } catch (e) { setTold({ kind: 'bad', text: e instanceof Error ? e.message : 'AI 没接通，手写一条也行' }); } finally { setAiBusy(false); }
  };
  const evaluate = async () => {
    if (!wish || evalBusy) return;
    setEvalBusy(true); setTold(null);
    try {
      // 自己来问的就允许往下调：要的是一个诚实的数，不是做完任务以后的奖励
      const r = await S().evaluateWishProgress(wish.id, { allowDecrease: true });
      if (!r) { setTold({ kind: 'info', text: '这个愿望已经结束了' }); return; }
      triggerLightHaptic();
      setTold({ kind: 'ok', text: r.source === 'local' ? copyFill('按子步与记录估了个数：{0}%（配好 AI 会更准）', r.pct) : r.delta ? `${r.pct}%（${r.delta > 0 ? '+' : ''}${r.delta}）` : copyFill('{0}%（和上次一样）', r.pct) });
    } finally { setEvalBusy(false); }
  };
  const setPct = () => { if (wish && drag != null) void S().setWishProgress(wish.id, drag, { source: 'manual' }).then(() => setDrag(null)); };

  return (
    <SheetModal isOpen={!!found} onClose={onClose} title={wish?.title ?? ''}>
      {wish && (
        <div className="space-y-5">
          <Meter big={ring.evaluated || drag != null ? pct : '?'} small="%" ratio={ring.evaluated || drag != null ? pct / 100 : 0}>
            <p>{ring.evaluated ? copyFill('进度 {0}%', ring.pct) : '还没估过进度'}</p>
            <small>{ring.times > 0 ? t('wish.times', { n: ring.times }) : t('wish.idle')}</small>
            {wish.progressBasis && <small>{wish.progressBasis}</small>}
          </Meter>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => void evaluate()} disabled={evalBusy} className="rounded-xl bg-primary py-3 font-bold text-white disabled:opacity-50">{evalBusy ? '正在估…' : ring.evaluated ? '重新估一次' : '评估一下进度'}</button>
            <AltButton aria-expanded={byHand} onClick={() => setByHand((v) => !v)}>手动设定</AltButton>
          </div>
          {byHand && (
            <Field label="你觉得走到哪了？" hint="最多到 99%。实现了就点「愿望已实现」" group>
              <Range min={0} max={99} value={Math.min(99, pct)} onChange={(e) => setDrag(Number(e.target.value))} onPointerUp={setPct} onKeyUp={setPct} onBlur={setPct} aria-label="愿望进度百分比" />
            </Field>
          )}
          <FormTold told={told} />
          <Field label="现在进行到哪了（AI 估进度时会看）">
            {/* 直连 store 的中文长句：不缓冲会被输入法叠字 */}
            <BufferedTextInput value={wish.currentState ?? ''} onCommit={(v) => { const x = v.trim(); if (x !== (wish.currentState ?? '')) void S().saveWish({ ...wish, currentState: x || undefined }); }} placeholder="例如 驾照科目二过了" className="w-full px-3 py-2" />
          </Field>
          <Field label="子任务" hint="愿望的子任务勾掉不加点。要拿点数，去今日任务建一条，挂到这个愿望上" group>
            <div className="space-y-3">
              <QuestList ghost={t('step.word')} ratio={steps.length ? ring.done / steps.length : undefined}>
                {steps.length === 0 && <QuestEmpty text={t('wish.step.none')} action={t('step.none.add')} />}
                {steps.map((x, i) => (
                  <QuestRow key={x.id} i={i} full check name={t('wish.step.name')} glyph={<b>{i + 1}</b>} title={x.title} state={x.done ? 'done' : x.id === nextId ? 'next' : 'open'} notes={x.source === 'ai' ? [t('step.ai')] : []}
                    onTap={() => void S().toggleWishStep(wish.id, x.id)} side={<QuestAct label={copyText('删除子任务')} onClick={() => void S().removeWishStep(wish.id, x.id)}><CrossIcon /></QuestAct>} />
                ))}
              </QuestList>
              <AddLine label="加一个子任务" placeholder="加一个子任务…" ok="添加" onAdd={(x) => void S().addWishStep(wish.id, x)} />
              <AltButton className="vf-sm" onClick={() => void split()} disabled={aiBusy}>{aiBusy ? '正在拆…' : 'AI 拆下一组'}</AltButton>
            </div>
          </Field>
          {/* 放在这里而不是设置深处：看见「又近了一步」那张卡之后才会想关它 */}
          <CheckRow checked={auto} onChange={(v) => void S().updateSettings({ wishAutoEvaluate: v })} title="记录后自动重估进度" hint="每次记录挂了愿望的事，就重估一次并弹一张卡。对所有愿望生效" />
        </div>
      )}
    </SheetModal>
  );
};
