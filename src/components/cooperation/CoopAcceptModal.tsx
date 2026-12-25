/**
 * COOP 契约 —— 接受 / 拒绝 modal。
 *
 * 场景：通知面板点击 coop_proposal 通知 → 打开本 modal。
 * 展示对方挑的塔罗 + 留言，用户为对方挑自己的那张塔罗 → "接受"。
 * 也可拒绝（1 天冷却；第 32 批起，原 3 天）。
 */

import { useMemo, useState, useEffect, useCallback } from 'react';
import { useAppStore } from '@/store';
import { useCloudSocialStore } from '@/store/cloudSocial';
import { acceptCoopBond, rejectCoopBond, viewFromMySide } from '@/services/coopBonds';
import { loadSocial } from '@/services/social';
import { getUserId } from '@/services/pocketbase';
import { TAROT_BY_ID, cardNameOf, meaningOf } from '@/constants/tarot';
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { useBackHandler } from '@/utils/useBackHandler';
import { SheetModal } from '@/components/SheetModal';
import { DangerButton, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { ArcanaPickerForm, type ArcanaPickerValue } from './ArcanaPickerForm';
import { CoopAiMatchModal } from './CoopAiMatchModal';
import { WayPicker } from './CoopProposeModal';
import { Lead } from './PactModals';
import type { CoopBond } from '@/types';
import { copyText } from '@/i18n/core';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  bond: CoopBond | null;
}

export function CoopAcceptModal({ isOpen, onClose, bond }: Props) {
  const confidants = useAppStore(s => s.confidants);
  const attributeNames = useAppStore(s => s.settings.attributeNames);
  const updateCoopBond = useCloudSocialStore(s => s.updateCoopBond);

  const [value, setValue] = useState<ArcanaPickerValue>({
    arcanaId: '',
    orientation: 'upright',
    intimacyLevel: 1,
    skillAttribute: 'knowledge',
    message: '',
  });
  const [valid, setValid] = useState(false);
  const [submitting, setSubmitting] = useState<'accept' | 'reject' | null>(null);
  const [error, setError] = useState('');
  // choice = 入口选择页（手动 / 星象）；manual = 手动表单；ai = 上面盖着 CoopAiMatchModal
  const [phase, setPhase] = useState<'choice' | 'manual' | 'ai'>('choice');
  const [formInitial, setFormInitial] = useState<Partial<ArcanaPickerValue> | undefined>(undefined);
  const [formKey, setFormKey] = useState(0);

  const takenArcanaIds = useMemo(
    () => confidants.filter(c => !c.archivedAt).map(c => c.arcanaId),
    [confidants],
  );

  const me = getUserId();
  const theirSide = useMemo(() => {
    if (!bond || !me) return null;
    const v = viewFromMySide(bond, me);
    if (!v.theirArcanaId) return null;
    const card = TAROT_BY_ID[v.theirArcanaId];
    if (!card) return null;
    return {
      card,
      orientation: v.theirArcanaOrientation ?? 'upright',
      message: v.theirMessage,
      intimacy: v.theirIntimacy,
      skillAttribute: v.theirSkillAttribute,
    };
  }, [bond, me]);

  useEffect(() => {
    if (!isOpen) return;
    setValue({ arcanaId: '', orientation: 'upright', intimacyLevel: 1, skillAttribute: 'knowledge', message: '' });
    setValid(false);
    setSubmitting(null);
    setError('');
    setPhase('choice');
    setFormInitial(undefined);
    setFormKey(k => k + 1);
  }, [isOpen]);

  const handleChange = useCallback((v: ArcanaPickerValue, isValid: boolean) => {
    setValue(v);
    setValid(isValid);
  }, []);

  /** 真正接受 —— 抽成独立函数，手动 / AI 两条路径共用 */
  const acceptWith = async (v: ArcanaPickerValue) => {
    if (!bond || submitting) return;
    setSubmitting('accept');
    setError('');
    try {
      const updated = await acceptCoopBond({
        bondId: bond.id,
        arcanaId: v.arcanaId,
        orientation: v.orientation,
        intimacyLevel: v.intimacyLevel,
        skillAttribute: v.skillAttribute,
        message: v.message,
      });
      updateCoopBond(bond.id, updated);
      // 让 loadSocial 拿最新 bond 并触发 materializeCoopBonds
      void loadSocial({ force: true });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '接受失败');
      // 失败时把数据留在表单上让用户改
      setValue(v);
      setValid(true);
    } finally {
      setSubmitting(null);
    }
  };

  const handleAccept = () => {
    if (!valid) return;
    void acceptWith(value);
  };

  /** AI 匹配完成 → 切到 manual（AI modal 自动关）+ 尝试直接接受。
   *  失败回落到 manual 预填数据 */
  const handleAiComplete = (v: ArcanaPickerValue) => {
    setValue(v);
    setValid(true);
    setFormInitial(v);
    setFormKey(k => k + 1);
    setPhase('manual');
    void acceptWith(v);
  };

  const handleReject = async () => {
    if (!bond || submitting) return;
    setSubmitting('reject');
    setError('');
    try {
      const updated = await rejectCoopBond(bond.id);
      updateCoopBond(bond.id, updated);
      void loadSocial({ force: true });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '拒绝失败');
    } finally {
      setSubmitting(null);
    }
  };

  // 安卓返回键在填表时退回两条路那一屏（登记得比 SheetModal 自己那个晚，先轮到它）
  useBackHandler(isOpen && phase === 'manual' && !submitting, () => setPhase('choice'));

  // 关上时 bond 会被清空，壳得一直挂着才放得出退场（退场时的内容由 AnimatePresence 留着）
  if (!bond) return <><SheetModal isOpen={false} onClose={onClose}>{null}</SheetModal></>;

  const proposerName = bond.otherProfile?.nickname || bond.otherProfile?.userId || copyText('对方');
  const bondStillPending = bond.status === 'pending';
  const staleHint = bondStillPending ? null
    : bond.status === 'linked' ? '此 COOP 已缔结，无需再响应。'
    : bond.status === 'rejected' ? '此提议已被拒绝。'
    : bond.status === 'expired' ? '此提议已过期。'
    : '此 COOP 已解除。';

  return (
    <>
      <SheetModal
        isOpen={isOpen} onClose={onClose} title="契约邀请" busy={!!submitting}
        footer={
          !bondStillPending ? <SheetActions ok="知道了" onOk={onClose} />
          : phase === 'manual' ? <SheetActions ok={submitting === 'accept' ? '缔结中…' : '接受 & 缔结'} onOk={handleAccept} cancel="换一种方式" onCancel={() => setPhase('choice')} busy={!!submitting} disabled={!valid} />
          : undefined
        }
      >
        <div className="space-y-4">
          <Lead title={`${proposerName} 想与你缔结契约`}>{bondStillPending ? 'Ta 为你选了一张塔罗。看看代表你的这张牌 —— 然后挑一张代表 Ta。' : staleHint}</Lead>

          {/* 对方给我选的那张 —— 故意不暴露 orientation；
              牌面用 upright 渲染，meaning 也只看正位（含蓄一点，谁都不想看到自己被对方贴成"逆位"） */}
          {theirSide ? (
            <div className="vf-group flex items-center gap-4">
              <TarotCardSVG card={theirSide.card} orientation="upright" width={76} staticCard />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold opacity-80">Ta 眼里的你</div>
                <div className="mt-0.5 text-base font-black text-gray-900 dark:text-white">《{cardNameOf(theirSide.card)}》</div>
                <p className="mt-0.5 line-clamp-3 text-xs leading-relaxed opacity-80">{meaningOf(theirSide.card, 'upright').meaning}</p>
                {theirSide.message && <p className="mt-2 text-sm leading-relaxed text-gray-800 dark:text-gray-100">「{theirSide.message}」</p>}
                {(theirSide.intimacy || theirSide.skillAttribute) && (
                  <p className="mt-2 text-xs font-bold opacity-80">
                    {theirSide.intimacy ? `Ta 希望起点 Lv.${theirSide.intimacy}` : ''}
                    {theirSide.intimacy && theirSide.skillAttribute ? ' · ' : ''}
                    {theirSide.skillAttribute ? `能力倾向「${attributeNames[theirSide.skillAttribute] || theirSide.skillAttribute}」` : ''}
                  </p>
                )}
              </div>
            </div>
          ) : <p className="vf-group text-sm">对方尚未挑选塔罗。</p>}

          {/* 我给 Ta 选 */}
          {bondStillPending && (
            <>
              <Field label={`在你眼里的 ${proposerName}`} hint={phase === 'manual' ? undefined : '选一种方式回应 —— 两种方式最终都会完成接受。'} group>
                {phase === 'manual' ? (
                  <ArcanaPickerForm
                    key={formKey}
                    takenArcanaIds={takenArcanaIds}
                    attributeNames={attributeNames}
                    recommendedArcanaId={theirSide?.card.id}
                    initial={formInitial}
                    onChange={handleChange}
                    hint="挑一张塔罗代表 Ta（已为你预选 Ta 那张）"
                    messagePlaceholder={`回给 ${proposerName} 的一句话（可选）`}
                  />
                ) : <WayPicker onPick={setPhase} reply />}
              </Field>
              <FormError>{error}</FormError>
              <DangerButton onClick={() => void handleReject()} disabled={!!submitting}>{submitting === 'reject' ? '处理中…' : '拒绝这次提议（1 天冷却）'}</DangerButton>
            </>
          )}
        </div>
      </SheetModal>
      <CoopAiMatchModal
        isOpen={isOpen && phase === 'ai'}
        // 用了 AI 结果时它会先 onApply 再 onClose：得按最新的 phase 判断，不然刚切到的填表屏会被盖回选择页，失败的报错就没人看见
        onClose={() => setPhase(p => (p === 'ai' ? 'choice' : p))}
        targetName={proposerName}
        takenArcanaIds={takenArcanaIds}
        attributeNames={attributeNames}
        onApply={handleAiComplete}
      />
    </>
  );
}
