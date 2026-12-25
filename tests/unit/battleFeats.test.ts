/** 战场成就的判定，以及毒的结算口径（用户反馈：毒杀 / 无伤不触发、毒怎么都毒不死） */
import { describe, expect, it } from 'vitest';
import { battleFeatsOf, withFeats, type FeatFacts } from '@/battle/feats';
import { applyStatus, tickTurnStart, type EngineStatus } from '@/battle/statusEngine';
import { BattleEngine, type EngineSetup } from '@/battle/engine';
import type { AttributeId, PersonaSkill } from '@/types';

const facts = (p: Partial<FeatFacts> = {}): FeatFacts => ({
  tier: 'elite', allOutUsed: false, masksSummoned: new Set<AttributeId>(['guts']), poisonKill: false, playerHpLost: 3, ...p,
});

describe('battleFeatsOf', () => {
  it('毒杀、无伤：强敌和心魔都算，小影不算', () => {
    for (const tier of ['elite', 'boss'] as const) {
      expect(battleFeatsOf(facts({ tier, poisonKill: true, playerHpLost: 0 }), true)).toEqual(['poison_elite', 'flawless']);
    }
    expect(battleFeatsOf(facts({ tier: 'mob', poisonKill: true, playerHpLost: 0 }), true)).toEqual([]);
  });
  it('总攻击：发动过就算，没打赢也记；别的要打赢', () => {
    const all = facts({ allOutUsed: true, playerHpLost: 0, masksSummoned: new Set<AttributeId>(['guts', 'charm', 'kindness', 'dexterity', 'knowledge']) });
    expect(battleFeatsOf(all, false)).toEqual(['allout']);
    expect(battleFeatsOf(all, true)).toEqual(['allout', 'five_masks', 'flawless']);
  });
  it('withFeats：没有新的就还是原来那份', () => {
    const prev = ['allout'];
    expect(withFeats(prev, ['allout'])).toBe(prev);
    expect(withFeats(prev, ['flawless'])).toEqual(['allout', 'flawless']);
    expect(withFeats(undefined, [])).toBeUndefined();
  });
});

describe('毒：补一层不能让它停跳', () => {
  const poison = (value = 3, stacks = 1): Parameters<typeof applyStatus>[1] => ({ kind: 'poison', value, remainingTurns: 3, stacks, sourceName: '测试' });
  it('每回合都补一层：从第二回合起回回都跳，叠满 3 层', () => {
    let list: EngineStatus[] = applyStatus([], poison(), true, 3);
    const dmg: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t = tickTurnStart(list);
      dmg.push(t.poisonDamage);
      list = applyStatus(t.list, poison(), true, 3);
    }
    expect(dmg).toEqual([0, 6, 9, 9, 9]);
  });
  it('刚挂上的那一回合不跳（时长口径不变）', () => {
    const list = applyStatus([], poison(), true, 3);
    expect(tickTurnStart(applyStatus(list, poison(), true, 3)).poisonDamage).toBe(0);
  });
  it('弱毒上面叠强毒：按强的那份算', () => {
    expect(applyStatus(applyStatus([], poison(3), true, 3), poison(4), true, 3)[0].value).toBe(4);
  });
});

describe('引擎：毒杀的判定', () => {
  const ATTRS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];
  const skill = (p: Partial<PersonaSkill> = {}): PersonaSkill => ({ name: '淬毒', type: 'debuff', power: 0, level: 1, spCost: 1, description: '', ...p } as PersonaSkill);
  const rec = <T,>(v: T) => Object.fromEntries(ATTRS.map(a => [a, v])) as Record<AttributeId, T>;
  const setupOf = (hp: number, tier: 'elite' | 'boss' = 'elite'): EngineSetup => ({
    userName: '你', attrNames: rec('属性'), personaNames: rec('面具'), attrLevels: rec(1), skills: rec([skill()]),
    damagePlus: rec(0), basicAttackPower: 1, initialMask: 'dexterity', playerHp: 9999, playerMaxHp: 9999, sp: 999,
    shadow: { id: 's', name: '强敌', level: 1, weakAttribute: 'guts', attribute: 'knowledge', hp, maxHp: 100, phase: 1, responseLines: [], tier },
    effectMap: { dexterity: { debuff: { kind: 'poison', value: 3, remainingTurns: 3, stacks: 1, sourceName: '毒' } } } as unknown as EngineSetup['effectMap'],
    rng: () => 0.99,
  });
  /** 反复下毒，直到分出胜负（或者打满 20 次出手） */
  const poisonOut = (e: BattleEngine) => {
    for (let i = 0; i < 20 && !e.snapshot.over; i++) {
      e.act(i === 0 ? { kind: 'skill', skill: skill() } : { kind: 'defend' });
      if (!e.snapshot.shadowStatuses.some(s => s.kind === 'poison') && !e.snapshot.over) e.act({ kind: 'skill', skill: skill() });
    }
    return e.snapshot;
  };
  it('残血强敌能被毒死，记成毒杀', () => {
    const s = poisonOut(new BattleEngine(setupOf(6)));
    expect(s.over).toBe('victory');
    expect(s.poisonKill).toBe(true);
    expect(s.shadowHp).toBe(0);
  });
  it('每一下打到对手身上的演出都带着「打完还剩多少」，最后一下是 0', () => {
    const e = new BattleEngine(setupOf(3));
    const hits: number[] = [];
    for (let i = 0; i < 12 && !e.snapshot.over; i++) {
      const r = e.act({ kind: 'basic' });
      for (const f of r.fx) if (f.type === 'shadowHit') { expect(f.foe).toBeTruthy(); hits.push(f.foe!.hp); }
    }
    expect(e.snapshot.over).toBe('victory');
    expect(hits[hits.length - 1]).toBe(0);
    expect([...hits].sort((a, b) => b - a)).toEqual(hits);
  });
});
