/**
 * 三个频道的主角，带主题包的换图口子：包里给了 hero.* 的图就用包的，没给就用自己画的这件。
 * 原来这几处站的是一只黑猫；现在是意象——蓝：玻璃蝶，黄：戴眼镜的老电视，红：一把短刀。
 */
import type { ComponentProps } from 'react';
import { usePackImage } from '@/themepack/runtime';
import { Butterfly } from './Butterfly';
import { Dagger } from './Dagger';
import { Telly, TvFace } from './Telly';

type Slot = 'hero.bust' | 'hero.menu' | 'hero.stand';
/** pic：换成包里的图时用这个类摆（图是竖的，摆法往往和自己画的那件不一样）；不给就摆在同一个位置。box：画在别的 svg 里时，包里的图占哪一块 */
interface Own { slot: Slot; pic?: string; box?: { x: number; y: number; width: number; height: number } }
/** 半身像按 480×570 的画板、底边对齐摆（开发者文档里就是这么写的）；别的图原样放 */
const Pic = ({ slot, src, className, style, box }: { slot: Slot; src: string; className?: string; style?: React.CSSProperties; box?: Own['box'] }) => box
  ? <image href={src} className={className} style={style} {...box} preserveAspectRatio="xMidYMax meet" />
  : slot === 'hero.bust'
  ? <svg aria-hidden viewBox="-40 -30 480 570" fill="none" className={className} style={style}><image href={src} x="-40" y="-30" width="480" height="570" preserveAspectRatio="xMidYMax meet" /></svg>
  : <img src={src} alt="" className={className} style={{ objectFit: 'contain', ...style }} />;

export const TellyHero = ({ slot, pic, box, ...rest }: Own & ComponentProps<typeof Telly>) => { const src = usePackImage(slot); return src ? <Pic slot={slot} src={src} className={pic ?? rest.className} style={rest.style} box={box} /> : <Telly {...rest} />; };
export const FlyHero = ({ slot, pic, box, ...rest }: Own & ComponentProps<typeof Butterfly>) => { const src = usePackImage(slot); return src ? <Pic slot={slot} src={src} className={pic ?? rest.className} style={rest.style} box={box} /> : <Butterfly {...rest} />; };
export const DaggerHero = ({ slot, pic, box, ...rest }: Own & ComponentProps<typeof Dagger>) => { const src = usePackImage(slot); return src ? <Pic slot={slot} src={src} className={pic ?? rest.className} style={rest.style} box={box} /> : <Dagger {...rest} />; };
/** 支援条、完成条上那一小块脸：蓝蝶、小电视里的黑框眼镜、短刀。data-own = 自己画的（摆法和包里的竖图不一样） */
export const HeroFace = ({ skin, className }: { skin: 'p3' | 'p4' | 'p5'; className?: string }) => {
  const src = usePackImage('hero.bust');
  if (src) return <Pic slot="hero.bust" src={src} className={className} />;
  return skin === 'p4' ? <TvFace data-own="" className={className} /> : skin === 'p3' ? <Butterfly data-own="" halo={9} className={className} /> : <Dagger data-own="" halo={16} className={className} />;
};
