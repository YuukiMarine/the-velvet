/**
 * 批3 §5.3 · 记忆台词（本地拼接零 AI）
 *
 * 心魔战开场时引用玩家的真实履历事实——撤离史 / 缺席天数 / 档案馆战绩 / 异变加深，
 * 让 Shadow "记得你"。只在主影战注入，一场至多一句。
 *
 * ⚠️ 只允许相对导入（模拟战脚本用 tsx 直跑）。
 */

export interface MemoryFacts {
  /** 曾下塔撤离 / 败退（BattleState.everRetreatedDown） */
  everRetreated: boolean;
  /** 距上次登塔的天数（0=今天连续） */
  daysSinceLastClimb: number;
  /** 档案馆藏品数（已讨伐心魔数） */
  archiveCount: number;
  /** 本区层异变加深次数 */
  deepenCount: number;
}

/** 召唤台词模板兜底（无 Key / 未生成时） */
export const SUMMON_FALLBACK: Record<string, string> = {
  knowledge: '你的底细，我查过了。',
  guts: '怕什么，上！',
  dexterity: '别眨眼。',
  kindness: '我好说话，它可不好说话。',
  charm: '都看我。',
};

/** 按事实优先级挑一句记忆台词；无事实或掷空返回 null */
export function pickMemoryLine(facts: MemoryFacts, shadowName: string, rng: () => number = Math.random): string | null {
  const pool: string[] = [];
  if (facts.deepenCount > 0) {
    pool.push(
      `${shadowName}：你晚来一周，我就多长一圈。`,
      `${shadowName}：都第${facts.deepenCount}周了才来，我等得都变样了。`,
    );
  }
  if (facts.daysSinceLastClimb >= 3) {
    pool.push(
      `${shadowName}：${facts.daysSinceLastClimb}天没来了，我还以为你不来了。`,
      `${shadowName}：你不在这几天，楼梯我都数过两遍了。`,
    );
  }
  if (facts.everRetreated) {
    pool.push(
      `${shadowName}：又是你。上回跑得挺快。`,
      `${shadowName}：这回下楼的门我堵上了。`,
    );
  }
  if (facts.archiveCount >= 1) {
    pool.push(
      `${shadowName}：打赢过${facts.archiveCount}个就了不起？它们都是我陪练。`,
    );
  }
  if (pool.length === 0) return null;
  // 60% 概率注入，避免每场都念旧
  if (rng() > 0.6) return null;
  return pool[Math.floor(rng() * pool.length)];
}
