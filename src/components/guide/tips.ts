/**
 * 小窍门（第 48 批 c，设置最底下那一页）：藏着的手势和不好找的开关。点一条就跳到那一页、把那一块亮出来。
 * 加一条：写上做什么、得到什么，再给出去哪、亮哪一块（元素上写 data-coach；设置里的行认 data-setting-row）。
 */
import { openSettingsAt, type SettingsSectionId } from '@/pages/settings/nav';
import { useAppStore } from '@/store';
import { getActivePack } from '@/themepack/runtime';
import { isPhoneLayout } from '@/ui/layoutMode';
import { openGuide, startCoach, wheelTurns, type CoachStep } from '@/utils/guide';

export interface Tip { id: string; title: string; what: string; /** 这台设备、这个主题用得上才列 */ when?: () => boolean; run: () => void }

const at = (page: string, tab?: 'todos' | 'activities') => () => {
  const s = useAppStore.getState();
  if (tab && s.currentPage === 'actions') { if (s.actionsSubTab !== tab) s.setActionsSubTab(tab); return; }
  if (s.currentPage !== (tab ?? page)) s.setCurrentPage(tab ?? page);
};
const row = (section: SettingsSectionId, id: string, text: string, note: string): CoachStep => ({ go: () => openSettingsAt(section), at: `[data-setting-row="${id}"]`, text, note });
const walk = (id: string, steps: CoachStep[]) => () => startCoach({ id: `tip-${id}-${Date.now()}`, steps });
const themed = () => useAppStore.getState().user?.theme !== 'custom';
const open = (id: string, steps: () => CoachStep[]) => () => walk(id, steps())();

// @copy
export const TIPS: Tip[] = [
  {
    id: 'wheel', title: '按住底部中间的键', what: '转盘会出来，滑到哪儿松手就去哪儿', when: isPhoneLayout,
    run: open('wheel', () => { const was = wheelTurns(); return [{ at: 'nav-center', hand: 'hold', soft: true, text: '按住它，先别松手', note: '滑到哪一格松手，就去哪一页', until: () => wheelTurns() > was }]; }),
  },
  {
    id: 'nav', title: '按住底部任意一格', what: '换成你常去的那几页', when: isPhoneLayout,
    run: walk('nav', [{ at: '[data-vt="nav-item"][data-nav-id]:not([data-nav-id="dashboard"])', hand: 'hold', text: '按住这一格', note: '哪几页放在底下，自己挑' }]),
  },
  {
    id: 'flow', title: '首页放哪几块，自己排', what: '菜单的先后、中间那个键、任务左右划，也都能改',
    run: walk('flow', [row('flow', 'flowPreset', '先挑一套现成的', '下面每一块都能拖、能关，不喜欢随时换回原来的')]),
  },
  { id: 'widget', title: '把小组件放到桌面', what: '不打开 App 也能勾任务、看日历，一共七种', run: () => openGuide('widgets') },
  {
    id: 'box', title: '任务前面的框，点一下就完成', what: '点任务的名字，是改、排先后、拆成几步',
    run: open('box', () => [{ go: at('actions', 'todos'), at: ['todo-box', 'add'], hand: 'tap', text: '框是做完了，名字是更多', note: '上移、下移、拆步骤、设重要都在名字里' }]),
  },
  {
    id: 'cal', title: '左右划日历，换一个月', what: '点月份能直接挑哪年哪月',
    run: walk('cal', [
      { go: at('actions', 'activities'), at: ['.mc', 'cal-key'], hand: 'swipe', text: '在日历上左右划', note: '日历收着的话，点「日历」放出来' },
    ]),
  },
  {
    id: 'back', title: '忘了记，能补', what: '在日历上点过去的那天，一周以内都行',
    run: walk('back', [
      { go: at('actions', 'activities'), at: ['.mc', 'cal-key'], hand: 'tap', text: '点一个过去的日子', note: '一周以内的都能补' },
      { at: 'add', hand: 'tap', text: '这颗键就会变成「补」', note: '写完落在你挑的那天，不算进连续天数' },
    ]),
  },
  {
    id: 'sky', title: '点首页的月亮，换成天气', what: '再点一下换回来', when: themed,
    run: walk('sky', [{ go: at('dashboard'), at: 'sky', hand: 'tap', text: '点它换一换', note: '第一次用要先在设置里配好天气' }]),
  },
  {
    id: 'rite', title: '左右划「今日仪式」', what: '星象、战场、试炼、一年前的今天都在这一排',
    run: walk('rite', [{ go: at('dashboard'), at: '[aria-label="今日仪式"]', hand: 'swipe', text: '左右划，后面还有', note: '每天不一样：哪样有事，哪样排在前面' }]),
  },
  { id: 'mask', title: '五项属性能换面具', what: '点名字旁边那张，挑喜欢的', run: walk('mask', [row('growth', 'attributeNames', '点名字旁边的面具', '名字也能改成你自己的说法')]) },
  {
    id: 'plain', title: '想要清爽一点的界面', what: '主题色下面有「朴素界面」，蓝色会换回上一版的样子', when: () => themed() && !getActivePack(),
    run: walk('plain', [row('appearance', 'plainUi', '打开它看看', '不喜欢随时关掉')]),
  },
  {
    id: 'dress', title: '换一身，连用法一起换', what: '三份新示例：掌机、图书馆、冒险者公会。也能让助手照你说的做一份',
    run: walk('dress', [row('appearance', 'themePack', '点一份，先试穿 15 秒', '不喜欢会自己换回去；长相和用法能分开开关')]),
  },
  { id: 'splash', title: '开屏动画能换，也能关', what: '开场动画、日期动画，或者直接进来', run: walk('splash', [row('display', 'splashWhen', '什么时候放，在这里定', '下面能挑放哪一套、放多快')]) },
];
