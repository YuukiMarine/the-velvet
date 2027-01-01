/**
 * 总攻击前的拔河：3.5 秒里连点，把分界线往上推，影子按等级往回压；停在哪一档就按哪一档算（×1.2 / 1.5 / 1.8 / 2.2）。
 * 整屏就是那根绳子：下面是自己的颜色，上面是影子；那件东西骑在分界线上往上顶（红的刀尖朝上）。每一帧只挪一层，不走 React。
 * 减弱动效时 BattleModal 直接按保底档结算，这里不会出现。
 */
import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { QTE_DURATION_MS, QTE_START, QTE_TAP_GAIN, qteMultiplier, qtePullPer100ms } from '@/battle/numbers';
import { DaggerHero, FlyHero, TellyHero } from '@/components/hero/Hero';
import { fitPx } from '@/components/cheer/fit';
import { Tiles } from '@/components/cheer/p5';
import { useT } from '@/i18n/core';
import { useUiChannel } from '@/ui/useUiChannel';
import { playSound, triggerLightHaptic } from '@/utils/feedback';
import { Foe } from './stage/Foe';
import './stage/tug.css';

interface Props {
  shadowLevel: number;
  shadowName: string;
  onDone: (multiplier: number, gauge: number) => void;
}
/** 分界线在屏幕高度的百分之几：0 → 84，满 → 16 */
const lineAt = (gauge: number) => 84 - 0.68 * gauge;
const MARKS = [50, 75, 100];

export function TugQTE({ shadowLevel, shadowName, onDone }: Props) {
  const t = useT(), skin = useUiChannel(), art = skin === 'neutral' ? null : skin;
  const [mult, setMult] = useState(qteMultiplier(QTE_START));
  const [taps, setTaps] = useState(0);
  const gaugeRef = useRef(QTE_START), doneRef = useRef(false), onDoneRef = useRef(onDone);
  const rootRef = useRef<HTMLDivElement>(null), oursRef = useRef<HTMLDivElement>(null), clockRef = useRef<HTMLElement>(null);
  onDoneRef.current = onDone;

  useEffect(() => {
    const start = performance.now(), pullPerMs = qtePullPer100ms(shadowLevel) / 100;
    let last = start, raf = 0;
    const tick = (now: number) => {
      const elapsed = now - start;
      gaugeRef.current = Math.max(0, gaugeRef.current - pullPerMs * (now - last));
      last = now;
      const g = Math.min(100, gaugeRef.current);
      if (oursRef.current) oursRef.current.style.transform = `translateY(${lineAt(g)}%)`;
      if (clockRef.current) clockRef.current.textContent = (Math.max(0, QTE_DURATION_MS - elapsed) / 1000).toFixed(1);
      setMult(qteMultiplier(g));
      // 推满提前收，或者到点结算
      if (g >= 100 || elapsed >= QTE_DURATION_MS) {
        if (!doneRef.current) {
          doneRef.current = true;
          playSound('/battle-impact.mp3', 0.8);
          onDoneRef.current(qteMultiplier(g), g);
        }
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    rootRef.current?.focus({ preventScroll: true });
    return () => cancelAnimationFrame(raf);
  }, [shadowLevel]);

  const tap = () => {
    if (doneRef.current) return;
    gaugeRef.current = Math.min(100, gaugeRef.current + QTE_TAP_GAIN);
    setTaps(n => n + 1);
    triggerLightHaptic();
  };
  const word = t('battle.tap');

  return (
    <motion.div
      ref={rootRef} role="button" tabIndex={0} aria-label="连点压制" className="tg-root" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
      onPointerDown={tap} onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); tap(); } }}
    >
      <div className="tg-foe"><Foe level={shadowLevel} glitch={2} /></div>
      <div ref={oursRef} className="tg-ours" style={{ transform: `translateY(${lineAt(QTE_START)}%)` }}>
        <div className="tg-edge" /><div className="tg-fill" />
        {art && <div className="tg-hero" key={taps % 2}>{art === 'p3' ? <FlyHero slot="hero.bust" pic="tg-bust" data-flap="quick" /> : art === 'p4' ? <TellyHero slot="hero.bust" pic="tg-bust" ears={[-34, 30]} /> : <DaggerHero slot="hero.bust" pic="tg-bust" />}</div>}
      </div>
      <ol aria-hidden className="tg-marks">{MARKS.map(m => <li key={m} data-on={mult >= qteMultiplier(m) || undefined} style={{ top: `calc(${lineAt(m)}% + var(--tg-low, 0%))` }}>×{qteMultiplier(m).toFixed(1)}</li>)}</ol>
      <div className="tg-top"><p><strong>把光条推满！</strong><span>与「{shadowName}」的意志拔河</span></p><b ref={clockRef}>{(QTE_DURATION_MS / 1000).toFixed(1)}</b></div>
      <div className="tg-now"><b key={mult}>×{mult.toFixed(1)}</b><p key={`t${taps}`} data-hit={taps > 0 || undefined}>{art === 'p5' ? word.split(' ').map((w, i) => <Tiles key={i} text={w} cls="ch5-row" size={fitPx(word, 330, 34, 0.98)} />) : <span style={{ fontSize: fitPx(word, 330, 46, 0.62) }}>{word}</span>}</p></div>
    </motion.div>
  );
}
