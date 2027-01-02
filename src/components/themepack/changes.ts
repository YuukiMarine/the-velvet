/** 一份主题包动了哪些东西，一行一项。主题包详情和聊天里的换装卡共用 */
import { t } from '@/i18n/core';
import type { CopyKey } from '@/i18n/zh-CN';
import type { LayoutSlot, ThemePack } from '@/themepack/contract';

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
