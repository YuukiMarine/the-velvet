/**
 * 整屏试炼里，每个频道自己的那几件东西。画法照三作，颜色和尺寸都在 stage.css：
 *   蓝 —— P3R 满月战：首领名牌（暗红条，四角是亮红的楔子）、错开两层红影的倒计时、黑边青芯的血条；打完了，蓝蝶停在圆月前面
 *   黄 —— P4R 开战：一圈电视画框推进来贴住屏幕边（黄、红、绿三道），画面里雪花慢慢散成晴天；播完了，镜头退出来，老电视戴着眼镜站在太阳底下
 *   红 —— P5：匕首把黑幕划开一道口子，露出底下的红；划到头，整块黑幕落下来，刀扎在星上
 * 都是装饰，读屏念的是旁边的字；只有倒计时那几个数自己报。
 */
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { Butterfly } from '@/components/hero/Butterfly';
import { Crack, Dagger } from '@/components/hero/Dagger';
import { Telly } from '@/components/hero/Telly';
import { cx } from '@/components/ledger/ui/parts';
import { starPts } from '@/components/p5r/kit';
import { BigMoon, tvNoise } from './art';
import type { Skin } from './shared';

// ── 蓝 ──────────────────────────────────────────────────────────────

/** 一位数占一格：窄体的 1 比别的数窄，不占格的话每走一秒整串字都会左右挪 */
const cells = (t: string): ReactNode => t.split('').map((ch, i) => <i key={i} data-c={ch === ':' || undefined}>{ch}</i>);
/** 倒计时：白字底下两层红影，每过一秒换一种错法——原作里也是跳着错开的，不是飘着晃 */
export const Count = ({ text, tick, className }: { text: string; tick: number; className?: string }) => (
  <div className={cx('fc', className)} role="timer" aria-label={text} data-k={((tick % 4) + 4) % 4} data-long={text.length > 5 || undefined}>
    <span className="g1" aria-hidden>{cells(text)}</span><span className="g2" aria-hidden>{cells(text)}</span><b aria-hidden data-testid="trial-clock">{cells(text)}</b>
  </div>
);

/** 血条：走掉多少亮多少。外面那道红线是原作里跟着血条的一圈重影 */
export const HpBar = ({ f }: { f: number }) => {
  const x = 16 + Math.max(0.012, Math.min(1, f)) * 313;
  return (
    <svg className="fh" viewBox="0 0 346 30" preserveAspectRatio="none" aria-hidden>
      <path className="o" d="M9 1.500H344.500L336 28.500H1.500Z" /><path className="k" d="M12 5H339L332.500 25H6.500Z" /><path className="t" d="M17 11H330L327.500 19H14.500Z" />
      <path className="f" d={`M17 11H${x.toFixed(1)}L${(x - 2.5).toFixed(1)} 19H14.500Z`} />
    </svg>
  );
};

// ── 黄 ──────────────────────────────────────────────────────────────

/** 显像管的轮廓。原作那一圈是斜着的：左上角往里收、上沿往右抬，四条边都微微往外鼓 */
const TUBE = 'M32 17C150 11 256 6 350 4 366 4 376 11 378 26 388 300 391 560 388 806 388 821 380 829 365 830 256 836 150 839 36 841 21 841 13 834 12 819 3 560 1 300 7 43 8 27 17 18 32 17Z';
export const TubeFrame = () => (
  <svg className="tf" viewBox="0 0 390 844" preserveAspectRatio="none" aria-hidden>
    <path className="g" d={TUBE} /><path className="r" d={TUBE} /><path className="y" fillRule="evenodd" d={`M-90-90H480V934H-90Z${TUBE}`} />
    {/* 推进来的那三圈，只在刚开始的时候走一遍 */}
    <path className="in" d={TUBE} style={{ '--i': 0 } as CSSProperties} /><path className="in" d={TUBE} style={{ '--i': 1 } as CSSProperties} /><path className="in" d={TUBE} style={{ '--i': 2 } as CSSProperties} />
  </svg>
);
/** 画面：天、雪花、扫描线。haze = 雪花还剩多少 */
export const Broadcast = ({ haze }: { haze: number }) => {
  const noise = useMemo(() => tvNoise(), []);
  return (
    <div className="bc">
      <div className="sky" />
      {noise && haze > 0.02 && <div className="snow" style={{ backgroundImage: `url(${noise})`, opacity: haze.toFixed(3) }} />}
      <div className="scan" />
    </div>
  );
};
/** 天边：远山、一排屋顶（顶上都竖着电视天线）和电线杆；再往下是一整片黑地，字都落在那上面 */
export const Town = () => (
  <div className="tw" aria-hidden>
    <svg viewBox="0 0 390 124" preserveAspectRatio="xMidYMax slice">
      <path className="far" d="M-90 78C-40 52 20 46 66 62 108 34 168 24 218 50 262 30 324 30 384 62 420 70 450 66 480 76V124H-90Z" />
      <path className="wire" d="M-90 34C-40 56 30 56 93 26 156 60 246 60 309 20 356 48 420 50 480 30M-90 43C-40 66 30 66 93 35 156 70 246 70 309 29 356 58 420 60 480 40" />
      <path className="near" d="M91 16H95V106H91ZM79 24H107V27H79ZM83 33H103V36H83ZM307 10H311V106H307ZM295 18H323V21H295ZM299 27H319V30H299ZM-90 104V90L-54 72-20 90V104H-8V88L28 68 64 88V104H112V88L122 79H164L174 88V104H184A15 15 0 1 1 206 104H220V90L230 82H272L282 90V104H318V88L350 68 384 88V104H392A13 13 0 1 1 412 104H424V84H480V125H-90ZM26 74V52H28V74ZM18 54H36V56H18ZM21 60H33V62H21ZM150 82V64H152V82ZM143 66H159V68H143ZM348 74V52H350V74ZM340 54H358V56H340ZM343 60H355V62H343Z" />
    </svg>
  </div>
);

// ── 红 ──────────────────────────────────────────────────────────────

const wob = (i: number, k: number): number => Math.abs((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1);
/** 口子的轮廓（390×120 的格子，中线在 y=60）：左边张得最开，越靠近刀尖越窄。毛边的位置是定死的，刀往前走只会多出来几截，划开过的不抖 */
const tear = (tip: number, rim: number): string => {
  const up: string[] = [], dn: string[] = [];
  for (let i = 0; i * 17 - 12 < tip - 7; i += 1) {
    const x = i * 17 - 12, h = 34 * (1 - ((x + 12) / (tip + 12)) ** 2.4);
    up.push(`${x} ${(60 - h * (0.72 + wob(i, 1) * 0.46) - rim).toFixed(1)}`);
    dn.unshift(`${x + 6} ${(60 + h * (0.72 + wob(i, 2) * 0.46) + rim).toFixed(1)}`);
  }
  return `M${up.join('L')}L${(tip + rim * 1.6).toFixed(1)} 60L${dn.join('L')}Z`;
};
/** 从刀尖往外打的几道暗光，衬在黑幕上 */
const RAYS = Array.from({ length: 12 }, (_, i) => {
  const a = ((i + wob(i, 5) * 0.5) / 12) * Math.PI * 2, w = 0.07 + wob(i, 6) * 0.08, p = (t: number) => `${(Math.cos(t) * 560).toFixed(0)} ${(Math.sin(t) * 560).toFixed(0)}`;
  return `M0 0L${p(a - w)}L${p(a + w)}Z`;
}).join('');
/** 黑幕上的口子和刀。刀在左边时往右倒、走到右边往左倒，整把刀一直在屏幕里 */
export const Slit = ({ f }: { f: number }) => {
  const tip = 30 + Math.max(0, Math.min(1, f)) * 326;
  return (
    <div className="sl" aria-hidden style={{ '--x': `${(tip / 3.9).toFixed(2)}%`, '--a': `${((0.5 - f) * 62).toFixed(1)}deg` } as CSSProperties}>
      <svg className="ray" viewBox="-400 -400 800 800"><path d={RAYS} /></svg>
      <svg className="cut" viewBox="0 0 390 120" preserveAspectRatio="none">
        <defs><pattern id="sl-ht" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><circle cx="4" cy="4" r="1.900" className="d" /></pattern></defs>
        <path className="w" d={tear(tip, 3.6)} /><path className="r" d={tear(tip, 0)} /><path fill="url(#sl-ht)" d={tear(tip, 0)} />
      </svg>
      <span className="kn"><svg className="ck" viewBox="-100 -100 200 200"><Crack /></svg><Dagger halo={11} /></span>
    </div>
  );
};

/** 歇着的时候刀平放在桌上，刀尖朝右 */
export const FlatKnife = () => (
  <svg className="fk" viewBox="0 0 340 112" overflow="visible" aria-hidden>
    <g transform="translate(170 56) rotate(-90)"><Dagger x={-51} y={-170} width={102} height={340} halo={11} /></g>
  </svg>
);

// ── 通过那一屏的主角 ────────────────────────────────────────────────

/** 节目提前收了：测试卡 */
const Card = () => (
  <g className="tc">
    {[0, 1, 2, 3, 4, 5].map((i) => <path key={i} data-i={i} d={`M${20 + i * 48} 20h48.500v178h-48.500Z`} />)}
    <path data-i="6" d="M20 198H306V280H20Z" /><path data-i="7" d="M68 198h96v82H68Z" /><path data-i="2" d="M212 198h48v82h-48Z" />
  </g>
);
export const PassHero = ({ skin, passed, f }: { skin: Skin; passed: boolean; f: number }) => skin === 'p4' ? (
  <div className="ph-tv" data-off={!passed || undefined}><Telly specs={passed} ears={passed ? [-34, 32] : [-82, 74]} lit={passed ? undefined : <Card />} width="100%" height="100%" preserveAspectRatio="xMidYMax meet" /></div>
) : skin === 'p5' ? (
  <svg className="ph-star" viewBox={passed ? '-8 -62 330 384' : '-5 45 310 290'} preserveAspectRatio="xMidYMid meet" overflow="visible" aria-hidden data-off={!passed || undefined}>
    <g className="s"><polygon className="a" points={starPts(150, 200, 138, -84)} /><polygon className="b" points={starPts(150, 200, 115, -84)} /><polygon className="c" points={starPts(150, 200, 90, -84)} /></g>
    {passed && <g transform="translate(150 200)"><g className="ck"><g transform="scale(.46)"><Crack /></g></g><g transform="rotate(27)"><g className="kn"><Dagger x={-43.5} y={-286} width={87} height={290} halo={12} /></g></g></g>}
  </svg>
) : (
  <div className="trs-moon">
    <BigMoon f={f} tilt={-10} align="xMidYMax">
      {skin === 'p3' && passed && <g className="ph-fly" data-flap><g transform="translate(0 -14) rotate(-9)"><Butterfly halo={7} open={[0.78, 1]} x={-74} y={-65} width={148} height={130} /></g></g>}
    </BigMoon>
  </div>
);
