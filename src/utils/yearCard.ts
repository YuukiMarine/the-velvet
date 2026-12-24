/**
 * 这一年的牌（第 38 批 bb）：按这一年的数据，从大阿卡纳里挑一张最像的，再说清楚为什么。
 *
 * 不问 AI、不靠运气：同样的数据永远是同一张。每张牌各有一把尺子，量出来分数最高的那张就是。
 * 「为什么」由真实的数字拼成，挑中时一起存进 YearRecap.card——以后改了规则，那一年的牌也不会变。
 * 只挑说得出好话的：恶魔和高塔不会出现；停过很久的人是倒吊人（停过，又回来了），不是「半途而废」。
 */
import type { AttributeId } from '@/types';

export interface YearFacts {
  /** 这一年里才开始用的：从哪天算起 */
  joined?: string;
  spanDays: number;
  /** 来过几天、记了几条 */
  days: number;
  records: number;
  points: number;
  attrs: Array<{ id: AttributeId; name: string; points: number }>;
  /** 每月记了几条、加了几点 */
  monthly: number[];
  monthPoints: number[];
  /** 五个时段各写了几条（亲手写的） */
  habit?: { label: string; pct: number };
  /** 有几个晚上过了十一点还在写 */
  lateNights: number;
  /** 停得最久的一次：从哪天起停了多少天，回来以后又记了几条 */
  gap?: { from: string; days: number; after: number };
  streak: number;
  checkins: number;
  trial?: { minutes: number; passed: number };
  reached: number;
  fulfilled: number;
  draws: number;
  topDraw?: { name: string; count: number };
}

// @copy
const md = (k: string): string => `${Number(k.slice(5, 7))} 月 ${Number(k.slice(8, 10))} 日`;
// @copy
const CN = ['零', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'];

/** 46 → 四成多；50 上下 → 一半；41 → 四成 @copy */
export function shareWord(pct: number): string {
  if (pct >= 48 && pct <= 52) return '一半';
  if (pct >= 95) return '几乎所有';
  const t = Math.floor(pct / 10);
  return `${CN[t] === '两' ? '二' : CN[t]}成${pct % 10 >= 3 ? '多' : ''}`;
}

/** 五项各配一张：哪一项长得最多就是哪张 @copy */
const ATTR_CARD: Record<AttributeId, { id: string; tail: string }> = {
  knowledge: { id: 'high_priestess', tail: '很多事你没跟人提，自己先弄懂了。' },
  guts: { id: 'strength', tail: '怕也去了，这就够厉害了。' },
  dexterity: { id: 'magician', tail: '手边有什么就用什么，事情照样做成了。' },
  kindness: { id: 'empress', tail: '这一年，你把不少力气花在了别人身上。' },
  charm: { id: 'lovers', tail: '这一年，你走到人前去了，也有人朝你走过来。' },
};

interface Hit { id: string; score: number; why: string }

// @copy
export function pickYearCard(f: YearFacts): { id: string; why: string } {
  const hits: Hit[] = [];
  const add = (id: string, score: number, why: string): void => { hits.push({ id, score, why }); };
  const cap = (x: number, max: number): number => Math.max(0, Math.min(max, x));
  const ratio = f.spanDays > 0 ? f.days / f.spanDays : 0;
  const attrs = [...f.attrs].sort((a, b) => b.points - a.points);
  const top = attrs[0];
  const low = attrs[attrs.length - 1];

  // 世界：样样都走到了
  if (f.spanDays >= 300 && ratio >= 0.75 && low && low.points >= 60 && f.streak >= 30 && (f.checkins >= 100 || !!f.trial || f.reached + f.fulfilled >= 2)) {
    add('world', 96, `来了 ${f.days} 天，五项都长过了 ${Math.floor(low.points / 10) * 10} 点，最长 ${f.streak} 天没断过。一圈走完了，可以好好喘口气。`);
  }
  // 愚者：刚来的，或者只记了几条的
  if (f.records < 30 || (f.joined && f.spanDays <= 75)) {
    add('fool', 90, f.joined ? `你是 ${md(f.joined)}来的。包里没装多少东西，先走了再说。` : '记得不多，想起来就写一条。包里没装多少东西，走到哪儿算哪儿。');
  } else if (f.joined && f.spanDays <= 200) {
    add('fool', 52, `你是 ${md(f.joined)}来的，到现在记了 ${f.records} 条。包里没装多少东西，先走了再说。`);
  }
  // 星星 / 审判：愿望实现了、等的事等到了
  if (f.fulfilled >= 2) add('star', 60 + cap((f.fulfilled - 2) * 8, 30), `实现了 ${f.fulfilled} 个愿望。抬头看的那颗星，你真的走近了。`);
  if (f.reached >= 3) add('judgement', 58 + cap((f.reached - 3) * 6, 28), `数着日子等的事，等到了 ${f.reached} 件。叫到你的时候，你站起来了。`);
  // 战车：坐得住
  if (f.trial && f.trial.minutes >= 600) {
    const h = Math.floor(f.trial.minutes / 60);
    add('chariot', 50 + cap((h - 10) * 0.55, 38), `坐下来专心做事 ${h} 个小时，走满了 ${f.trial.passed} 场。方向是你自己定的，车也是你自己拉的。`);
  }
  // 太阳 / 隐者 / 月亮：在什么时候写
  if (f.habit?.label === '早上') add('sun', 64 + cap((f.habit.pct - 40) * 1.2, 28), `${shareWord(f.habit.pct)}的话写在早上。天一亮，你就已经在路上了。`);
  if (f.habit?.label === '深夜' || (f.habit?.label === '晚上' && f.habit.pct >= 45)) {
    const deep = f.habit.label === '深夜';
    add('hermit', deep ? 62 + cap((f.habit.pct - 40) * 1.2, 28) : 48 + cap((f.habit.pct - 45) * 0.9, 24),
      `${shareWord(f.habit.pct)}的话写在${deep ? '深夜' : '晚上'}${f.streak >= 14 ? `，最长一段 ${f.streak} 天没断过` : ''}。一个人提着灯，也走得很稳。`);
  }
  if (f.lateNights >= 20) add('moon', 50 + cap((f.lateNights - 20) * 0.6, 36), `有 ${f.lateNights} 个晚上，过了十一点你还在写。看不清路的时候，你也走过来了。`);
  // 死神：下半年换了个样子（只看整年都在的）
  const h1 = f.monthPoints.slice(0, 6).reduce((s, n) => s + n, 0);
  const h2 = f.monthPoints.slice(6).reduce((s, n) => s + n, 0);
  if (!f.joined && f.spanDays >= 330 && h1 >= 40 && h2 >= h1 * 2.2) {
    add('death', 56 + cap((h2 / h1 - 2.2) * 14, 24), `上半年加了 ${h1} 点，下半年加了 ${h2} 点。旧的翻过去了，新的正长着。`);
  }
  // 节制：月月都差不多
  const mean = f.monthly.reduce((s, n) => s + n, 0) / 12;
  const least = Math.min(...f.monthly);
  if (!f.joined && f.spanDays >= 330 && mean >= 10 && least >= mean * 0.6) {
    add('temperance', 60 + (least / mean - 0.6) * 60, `十二个月，每个月都记了 ${least} 条以上。不急，也没落下。`);
  }
  // 倒吊人：停过，又回来了
  if (f.gap && f.gap.days >= 40 && f.gap.after >= 15) {
    add('hanged_man', 54 + cap((f.gap.days - 40) * 0.4, 26), `${md(f.gap.from)}以后停了 ${f.gap.days} 天，后来又回来了，还记了 ${f.gap.after} 条。倒着看一会儿，再接着走。`);
  }
  // 教皇 / 皇帝：天天来、件件勾
  if (f.spanDays >= 200 && ratio >= 0.8) add('hierophant', 60 + (ratio - 0.8) * 150, `${f.spanDays} 天里来了 ${f.days} 天。规矩是自己定的，你也真照着做了。`);
  if (f.checkins >= 150) add('emperor', 48 + cap((f.checkins - 150) * 0.08, 36), `待办勾了 ${f.checkins} 次。说要做的事，你一件一件勾掉了。`);
  // 命运之轮：抽了很多次牌
  if (f.draws >= 60) {
    add('wheel_of_fortune', 44 + cap((f.draws - 60) * 0.15, 34), `你抽了 ${f.draws} 次牌${f.topDraw && f.topDraw.count >= 3 ? `，「${f.topDraw.name}」来了 ${f.topDraw.count} 次` : ''}。轮子一直在转，你也一直在看。`);
  }
  if (top && f.points > 0 && top.points > 0) {
    const share = top.points / f.points;
    // 正义：哪一头都没落下
    if (f.points >= 100 && low.points > 0 && share <= 0.27 && low.points / f.points >= 0.13) {
      add('justice', 66 + (0.27 - share) * 200, `五项长得差不多高，最多的和最少的只差 ${top.points - low.points} 点。哪一头你都没落下。`);
    }
    const c = ATTR_CARD[top.id];
    // 并列第一时不说「五项里最多」
    const tie = attrs[1] && attrs[1].points === top.points;
    add(c.id, f.points >= 30 ? 44 + cap((share - 0.25) * 120, 44) : 30, `${top.name}长了 ${top.points} 点${tie ? '' : '，五项里最多'}。${c.tail}`);
  }
  if (!hits.length) add('fool', 1, '记得不多，想起来就写一条。包里没装多少东西，走到哪儿算哪儿。');
  const best = hits.reduce((m, h) => (h.score > m.score ? h : m));
  return { id: best.id, why: best.why };
}
