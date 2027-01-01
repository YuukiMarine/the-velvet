/**
 * 属性升级：三作都有自己的一屏「社交属性涨了」，这里各照各的。五项属性那幅画和统计页是同一张（components/status/Social*）。
 *   蓝  P3R「RANK UP!! SOCIAL STATUS」：石板灰从右边切进来，左上和右上各露一角压暗的页面，青色大字往上冲，感叹号炸成两道斜楔；涨的那个圆撑大一圈，字变黄
 *   黄  P4R「SOCIAL STATUS」：暗教室里升起柠檬黄大圆盘，金色音符飞到那一项的角上，徽章放大；右下黑圈白字的 OK
 *   红  P5R 的社交属性：黑色斜带横过页面，大灰星上金星的一个角亮白了长出去；左上剪报贴纸，右下白底黑字的 Next
 * 满级以后涨的是精通星，那一屏还是人格升级（LevelP3 / LevelP4 / LevelP5）。
 */
import { t } from '@/i18n/core';
import { SocialP3 } from '@/components/status/SocialP3';
import { SocialP4 } from '@/components/status/SocialP4';
import { SocialP5 } from '@/components/status/SocialP5';
import type { SceneProps } from './Cheer';
import { fitPx, wordEm } from './fit';
import './ranks.css';

/** 画板比屏幕窄多少（平板、横屏）：两道斜切要跟着屏幕边走，不然右边露一大块 */
const spare = () => Math.max(0, (window.innerWidth / Math.min(window.innerWidth / 390, window.innerHeight / 700, 1.35) - 390) / 2);
const Hint = () => <p className="su-hint">点任意处继续</p>;

export const StatUpP3 = ({ heading, from = 1, was, next, stats = [], lines }: SceneProps) => {
  const all = t('cheer.level.p3'), word = all.replace(/[!！]+$/, ''), bang = all !== word, em = wordEm(word), size = Math.min(66, (bang ? 292 : 340) / em), long = em * size;
  const [ex, ey] = [16 + long * 0.9816, 204 - long * 0.1908], sub = t('stat.five.word'), side = spare(), up = stats.find((s) => s.up)?.id;
  return (
    <div className="su su3">
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <path className="su3-band ch-clip" d="M-62-280-1561 1709V1800H400V-280Z" fill="var(--su3-floor)" opacity=".5" transform={`translate(${-side * 0.4} 0)`} />
        <g className="su3-floor ch-clip"><path d={`M334-33-1500 1709V1800H${1200 + side}L${350 + side}-0V-33Z`} fill="var(--su3-floor)" /></g>
      </svg>
      <div className="su3-fig"><SocialP3 five={stats} up={up} from={from} was={was} /></div>
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844"><g className="su-top">
        <g className="su3-word"><text transform="translate(16 204) rotate(-11)" textLength={long.toFixed(1)} lengthAdjust="spacingAndGlyphs" fontSize={size.toFixed(1)}>{word}</text></g>
        {bang && <g transform={`translate(${ex.toFixed(1)} ${ey.toFixed(1)})`}><g className="su3-bang"><path d="M-1-9 6-11 42-66 13-57ZM11-5 16-7 64-49 31-45ZM-7-5 0-8 3 0-4 3ZM5-2 12-4 15 4 8 6Z" /></g></g>}
        <g className="su3-sub"><g transform="translate(330 176) rotate(-11)"><text textAnchor="end" fontSize={Math.min(26, 250 / wordEm(sub)).toFixed(1)}>{sub}</text><text className="su3-cap" textAnchor="end" x="-3" y="19" fontSize="13">{heading}</text></g></g>
      </g></svg>
      <div className="su3-info">
        {next ? <p className="su3-next"><small>{t('cheer.next')}</small><b>{next}</b></p> : null}
        <p className="su3-say">{lines?.[0]}</p>
      </div>
      <div className="su3-key"><svg aria-hidden viewBox="0 0 84 44"><path d="M4 9 10 4 22 16 33 4 39 9 28 21 40 34 34 39 22 27 11 40 5 35 16 21Z" fill="var(--su3-off)" /><text x="80" y="35" textAnchor="end" fontSize={fitPx(t('cheer.ok.p3'), 58, 40, 0.7)}>{t('cheer.ok.p3')}</text></svg><Hint /></div>
    </div>
  );
};

export const StatUpP4 = ({ heading, from = 1, was, next, stats = [], lines }: SceneProps) => {
  const ok = t('cheer.ok.p4');
  return (
    <div className="su su4">
      <div className="su4-fig"><SocialP4 five={stats} up={stats.find((s) => s.up)?.id} from={from} was={was} /></div>
      <div className="su4-say"><b style={{ fontSize: fitPx(heading, 150, 25) }}>{heading}</b>{next ? <p>离下一级还差 <b>{next}</b> 点</p> : <p>{lines?.[0]}</p>}</div>
      <div className="su4-key">
        <svg aria-hidden viewBox="0 0 118 62"><g transform="rotate(-7 30 40)"><g stroke="var(--su4-rim)" strokeWidth="11" strokeLinejoin="round" fill="var(--su4-rim)"><circle cx="28" cy="36" r="16" /><text x="50" y="52" fontSize={fitPx(ok, 62, 46, 0.7)}>{ok}</text></g><circle cx="28" cy="36" r="16.500" fill="#ffffff" /><circle cx="28" cy="36" r="13" fill="var(--su4-key)" /><circle cx="28" cy="36" r="5" fill="#ffffff" /><text x="50" y="52" fontSize={fitPx(ok, 62, 46, 0.7)} fill="#ffffff">{ok}</text></g></svg>
        <Hint />
      </div>
    </div>
  );
};

/** P5 的剪报贴纸：一个字母一块黑纸，歪着叠成一条，外面描一圈黄、再描一圈黑 */
const Sticker = ({ text, max }: { text: string; max: number }) => {
  const wide = (c: string) => (c.codePointAt(0)! > 0x2e7f ? 1 : /[MW]/.test(c) ? 0.98 : /[I1!.,']/.test(c) ? 0.34 : c === ' ' ? 0.24 : 0.66), size = Math.min(58, max / Array.from(text).reduce((n, c) => n + wide(c) + 0.1, 0));
  let x = 0;
  const cells = Array.from(text).map((c, i) => { const w = (wide(c) + 0.1) * size, cell = { c, x, w, dy: [-3, 3, -1.500, 2.500, 0][i % 5], r: [-3, 2.500, -1.500, 3.500][i % 4], pale: i % 3 === 1 }; x += w; return cell; }).filter((q) => q.c !== ' ');
  const sheet = (grow: number, fill: string) => cells.map((q) => <rect key={q.x} x={q.x - 5 - grow} y={-size * 0.86 - 6 - grow + q.dy} width={q.w + 10 + grow * 2} height={size * 0.98 + 10 + grow * 2} fill={fill} transform={`rotate(${q.r} ${q.x + q.w / 2} ${-size * 0.4})`} />);
  return (
    <>
      {sheet(6.500, '#000000')}{sheet(3.500, 'var(--su5-hot)')}{sheet(0, '#000000')}
      {cells.map((q) => <text key={q.x} x={q.x + size * 0.05} y={q.dy} textLength={(q.w - size * 0.1).toFixed(1)} lengthAdjust="spacingAndGlyphs" fontSize={size.toFixed(1)} fill={q.pale ? 'var(--su5-pale)' : 'var(--su5-hot)'} transform={`rotate(${q.r} ${q.x + q.w / 2} ${-size * 0.4})`}>{q.c}</text>)}
    </>
  );
};

export const StatUpP5 = ({ shout, heading, from = 1, was, next, stats = [], lines }: SceneProps) => {
  // 宽屏上斜带跟着拓宽一半：两个角各露一大块压暗的页面，不留碎边
  const ok = t('cheer.ok.p5'), side = spare() * 0.55, key = { x: 40, y: 34, fontSize: fitPx(ok, 80, 34, 0.62) };
  return (
    <div className="su su5">
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844"><path className="su5-band ch-clip" d={`M${660 - side}-900 ${-949 - side} 1800H${-62 + side}L${1201 + side}-900Z`} fill="#000000" /></svg>
      <div className="su5-fig"><SocialP5 five={stats} up={stats.find((s) => s.up)?.id} from={from} was={was} /></div>
      <svg aria-hidden className="ch-art su-top" viewBox="0 0 390 844"><g transform="translate(20 166) rotate(-10)"><g className="su5-word"><Sticker text={shout} max={262} /></g></g></svg>
      <p className="su5-head" style={{ fontSize: fitPx(heading, 170, 19) }}>{heading}</p>
      <div className="su5-info">{next ? <p>离下一级还差 <b>{next}</b> 点</p> : null}<p>{lines?.[0]}</p></div>
      <div className="su5-key">
        <svg aria-hidden viewBox="0 0 122 48"><g transform="rotate(-3 40 30)"><g stroke="#000000" strokeWidth="13" strokeLinejoin="round"><circle cx="22" cy="24" r="12" /><text {...key}>{ok}</text></g><g stroke="#ffffff" strokeWidth="7.500" strokeLinejoin="round"><circle cx="22" cy="24" r="12" /><text {...key}>{ok}</text></g><circle cx="22" cy="24" r="12" fill="#000000" /><circle cx="22" cy="24" r="4.500" fill="#ffffff" /><text {...key}>{ok}</text></g></svg>
        <Hint />
      </div>
    </div>
  );
};
