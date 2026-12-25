/**
 * 添加在线同伴 —— 通过 UserID 搜对方账号，发起好友申请。
 *
 * 流程：
 *   1. 输入对方 UserID → 搜索按钮
 *   2. 找到后显示小卡片（昵称 / LV / 头像）
 *   3. 可选留言（≤200 字）
 *   4. "发送申请" → POST friendships + notification
 *
 * 未登录 / 没配置云端：UI 禁用并提示"先去登录"。
 */

import { useEffect, useState } from 'react';
import { useCloudStore } from '@/store/cloud';
import { searchUserByUserId, sendFriendRequest } from '@/services/friends';
import { loadSocial } from '@/services/social';
import { isValidUserId } from '@/services/auth';
import { useBackHandler } from '@/utils/useBackHandler';
import { SheetModal } from '@/components/SheetModal';
import { Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { Notice } from './PactModals';
import type { CloudProfile } from '@/types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

type Phase = 'search' | 'preview' | 'success';

export function AddOnlineConfidantModal({ isOpen, onClose }: Props) {
  const cloudUser = useCloudStore(s => s.cloudUser);

  const [userId, setUserId] = useState('');
  const [message, setMessage] = useState('');
  const [phase, setPhase] = useState<Phase>('search');
  const [found, setFound] = useState<CloudProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setUserId('');
    setMessage('');
    setPhase('search');
    setFound(null);
    setLoading(false);
    setError('');
  }, [isOpen]);

  const handleSearch = async () => {
    setError('');
    const normalized = userId.trim().toLowerCase();
    if (!isValidUserId(normalized)) {
      setError('UserID 应为 3-18 位小写字母 / 数字 / ._-');
      return;
    }
    if (cloudUser && normalized === (cloudUser.username as string | undefined)) {
      setError('不能加自己为好友');
      return;
    }
    setLoading(true);
    try {
      const profile = await searchUserByUserId(normalized);
      if (!profile) {
        setError('没找到这个 UserID');
        return;
      }
      if (cloudUser && profile.id === cloudUser.id) {
        setError('不能加自己为好友');
        return;
      }
      setFound(profile);
      setPhase('preview');
    } catch (err) {
      setError(err instanceof Error ? err.message : '搜索失败');
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    if (!found) return;
    setError('');
    setLoading(true);
    try {
      await sendFriendRequest({ targetUserId: found.id, message });
      setPhase('success');
      void loadSocial({ force: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败');
    } finally {
      setLoading(false);
    }
  };

  const backToSearch = () => { setError(''); setPhase('search'); };
  // 安卓返回键在看名片时退回搜索（登记得比 SheetModal 自己那个晚，先轮到它）
  useBackHandler(isOpen && phase === 'preview' && !loading, backToSearch);

  const footer =
    !cloudUser ? <SheetActions ok="知道了" onOk={onClose} />
    : phase === 'search' ? <SheetActions ok={loading ? '查找中…' : '搜索'} onOk={() => void handleSearch()} onCancel={onClose} busy={loading} disabled={!userId.trim()} />
    : phase === 'preview' ? <SheetActions ok={loading ? '发送中…' : '发送申请'} onOk={() => void handleSend()} cancel="返回搜索" onCancel={backToSearch} busy={loading} />
    : <SheetActions ok="好的" onOk={onClose} />;

  // 只在发送途中锁住：查找要等网络，等烦了得能直接关掉
  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title="邀请在线同伴" position="center" busy={loading && phase === 'preview'} footer={footer}>
      {!cloudUser ? (
        <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-200">邀请在线同伴之前，请先在设置页登录云端账号。</p>
      ) : phase === 'search' ? (
        <>
          <Field label="对方的 UserID" hint="UserID 是对方在注册时选的唯一标识（3-18 位小写字母/数字/._-），不区分大小写，精确匹配后才能找到。">
            <input
              type="text"
              value={userId}
              onChange={(e) => setUserId(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 18))}
              onKeyDown={(e) => { if (e.key === 'Enter') void handleSearch(); }}
              placeholder="alice_in_velvet"
              className="w-full px-3 py-2.5"
            />
          </Field>
          <FormError>{error}</FormError>
        </>
      ) : phase === 'preview' && found ? (
        <>
          <div className="vf-group mb-4 flex items-center gap-3">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-200 text-xl font-black text-gray-700 dark:bg-gray-700 dark:text-gray-100">
              {found.avatarUrl
                ? <img src={found.avatarUrl} alt="" className="h-full w-full object-cover" />
                : (found.nickname?.[0] ?? found.userId?.[0] ?? '?').toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-black text-gray-900 dark:text-white">{found.nickname || found.userId}</div>
              <div className="truncate text-xs opacity-80">@{found.userId} · LV {found.totalLv ?? 0}</div>
            </div>
          </div>
          <Field label="留言（可选，≤ 200 字）" hint={`${message.length} / 200`}>
            <textarea value={message} onChange={(e) => setMessage(e.target.value.slice(0, 200))} rows={3} placeholder="嗨，是我……" className="w-full px-3 py-2 resize-none" />
          </Field>
          <FormError>{error}</FormError>
        </>
      ) : phase === 'success' ? (
        <Notice icon="letter" title="申请已送出">对方接受后，你们会在各自的同伴列表顶部出现。<br />14 天未响应，申请会自动作废。</Notice>
      ) : null}
    </SheetModal>
  );
}
