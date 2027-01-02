/**
 * DashboardP3 —— 蓝主题（p3 频道）首页，p3-redraw/p3-dashboard-reference-v3.png 1:1。
 *
 * 自上而下：幽灵字 → 大黑斜体标题 + 青洋红句点 → 蓝色问候副题 → 日期牌（home/DateCard：P3R 右上角那片海浪）
 * → 今日任务（home/TodayList：P3R 歌单那样的深蓝板）→ 今日仪式 → 人格指数（五角星：角长 = 等级）→ 统计条。
 *
 * 旧首页功能区块按用户裁决全部回归、以 P3R 语言重制（不照搬旧样式）：
 * 钉选宣言卡三态 / 任务列表可直接打卡（TodoCompleteModal）/「今日仪式」StackCarousel
 * （逆流预警 + 星象 + 治疗终端 + 逆影战场）/ 斜界引力线 / 逆流衰减弹窗 / 临期 Toast /
 * 终端 24h 限时任务卡。数据逻辑与 Dashboard.tsx 同源，口径零改动。
 */
import { useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAppStore, toLocalDateKey } from '@/store';
import type { AttributeId } from '@/types';
import { P3R, P3RPage, GhostWords, SectionMark, TitlePeriod, TitleTri, slantClip } from '@/components/p3r/kit';
import { DecayNotice } from '@/components/dashboard/DecayNotice';
import { useDailyDecay } from '@/components/dashboard/useDailyDecay';
import { ClassicDate } from '@/components/classic/ClassicDate';
import { DateCard } from '@/components/home/DateCard';
import { HomeStack, useHomeHas } from '@/components/flow/HomeStack';
import type { HomeParts } from '@/components/flow/HomeStack';
import { PinnedGoal } from '@/components/home/PinnedGoal';
import { Rituals } from '@/components/home/Rituals';
import { TodayList, useToday } from '@/components/home/TodayList';
import { StarterSection, useStarter } from '@/components/home/Starter';
import { useGreeting } from '@/components/home/greetings';
import { getAttributeLevelTitle, getMasteryTitle } from '@/utils/attributeLevelTitles';
import { masteryOf } from '@/utils/levels';
import { resolveLevelDifficulty } from '@/utils/levelDifficulty';
import { calcMaxStreak, streakDates } from '@/utils/streak';
import { triggerNavFeedback } from '@/utils/feedback';
import { HomeYearCard } from '@/components/annual/HomeYearCard';
import { HealthHints } from '@/components/health/HealthHints';
import { StarChartP3, type StarItem } from '@/components/StarChartP3';
import { copyText, fitName, latinName, useCopyVersion } from '@/i18n/core';
import { toAward } from '@/components/awards/awards';
import { IconMark } from '@/ui/Mark';
import { ChannelScope, useClassic } from '@/ui/useUiChannel';

/**
 * 页头三角蒙版染字（手稿四稿）：与底衬 TitleTri 同形状同位置的暗红三角，作为标题字的
 * 蒙版——被三角覆盖到的字变暗红，三角自身在字外不显形。实现走 background-clip:text：
 * 克隆字层的背景 = 此 SVG（路径同 kit TitleTri：M2 32 L296 6 L70 74；底衬的 rotate(-1deg)
 * 直接烘进 path transform），背景只透过字形可见。底角/左角溢出 viewBox 的部分本就没有
 * 字形可染，裁掉零损失。改 TitleTri 形状或姿态时此处需同步。染色取 #0e3a63——
 * 比标题藏青 #021c36 稍浅一档的蓝（v2.7.0.2e 用户口径；此前的暗红 #7a1c36 弃用）；
 * 旋转/偏移与底衬八稿等效变换（translate(-1.6,-6.9) rotate(3°)）对应：旋转烘进
 * path，平移并进 backgroundPosition。粉皮换成深玫瑰（index.css 的 --p3-title / --p3-title-tri）。
 */
const TRI_MASK_URI = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 60' preserveAspectRatio='none'%3E%3Cpath d='M2 32 L296 6 L70 74 Z' transform='rotate(3 150 30)' fill='%230e3a63'/%3E%3C/svg%3E")`;

// 星象仪本体已提取为共享件 components/StarChartP3（FS2.2）：
// 自定义主题的旧星象过时，改用同一个组件 + 中性调色板，两边从此同源。

/**
 * AttrDetailInline —— 点击维度后「原地展开」的属性详情（替代 AttributeDossier 弹窗）：
 * 属性名放大移入最左 + 背景大五角星旋转放大填深蓝纯色 + 进度/称号阶梯/关联成就逐条淡入；
 * 再点「返回」由 AnimatePresence 反向倒放回五角星。数据逻辑与 AttributeDossier 同源。
 */
const AttrDetailInline = ({ attrId, level: fallbackLevel, onBack }: { attrId: AttributeId; level: number; onBack: () => void }) => {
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

  // 纯位移进出（无淡入淡出）：属性名/返回从左飞入，数据从右飞入；exit 反向倒放
  const container = {
    show: { transition: { staggerChildren: 0.06, delayChildren: 0.03 } },
    hide: { transition: { staggerChildren: 0.05, staggerDirection: -1 as const } },
  };
  const fromLeft = { hide: { x: '-116%' }, show: { x: '0%' } };
  const fromRight = { hide: { x: '118%' }, show: { x: '0%' } };
  const spring = { type: 'spring' as const, stiffness: 250, damping: 26 };

  return (
    <motion.div
      className="relative z-10 cursor-pointer pt-1 pb-2"
      onClick={onBack}
      variants={container}
      initial="hide"
      animate="show"
      exit="hide"
    >
      {/* 属性名大字 + Lv（进：曲线位移+缩放到左上；退：渐隐——避免曲线倒放卡顿） */}
      <motion.div
        className="relative origin-top-left"
        initial={{ x: '34%', y: 44, scale: 0.56 }}
        animate={{ x: ['34%', '9%', '0%'], y: [44, -10, 0], scale: [0.56, 0.94, 1], transition: { duration: 0.5, ease: [0.4, 0, 0.2, 1], times: [0, 0.58, 1] } }}
        exit={{ opacity: 0, transition: { duration: 0.2 } }}
      >
        <div className="text-[52px] font-black italic leading-none" style={{ color: P3R.ink, fontFamily: '"Noto Sans SC Black", "Velvet Sans SC", sans-serif' }}>{name}</div>
        <div className="mt-2.5 flex items-center gap-2.5">
          <span className="relative inline-flex items-baseline gap-1 px-4 py-1" style={{ clipPath: slantClip(8), background: P3R.blue, color: P3R.on }}>
            <span className="text-[11px] font-black tracking-wider opacity-85">LV</span>
            <span className="text-[20px] font-black italic leading-none tabular-nums">{level}{stars > 0 && <span className="ml-0.5 text-[11px] not-italic">★{stars}</span>}</span>
            <span aria-hidden className="absolute -bottom-[2px] right-1 h-[5px] w-[12px]" style={{ background: P3R.magenta, clipPath: 'polygon(30% 0, 100% 0, 70% 100%, 0 100%)' }} />
          </span>
          <span className="text-[16px] font-black" style={{ color: P3R.ink }}>{curTitle}</span>
          <span className="ml-auto text-[12px] font-bold tabular-nums" style={{ color: P3R.grey }}>{points} pt</span>
        </div>
      </motion.div>

      {/* 进度（从右飞入） */}
      <motion.div className="relative mt-4" variants={fromRight} transition={spring}>
        <div className="mb-1 flex items-baseline justify-between text-[11px] font-black" style={{ color: P3R.blue }}>
          <span>{progressLabel}</span>
          <span className="tabular-nums">{progressValue}</span>
        </div>
        <div className="relative h-[10px] w-full overflow-hidden" style={{ background: 'rgba(var(--p3r-wash, 207,234,246), 0.85)', clipPath: slantClip(3) }}>
          <div className="absolute inset-y-0 left-0" style={{ width: `${progress * 100}%`, background: `linear-gradient(90deg, ${P3R.blue}, ${P3R.cyan})`, clipPath: slantClip(3) }} />
        </div>
      </motion.div>

      {/* 称号阶梯（从右飞入） */}
      <motion.div className="relative mt-4" variants={fromRight} transition={spring}>
        <div className="mb-1.5 text-[12px] font-black" style={{ color: P3R.inkSoft }}>称号阶梯</div>
        <div className="space-y-1">
          {Array.from({ length: lvlMax }, (_, i) => {
            const lv = i + 1;
            const reached = level >= lv;
            const current = level === lv;
            return (
              <div key={lv} className="flex items-center gap-2.5 px-3 py-1.5 text-[13px]" style={{ background: current ? P3R.blue : reached ? 'rgba(var(--p3r-wash, 207,234,246), 0.7)' : 'transparent', clipPath: current || reached ? slantClip(6) : undefined, color: current ? P3R.on : reached ? P3R.ink : P3R.grey }}>
                <span className="w-9 shrink-0 text-[11px] font-black tabular-nums">Lv.{lv}</span>
                <span className="flex-1 font-bold">{getAttributeLevelTitle(settings.attributeLevelTitles, attrId, lv)}</span>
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
          <div className="mb-1.5 text-[12px] font-black" style={{ color: P3R.inkSoft }}>精通 · 每 {mastery.step} 点一颗星</div>
          <div className="space-y-1">
            {Array.from({ length: stars + 1 }, (_, k) => k + 1).map((k) => {
              const reached = k <= stars;
              const current = k === stars && reached;
              return (
                <div key={k} className="flex items-center gap-2.5 px-3 py-1.5 text-[13px]" style={{ background: current ? P3R.blue : reached ? 'rgba(var(--p3r-wash, 207,234,246), 0.7)' : 'transparent', clipPath: current || reached ? slantClip(6) : undefined, color: current ? P3R.on : reached ? P3R.ink : P3R.grey }}>
                  <span className="w-9 shrink-0 text-[11px] font-black tabular-nums">★{k}</span>
                  <span className="flex-1 font-bold">{getMasteryTitle(attrId, k)}</span>
                  {current && <span className="text-[11.5px] font-black">现在</span>}
                  {!reached && <span className="text-[11.5px] tabular-nums">还差 {mastery.toNext} pt</span>}
                </div>
              );
            })}
          </div>
        </motion.div>
      )}

      {/* 关联成就（从右飞入） */}
      <motion.div className="relative mt-4" variants={fromRight} transition={spring}>
        <div className="mb-1.5 text-[12px] font-black" style={{ color: P3R.inkSoft }}>关联成就（{unlockedCount}/{related.length}）</div>
        {related.length === 0 ? (
          <div className="px-3 py-4 text-center text-[12px] font-semibold" style={{ background: 'rgba(var(--p3r-wash, 207,234,246), 0.5)', clipPath: slantClip(8), color: P3R.grey }}>这个方向还没有专属成就</div>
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
            {related.map(({ a, icon, title, why }) => (
              <div key={a.id} className="flex w-[124px] shrink-0 select-none flex-col gap-1 px-3 py-2.5" style={{ background: a.unlocked ? 'rgba(var(--p3r-cyan-rgb, 53,209,232), 0.14)' : 'rgba(var(--p3r-wash, 207,234,246), 0.4)', clipPath: slantClip(8), opacity: a.unlocked ? 1 : 0.72 }}>
                <div className="flex items-center justify-between">
                  <IconMark icon={icon} size={20} style={{ color: P3R.ink }} />
                  <span className="shrink-0 text-[11px] font-black" style={{ color: a.unlocked ? P3R.magenta : P3R.grey }}>{a.unlocked ? '已解锁' : '未解锁'}</span>
                </div>
                <div className="truncate text-[12px] font-black" style={{ color: P3R.ink }}>{title}</div>
                <div className="line-clamp-2 text-[11.5px] font-semibold leading-tight" style={{ color: P3R.grey }}>{why}</div>
              </div>
            ))}
          </div>
        )}
      </motion.div>

      {/* 返回（从左飞入；点击倒放） */}
      <motion.div className="relative mt-5" variants={fromLeft} transition={spring}>
        <button type="button" onClick={onBack} className="flex items-center gap-2 text-[15px] font-black" style={{ color: P3R.blue }}>
          <span aria-hidden className="h-0 w-0 border-y-[6px] border-y-transparent border-r-[9px]" style={{ borderRightColor: P3R.blue }} />
          返回
        </button>
      </motion.div>
    </motion.div>
  );
};

// ── 页面 ────────────────────────────────────────────────────────────────────
export const DashboardP3 = () => {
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
  const [dossierAttr, setDossierAttr] = useState<AttributeId | null>(null);
  const [decayedAttrs, setDecayedAttrs] = useState<AttributeId[]>([]);
  // 五维点击波纹：状态放在维度区（不在会被旋转/淡出的星层内），才看得见
  const [starRipples, setStarRipples] = useState<{ id: number; x: number; y: number }[]>([]);
  const starSectionRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const { note } = useGreeting(user?.name ?? '');
  const today = useToday(), starter = useStarter();

  // ── 逆流：进入首页执行衰减；预警条 false→true 沿触发仪式组跳回第一页（同 Dashboard）──
  useDailyDecay(setDecayedAttrs);

  // 星角方位按设计稿定序（顶=知识 → 顺时针 胆量/灵巧/温柔/魅力），与 store 内属性顺序解耦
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

  // 六格统计（口径同 Dashboard）
  const stats = useMemo(() => {
    const totalPoints = attributes.reduce((s, a) => s + (a.points ?? 0), 0);
    const totalLevel = attributes.reduce((s, a) => s + (a.level ?? 0), 0);
    const uniqueDays = new Set(activities.map((a) => toLocalDateKey(new Date(a.date)))).size;
    return {
      totalPoints,
      totalLevel,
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

  const nameK = fitName(copyText('靛蓝色房间'), '靛蓝色房间');
  // 朴素界面：这一页照 V2.8.6 那版蓝色界面，日期、宣告条、任务板、仪式卡换回当时的样子（components/classic）
  const classic = useClassic(), greeted = useHomeHas('greet');

  // 首页的几块。没人排过就照 plain 的先后；自己排过、或者主题包排过，由 HomeStack 按那份摆
  const parts: HomeParts = {
    greet: <PinnedGoal className="mt-5" />,
    // 第 38 批 bb：年终总结（12/24～1/31，看过就收起）
    year: classic ? <ChannelScope.Provider value="p3"><HomeYearCard className="mt-5" /></ChannelScope.Provider> : <HomeYearCard className="mt-5" />,
    start: starter && <StarterSection st={starter} className="mt-7" />,
    // ── 今日任务（白斜卡列表：直接打卡；接入 CTA 探出右缘）──
    today: (!starter || today.list.length > 0) && (
      <section className="mt-7" aria-label="今日任务">
        <SectionMark
          tri
          title="今日任务"
          meta={
            <button type="button" onClick={() => go('todos')} className="flex items-baseline gap-1.5 text-[14px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p3r-blue,#1b57ff)]" style={{ color: classic ? P3R.blue : P3R.cyan }} aria-label="打开任务页">
              {today.total > 0 && (
                <span className="font-black italic tabular-nums">
                  {today.done}<span className="mx-0.5" style={{ color: P3R.grey }}>/</span>{today.total}
                </span>
              )}
              <span aria-hidden>›</span>
            </button>
          }
        />
        <div className={classic ? 'cl-board mt-3' : 'mt-2.5'}>
          <TodayList today={today} onAdd={() => go('todos')} />
          {classic && today.total > 0 && <i aria-hidden className="cl-meter"><u style={{ transform: `scaleX(${today.done / today.total})` }} /></i>}
        </div>
      </section>
    ),
    // 第 38 批 kk：手机记到的步数和运动，问一句要不要记
    hints: <HealthHints />,
    // ──「今日仪式」横滑组（逆流预警[条件] / 星象 / 治疗终端[条件] / 逆影战场[条件]）──
    rites: <Rituals className="mt-3" frame={(cards) => (
      <section className="mt-7" aria-label="今日仪式">
        <SectionMark tri title="今日仪式" meta={<span className="text-[11px] font-bold" style={{ color: P3R.grey }}>滑动切换</span>} />
        {/* 全局裁决（2026-07-12）：仪式卡撑满一屏 + 自动轮播（第二张不再探出一截） */}
        {cards}
      </section>
    )} />,
    // ── 人格指数（数据驱动五角星）──
    growth: (
      <>
        <section className="mt-7" aria-label="人格指数">
          <SectionMark
            tri
            title="人格指数"
            meta={
              <button type="button" onClick={() => go('statistics')} className="text-[14px] font-bold" style={{ color: classic ? P3R.blue : P3R.cyan }}>
                详细统计 <span aria-hidden>›</span>
              </button>
            }
          />
          {/* 五角星 ⇄ 详情：共存 + 纯位移切换（不淡入淡出，像游戏 UI 移动位置）
              星 absolute 浮在顶层、详情相对流撑开高度（内容不被裁），父只裁水平飞入 */}
          <div ref={starSectionRef} className="relative min-h-[374px] overflow-clip">
            {/* 五角星层：选中时旋转 + 放大成深蓝大星背景（移动，非淡出；填充随 opacity 沉为衬底） */}
            <motion.div
              className="absolute inset-x-0 top-2 z-0"
              animate={dossierAttr ? { scale: 1.42, rotate: -122, x: '14%', y: '16%', opacity: 0.16 } : { scale: 1, rotate: 0, x: '0%', y: '0%', opacity: 1 }}
              transition={{ type: 'spring', stiffness: 190, damping: 24 }}
              style={{ transformOrigin: 'center', pointerEvents: dossierAttr ? 'none' : 'auto' }}
            >
              <StarChartP3
                items={starItems}
                onSelect={(id, e) => {
                  const rect = starSectionRef.current?.getBoundingClientRect();
                  if (rect) setStarRipples((rs) => [...rs, { id: Date.now(), x: e.clientX - rect.left, y: e.clientY - rect.top }]);
                  setDossierAttr(id);
                }}
                showLabels={!dossierAttr}
              />
            </motion.div>
            {/* 详情层：选中时字段从两侧滑入（纯位移 stagger，返回倒放）。
                外层高度动画：展开 0→auto / 收合 auto→0 与内部倒放同播——
                否则详情 exit 播完瞬间卸载,区块从高位直接跳回 344,底部先空一截再卡回（用户上报） */}
            <motion.div
              className="relative z-10 overflow-hidden"
              initial={false}
              animate={{ height: dossierAttr ? 'auto' : 0 }}
              transition={{ duration: 0.34, ease: [0.3, 0, 0.2, 1] }}
            >
              <AnimatePresence>
                {dossierAttr && (
                  <AttrDetailInline
                    key={dossierAttr}
                    attrId={dossierAttr}
                    level={starItems.find((it) => it.id === dossierAttr)?.level ?? 1}
                    onBack={() => setDossierAttr(null)}
                  />
                )}
              </AnimatePresence>
            </motion.div>
            {/* 点击波纹：独立叠层(z-30)，不随星层旋转/淡出——以点击维度字位置为圆心，全不透明清晰可见 */}
            <AnimatePresence>
              {starRipples.map((rp) => (
                <motion.span
                  key={rp.id}
                  aria-hidden
                  className="pointer-events-none absolute z-30 rounded-full"
                  style={{ left: rp.x, top: rp.y, border: `3px solid ${P3R.blue}`, background: 'radial-gradient(circle, rgba(var(--p3r-cyan-rgb,53,209,232),0.4) 0%, rgba(var(--p3r-blue-rgb,27,87,255),0) 70%)' }}
                  initial={{ width: 16, height: 16, x: '-50%', y: '-50%', opacity: 0.85 }}
                  animate={{ width: 250, height: 250, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.6, ease: 'easeOut' }}
                  onAnimationComplete={() => setStarRipples((rs) => rs.filter((r) => r.id !== rp.id))}
                />
              ))}
            </AnimatePresence>
          </div>
        </section>

        {/* ── 四格统计条（累计点数/总记录数/总等级/记录天数；成就·技能已挪至详细统计页）── */}
        <div className="mt-2 grid grid-cols-4 py-3.5" style={{ clipPath: slantClip(12), background: 'var(--p3r-statstrip, rgba(207,234,246,0.75))' }}>
          {[
            { v: stats.totalPoints, label: '累计点数', color: P3R.blue },
            { v: stats.totalActivities, label: '总记录数', color: P3R.blue },
            { v: stats.totalLevel, label: '总等级', color: P3R.blue },
            { v: stats.uniqueDays, label: '记录天数', color: P3R.blue },
          ].map((s, i) => (
            <div key={s.label} className={`flex flex-col items-center gap-1 px-1 ${i > 0 ? 'border-l' : ''}`} style={i > 0 ? { borderColor: 'var(--p3r-statstrip-div, rgba(255,255,255,0.7))' } : undefined}>
              <span className="text-[26px] font-black italic leading-none tabular-nums" style={{ color: s.color }}>{s.v}</span>
              <span className="text-center text-[11px] font-bold leading-tight" style={{ color: P3R.inkSoft }}>{s.label}</span>
            </div>
          ))}
        </div>
      </>
    ),
  };

  return (
    <P3RPage>
      <motion.div ref={rootRef} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative pb-6">
        {classic ? <>
        {/* 幽灵字（右上，随页滚动） */}
        <GhostWords words={latinName().split(' ')} className="right-[10px] top-[10px] text-right text-[58px]" />
        {/* 幽灵字（左缘竖排：顺时针 90° 贴左侧；关视差防竖排字横漂） */}
        {/* 竖排 WILD HEART：放大到 104px 并整体下移到首屏下半（用户口径"平移到屏幕底部、
            放大一些"）。rotate(90deg)+origin:left top 下，字样占的横向宽度 = 行高
            (104 × leading .86 ≈ 90px)，所以 left 必须 ≥ 90 才不被页面左缘削掉。 */}
        <GhostWords words={['WILD HEART']} className="left-[104px] top-[336px] text-[104px] whitespace-nowrap" style={{ transform: 'rotate(90deg)', transformOrigin: 'left top' }} />

        {/* ── 页头 ── */}
        <header className="relative pt-4">
          <h1
            data-vt="title"
            className="relative inline-flex items-end text-[54px] font-black italic leading-[0.95] tracking-tight"
            style={{ color: 'var(--p3-title, #021c36)', fontSize: `min(${54 * nameK}px, ${13.4 * nameK}vw)`, isolation: 'isolate' }}
          >
            靛蓝色房间
            <TitlePeriod className="mb-1.5 ml-1.5" />
            {/* 底衬三角（八稿）：七稿（绕右顶点顺 5°，等效中心平移 (-1.6,-6.9)px + 净角 4°）
                再以中心逆时针回 1°——净角 +3°；顶点连续沸腾 */}
            <TitleTri wobble style={{ left: -10, right: 30, top: 6, bottom: -8, transform: 'translate(-1.6px, -6.9px) rotate(3deg)' }} />
            {/* 三角蒙版染字层：克隆字继承 h1 全部排版（字体/斜体/字距随继承走），背景三角
                的定位与底衬 TitleTri 的 span 几何一致（left-10→bgX-10；top6+translateY5→bgY11；
                size 即 span 盒尺寸），背景只透过字形显示 → 被覆盖的字变暗红 */}
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 select-none"
              style={{
                backgroundImage: `var(--p3-title-tri, ${TRI_MASK_URI})`,
                backgroundRepeat: 'no-repeat',
                backgroundPosition: '-11.6px -0.9px',
                backgroundSize: 'calc(100% - 20px) calc(100% + 2px)',
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
                color: 'transparent',
                WebkitTextFillColor: 'transparent',
                // text-shadow 可继承：h1 的投影若漏到这层，即使字面全透明 shadow 也会
                // 全量绘制（shadow 只认字形轮廓不认填充色），一份投影字形就会盖在
                // 原字与染色区之上——必须显式关掉
                textShadow: 'none',
              }}
            >靛蓝色房间</span>
          </h1>
          {greeted && <p className="mt-2 text-[15px] font-bold" style={{ color: P3R.blue }}>{note}</p>}
          <ClassicDate />
        </header>

        </> : (
          /* 一行：左边名字和一句话，右边原作那块日期牌。大字、三角、背后的英文都不要了，让位给今天要做的事 */
          <header className="-mr-4 flex items-center justify-between gap-2 wide:-mr-8">
            <div className="min-w-0">
              <h1 data-vt="title" className="inline-flex items-end whitespace-nowrap font-black italic leading-none tracking-tight" style={{ color: P3R.ink, fontSize: `min(${30 * nameK}px, ${7.4 * nameK}vw)` }}>靛蓝色房间<TitlePeriod className="mb-0.5 ml-1" size={0.6} /></h1>
              {greeted && <p className="mt-2 truncate text-[13px] font-bold leading-tight" style={{ color: P3R.inkSoft }}>{note}</p>}
            </div>
            <DateCard />
          </header>
        )}

        <HomeStack parts={parts} plain={<>{parts.greet}{parts.year}{parts.start}{parts.today}{parts.hints}{parts.rites}{parts.growth}</>} />

        {/* ── 弹窗 / Toast 族（复用现有基座；P3R 弹窗形态属 modals 批次）── */}

        <DecayNotice attrs={decayedAttrs} onClose={() => setDecayedAttrs([])} />

        {/* 读屏可达的问候（视觉由上方标题承担） */}
        <h2 className="sr-only">{user?.name ? `${user.name}的靛蓝色房间` : '靛蓝色房间'}</h2>
      </motion.div>
    </P3RPage>
  );
};
