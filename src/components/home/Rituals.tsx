/**
 * 首页的「今日仪式」：逆流预警、今日星象、逆影战场、逆境试炼、一年前的今天，横着滑、自己轮播。
 * 四套首页共用一份（以前各写一遍，图标还是 emoji）。照三作抽牌那一屏画：
 *   蓝 —— P3R 的 Shuffle Time：蓝色切面、白衬线大字坐在一条带星的白线上，青色方块写名字
 *   黄 —— P4R 的 Arcana：金色切面、深色大字坐在黑胶囊上，胶囊里写名字
 *   红 —— P5：红黑撕边横幅，剪字压在上沿
 * 左边一律是牌：每件事是一种花色，逆影战场那张里是它本人；今天抽过的塔罗就摆抽到的那张。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { fitPx } from '@/components/cheer/fit';
import { CardBack } from '@/components/astrology/CardBack';
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { Foe } from '@/components/battle/stage/Foe';
import { OnThisDaySheet, onThisDaySub, useOnThisDay } from '@/components/dashboard/OnThisDaySheet';
import { Ransom } from '@/components/p5r/Ransom';
import { StackCarousel } from '@/components/StackCarousel';
import { useTideCard, useTrialEntry, useTrialLive } from '@/components/trial/trialEntry';
import { TAROT_BY_ID } from '@/constants/tarot';
import { copyText, t, useCopyVersion } from '@/i18n/core';
import { toLocalDateKey, useAppStore } from '@/store';
import { useUiChannel } from '@/ui/useUiChannel';
import { useNow, useShadowTime } from '@/utils/dayTime';
import { triggerNavFeedback } from '@/utils/feedback';
import '@/components/shuffle.css';
import './ritual.css';

interface Ritual {
  id: string;
  /** 大字：ARCANA / SHADOW … */ word: string;
  title: string; sub: string; /** 下面那行里要紧的几个字 */ tag?: string;
  art: ReactNode;
  tone?: 'hot' | 'dark';
  onClick?: () => void;
}

// ── 花色牌 ──────────────────────────────────────────────────────────────────

const SUITS = {
  /** 沙漏 */ glass: 'M29 38h42v7H29ZM29 95h42v7H29ZM35 48h30c0 11-6 16-11 20v4c5 4 11 9 11 20H35c0-11 6-16 11-20v-4c-5-4-11-9-11-20Z',
  /** 往回走的钟 */ clock: 'M50 38a32 32 0 1 1-29 18.500l-8-3 18-13 5 21-8-3A23 23 0 1 0 50 47ZM46 54h8v15l11 8-5 7-14-10Z',
  /** 剑 */ sword: 'M50 24l8 13v44H42V37ZM31 83h38v8H31ZM46 92h8v15h-8ZM50 106a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z',
};
const WAVE = ['M16 96V74c5-24 27-41 48-31 13 6 14 21 3 25-7 2-14-3-12-10-14 0-21 13-14 24 9 13 28 12 43 2v12Z', 'M16 104c11-7 22-7 34 0s23 7 34 0v9H16Z'];

/** 一张花色牌：金属边框、右上和左下各缺一角写着数字、菱形格底 */
const SuitCard = ({ suit, n, children }: { suit?: keyof typeof SUITS | 'wave'; n: string; children?: ReactNode }) => (
  <span className="rt-card">
    <svg viewBox="0 0 100 140" aria-hidden>
      <path className="rt-c-in" d="M9 9h58a24 24 0 0 0 24 24v98H33A24 24 0 0 0 9 107Z" />
      <g className="rt-c-grid">{[0, 1, 2, 3, 4, 5].flatMap((y) => [0, 1, 2, 3].map((x) => <path key={`${x}${y}`} d={`M${13 + x * 21 + (y % 2) * 10.5} ${30 + y * 17}l9 -14 9 14 -9 14Z`} />))}</g>
      <path className="rt-c-line" d="M9 9h58a24 24 0 0 0 24 24v98H33A24 24 0 0 0 9 107Z" />
      {suit && <g className="rt-c-suit">{suit === 'wave' ? WAVE.map((d) => <path key={d} d={d} />) : <path d={SUITS[suit]} />}</g>}
      <text x="80" y="25" fontSize={n.length > 1 ? 15 : 22}>{n}</text><text x="20" y="131" fontSize={n.length > 1 ? 15 : 22}>{n}</text>
    </svg>
    {children}
  </span>
);

// ── 有哪几张 ────────────────────────────────────────────────────────────────

const useRituals = (): { list: Ritual[]; sheet: ReactNode } => {
  const settings = useAppStore((s) => s.settings), names = settings.attributeNames, go = useAppStore((s) => s.setCurrentPage);
  const draw = useAppStore((s) => s.dailyDivination), warnings = useAppStore((s) => s.getCountercurrentWarnings);
  const persona = useAppStore((s) => s.persona), shadow = useAppStore((s) => s.shadow), fight = useAppStore((s) => s.battleState), stratum = useAppStore((s) => s.stratum);
  useCopyVersion();
  const dark = useShadowTime(), live = useTrialLive(), trial = useTrialEntry(), memory = useOnThisDay();
  const [open, setOpen] = useState(false);

  // 预警要扫「5 项属性 × 3 天 × 全部记录」：记录、属性、开关、日期变了才重算
  const activities = useAppStore((s) => s.activities), attributes = useAppStore((s) => s.attributes), day = toLocalDateKey(useNow());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const low = useMemo(() => (settings.countercurrentEnabled ? warnings() : []), [settings.countercurrentEnabled, settings.countercurrentEnabledAt, activities, attributes, day]);
  const tide = useTideCard(low);
  const to = (page: string) => () => { triggerNavFeedback(); go(page); };
  const drawn = draw?.date === day ? draw : null, card = drawn && TAROT_BY_ID[drawn.cardId];
  const list: Ritual[] = [];

  if (low.length) {
    list.push({
      // 逆境试炼开着：点预警卡 = 带着这项属性去开一场，通过了就把这次逆流顶回去
      id: 'tide', word: t('home.ritual.tide'), title: t('home.ritual.tide.title'), sub: tide.sub, tag: tide.onClick && tide.cta, tone: 'hot',
      art: <SuitCard suit="wave" n={String(low.length)} />, onClick: tide.onClick,
    });
  }
  list.push(drawn && card ? {
    id: 'arcana', word: t('home.ritual.arcana'), title: `${copyText(card.name)} · ${copyText(drawn.orientation === 'upright' ? '正位' : '逆位')}`,
    sub: drawn.advice ?? '', tag: `${names[drawn.effect.attribute]} × ${drawn.effect.multiplier}`,
    art: <TarotCardSVG card={card} orientation={drawn.orientation} width={78} showOrientationTag={false} staticCard />, onClick: to('astrology'),
  } : {
    id: 'arcana', word: t('home.ritual.arcana'), title: t('home.ritual.arcana.title'), sub: t('home.ritual.arcana.sub'),
    art: <>{[0, 1, 2].map((i) => <CardBack key={i} width={62} hoverable={false} />)}</>, onClick: to('astrology'),
  });
  if (settings.battleEnabled !== false) {
    const mask = persona?.equippedMaskAttribute ? persona.attributePersonas?.[persona.equippedMaskAttribute]?.name : undefined;
    const floor = stratum ? stratum.baseFloor + (stratum.nodes.find((n) => n.id === stratum.currentNodeId)?.floor ?? 0) : 0;
    const where = !shadow ? t('home.ritual.battle.find') : stratum ? `${stratum.name} ${floor}F` : `${shadow.name} Lv.${shadow.level}`;
    list.push({
      id: 'battle', word: t('home.ritual.battle'), title: t('home.ritual.battle.title'), tone: dark ? 'dark' : undefined,
      sub: !persona ? t('home.ritual.battle.wake') : [mask ?? t('home.ritual.battle.you'), fight && shadow ? `SP ${fight.sp}` : '', where, shadow ? `HP ${Math.min(100, Math.round((shadow.currentHp / shadow.maxHp) * 100))}%` : ''].filter(Boolean).join('\u00a0· '),
      tag: dark ? t('home.ritual.battle.now') : t('home.ritual.battle.at', { h: settings.battleShadowTimeStart ?? 20 }),
      art: <SuitCard suit={shadow ? undefined : 'sword'} n={String(shadow?.level ?? 1)}>{shadow && <Foe level={shadow.level} still />}</SuitCard>, onClick: to('battle'),
    });
  }
  // 试炼在走的时候这张收起来：底栏上沿已经有一条钟了
  if (settings.trialEnabled !== false && !live) {
    list.push({ id: 'trial', word: t('home.ritual.trial'), title: trial.title, sub: trial.sub, art: <SuitCard suit="glass" n={String(trial.count || 1)} />, onClick: () => { triggerNavFeedback(); trial.onClick(); } });
  }
  if (memory) {
    list.push({ id: 'memory', word: t('home.ritual.memory'), title: t('home.ritual.memory.title'), sub: onThisDaySub(memory), art: <SuitCard suit="clock" n={memory.key.slice(2, 4)} />, onClick: () => setOpen(true) });
  }
  return { list, sheet: memory && <OnThisDaySheet view={memory} isOpen={open} onClose={() => setOpen(false)} /> };
};

// ── 一张卡 ──────────────────────────────────────────────────────────────────

const RitualCard = ({ r }: { r: Ritual }) => {
  const channel = useUiChannel(), Tag = r.onClick ? 'button' : 'div';
  return (
    <Tag {...(r.onClick ? { type: 'button' as const, onClick: r.onClick } : {})} className={`rt rt-${channel === 'neutral' ? 'p0' : channel}`} data-id={r.id} data-tone={r.tone} data-testid={`ritual-${r.id}`}>
      <span aria-hidden className="rt-bg" />
      <span aria-hidden className="rt-art">{r.art}</span>
      <span aria-hidden className="rt-word">{channel === 'p5' ? <Ransom text={r.word} seed={r.id} /> : <b style={{ fontSize: fitPx(r.word, 190, 46, 0.68) }}>{r.word}</b>}</span>
      <span className="rt-name"><b style={{ '--fs': fitPx(r.title, 176, 17) } as CSSProperties}>{r.title}</b></span>
      <span className="rt-sub"><span>{r.sub}</span>{r.tag && <em>{r.tag}</em>}</span>
    </Tag>
  );
};

/** 横滑的一组。逆流预警刚冒出来的时候跳回第一页，之后把翻页的控制权还给手势 */
export const Rituals = ({ className }: { className?: string }) => {
  const { list, sheet } = useRituals(), channel = useUiChannel();
  const alarm = list[0]?.id === 'tide', was = useRef(false);
  const [page, setPage] = useState<number>();
  useEffect(() => {
    const before = was.current;
    was.current = alarm;
    if (before || !alarm) return;
    setPage(0);
    const timer = setTimeout(() => setPage(undefined), 600);
    return () => clearTimeout(timer);
  }, [alarm]);
  return (
    <div className={className}>
      <StackCarousel id="ritual" page={page} itemWidthClass="w-full" autoPlayMs={channel === 'p4' ? undefined : 6000}>
        {list.map((r) => <RitualCard key={r.id} r={r} />)}
      </StackCarousel>
      {sheet}
    </div>
  );
};
