/**
 * 这一版多了什么（第 48 批 c）：更新后第一次打开，在首页弹一次。作者定的固定项目——每次发版都要写。
 *
 * 【发版时】在 NEWS 最前面加一条，version 和 package.json 的版本号一样；不加的话测试（whatsNew.test.ts）会报错，提醒你补。
 *   · 最多三件，挑用的人最感觉得到的；每件一句标题、一句说明，能直接去做的给个按钮
 *   · art：'skins' 三个频道、'wheel' 转盘；{ widget } 用小组件的样图；{ img } 自己放一张图到 public/news/（宽 320 左右的 webp）
 *   · act：{ go } 去小窍门里的某一条（components/guide/tips 的 id）、或者打开某一张（widgets / tips / intro）
 *   · when 写了的，条件不成立就让给后面那件（比如电脑上没有底部中间那个键）
 * 新装的人不弹：他们看到的是软件简介和上手四件事。
 */
import type { WidgetName } from '@/utils/nativeWidget';
import type { GuideSheet } from '@/utils/guide';
import { copyTable } from '@/i18n/core';

export interface NewsItem {
  title: string; what: string;
  art: 'skins' | 'wheel' | 'tips' | { widget: WidgetName } | { img: string };
  act?: { label: string; go: { tip: string } | { sheet: Exclude<GuideSheet, 'news'> } };
  when?: 'phone' | 'themed';
}
export interface News { version: string; items: NewsItem[] }
/** 一次最多说几件 */
export const NEWS_MAX = 3;

export const NEWS: News[] = [
  {
    version: '2.8.6',
    items: [
      { ...copyTable({ title: '界面整个换新', what: '蓝、黄、红照三部原作重画。想要清爽一点，主题色下面有「朴素界面」' }), art: 'skins', act: { label: copyTable('去看看'), go: { tip: 'plain' } }, when: 'themed' },
      { ...copyTable({ title: '桌面小组件', what: '时间、日期牌、清单、月历……一共七种，天气还能自己取' }), art: { widget: 'moment' }, act: { label: copyTable('挑一块'), go: { sheet: 'widgets' } } },
      { ...copyTable({ title: '按住底部中间的键', what: '转盘会出来，滑到哪儿松手就去哪儿' }), art: 'wheel', act: { label: copyTable('试一次'), go: { tip: 'wheel' } }, when: 'phone' },
      { ...copyTable({ title: '小窍门', what: '藏着的手势和不好找的开关，都写在设置最底下' }), art: 'tips', act: { label: copyTable('翻一翻'), go: { sheet: 'tips' } } },
    ],
  },
];
