/**
 * 年终总结十二页的字（第 38 批 bb）。这里只管把字摆上去：动作在 scenes.ts，位置和样子在 stage.css，句子在 words.ts。
 *
 * 三个世界共用一套结构，差别只有三处：红的标题是剪报拼字、第一句是斜纸条；黄的有几页把字收进底下那块板子里；
 * 时间那页红的是四块翻字牌。名字、头像、属性名都是客人自己的，长了就自动收小，不撑破版面。
 */
import type { CSSProperties, ReactNode } from 'react';
import { copyText } from '@/i18n/core';
import type { YearModel } from './art/model';
import { GROW_X, growTip } from './art/figures';
import { type View, W, clamp, ems } from './art/kit';
import { Seal } from './Seal';
import { growPlace } from './scenes';
import { type PageKey, type World, type YearWords, clauses } from './words';
import type { WriterFace } from './writer';
import { copyFill } from '@/i18n/source';

// ── 对外 ──────────────────────────────────────────────────────────────────

export type RecapLetterState =
  /** queued：写信的人手上还有一份别的总结，写完才轮到这封 */
  | { kind: 'writing'; phase: 'queued' | 'preparing' | 'thinking' | 'streaming'; progress?: number; chars?: number }
  | { kind: 'ready' }
  /** 信没写成：可以再写一次，开场的数字也可以先单独存下来（saved = 已经存了） */
  | { kind: 'error'; message?: string; saved?: boolean }
  /** 这一份没有信（没配 AI 服务，只看开场）：末页换成收尾，可以把开场存进归档 */
  | { kind: 'none'; saved: boolean };

export interface PageCtx {
  world: World;
  words: YearWords;
  M: YearModel;
  V: View;
  user?: string;
  writer: WriterFace;
  /** 记录 id → 照片（只在本机有） */
  photos: ReadonlyMap<string, string>;
  /** 快进时掠过去的短句 */
  stream: ReadonlyArray<{ date: string; text: string }>;
  card: string | null;
  letter: RecapLetterState;
  /** 封面最底下那行小字：声音开着没有；放着自己的歌、或者整个软件静音的时候只写长度 */
  sound: { can: boolean; on: boolean; toggle: () => void };
  /** 正在拆信（播拆信封的那一下） */
  opening: boolean;
  next: () => void;
  /** 拆开写好的；还没写完的时候是去看它边写 */
  openLetter: () => void;
  retry?: () => void;
  poster: () => void;
  save?: () => void;
  close: () => void;
  /** 没有信的那种，信封的位置放这一年的那张图 */
  mini: ReactNode;
}

// ── 小零件 ────────────────────────────────────────────────────────────────

/** 一行放得下就用 max，放不下就收到刚好；再小就不好认了，到 min 为止 */
const fit = (s: string, max: number, room: number, min: number): number => clamp(Math.floor((room / Math.max(1, ems(s))) * 2) / 2, min, max);
const fitted = (s: string, max: number, room: number, min: number): CSSProperties | undefined => { const px = fit(s, max, room, min); return px < max ? { fontSize: px } : undefined; };

/** 按小句断行：标点后面才换行 */
const Cl = ({ s }: { s: string }) => <>{clauses(s).map((x, i) => <span key={i} className="cl">{x}</span>)}</>;
/** 拆成一个个字，好一个一个写出来（读屏念整句） */
const Typed = ({ s }: { s: string }) => (
  <p aria-label={s}>{clauses(s).map((x, i) => <span key={i} className="cl" aria-hidden>{[...x].map((c, j) => <span key={j} className="ch">{c === ' ' ? '\u00a0' : c}</span>)}</span>)}</p>
);
const TILT = [-5, 3, -2, 5, -4, 2];
const Tag = ({ s, world }: { s: string; world: World }) => (world === 'red'
  ? <div role="heading" aria-level={2} className="tag" aria-label={s}>{[...s].map((c, i) => <b key={i} aria-hidden className={`t${(i * 2 + s.length) % 5}`} style={{ transform: `rotate(${TILT[i % 6]}deg)` }}>{c}</b>)}</div>
  : <div role="heading" aria-level={2} className="tag"><span>{s}</span></div>);
const LEAD: Record<World, readonly [number, number]> = { sea: [25, 344], tv: [25, 344], red: [23, 322] };
const Lead = ({ lines, world, max }: { lines: readonly string[]; world: World; max?: number }) => {
  const [m, room] = LEAD[world], px = Math.min(...lines.map(x => fit(x, max ?? m, room, 18)));
  return <p className="lead" style={px < (max ?? m) ? { fontSize: px } : undefined}>{lines.map((x, i) => <span key={i}>{world === 'red' ? <u>{x}</u> : x}</span>)}</p>;
};
const Num = ({ n, unit }: { n: string; unit?: string }) => <div className={`num${n.length >= 6 ? ' n6' : n.length === 5 ? ' n5' : n.length === 4 ? ' n4' : ''}`}><b>{n}</b>{unit && <i>{unit}</i>}</div>;
/** 「一共记下 *746* 条」：星号里的那个数放大 */
const Emph = ({ s }: { s: string }) => <>{s.split('*').map((x, i) => (i % 2 ? <em key={i}>{x}</em> : x))}</>;

const Svg = ({ d, children }: { d?: string; children?: ReactNode }) => <svg viewBox="0 0 24 24" aria-hidden>{d ? <path d={d} /> : children}</svg>;
const SKY_ICON = {
  sun: <Svg><circle cx="12" cy="12" r="4.4" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" /></Svg>,
  rain: <Svg><path d="M7 14.5a4.2 4.2 0 0 1-.3-8.4A5.6 5.6 0 0 1 17.4 7.6a3.5 3.5 0 0 1-.4 6.9H7Z" /><path d="M8.5 17.5 7.3 21M12.6 17.5 11.4 21M16.7 17.5 15.5 21" /></Svg>,
  snow: <Svg d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8M9.6 4.2 12 6.6l2.4-2.4M9.6 19.8l2.4-2.4 2.4 2.4" />,
};
const WISH = { sea: 'M12 1.5 14 10l8.5 2-8.5 2-2 8.5L10 14l-8.5-2L10 10Z', tv: 'M12 1.5 14 10l8.5 2-8.5 2-2 8.5L10 14l-8.5-2L10 10Z', red: 'M12 2.5 14.6 8l6 .7-4.4 4.1 1.2 5.9L12 15.8 6.6 18.7l1.2-5.9L3.4 8.7l6-.7L12 2.5Z' };
export const SpeakerIcon = ({ on }: { on: boolean }) => <Svg d={on ? 'M4 10v4h4l5 4V6L8 10H4M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11' : 'M4 10v4h4l5 4V6L8 10H4M17 9.5l5 5M22 9.5l-5 5'} />;

// ── 每一页 ────────────────────────────────────────────────────────────────

function Cover({ world, words, sound, next }: PageCtx) {
  const w = words.cover, len = w.length;
  const tiny = !sound.can ? len : world === 'sea' ? (sound.on ? `配着海浪声 · ${len}` : `不出声 · ${len}`) : `${len} · ${sound.on ? '有声音' : '不出声'}`;
  return (
    <>
      <Tag s={w.tag} world={world} />
      <Lead lines={w.lead} world={world} max={world === 'sea' ? 32 : world === 'tv' ? 31 : 27} />
      <p className="below">{w.below.map((x, i) => <span key={i}>{x}</span>)}</p>
      <button type="button" className="go" data-testid="recap-start" onClick={next}><b>{w.go}</b></button>
      {sound.can
        ? <button type="button" className="tiny" onClick={sound.toggle} aria-pressed={sound.on} aria-label={sound.on ? '声音开着，点一下关掉' : '声音关着，点一下打开'}><SpeakerIcon on={sound.on} />{tiny}</button>
        : <p className="tiny">{tiny}</p>}
    </>
  );
}

function Days({ world, words: { days: w } }: PageCtx) {
  return (
    <>
      <Tag s={copyText('来过的日子')} world={world} />
      <Lead lines={w.lead} world={world} />
      <Num n={String(w.num)} unit="天" />
      <div className="txt"><p className="s1">{w.s1.includes('*') ? <Emph s={w.s1} /> : <Cl s={w.s1} />}</p><p className="s2"><Cl s={w.s2} /></p><p className="key"><Cl s={w.key} /></p></div>
    </>
  );
}

function Streak({ world, words: { streak: w } }: PageCtx) {
  return (
    <>
      <Tag s={w.tag} world={world} />
      <Lead lines={w.lead} world={world} />
      <Num n={String(w.num)} unit={w.unit} />
      <div className={`txt${w.thread ? '' : ' up'}`}>{w.s1 && <p className="s1"><Cl s={w.s1} /></p>}{w.s2 && <p className="s2"><Cl s={w.s2} /></p>}</div>
    </>
  );
}

function Night({ world, words: { night: w } }: PageCtx) {
  return (
    <>
      <Tag s={copyText('最晚的一夜')} world={world} />
      <Lead lines={w.lead} world={world} />
      {world === 'red'
        ? <div className="num dg" aria-label={w.clock}>{[...w.clock].map((x, i) => (x === ':' ? <u key={i} aria-hidden><i /><i /></u> : <b key={i} className={`g${i}`} aria-hidden>{x}</b>))}</div>
        : <Num n={w.clock} />}
      <p className="s0">{w.when}</p>
      <div className="txt">
        {w.quote && <div className={`quote${ems(w.quote) > 36 ? ' lg' : ''}`}><Typed s={w.quote} /></div>}
        <p className="s2"><Cl s={w.s2} /></p>
      </div>
    </>
  );
}

function Growth({ world, words: { growth: w }, M, V }: PageCtx) {
  const { gy: cy, gk: k, extra } = growPlace(world, V);
  const labs = M.attrs.map((a, i) => {
    const [x, y] = growTip(M, i, extra, world);
    // 名字是客人自己起的：离得太近往外推一点，太靠边往里收一点
    const d = Math.hypot(x, y) || 1, q = Math.max(1, 64 / d);
    return <div key={i} className="lab" style={{ left: clamp(GROW_X + x * q * k, 44, W - 44), top: cy + y * q * k }}><span>{a.name}</span><b>{a.v}</b></div>;
  });
  const txt = <div className="txt">{w.s1 && <p className="s1"><Cl s={w.s1} /></p>}{w.s2 && <p className="s2"><Cl s={w.s2} /></p>}</div>;
  const num = <Num n={`+${w.num}`} unit="点" />;
  return (
    <>
      <Tag s={copyText('长出来的年轮')} world={world} />
      <Lead lines={w.lead} world={world} />
      {labs}
      {w.note && <p className="mon"><b>{M.rings ? M.lastRing : 12}</b> 月<span>{w.note}</span></p>}
      {world === 'tv' ? <div className="pan">{num}{txt}</div> : <>{num}{txt}</>}
    </>
  );
}

function Trial({ world, words: { trial: w } }: PageCtx) {
  return (
    <>
      <Tag s={copyText('试炼过的时间')} world={world} />
      <Lead lines={[copyText('坐下来专心做一件事，'), copyText('加起来有这么久。')]} world={world} />
      <Num n={String(w.num)} unit={w.unit} />
      <div className="txt">{w.s1 && <p className="s1"><Cl s={w.s1} /></p>}{w.s2 && <p className="s2"><Cl s={w.s2} /></p>}</div>
      <div className="facts">{w.facts.map((f, i) => <p key={i}><b style={fitted(f.big, 17, 82, 12)}>{f.big}</b><span>{f.small}</span></p>)}</div>
    </>
  );
}

function High({ world, words: { high: w }, photos }: PageCtx) {
  return (
    <>
      <Tag s={w.tag} world={world} />
      <Lead lines={[w.lead]} world={world} />
      <div className={`his n${w.rows.length}`}>
        {w.rows.map((x, i) => {
          const src = x.id ? photos.get(x.id) : undefined;
          return (
            <div key={i} className={`hi h${i}${i % 2 ? ' odd' : ''}${src ? '' : ' np'}${ems(x.text) > 26 ? ' lg' : ''}`}>
              {src && <div className="ph"><i style={{ backgroundImage: `url("${src}")` }} />{world === 'tv' && <u />}</div>}
              {world === 'red' && <div className="dt" aria-label={x.long}>{[...x.short].map((c, j) => <b key={j} aria-hidden className={`t${(j + i) % 5}`}>{c}</b>)}</div>}
              <div className="tx">{world !== 'red' && <b>{x.short}</b>}<p><Cl s={x.text} /></p></div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function Wait({ world, words: { wait: w } }: PageCtx) {
  const long = (s: string) => (ems(s) > 12 ? 'l2' : ems(s) > 9 ? 'l1' : undefined);
  const next = w.next;
  const line = next && copyFill(w.reached.length || w.wishes.length ? '前面还有一件：「{0}」，{1}。' : '「{0}」，{1}。', next.title, next.when);
  const wishes = (w.wishTitle || w.wishes.length > 0 || (world === 'tv' && next)) && (
    <div className={`wish${w.wishes.length ? '' : ' bare'}`}>
      {w.wishTitle && <p className="wt">{w.wishTitle}</p>}
      {w.wishes.map((x, i) => <p key={i} className="wi" style={fitted(x, world === 'sea' ? 19 : world === 'tv' ? 26 : 23, 292, 15)}><Svg d={WISH[world]} />{x}</p>)}
      {world === 'tv' && next && <div className="nx"><span>{w.reached.length || w.wishes.length ? '前面还有一件' : '正数着日子'}</span><b style={fitted(next.title, 27, 180, 16)}>{next.title}</b><em>{next.when}</em></div>}
    </div>
  );
  return (
    <>
      <Tag s={copyText('等到的日子')} world={world} />
      <Lead lines={w.lead} world={world} />
      {w.reached.length > 0 && <ul className="wl">{w.reached.map((x, i) => <li key={i}><b className={long(x.title)}>{x.title}</b><span>{x.when}</span><em>{x.how}</em></li>)}</ul>}
      {world === 'tv' ? wishes : <div className="txt">{wishes}{line && <p className="s2"><Cl s={line} /></p>}</div>}
    </>
  );
}

function Weather({ world, words: { weather: w } }: PageCtx) {
  return (
    <>
      <Tag s={w.tag} world={world} />
      <Lead lines={w.lead} world={world} />
      <Num n={String(w.num)} unit="条" />
      <p className="s1">{w.s1}</p>
      <div className="sky">{world === 'tv' && <p className="wh">这一年的天气</p>}{w.sky.map(x => <p key={x.kind} className={x.kind === w.focus ? 'on' : undefined}>{SKY_ICON[x.kind]}<b>{x.n}</b><span>{x.label}</span></p>)}</div>
    </>
  );
}

function Memory({ world, words: { memory: w }, stream }: PageCtx) {
  const one = !w.last;
  const big = (s: string) => (ems(s) > 40 ? 'lg' : undefined);
  const gap = one ? <p>{w.tail}</p>
    : world === 'tv' ? <p>中间隔着 {w.days > 0 && <><b>{w.days}</b> 天、</>}<b>{w.records}</b> {w.hand ? '条手写的话' : '条'}</p>
      : world === 'red' ? <>{w.days > 0 && <p><b>{w.days}</b> 天</p>}<p><b>{w.records}</b> {w.tail}</p></>
        : <p>{w.days > 0 && <><b>{w.days}</b> 天<br /></>}<b>{w.records}</b> {w.tail}</p>;
  return (
    <>
      <Tag s={copyText('第一条和最近一条')} world={world} />
      {world === 'tv' && <p className="osd" aria-hidden><svg viewBox="0 0 12 14" width=".8em" height=".9em" fill="currentColor"><path d="M0 0l12 7-12 7Z" /></svg> 播放</p>}
      <div className={`ends${one ? ' one' : ''}`}>
        <div className="e1"><b>{w.first.when}</b><p className={big(w.first.text)}><Cl s={w.first.text} /></p></div>
        {world === 'red' && !one && <svg className="rope" viewBox="0 0 350 330" preserveAspectRatio="none" aria-hidden><path d="M40 4C70 120 280 130 300 326" pathLength="1" /></svg>}
        <div className="gap">{world === 'sea' && !one && <i />}{gap}</div>
        {w.last && <div className="e2"><b>{w.last.when}</b><p className={big(w.last.text)}><Cl s={w.last.text} /></p></div>}
      </div>
      {!one && stream.length > 0 && <>
        <p className="run" aria-hidden />
        <div className="flow" aria-hidden>{stream.map((x, i) => <p key={i} className={`fl f${i % 3}`}><b>{Number(x.date.slice(5, 7))}/{Number(x.date.slice(8, 10))}</b><span>{x.text}</span></p>)}</div>
      </>}
    </>
  );
}

function Arcana({ world, words: { arcana: w }, card }: PageCtx) {
  return (
    <>
      <Tag s={copyText('这一年的牌')} world={world} />
      <Lead lines={w.lead} world={world} />
      <div className="cdw"><div className="cd"><div className="fa">{card ? <img src={card} alt={w.name} draggable={false} /> : <b>{w.name}</b>}</div><div className="bk"><i /></div></div></div>
      <div className="txt"><div className="nm"><i>{w.roman}</i><b>{w.name}</b></div><p className="s1"><Cl s={w.why} /></p>{w.s2 && <p className="s2"><Cl s={w.s2} /></p>}</div>
    </>
  );
}

function Letter(ctx: PageCtx) {
  const { world, words, user, writer, letter, opening, openLetter, retry, poster, save, close, mini } = ctx;
  const none = letter.kind === 'none', ready = letter.kind === 'ready', bad = letter.kind === 'error', saved = (none || letter.kind === 'error') && !!letter.saved;
  const lead = [copyText('天亮了。'), none ? copyText(saved ? '这一年，已经收进归档了。' : '这一年的样子，可以先存下来。')
    : letter.kind === 'writing' ? copyFill('{0}还在写信。', writer.name)
      : letter.kind === 'error' ? copyText('信还没写成。') : copyFill('{0}有话想跟你说。', writer.name)];
  const say = letter.kind === 'writing'
    ? { queued: '手上还有一份总结没写完，写完就写这封。', preparing: '正在把这一年从头看一遍…', thinking: '还在想这封信怎么开头…', streaming: `正在落笔，已经写了 ${letter.chars ?? 0} 字…` }[letter.phase]
    : letter.kind === 'error' ? (saved ? '开场已经存进归档' : letter.message ? `没写成：${letter.message.split('。')[0]}` : '写到一半停了。这一年的数字都还在，可以让它再写一次。')
      : none ? (saved ? '在「成长总结 → 归档」里随时可以重温。' : '这一份没有信：配好 AI 服务以后，可以再让一位角色给这一年写一封。') : '';
  const go = ready ? { t: copyText('拆开'), f: openLetter, id: 'recap-open' }
    : letter.kind === 'writing' ? (letter.phase === 'streaming' ? { t: copyText('先去看它边写'), f: openLetter, id: 'recap-watch', soft: true } : { t: copyText('写好了叫我'), f: close, id: 'recap-call', soft: true })
      : bad && retry ? { t: copyText('再写一次'), f: retry, id: 'recap-retry' }
        : !saved && save ? { t: copyText(none ? '把开场存进归档' : '先把开场存下来'), f: save, id: 'recap-save' } : { t: copyText('收起'), f: close, id: 'recap-close' };
  const bar = letter.kind === 'writing' && (typeof letter.progress === 'number'
    ? <i className="pr"><i style={{ transform: `scaleX(${clamp(letter.progress)})` }} /></i> : <i className="pr go2"><i /></i>);
  return (
    <>
      <Tag s={none ? copyText('就到这里') : words.letter.tag} world={world} />
      <Lead lines={lead} world={world} max={27} />
      {none ? <div className="mini env">{mini}</div> : (
        <div className={`env${ready ? ' shut' : ''}${opening ? ' opening' : ''}`} aria-hidden>
          <div className="back" />
          <div className="paper"><p>{user ? `${user}：` : copyText('你好：')}</p><i /><i /><i className="sh" /></div>
          <div className="front" /><div className="flap" />
          <div className="sealw"><div className={`seal${world === 'red' ? ' sq' : ''}`}><Seal who={writer} /></div></div>
        </div>
      )}
      {(say || bar) && <div className={`say${none ? ' none' : ''}`} role="status"><p>{say}</p>{bar}</div>}
      <button type="button" className={`go${go.soft ? ' soft' : ''}${go.t.length > 4 ? ' long' : ''}`} data-testid={go.id} onClick={go.f} disabled={opening}><b>{go.t}</b></button>
      <p className="two">
        {go.id === 'recap-retry' && !saved && save && <button type="button" onClick={save} data-testid="recap-save">先存开场</button>}
        <button type="button" onClick={poster} data-testid="recap-poster">存成一张图</button>
        {go.f !== close && <button type="button" onClick={close} data-testid="recap-fold">{none ? '先不存，收起' : '收起'}</button>}
      </p>
    </>
  );
}

export const PAGE_VIEW: Record<PageKey, (c: PageCtx) => JSX.Element> = {
  cover: Cover, days: Days, streak: Streak, night: Night, growth: Growth, trial: Trial, high: High, wait: Wait, weather: Weather, memory: Memory, arcana: Arcana, letter: Letter,
};
