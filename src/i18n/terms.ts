/**
 * 品牌词表：换 IP 时要一起换掉的那些名字。主题包按 id 改（copy.terms），改一处，全 App 界面跟着改。
 *
 * zh 是界面里现在写着的原词，替换时按它去找，所以改了界面用词要一起改这里（tests/unit/i18n.test.ts 会数每个词还在不在用）。
 * 只替换**界面自己的文案**：用户写的记录、昵称、AI 的回信都是填进占位符的值，不会被碰到。
 */
export const TERMS: Record<string, { zh: string; en: string; note: string }> = {
  'app.name': { zh: '靛蓝色房间', en: 'The Velvet', note: 'App 名' },
  'app.latin': { zh: 'THE VELVET', en: 'THE VELVET', note: 'App 名下面的拉丁小字' },
  'shadow': { zh: '逆影', en: 'Shadow', note: '战斗里的敌人' },
  'shadow.hour': { zh: '影时间', en: 'Dark Hour', note: '敌人出现的时段' },
  'companion': { zh: '同伴', en: 'Companion', note: '羁绊页里的人' },
  'bond': { zh: '羁绊', en: 'Bond', note: '羁绊系统' },
  'calling.card': { zh: '宣告卡', en: 'Declaration', note: '目标 / 倒计时卡' },
  'assistant': { zh: '助手', en: 'Assistant', note: '底部中间的对话助手' },
  'trial': { zh: '逆境试炼', en: 'Trial', note: '番茄钟' },
  'ledger': { zh: '心相记账', en: 'Ledger', note: '记账' },
  'countercurrent': { zh: '逆流', en: 'Countercurrent', note: '连着几天没长的属性会掉点' },
  'abyss': { zh: '深渊回廊', en: 'The Abyss', note: '高塔最深处' },
  'quest.board': { zh: '委托板', en: 'Quest Board', note: '每周委托' },
  'astrology': { zh: '星象', en: 'Stars', note: '塔罗占卜页' },
  'org': { zh: '组织', en: 'Crew', note: '多人小组' },
  'hideout': { zh: '据点', en: 'Hideout', note: '组织的家' },
};
