/** 组织成员牌：推出去的只有等级和一个总点数，每一维各是多少看不到（12-26 作者定） */
import { describe, expect, it } from 'vitest';
import { ORG_PRIVACY_NOTE, buildMemberCard, parseMemberCard } from '@/utils/orgLogic';

const attrs = [
  { id: 'knowledge' as const, name: '知识', level: 4, max: 10 },
  { id: 'guts' as const, name: '胆量', level: 2, max: 10 },
];

describe('成员牌上的点数', () => {
  it('推出去的牌只有合计，没有分项', () => {
    const card = buildMemberCard({ activities: [], tz: 'Asia/Shanghai', now: new Date('2026-12-26T04:00:00Z'), personas: [], lv: 6, total: 485.9, attrs });
    expect(card.total).toBe(485);
    expect(JSON.stringify(card)).not.toContain('points');
    expect(card.attrs?.map((a) => a.level)).toEqual([4, 2]);
  });

  it('老版本推上来的牌带着分项：读的时候只留合计', () => {
    const card = parseMemberCard({ streak: 3, attrs: [{ id: 'knowledge', name: '知识', level: 4, points: 120 }, { id: 'guts', name: '胆量', level: 2, points: 41.7 }, { id: 'charm', name: '魅力', level: 1, points: 'x' }] });
    expect(card.total).toBe(161);
    expect(JSON.stringify(card)).not.toContain('points');
  });

  it('新牌的合计优先，坏数字夹回来；没有就是没有', () => {
    expect(parseMemberCard({ streak: 1, total: 900, attrs: [{ id: 'guts', name: '胆量', level: 2, points: 5 }] }).total).toBe(900);
    expect(parseMemberCard({ streak: 1, total: -5 }).total).toBe(0);
    expect(parseMemberCard({ streak: 1, total: 'NaN' }).total).toBeUndefined();
    expect(parseMemberCard({ streak: 1, attrs: [{ id: 'guts', name: '胆量', level: 2 }] }).total).toBeUndefined();
  });

  it('隐私说明写的是现在真会发出去的东西', () => {
    expect(ORG_PRIVACY_NOTE).toContain('五维的等级和总点数');
  });
});
