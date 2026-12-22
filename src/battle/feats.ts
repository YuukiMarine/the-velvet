/**
 * 战场成就（壮举）的判定：引擎打完给出的事实 → 这一场挣到了哪几项。
 *
 * 纯函数、只用相对导入（模拟脚本直接用 tsx 跑 src/battle）。
 * 事实源是 BattleState.battleFeats，成就 id = `battle_${壮举 id}`。
 */
import type { AttributeId } from '../types';

export interface FeatFacts {
  tier: 'mob' | 'elite' | 'boss';
  allOutUsed: boolean;
  masksSummoned: ReadonlySet<AttributeId>;
  poisonKill: boolean;
  playerHpLost: number;
}

/** 强敌和心魔算「硬仗」；小影、金色回响不算 */
const isHardFight = (tier: FeatFacts['tier']) => tier === 'elite' || tier === 'boss';

/**
 * 这一场已经挣到的壮举。
 * - 总攻击：发动过就算，打没打赢都记（成就写的就是「第一次发动」）
 * - 五副面具 / 毒杀 / 无伤：要打赢；毒杀和无伤只认强敌与心魔
 */
export function battleFeatsOf(s: FeatFacts, won: boolean): string[] {
  const feats: string[] = [];
  if (s.allOutUsed) feats.push('allout');
  if (!won) return feats;
  if (s.masksSummoned.size === 5) feats.push('five_masks');
  if (s.poisonKill && isHardFight(s.tier)) feats.push('poison_elite');
  if (s.playerHpLost === 0 && isHardFight(s.tier)) feats.push('flawless');
  return feats;
}

/** 并进已有的壮举表；没有新的就原样返回（不产生无意义的新引用） */
export function withFeats(prev: string[] | undefined, add: readonly string[]): string[] | undefined {
  const fresh = add.filter(f => !(prev ?? []).includes(f));
  return fresh.length ? [...(prev ?? []), ...fresh] : prev;
}
