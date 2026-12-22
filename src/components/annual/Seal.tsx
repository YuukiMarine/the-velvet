/** 章里头那一块（第 38 批 bb）：助手的头像、熟悉的几位的图标、或者名字的头一个字。圆的方的、什么颜色由外面定 */
import { PresetAvatar } from '@/components/navigator/PresetAvatar';
import type { WriterFace } from './writer';

export const Seal = ({ who }: { who: WriterFace }) => (who.avatar
  ? <PresetAvatar avatar={who.avatar} className={who.avatar.startsWith('data:') ? 'pic' : undefined} />
  : <span className={who.icon ? 'emo' : 'chr'}>{who.icon ?? ([...who.name.trim()][0] || '信')}</span>);
