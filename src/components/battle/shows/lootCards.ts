/** 战利品 → 牌面：每样东西各有自己的图形，角上的数字是品质（残月 1、弦月 2、满月 3） */
import { CHAIN_POOL, MYTH_POOL, OATH_POOL, QUALITY_LABEL, RELIC_POOL, mythEntryText, relicEntryText, type LootDrop } from '@/battle/loot';
import type { SuitProps } from '@/components/SuitCard';
import { copyTable, copyText } from '@/i18n/core';
import type { CopyKey } from '@/i18n/zh-CN';
import type { LootQuality, MythKind, OathKind, RelicKind } from '@/types';
import type { MarkName } from '@/ui/marks';

const RELIC: Record<RelicKind, MarkName> = {
  monocle: 'monocle', pocketwatch: 'clock', bulwark: 'shield', venomfang: 'fang', starchart: 'orbit', hourglass: 'hourglass', bandage: 'plaster',
  tuningfork: 'fork', lightningrod: 'bolt', compass: 'compass', maskstrap: 'mask', handwarmer: 'flame', heroproof: 'medal',
};
const MYTH: Record<MythKind, MarkName> = {
  charge_echo: 'gleam', life_siphon: 'heart', venom_bite: 'drop', keen_eye: 'eye', amp_circuit: 'spark', calm_ripple: 'sleep', flaw_insight: 'target', moon_echo: 'moon', stagger_boost: 'scales',
};
const OATH: Record<OathKind, MarkName> = { abyss: 'pit', storedbolt: 'bolt', soulfire: 'flame', shadowrot: 'skull', aegis: 'shield', moonlight: 'fullmoon' };
const TAG = copyTable({ relic: '遗物', myth: '迷思', oath: '誓约石', chain: '共鸣链', sp: '补给' });
const RANK: Record<LootQuality, string> = { waning: '1', half: '2', full: '3' };

export interface LootCard {
  kind: LootDrop['kind'];
  art: SuitProps;
  /** 铭牌上的英文大字 */ word: CopyKey;
  name: string;
  /** 遗物 / 满月 */ facts: string[];
  text: string;
}

export const cardOf = (d: LootDrop): LootCard => {
  const base = { kind: d.kind, word: `loot.${d.kind}` as CopyKey }, tag = copyText(TAG[d.kind]);
  switch (d.kind) {
    case 'relic': return { ...base, art: { mark: RELIC[d.relic.kind], n: RANK[d.relic.quality] }, name: RELIC_POOL[d.relic.kind].name, facts: [tag, copyText(QUALITY_LABEL[d.relic.quality])], text: relicEntryText(d.relic) };
    case 'myth': return { ...base, art: { mark: MYTH[d.myth.kind], n: RANK[d.myth.quality] }, name: MYTH_POOL[d.myth.kind].name, facts: [tag, copyText(QUALITY_LABEL[d.myth.quality])], text: mythEntryText(d.myth) };
    case 'oath': return { ...base, art: { mark: OATH[d.oath.kind], n: '3' }, name: OATH_POOL[d.oath.kind].stoneName, facts: [tag], text: OATH_POOL[d.oath.kind].effectText };
    case 'chain': return { ...base, art: { pair: CHAIN_POOL[d.chain.key].pair, n: '2' }, name: CHAIN_POOL[d.chain.key].name, facts: [tag], text: CHAIN_POOL[d.chain.key].effectText };
    case 'sp': return { ...base, art: { mark: 'spark', n: String(d.amount) }, name: `+${d.amount} SP`, facts: [tag], text: d.reason };
  }
};
