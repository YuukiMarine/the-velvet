/**
 * 主题包试用条：刚换上一份包时压在最上面，倒计时走完没点「保留」就自动换回去。
 *
 * 它是「坏包也退得出来」的保险，所以颜色、字号、位置全部写死，不吃任何可被主题包改的变量，
 * 层级取全站最高——包把按钮染成跟底一个色、把导航挪没了，这一条照样看得见、点得到。
 */
import { useEffect, useState } from 'react';
import { ModalPortal } from '@/components/ModalPortal';
import { keepPack, revertPack, usePack, usePackTrial } from '@/themepack/runtime';
import { useT } from '@/i18n/core';
import { Z } from '@/utils/zIndex';

const BUTTON: React.CSSProperties = {
  minHeight: 44, padding: '0 16px', border: 0, borderRadius: 10, font: '600 15px/1 system-ui, sans-serif', cursor: 'pointer',
};

export const PackTrialBar = () => {
  const trial = usePackTrial();
  const pack = usePack();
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
          position: 'fixed', left: 12, right: 12, bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))', zIndex: Z.transition + 1,
          maxWidth: 460, margin: '0 auto', padding: 14, borderRadius: 16, boxSizing: 'border-box',
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10,
          background: '#16181d', color: '#ffffff', border: '1px solid #3b3f48', boxShadow: '0 12px 32px rgba(0,0,0,.45)',
        }}
      >
        <div style={{ flex: '1 1 180px', minWidth: 0, font: '600 15px/1.4 system-ui, sans-serif' }}>
          {t('pack.trial.title', { name: pack.name })}
          <div aria-live="off" style={{ font: '400 13px/1.4 system-ui, sans-serif', color: '#b9bec9' }}>{t('pack.trial.body', { n: left })}</div>
        </div>
        <button type="button" onClick={() => { void revertPack(); }} style={{ ...BUTTON, background: '#2b2f37', color: '#ffffff' }}>{t('pack.trial.revert')}</button>
        <button type="button" onClick={keepPack} style={{ ...BUTTON, background: '#ffffff', color: '#16181d' }}>{t('pack.trial.keep')}</button>
      </div>
    </ModalPortal>
  );
};
