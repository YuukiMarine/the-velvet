import Dexie, { Table } from 'dexie';
import { installTouch } from './touch';
import { User, Attribute, Activity, Achievement, Skill, DailyEvent, DailyDivination, LongReading, FateGlimpse, Settings, Todo, TodoCompletion, PeriodSummary, WeeklyGoal, Persona, Shadow, BattleState, Confidant, ConfidantEvent, CounselSession, CounselArchive, CallingCard, LedgerEntry, Budget, LedgerAsset, LedgerAccount, LedgerMetaRow, Wish, NavigatorSessionRow, NavigatorMessageRow, NavigatorMemo, NavigatorPreset, TowerStratum, OnlineCardFace, ActivityImage, ActivityImageData, SeasonStamp, Quest, BgmTrack, NavigatorActionRow } from '@/types';
import type { SyncBaseRow } from '@/services/syncBase';
import type { SyncLogRow } from '@/services/syncLog';

export class PGTDatabase extends Dexie {
  users!: Table<User>;
  attributes!: Table<Attribute>;
  activities!: Table<Activity>;
  achievements!: Table<Achievement>;
  skills!: Table<Skill>;
  dailyEvents!: Table<DailyEvent>;
  dailyDivinations!: Table<DailyDivination>;
  longReadings!: Table<LongReading>;
  settings!: Table<Settings>;
  todos!: Table<Todo>;
  todoCompletions!: Table<TodoCompletion>;
  summaries!: Table<PeriodSummary>;
  weeklyGoals!: Table<WeeklyGoal>;
  personas!: Table<Persona>;
  shadows!: Table<Shadow>;
  battleStates!: Table<BattleState>;
  confidants!: Table<Confidant>;
  confidantEvents!: Table<ConfidantEvent>;
  counselSessions!: Table<CounselSession>;
  counselArchives!: Table<CounselArchive>;
  callingCards!: Table<CallingCard>;
  ledgerEntries!: Table<LedgerEntry>;   // F5 心相记账
  budgets!: Table<Budget>;              // F5 月度预算
  assets!: Table<LedgerAsset>;          // F5 固定资产（phase ②）
  ledgerAccounts!: Table<LedgerAccount>; // 第 38 批 k 记账账户（本地专属，和流水同口径）
  ledgerMeta!: Table<LedgerMetaRow>;     // 第 38 批 r 预算周期的切法 / 没花钱打卡 / 提醒记录（本地专属，和流水同口径）
  wishes!: Table<Wish>;                 // F3 愿望清单（终极目标 + 子愿望）
  navigatorSessions!: Table<NavigatorSessionRow>;   // F6 黑猫会话（每日每人格）
  navigatorMessages!: Table<NavigatorMessageRow>;   // F6 会话消息
  navigatorMemos!: Table<NavigatorMemo>;            // F6 原子记忆（三源 + F8 图片卡共用）
  navigatorActions!: Table<NavigatorActionRow>;     // 第 28 批 助手替你做过的事（操作日志 + 撤销材料；本地专属）
  stamps!: Table<SeasonStamp>;                      // 第 6 轮 岁时印章
  quests!: Table<Quest>;                            // 第 6 轮 委托板（每周三张）
  navigatorPresets!: Table<NavigatorPreset>;        // F6 自定义人格（内置随代码，不入表）
  strata!: Table<TowerStratum>;                     // 批2 影时间高塔·区层
  onlineCardFaces!: Table<OnlineCardFace>;          // 未缔结在线好友的自裁卡面（本地专属，见 v14 注释）
  fateGlimpses!: Table<FateGlimpse>;                // v2.7 窥探命运（7 天塔罗总占卜）
  activityImages!: Table<ActivityImage>;            // v2.7.0.6 记录配图（元数据 + 缩略图；本地专属）
  activityImageData!: Table<ActivityImageData>;     // v2.7.0.6 记录配图原图（灯箱才取；本地专属）
  bgmTracks!: Table<BgmTrack>;                      // v19 导入音乐（Blob；本地专属，不上云不备份）
  syncBase!: Table<SyncBaseRow>;                    // v23 同步的底（上次两边对齐时每张表的样子；本地专属，不上云不备份）
  syncLog!: Table<SyncLogRow>;                      // v23 同步记录 + 没用上的那一份（留 7 天；同上）

  constructor() {
    super('PGTDatabase');
    this.version(1).stores({
      users: 'id, name, createdAt, theme',
      attributes: 'id, displayName, points, level, unlocked',
      activities: 'id, userId, date, description, method',
      achievements: 'id, unlocked, unlockedDate',
      skills: 'id, requiredAttribute, requiredLevel, unlocked',
      dailyEvents: 'id, date',
      settings: 'id'
    });
    this.version(2).stores({
      users: 'id, name, createdAt, theme',
      attributes: 'id, displayName, points, level, unlocked',
      activities: 'id, userId, date, description, method',
      achievements: 'id, unlocked, unlockedDate',
      skills: 'id, requiredAttribute, requiredLevel, unlocked',
      dailyEvents: 'id, date',
      settings: 'id',
      todos: 'id, attribute, frequency, isActive, createdAt',
      todoCompletions: 'id, todoId, date'
    });
    this.version(3).stores({
      users: 'id, name, createdAt, theme',
      attributes: 'id, displayName, points, level, unlocked',
      activities: 'id, userId, date, description, method',
      achievements: 'id, unlocked, unlockedDate',
      skills: 'id, requiredAttribute, requiredLevel, unlocked',
      dailyEvents: 'id, date',
      settings: 'id',
      todos: 'id, attribute, frequency, isActive, createdAt',
      todoCompletions: 'id, todoId, date',
      summaries: 'id, period, startDate, endDate, createdAt'
    });
    this.version(4).stores({
      users: 'id, name, createdAt, theme',
      attributes: 'id, displayName, points, level, unlocked',
      activities: 'id, userId, date, description, method',
      achievements: 'id, unlocked, unlockedDate',
      skills: 'id, requiredAttribute, requiredLevel, unlocked',
      dailyEvents: 'id, date',
      settings: 'id',
      todos: 'id, attribute, frequency, isActive, createdAt',
      todoCompletions: 'id, todoId, date',
      summaries: 'id, period, startDate, endDate, createdAt',
      weeklyGoals: 'id, weekStart, weekEnd, completed, createdAt'
    });
    this.version(5).stores({
      users: 'id, name, createdAt, theme',
      attributes: 'id, displayName, points, level, unlocked',
      activities: 'id, userId, date, description, method',
      achievements: 'id, unlocked, unlockedDate',
      skills: 'id, requiredAttribute, requiredLevel, unlocked',
      dailyEvents: 'id, date',
      settings: 'id',
      todos: 'id, attribute, frequency, isActive, createdAt',
      todoCompletions: 'id, todoId, date',
      summaries: 'id, period, startDate, endDate, createdAt',
      weeklyGoals: 'id, weekStart, weekEnd, completed, createdAt',
      personas: 'id, name, createdAt',
      shadows: 'id, level, createdAt',
      battleStates: 'id'
    });
    // v6: 星象/塔罗
    this.version(6).stores({
      users: 'id, name, createdAt, theme',
      attributes: 'id, displayName, points, level, unlocked',
      activities: 'id, userId, date, description, method',
      achievements: 'id, unlocked, unlockedDate',
      skills: 'id, requiredAttribute, requiredLevel, unlocked',
      dailyEvents: 'id, date',
      dailyDivinations: 'id, date',
      longReadings: 'id, createdAt, archived, expiresAt',
      settings: 'id',
      todos: 'id, attribute, frequency, isActive, createdAt',
      todoCompletions: 'id, todoId, date',
      summaries: 'id, period, startDate, endDate, createdAt',
      weeklyGoals: 'id, weekStart, weekEnd, completed, createdAt',
      personas: 'id, name, createdAt',
      shadows: 'id, level, createdAt',
      battleStates: 'id'
    });
    // v7: 同伴 / Confidant
    this.version(7).stores({
      users: 'id, name, createdAt, theme',
      attributes: 'id, displayName, points, level, unlocked',
      activities: 'id, userId, date, description, method',
      achievements: 'id, unlocked, unlockedDate',
      skills: 'id, requiredAttribute, requiredLevel, unlocked',
      dailyEvents: 'id, date',
      dailyDivinations: 'id, date',
      longReadings: 'id, createdAt, archived, expiresAt',
      settings: 'id',
      todos: 'id, attribute, frequency, isActive, createdAt',
      todoCompletions: 'id, todoId, date',
      summaries: 'id, period, startDate, endDate, createdAt',
      weeklyGoals: 'id, weekStart, weekEnd, completed, createdAt',
      personas: 'id, name, createdAt',
      shadows: 'id, level, createdAt',
      battleStates: 'id',
      confidants: 'id, userId, arcanaId, source, intimacy, createdAt, archivedAt',
      confidantEvents: 'id, confidantId, date, type, createdAt'
    });
    // v8: 谏言 / Counsel
    this.version(8).stores({
      users: 'id, name, createdAt, theme',
      attributes: 'id, displayName, points, level, unlocked',
      activities: 'id, userId, date, description, method',
      achievements: 'id, unlocked, unlockedDate',
      skills: 'id, requiredAttribute, requiredLevel, unlocked',
      dailyEvents: 'id, date',
      dailyDivinations: 'id, date',
      longReadings: 'id, createdAt, archived, expiresAt',
      settings: 'id',
      todos: 'id, attribute, frequency, isActive, createdAt',
      todoCompletions: 'id, todoId, date',
      summaries: 'id, period, startDate, endDate, createdAt',
      weeklyGoals: 'id, weekStart, weekEnd, completed, createdAt',
      personas: 'id, name, createdAt',
      shadows: 'id, level, createdAt',
      battleStates: 'id',
      confidants: 'id, userId, arcanaId, source, intimacy, createdAt, archivedAt',
      confidantEvents: 'id, confidantId, date, type, createdAt',
      counselSessions: 'id, startedDate, startedAt',
      counselArchives: 'id, createdAt'
    });
    // v9: CallingCard / 宣告卡（倒计时）
    this.version(9).stores({
      users: 'id, name, createdAt, theme',
      attributes: 'id, displayName, points, level, unlocked',
      activities: 'id, userId, date, description, method',
      achievements: 'id, unlocked, unlockedDate',
      skills: 'id, requiredAttribute, requiredLevel, unlocked',
      dailyEvents: 'id, date',
      dailyDivinations: 'id, date',
      longReadings: 'id, createdAt, archived, expiresAt',
      settings: 'id',
      todos: 'id, attribute, frequency, isActive, createdAt',
      todoCompletions: 'id, todoId, date',
      summaries: 'id, period, startDate, endDate, createdAt',
      weeklyGoals: 'id, weekStart, weekEnd, completed, createdAt',
      personas: 'id, name, createdAt',
      shadows: 'id, level, createdAt',
      battleStates: 'id',
      confidants: 'id, userId, arcanaId, source, intimacy, createdAt, archivedAt',
      confidantEvents: 'id, confidantId, date, type, createdAt',
      counselSessions: 'id, startedDate, startedAt',
      counselArchives: 'id, createdAt',
      callingCards: 'id, pinned, archived, createdAt, targetDate'
    });
    // v10: 心相记账（F5）—— ledgerEntries(进/出/调整) + budgets(月度预算) + assets(固定资产)
    this.version(10).stores({
      users: 'id, name, createdAt, theme',
      attributes: 'id, displayName, points, level, unlocked',
      activities: 'id, userId, date, description, method',
      achievements: 'id, unlocked, unlockedDate',
      skills: 'id, requiredAttribute, requiredLevel, unlocked',
      dailyEvents: 'id, date',
      dailyDivinations: 'id, date',
      longReadings: 'id, createdAt, archived, expiresAt',
      settings: 'id',
      todos: 'id, attribute, frequency, isActive, createdAt',
      todoCompletions: 'id, todoId, date',
      summaries: 'id, period, startDate, endDate, createdAt',
      weeklyGoals: 'id, weekStart, weekEnd, completed, createdAt',
      personas: 'id, name, createdAt',
      shadows: 'id, level, createdAt',
      battleStates: 'id',
      confidants: 'id, userId, arcanaId, source, intimacy, createdAt, archivedAt',
      confidantEvents: 'id, confidantId, date, type, createdAt',
      counselSessions: 'id, startedDate, startedAt',
      counselArchives: 'id, createdAt',
      callingCards: 'id, pinned, archived, createdAt, targetDate',
      ledgerEntries: 'id, direction, type, channel, date, createdAt',
      budgets: 'id, period, createdAt',
      assets: 'id, category, status, createdAt'
    });
    // v11: F3 无气力症治疗终端 —— wishes(愿望清单：终极目标 parentId=null + 子愿望)
    this.version(11).stores({
      users: 'id, name, createdAt, theme',
      attributes: 'id, displayName, points, level, unlocked',
      activities: 'id, userId, date, description, method',
      achievements: 'id, unlocked, unlockedDate',
      skills: 'id, requiredAttribute, requiredLevel, unlocked',
      dailyEvents: 'id, date',
      dailyDivinations: 'id, date',
      longReadings: 'id, createdAt, archived, expiresAt',
      settings: 'id',
      todos: 'id, attribute, frequency, isActive, createdAt',
      todoCompletions: 'id, todoId, date',
      summaries: 'id, period, startDate, endDate, createdAt',
      weeklyGoals: 'id, weekStart, weekEnd, completed, createdAt',
      personas: 'id, name, createdAt',
      shadows: 'id, level, createdAt',
      battleStates: 'id',
      confidants: 'id, userId, arcanaId, source, intimacy, createdAt, archivedAt',
      confidantEvents: 'id, confidantId, date, type, createdAt',
      counselSessions: 'id, startedDate, startedAt',
      counselArchives: 'id, createdAt',
      callingCards: 'id, pinned, archived, createdAt, targetDate',
      ledgerEntries: 'id, direction, type, channel, date, createdAt',
      budgets: 'id, period, createdAt',
      assets: 'id, category, status, createdAt',
      wishes: 'id, parentId, attribute, status, createdAt, archivedAt'
    });
    // v12: F6 黑猫 Navigator —— 会话/消息持久化 + 原子记忆 + 自定义人格（Batch3）
    this.version(12).stores({
      users: 'id, name, createdAt, theme',
      attributes: 'id, displayName, points, level, unlocked',
      activities: 'id, userId, date, description, method',
      achievements: 'id, unlocked, unlockedDate',
      skills: 'id, requiredAttribute, requiredLevel, unlocked',
      dailyEvents: 'id, date',
      dailyDivinations: 'id, date',
      longReadings: 'id, createdAt, archived, expiresAt',
      settings: 'id',
      todos: 'id, attribute, frequency, isActive, createdAt',
      todoCompletions: 'id, todoId, date',
      summaries: 'id, period, startDate, endDate, createdAt',
      weeklyGoals: 'id, weekStart, weekEnd, completed, createdAt',
      personas: 'id, name, createdAt',
      shadows: 'id, level, createdAt',
      battleStates: 'id',
      confidants: 'id, userId, arcanaId, source, intimacy, createdAt, archivedAt',
      confidantEvents: 'id, confidantId, date, type, createdAt',
      counselSessions: 'id, startedDate, startedAt',
      counselArchives: 'id, createdAt',
      callingCards: 'id, pinned, archived, createdAt, targetDate',
      ledgerEntries: 'id, direction, type, channel, date, createdAt',
      budgets: 'id, period, createdAt',
      assets: 'id, category, status, createdAt',
      wishes: 'id, parentId, attribute, status, createdAt, archivedAt',
      navigatorSessions: 'id, dateKey, presetId, createdAt, updatedAt',
      navigatorMessages: 'id, sessionId, createdAt',
      navigatorMemos: 'id, source, status, importance, createdAt',
      navigatorPresets: 'id, isBuiltin, createdAt'
    });

    // v13（批2 影时间高塔）：新增区层表
    this.version(13).stores({
      strata: 'id, level, status, createdWeekKey, createdAt'
    });

    // v14：未缔结在线好友的自裁卡面（专辑墙 friend 卡）。
    // 主键 = 对方云端 user id ——未缔结的好友本地没有 Confidant 行，只能按云端身份索引；
    // 缔结时 materializeCoopBonds 会把它搬进新建同伴的 cardFaceDataUrl（services/social.ts）。
    // **故意不进 sync.ts 的 SYNC_TABLES**：与 confidants.customAvatarDataUrl 同口径——
    // base64 大图 + 他人肖像，只留本机，不上云。
    this.version(14).stores({
      onlineCardFaces: 'userId'
    });

    // v15：窥探命运（7 天塔罗集齐后的总占卜 + 3 天 buff）。
    // 小表（每 7 天至多 1 行），列入 SYNC_TABLES 与备份（与 dailyDivinations 同口径）。
    this.version(15).stores({
      fateGlimpses: 'id, createdAt'
    });

    // v16（v2.7.0.6）：记录配图。两张表拆开——列表只读 activityImages（缩略图几 KB 一张），
    // 原图（≤150KB）放 activityImageData，灯箱打开时按 id 取，避免 toArray 把几十 MB 拉进内存。
    // **故意不进 SYNC_TABLES 也不进主备份**：与 onlineCardFaces / 同伴自定义头像同口径，
    // 单独走「图片包」导出导入（services/backup），免得主备份塞满 base64 拖慢导入。
    this.version(16).stores({
      activityImages: 'id, activityId, createdAt',
      activityImageData: 'id'
    });

    // v17（v2.7.0.6 第 6 轮）：岁时印章。小表（一年几十行），进 SYNC_TABLES 与备份。
    this.version(17).stores({
      stamps: 'id, kind, year'
    });

    // v18（第 6 轮）：委托板。每周三行，进 SYNC_TABLES 与备份；进度不落库。
    this.version(18).stores({
      quests: 'id, weekKey'
    });

    // v19（第 13 轮 B 组 2.8）：导入音乐。第一张存 Blob 的表（≤6 首、单首 ≤20MB）；
    // 本地专属：不进 SYNC_TABLES、不进主备份；「清空数据」清，导入备份不动它。
    this.version(19).stores({
      bgmTracks: 'id, createdAt'
    });

    // v20（第 28 批 · G2）：助手操作日志。一张卡一行（id = 卡片消息 id），撤销要用的改前值在 undoJson；
    // 本地专属：不进 SYNC_TABLES、不进主备份；「清空数据」清（在 ALL_LOCAL_TABLES 里）。
    this.version(20).stores({
      navigatorActions: 'id, kind, createdAt, undoneAt'
    });

    // v21（第 38 批 k）：记账账户。以前「渠道」只是 settings 里的一串名字；现在一个账户一行（类型 / 尾号 / 额度 / 还款日…）。
    // 和记账三表同口径：本地专属，不进 SYNC_TABLES（财务数据永不上云），进主备份（备份是它唯一的迁移载体）。
    // 不在这里写 upgrade 搬数据：旧渠道名在 settings 里、流水在另一张表，统一由 store.ensureLedgerAccounts 在读账时补建
    // （空表 = 从旧渠道名搬家；流水里冒出没登记的名字 = 补登记），导入旧备份走的也是同一条路。
    this.version(21).stores({
      ledgerAccounts: 'id, name, kind, createdAt'
    });

    // v22（第 38 批 r）：记账簿记（一类一行，见 types 的 LedgerMetaRow）。以前预算周期的切法在 settings 里——那张表会上云，
    // 而且只有「现在的切法」一份，改一次就把过去每一期都重新划了。和记账各表同口径：不进 SYNC_TABLES，进主备份。
    // 同样不写 upgrade：由 store.loadLedger 在第一次读账时从旧设置建出来（顺手把发薪日用户的预算换成新键），导入旧备份走的也是同一条路。
    this.version(22).stores({
      ledgerMeta: 'id'
    });

    // v23（第 38 批 gg）：同步要逐条合并，得知道「上次两边对齐时是什么样」（syncBase：一张表一行 JSON），
    // 没用上的那一份留 7 天能换回来（syncLog）。都是同步自己的账：本地专属，不进 SYNC_TABLES、不进主备份；
    // 清空数据 / 导入备份时一起清（在 ALL_LOCAL_TABLES 里）——数据整体换了一份，它们就不作数了。
    this.version(23).stores({
      syncBase: 'id',
      syncLog: 'id, at'
    });

    installTouch(this);
  }
}

export const db = new PGTDatabase();

// 数据库连接测试
db.open().catch(error => {
  console.error('数据库连接失败:', error);
});
