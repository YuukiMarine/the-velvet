/**
 * Wallet —— 记账三个页签顶上的那块「钱牌」：记账 = 这一期还剩多少，账户 = 净资产，资产 = 总财富。
 *   蓝 —— P3R 警局商店右上角的收银牌：黑底白框、细体数字、下面一行黄字，背后歪着一张黄纸
 *   黄 —— P4R 的商店：左边菜单（黑条上柠檬色的店名、底下一排能按的），右边店门口的实景压着价钱牌，下面 INFO 和「所持数」（ShopP4）
 *   红 —— P5 模型枪店的价钱牌：黑块、店主的一句话、镂空数字压两道白线，旁边一颗黑爆星，后面是铁丝网
 *   自定义 —— 卡片、圆环、主色
 * 下面跟着用量（Meter / Split / DayBars）和几颗小按钮，都从 children 和 keys 进来。
 */
import type { CSSProperties, ReactNode } from 'react';
import { LkIcon, type LkIconName } from '@/components/ledger/ui/icons';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { fmtMoney } from '@/utils/ledgerFormat';
import type { DaySpend } from './useWallet';
import { VendScene, YenBrush } from './ShopP4';
import './wallet.css';

const FORM = { p3: 3, p4: 4, p5: 5, neutral: 0 } as const;
const v = (vars: Record<string, string | number>) => vars as CSSProperties;

/** 金额占几个字宽：数字一样宽，逗号和点只占一小条 */
const wide = (text: string, digit: number) => Array.from(text).reduce((n, c) => n + (c === ',' || c === '.' ? 0.28 : digit), 0);
/** 每个频道给数字留多宽、最大多大、一个数字几个字宽、货币符号是不是跟数字排在一起 */
const ROOM = { p3: [232, 47, 0.6, false], p4: [152, 35, 0.62, false], p5: [186, 58, 0.5, false], neutral: [196, 34, 0.62, true] } as const;

/** 爆星：长短不一的 n 个尖，形状固定 */
const burst = (n: number, R: number, r: number) => Array.from({ length: n * 2 }, (_, i) => {
  const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, wob = Math.sin(i * 5.1) * 0.06, k = i % 2 ? r * (1 + wob) : R * (1 + Math.sin(i * 2.3) * 0.07);
  return `${(Math.cos(a) * k).toFixed(1)},${(Math.sin(a) * k).toFixed(1)}`;
}).join(' ');
const BURST = burst(19, 62, 45);

export interface WalletLine { label: string; value?: number; hot?: boolean }
export interface WalletGauge { big: string; small: string; /** 0–1 */ ratio: number; hot?: boolean }
export interface WalletKey { icon: LkIconName; label: string; onTap: () => void; /** 给了就是开关 */ on?: boolean }

const RING = 2 * Math.PI * 78;

export function Wallet({ $, word, label, amount, turn, line, gauge, keys, children, testId }: {
  $: string;
  /** 黄频道店名后面那个橙色的大英文 */
  word: string;
  /** 这个数是什么：月余额 / 总余额 / 净资产… */
  label: ReactNode;
  amount: number;
  /** 点牌子能翻到另一个数：另一个数叫什么 */
  turn?: { label: ReactNode; aria: string; onTap: () => void };
  /** 第二行：今日还可花 / 欠的钱…；没有数就画一排空格子 */
  line: WalletLine;
  /** 圆环 / 爆星里写的（蓝频道没有圆环，用量条自己带百分比） */
  gauge: WalletGauge;
  keys: WalletKey[];
  children?: ReactNode;
  testId?: string;
}) {
  const channel = useUiChannel(), bold = useBoldness(), [room, max, digit, along] = ROOM[channel];
  // 负号跟着数字走；货币符号和数字排在一起的频道，负号写在符号前头（−¥120）
  const minus = amount < 0 ? '−' : '', whole = `${minus}${$}${fmtMoney(amount)}`, text = `${along ? '' : minus}${fmtMoney(amount)}`;
  const size = Math.min(max, room / wide(along ? whole : text, digit)), fill = Math.max(0, Math.min(1, gauge.ratio));
  const shop = channel === 'p4', full = /^\d+%$/.test(gauge.big) ? gauge.big.slice(0, -1) : '';
  const money = (
    <>
      <span className="wl-num" aria-hidden key={text} style={v({ '--n': size.toFixed(1) })} data-minus={amount < 0 || undefined}>
        <em>{along && minus}{shop && /[¥￥]/.test($) ? <YenBrush /> : $}</em>
        <span>{Array.from(text).map((c, i) => <s key={i} data-c={/\d/.test(c) ? undefined : c === '−' ? 'minus' : 'dot'} style={v({ '--i': i })}>{c}</s>)}</span>
      </span>
      <span className="sr-only" data-testid={testId}>{whole}</span>
      <span className="wl-line" data-hot={line.hot || undefined} data-none={line.value == null || undefined}><i>{line.label}</i><b>{line.value == null ? '' : `${shop ? '' : $}${fmtMoney(line.value)}`}</b></span>
    </>
  );
  const face = (
    <>
      <span className="wl-top"><b>{shop && <i aria-hidden className="wl4-shadow">{word}</i>}<em>{label}</em></b>{turn && <i><LkIcon name="swap" size={12} sw={2.6} />{turn.label}</i>}</span>
      {shop ? <span className="wl4-box">{money}</span> : money}
    </>
  );
  return (
    <section className={`wl-root wl-p${FORM[channel]}`} data-still={bold ? undefined : ''}>
      <span aria-hidden className="wl-ground" />
      <div className="wl-in">
        {channel === 'p3' && <span aria-hidden className="wl3-sheet" />}
        {shop && <><span aria-hidden className="wl4-panel"><span className="wl4-word">{word}</span></span><VendScene /></>}
        {turn ? <button type="button" className="wl-plate" onClick={turn.onTap} aria-label={turn.aria}>{face}</button> : <div className="wl-plate">{face}</div>}
        {shop && <div aria-hidden className="wl-gauge" data-hot={gauge.hot || undefined}><small>{gauge.small}</small><b>{full ? <><i>{'0'.repeat(Math.max(0, 3 - full.length))}</i>{full}<em>%</em></> : gauge.big}</b></div>}
        {(channel === 'p5' || channel === 'neutral') && (
          <div aria-hidden className="wl-gauge" data-hot={gauge.hot || undefined}>
            {channel === 'p5' ? <svg viewBox="-68 -68 136 136"><polygon points={BURST} className="wl5-star" /></svg> : (
              <svg viewBox="-96 -96 192 192">
                <circle r="93" className="wl-r0" /><circle r="78" className="wl-r1" />
                <circle r="78" className="wl-r2" transform="rotate(-90)" strokeDasharray={`${(fill * RING).toFixed(1)} ${RING.toFixed(1)}`} style={v({ '--ring': `${RING.toFixed(1)}px` })} />
                <circle r="64" className="wl-r3" />
              </svg>
            )}
            <span><b data-long={gauge.big.length > 3 || undefined}>{gauge.big}</b><small>{gauge.small}</small></span>
          </div>
        )}
        {children && <div className="wl-foot">{children}</div>}
        <div className="wl-keys">
          {keys.map((k, i) => (
            <button key={i} type="button" onClick={k.onTap} aria-pressed={k.on} data-long={k.label.length > 5 || undefined} style={v({ '--i': i })}>
              <LkIcon name={k.icon} size={17} sw={2.1} /><span>{k.label}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

/** 已花 / 预算：一行字、一条量，蓝频道右边还有百分比 */
export const Meter = ({ $, spent, lim, over, lead }: { $: string; spent: number; lim: number; over: boolean; lead?: ReactNode }) => {
  const r = lim > 0 ? spent / lim : 0;
  return (
    <div className="wl-meter" data-hot={over || undefined}>
      <p>{lead && <small>{lead}</small>}<span>已花 <b>{$}{fmtMoney(spent)}</b></span><span>预算 <b>{$}{fmtMoney(lim)}</b></span></p>
      <i><s style={v({ '--w': Math.min(1, r) })} /></i>
      <em aria-hidden>{Math.round(r * 100)}%</em>
    </div>
  );
};

/** 一条分几段：手里的钱 / 欠的钱，流动 / 存款 / 固定…；负的不占长度，数照样写 */
export const Split = ({ $, parts }: { $: string; parts: { label: ReactNode; value: number }[] }) => {
  const sum = parts.reduce((n, p) => n + Math.max(0, p.value), 0);
  return (
    <div className="wl-split">
      <i>{parts.map((p, i) => <s key={i} data-k={i} style={{ flexGrow: sum > 0 ? Math.max(0, p.value) / sum : i ? 0 : 1 }} />)}</i>
      <p>{parts.map((p, i) => <span key={i} data-k={i}>{p.label} <b data-minus={p.value < 0 || undefined}>{p.value < 0 ? '−' : ''}{$}{fmtMoney(p.value)}</b></span>)}</p>
    </div>
  );
};

/** INFO 里没有数可写时的一句话（只有黄频道有那一块） */
export const Hint = ({ children }: { children: ReactNode }) => useUiChannel() === 'p4' ? <p className="wl-hint">{children}</p> : null;

/** 近 9 日每天花了多少（只有蓝频道画） */
export const DayBars = ({ $, days }: { $: string; days: DaySpend[] }) => useUiChannel() !== 'p3' ? null : (
  <div className="wl-days" role="img" aria-label={`近 9 日支出：${days.map((d) => `${$}${fmtMoney(d.spent)}`).join('、')}`}>
    <span>{days.map((d, i) => <s key={d.key} data-k={d.kind} style={v({ '--h': d.share, '--i': i })} />)}</span>
    <small>近 9 日</small>
  </div>
);

/** 一笔流水都没有时：先把现在的余额填上（不然第一笔就变负） */
export const SetupBanner = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className={`wl-tip wl-p${FORM[useUiChannel()]}`} onClick={onClick}>
    <LkIcon name="wallet" size={24} sw={2} />
    <span><b>先设置你当前的余额</b><small>告诉我你现在大概有多少钱，记账才准——之后随时可「对账」修正。</small></span>
    <LkIcon name="right" size={18} sw={2.6} />
  </button>
);
