/**
 * 首页的问候（四套首页共用）：每次打开 App 抽一句，这一次开着的时候不变。句子在 constants/homeGreetings。
 */
import { HOME_GREETINGS, HOME_SUBTEXTS, HOME_SUBTEXT_ICONS } from '@/constants/homeGreetings';
import { copyText, useCopyVersion } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import type { MarkName } from '@/ui/marks';
import { daySlotOf } from '@/utils/dayTime';

const seed = Math.random();
const pick = <T,>(list: readonly T[]): T => list[Math.floor(seed * list.length)];

/** hello 带名字，note 是不带名字的那句，mark 是那句前面的小图标（黄、自定义用；和句子一句对一个） */
export const useGreeting = (name: string): { hello: string; note: string; mark: MarkName } => {
  useCopyVersion();
  const slot = daySlotOf(new Date().getHours());
  return { hello: copyFill('{0}，{1}', name, copyText(pick(HOME_GREETINGS[slot]))), note: copyText(pick(HOME_SUBTEXTS[slot])), mark: pick(HOME_SUBTEXT_ICONS[slot]) };
};
