/**
 * 主题包试用条：刚换上一份包时压在最上面，倒计时走完没点「保留」就自动换回去。
 * 贴着屏幕顶边：放底下会盖住导航和弹窗的按钮，这十几秒里就没法到处点点看了。
 *
 * 它是「坏包也退得出来」的保险，所以颜色、字号、位置全部写死，不吃任何可被主题包改的变量，
 * 层级取全站最高——包把按钮染成跟底一个色、把导航挪没了，这一条照样看得见、点得到。
 */
import { useEffect, useState } from 'react';
import { ModalPortal } from '@/components/ModalPortal';
import { keepPack, revertPack, usePackTrial, useWornPack } from '@/themepack/runtime';
import { useT } from '@/i18n/core';
import { Z } from '@/utils/zIndex';

const BUTTON: React.CSSProperties = {
  flex: '1 1 0', minWidth: 0, minHeight: 44, padding: '0 12px', border: 0, borderRadius: 10, font: '600 15px/1 system-ui, sans-serif', cursor: 'pointer',
};

export const PackTrialBar = () => {
  const trial = usePackTrial();
  const pack = useWornPack();
  const t = useT();
  const [left, setLeft] = useState(0);
  const until = trial?.until ?? 0;

  useEffect(() => {
    if (!until) return;
    const tick = () => {
      const ms = until - Date.now();
      if (ms <= 0) { void revertPack(); return; }
      setLeft(Math.ceil(ms / 1000));
    };
    tick();
    const timer = window.setInterval(tick, 250);
    // 切到后台时计时器会被系统放慢；回来的那一刻补查一次，过点就退
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, [until]);

  if (!trial || !pack) return null;
  return (
    <ModalPortal>
      <div
        role="alertdialog"
        aria-label={t('pack.trial.title', { name: pack.name })}
        style={{
          position: 'fixed', left: 12, right: 12, top: 'calc(10px + var(--app-safe-top, 0px))', zIndex: Z.transition + 1,
          maxWidth: 460, margin: '0 auto', padding: 12, borderRadius: 16, boxSizing: 'border-box',
          display: 'flex', flexWrap: 'wrap', gap: 10,
          background: '#16181d', color: '#ffffff', border: '1px solid #3b3f48', boxShadow: '0 12px 32px rgba(0,0,0,.45)',
        }}
      >
        <div style={{ flex: '1 0 100%', display: 'flex', alignItems: 'baseline', gap: 10, font: '600 15px/1.4 system-ui, sans-serif' }}>
          <span style={{ flex: '1 1 0', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('pack.trial.title', { name: pack.name })}</span>
          <span aria-live="off" style={{ flexShrink: 0, font: '400 13px/1.4 system-ui, sans-serif', color: '#b9bec9' }}>{t('pack.trial.body', { n: left })}</span>
        </div>
        <button type="button" onClick={() => { void revertPack(); }} style={{ ...BUTTON, background: '#2b2f37', color: '#ffffff' }}>{t('pack.trial.revert')}</button>
        <button type="button" onClick={keepPack} style={{ ...BUTTON, background: '#ffffff', color: '#16181d' }}>{t('pack.trial.keep')}</button>
      </div>
    </ModalPortal>
  );
};
