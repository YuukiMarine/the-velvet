/**
 * DashboardP5 —— 红主题（p5 频道）首页，P5UI/p5-dashboard-flat-newsprint-v1.png 1:1。
 *
 * 设计稿区块（自上而下）：拼贴信纸大字「夺回今天」+「TAKE BACK ☆」黑条 + 红星爆炸背景
 * → 日期牌（home/DateCard：P5 左上角那组叠着贴的剪字）→ 宣告卡提示条
 * → 今日任务（home/TodayList：P5 人格名单那样的错边黑底）→ 今日仪式（红横幅轮播：星象/逆流/终端/战场）
 * → 人格星象（黑面板 + 灰大星点轨雷达 + 中心红星，角长 = 等级）→ 2×3 统计表格卡。
 *
 * 框架基座 = DashboardP3（用户裁决：P5 重构以 P3 框架为基础，继承全部 UX 优化）：
 * 宣言卡三态 / 任务直接打卡 / 今日仪式 StackCarousel / 属性点击就地展开档案（AttrDetailInlineP5）
 * / 逆流衰减弹窗 / 临期 Toast / 终端 24h 卡。数据逻辑与 Dashboard.tsx 同源，口径零改动。
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useBoldness } from '@/utils/boldness';
import { useAppStore, toLocalDateKey } from '@/store';
import type { AttributeId } from '@/types';
import {
  P5R, roughQuad, starPts,
  P5Panel, P5Collage, P5SubBar, P5Wedge, P5Chip, P5Star, P5Burst, P5Dots, P5Slab, P5RPage, P5_TITLE_FONT,
} from '@/components/p5r/kit';
import { DecayNotice } from '@/components/dashboard/DecayNotice';
import { useDailyDecay } from '@/components/dashboard/useDailyDecay';
import { DateCard } from '@/components/home/DateCard';
import { HomeStack, useHomeHas } from '@/components/flow/HomeStack';
import type { HomeParts } from '@/components/flow/HomeStack';
import { PinnedGoal } from '@/components/home/PinnedGoal';
import { useFlow } from '@/flow';
import { Rituals } from '@/components/home/Rituals';
import { TodayList, useToday } from '@/components/home/TodayList';
import { StarterSection, useStarter } from '@/components/home/Starter';
import { useGreeting } from '@/components/home/greetings';
import { HealthHints } from '@/components/health/HealthHints';
import { getAttributeLevelTitle, getMasteryTitle } from '@/utils/attributeLevelTitles';
import { useSideLabelClamp } from '@/components/starLabelClamp';
import { masteryOf } from '@/utils/levels';
import { resolveLevelDifficulty } from '@/utils/levelDifficulty';
import { calcMaxStreak, streakDates } from '@/utils/streak';
import { triggerNavFeedback } from '@/utils/feedback';
import { HomeYearCard } from '@/components/annual/HomeYearCard';
import { latinName, useCopyVersion } from '@/i18n/core';
import { toAward } from '@/components/awards/awards';
import { IconMark } from '@/ui/Mark';

/** 页头一行的设计宽度：拼贴五块（43 × 1.24 = 53.3，四道 3px 间隙）≈ 279，加日期牌 180，日期牌压住标题 14px */
const HEAD_DESIGN_W = 458;

/**
 * FitRow —— 放不下就整体等比缩小，而不是把右边裁掉。
 *
 * 页头是「拼贴标题 + 日期牌」两块**都不能压缩**的东西：瓷砖是固定 px 的方块，日期牌是叠着贴的剪字。
 * 两块加起来要 441px（日期卡 150：天气读数「23°C 多云」+ FEELS 在 134 宽时偶尔被截），
 * 而 360dp 的机子扣掉 px-4 只剩 328px —— P5RPage 又裁横向溢出，
 * 于是右边那张卡直接被切掉一角，问候语和天气读数缺一块（用户上报）。
 * 就算 450dp 宽也只有 418px，仍然差 7px，所以这不是"个别分辨率"，是几乎所有机型。
 *
 * 用户建议的「缩小来保全显示」正是对的解法：transform 不参与布局，
 * 缩放后瓷砖的相对构图、阴影、旋转全都原样保留，只是整块小一号；
 * 外层再把高度按同一比例收掉，后面的内容不会多出一截空白。
 * 放得下时 k=1，完全等价于改动前。
 */
const FitRow = ({ designWidth, className, children }: {
  designWidth: number;
  className?: string;
  children: ReactNode;
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  const [h, setH] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    const host = hostRef.current;
    const row = rowRef.current;
    if (!host || !row) return;
    const measure = () => {
      const avail = host.clientWidth;
      const next = avail > 0 ? Math.min(1, avail / designWidth) : 1;
      setK(next);
      // row 的 offsetHeight 不受 transform 影响（transform 不参与布局），
      // 所以这里量到的始终是"未缩放的自然高度"，乘 k 即缩放后的占位高度
      setH(row.offsetHeight * next);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    ro.observe(row);
    return () => ro.disconnect();
  }, [designWidth]);

  return (
    <div ref={hostRef} style={{ height: h }}>
      <div
        ref={rowRef}
        className={className}
        style={{
          width: k < 1 ? designWidth : undefined,
          transform: k < 1 ? `scale(${k})` : undefined,
          transformOrigin: 'top left',
        }}
      >
        {children}
      </div>
    </div>
  );
};

// ── 灰星点轨雷达（角长 = 等级；升级可见地「长角」）────────────────────────────
const STAR_CX = 180;
const STAR_CY = 172;
const STAR_R = 150;
const rad = (d: number) => (d * Math.PI) / 180;
const armAngle = (i: number) => -90 + i * 72;
const pt = (ang: number, r: number): [number, number] => [STAR_CX + r * Math.cos(rad(ang)), STAR_CY + r * Math.sin(rad(ang))];

/**
 * 与 StarChartP3.starPathAt 是同一份代码的两个副本，也带着同一个洞：
 * 循环恒定 5 次而 radii 从 items 映射来，**items 不足 5 条时整条路径全 NaN**，
 * 浏览器拒绝绘制并报 `<path> attribute d: Expected number`。
 * 触发点：导入备份时 initializeApp 先清表再写回，中间那一帧属性表是空的；新建档首帧同理。
 * 缺位取 0.26R 保底（与本页 levelRadius 的起步档一致）。
 */
const MIN_R = STAR_R * 0.26;
const starPathAt = (radii: number[]) => {
  const rOf = (i: number) => (Number.isFinite(radii[i]) ? radii[i] : MIN_R);
  let d = '';
  for (let i = 0; i < 5; i++) {
    const [ox, oy] = pt(armAngle(i), rOf(i));
    const innerR = ((rOf(i) + rOf((i + 1) % 5)) / 2) * 0.4;
    const [ix, iy] = pt(armAngle(i) + 36, innerR);
    d += `${i === 0 ? 'M' : 'L'}${ox.toFixed(1)},${oy.toFixed(1)} L${ix.toFixed(1)},${iy.toFixed(1)} `;
  }
  return `${d}Z`;
};
/** 等级 → 臂长：低档起步压到 0.26R，升级才「长得出来」（外圈由同心等级星环撑满面板） */
const levelRadius = (level: number, maxLevel: number) =>
  STAR_R * (0.26 + 0.74 * Math.max(0, Math.min(1, level / Math.max(1, maxLevel))));

/** 等级星环底色：内圈近纸白 → 外圈深灰（黑舞台上的档位刻度，纯色不用透明度） */
const ringColor = (lvl: number, ringCount: number) => {
  const t = lvl / ringCount;
  return `rgb(${Math.round(222 - t * 130)}, ${Math.round(216 - t * 128)}, ${Math.round(203 - t * 122)})`;
};

interface StarItem {
  id: AttributeId;
  name: string;
  level: number;
  maxLevel: number;
  /** 满级后的精通星数（第 6 轮），0 / 缺省 = 不显示 */
  stars?: number;
  title: string;
}

// 平行四边形斜切透视（P3 同款口径：上边右移、下边左移 + 高度微拉伸）
const STAR_SKEW = -13;
const STAR_SCALEY = 1.16;

const StarRadarP5 = ({ items, onSelect, showLabels = true }: {
  items: StarItem[];
  onSelect: (id: AttributeId, e: ReactMouseEvent) => void;
  showLabels?: boolean;
}) => {
  const radii = items.slice(0, 5).map((it) => levelRadius(it.level, it.maxLevel));
  const dataPath = starPathAt(radii);
  // 同心等级星环（P3 同口径）：每档一圈同色系五角星、内浅外深，由外到内实心覆盖成环带；
  // 红数据星的角尖落在哪一圈 = 该维度当前几级，一眼可读
  const ringCount = Math.min(10, Math.max(1, items[0]?.maxLevel ?? 5));
  // 标签锚点：固定贴在最外圈之外（星环已撑满面板，跟着臂长走会在低等级时挤到中心）
  // 侧边标签量宽防裁切（两位数等级 + 精通星会伸出面板；「平平无奇」少一个字也是它）
  // 第 17 批：把斜切平面传进去（以前没算斜切，上半右推、下半左推的标签会被切掉）；showLabels / 名字进 deps（关掉档案后标签重挂要重算）
  const { containerRef, register } = useSideLabelClamp(
    [showLabels, items.map((it) => `${it.name}/${it.level}/${it.stars ?? 0}/${it.title}`).join('|')],
    { skewXDeg: STAR_SKEW, scaleY: STAR_SCALEY },
    14, // 面板的白边是手剪的，歪着往里收，字要让开它
  );
  const labelAt = (i: number) => {
    const [x, y] = pt(armAngle(i), STAR_R * 1.03);
    const dx = x - STAR_CX;
    const dy = y - STAR_CY;
    const tx = dx < -30 ? -86 : dx > 30 ? -42 : -50;
    // 两侧的字整块放在角尖上方，不让角从字里穿过去
    const ty = dy < -30 ? -96 : dy > 30 ? -6 : -112;
    return { leftPct: (x / 360) * 100, topPct: (y / 344) * 100, tx, ty };
  };
  return (
    // paddingTop 48 → 64（v2.7.0.5）：最上方那枚属性标签的数字会被外层
    // `min-h-[442px] overflow-hidden` 削掉顶部 5~7px（320/375/390/430 各宽度实测恒为正）。
    // 星随容器宽等比缩放、而标签自身高度是固定 px，两者不同步，所以任何宽度下都差这一口气；
    // 「1」这类字上方留白多，削掉常看不出来，遇到笔画顶到上沿的字就露馅（用户口径「偶尔」）。
    // 加 16px 净空（实测原本各宽度恒差 5~7px，且这枚数字是斜体、墨迹会探出盒外一点，
    // 所以留够余量而不是刚好抹平），外层 min-h 同步 +16 保证底部标签不因此被挤出。
    <div className="relative mx-auto w-full max-w-[364px]" style={{ paddingTop: 64, paddingBottom: 44 }}>
      {/* 星与标签同处一个斜切平面，标签再反变换回正（字恒水平） */}
      <div ref={containerRef} className="relative" style={{ transform: `skewX(${STAR_SKEW}deg) scaleY(${STAR_SCALEY})` }}>
        <svg viewBox="0 0 360 344" className="w-full overflow-visible" aria-hidden>
          {/* 整组星环的黑硬影（一次性打在最外圈上，内圈不用各自带影） */}
          <path d={starPathAt(Array(5).fill(levelRadius(ringCount, ringCount)))} fill="#000000" transform="translate(7 9)" />
          {/* 同心等级星环：由外档画到内档，后画的小星盖出环带 */}
          {Array.from({ length: ringCount }).map((_, k) => {
            const lvl = ringCount - k;
            const r = levelRadius(lvl, ringCount);
            return <path key={lvl} d={starPathAt([r, r, r, r, r])} fill={ringColor(lvl, ringCount)} />;
          })}
          {/* 中心红星 = 数据星：五臂各自随等级长短，角尖落在对应档位的环带上 */}
          <path d={dataPath} fill="var(--p5-red-dark, #5c0004)" transform="translate(4 5)" />
          <path d={dataPath} fill={P5R.red} strokeLinejoin="miter" />
        </svg>
        {showLabels && items.slice(0, 5).map((it, i) => {
          const pos = labelAt(i);
          return (
            <button
              key={it.id}
              ref={register(i, pos.leftPct, pos.tx, pos.topPct, pos.ty)}
              type="button"
              onClick={(e) => onSelect(it.id, e)}
              className="absolute flex flex-col items-start whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p5-red,#c00008)] focus-visible:ring-offset-1"
              style={{ left: `${pos.leftPct}%`, top: `${pos.topPct}%`, transform: `translate(${pos.tx}%, ${pos.ty}%) skewX(${-STAR_SKEW}deg) scaleY(${1 / STAR_SCALEY})` }}
              aria-label={`${it.name} 等级 ${it.level}，${it.title}`}
            >
              <span className="flex items-center gap-1.5">
                {/* 名字章限宽（第 17 批）：自定义的长名字截断，不把底下两枚标签挤到一起；全名在 aria-label 里 */}
                <P5Chip tone="red" rot={-2} className="max-w-[6.5em]"><span className="min-w-0 truncate">{it.name}</span></P5Chip>
                {/* 精通星（第 6 轮，用户口径）：与蓝频道同款——小一点、贴数字右下角 */}
                <span className="text-[30px] font-black italic leading-none" style={{ color: P5R.white, fontFamily: P5_TITLE_FONT, textShadow: '2px 2px 0 #000000' }}>{it.level}{it.stars ? <span className="ml-px text-[11px] not-italic" style={{ textShadow: '1px 1px 0 #000000' }}>★{it.stars}</span> : null}</span>
              </span>
              <span className="mt-1 block text-[12px] font-bold leading-none" style={{ color: P5R.white, fontFamily: P5_TITLE_FONT, textShadow: '1.5px 1.5px 0 #000000' }}>{it.title}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

/**
 * AttrDetailInlineP5 —— 点击维度后「原地展开」的属性档案（P3 框架同源，P5 语言重绘）：
 * 属性名大字 + 红 LV 徽章 → 进度条（红）→ 称号阶梯 → 关联成就横滑；黑面板上纸色排印。
 */
const AttrDetailInlineP5 = ({ attrId, level: fallbackLevel, onBack }: { attrId: AttributeId; level: number; onBack: () => void }) => {
  // 逐字段订阅（A2）：首页常驻件，别让每次 store 写入都把它重算一遍
  const attributes = useAppStore(s => s.attributes);
  const achievements = useAppStore(s => s.achievements);
  const settings = useAppStore(s => s.settings);
  const attr = attributes.find((a) => a.id === attrId);
  const thresholds = settings.levelThresholds?.length ? settings.levelThresholds : attr?.levelThresholds ?? [];
  const lvlMax = thresholds.length || 5;
  const level = attr?.level ?? fallbackLevel;
  const isMax = level >= lvlMax;
  const curThreshold = level > 1 ? thresholds[level - 1] : 0;
  const nextThreshold = !isMax ? thresholds[level] : thresholds[lvlMax - 1];
  const points = attr?.points ?? 0;
  // 精通（第 6 轮）：满 10 级后每 500 / 700 点一颗星；进度条与称号都改走精通口径
  const mastery = isMax ? masteryOf(points, thresholds, resolveLevelDifficulty(settings)) : null;
  const stars = mastery?.stars ?? 0;
  const progress = mastery ? mastery.progress : isMax ? 1 : Math.max(0, Math.min(1, (points - curThreshold) / Math.max(1, nextThreshold - curThreshold)));
  const progressLabel = isMax ? (mastery ? `精通 ★${stars} · 距下一颗` : '已达最高等级') : `距 Lv.${level + 1}`;
  const progressValue = isMax ? (mastery ? `${mastery.step - mastery.toNext}/${mastery.step}` : 'MAX') : `${points - curThreshold}/${nextThreshold - curThreshold}`;
  const name = settings.attributeNames?.[attrId] || attr?.displayName || '';
  const curTitle = stars > 0 ? getMasteryTitle(attrId, stars) : getAttributeLevelTitle(settings.attributeLevelTitles, attrId, level);
  const related = achievements.filter((a) => a.condition.attribute === attrId || a.condition.type === 'all_attributes_max').map((a) => toAward(a, () => 0, { [attrId]: name }));
  const unlockedCount = related.filter((x) => x.a.unlocked).length;
  const achScrollRef = useRef<HTMLDivElement>(null);
  const achDrag = useRef({ down: false, startX: 0, startScroll: 0, moved: false });

  const container = {
    show: { transition: { staggerChildren: 0.06, delayChildren: 0.03 } },
    hide: { transition: { staggerChildren: 0.05, staggerDirection: -1 as const } },
  };
  const fromLeft = { hide: { x: '-116%' }, show: { x: '0%' } };
  const fromRight = { hide: { x: '118%' }, show: { x: '0%' } };
  const spring = { type: 'spring' as const, stiffness: 250, damping: 26 };

  return (
    <motion.div
      className="relative z-10 cursor-pointer px-4 pt-1 pb-3"
      onClick={onBack}
      variants={container}
      initial="hide"
      animate="show"
      exit="hide"
    >
      {/* 属性名大字 + 红 LV 徽章（进：曲线位移+缩放；退：渐隐） */}
      <motion.div
        className="relative origin-top-left"
        initial={{ x: '34%', y: 44, scale: 0.56 }}
        animate={{ x: ['34%', '9%', '0%'], y: [44, -10, 0], scale: [0.56, 0.94, 1], transition: { duration: 0.5, ease: [0.4, 0, 0.2, 1], times: [0, 0.58, 1] } }}
        exit={{ opacity: 0, transition: { duration: 0.2 } }}
      >
        <div className="text-[50px] font-black leading-none" style={{ color: P5R.paper, fontFamily: P5_TITLE_FONT, textShadow: '4px 4px 0 var(--p5-red-deep, #8e0000)' }}>{name}</div>
        <div className="mt-2.5 flex items-center gap-2.5">
          <span className="relative inline-flex items-baseline gap-1 px-3.5 py-1" style={{ background: P5R.red, clipPath: 'polygon(4px 0, 100% 2px, calc(100% - 4px) 100%, 0 calc(100% - 2px))', boxShadow: `3px 3px 0 ${P5R.ink}` }}>
            <span className="text-[11px] font-black tracking-wider text-white/90">LV</span>
            <span className="text-[20px] font-black leading-none tabular-nums text-white">{level}{stars > 0 && <span className="ml-0.5 text-[11px]">★{stars}</span>}</span>
          </span>
          <span className="text-[16px] font-black" style={{ color: P5R.paper }}>{curTitle}</span>
          <span className="ml-auto text-[12px] font-bold tabular-nums" style={{ color: P5R.greyLight }}>{points} pt</span>
        </div>
      </motion.div>

      {/* 进度（从右飞入） */}
      <motion.div className="relative mt-4" variants={fromRight} transition={spring}>
        <div className="mb-1 flex items-baseline justify-between text-[11px] font-black" style={{ color: P5R.greyLight }}>
          <span>{progressLabel}</span>
          <span className="tabular-nums">{progressValue}</span>
        </div>
        <div className="relative h-[12px] w-full" style={{ background: '#3a3831', clipPath: roughQuad(41, 3) }}>
          <div className="absolute inset-y-0 left-0" style={{ width: `${progress * 100}%`, background: P5R.red, clipPath: roughQuad(42, 3) }} />
        </div>
      </motion.div>

      {/* 称号阶梯（从右飞入） */}
      <motion.div className="relative mt-4" variants={fromRight} transition={spring}>
        <div className="mb-1.5 text-[12px] font-black" style={{ color: P5R.greyLight }}>称号阶梯</div>
        <div className="space-y-1">
          {Array.from({ length: lvlMax }, (_, i) => {
            const lv = i + 1;
            const reached = level >= lv;
            const current = level === lv;
            return (
              <div
                key={lv}
                className="flex items-center gap-2.5 px-3 py-1.5 text-[13px]"
                style={{
                  background: current ? P5R.red : reached ? P5R.paper : '#242320',
                  clipPath: roughQuad(60 + lv, 4),
                  color: current ? '#fff' : reached ? P5R.ink : P5R.greyLight,
                }}
              >
                <span className="w-9 shrink-0 text-[11px] font-black tabular-nums">Lv.{lv}</span>
                <span className="flex-1 font-black">{getAttributeLevelTitle(settings.attributeLevelTitles, attrId, lv)}</span>
                {current && <span className="text-[11.5px] font-black">现在</span>}
                {!reached && <span className="text-[11.5px] tabular-nums">{thresholds[i] ?? 0} pt</span>}
              </div>
            );
          })}
        </div>
      </motion.div>

      {/* 精通星阶（第 6 轮）：只在站上 Lv.10 时出现，样式沿用称号阶梯 */}
      {mastery && (
        <motion.div className="relative mt-4" variants={fromRight} transition={spring}>
          <div className="mb-1.5 text-[12px] font-black" style={{ color: P5R.greyLight }}>精通 · 每 {mastery.step} 点一颗星</div>
          <div className="space-y-1">
            {Array.from({ length: stars + 1 }, (_, k) => k + 1).map((k) => {
              const reached = k <= stars;
              const current = k === stars && reached;
              return (
                <div
                  key={k}
                  className="flex items-center gap-2.5 px-3 py-1.5 text-[13px]"
                  style={{
                    background: current ? P5R.red : reached ? P5R.paper : '#242320',
                    clipPath: roughQuad(80 + k, 4),
                    color: current ? '#fff' : reached ? P5R.ink : P5R.greyLight,
                  }}
                >
                  <span className="w-9 shrink-0 text-[11px] font-black tabular-nums">★{k}</span>
                  <span className="flex-1 font-black">{getMasteryTitle(attrId, k)}</span>
                  {current && <span className="text-[11.5px] font-black">现在</span>}
                  {!reached && <span className="text-[11.5px] tabular-nums">还差 {mastery.toNext} pt</span>}
                </div>
              );
            })}
          </div>
        </motion.div>
      )}

      {/* 关联成就（从右飞入；横滑拖拽） */}
      <motion.div className="relative mt-4" variants={fromRight} transition={spring}>
        <div className="mb-1.5 text-[12px] font-black" style={{ color: P5R.greyLight }}>关联成就（{unlockedCount}/{related.length}）</div>
        {related.length === 0 ? (
          <div className="px-3 py-4 text-center text-[12px] font-bold" style={{ background: '#242320', clipPath: roughQuad(77, 6), color: P5R.greyLight }}>这个方向还没有专属成就</div>
        ) : (
          <div
            ref={achScrollRef}
            className="flex cursor-grab gap-2 overflow-x-auto pb-1 active:cursor-grabbing"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none', touchAction: 'pan-x' }}
            onPointerDown={(e) => {
              const el = achScrollRef.current; if (!el) return;
              achDrag.current = { down: true, startX: e.clientX, startScroll: el.scrollLeft, moved: false };
              try { el.setPointerCapture(e.pointerId); } catch { /* noop */ }
            }}
            onPointerMove={(e) => {
              const el = achScrollRef.current; if (!el || !achDrag.current.down) return;
              const dx = e.clientX - achDrag.current.startX;
              if (Math.abs(dx) > 3) achDrag.current.moved = true;
              el.scrollLeft = achDrag.current.startScroll - dx;
            }}
            onPointerUp={(e) => {
              const el = achScrollRef.current; achDrag.current.down = false;
              try { el?.releasePointerCapture(e.pointerId); } catch { /* noop */ }
            }}
            onClickCapture={(e) => { if (achDrag.current.moved) { e.stopPropagation(); } }}
          >
            {related.map(({ a, icon, title, why }, ai) => (
              // 未解锁 = 纯灰实色卡（不用透明度表达状态——用户口径）
              <div key={a.id} className="flex w-[126px] shrink-0 select-none flex-col gap-1 px-3 py-2.5" style={{ background: a.unlocked ? P5R.paper : '#8f8b82', clipPath: roughQuad(90 + ai, 5) }}>
                <div className="flex items-center justify-between">
                  <IconMark icon={icon} size={20} style={{ color: P5R.ink }} />
                  <span className="shrink-0 text-[11px] font-black" style={{ color: a.unlocked ? P5R.red : '#403d38' }}>{a.unlocked ? '已解锁' : '未解锁'}</span>
                </div>
                <div className="truncate text-[12px] font-black" style={{ color: P5R.ink }}>{title}</div>
                <div className="line-clamp-2 text-[11.5px] font-bold leading-tight" style={{ color: a.unlocked ? P5R.grey : '#403d38' }}>{why}</div>
              </div>
            ))}
          </div>
        )}
      </motion.div>

      {/* 返回（从左飞入；点击倒放） */}
      <motion.div className="relative mt-5" variants={fromLeft} transition={spring}>
        <button type="button" onClick={onBack} className="flex items-center gap-2 text-[15px] font-black" style={{ color: P5R.paper }}>
          <span aria-hidden className="h-0 w-0 border-y-[6px] border-y-transparent border-r-[9px]" style={{ borderRightColor: P5R.red }} />
          返回
        </button>
      </motion.div>
    </motion.div>
  );
};

// ── 页面 ────────────────────────────────────────────────────────────────────
export const DashboardP5 = () => {
  // 逐字段订阅（v2.6.5 性能整改 A2）：原来是一句无选择器的 useAppStore()，
  // 于是订阅目标是**整个 state 对象**——setState 每次都换新对象，任何一次写入
  // （记账、同步落库、战斗状态…）都会重渲染整张首页。首页是常驻页，代价最大。
  const user = useAppStore(s => s.user);
  const activities = useAppStore(s => s.activities);
  const achievements = useAppStore(s => s.achievements);
  const skills = useAppStore(s => s.skills);
  const attributes = useAppStore(s => s.attributes);
  const settings = useAppStore(s => s.settings);
  const setCurrentPage = useAppStore(s => s.setCurrentPage);
  const anim = useBoldness();
  const [dossierAttr, setDossierAttr] = useState<AttributeId | null>(null);
  const [decayedAttrs, setDecayedAttrs] = useState<AttributeId[]>([]);
  const [starRipples, setStarRipples] = useState<{ id: number; x: number; y: number }[]>([]);
  const starSectionRef = useRef<HTMLDivElement>(null);
  const { note } = useGreeting(user?.name ?? '');
  const today = useToday(), starter = useStarter(), greeted = useHomeHas('greet'), arranged = useFlow().home !== null;

  // ── 逆流：进入首页执行衰减；预警 false→true 沿仪式组跳回第一页 ────────────
  useDailyDecay(setDecayedAttrs);

  // 星角方位定序（顶=知识 → 顺时针 胆量/灵巧/温柔/魅力），与 store 属性顺序解耦
  const version = useCopyVersion();
  const starItems: StarItem[] = useMemo(() => {
    void version; // 换了主题包，等级称号要重取
    const order: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];
    const byId = new Map(attributes.map((a) => [a.id as AttributeId, a]));
    return order
      .map((id) => byId.get(id))
      .filter((a): a is NonNullable<typeof a> => !!a)
      .map((a) => {
        const th = settings.levelThresholds?.length ? settings.levelThresholds : a.levelThresholds;
        const id = a.id as AttributeId;
        const stars = a.level >= (th.length || 5) ? (masteryOf(a.points, th, resolveLevelDifficulty(settings))?.stars ?? 0) : 0;
        return {
          id,
          name: settings.attributeNames[id] || a.displayName,
          level: a.level,
          maxLevel: th.length || 5,
          stars,
          title: stars > 0 ? getMasteryTitle(id, stars) : getAttributeLevelTitle(settings.attributeLevelTitles, id, a.level),
        };
      });
  }, [attributes, settings, version]);

  // 六格统计（2×3 表格卡——p5-dashboard 设计稿布局）
  const stats = useMemo(() => {
    const totalPoints = attributes.reduce((s, a) => s + (a.points ?? 0), 0);
    const uniqueDays = new Set(activities.map((a) => toLocalDateKey(new Date(a.date)))).size;
    return {
      totalPoints,
      maxStreak: calcMaxStreak(streakDates(activities)),
      totalActivities: activities.length,
      unlockedAchievements: achievements.filter((a) => a.unlocked).length,
      unlockedSkills: skills.filter((s) => s.unlocked).length,
      uniqueDays,
    };
  }, [attributes, activities, achievements, skills]);

  const go = (page: string) => {
    triggerNavFeedback();
    setCurrentPage(page);
  };

  const enter = (delay: number) => ({
    initial: anim ? { opacity: 0, y: 26 } : false,
    animate: { opacity: 1, y: 0 },
    transition: { type: 'spring' as const, stiffness: 260, damping: 26, delay, opacity: { duration: 0.01, delay } },
  });

  // 首页的几块。没人排过就照 plain 的先后；自己排过、或者主题包排过，由 HomeStack 按那份摆
  const parts: HomeParts = {
    greet: <PinnedGoal className="mt-5" />,
    // 第 38 批 bb：年终总结（12/24～1/31，看过就收起）
    year: <HomeYearCard className="relative mt-6" />,
    start: starter && <motion.div {...enter(0.2)}><StarterSection st={starter} className="mt-7" /></motion.div>,
    // ── 今日任务：P5 人格名单那样的错边黑底，红块衬在后面 ──
    today: (!starter || today.list.length > 0) && (
      <motion.section className="relative mt-7" aria-label="今日任务" {...enter(0.22)}>
        <P5Dots className="absolute" style={{ right: 0, top: -14, width: 80, height: 70, zIndex: -1 }} color="#4a4741" />
        <div className="flex items-center justify-between px-1">
          <P5Wedge tone="ink">今日任务</P5Wedge>
          <button
            type="button"
            onClick={() => go('todos')}
            className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p5-red,#c00008)]"
            aria-label="打开任务页"
          >
            <P5Chip tone="ink" rot={1.5}>
              {today.total > 0 ? (
                <span className="tabular-nums">{today.done} / {today.total}</span>
              ) : '暂无'}
            </P5Chip>
          </button>
        </div>

        <div className="mt-1.5"><TodayList today={today} onAdd={() => go('todos')} /></div>
      </motion.section>
    ),
    // 第 38 批 kk：手机记到的步数和运动，问一句要不要记
    hints: <motion.div {...enter(0.25)}><HealthHints /></motion.div>,
    // ──「今日仪式」红横幅轮播 ──
    rites: <Rituals frame={(cards) => <motion.section className="mt-7" aria-label="今日仪式" {...enter(0.28)}>{cards}</motion.section>} />,
    // ── 人格星象：黑面板 + 灰星点轨雷达 ──
    growth: (
      <>
        <motion.section className="relative mt-7" aria-label="人格星象" {...enter(0.34)}>
          <P5Panel seed={71} jag={7} frame={2.5} keyline={0} face={P5R.panel} frameColor={P5R.paper} shadow={{ x: 5, y: 7, color: 'rgba(var(--p5-red-rgb,192,0,8),0.5)' }} bodyClassName="pb-2">
            {/* 面板角饰（裁在面板形内）：暗红角斜块 + 半调 + 右缘红爆炸星 */}
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" style={{ clipPath: roughQuad(71.57, 5) }}>
              <P5Slab color="#1c1c1c" seed={72} rot={-16} style={{ left: -50, top: -40, width: 170, height: 120 }} />
              <P5Dots className="absolute" style={{ left: 0, top: 40, width: 70, height: 90 }} color="#4a4741" />
              {/* 展开档案时，右缘这颗爆炸星正好垫在成就卡后面：先滑出去，收回来再进来 */}
              <div className="absolute transition-transform duration-300" style={{ right: -56, bottom: 26, transform: dossierAttr ? 'translateX(84px)' : 'none' }}>
                <P5Burst size={130} seed={7} fill={P5R.red} ring={P5R.paper} />
              </div>
              <P5Slab color="#161616" seed={73} rot={9} style={{ right: -40, bottom: -30, width: 150, height: 100 }} />
            </div>

            <div className="relative flex items-start justify-between px-2.5 pt-2.5">
              <P5Wedge tone="paper" rot={-1} keyline={false}>人格星象</P5Wedge>
              <P5Chip tone="red" rot={1.2} onClick={() => go('statistics')} ariaLabel="打开详细统计" className="mt-1 mr-1 !px-3 !py-1.5">
                详细统计 <span aria-hidden className="ml-0.5">→</span>
              </P5Chip>
            </div>

            {/* 五角星 ⇄ 档案：共存 + 纯位移切换（P3 框架同款交互）。
                min-h 必须 ≥ 雷达总高（svg 348 + 上下 padding 92），否则 absolute 星层底部标签被裁 */}
            <div ref={starSectionRef} className="relative min-h-[458px] overflow-clip">
              <motion.div
                className="absolute inset-x-0 top-0 z-0"
                animate={dossierAttr ? { scale: 1.4, rotate: -118, x: '12%', y: '14%', opacity: 0.1 } : { scale: 1, rotate: 0, x: '0%', y: '0%', opacity: 1 }}
                transition={{ type: 'spring', stiffness: 190, damping: 24 }}
                style={{ transformOrigin: 'center', pointerEvents: dossierAttr ? 'none' : 'auto' }}
              >
                <StarRadarP5
                  items={starItems}
                  onSelect={(id, e) => {
                    const rect = starSectionRef.current?.getBoundingClientRect();
                    if (rect) setStarRipples((rs) => [...rs, { id: Date.now(), x: e.clientX - rect.left, y: e.clientY - rect.top }]);
                    setDossierAttr(id);
                  }}
                  showLabels={!dossierAttr}
                />
              </motion.div>
              <motion.div
                className="relative z-10 overflow-hidden"
                initial={false}
                animate={{ height: dossierAttr ? 'auto' : 0 }}
                transition={{ duration: 0.34, ease: [0.3, 0, 0.2, 1] }}
              >
                <AnimatePresence>
                  {dossierAttr && (
                    <AttrDetailInlineP5
                      key={dossierAttr}
                      attrId={dossierAttr}
                      level={starItems.find((it) => it.id === dossierAttr)?.level ?? 1}
                      onBack={() => setDossierAttr(null)}
                    />
                  )}
                </AnimatePresence>
              </motion.div>
              {/* 点击波纹（红圈） */}
              <AnimatePresence>
                {starRipples.map((rp) => (
                  <motion.span
                    key={rp.id}
                    aria-hidden
                    className="pointer-events-none absolute z-30 rounded-full"
                    style={{ left: rp.x, top: rp.y, border: `3px solid ${P5R.red}` }}
                    initial={{ width: 16, height: 16, x: '-50%', y: '-50%', opacity: 0.9 }}
                    animate={{ width: 250, height: 250, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.6, ease: 'easeOut' }}
                    onAnimationComplete={() => setStarRipples((rs) => rs.filter((r) => r.id !== rp.id))}
                  />
                ))}
              </AnimatePresence>
            </div>
          </P5Panel>
        </motion.section>

        {/* ── 2×3 统计表格卡（设计稿：黑细线分格，数字红/橙/黑）── */}
        <motion.div className="relative mt-6" {...enter(0.4)}>
          <P5Panel seed={81} jag={9} frame={4} shadow={{ x: 5, y: 6 }} bodyClassName="px-2 py-1">
            {/* 左右灰星水印 */}
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" style={{ clipPath: roughQuad(81.57, 6) }}>
              <P5Star size={84} fill={P5R.paperDim} rot={-14} className="absolute -left-5 top-3" />
              <P5Star size={72} fill={P5R.paperDim} rot={12} className="absolute -right-4 top-6" />
            </div>
            <div className="relative grid grid-cols-3">
              {[
                { v: stats.totalPoints, label: '累计点数', color: P5R.redHot },
                { v: stats.maxStreak, label: '最长连续天', color: P5R.redHot },
                { v: stats.totalActivities, label: '总记录数', color: P5R.redHot },
                { v: stats.unlockedAchievements, label: '成就已解锁', color: P5R.orange },
                { v: stats.unlockedSkills, label: '技能已解锁', color: P5R.ink },
                { v: stats.uniqueDays, label: '记录天数', color: P5R.ink },
              ].map((s, i) => (
                <div
                  key={s.label}
                  className="flex flex-col items-center gap-1 px-1 py-3"
                  style={{
                    borderLeft: i % 3 !== 0 ? `2px solid ${P5R.ink}` : undefined,
                    borderTop: i >= 3 ? `2px solid ${P5R.ink}` : undefined,
                  }}
                >
                  <span className="text-[27px] font-black leading-none tabular-nums" style={{ color: s.color, fontFamily: P5_TITLE_FONT }}>{s.v}</span>
                  <span className="text-center text-[11.5px] font-black leading-tight" style={{ color: P5R.ink }}>{s.label}</span>
                </div>
              ))}
            </div>
          </P5Panel>
        </motion.div>
      </>
    ),
  };

  return (
    // 页面壳不裁任何方向：早年的 overflow-hidden 把上探/侧探的装饰（-top-4 红斜块、
    // 负偏移的星）在**内容盒边缘**切平——顶部一刀、左右距屏缘 16px 各一刀，就是
    // "装饰被最外层边框裁切"。出血的兜底在 App 的 <main>（overflow-x:clip，裁在
    // **屏幕边缘**且不建滚动容器），页面壳再裁一遍纯属有害。
    <P5RPage>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative pb-6">
        {/* ── 页头：拼贴标题 + 红星爆炸背景 + 日期纸卡 ── */}
        <header className="relative pt-3">
          {/* 头部局部装饰（沉底）：红斜块 + 爆炸星 + 半调 */}
          <div aria-hidden className="pointer-events-none absolute -inset-x-4 -top-4 h-[300px]" style={{ zIndex: -1 }}>
            <P5Slab color={P5R.red} seed={51} rot={-7} style={{ left: -36, top: -20, width: 250, height: 180 }} />
            <P5Slab color={P5R.redDeep} seed={52} rot={12} style={{ left: 90, top: 60, width: 200, height: 160 }} />
            <svg viewBox="0 0 100 100" className="absolute" style={{ left: -30, top: 20, width: 240, height: 240 }} aria-hidden>
              <polygon points={starPts(50, 50, 50, -90 + 14)} fill={P5R.red} opacity={0.92} />
            </svg>
            <P5Dots className="absolute" style={{ left: 8, top: 0, width: 90, height: 90 }} color="#000000" />
            {/* 灰斜块（v2.7.0.5 归位）：right:100 把它推到了页头**中间**（容器右缘再往里
                100px，375 屏上落在 x≈171~291），观感像块游离的补丁。改 right:-28 让它
                贴住右缘并探出屏外，由 main 的 overflow-x:clip 自然切掉一角——与页头其他
                出血装饰（左侧红斜块 left:-36）同一口径。 */}
            <P5Slab color={P5R.grey} seed={53} rot={20} style={{ right: -28, top: -30, width: 120, height: 90 }} />
            {/* 暗红同心五角星（用户拍板落位）：标题字正下方第一层——装饰层内画在最后
                压过红方块群，仅被拼贴标题字（内容层）盖住；暗红叠在红斜块上同心环才读得出 */}
            <P5Star size={128} fill={P5R.redDeep} ring={P5R.ink} ring2="var(--p5-paper, #f0e9df)" rot={-10} className="absolute" style={{ left: 14, top: 20 }} />
          </div>

          <FitRow designWidth={HEAD_DESIGN_W} className="flex items-start justify-between">
            {/* 拼贴大字「靛蓝色房间」（五块瓷砖异色穿插，配色循环沿用稿上口径） */}
            <div className="min-w-0 pt-1">
              {/* 最后一块「间」和日期的「12」之间留一条缝：贴在一起时两边都读不清 */}
              <P5Collage
                size={38}
                gap={3}
                rows={3}
                tiles={[
                  { ch: '靛', bg: P5R.red, fg: P5R.ink, rot: -4, dy: 0 },
                  { ch: '蓝', bg: P5R.paper, fg: P5R.ink, rot: 2.5, dy: 9 },
                  { ch: '色', bg: P5R.paper, fg: P5R.grey, rot: -2, dy: 3 },
                  { ch: '房', bg: P5R.ink, fg: P5R.greyLight, rot: 3, dy: 11 },
                  { ch: '间', bg: P5R.red, fg: P5R.white, rot: -2.6, dy: 5 },
                ]}
              />
              <div className="mt-3 pl-6">
                <P5SubBar max={200} segs={latinName().split(' ').map((w, i) => ({ t: w, c: i ? P5R.white : P5R.red }))} />
              </div>
              {/* 问候：白纸条黑字，贴在标题下面 */}
              {greeted && <p className="ml-3 mt-2.5 inline-block max-w-[262px] -rotate-1 px-3 py-1.5 text-[14px] font-black leading-tight" style={{ background: P5R.paper, color: P5R.ink, clipPath: roughQuad(77, 3) }}>{note}</p>}
            </div>

            <DateCard className="-mt-1 shrink-0" />
          </FitRow>

          {/* 排过首页的：置顶目标归 greet 那一块，由 HomeStack 摆 */}
          {!arranged && parts.greet}
        </header>

        <HomeStack parts={parts} plain={<>{parts.year}{parts.start}{parts.today}{parts.hints}{parts.rites}{parts.growth}</>} />

        {/* ── 弹窗 / Toast 族 ── */}
        <DecayNotice attrs={decayedAttrs} onClose={() => setDecayedAttrs([])} />

        {/* 读屏可达的问候（视觉由拼贴标题承担） */}
        <h2 className="sr-only">{user?.name ? `${user.name}的靛蓝色房间` : '靛蓝色房间'}</h2>
      </motion.div>
    </P5RPage>
  );
};
