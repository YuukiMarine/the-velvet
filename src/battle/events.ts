/**
 * 影时间高塔 · 事件池（批 2 起）
 *
 * 全部本地模板零 AI。effect 是声明式描述，由 store/UI 执行：
 *  - 需要真实数据的（旧日回音/镜之自问）由执行层注入素材
 *  - 月相祭坛（移除主影一条词缀）与勤勉的试炼（备战 buff）已在批 4 接入
 *
 * ⚠️ 只允许相对导入（模拟战脚本用 tsx 直跑）。
 */

export type TowerEventEffect =
  | { kind: 'sessionBuff'; id: string; label: string; addPct: number }  // 本次登塔伤害加算
  | { kind: 'hpLossPct'; pct: number }
  | { kind: 'hpHealPct'; pct: number }
  | { kind: 'sp'; amount: number }
  | { kind: 'skipNextFloor' }
  | { kind: 'mobFight' }               // 触发一场小影战（当前节点变身战斗）
  | { kind: 'rerollFloor' }            // 重掷本层未探索节点
  | { kind: 'stealFirstStrike' }       // 下一战被夺先手（Shadow 先攻一次）
  | { kind: 'quiz'; reward: number }   // 镜之自问：答对 +SP（素材执行层注入）
  | { kind: 'echoLine' }               // 旧日回音：引用最近一条重要记录（素材执行层注入）
  | { kind: 'relicWaning' }            // （批3）获得一件残月遗物
  | { kind: 'randomMyth' }             // （批3）获得一枚随机迷思石
  | { kind: 'prepBuff' }               // （批4）勤勉的试炼：领一枚备战 buff（本次登塔已抽过则 +8 SP）
  | { kind: 'removeAffix' }            // （批4）月相祭坛：移除主影一条词缀
  | { kind: 'nothing' };

export interface TowerEventOption {
  label: string;
  /** 结果文案（{n} 等占位由执行层替换） */
  resultText: string;
  effects: TowerEventEffect[];
  /** 概率分歧：命中 roll < chance 用 effects，否则用 elseEffects */
  chance?: number;
  elseResultText?: string;
  elseEffects?: TowerEventEffect[];
  /** （批3）SP 标价：不足时选项置灰（商人/供奉台） */
  costSp?: number;
}

export interface TowerEvent {
  id: string;
  title: string;
  icon: string;
  text: string;
  options: TowerEventOption[];
}

export const TOWER_EVENTS: TowerEvent[] = [
  {
    id: 'moonlit-pool',
    title: '月光积水',
    icon: '💧',
    text: '地上积了一滩水，亮得像灯。你低头看，里面那张脸慢了半拍才抬头。',
    options: [
      {
        label: '凝视水面',
        chance: 0.5,
        resultText: '它冲你点了点头。手上有劲了。（本次登塔伤害 +5%）',
        effects: [{ kind: 'sessionBuff', id: 'moonlit', label: '月光映照 +5%', addPct: 0.05 }],
        elseResultText: '它先你一步伸出手，水溅了你一脸。（下一战被夺先手）',
        elseEffects: [{ kind: 'stealFirstStrike' }],
      },
      { label: '绕开路过', resultText: '你绕过去了，鞋底有点湿。', effects: [{ kind: 'nothing' }] },
    ],
  },
  {
    id: 'lost-shadow',
    title: '迷途之影',
    icon: '👤',
    text: '一只小 Shadow 缩在栏杆边，没有要打的意思，一直指着楼上。',
    options: [
      {
        label: '为它引路',
        chance: 0.6,
        resultText: '你把它送到楼梯口，它塞给你一样旧东西就散了。（失去 8% 体力，获得残月遗物）',
        effects: [{ kind: 'hpLossPct', pct: 0.08 }, { kind: 'relicWaning' }],
        elseResultText: '你背着它爬了半层，它中途就散了，什么也没留下。（失去 8% 体力）',
        elseEffects: [{ kind: 'hpLossPct', pct: 0.08 }],
      },
      { label: '无视它', resultText: '你走过去了。它还指着楼上。', effects: [{ kind: 'nothing' }] },
    ],
  },
  {
    id: 'old-echo',
    title: '旧日回音',
    icon: '📻',
    text: '墙里嵌着一台旧收音机，沙沙响，里头那人的声音像你。',
    options: [
      {
        label: '侧耳聆听',
        resultText: '它在念你写过的一条记录：「{echo}」。念完就没声了。（+8 SP）',
        effects: [{ kind: 'echoLine' }, { kind: 'sp', amount: 8 }],
      },
      { label: '捂住耳朵', resultText: '你捂着耳朵走过去，它还在念。', effects: [{ kind: 'nothing' }] },
    ],
  },
  {
    id: 'broken-stairs',
    title: '断裂的阶梯',
    icon: '🪜',
    text: '楼梯断了一截，上头露出下一层的地板。',
    options: [
      {
        label: '强行攀越',
        resultText: '你抓着断口硬爬上去，胳膊划了几道口子。（失去 8% 体力，跳过下一层）',
        effects: [{ kind: 'hpLossPct', pct: 0.08 }, { kind: 'skipNextFloor' }],
      },
      {
        label: '稳步绕行',
        resultText: '绕路的走廊里蹲着一只 Shadow，打起来了。',
        effects: [{ kind: 'mobFight' }],
      },
    ],
  },
  {
    id: 'shadow-merchant',
    title: '影之商人',
    icon: '🎭',
    text: '一个穿旧大衣的影子在这儿摆摊。「拿 SP 来换，不讲价。」',
    options: [
      { label: '小回复剂（15 SP）', costSp: 15, resultText: '挺苦，管用。（回复 15% 体力）', effects: [{ kind: 'sp', amount: -15 }, { kind: 'hpHealPct', pct: 0.15 }] },
      { label: '随机迷思（30 SP）', costSp: 30, resultText: '影子从大衣里摸出一块石头，还是热的。「别问哪来的。」', effects: [{ kind: 'sp', amount: -30 }, { kind: 'randomMyth' }] },
      { label: '残月遗物（40 SP）', costSp: 40, resultText: '「压箱底的，就这一件。」', effects: [{ kind: 'sp', amount: -40 }, { kind: 'relicWaning' }] },
      { label: '不买', resultText: '影子耸耸肩，收摊了。', effects: [{ kind: 'nothing' }] },
    ],
  },
  {
    id: 'mirror-question',
    title: '镜之自问',
    icon: '🪞',
    text: '路中间立着一面镜子，里面的你先开口：「考你两道题，都是你自己的事。」',
    options: [
      {
        label: '直面镜子',
        resultText: '镜面晃了晃，浮出两行字。',
        effects: [{ kind: 'quiz', reward: 12 }],
      },
      { label: '移开视线', resultText: '镜子暗了，没拦你。', effects: [{ kind: 'nothing' }] },
    ],
  },
  {
    id: 'offering-altar',
    title: '供奉台',
    icon: '🕯️',
    text: '一座矮台子，中间有个凹槽，边上刻着价：20 SP。',
    options: [
      {
        label: '供奉 20 SP',
        costSp: 20,
        resultText: '蜡烛的火变白了，身上暖和起来。（回复 20% 体力）',
        effects: [{ kind: 'sp', amount: -20 }, { kind: 'hpHealPct', pct: 0.2 }],
      },
      { label: '离开', resultText: '你走了，蜡烛还点着。', effects: [{ kind: 'nothing' }] },
    ],
  },
  {
    id: 'hourglass',
    title: '时之沙漏',
    icon: '⏳',
    text: '半空吊着一个大沙漏，翻过来的话，这层的房间会重排一遍。',
    options: [
      { label: '翻转沙漏', resultText: '沙子往上流。这层没去过的房间全换了。', effects: [{ kind: 'rerollFloor' }] },
      { label: '不去碰它', resultText: '你没碰它，房间还是原来那些。', effects: [{ kind: 'nothing' }] },
    ],
  },
  {
    id: 'lurking-shadow',
    title: '蛰伏之影',
    icon: '🕳️',
    text: '墙角有只 Shadow 背对着你。先动手，还是绕过去？',
    options: [
      {
        label: '突袭它',
        chance: 0.55,
        resultText: '打中了，它扔下一把碎光就跑。（+15 SP）',
        effects: [{ kind: 'sp', amount: 15 }],
        elseResultText: '你踩响了一块碎石，它回头就是一下。（失去 6% 体力）',
        elseEffects: [{ kind: 'hpLossPct', pct: 0.06 }],
      },
      { label: '悄悄绕开', resultText: '你贴着墙过去了，它没回头。', effects: [{ kind: 'nothing' }] },
    ],
  },
  {
    // 批4 接入（批2 挂账）：仅在主影带词缀时有意义——展示层在无词缀时替换为其他事件
    id: 'moon-altar',
    title: '月相祭坛',
    icon: '🌗',
    text: '祭坛上刻着一圈月相。在这儿能替心魔洗掉一条词缀。',
    options: [
      {
        label: '献上 25 SP 洗礼',
        costSp: 25,
        resultText: '月相转了半圈，心魔少了一条词缀。',
        effects: [{ kind: 'sp', amount: -25 }, { kind: 'removeAffix' }],
      },
      { label: '不予理会', resultText: '你走了，楼上那位的词缀一条没少。', effects: [{ kind: 'nothing' }] },
    ],
  },
  {
    // 批4 接入（批2 挂账）：勤勉的试炼——今日完成待办 ≥3 才配领赏（展示层判定）
    id: 'diligence-trial',
    title: '勤勉的试炼',
    icon: '📜',
    text: '一块石碑，上面是你今天的待办，做完的都划了线。做完三件才有奖。',
    options: [
      {
        label: '接受称量',
        resultText: '石碑在数。',
        effects: [{ kind: 'prepBuff' }],
      },
      { label: '转身离开', resultText: '你走了，石碑也暗了。', effects: [{ kind: 'nothing' }] },
    ],
  },
  {
    id: 'nameless-letter',
    title: '无名的信',
    icon: '✉️',
    text: '砖头底下压着一封信，没署名，就一句：「上面有好东西。」',
    options: [
      {
        label: '揣进兜里',
        resultText: '有好东西。你走快了一点。（本次登塔伤害 +6%）',
        effects: [{ kind: 'sessionBuff', id: 'nameless-letter', label: '无名的信 +6%', addPct: 0.06 }],
      },
      { label: '放回原处', resultText: '你把信压了回去，留给后面的人。', effects: [{ kind: 'nothing' }] },
    ],
  },
];

/**
 * 回忆之光（第 6 轮 · PRD §11.7）：从最近 14 天挑一条自己记的记录照亮这一层。
 * 这是用户自己的塔，引用标题没问题；{date} / {title} 由 TowerScreen 注入，同一节点每次打开都是同一条。
 * 不进均匀抽取池——生成时事件节点按 MEMORY_ECHO_RATE 变成它（素材不足不出）。
 */
export const MEMORY_ECHO_EVENT_ID = 'memory-echo';
export const MEMORY_ECHO_EVENT: TowerEvent = {
  id: MEMORY_ECHO_EVENT_ID,
  title: '回忆之光',
  icon: '🕯️',
  text: '墙上有盏灯一闪一闪，灯罩上写着：{date}，「{title}」。是你自己记的。',
  options: [
    {
      label: '把灯拧亮',
      resultText: '灯不闪了，这一层都看得清。（本次登塔伤害 +6%，+4 SP）',
      effects: [{ kind: 'sessionBuff', id: 'memory-echo', label: '回忆之光 +6%', addPct: 0.06 }, { kind: 'sp', amount: 4 }],
    },
    { label: '只是看看', resultText: '你看了一眼，接着往上走。', effects: [{ kind: 'nothing' }] },
  ],
};
TOWER_EVENTS.push(MEMORY_ECHO_EVENT);

/** 均匀抽取池（回忆之光不在里面，它按素材另算） */
export const TOWER_EVENT_IDS = TOWER_EVENTS.filter(e => e.id !== MEMORY_ECHO_EVENT_ID).map(e => e.id);

export function getTowerEvent(id: string): TowerEvent | undefined {
  return TOWER_EVENTS.find(e => e.id === id);
}
