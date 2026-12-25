import { forwardRef, useEffect, useRef, useState } from 'react';
import type { ForwardedRef, KeyboardEvent } from 'react';
import {
  loginWithPassword,
  requestLoginOrSignupOTP,
  verifyOTP,
  requestPasswordReset,
  requestOTP as requestOTPByEmail,
} from '@/services/auth';
import { useBackHandler } from '@/utils/useBackHandler';
import { useAppStore } from '@/store';
import { SheetModal } from '@/components/SheetModal';
import { AltButton, Chips, Field, FormError, FormNote, SheetActions } from '@/ui/dialog/parts';
import { CloudConsentModal } from './CloudConsentNotice';
import type { RecordModel } from 'pocketbase';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (record: RecordModel) => void;
  /** 入口位置：'welcome' 来自欢迎页，'settings' 来自设置页 */
  origin?: 'welcome' | 'settings';
}

type AuthMode = 'otp' | 'password';

const RESEND_COOLDOWN = 60;

export const LoginModal = ({ isOpen, onClose, onSuccess, origin = 'settings' }: Props) => {
  const [mode, setMode] = useState<AuthMode>('otp');
  // 免责声明闸门（FS1.2）：没同意过就先出声明页，同意后换成登录表单。
  // 同意态存在 settings 里并随账号上云，多设备只需同意一次。
  const cloudConsentAt = useAppStore(s => s.settings.cloudConsentAt);
  const updateSettings = useAppStore(s => s.updateSettings);
  const needConsent = !cloudConsentAt;

  // 输入
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');

  // OTP 流程
  const [otpId, setOtpId] = useState('');
  const [code, setCode] = useState('');
  const [otpStep, setOtpStep] = useState<'input' | 'code'>('input');
  const [cooldown, setCooldown] = useState(0);
  /** 本次发码是否附带了"新客人首次登记"的自动创建 —— 用来切文案 */
  const [signupInProgress, setSignupInProgress] = useState(false);

  // 状态
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const firstInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setMode('otp');
    setIdentity('');
    setPassword('');
    setOtpId('');
    setCode('');
    setOtpStep('input');
    setCooldown(0);
    setSignupInProgress(false);
    setError('');
    setInfo('');
    setLoading(false);
    const t = setTimeout(() => firstInputRef.current?.focus(), 100);
    return () => clearTimeout(t);
  }, [isOpen]);

  useEffect(() => {
    setError('');
    setInfo('');
  }, [mode]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const backToInput = () => {
    setOtpStep('input');
    setError('');
    setInfo('');
    setSignupInProgress(false);
  };
  // Android 返回键：填验证码那一步先退回填邮箱（和「换个身份」一样）；其余时候由 SheetModal 关掉整个弹窗（和「稍后再说」一样，
  // 登录请求在路上时也能关）。这一条在弹窗开着之后才入栈，所以压得住 SheetModal 自己那条
  const inCode = mode === 'otp' && otpStep === 'code';
  useBackHandler(isOpen && inCode, backToInput);

  // ── 登录 · 密码 ──────────────────────────────────
  const handlePasswordLogin = async () => {
    setError(''); setInfo('');
    if (!identity.trim()) { setError('请输入 UserID 或邮箱'); return; }
    if (!password) { setError('请输入密码'); return; }
    setLoading(true);
    try {
      const record = await loginWithPassword(identity, password);
      onSuccess?.(record);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败');
    } finally {
      setLoading(false);
    }
  };

  // ── 登录或登记 · 验证码（一条路径） ──────────────
  const handleSendOTP = async () => {
    setError(''); setInfo('');
    if (cooldown > 0) { setError(`请稍后再试（还有 ${cooldown}s）`); return; }
    if (!identity.trim()) { setError('请输入 UserID 或邮箱'); return; }
    setLoading(true);
    try {
      const { otpId, wasSignup } = await requestLoginOrSignupOTP(identity);
      setOtpId(otpId);
      setOtpStep('code');
      setCooldown(RESEND_COOLDOWN);
      setSignupInProgress(wasSignup);
      setInfo(
        wasSignup
          ? `新客人登记中 —— 验证码已发到 ${identity.trim().toLowerCase()}`
          : '验证码已发送',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOTP = async () => {
    setError('');
    if (code.trim().length < 4) { setError('请输入完整的验证码'); return; }
    setLoading(true);
    try {
      const record = await verifyOTP(otpId, code);
      if (signupInProgress) {
        setInfo('登记完成 · 接下来完成房间初始化');
      }
      onSuccess?.(record);
      setTimeout(() => onClose(), signupInProgress ? 900 : 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证码错误或已过期');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOTP = async () => {
    if (cooldown > 0) return;
    setError(''); setInfo('');
    setLoading(true);
    try {
      // 重发时账号已确认存在（上一次要么找到了要么刚建完）→ 直接按邮箱发
      // 这里 identity 可能是 UserID；但 requestLoginOrSignupOTP 会再次解析
      const { otpId, wasSignup } = await requestLoginOrSignupOTP(identity);
      setOtpId(otpId);
      setCode('');
      setCooldown(RESEND_COOLDOWN);
      setInfo(wasSignup ? '新客人登记验证码已重发' : '已重新发送');
    } catch (err) {
      setError(err instanceof Error ? err.message : '重发失败');
    } finally {
      setLoading(false);
    }
  };

  // ── 忘记密码 ──────────────────────────────────────
  const handleForgotPassword = async () => {
    if (!identity.trim()) { setError('请先填上邮箱或 UserID'); return; }
    setError(''); setInfo('');
    setLoading(true);
    try {
      await requestPasswordReset(identity);
      setInfo(`重置密码链接已发送`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败');
    } finally {
      setLoading(false);
    }
  };

  // 密码登录失败会带好几行解释和服务端原话：报错条里只放第一句，其余当正文写在下面
  const [errorHead, ...errorMore] = error.split('\n');
  const submit = mode === 'password' ? handlePasswordLogin : inCode ? handleVerifyOTP : handleSendOTP;
  const okText = mode === 'password'
    ? (loading ? '登录中…' : '进入房间')
    : !inCode
      ? (loading ? '发送中…' : '发送验证码')
      : loading ? '验证中…' : signupInProgress ? <>完成登记<small className="block text-[12px] leading-tight">进入房间</small></> : '进入房间';

  return (
    <>
      <CloudConsentModal
        variant="gate"
        isOpen={isOpen && needConsent}
        onAccept={() => { void updateSettings({ cloudConsentAt: new Date().toISOString() }); }}
        onDecline={onClose}
      />
      <SheetModal
        isOpen={isOpen && !needConsent}
        onClose={onClose}
        position="center"
        // 点外面不关：误触一下，填到一半的邮箱、验证码就没了
        closeOnBackdrop={false}
        title={origin === 'welcome' ? '欢迎归来，客人' : '登录靛蓝色房间'}
        footer={<SheetActions cancel="稍后再说" onCancel={onClose} ok={okText} onOk={() => { void submit(); }} disabled={loading} />}
      >
        {/* 两个 Tab：验证码（默认） / 密码 */}
        <Chips
          label="登录方式"
          cols={2}
          value={mode}
          onPick={setMode}
          items={[{ value: 'otp', label: '验证码 · 推荐' }, { value: 'password', label: '密码' }]}
        />

        {inCode ? (
          <OTPCodeStep
            code={code}
            setCode={setCode}
            loading={loading}
            cooldown={cooldown}
            signupInProgress={signupInProgress}
            onBack={backToInput}
            onVerify={handleVerifyOTP}
            onResend={handleResendOTP}
            firstInputRef={firstInputRef}
          />
        ) : (
          <>
            <Field
              label="UserID 或邮箱"
              hint={mode === 'otp' ? '新客人也可以直接填邮箱，第一次验证就等于登记' : '验证码最省心——没登记过的邮箱也能直接进'}
              className="mt-4"
            >
              <TextInput
                ref={firstInputRef}
                type="text"
                value={identity}
                onChange={v => setIdentity(v.toLowerCase())}
                placeholder="alice_in_velvet 或 your@email.com"
                autoComplete="username email"
                onEnter={mode === 'otp' ? handleSendOTP : handlePasswordLogin}
              />
            </Field>
            {mode === 'password' && (
              <>
                <Field label="密码" className="mt-4">
                  <TextInput
                    type="password"
                    value={password}
                    onChange={setPassword}
                    placeholder="•••••••••"
                    autoComplete="current-password"
                    onEnter={handlePasswordLogin}
                  />
                </Field>
                <div className="mt-2.5 text-right">
                  <AltButton className="vf-sm" onClick={handleForgotPassword} disabled={loading}>忘记密码？</AltButton>
                </div>
              </>
            )}
          </>
        )}

        <FormError>{errorHead}</FormError>
        {errorMore.length > 0 && <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed">{errorMore.join('\n')}</p>}
        <FormNote>{info}</FormNote>
      </SheetModal>
    </>
  );
};

// ── OTP 验证码输入步骤 ─────────────────────────────────────

function OTPCodeStep({
  code, setCode, loading, cooldown, signupInProgress,
  onBack, onVerify, onResend, firstInputRef,
}: {
  code: string;
  setCode: (v: string) => void;
  loading: boolean;
  cooldown: number;
  signupInProgress: boolean;
  onBack: () => void;
  onVerify: () => void;
  onResend: () => void;
  firstInputRef: React.RefObject<HTMLInputElement>;
}) {
  useEffect(() => {
    const t = setTimeout(() => firstInputRef.current?.focus(), 80);
    return () => clearTimeout(t);
  }, [firstInputRef]);

  return (
    <>
      <Field
        label="验证码"
        hint={signupInProgress ? '新客人登记中：输入验证码就给你开一个房间，UserID 以后在设置里补。' : undefined}
        className="mt-4"
      >
        <TextInput
          ref={firstInputRef}
          type="text"
          inputMode="numeric"
          value={code}
          onChange={v => setCode(v.replace(/\D/g, '').slice(0, 8))}
          placeholder="----"
          autoComplete="one-time-code"
          onEnter={onVerify}
          centered
          mono
        />
      </Field>
      <div className="mt-3 flex items-center justify-between gap-3">
        <AltButton className="vf-sm" onClick={onBack}>← 换个身份</AltButton>
        <AltButton className="vf-sm" onClick={onResend} disabled={cooldown > 0 || loading}>
          {cooldown > 0 ? `重发 (${cooldown}s)` : '重新发送'}
        </AltButton>
      </div>
    </>
  );
}

// 保留 requestOTPByEmail 以备后续使用（当前 UI 未直接调用）
void requestOTPByEmail;

// ── 输入框 ─────────────────────────────────────────────

interface TextInputProps {
  type: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoComplete?: string;
  inputMode?: 'text' | 'numeric' | 'email';
  onEnter?: () => void;
  centered?: boolean;
  mono?: boolean;
}

const TextInput = forwardRef(
  (
    { type, value, onChange, placeholder, autoComplete, inputMode, onEnter, centered, mono }: TextInputProps,
    ref: ForwardedRef<HTMLInputElement>
  ) => {
    // iOS WKWebView + 中文输入法的经典坑（iPhone Air 实测拼音重复）：composition
    // 组合期间受控回写（尤其调用方 onChange 里 toLowerCase 等变换）会打断 IME 会话，
    // 拼音被反复提交。半受控修法：组合期间由本地 state 驱动、不上报 onChange；
    // compositionend 一次性上报最终值，调用方的变换结果再经 effect 同步回来。
    const [inner, setInner] = useState(value);
    const composingRef = useRef(false);
    useEffect(() => {
      if (!composingRef.current) setInner(value);
    }, [value]);
    const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter' && onEnter) {
        e.preventDefault();
        onEnter();
      }
    };
    const className = [
      'w-full px-4 py-3',
      centered ? 'text-center' : '',
      mono ? 'font-mono tracking-[0.4em] text-lg' : '',
    ].join(' ');
    return (
      <input
        ref={ref}
        type={type}
        value={inner}
        onChange={e => {
          const v = e.target.value;
          setInner(v);
          if (!composingRef.current) onChange(v);
        }}
        onCompositionStart={() => {
          composingRef.current = true;
        }}
        onCompositionEnd={e => {
          composingRef.current = false;
          const v = e.currentTarget.value;
          setInner(v);
          onChange(v);
        }}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        autoComplete={autoComplete}
        inputMode={inputMode}
        className={className}
      />
    );
  }
);
TextInput.displayName = 'LoginTextInput';
