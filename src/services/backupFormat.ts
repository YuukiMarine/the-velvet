/**
 * 备份格式的共用常量和校验（第 31 批）：导出端（services/backup.ts）和导入端（store.importData）都要用，
 * 单独成文件——放进 backup.ts 会和 store 互相 import。
 */
import { copyTable, copyText } from '@/i18n/core';
import type { NavigatorSessionRow } from '@/types';

/**
 * 当前备份格式版本：导入时比这新的直接拒绝（更新版本 App 导出的，这版读不全）。
 * v12（第 38 批 k）：记账多了账户表（ledgerAccounts）、转账流水（direction='transfer'）、退款（refund）和对账锚点（balanceAfter）。
 *   老版本不认识转账——会把它当成一笔调整加进总余额——所以必须升版本号，让老版本拒绝导入而不是算错。
 * v13（第 38 批 r）：预算周期改成带生效日的历史（ledgerMeta），发薪日周期的预算按起始日 'YYYY-MM-DD' 记。
 *   老版本只认起始月 'YYYY-MM'，读进去等于预算全没了，所以同样要拒绝。
 */
export const BACKUP_VERSION = 13;

/**
 * 助手会话行 → 备份 / 上云用的精简行：只留摘要和相处信息。
 * swallowed（被打断没说出口的半句）和 earlySummary（今天早些时候的压缩，指着本机的消息 id）都是本机聊天的一部分，不带。
 */
export function slimSessionRow(r: NavigatorSessionRow): NavigatorSessionRow {
  // reads（每轮心里过的那一遍，第 36 批）也是本机聊天的一部分：不上云；日记随行走（和摘要同口径）
  const { swallowed: _sw, earlySummary: _es, reads: _rd, ...rest } = r;
  void _sw; void _es; void _rd;
  return rest;
}

/**
 * 一份完整备份应有的表（备份里的键 → 本机表名）。导入时文件里缺了哪张，就**保留本机那张**并告诉用户，
 * 不再清空——老版本导出的备份（v8 前没记账 / 人格 / 记忆 / 宣告卡，v10 前没窥探命运，v11 前没助手会话）
 * 以前导进来会把这些悄悄清掉还报成功。
 */
export const BACKUP_TABLE_KEYS: Array<{ key: string; table: string; label: string }> = copyTable([
  { key: 'user', table: 'users', label: '客人档案' },
  { key: 'attributes', table: 'attributes', label: '属性' },
  { key: 'activities', table: 'activities', label: '记录' },
  { key: 'achievements', table: 'achievements', label: '成就' },
  { key: 'skills', table: 'skills', label: '技能' },
  { key: 'settings', table: 'settings', label: '设置' },
  { key: 'todos', table: 'todos', label: '任务' },
  { key: 'todoCompletions', table: 'todoCompletions', label: '任务完成记录' },
  { key: 'personas', table: 'personas', label: 'Persona' },
  { key: 'shadows', table: 'shadows', label: 'Shadow' },
  { key: 'battleStates', table: 'battleStates', label: '战场状态' },
  { key: 'strata', table: 'strata', label: '高塔区层' },
  { key: 'dailyDivinations', table: 'dailyDivinations', label: '每日塔罗' },
  { key: 'longReadings', table: 'longReadings', label: '中长期占卜' },
  { key: 'summaries', table: 'summaries', label: '总结' },
  { key: 'weeklyGoals', table: 'weeklyGoals', label: '本周目标' },
  { key: 'confidants', table: 'confidants', label: '同伴' },
  { key: 'confidantEvents', table: 'confidantEvents', label: '同伴事件' },
  { key: 'counselArchives', table: 'counselArchives', label: '谏言归档' },
  { key: 'wishes', table: 'wishes', label: '愿望清单' },
  { key: 'callingCards', table: 'callingCards', label: '宣告卡' },
  { key: 'ledgerEntries', table: 'ledgerEntries', label: '记账' },
  { key: 'budgets', table: 'budgets', label: '预算' },
  { key: 'assets', table: 'assets', label: '资产' },
  { key: 'navigatorPresets', table: 'navigatorPresets', label: '助手人格' },
  { key: 'navigatorMemos', table: 'navigatorMemos', label: '助手记忆' },
  { key: 'dailyEvents', table: 'dailyEvents', label: '旧版每日事件' },
  { key: 'fateGlimpses', table: 'fateGlimpses', label: '窥探命运' },
  { key: 'stamps', table: 'stamps', label: '岁时印章' },
  { key: 'quests', table: 'quests', label: '委托板' },
  { key: 'navigatorSessions', table: 'navigatorSessions', label: '助手相处记录' },
]);

/** 一张表叫什么：同步、对账、冲突、导入都念这一份名字 */
export const tableLabel = (table: string): string => copyText(BACKUP_TABLE_KEYS.find((t) => t.table === table)?.label ?? table);

/**
 * 把一段文字认成备份：账号页选进文件先看一眼封面、导入前再核一遍，走的都是这一处。
 * 认不出来就抛错说清楚哪里不对，这一步还没碰本机数据。
 * @copy
 */
export const parseBackup = (text: string): Record<string, unknown> => {
  // 去掉开头的 BOM（iOS 和一些编辑器会插）、混进来的 NUL（「另存为」、文件往返会带）、两端空白（分享面板 / 剪贴板）
  const cleaned = text
    .replace(/^\uFEFF/, '')
    // eslint-disable-next-line no-control-regex -- 就是要剥掉混进备份文本里的 NUL
    .replace(/\u0000/g, '')
    .trim();

  let data: Record<string, unknown>;
  try {
    data = JSON.parse(cleaned);
  } catch (e) {
    // 把真实的 parse 错误带出来：抠出 position N，截那附近 20 个字，连同那个字的码点一起给
    const msg = e instanceof Error ? e.message : String(e), hit = /position\s+(\d+)/i.exec(msg);
    if (!hit) throw new Error(`JSON 格式错误：${msg}；内容开头："${cleaned.slice(0, 80).replace(/\s+/g, ' ')}"`);
    const pos = Number(hit[1]), bad = cleaned.charAt(pos);
    const code = bad ? `U+${bad.charCodeAt(0).toString(16).padStart(4, '0').toUpperCase()}` : '(文件结尾)';
    throw new Error(`JSON 格式错误：${msg}；错误位置附近："${cleaned.slice(Math.max(0, pos - 20), pos + 20)}"（位置 ${pos} 处字符：${code}）`);
  }

  // 第 31 批 · PRD §25.3 第 3 条：以前任何能解析的 JSON 都会先清空本地再写，回滚只在抛异常时——
  // 空的 / 残缺的 / 别的东西的 JSON 会把数据清掉还报成功
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('这不是靛蓝色房间的备份文件（内容不是一份备份），本机数据没动');
  if (Array.isArray(data.images) && !Array.isArray(data.user)) {
    throw new Error('这是「记录配图」图片包，不是主备份：先导入主备份（velvet-room-backup-日期.json），再到「账号与数据」导入图片包。本机数据没动');
  }
  const version = typeof data._version === 'number' ? data._version : 0;
  if (version > BACKUP_VERSION) {
    throw new Error(`这份备份来自更新版本的 App（格式 v${version}，这一版只认到 v${BACKUP_VERSION}），请先更新 App 再导入。本机数据没动`);
  }
  if (!Array.isArray(data.user) || data.user.length === 0 || !Array.isArray(data.attributes)) {
    throw new Error('这份备份里没有客人档案或属性，不像是完整的备份，没有导入（本机数据没动）');
  }
  return data;
};
