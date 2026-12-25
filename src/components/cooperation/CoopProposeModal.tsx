/**
 * COOP 契约 —— 提议 modal。
 *
 * 场景：从 OnlineConfidantProfileCard 里点"邀请 COOP"进来。
 * 用户为对方挑一张塔罗（代表"Ta 在我眼中的样子"）+ 写几句话 → 发出提议。
 *
 * 发送成功后 bond.status = pending，对方会收到 coop_proposal 通知。
 */

import { useMemo, useState, useEffect, useCallback } from 'react';
import { useAppStore } from '@/store';
import { useCloudSocialStore } from '@/store/cloudSocial';
import { proposeCoopBond, rememberPendingBondDescription } from '@/services/coopBonds';
import { loadSocial } from '@/services/social';
import { useBackHandler } from '@/utils/useBackHandler';
import { SheetModal } from '@/components/SheetModal';
import { Chips, FormError, SheetActions } from '@/ui/dialog/parts';
import { ArcanaPickerForm, type ArcanaPickerValue } from './ArcanaPickerForm';
import { CoopAiMatchModal } from './CoopAiMatchModal';
import { Lead, Notice } from './PactModals';
import type { CloudProfile } from '@/types';
import { copyText } from '@/i18n/core';

/** 挑这张塔罗的两条路，发起和回应（CoopAcceptModal）共用，说明各有各的 */
export const WayPicker = ({ onPick, reply = false }: { onPick: (way: 'ai' | 'manual') => void; reply?: boolean }) => (
  <Chips big cols={1} label="怎么挑这张塔罗" value={[]} onPick={onPick} items={[
    { value: 'ai', label: <><b>星象匹配</b><span className="text-xs leading-relaxed opacity-80">{reply ? '星象推演一张塔罗。结果页可改加成属性和留言。' : '星象从 22 张里推演一张。结果页可改加成属性和留言。'}</span></> },
    { value: 'manual', label: <><b>手动输入</b><span className="text-xs leading-relaxed opacity-80">{reply ? '自己挑塔罗、正逆位、等级、加成属性，写一句回给 Ta 的话。' : '自己挑塔罗、正逆位、等级、加成属性，写一句想说的话。契约建立时默认仍由 AI 生成解读，可用下方开关关闭。'}</span></> },
  ]} />
);

interface Props {
  isOpen: boolean;
  onClose: () => void;
  target: CloudProfile | null;
}

export function CoopProposeModal({ isOpen, onClose, target }: Props) {
  const confidants = useAppStore(s => s.confidants);
  const attributeNames = useAppStore(s => s.settings.attributeNames);
  const addCoopBond = useCloudSocialStore(s => s.addCoopBond);

  const [value, setValue] = useState<ArcanaPickerValue>({
    arcanaId: '',
    orientation: 'upright',
    intimacyLevel: 1,
    skillAttribute: 'knowledge',
    message: '',
  });
  const [valid, setValid] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  // choice = 入口选择页（手动 / 星象）；manual = 手动表单；ai = 上面盖着 CoopAiMatchModal；success = 提议已送出
  const [phase, setPhase] = useState<'choice' | 'manual' | 'ai' | 'success'>('choice');
  // AI 失败回落到 manual 时，用这个让 ArcanaPickerForm 带着 AI 结果重新 mount
  const [formInitial, setFormInitial] = useState<Partial<ArcanaPickerValue> | undefined>(undefined);
  const [formKey, setFormKey] = useState(0);

  const takenArcanaIds = useMemo(
    () => confidants.filter(c => !c.archivedAt).map(c => c.arcanaId),
    [confidants],
  );

  useEffect(() => {
    if (!isOpen) return;
    setValue({ arcanaId: '', orientation: 'upright', intimacyLevel: 1, skillAttribute: 'knowledge', message: '' });
    setValid(false);
    setSubmitting(false);
    setError('');
    setPhase('choice');
    setFormInitial(undefined);
    setFormKey(k => k + 1);
  }, [isOpen]);

  const handleChange = useCallback((v: ArcanaPickerValue, isValid: boolean) => {
    setValue(v);
    setValid(isValid);
  }, []);

  /** 真正发起提议 —— 抽成独立函数，供"手动提交"和"AI 结果直接确认"共用。
   *  phase 切换由调用方管理，这里只处理异步结果 */
  const submitProposal = async (v: ArcanaPickerValue) => {
    if (!target || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      // 紧急修复 #5：关系描述只存本机，契约成立物化同伴卡时取走
      if (v.description?.trim()) rememberPendingBondDescription(target.id, v.description);
      const bond = await proposeCoopBond({
        targetUserId: target.id,
        arcanaId: v.arcanaId,
        orientation: v.orientation,
        intimacyLevel: v.intimacyLevel,
        skillAttribute: v.skillAttribute,
        message: v.message,
      });
      addCoopBond(bond);
      setPhase('success');
      void loadSocial({ force: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败');
      // 失败时把数据留在表单上让用户改
      setValue(v);
      setValid(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = () => {
    if (!valid) return;
    void submitProposal(value);
  };

  /** AI 匹配完成 → 切到 manual（AI modal 自动关）+ 把 AI 结果带过去做一次提交。
   *  成功直接进 success；失败停在 manual 让用户看到报错 / 数据并可改 */
  const handleAiComplete = (v: ArcanaPickerValue) => {
    setValue(v);
    setValid(true);
    // 把 AI 结果塞进 form 的 initial，失败回落时手动表单就有预填数据
    setFormInitial(v);
    setFormKey(k => k + 1);
    setPhase('manual');
    void submitProposal(v);
  };

  // 安卓返回键在填表时退回两条路那一屏（登记得比 SheetModal 自己那个晚，先轮到它）
  useBackHandler(isOpen && phase === 'manual' && !submitting, () => setPhase('choice'));

  // 关上时 target 会被清空，壳得一直挂着才放得出退场（退场时的内容由 AnimatePresence 留着）
  if (!target) return <><SheetModal isOpen={false} onClose={onClose}>{null}</SheetModal></>;

  const targetName = target.nickname || target.userId || copyText('未命名客人');

  return (
    <>
      <SheetModal
        isOpen={isOpen} onClose={onClose} title="缔结契约" busy={submitting}
        footer={
          phase === 'manual' ? <SheetActions ok={submitting ? '发送中…' : '发出提议'} onOk={handleSubmit} cancel="换一种方式" onCancel={() => setPhase('choice')} busy={submitting} disabled={!valid} />
          : phase === 'success' ? <SheetActions ok="好的" onOk={onClose} />
          : undefined
        }
      >
        <div className="space-y-4">
          {phase === 'success' ? (
            <Notice icon="letter" title="提议已送出">
              {targetName} 收到后会挑一张自己的塔罗。<br />
              接受后，你们的在线同伴卡会自动建立。14 天未响应会自动过期；没回应之前，在 Ta 的名片上随时能撤回。
            </Notice>
          ) : (
            <>
              <Lead title={`和 ${targetName} 缔结契约`}>挑一张塔罗代表 Ta 在你眼里的样子。Ta 接受后，你们的在线同伴卡会自动建立。</Lead>
              {phase === 'manual' ? (
                <>
                  <ArcanaPickerForm
                    key={formKey}
                    takenArcanaIds={takenArcanaIds}
                    attributeNames={attributeNames}
                    initial={formInitial}
                    onChange={handleChange}
                    hint="从下方 22 张大阿卡纳中挑一张"
                    messagePlaceholder={`对 ${targetName} 说点什么（可选）`}
                  />
                  <FormError>{error}</FormError>
                </>
              ) : (
                <>
                  <p className="text-xs leading-relaxed opacity-80">选一种方式为 {targetName} 挑一张塔罗 —— 两种方式最终都会发出提议，对方接受后建立 COOP 契约。</p>
                  <WayPicker onPick={setPhase} />
                </>
              )}
            </>
          )}
        </div>
      </SheetModal>
      <CoopAiMatchModal
        isOpen={isOpen && phase === 'ai'}
        // 用了 AI 结果时它会先 onApply 再 onClose：得按最新的 phase 判断，不然刚切到的填表屏会被盖回选择页，失败的报错就没人看见
        onClose={() => setPhase(p => (p === 'ai' ? 'choice' : p))}
        targetName={targetName}
        takenArcanaIds={takenArcanaIds}
        attributeNames={attributeNames}
        onApply={handleAiComplete}
      />
    </>
  );
}
