/** 章里头那一块（第 38 批 bb）：助手的头像、熟悉的几位的图标、或者名字的头一个字。圆的方的、什么颜色由外面定 */
import { PresetAvatar } from '@/components/navigator/PresetAvatar';
import { Mark } from '@/ui/Mark';
import type { WriterFace } from './writer';

export const Seal = ({ who }: { who: WriterFace }) => (who.avatar
  ? <PresetAvatar avatar={who.avatar} className={who.avatar.startsWith('data:') ? 'pic' : undefined} />
  : who.icon ? <Mark name={who.icon} size="1.34em" /> : <span className="chr">{[...who.name.trim()][0] || '信'}</span>);
