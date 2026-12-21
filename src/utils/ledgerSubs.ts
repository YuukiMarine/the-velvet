/**
 * ledgerSubs.ts — 「细分」那一排标签的排法（第 38 批 s），纯逻辑。
 *
 * 细分存在 entry.category 里，是一串自由文字；用户加过的存在 settings.ledgerCategories（一张总表，不分类别）。
 * 以前点开就是那张总表：选「交通」也会看到「早餐」。现在按类别给：
 *   这一类里用过的（最近用的在前）→ 这一类的常见细分 → 用户加过、但还没在别的类别里用过的。
 */
import type { LedgerEntry, LedgerExpenseType } from '@/types';

/** 每一类先摆上的几个常见细分；用户没用过也能直接点 */
export const SUB_PRESETS: Record<LedgerExpenseType, readonly string[]> = {
  food: ['早餐', '午饭', '晚饭', '外卖', '咖啡'],
  transport: ['地铁', '公交', '打车', '火车', '加油'],
  shopping: ['衣服', '日用', '数码', '网购'],
  fun: ['电影', '游戏', '聚会', '会员'],
  home: ['房租', '水电', '话费', '物业'],
  study: ['网课', '书', '考试', '文具'],
  other: ['医疗', '人情', '宠物'],
};

const clean = (s?: string) => (s ?? '').trim();

/**
 * @param entries  全部流水
 * @param saved    用户加过的细分（settings.ledgerCategories）
 * @param current  表单里现在选着的（不在任何来源里也要露出来，否则看不出选了什么）
 */
export function subChoices(
  type: LedgerExpenseType, entries: readonly LedgerEntry[], saved: readonly string[] = [], current = '', max = 14,
): string[] {
  // 名字 → 最近一次用它的日期；同时记下它在别的类别里出现过没有
  const here = new Map<string, string>();
  const elsewhere = new Set<string>();
  for (const e of entries) {
    if (e.direction !== 'expense') continue;
    const c = clean(e.category);
    if (!c) continue;
    if ((e.type ?? 'other') !== type) { elsewhere.add(c); continue; }
    const seen = here.get(c);
    if (!seen || e.date > seen) here.set(c, e.date);
  }
  const used = [...here.entries()].sort((a, b) => (a[1] === b[1] ? 0 : a[1] < b[1] ? 1 : -1)).map(([c]) => c);
  const out: string[] = [];
  const push = (c: string) => { if (c && !out.includes(c)) out.push(c); };
  used.forEach(push);
  SUB_PRESETS[type].forEach(push);
  for (const c of saved) { const v = clean(c); if (v && !elsewhere.has(v)) push(v); }
  const cut = out.slice(0, max);
  const cur = clean(current);
  if (cur && !cut.includes(cur)) cut.unshift(cur);
  return cut;
}
