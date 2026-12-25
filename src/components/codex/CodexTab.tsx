/**
 * 图鉴：放在「技能与成就」页里，不单开。两本册子：
 *   塔罗 —— 22 张大阿卡纳 × 正 / 逆 = 44 格，每日抽牌和中长期占卜抽到都算收录（小阿卡纳不展示）。
 *   岁时 —— 一年 24 节气加节日，按春夏秋冬四页左右翻，每枚是一张塔罗式的岁时卡，当天有记录才收。
 * 影子档案留在战场的「阴影档案馆」。完成度全部来自已有行为，不发奖励：它是长尾目标，不是经济。
 * 上面的总览和成就页是同一块牌（awards/Plate.tsx，红频道是奖章墙 AwardWall.tsx），底下装卡片的那块板四个频道各一种（codex.css）。
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { AwardWall, type Hang } from '@/components/awards/AwardWall';
import { Plate } from '@/components/awards/Plate';
import { PaneTabs } from '@/components/todo/PaneHead';
import { MAJOR_ARCANA, TAROT_BY_ID, cardNameOf } from '@/constants/tarot';
import { copyTable, copyText, dateLang, t, useCopyVersion } from '@/i18n/core';
import type { CopyKey } from '@/i18n/zh-CN';
import { toLocalDateKey } from '@/store';
import { Chips, MiniTag } from '@/ui/dialog/parts';
import { boardProps, useUiChannel } from '@/ui/useUiChannel';
import { SEASON_ORDER, seasonOfDate } from '@/utils/calendar';
import { triggerNavFeedback } from '@/utils/feedback';
import { useSeasonCollection, useTarotCollection, type CollectedMark, type SeasonCollection, type TarotCollection } from './codexData';
import { FlipBackPanel, FlipCardView } from './FlipCardView';
import { SeasonCardSVG, seasonCardEn } from './SeasonCard';
import { TarotFlipView } from './TarotFlipView';
import './codex.css';

type Book = 'tarot' | 'season';

/** 装卡片的板。ghost 是垫在底下的大字（只有蓝频道画） */
const Board = ({ ghost, children }: { ghost: string; children: ReactNode }) => {
  const channel = useUiChannel();
  return (
    <div {...boardProps(channel, `kx kx-${channel === 'neutral' ? 'p0' : channel}`)}>
      <span aria-hidden className="kx-bg">{channel === 'p3' && <b>{ghost}</b>}</span>
      {children}
    </div>
  );
};

const TarotBook = ({ col }: { col: TarotCollection }) => {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <Board ghost={t('codex.tarot.word')}>
      <div className="kx-cards">
        {MAJOR_ARCANA.map((card) => {
          const e = col.entries.get(card.id), any = !!(e?.upright.count || e?.reversed.count);
          return (
            <button key={card.id} type="button" className="kx-card" data-got={any || undefined} aria-label={any ? cardNameOf(card) : `${cardNameOf(card)}，${t('codex.none')}`} onClick={() => { triggerNavFeedback(); setOpenId(card.id); }}>
              <span className="kx-pic"><TarotCardSVG card={card} orientation="upright" width={68} staticCard showOrientationTag={false} />{!any && card.roman && <i>{card.roman}</i>}</span>
              <b>{cardNameOf(card)}</b>
              <span className="kx-sides">
                {([['codex.up', e?.upright.count], ['codex.rev', e?.reversed.count]] as const).map(([k, n]) => <small key={k} data-on={n ? '' : undefined}>{t(k)}{n ? ` ${n}` : ''}</small>)}
              </span>
            </button>
          );
        })}
      </div>
      <TarotFlipView card={openId ? TAROT_BY_ID[openId] ?? null : null} entry={openId ? col.entries.get(openId) : undefined} open={!!openId} onClose={() => setOpenId(null)} />
    </Board>
  );
};

const HOU = copyTable(['初候', '二候', '三候']);
const SeasonFlipView = ({ mark, open, onClose, today }: { mark: CollectedMark | null; open: boolean; onClose: () => void; today: string }) => {
  if (!mark) return null;
  const [y, m, d] = mark.date.split('-').map(Number), at = new Date(y, m - 1, d, 12);
  const status = t(mark.collected ? 'codex.day.got' : mark.date === today ? 'codex.day.today' : mark.date < today ? 'codex.day.missed' : 'codex.day.ahead');
  return (
    <FlipCardView
      open={open} onClose={onClose} label={`${copyText(mark.name)} · ${t('codex.season')}`} resetKey={mark.key}
      front={(w) => <SeasonCardSVG mark={mark} collected={mark.collected} width={w} />}
      back={() => (
        <FlipBackPanel>
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <div className="text-[24px] font-black leading-none">{copyText(mark.name)}</div>
              <div className="mt-1 text-[11px] font-bold tracking-[0.2em] opacity-60">{seasonCardEn(mark).toUpperCase()}</div>
            </div>
            <div className="shrink-0 text-[12px] font-black opacity-50">{t(mark.kind === 'term' ? 'codex.term' : 'codex.feast')}</div>
          </div>
          <div className="mt-2 text-[12px] font-bold opacity-70">{dateLang() === 'zh-CN' ? `${y} 年 ${m} 月 ${d} 日 · 周${'日一二三四五六'[at.getDay()]}` : at.toLocaleDateString(dateLang(), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' })}</div>
          {/* 两三行的短句：行长匀一点，别让最后一行只剩一两个字 */}
          <p className="mt-4 text-balance text-[15px] font-bold leading-relaxed">{copyText(mark.note)}</p>
          {mark.yearLine && <p className="mt-3 text-balance text-[13px] font-bold leading-relaxed opacity-75">{copyText(mark.yearLine)}</p>}
          {mark.hou && (
            <dl className="mt-4 space-y-1 border-t border-black/10 pt-3 text-[13px] leading-snug" style={{ fontFamily: "'Velvet Serif SC', 'Songti SC', 'STSong', 'Noto Serif SC', serif" }}>
              {mark.hou.map((h, i) => <div key={h} className="flex gap-2"><dt className="shrink-0 opacity-50">{copyText(HOU[i])}</dt><dd className="font-bold">{copyText(h)}</dd></div>)}
            </dl>
          )}
          <div className="mt-4 border-t border-black/10 pt-3 text-[12px] font-bold opacity-70">{status}</div>
        </FlipBackPanel>
      )}
    />
  );
};

/** 板的高度跟着翻到的那一季走：手指停在两页中间，高度也停在两页中间 */
const fitPager = (el: HTMLElement | null) => {
  if (!el) return;
  const last = el.children.length - 1, x = Math.max(0, el.scrollLeft / Math.max(1, el.clientWidth)), i = Math.min(Math.floor(x), last);
  const tall = (k: number) => (el.children[Math.min(k, last)] as HTMLElement).offsetHeight;
  el.style.height = `${Math.round(tall(i) + (tall(i + 1) - tall(i)) * (x - i))}px`;
};

const KIND: Record<string, CopyKey> = { moon: 'codex.kind.moon', quest: 'codex.kind.quest', raid: 'codex.kind.raid' };

const SeasonBook = ({ col, year, today }: { col: SeasonCollection; year: number; today: string }) => {
  const pages = useMemo(() => col.pagesOf(year), [col, year]);
  // 今年停在当季，往年从春天翻起
  const first = year === Number(today.slice(0, 4)) ? SEASON_ORDER.indexOf(seasonOfDate(today)) : 0;
  const [page, setPage] = useState(first), [openKey, setOpenKey] = useState<string | null>(null), pager = useRef<HTMLDivElement>(null);
  const goTo = (i: number) => { triggerNavFeedback(); setPage(i); pager.current?.scrollTo({ left: i * pager.current.clientWidth, behavior: 'smooth' }); };
  // 打开的时候直接停在那一页，不带动画（换年整块重新挂载）
  useLayoutEffect(() => {
    const el = pager.current;
    if (!el) return;
    el.scrollTo({ left: first * el.clientWidth });
    const ro = new ResizeObserver(() => fitPager(el));
    Array.from(el.children).forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  }, [first]);
  return (
    <Board ghost={t('codex.season.word')}>
      <Chips label="季节" cols={4} value={page} onPick={goTo} className="kx-pages"
        items={pages.map((p, i) => ({ value: i, label: <><b>{p.name}</b><small>{p.marks.filter((m) => m.collected).length}/{p.marks.length}</small></> }))} />
      <div ref={pager} data-season-pager className="kx-pager" onScroll={(e) => { fitPager(e.currentTarget); const i = Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)); if (i !== page) setPage(i); }}>
        {pages.map((p) => (
          <div key={p.key} data-season-page={p.key}>
            {p.marks.map((m) => (
              <button key={m.key} type="button" aria-label={m.collected ? copyText(m.name) : `${copyText(m.name)}，${t('codex.none')}`} onClick={() => { triggerNavFeedback(); setOpenKey(m.key); }}><SeasonCardSVG mark={m} collected={m.collected} /></button>
            ))}
          </div>
        ))}
      </div>
      <p className="kx-dots" aria-hidden>{pages.map((p, i) => <i key={p.key} data-on={i === page || undefined} />)}</p>
      {col.extras.length > 0 && <div className="kx-marks"><b>{t('codex.marks')}</b>{col.extras.map((s) => <MiniTag key={s.id}>{KIND[s.kind] ? t(KIND[s.kind]) : s.kind} · {s.name} · {s.date}</MiniTag>)}</div>}
      <SeasonFlipView mark={pages.flatMap((p) => p.marks).find((m) => m.key === openKey) ?? null} open={!!openKey} onClose={() => setOpenKey(null)} today={today} />
    </Board>
  );
};

export const CodexTab = () => {
  const [book, setBook] = useState<Book>('tarot'), tarot = useTarotCollection(), season = useSeasonCollection();
  const today = toLocalDateKey(new Date()), [year, setYear] = useState(Number(today.slice(0, 4)));
  const version = useCopyVersion();
  const marks = useMemo(() => season.marksOf(year), [season, year]);
  const names: [string, string] = [t('codex.got'), t('award.all')], wall = useUiChannel() === 'p5', have = marks.filter((m) => m.collected), done = book === 'tarot' ? tarot.majorCollected : have.length;
  const years = book === 'season' && season.years.length > 1 && <PaneTabs label="看哪一年" value={String(year)} onPick={(y) => setYear(Number(y))} items={season.years.slice(0, 3).map((y) => ({ id: String(y), label: String(y) }))} />;
  // 红频道墙上挂最近收到的五张
  const hang = useMemo((): Hang[] => {
    void version; // 换了主题包，名字要重取
    const since = (id: string) => { const e = tarot.entries.get(id); return [e?.upright.first, e?.reversed.first].filter(Boolean).sort().pop() ?? ''; };
    const last = book === 'tarot'
      ? MAJOR_ARCANA.filter((c) => since(c.id)).sort((a, b) => (since(a.id) < since(b.id) ? 1 : -1)).map((c) => ({ key: c.id, card: c.roman ?? cardNameOf(c) }))
      : marks.filter((m) => m.collected).sort((a, b) => ((a.collectedAt ?? a.date) < (b.collectedAt ?? b.date) ? 1 : -1)).map((m) => ({ key: m.key, card: copyText(m.name) }));
    return Array.from({ length: 5 }, (_, i): Hang => (last[i] ? { ...last[i], state: 'got' } : { key: `off${i}`, state: 'lock' }));
  }, [book, marks, tarot, version]);
  return (
    <div className="space-y-4">
      {wall ? (
        <AwardWall
          word={t(book === 'tarot' ? 'codex.tarot.word' : 'codex.season.word')} say={t(book === 'tarot' ? 'codex.tarot.how' : 'codex.season.how')} share={done / (book === 'tarot' ? 44 : Math.max(1, marks.length))} hang={hang}
          label="看哪本册子" value={book} onPick={(id) => setBook(id as Book)} side={years}
          tabs={[{ id: 'tarot', word: t('codex.tarot.word'), label: t('codex.tarot') }, { id: 'season', word: t('codex.season.word'), label: t('codex.season') }]}
        />
      ) : <>
        {book === 'tarot'
          ? <Plate key="t" word={t('codex.tarot.word')} title={t('codex.tarot.name')} done={done} total={44} names={names} mark="cards" say={t('codex.tarot.how')} />
          : <Plate key={year} word={t('codex.season.word')} title={t('codex.season.name', { y: year })} done={done} total={marks.length} names={names} mark="leaf" say={t('codex.season.how')} />}
        <div className="flex items-center justify-between gap-2">
          <PaneTabs label="看哪本册子" value={book} onPick={setBook} items={[{ id: 'tarot', label: t('codex.tarot') }, { id: 'season', label: t('codex.season') }]} />
          {years}
        </div>
      </>}
      {book === 'tarot' ? <TarotBook col={tarot} /> : <SeasonBook key={year} col={season} year={year} today={today} />}
    </div>
  );
};
