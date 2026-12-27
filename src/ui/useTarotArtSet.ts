/**
 * useTarotArtSet —— 当前该用哪一套塔罗卡面（'p3' 蓝 / 'p4' 黄 / 'p5' 红）。
 *
 * 频道决定一切，除了 neutral：自定义主题没有自己的一套牌，原先无条件借 p3 那套水下卡，
 * 现在读 settings.customTarotSet（缺省 'p3'）。口径收在这一个 hook 里，
 * 是因为「卡面」不止一处在画——大阿卡纳走实拍图，小阿卡纳走程序化卡面（P4Face/P5Face），
 * 两条路必须同时跟着选择走，否则同一副牌里 22 张红、56 张蓝。
 */
import { useAppStore } from '@/store';
import { themeToChannel } from './channel';
import { useUiChannel } from './useUiChannel';
import { tarotSetOf, type TarotArtSet } from '@/constants/tarotArt';

export const useTarotArtSet = (): TarotArtSet => {
  const theme = useAppStore(s => s.user?.theme), plain = useAppStore(s => !!s.settings.plainUi), read = useUiChannel();
  // 朴素界面只换版式，牌还是这个主题色自己的那套
  const channel = plain && read === 'neutral' ? themeToChannel(theme) : read;
  const custom = useAppStore(s => s.settings.customTarotSet);
  return tarotSetOf(channel, custom);
};
