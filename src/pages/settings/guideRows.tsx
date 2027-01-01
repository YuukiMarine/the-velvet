/** 设置里去引导那几页的三条：桌面小组件在上，软件简介、小窍门在最底下（第 48 批 c）。宫格和竖排两版共用 */
import { copyText } from '@/i18n/core';
import { openGuide, type GuideSheet } from '@/utils/guide';
import { Glyph, HeadBar, type GlyphName } from './kit';

interface GuideRow { sheet: Exclude<GuideSheet, 'news'>; label: string; note: string; icon: GlyphName; /** 搜索用 */ keys: string }
// @copy
export const GUIDE_ROWS: GuideRow[] = [
  { sheet: 'widgets', label: '桌面小组件', note: '七种样子 · 放到桌面 · 天气自己取', icon: 'widget', keys: '小组件 桌面 挂件 锁屏 时钟 日期牌 清单 月历 天气 每小时 widget' },
  { sheet: 'intro', label: '软件简介', note: '这里能做什么，四页看完', icon: 'notebook', keys: '简介 介绍 说明 快速上手 新手 教程 帮助 怎么用' },
  { sheet: 'tips', label: '小窍门', note: '藏着的手势和不好找的开关', icon: 'spark', keys: '窍门 技巧 手势 长按 按住 滑动 引导 教程 帮助 怎么用 找不到' },
];
export const GuideRowBar = ({ sheet }: { sheet: GuideRow['sheet'] }) => { const r = GUIDE_ROWS.find((x) => x.sheet === sheet)!; return <HeadBar tile={sheet} label={copyText(r.label)} note={copyText(r.note)} icon={<Glyph name={r.icon} />} onTap={() => openGuide(sheet)} />; };
