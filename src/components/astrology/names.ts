/** 星象页里反复要写的几个词：牌名带正逆位、运势、日子 */
import { FORTUNE_META, inferFortune } from '@/constants/tarot';
import { copyText } from '@/i18n/core';
import type { DailyDivination, TarotOrientation } from '@/types';
import type { Drawn } from './useDailyDraw';

export const facing = (o: TarotOrientation): string => (o === 'upright' ? copyText('正位') : copyText('逆位'));
/** 逆位才写出来：正位是平常的样子 */
export const cardTitle = (c: Drawn): string => (c.orientation === 'reversed' ? `${copyText(c.card.name)} · ${facing('reversed')}` : copyText(c.card.name));
export const fortuneOf = (d: DailyDivination): string => copyText(FORTUNE_META[d.fortune ?? inferFortune(d.cardId, d.orientation)].label);
/** 'YYYY-MM-DD' 或存盘的时间 → 当地的日子 */
export const dayOf = (at: string | Date): Date => (typeof at === 'string' && at.length === 10 ? new Date(`${at}T12:00:00`) : new Date(at));
