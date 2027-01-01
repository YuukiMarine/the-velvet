/**
 * 网页画出第一帧、到开屏挂上来之间那一小截铺什么颜色。
 *
 * 要放开屏的话，铺它第一帧的颜色。铺皮肤的底色会闪：黄色主题是亮黄，前面的系统启动画面和后面的开屏却都是暗的，
 * 打开时就成了黑、黄、黑三下（2027-01-01 作者在真机上看到的）。开屏关掉的人还是铺皮肤的底色，直接接上首页。
 *
 * 读的那一半在 index.html（第一帧之前就要用），键名和字段两处一致，改一处要改两处。
 */
import type { SplashStyle, SplashWhen } from '@/types';

export const BOOT_KEY = 'velvet:bootColor.v1';
/** 六套开屏第一帧的颜色（拍下来量的中位数），改了哪套的开头要跟着改 */
export const SPLASH_FIRST: Record<SplashStyle, string> = { velvet: '#3d3d93', p5: '#0d0c0e', p4: '#080b06', p3: '#191b27', day4: '#262315', day5: '#0c0b18' };

/** 从旧版本升上来的第一次打开：设置还在数据库里没读出来，不知道要放哪套。接着安卓的启动画面（colors.xml 的 velvetLaunch），哪套都不会多闪一下 */
export const BOOT_UNSURE = '#05030f';

/** c = 铺什么颜色，空着 = 皮肤的底色；d = 每天只放第一次（今天放过没有由 index.html 自己看） */
export const bootNote = (style: SplashStyle | undefined, when: SplashWhen | undefined): { c?: string; d?: 1 } =>
  when === 'never' ? {} : { c: SPLASH_FIRST[style ?? 'velvet'] ?? SPLASH_FIRST.velvet, ...(when === 'daily' ? { d: 1 as const } : {}) };

export const noteBootColor = (style: SplashStyle | undefined, when: SplashWhen | undefined): void => {
  try { localStorage.setItem(BOOT_KEY, JSON.stringify(bootNote(style, when))); } catch { /* 存不下就铺默认那套的 */ }
};
