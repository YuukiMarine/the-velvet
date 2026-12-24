/** 存成一张图的那张小窗（第 38 批 bb）：先看一眼成品，再决定存不存；没有信的那种，末页也放一张小的 */
import { useEffect, useRef, useState } from 'react';
import { gsap } from '@/utils/gsap';
import { isNative, shareImage } from '@/utils/native';
import { useBackHandler } from '@/utils/useBackHandler';
import { useModalA11y } from '@/utils/useModalA11y';
import type { View } from './art/kit';
import { POSTER_H, type PosterInit, drawPoster } from './poster';
import { posterTitle } from './words';
import { copyText } from '@/i18n/core';

/** 画在一张画布上；k 是精细度 */
export function PosterCanvas({ init, k, onDone }: { init: PosterInit; k: number; onDone?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null), done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    let live = true;
    drawPoster(cv, init, k).then(() => { if (live) done.current?.(); }, e => console.warn('[annual] 图没画出来', e));
    return () => { live = false; };
  }, [init, k]);
  return <canvas ref={ref} role="img" aria-label={`${posterTitle(init.user)}，${init.recap.year}`} />;
}

export function PosterSheet({ init, V, safeTop, anim, onClose }: { init: PosterInit; V: View; safeTop: number; anim: boolean; onClose: () => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | string>('idle');
  const root = useModalA11y(true, onClose);
  useBackHandler(true, onClose);
  useEffect(() => {
    const el = root.current;
    if (!el || !anim) return;
    const c = gsap.context(() => {
      gsap.from('.dm', { opacity: 0, duration: 0.25 });
      gsap.from('canvas', { y: 520, rotation: 7, duration: 0.55, ease: 'power3.out', delay: 0.05 });
      gsap.from('.bt button', { y: 60, opacity: 0, duration: 0.35, ease: 'power3.out', stagger: 0.07, delay: 0.45 });
    }, el);
    return () => c.revert();
  }, [anim, root]);
  const save = async () => {
    const cv = root.current?.querySelector('canvas');
    if (!cv || state === 'busy') return;
    setState('busy');
    try {
      await shareImage(cv.toDataURL('image/png'), `velvet-${init.recap.year}.png`, posterTitle(init.user));
      setState('done');
    } catch (e) {
      // 在系统面板里点了取消，不算没存成
      setState(e instanceof Error && !/cancel/i.test(e.message) ? copyText('没存成，再试一次') : 'idle');
    }
  };
  // 图和按钮一起竖着居中；矮屏整体收一点
  const top = Math.max(56, (V.E - 445 - 24 - 52) / 2 - 6), native = isNative();
  return (
    <div className="po" ref={root} role="dialog" aria-modal="true" aria-label="存成一张图" onClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>
      <div className="dm" onClick={onClose} />
      <div className="pcol" style={{ left: -V.L * V.s, top: safeTop, height: V.E, transform: `scale(${V.s})` }}>
        <div className="cvw" style={{ top }}><PosterCanvas init={init} k={3} /></div>
        <div className="bt" style={{ top: top + (334 * POSTER_H) / 390 + 24 }}>
          <button type="button" className="p" onClick={() => void save()} disabled={state === 'busy'} data-testid="recap-poster-save">{state === 'busy' ? '正在存…' : state === 'done' ? (native ? '好了' : '已下载') : state === 'idle' ? (native ? '保存或分享' : '下载这张图') : state}</button>
          <button type="button" className="q" onClick={onClose}>{state === 'done' ? '回去' : '先不存'}</button>
        </div>
      </div>
    </div>
  );
}
