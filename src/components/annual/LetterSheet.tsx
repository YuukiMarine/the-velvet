/**
 * 拆开以后的信（第 38 批 bb）：从信封里抽出来，铺满整块舞台，往下滑着看。
 * 还没写完也能进来，看它一行一行写；写完以后结尾是「存进归档」和「再放一遍」。
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { YearRecap } from '@/types';
import { gsap } from '@/utils/gsap';
import { useBackHandler } from '@/utils/useBackHandler';
import { useModalA11y } from '@/utils/useModalA11y';
import type { View } from './art/kit';
import { LetterPaper, PAPER_EM } from './LetterPaper';
import type { SkinId } from './show';
import type { WriterFace } from './writer';

export interface LetterInfo {
  text: string;
  date?: Date | string;
  writing: boolean;
  /** 写到一半断了：more = 还能接着写，last = 接过三次了；trouble = 刚才接的那一下为什么没接上 */
  cut?: 'more' | 'last';
  trouble?: string;
  /** kept 从归档里翻出来的；saved 刚刚在这儿存的；draft 还没存 */
  state: 'draft' | 'saved' | 'kept';
}

interface Props {
  info: LetterInfo; skin: SkinId; recap: YearRecap; user?: string; writer: WriterFace; V: View; safeTop: number; safeBottom: number; anim: boolean;
  onSave?: () => void;
  onContinue?: () => void;
  onReplay: () => void;
  /** 只把信放回去，回到末页 */
  onBack: () => void;
  onClose: () => void;
}

export function LetterSheet({ info, skin, recap, user, writer, V, safeTop, safeBottom, anim, onSave, onContinue, onReplay, onBack, onClose }: Props) {
  const sc = useRef<HTMLDivElement>(null), gone = useRef(false);
  const root = useModalA11y(true, () => back());
  /** 往下滑走以后再办事（再放一遍 / 放回去），不硬切 */
  const leave = (then: () => void) => {
    if (gone.current) return;
    gone.current = true;
    if (!anim || !root.current) { then(); return; }
    gsap.to(root.current, { yPercent: 100, duration: 0.34, ease: 'power2.in', onComplete: then });
  };
  const back = () => leave(onBack);
  useBackHandler(true, back);

  // 抽出来：纸先上来，字一段一段跟上。正在写的那种字一直在变，只动纸
  const [quiet] = useState(info.writing);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !anim) return;
    const c = gsap.context(() => {
      gsap.from(el, { yPercent: 100, duration: 0.6, ease: 'power3.out', clearProps: 'transform' });
      const rows = [...el.querySelectorAll('.lp-ttl, .lp-dt, .lp-b > *')].slice(0, 9);
      if (!quiet) gsap.from(rows, { y: 22, opacity: 0, duration: 0.5, ease: 'power2.out', stagger: 0.08, delay: 0.32, clearProps: 'transform,opacity' });
    }, el);
    return () => c.revert();
  }, [anim, quiet, root]);
  useEffect(() => { sc.current?.focus({ preventScroll: true }); }, []);

  // 看它边写：人停在最底下就跟着走，往回翻了就不拽他
  const stick = useRef(true);
  useEffect(() => { const s = sc.current; if (s && info.writing && stick.current) s.scrollTop = s.scrollHeight; }, [info.text, info.writing]);

  // 滑过最上面那条以后，顶上垫一条纸色的边：字滑到叉和状态栏底下就隐进去，不打架
  const [cap, setCap] = useState(false), capH = safeTop + 52 * V.s, headH = 12.353 * PAPER_EM * V.s;
  const kept = info.state !== 'draft';
  // 刚存好的那一下，底下多出一句话：小屏上它正好在屏幕外面，带过去（存过以后再拆开的，还是从头看）
  const was = useRef(info.state);
  useEffect(() => {
    const s = sc.current, just = info.state === 'saved' && was.current === 'draft';
    was.current = info.state;
    if (s && just) s.scrollTo({ top: s.scrollHeight, behavior: anim ? 'smooth' : 'auto' });
  }, [info.state, anim]);
  return (
    <div className="lt" ref={root} role="dialog" aria-modal="true" aria-label={`${writer.name}写的信`} data-testid="recap-letter"
      onClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}>
      <div className="sc" ref={sc} tabIndex={-1} onScroll={e => { const s = e.currentTarget; stick.current = s.scrollHeight - s.scrollTop - s.clientHeight < 60; setCap(s.scrollTop > headH - capH * 0.6); }}>
        <LetterPaper skin={skin} seed={recap} user={user} writer={writer} date={info.writing ? undefined : info.date} text={info.text} writing={info.writing} unsigned={info.cut === 'more'} em={PAPER_EM * V.s}>
          {info.writing ? <p className="nt" role="status">还在写。先回去也行，写好了会告诉你。</p> : <>
            {info.cut && <div className="cut"><p>{info.cut === 'last' ? '已经接过三次了，就到这里吧。' : info.trouble ? `没接上：${info.trouble}` : '写到这儿断了，可以让它从断的地方接着写。'}</p>{info.cut === 'more' && onContinue && <button type="button" onClick={() => { stick.current = true; onContinue(); }} data-testid="recap-more">接着写</button>}</div>}
            <div className="bt">
              {kept ? <button type="button" className="p" onClick={onClose} data-testid="recap-letter-close">收起</button>
                : <button type="button" className="p" onClick={onSave} data-testid="recap-letter-save">存进归档</button>}
              <button type="button" className="q" onClick={() => leave(onReplay)} data-testid="recap-again">再放一遍</button>
            </div>
            {info.state === 'saved' && <p className="nt" role="status">存好了。想接着问它，去「成长总结 → 归档」。</p>}
          </>}
          <div style={{ height: safeBottom }} />
        </LetterPaper>
      </div>
      <div className={`cap${cap ? ' on' : ''}`} style={{ height: capH + 14 * V.s, fontSize: PAPER_EM * V.s }} aria-hidden />
      <button type="button" className="lx" style={{ top: safeTop + 8 * V.s, right: 10 * V.s, width: 40 * V.s, height: 36 * V.s }} onClick={onClose} aria-label="关掉" data-testid="recap-letter-x"><svg viewBox="0 0 24 24" aria-hidden><path d="M5 5l14 14M19 5L5 19" /></svg></button>
    </div>
  );
}
