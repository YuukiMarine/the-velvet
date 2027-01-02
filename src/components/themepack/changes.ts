/** 一份主题包动了哪些东西，一行一项。主题包详情和聊天里的换装卡共用 */
import { t } from '@/i18n/core';
import type { CopyKey } from '@/i18n/zh-CN';
import type { HomeBlock, LayoutSlot, ThemePack } from '@/themepack/contract';
import { actName } from '@/flow/acts';
import { blockName, menuName, swipeName } from '@/flow/names';

const SLOT_COPY: Record<LayoutSlot, CopyKey> = { home: 'pack.slot.home', nav: 'pack.slot.nav', menu: 'pack.slot.menu', dialog: 'pack.slot.dialog', transition: 'pack.slot.transition', celebrate: 'pack.slot.celebrate', battle: 'pack.slot.battle' };

export const changesOf = (pack: ThemePack): Array<[string, string]> => {
  const n = (o: object) => Object.keys(o).length;
  const copy = n(pack.copy.terms) + n(pack.copy.messages) + n(pack.copy.source);
  const slots = Object.keys(pack.layout).map((s) => t(SLOT_COPY[s as LayoutSlot]));
  const out: Array<[string, string]> = [[t('pack.change.base'), t(`pack.base.${pack.extends}` as CopyKey)]];
  if (slots.length) out.push([t('pack.change.layout'), slots.join('、')]);
  if (n(pack.assets.images)) out.push([t('pack.change.images'), t('pack.count.images', { n: n(pack.assets.images) })]);
  if (n(pack.assets.fonts)) out.push([t('pack.change.fonts'), t('pack.count.fonts', { n: n(pack.assets.fonts) })]);
  if (n(pack.assets.sounds)) out.push([t('pack.change.sounds'), t('pack.count.sounds', { n: n(pack.assets.sounds) })]);
  if (copy) out.push([t('pack.change.copy'), t('pack.count.copy', { n: copy })]);
  return out;
};

/** 用法那一半和一整套说法动了什么 */
export const usageOf = (pack: ThemePack): Array<[string, string]> => {
  const f = pack.flow ?? {}, out: Array<[string, string]> = [], v = pack.voice;
  if (v) out.push([t('pack.use.voice'), [v.attributes && t('voice.attributes'), v.levels && t('voice.levels'), v.achievements && t('pack.use.awards', { n: Object.keys(v.achievements).length }), v.persona && t('pack.use.persona', { name: v.persona.name })].filter(Boolean).join('、')]);
  const join = (list: string[]) => list.filter(Boolean).join('、');
  const block = (id: string) => (id.startsWith('card.') ? f.cards?.find((c) => c.id === id.slice(5))?.title ?? t('pack.use.card') : blockName(id as HomeBlock));
  if (f.home) out.push([t('pack.use.home'), join(f.home.map(block))]);
  if (f.hide?.length) out.push([t('pack.use.hide'), join(f.hide.map(menuName))]);
  if (f.menu || f.wheel || f.nav || f.start) out.push([t('pack.use.way'), join([f.menu && t('pack.use.menu'), f.wheel && t('pack.use.wheel'), f.nav && t('pack.use.nav'), f.start && t('pack.use.start')].filter((x): x is string => !!x))]);
  if (f.center) out.push([t('pack.use.center'), actName(f.center)]);
  const feel = [f.pace !== undefined && f.pace !== 1 && t(f.pace === 0 ? 'pack.use.still' : f.pace < 1 ? 'pack.use.fast' : 'pack.use.slow'), f.celebrate === 'small' && t('pack.use.small'), f.haptics && f.haptics !== 'normal' && t(f.haptics === 'off' ? 'pack.use.numb' : 'pack.use.thump'), f.sounds && t('pack.use.sounds')].filter((x): x is string => !!x);
  if (feel.length) out.push([t('pack.use.feel'), join(feel)]);
  const { left = 'none', right = 'none' } = f.swipe ?? {};
  if (left !== 'none' || right !== 'none') out.push([t('pack.use.swipe'), join([left !== 'none' ? t('pack.use.left', { what: swipeName(left) }) : '', right !== 'none' ? t('pack.use.right', { what: swipeName(right) }) : ''])]);
  if (f.routines?.length) out.push([t('pack.use.routines'), join(f.routines.map((r) => r.name))]);
  return out;
};
