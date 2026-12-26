/**
 * 蓝频道标题画面 —— P3R 的标题画面排成 9:16。
 *
 * 对着原作来的：开学那天的教室，一排大窗、蓝天和走得很慢的云、窗角一棵樱花，阳光斜着落在桌面和地砖上；
 * 最前面那张桌子上放着唯一的一点红。原作放的是召唤器和红袖章；这里是一份刚摊开的契约书，压着红飘带，玻璃蝶停在上面。
 * 标志右上：白的大字，下面一行前半截垫一块青（原作 RELOAD 的画法）。菜单右下：正体的厚黑字一行挤一行、靠右对齐，
 * 选中的那行一条纯蓝从字前面一直拉到屏幕边，字头几个字母翻成空心的，一个一个再填回去。
 * 夜里（影时间）窗外换成一轮大月亮，这是原作通关后的那张标题画面。
 * 原作只有静态图，入场是照它的转场推的：一片白退下去 → 标志一行行推出来 → 菜单从右边滑进来 → 蓝条最后铺开。
 */
import { useMemo, type CSSProperties } from 'react';
import { fitPx } from '@/components/cheer/fit';
import { FlyHero } from '@/components/hero/Hero';
import { CLOUD, CLOUD_SOFT, TREE } from './outside';
import { camOf, flat, HERO, roomOf, solid, spot, type Face } from './room';
import type { TitleProps } from './types';
import { useStage } from './useStage';
import './title-p3.css';

/** 月海：几块不规则的暗斑 */
const MARIA = 'M-18-70C10-82 44-66 40-44 36-24 8-30-8-22-26-14-44-24-42-42-41-56-30-65-18-70ZM30-10C48-20 74-10 76 10 78 32 58 44 40 38 24 32 14 4 30-10ZM-60-2C-46-10-28 0-24 14-20 32-36 44-52 38-70 30-76 8-60-2ZM-14 46C0 38 24 48 24 62 24 76 0 82-14 74-26 68-26 52-14 46ZM-72-34l10-8 8 10-10 8ZM56 56l12-4 2 10-12 4ZM-6 8l10-4 6 9-9 6Z';

const Faces = ({ list }: { list: Face[] }) => <>{list.map((f, i) => (f.d ? <path key={i} className={`t3-${f.tone}`} d={f.d} fillRule="evenodd" strokeWidth={f.w} /> : null))}</>;
/** 契约书：桌面上一张歪着放的纸，左上右下四个角（桌面坐标），上面几行字 */
const turn = (x: number, z: number, deg = -20): [number, number] => { const a = (deg * Math.PI) / 180; return [HERO[0] + 0.03 + x * Math.cos(a) - z * Math.sin(a), HERO[1] + 0.05 + x * Math.sin(a) + z * Math.cos(a)]; };
const bar = (x0: number, x1: number, z: number, t: number) => [turn(x0, z), turn(x1, z), turn(x1, z + t), turn(x0, z + t)];

/** THE VELVET → 前半截垫青的 THE，后半截白的 VELVET；只有一个词就从中间切开 */
export const splitLatin = (latin: string): [string, string] => {
  const m = /^(.*\S)\s+(\S+)$/.exec(latin.trim());
  if (m) return [m[1], m[2]];
  const c = Array.from(latin.trim()), k = Math.floor(c.length / 2);
  return [c.slice(0, k).join(''), c.slice(k).join('')];
};

export const TitleP3 = ({ entries, at, title, latin, hello, lead, live }: TitleProps) => {
  const { w, h, u } = useStage();
  const { room, desk, tree } = useMemo(() => {
    const c = camOf(w, h), edge = HERO[0] + 0.41;
    return {
      room: roomOf(c),
      tree: spot(c, -1.4, 3.1, 0.9),
      desk: {
        paper: flat(c, [turn(-0.17, -0.23), turn(0.17, -0.23), turn(0.17, 0.23), turn(-0.17, 0.23)], 0.722),
        lines: flat(c, bar(-0.08, 0.08, 0.15, 0.022), 0.723) + [0.09, 0.05, 0.01, -0.03, -0.07].map((z, i) => flat(c, bar(-0.13, i === 4 ? 0.02 : 0.13, z, 0.009), 0.723)).join('') + flat(c, bar(-0.02, 0.13, -0.16, 0.006), 0.723),
        // 红飘带：从纸上横过去，搭在桌沿上垂下来，末尾剪成燕尾
        sash: flat(c, [[HERO[0] - 0.13, 1.03], [edge, 1.0], [edge, 1.12], [HERO[0] - 0.09, 1.14]], 0.726),
        tail: solid(c, [[edge, 0.726, 1.0], [edge + 0.012, 0.44, 0.985], [edge + 0.012, 0.49, 1.05], [edge + 0.012, 0.42, 1.115], [edge, 0.726, 1.12]]),
        fly: spot(c, HERO[0] - 0.01, HERO[1] + 0.02, 0.74),
      },
    };
  }, [w, h]);
  const [head, rest] = splitLatin(latin);

  return (
    <div className="ttl-root ttl3" data-still={live ? undefined : ''} style={{ '--u': `${u}px`, minHeight: h } as CSSProperties}>
      <div aria-hidden className="t3-out">
        <svg className="t3-cloud" viewBox="0 0 900 460" preserveAspectRatio="xMidYMid slice"><path className="t3-c1" d={CLOUD} fillRule="evenodd" /><path className="t3-c2" d={CLOUD_SOFT} fillRule="evenodd" /></svg>
        <svg className="t3-moon" viewBox="-100 -100 200 200"><circle r="96" className="t3-m1" /><path className="t3-m2" d={MARIA} /></svg>
      </div>
      <svg aria-hidden className="t3-room" viewBox={`0 0 ${w} ${h}`} fill="none">
        <g transform={`translate(${tree.x - tree.m * 0.7} ${tree.y - tree.m * 1.25}) scale(${tree.m / 126})`}>
          <path className="t3-wood" d={TREE.wood} strokeWidth="3.500" strokeLinejoin="round" /><path className="t3-deep" d={TREE.deep} /><path className="t3-mid" d={TREE.mid} /><path className="t3-lit" d={TREE.lit} />
        </g>
        <Faces list={room.shell} /><Faces list={room.floor} /><Faces list={room.desks} /><Faces list={room.hero} />
        <path className="t3-paper" d={desk.paper} /><path className="t3-ink" d={desk.lines} />
        <path className="t3-band" d={desk.sash} /><path className="t3-band2" d={desk.tail} />
      </svg>
      <i aria-hidden className="t3-shade" />
      <div aria-hidden className="t3-fly" style={{ left: desk.fly.x, top: desk.fly.y, width: desk.fly.m * 0.36 }}><FlyHero slot="hero.menu" pic="t3-pic" open={[0.72, 0.94]} halo={3} /></div>
      {live && <div aria-hidden className="t3-dust">{[[12, 40, 9], [26, 58, 12], [38, 34, 10], [49, 66, 14], [61, 48, 11], [72, 70, 13], [84, 54, 9]].map(([x, y, s], i) => <i key={i} style={{ left: `${x}%`, top: `${y}%`, animationDuration: `${s}s`, animationDelay: `${-i * 2.3}s` }} />)}</div>}

      <header className="t3-logo">
        <h1 style={{ '--fs': `calc(var(--u) * ${fitPx(title, 284, 57)})` } as CSSProperties}>{title}</h1>
        <p aria-hidden className="t3-ed" style={{ '--fs': `calc(var(--u) * ${fitPx(head + rest, 246, 45, 0.66)})` } as CSSProperties}><i><b>{head}</b></i><b>{rest}</b></p>
        <p className="t3-lead"><b>{hello}</b><span>{lead}</span></p>
      </header>
      <nav aria-label="开始" className="t3-menu" data-n={entries.length}>
        {entries.map((e, i) => (
          <button key={e.key} type="button" data-testid={e.testId} data-menu-key={e.key} data-on={i === at ? '' : undefined} aria-current={i === at || undefined} aria-label={e.name} onClick={e.onPress} style={{ '--i': i, '--fs': `calc(var(--u) * ${fitPx(e.word, 226, 44, 0.64)})` } as CSSProperties}>
            <b aria-hidden>{Array.from(e.word.toUpperCase()).map((c, k) => <i key={k} style={{ '--k': k } as CSSProperties}>{c === ' ' ? '\u00a0' : c}</i>)}</b>
            <span>{e.name}</span>
          </button>
        ))}
      </nav>
      <p className="t3-note" key={at}>{entries[at]?.note}</p>
      {live && <i aria-hidden className="t3-flash" />}
    </div>
  );
};
