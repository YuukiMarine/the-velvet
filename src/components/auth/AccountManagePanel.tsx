/**
 * 账号管理面板 —— 从账号页「云端」那格里「账号」卡片的「管理」进入
 *
 * 功能：
 *  - 设置 / 修改 UserID（之前只用邮箱 OTP 注册的账号，需要补一个 UserID 才能用好友系统）
 *  - 设置 / 修改密码：
 *    · 邮件重置（推荐，适用于"不知道旧密码"的 OTP 注册用户）
 *    · 输入旧密码直接改（适用于已经设过密码的用户）
 *  - 只读展示当前邮箱
 *
 * 关闭：右上 ✕、点外面、返回键都行（不是首次登录流程）
 */

import { useEffect, useState } from 'react';
import { useCloudStore } from '@/store/cloud';
import { SheetModal } from '@/components/SheetModal';
import { AltButton, Field, FormError, FormNote, SheetActions } from '@/ui/dialog/parts';
import {
  setOrChangeUserId,
  changePasswordWithOld,
  requestPasswordReset,
  isValidUserId,
} from '@/services/auth';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

type View = 'home' | 'userid' | 'password_change' | 'password_reset';

export function AccountManagePanel({ isOpen, onClose }: Props) {
  const cloudUser = useCloudStore(s => s.cloudUser);

  const [view, setView] = useState<View>('home');

  // UserID 表单
  const [newUserId, setNewUserId] = useState('');

  // 改密表单
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setView('home');
    setNewUserId('');
    setOldPassword('');
    setNewPassword('');
    setNewPasswordConfirm('');
    setError('');
    setInfo('');
    setLoading(false);
  }, [isOpen]);

  useEffect(() => {
    setError('');
    setInfo('');
  }, [view]);

  const currentUserId = (cloudUser?.username as string | undefined) || '';
  const currentEmail = (cloudUser?.email as string | undefined) || '';

  const handleSetUserId = async () => {
    setError('');
    setInfo('');
    if (!isValidUserId(newUserId)) {
      setError('UserID 应为 3-18 位小写字母 / 数字 / ._-');
      return;
    }
    setLoading(true);
    try {
      await setOrChangeUserId(newUserId);
      setInfo(currentUserId ? 'UserID 已更新' : 'UserID 已设置。好友系统现在可用了');
      setTimeout(() => setView('home'), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新失败');
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async () => {
    setError('');
    setInfo('');
    if (!oldPassword) { setError('请输入当前密码'); return; }
    setLoading(true);
    try {
      await changePasswordWithOld(oldPassword, newPassword, newPasswordConfirm);
      setInfo('密码已更新');
      setTimeout(() => setView('home'), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新失败');
    } finally {
      setLoading(false);
    }
  };

  const handleSendResetEmail = async () => {
    setError('');
    setInfo('');
    if (!currentEmail) { setError('没有绑定邮箱'); return; }
    setLoading(true);
    try {
      await requestPasswordReset(currentEmail);
      setInfo(`重置密码链接已发到 ${currentEmail}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败');
    } finally {
      setLoading(false);
    }
  };

  const title = view === 'home' ? '账号管理'
    : view === 'userid' ? (currentUserId ? '修改 UserID' : '设置 UserID')
    : view === 'password_change' ? '修改密码'
    : '重置密码';
  const toHome = () => setView('home');
  const footer = view === 'home' ? undefined
    : view === 'userid' ? (
      <SheetActions onCancel={toHome} onOk={() => { void handleSetUserId(); }} busy={loading} ok={loading ? '保存中…' : currentUserId ? '保存新的 UserID' : '设置 UserID'} />
    ) : view === 'password_change' ? (
      <SheetActions onCancel={toHome} onOk={() => { void handleChangePassword(); }} busy={loading} ok={loading ? '保存中…' : '确认修改'} />
    ) : (
      <SheetActions cancel="返回" onCancel={toHome} onOk={() => { void handleSendResetEmail(); }} busy={loading} ok={loading ? '发送中…' : '发送重置邮件'} />
    );

  return (
    <SheetModal isOpen={isOpen} onClose={onClose} position="center" title={title} footer={footer}>
      {view === 'home' ? (
        <div className="space-y-5">
          <Field group label="邮箱">
            <div className="truncate text-[15px] font-bold">{currentEmail || '—'}</div>
          </Field>

          <Field group label="UserID" hint={currentUserId ? undefined : '需要它才能让其他客人通过 UserID 找到你、发起好友申请。'}>
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate text-[15px] font-bold">{currentUserId ? `@${currentUserId}` : '未设置'}</span>
              <AltButton className="vf-sm shrink-0" onClick={() => { setNewUserId(currentUserId); setView('userid'); }}>
                {currentUserId ? '修改' : '设置'}
              </AltButton>
            </div>
          </Field>

          <Field group label="密码" hint={'仅用邮箱验证码登录过的老账号，旧密码是随机生成的——请用"邮件链接"那条设一个。'}>
            <div className="space-y-2.5">
              <AltButton className="w-full" onClick={() => setView('password_reset')}>用邮件链接设置 / 重置密码</AltButton>
              <AltButton className="w-full" onClick={() => setView('password_change')}>我知道旧密码，直接改</AltButton>
            </div>
          </Field>
        </div>
      ) : view === 'userid' ? (
        <Field label={currentUserId ? '新的 UserID' : 'UserID'} hint="3-18 位小写字母 / 数字 / ._-；注册后仍可修改，但要注意好友会通过它找你。">
          <input
            type="text"
            value={newUserId}
            onChange={(e) => setNewUserId(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 18))}
            placeholder="alice_in_velvet"
            autoComplete="username"
            onKeyDown={(e) => { if (e.key === 'Enter') handleSetUserId(); }}
            className="w-full px-3 py-2.5"
          />
        </Field>
      ) : view === 'password_change' ? (
        <div className="space-y-4">
          <Field label="当前密码" hint={'如果忘记了旧密码，请回上一步选"用邮件链接"。'}>
            <PwInput value={oldPassword} onChange={setOldPassword} autoComplete="current-password" />
          </Field>
          <Field label="新密码（至少 8 位）">
            <PwInput value={newPassword} onChange={setNewPassword} autoComplete="new-password" />
          </Field>
          <Field label="再次输入新密码">
            <PwInput value={newPasswordConfirm} onChange={setNewPasswordConfirm} autoComplete="new-password" onEnter={handleChangePassword} />
          </Field>
        </div>
      ) : (
        <>
          <p className="text-[14px] leading-relaxed">
            点击下方按钮，我们会给 <b className="font-black">{currentEmail || '你的邮箱'}</b> 发一条重置链接，在链接里设置新密码即可。
          </p>
          <p className="mt-2 text-[13px] leading-relaxed">没登录过密码的老账号（OTP 注册），这是最稳的设密码方式。</p>
        </>
      )}
      <FormError>{error}</FormError>
      <FormNote>{info}</FormNote>
    </SheetModal>
  );
}

const PwInput = ({
  value,
  onChange,
  autoComplete,
  onEnter,
}: {
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  onEnter?: () => void;
}) => (
  <input
    type="password"
    value={value}
    onChange={(e) => onChange(e.target.value)}
    onKeyDown={(e) => { if (e.key === 'Enter' && onEnter) { e.preventDefault(); onEnter(); } }}
    autoComplete={autoComplete}
    className="w-full px-3 py-2.5"
  />
);
