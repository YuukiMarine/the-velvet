/**
 * 写一句鼓励：匿名，先审后发。大事收官攒到机会（settings.terminalDanmakuTokens，字段名沿用旧的）才能写，三天最多一条。
 * 送成了才扣一次机会；没登录、没建表、内容不过都不扣。
 */
import { useRef, useState } from 'react';
import { StarIcon } from '@/components/icons';
import { SheetModal } from '@/components/SheetModal';
import { DANMAKU_COOLDOWN_MS, DANMAKU_MAX_LEN, danmakuThemeOf, submitDanmaku, validateDanmaku } from '@/services/danmaku';
import { useAppStore } from '@/store';
import { Field, FormError, SheetActions } from '@/ui/dialog/parts';

export const DanmakuCompose = ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) => {
  const left = useAppStore((s) => s.settings.terminalDanmakuTokens ?? 0), [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(false), [was, setWas] = useState(isOpen);
  // 每次打开从空的开始；关上以后还要放完退场，所以不在关的时候清
  if (isOpen !== was) { setWas(isOpen); if (isOpen) { setText(''); setError(''); setDone(false); } }
  const sending = useRef(false), len = [...text].length;
  const send = async () => {
    // busy 是下一帧才生效的，同一下的双击靠这把锁
    if (sending.current) return;
    const S = useAppStore.getState, last = S().settings.lastDanmakuSentAt, wait = last ? DANMAKU_COOLDOWN_MS - (Date.now() - new Date(last).getTime()) : 0;
    if (left <= 0) { setError('暂时没有鼓励机会了'); return; }
    if (wait > 0) { setError(`三天发一条，再等 ${Math.ceil(wait / 86400000)} 天`); return; }
    sending.current = true; setBusy(true); setError('');
    try {
      await submitDanmaku(text, danmakuThemeOf(S().user?.theme));
      // 按最新的数减一：写的这会儿可能又做完一步、多了一次
      await S().updateSettings({ terminalDanmakuTokens: Math.max(0, (S().settings.terminalDanmakuTokens ?? 0) - 1), lastDanmakuSentAt: new Date().toISOString() });
      setDone(true);
    } catch (e) { setError(e instanceof Error ? e.message : '发送失败'); } finally { setBusy(false); sending.current = false; }
  };
  return (
    <SheetModal isOpen={isOpen} onClose={onClose} position="center" busy={busy} title="写一句鼓励"
      footer={done ? <SheetActions ok="好" onOk={onClose} /> : <SheetActions ok={busy ? '送出中…' : '送出鼓励'} onOk={() => void send()} onCancel={onClose} busy={busy} disabled={left <= 0 || !validateDanmaku(text).ok} />}>
      {done ? (
        <div className="py-4 text-center">
          <StarIcon className="mx-auto mb-3 h-10 w-10" />
          <p className="font-bold leading-relaxed">已送出。过审后，它会出现在同样困扰着的人面前。</p>
          <p className="mt-2 text-[13px] leading-relaxed opacity-80">过审后下次打开时会告诉你。</p>
        </div>
      ) : (
        <>
          <p className="mb-3 text-[13px] leading-relaxed opacity-85">匿名发送弹幕鼓励一同努力的人，审核通过将会发出，慎言即可。还剩 {left} 次机会。</p>
          <Field label="写一句鼓励" hint={`${len} / ${DANMAKU_MAX_LEN}`}>
            <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={DANMAKU_MAX_LEN + 10} aria-invalid={len > DANMAKU_MAX_LEN || undefined} placeholder="比如：我也熬过来了，你可以的" className="w-full resize-none px-3.5 py-3 text-[16px]" />
          </Field>
          <FormError>{error}</FormError>
        </>
      )}
    </SheetModal>
  );
};
