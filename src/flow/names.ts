/** 用法里那些名字说给人听的样子（设置里排的时候看到的）。给 Agent 看的说明在 themepack/contract */
import { copyText } from '@/i18n/core';
import type { CardList, Fact, HomeBlock, MenuItem, SoundFrom, SoundSlot, Step, Swipe } from '@/themepack/contract';

// @copy
const BLOCK: Record<HomeBlock, [string, string]> = {
  greet: ['问候和进度', '问候、今天做到哪了、置顶的目标'], next: ['下一件', '只放轮到的那一件任务'], line: ['写一句', '当场记一条，不用换页'], routine: ['流程', '到了时间才出来的那几步'],
  today: ['今日任务', '今天要做的都在这'], rites: ['今日仪式', '星象、战场、试炼、一年前的今天'], growth: ['人格星象', '五维和几格统计'], year: ['年终总结', '十二月底到一月底才有'],
};
export const blockName = (id: HomeBlock): string => copyText(BLOCK[id][0]);
export const blockNote = (id: HomeBlock): string => copyText(BLOCK[id][1]);

// @copy
const MENU: Record<MenuItem, string> = { statistics: '统计', battle: '逆影战场', theme: '主题', achievements: '成就 · 技能', astrology: '占卜', ledger: '记账', trial: '逆境试炼', settings: '设置', about: '关于' };
export const menuName = (id: MenuItem): string => copyText(MENU[id]);

// @copy
const SWIPE: Record<Swipe, string> = { none: '不做什么', done: '做完', later: '挪到明天', star: '标成重要', more: '打开更多' };
export const swipeName = (id: Swipe): string => copyText(SWIPE[id]);

// @copy
const STEP: Record<Step, string> = { tarot: '抽今天的牌', today: '做掉一件任务', record: '写一条记录', ledger: '记今天的账', trial: '走一场试炼', assistant: '和助手说一句', plan: '给明天加一件' };
export const stepName = (id: Step): string => copyText(STEP[id]);

// @copy
const SOUND: Record<SoundSlot, string> = { nav: '换页', success: '做完、记下', level: '升级、解锁', theme_switch: '换主题、开转盘' };
// @copy
const FROM: Record<SoundFrom, string> = { off: '不响', blue: '蓝色那套', pink: '粉色那套', yellow: '黄色那套', red: '红色那套' };
export const soundName = (id: SoundSlot): string => copyText(SOUND[id]);
export const soundFromName = (id: SoundFrom): string => copyText(FROM[id]);

// @copy
const LIST: Record<CardList, string> = { todos: '今天没做的任务', records: '最近的记录' };
export const listName = (id: CardList): string => copyText(LIST[id]);

// @copy
const FACT: Record<Exclude<Fact, `level.${string}`>, string> = {
  'today.total': '今天一共几件', 'today.done': '今天做完几件', 'today.left': '今天还剩几件', streak: '连续记录几天', points: '总点数', level: '总等级', 'records.today': '今天记了几条', 'records.week': '这七天记了几条', 'records.total': '一共记了几条',
  'trial.today': '今天专注几分钟', 'ledger.today': '今天花了多少', 'ledger.month': '这一期花了多少', 'ledger.left': '预算还剩多少', 'goal.days': '置顶目标还剩几天', mates: '几位同伴',
};
/** 五维的名字是用户自己起的，单独传进来 */
export const factName = (id: Fact, attrs: Record<string, string>): string => (id.startsWith('level.') ? `${attrs[id.slice(6)] ?? ''} Lv.` : copyText(FACT[id as keyof typeof FACT]));
