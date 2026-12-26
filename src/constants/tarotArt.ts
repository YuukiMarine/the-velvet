import type { UIChannel } from '@/ui/channel';
import { packImage } from '@/themepack/runtime';

/**
 * 塔罗牌面美术 —— 三个频道各一套 22 张大阿卡纳（用户提供的 PNG 原稿经压缩后存
 * public/tarot/{p3,p4,p5}/<cardId>.webp，560×896，约 3.8 MB / 66 张）。
 *
 * 归位口径：按牌名（slug）而不是编号——P5 那套走 Thoth 序（VIII=Justice / XI=Strength），
 * 与 P3/P4 的 Rider-Waite 序正好对调，按编号会整套错位。牌面上印的罗马数字因此可能
 * 与 app 内 card.roman 不一致，这是原稿的编号体系差异，未做改动。
 * 蓝色那套有四张原稿多写了几笔（愚者 0、倒吊人 XII、高塔 XVI、星星 XVII），12-26 按作者的意思抹掉了，画面别处没碰。
 *
 * 小阿卡纳返回 null → TarotCardSVG 用程序化卡面（清楚、跟主题色走）。public/tarot 里也有小牌的图，那是给桌面小组件用的（240×384、不带牌名，约 2 MB / 168 张，由 TarotCardSVG 出图）。
 * WebP 不在 PWA 预缓存的 globPatterns 里（见 vite.config.ts），首次访问后由 runtimeCaching 收编，
 * 不会把安装包撑大；加载失败时组件同样退回程序化卡面。
 */
const MAJOR_WITH_ART = new Set([
  'fool', 'magician', 'high_priestess', 'empress', 'emperor', 'hierophant',
  'lovers', 'chariot', 'strength', 'hermit', 'wheel_of_fortune', 'justice',
  'hanged_man', 'death', 'temperance', 'devil', 'tower', 'star',
  'moon', 'sun', 'judgement', 'world',
]);

export type TarotArtSet = 'p3' | 'p4' | 'p5';

/**
 * 频道 → 卡面套。
 *
 * 蓝/黄/红三个频道的卡面是频道视觉的一部分，钉死不可选；只有 neutral（自定义主题）
 * 本来就没有自己的一套牌——原先它无条件借 p3 那套水下卡，现在改由用户挑
 * （settings.customTarotSet，缺省仍是 p3，老档案观感不变）。
 */
export const tarotSetOf = (channel: UIChannel, custom?: TarotArtSet): TarotArtSet =>
  channel === 'p4' ? 'p4'
    : channel === 'p5' ? 'p5'
      : channel === 'p3' ? 'p3'
        : (custom ?? 'p3');

/** 图改过、文件名没变的：网址后面带个版本，不然装过网页版的人半年内看到的还是缓存里那张旧的 */
const REVISED = new Set(['p3/fool', 'p3/hanged_man', 'p3/tower', 'p3/star']);

/** 主题包给了这张牌就用包里的，没给用当前那套 */
export const tarotArtUrl = (cardId: string, set: TarotArtSet): string | null =>
  packImage(`tarot.${cardId}`) ?? (MAJOR_WITH_ART.has(cardId) ? `${import.meta.env.BASE_URL}tarot/${set}/${cardId}.webp${REVISED.has(`${set}/${cardId}`) ? '?v=2' : ''}` : null);
