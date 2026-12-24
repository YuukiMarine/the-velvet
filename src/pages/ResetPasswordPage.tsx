/**
 * 密码重置页 —— PB 发的"重置密码"邮件链接会落到这里。
 *
 * 设计要点：
 *   1. 由 main.tsx 在路径为 /reset-password 时直接渲染，跳过 initializeApp 的整套流程：不读也不写本机的数据，
 *      保证"邮件点进来"的场景极简、极快、不会污染当前用户的本地状态。
 *   2. Token 从 URL 的 ?token= 读取；无 token / token 空 → 直接展示"链接无效"。
 *   3. 用全站的标准弹窗和表单件，画的是默认的蓝频道——登录前无身份，不读用户 theme。
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { Sea } from '@/components/p3r/Sea';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { pb } from '@/services/pocketbase';
import { CheckRow, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { ChannelScope } from '@/ui/useUiChannel';

type Phase = 'form' | 'submitting' | 'success' | 'fatal';

interface FatalState {
  title: string;
  detail: string;
}

const MIN_LEN = 8;

/** 将各类错误归一化为用户友好的文案 */
function classifyError(e: unknown): { title: string; detail: string } {
  // PB SDK 抛 ClientResponseError，带 status / response
  const status = (e as { status?: number })?.status;
  if (status === 400) {
    return {
      title: '链接已失效',
      detail: '这封重置邮件已经过期或被使用过。请回到应用重新申请一次，有效期内完成设置即可。',
    };
  }
  if (status === 404) {
    return {
      title: '账号不存在',
      detail: '找不到对应的用户记录。可能账号已被删除，请联系开发者。',
    };
  }
  if (e instanceof TypeError && /failed to fetch|network/i.test(e.message)) {
    return {
      title: '网络连接失败',
      detail: '请检查网络后重试。如果一直失败，可能是服务器暂时不可达。',
    };
  }
  const msg = e instanceof Error ? e.message : String(e);
  return {
    title: '修改失败',
    detail: msg || '发生了未知错误，请稍后重试。',
  };
}

export function ResetPasswordPage() {
  const token = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('token') ?? '';
    } catch {
      return '';
    }
  }, []);

  const [phase, setPhase] = useState<Phase>('form');
  const [fatal, setFatal] = useState<FatalState | null>(null);
  const [pwd, setPwd] = useState('');
  const [confirm, setConfirm] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [showPwd, setShowPwd] = useState(false);

  // Token / 环境前置校验
  useEffect(() => {
    if (!pb) {
      setPhase('fatal');
      setFatal({
        title: '云同步未启用',
        detail: '当前构建未配置 VITE_PB_URL，重置密码需要云端支持。请联系开发者。',
      });
      return;
    }
    if (!token) {
      setPhase('fatal');
      setFatal({
        title: '链接无效',
        detail: '这条链接缺少校验令牌。请确认是从完整的重置邮件中点击进来的，或重新申请一次。',
      });
    }
  }, [token]);

  // 默认的蓝频道：样式表认的是根节点上这两个标记，平时由主 App 写，这里自己写上
  useLayoutEffect(() => { Object.assign(document.documentElement.dataset, { theme: 'blue', uiChannel: 'p3' }); }, []);

  // 文档标题（这个页面生命周期短，副作用保留最小）
  useEffect(() => {
    const prev = document.title;
    document.title = copyText('重置密码 · 靛蓝色房间');
    return () => { document.title = prev; };
  }, []);

  const handleSubmit = useCallback(async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (phase === 'submitting') return;
    setFormError(null);

    if (pwd.length < MIN_LEN) {
      setFormError(copyFill('密码至少 {0} 位', MIN_LEN));
      return;
    }
    if (pwd !== confirm) {
      setFormError(copyText('两次输入的密码不一致'));
      return;
    }

    setPhase('submitting');
    try {
      await pb!.collection('users').confirmPasswordReset(token, pwd, confirm);
      setPhase('success');
    } catch (err) {
      const { title, detail } = classifyError(err);
      // 400 一类的"token 失效"属于终局错误，不让用户在同一页反复重试
      const status = (err as { status?: number })?.status;
      if (status === 400 || status === 404) {
        setPhase('fatal');
        setFatal({ title, detail });
      } else {
        setPhase('form');
        setFormError(`${title}：${detail}`);
      }
    }
  }, [phase, pwd, confirm, token]);

  const goHome = () => { window.location.href = '/'; };
  const busy = phase === 'submitting', over = phase === 'success' || phase === 'fatal';

  return (
    <ChannelScope.Provider value="p3">
      <Sea live={false} className="fixed inset-0" />
      <SheetModal
        isOpen onClose={() => {}} position="center" closable={false} closeOnBackdrop={false} busy={busy}
        title={phase === 'success' ? '密码已更新' : phase === 'fatal' ? (fatal?.title ?? '出错了') : '重置密码'}
        footer={over ? <SheetActions ok={phase === 'success' ? '回到主站登录' : '回到主站'} onOk={goHome} /> : undefined}
      >
        {phase === 'fatal' && fatal && <p className="text-[15px] font-medium leading-relaxed">{fatal.detail}</p>}
        {phase === 'success' && <p className="text-[15px] font-medium leading-relaxed">新密码已生效。你现在可以回到应用，用这个密码登录了。</p>}
        {!over && (
          <form onSubmit={handleSubmit} className="space-y-5">
            <Field label="新密码" hint={<>至少 {MIN_LEN} 位</>}>
              <input
                type={showPwd ? 'text' : 'password'} value={pwd} onChange={(e) => setPwd(e.target.value)} autoFocus autoComplete="new-password"
                minLength={MIN_LEN} required disabled={busy} className="w-full px-3 py-2"
              />
            </Field>
            <Field label="确认密码">
              <input
                type={showPwd ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password"
                minLength={MIN_LEN} required disabled={busy} className="w-full px-3 py-2" placeholder="再输一遍"
              />
            </Field>
            <CheckRow checked={showPwd} onChange={setShowPwd} title="显示密码" />
            {formError && <FormError>{formError}</FormError>}
            <button type="submit" disabled={busy || !pwd || !confirm} className="w-full rounded-xl bg-primary py-3 font-bold text-white">{busy ? '正在修改…' : '确认修改'}</button>
            <p className="text-[13px] leading-relaxed opacity-80">提交后立即生效。如果你没有申请过重置密码，可以直接关闭此页面——旧密码不会被改动。</p>
          </form>
        )}
      </SheetModal>
    </ChannelScope.Provider>
  );
}

export default ResetPasswordPage;
