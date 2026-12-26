/**
 * 开场动画的入口：设置里选哪套就放哪套（各套的样子在 components/splash/）。
 * 开场动画：velvet / p5 / p4；日期动画：p3（P3R 那张）/ day4 / day5。
 */
import { useRef } from 'react';
import { SplashDay4 } from '@/components/splash/SplashDay4';
import { SplashDay5 } from '@/components/splash/SplashDay5';
import { SplashP3 } from '@/components/splash/SplashP3';
import { SplashP4 } from '@/components/splash/SplashP4';
import { SplashP5 } from '@/components/splash/SplashP5';
import { SplashVelvet } from '@/components/splash/SplashVelvet';
import type { SplashStyle } from '@/types';

type SplashSpeedOption = 'fast' | 'normal' | 'slow';

const SPEED_MULT: Record<SplashSpeedOption, number> = { fast: 0.55, normal: 1, slow: 1.65 };
const STYLES: Record<SplashStyle, typeof SplashVelvet> = { velvet: SplashVelvet, p3: SplashP3, p4: SplashP4, p5: SplashP5, day4: SplashDay4, day5: SplashDay5 };

export interface SplashScreenProps {
  isVisible: boolean;
  onComplete: () => void;
  splashStyle?: SplashStyle;
  splashSpeed?: SplashSpeedOption;
  /** 启动看门狗判定上次没走完：不放那一整段演出，只把名字亮出来就进门 */
  reduced?: boolean;
}

export const SplashScreen = ({ isVisible, onComplete, splashStyle = 'velvet', splashSpeed = 'normal', reduced = false }: SplashScreenProps) => {
  // 挂上来时是哪套就放哪套：设置晚一步读完也不半路换片子
  const pick = useRef(splashStyle).current;
  // 系统开了「减弱动态效果」的人也走这条：红黑那套有几格硬闪
  const calm = useRef(typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches).current;
  if (!isVisible) return null;
  const Style = STYLES[pick] ?? SplashVelvet;
  return <Style onComplete={onComplete} s={SPEED_MULT[splashSpeed]} lite={reduced || calm} />;
};
