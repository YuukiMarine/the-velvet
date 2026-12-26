/** 每项属性能自己挑面具（12-26 作者的想法）：挑了什么存什么，别人看得到，不认识的一律当没挑 */
import { describe, expect, it } from 'vitest';
import { MASK_PATHS } from '@/components/battle/codex/maskPaths';
import { MASKS, isMask, maskOf } from '@/constants/masks';
import { sanitizePersona } from '@/utils/orgBorrow';
import { parseMemberCard, personaSnapshot } from '@/utils/orgLogic';
import type { AttributeId, Persona } from '@/types';

const ATTRS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];
const persona = { id: 'p', name: '命运之轮', equippedMaskAttribute: 'guts', attributePersonas: { guts: { name: '斯巴达克斯' } }, skills: {} } as unknown as Persona;

describe('面具', () => {
  it('没挑过、或者存的是不认识的，就是这项属性自己那张', () => {
    expect(maskOf(undefined, 'guts')).toBe('guts');
    expect(maskOf({ guts: 'fox' }, 'guts')).toBe('fox');
    expect(maskOf({ guts: 'fox' }, 'charm')).toBe('charm');
    expect(maskOf({ guts: '../../x' as never }, 'guts')).toBe('guts');
  });

  it('列出来的每一张都有画：五项属性自己的三个频道各一版，其余的一版', () => {
    for (const { id } of MASKS) {
      if ((ATTRS as string[]).includes(id)) for (const k of 'bry') expect(MASK_PATHS[`${id}.${k}`]?.[2]).toBe(k);
      else expect(MASK_PATHS[id]).toBeDefined();
    }
    expect(new Set(MASKS.map((m) => m.id)).size).toBe(MASKS.length);
    expect(Object.keys(MASK_PATHS)).toHaveLength(15 + 13);
  });

  it('推给组织的快照带着挑的那张；没挑就不带', () => {
    expect(personaSnapshot(persona, [], 'guts', { guts: 'fox' })?.mask).toBe('fox');
    expect(personaSnapshot(persona, [], 'guts', { charm: 'fox' })).not.toHaveProperty('mask');
  });

  it('别人推上来的：认识的留着，乱写的丢掉', () => {
    const card = (mask: unknown) => parseMemberCard({ streak: 1, personas: [{ name: '斯巴达克斯', attribute: 'guts', level: 3, skills: [], mask }] }).personas?.[0];
    expect(card('raven')?.mask).toBe('raven');
    expect(card('javascript:1')).not.toHaveProperty('mask');
    expect(sanitizePersona({ name: '斯巴达克斯', attribute: 'guts', level: 3, skills: [], mask: 'moon' })?.mask).toBe('moon');
    expect(sanitizePersona({ name: '斯巴达克斯', attribute: 'guts', level: 3, skills: [], mask: 7 })).not.toHaveProperty('mask');
    expect(isMask('constructor')).toBe(false);
  });
});
