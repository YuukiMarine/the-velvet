/**
 * 成就到几了、能不能领，只有 utils/achievements.ts 一份算法；名单怎么排、隐藏的露不露，在 awards/awards.ts。
 * 以前这几条规则在四处各抄一份，漏写一种条件就变成「写着已达成，点了没反应」。
 */
import { describe, expect, it } from 'vitest';
import { condText, sortAwards, toAward, wordsOf } from '@/components/awards/awards';
import { ACHIEVEMENTS } from '@/constants';
import type { Achievement } from '@/types';
import { deedCounter, isReady, isSkillReady, type Deeds } from '@/utils/achievements';

const day = (n: number) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d; };
const attr = (id: string, level: number, points = 0) => ({ id, level, points }) as Deeds['attributes'][number];
const deeds = (o: Partial<Deeds> = {}): Deeds => ({ attributes: [], activities: [], todoCompletions: [], weeklyGoals: [], confidants: [], shadows: 0, feats: [], quests: 0, starter: 0, ...o });
const award = (id: string, condition: Achievement['condition'], x: Partial<Achievement> = {}): Achievement => ({ id, title: id, description: '说明', icon: '⭐', unlocked: false, condition, ...x });

describe('一条成就做到几了', () => {
  it('每一种条件都数得出来', () => {
    const count = deedCounter(deeds({
      attributes: [attr('knowledge', 4, 120), attr('guts', 5, 300), attr('charm', 5, 10)],
      activities: [0, 1, 2, 5, 9].map((n) => ({ date: day(n) })), todoCompletions: [{ count: 3 }, { count: 4 }], weeklyGoals: [{ completed: true }, { completed: false }, {}],
      confidants: [{ intimacy: 5 }, { intimacy: 3 }, { intimacy: 8, archivedAt: 1 }], shadows: 7, feats: ['all_out'], quests: 11, starter: 3,
    }));
    const n = (c: Partial<Achievement['condition']> & { type: Achievement['condition']['type'] }) => count({ value: 1, ...c } as Achievement['condition']);
    expect(n({ type: 'total_points' })).toBe(430);
    expect(n({ type: 'attribute_level', attribute: 'knowledge' })).toBe(4);
    expect(n({ type: 'attribute_level', attribute: 'dexterity' })).toBe(0);
    expect(n({ type: 'all_attributes_max', value: 5 })).toBe(2);
    expect(n({ type: 'keyword_match', currentProgress: 6 })).toBe(6);
    expect(n({ type: 'keyword_match' })).toBe(0);
    expect(n({ type: 'todo_completions' })).toBe(7);
    expect(n({ type: 'weekly_goal_completions' })).toBe(1);
    expect(n({ type: 'confidants_at_level', minLevel: 4 })).toBe(1);
    expect(n({ type: 'shadow_defeats' })).toBe(7);
    expect(n({ type: 'battle_feat', feat: 'all_out' as never })).toBe(1);
    expect(n({ type: 'battle_feat', feat: 'flawless' as never })).toBe(0);
    expect(n({ type: 'quests_claimed' })).toBe(11);
    expect(n({ type: 'starter_done' })).toBe(3);
    expect(n({ type: 'consecutive_days' })).toBe(3);
    expect(n({ type: 'days_since_first_record' })).toBe(9);
  });

  it('自带的成就没有一条落在算法外面', () => {
    const count = deedCounter(deeds());
    for (const a of ACHIEVEMENTS) expect(typeof count(a.condition), a.id).toBe('number');
  });

  it('够数了才能领，领过的不再算', () => {
    const count = deedCounter(deeds({ quests: 10 })), c = { type: 'quests_claimed', value: 10 } as const;
    expect(isReady(award('a', c), count)).toBe(true);
    expect(isReady(award('a', { ...c, value: 11 }), count)).toBe(false);
    expect(isReady(award('a', c, { unlocked: true }), count)).toBe(false);
  });
});

describe('技能能不能学', () => {
  const at = [attr('knowledge', 3)], skill = (o: object) => ({ id: 'k', unlocked: false, requiredAttribute: 'knowledge', requiredLevel: 3, ...o }) as Parameters<typeof isSkillReady>[0];
  it('等级到了、还没学的才算；赐福是用户自己开关的，关着也不催', () => {
    expect(isSkillReady(skill({}), at)).toBe(true);
    expect(isSkillReady(skill({ requiredLevel: 4 }), at)).toBe(false);
    expect(isSkillReady(skill({ unlocked: true }), at)).toBe(false);
    expect(isSkillReady(skill({ requiredAttribute: 'charm' }), at)).toBe(false);
    expect(isSkillReady(skill({ id: 'blessing_knowledge', requiredLevel: 1 }), at)).toBe(false);
  });
});

describe('成就名单', () => {
  const names = { knowledge: '学识', guts: '胆量' };
  const list = (o: Partial<Deeds>, items: Achievement[]) => sortAwards(items.map((a) => toAward(a, deedCounter(deeds(o)), names)));

  it('隐藏成就领到之前不露名字、条件和进度；领了才写出来', () => {
    const hidden = ACHIEVEMENTS.find((a) => a.id === 'your_memory')!, count = deedCounter(deeds());
    const shut = toAward(hidden, count, names);
    expect(shut.masked).toBe(true);
    for (const x of [shut.title, shut.why, shut.kind]) { expect(x).not.toContain('记忆'); expect(x).not.toContain('365'); }
    expect(toAward({ ...hidden, unlocked: true }, count, names)).toMatchObject({ masked: false, title: hidden.title, why: hidden.description });
  });

  it('能领的在前；没到的按离得远近排，不羁之心压后、隐藏的最末；拿到的新的在前', () => {
    const level = (id: string, value: number) => award(id, { type: 'attribute_level', attribute: 'knowledge', value });
    const { ready, open, got } = list({ attributes: [attr('knowledge', 4)] }, [
      ...ACHIEVEMENTS.filter((a) => ['your_memory', 'wild_heart'].includes(a.id)), level('far', 10), level('near', 5), level('now', 4),
      award('old', { type: 'quests_claimed', value: 1 }, { unlocked: true, unlockedDate: day(20) }), award('fresh', { type: 'quests_claimed', value: 1 }, { unlocked: true, unlockedDate: day(1) }),
    ]);
    expect(ready.map((x) => x.a.id)).toEqual(['now']);
    expect(open.map((x) => x.a.id)).toEqual(['near', 'far', 'wild_heart', 'your_memory']);
    expect(got.map((x) => x.a.id)).toEqual(['fresh', 'old']);
  });

  it('属性等级写用户自己起的属性名', () => {
    const a = award('a', { type: 'attribute_level', attribute: 'knowledge', value: 5 });
    expect(toAward(a, deedCounter(deeds()), names).kind).toBe('学识');
    expect(condText(a, names)).toContain('学识');
  });

  it('关键字：中英文逗号、顿号、分号都能隔开，空的和重复的丢掉', () => {
    expect(wordsOf('吉他，练琴、 吉他;乐理；, \n指弹')).toEqual(['吉他', '练琴', '乐理', '指弹']);
    expect(wordsOf(' ，、')).toEqual([]);
  });
});
