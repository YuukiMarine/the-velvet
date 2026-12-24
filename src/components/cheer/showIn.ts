import type { UIChannel } from '@/ui/channel';

/** 整屏演出怎么开场：红频道是硬切（P5R 没有淡入），别的频道按给的秒数淡进来。退场不归它管 */
export const showIn = (channel: UIChannel, seconds: number) => ({ opacity: 1, transition: { duration: channel === 'p5' ? 0.01 : seconds } });
