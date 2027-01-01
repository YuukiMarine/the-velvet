/**
 * 黄色警戒线 —— 午夜频道。照 P4R 官方预告片两段接起来的：
 *   开头是关了灯的屋子里那台亮起来的老显像管（0 → 4 秒），外面下着雨——午夜频道只在下雨的半夜出现；
 *   电视前面拉着两道警戒带，字和滚法都是作者最早那版开屏里的，「黄色警戒线」这个名字就是从它来的，镜头一冲就绷断；
 *   镜头冲进屏幕，后面接 107.3 → 109.8 秒出标志那一段：四角星一圈黑、一圈天空、一圈黄地撑开 → 沿着黄色的走廊往前跑，
 *   彩虹带绕着人飞 → 尽头的白光扑满 → 蓝天白云，橙黄的斜杠把标志推出来，圆圈散开，停住。
 * 蓝天以前的那一段都在 midnight.ts，画在一张画布上（为什么，那边写了）。
 * 收场是黄色四角星从正中开开，颜色接 App 的底色。
 */
import { useEffect, useState } from 'react';
import { useStage } from '@/components/title/useStage';
import { latinName } from '@/i18n/core';
import { bigRows, Ink, latinLine, nudge, Sheet, Splash, T, type SplashProps } from './kit';
import { makeStuff, NIGHT_END, paintMidnight, STAR4 } from './midnight';
import './splash-p4.css';

const MS = 3150;
/** 前半段按手机原生的精细度画，字边、窗框才和原来排版出来的一样利落 */
const FINE = 4;
/** 警戒带上的字（作者定的） */
const tape = () => '⚠\ufe0e THE VELVET ⚠\ufe0e CAUTION ⚠\ufe0e THE VELVET ⚠\ufe0e DANGER '.split('THE VELVET').join(latinName()).repeat(4);

/** 标志后面甩出去的斜杠：[离中线多远, 粗, 从哪到哪, 颜色, 晚多久] */
const BARS: Array<[number, number, number, number, string, number]> = [[-104, 40, 20, 330, '#ff9a1f', 0], [-66, 26, 60, 300, '#ffe600', 30], [-128, 12, 90, 380, '#ffb347', 50], [84, 34, -330, -30, '#ff9a1f', 20], [118, 14, -380, -90, '#ffe600', 60], [52, 6, -300, 240, '#d6003c', 40], [-30, 6, 40, 420, '#d6003c', 70], [146, 8, -240, 60, '#ffb347', 80]];
const RINGS: Array<[number, number, number, string, number]> = [[126, -118, 62, '#ffe600', 0], [168, -40, 22, '#ff9a1f', 60], [-142, 116, 46, '#ffe600', 40], [96, 128, 30, '#ff9a1f', 90], [-176, -26, 16, '#ffe600', 120]];

export const SplashP4 = (p: SplashProps) => {
  const rows = bigRows(318, [98, 98]), latin = latinLine(186, 30, 0.02), { u } = useStage();
  const [kit] = useState(() => makeStuff(tape(), u * Math.min(window.devicePixelRatio || 1, FINE), 1 / u));
  // 画布不会自己去取字库：取到了把那两行字再画一遍
  useEffect(() => { let on = true; document.fonts?.load('700 15px "Velvet Yellow Number"').then(() => { if (on) kit.letter(); }).catch(() => undefined); return () => { on = false; }; }, [kit]);
  return (
    <Splash name="p4" ms={MS} {...p}>
      {/* 关了灯的屋子，电视映出来的光。四角星盖满屏幕以后就看不见了 */}
      <div data-show="" className="spl-full spl-a spl-off s4-dark" style={T(900)}><div className="spl-a s4-glow" style={T(60, 220)} /></div>
      {/* 电视、四角星、走廊：一张画布。电视停着的头 400 毫秒 App 还在读数据，慢几帧不算跟不上 */}
      {!p.lite && <Ink until={NIGHT_END} rest="#fff" s={p.s} fine={FINE} watch={400} paint={(ctx, ms, w, h) => paintMidnight(ctx, ms, w, h, kit.stuff)} />}
      {/* 蓝天、标志 */}
      <div className="spl-full spl-a spl-on s4-air" style={T(1750)}>
        <i className="spl-a s4-drift" style={T(1750, 1400)} />
        <Sheet><g transform="rotate(-22)">{BARS.map(([y, w, a, b, c, late]) => <g key={y} data-show="" className="spl-a s4-dash" style={T(1765 + late, 480, { '--go': `${b - a}px` })}><path d={`M${a} ${y}H${b}`} stroke={c} strokeWidth={w} strokeLinecap="round" /></g>)}</g>
          {RINGS.map(([x, y, r, c, late]) => <g key={x} transform={`translate(${x} ${y})`}><circle data-show="" className="spl-a s4-ring" style={T(1840 + late, 640)} r={r} stroke={c} strokeWidth="3" /></g>)}</Sheet>
        <div className="spl-a s4-logo" style={T(1770, 220)}>
          {rows.map((r, i) => <b key={r.text} data-t={r.text} style={{ fontSize: `calc(var(--u) * ${r.px})`, marginLeft: i ? `calc(var(--u) * ${nudge(r, 318, 70)})` : 0 }}>{r.text}</b>)}
          <span className="s4-foot"><i aria-hidden className="s4-bars" /><em data-t={latin.text} style={latin.style}>{latin.text}</em></span>
        </div>
        <div data-show="" className="spl-full spl-a s4-dazzle" style={T(1750, 220)} />
      </div>
      <Sheet><path className="spl-a s4-close" style={T(MS - 250, 240)} d={STAR4} /></Sheet>
    </Splash>
  );
};
