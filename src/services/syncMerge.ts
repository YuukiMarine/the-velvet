/**
 * 同步的「口径」（v2.7.0.6 第 3 轮起；第 38 批 gg 把合并本身搬去了 syncRows）——纯函数，不碰网络和数据库。
 *
 * 这里只回答两件事：两行算不算一样（comparableRow）、两边的哪一行对哪一行（rowKeyOf）。
 * 怎么合在 syncRows，给人看的说法在 syncWords。
 * 行键：绝大多数表是 id；任务完成按 (todoId, date)（两台设备各自完成同一天会生成两个 id，不能都留）；
 * 每日塔罗按 date；助手会话行按 (dateKey, presetId)（第 31 批：每台设备每天各建一行）；
 * 设置 / 客人档案 / 战场状态是单行表，整表当一行。
 * 助手的两张表有自己的合法：记忆按字段合（「别再提」「作废」这类粘性标记哪边有都算、用过几次取大），
 * 会话行留本机那行、补上云端多出来的摘要。
 */

type Row = Record<string, unknown>;

/** 单行表：整张表就是一行 */
export const SINGLE_ROW_TABLES: ReadonlySet<string> = new Set(['settings', 'users', 'battleStates']);

/**
 * settings 里按设备生效的开关：拉取时一律用本机的值（见 sync.ts 的 localizeCloudRows），比较两边是否一样时不看。
 * 它们随 settings 整行上云，另一台设备一推、这台一拉，「这台设备不上传 Key / 愿望」的选择就被对方的覆盖回来了。
 */
export const SETTINGS_DEVICE_KEYS = ['syncExcludedTables', 'syncConfidantsToCloud', 'syncCloudApiKey', 'syncWishesToCloud', 'syncNavigatorToCloud',
  // 导入音乐（第 13 轮 B 组）：曲目只在本机，槽位 id 在别的设备上没有意义
  'bgmEnabled', 'bgmVolume', 'bgmBattleTrackId', 'bgmBossTrackId', 'bgmTowerTrackId', 'bgmHomeTrackIds', 'bgmNoticeSeen',
  // 第 31 批：只对这台设备有意义的几个开关——自动加到系统日历（原生才有）、AI 写完的本机通知、
  // 原生工具调用试验（看这台设备配的服务商）、响应系统静音（iOS / 安卓默认值不同）
  'todoAutoCalendar', 'aiJobDoneNotify', 'navigatorNativeTools', 'soundRespectSilent',
  // 第 48 批 b：小组件自己取天气——KEY 和城市本来就只在这台设备上
  'weatherWidget'] as const;

/**
 * settings 里的「簿记」字段（第 38 批 i）：打开一次 App、每天的封顶计数、同步自己记的指纹……它们会自己变，
 * 没有「用户在这台设备上改了设置」的意思。以前它们算进比较，于是什么都没做也会被判成「设置两边不同」。
 *   · 比较两边是否一样时不看（判定要不要推 / 拉 / 合，都是这个口径）；
 *   · 拉取时本机有值就留本机的（云端那份是别的设备的计数），本机没有才用云端的；
 *   · 仍随 settings 整行上云（别的原因要推这一行时带着走）。
 */
export const SETTINGS_VOLATILE_KEYS = [
  // 「上次打开」与回归面板防重入
  'lastOpenedAt', 'lastReturnPanelAt',
  // 记账（账本身只存本机）：当日奖励封顶计数、上次用的渠道、选择器展开没有
  'ledgerRewardDate', 'ledgerSpToday', 'ledgerAttrToday', 'ledgerBonusSpToday', 'ledgerLastChannel', 'ledgerChannelsExpanded',
  // 助手：今天问候过没有
  'navigatorLastGreetDate', 'navigatorGreetDates',
  // 上手四件事做到哪了（第 48 批 c）：老客人开机会自己补记，不算「改了设置」
  'starter',
  // 头像上次传的是哪一张（同步自己记的）；今日委托 ↔ 属性的 AI 对应结果（后台自动算的缓存，每台各算各的）
  'lastUploadedAvatarSig', 'lifeQuestAttrMap',
] as const;

/**
 * settings 里「只看有没有、不看值」的字段（第 38 批 i）：一次性迁移盖的时间戳。每台设备各跑各的迁移、各盖各的时间，
 * 值不一样不代表设置不同；但「有没有」要比——云端那行没有它 = 那是没迁移过的旧设备推上来的，拉下来之后本机要补跑一次迁移。
 * 拉取时两边都有就留本机的值。
 */
export const SETTINGS_PRESENCE_KEYS = ['tasksMergeMigratedAt'] as const;

const SETTINGS_COMPARE_IGNORE: ReadonlySet<string> = new Set<string>([...SETTINGS_DEVICE_KEYS, ...SETTINGS_VOLATILE_KEYS]);

/**
 * 行上「最后一次真改动」的时刻（毫秒；第 38 批 gg，db/touch 在写库时自己盖）：两边改了同一处时看谁新。
 * 它跟着行一起上云，但不代表内容——比较两边一样不一样时不看。
 */
export const TOUCHED = 'touchedAt';

/**
 * 行上只留本机、不上云的字段（上云前剥掉、拉回来时补上，见 sync.ts 的 stripForCloud / localizeCloudRows）；
 * 只动了它们也不算「这一行改过」（db/touch）。设置里的 API Key 另有开关，不在这儿。
 */
export const LOCAL_ONLY_FIELDS: Readonly<Record<string, readonly string[]>> = {
  // 记录上的天气（第 6 轮）：它是「那台设备当时看到的天气」，不是记录内容
  activities: ['weather'],
  // 桌面上勾的那一下的编号（第 38 批 jj）：只有勾它的那台手机用得着
  todoCompletions: ['tick'],
  // 同伴的两张图；cardFaceSourceUrl 跟着卡面走（第 35 批）：它说的是本机这张卡面裁自哪张头像，上云会把另一台的对不上
  confidants: ['customAvatarDataUrl', 'cardFaceDataUrl', 'cardFaceSourceUrl'],
  settings: ['backgroundImage', 'backgroundOrientation', 'weatherApiKey', 'weatherApiHost', 'weatherCity',
    'bgmEnabled', 'bgmVolume', 'bgmBattleTrackId', 'bgmBossTrackId', 'bgmTowerTrackId', 'bgmHomeTrackIds', 'bgmNoticeSeen'],
  // 追问用的原始 prompt 里有愿望标题和记录原文：绕过了「愿望默认只存本地」。代价是别的设备拉到这份总结后不能再追问
  summaries: ['reqContext'],
};

/** 设置里的 API Key：默认不上传（syncCloudApiKey 打开才传） */
export const SETTINGS_KEY_FIELDS = ['summaryApiKey', 'openaiApiKey', 'aiProfiles'] as const;
/**
 * 连接三件套跟着 Key 走：本机有自己的 Key 就一直用自己这套。不上传 Key 的设备之间不拿它们当差异（第 38 批 gg）——
 * 以前两台各配各的服务商，每同步一次就互相把对方这几项改回来一次。
 */
export const SETTINGS_CONN_FIELDS = ['summaryApiProvider', 'summaryApiBaseUrl', 'summaryModel'] as const;

/** 不用 instanceof：IndexedDB 读出来的 Date 可能来自另一个 realm（iframe / 测试壳换过 Date），instanceof 会判错 */
export const isDate = (v: unknown): v is Date => Object.prototype.toString.call(v) === '[object Date]';

/** 稳定序列化：键排序、Date 变 ISO，两边内容一样就得到同一串 */
export function stableStringify(v: unknown): string {
  return JSON.stringify(normalize(v));
}
function normalize(v: unknown): unknown {
  if (isDate(v)) return isNaN(v.getTime()) ? null : v.toISOString();
  if (Array.isArray(v)) return v.map(normalize);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Row).sort()) {
      const val = (v as Row)[k];
      if (val === undefined) continue;
      out[k] = normalize(val);
    }
    return out;
  }
  return v;
}

/** 助手会话行的对齐键：同一天、同一个人格就是同一行（两台设备各有各的 id） */
export const sessionPairKey = (row: Row): string => `${String(row.dateKey ?? '')}|${String(row.presetId ?? '')}`;

/** 同一天同一人格的两行会话：留 base（本机那行，消息挂在它的 id 上），缺的摘要从 other 补，开过口哪边算都算 */
export function mergeSessionRows(base: Row, other: Row): Row {
  const out: Row = { ...base };
  for (const f of ['compactedSummary', 'personaSummary', 'diary'] as const) {
    if (!out[f] && other[f]) out[f] = other[f];
  }
  // 这边删过日记就别让云端那份又回来
  if (base.diaryDeleted === true) { out.diaryDeleted = true; delete out.diary; }
  if (base.userSpoke === true || other.userSpoke === true) out.userSpoke = true;
  else if (out.userSpoke === undefined && other.userSpoke !== undefined) out.userSpoke = other.userSpoke;
  const bc = toTime(base.createdAt), oc = toTime(other.createdAt);
  if (oc && (!bc || oc < bc)) out.createdAt = other.createdAt;
  const bu = toTime(base.updatedAt), ou = toTime(other.updatedAt);
  if (ou > bu) out.updatedAt = other.updatedAt;
  return out;
}

/** 助手记忆的「簿记字段」：每轮召回都会动，比较两边是不是同一条时不看它们（不然几乎每条都算冲突） */
export const MEMO_BOOKKEEPING = ['lastRecalledAt', 'recallCount', 'usedCount', 'lastUsedAt', 'followUpOffered'] as const;
const withoutBookkeeping = (row: Row): Row => {
  const out: Row = { ...row };
  delete out[TOUCHED];
  for (const k of MEMO_BOOKKEEPING) delete out[k];
  return out;
};

/**
 * 「比较用」的一行（第 38 批 i）：把不代表内容改动的字段去掉——settings 的设备开关和簿记、助手记忆的召回簿记、
 * 每一行上「最后一次真改动」的时间戳（第 38 批 gg）。
 * 同步判定（这张表两边一样不一样）和逐条合并（这一行动没动过）用的是同一个口径。
 */
export function comparableRow(table: string, row: Row): Row {
  if (!row || typeof row !== 'object') return row;
  if (table === 'settings') {
    const out: Row = {};
    for (const k of Object.keys(row)) if (k !== TOUCHED && !SETTINGS_COMPARE_IGNORE.has(k)) out[k] = row[k];
    for (const k of SETTINGS_PRESENCE_KEYS) {
      if (out[k]) out[k] = true; else delete out[k];
    }
    return out;
  }
  if (table === 'navigatorMemos') return withoutBookkeeping(row);
  if (row[TOUCHED] === undefined) return row;
  const { [TOUCHED]: _t, ...rest } = row;
  void _t;
  return rest;
}

/** 同一条记忆、只差召回簿记：簿记取两边大的 / 新的，别的不动（拉取时用：云端那行的内容 + 本机也记过的次数） */
export function mergeMemoBookkeeping(base: Row, other: Row): Row {
  const out: Row = { ...base };
  for (const k of ['recallCount', 'usedCount', 'followUpOffered'] as const) {
    const v = Math.max(Number(base[k] ?? 0), Number(other[k] ?? 0));
    if (v > 0) out[k] = v;
  }
  for (const k of ['lastRecalledAt', 'lastUsedAt'] as const) {
    if (toTime(other[k]) > toTime(out[k])) out[k] = other[k];
  }
  return out;
}
const PROMISE_RANK: Record<string, number> = { waiting: 0, asked: 1, resolved: 2, expired: 2 };

/**
 * 同一条记忆两边不一样（第 31 批）：以 base（新的那边）为底，再按字段合——
 *   · 「别再提」（muted）、作废（invalidAt / supersededBy）这类用户或整理器做过的标记，哪边有都留，有了就归档；
 *   · 未完话头（followUp）是一次性的：哪边已经用掉（没了），合并后也没有；
 *   · 用过几次 / 上次想起：取大的；约定问到哪一步：走得远的那边算。
 * 人格归属、置顶、文字按底的那边。
 */
export function mergeMemoRows(base: Row, other: Row): Row {
  const out: Row = { ...base };
  if (base.muted === true || other.muted === true) out.muted = true;
  if (!out.invalidAt && other.invalidAt) out.invalidAt = other.invalidAt;
  if (!out.supersededBy && other.supersededBy) out.supersededBy = other.supersededBy;
  if (out.invalidAt || out.supersededBy) out.status = 'archived';
  if (!base.followUp || !other.followUp) delete out.followUp;
  for (const k of ['recallCount', 'usedCount', 'promiseDeferred', 'followUpOffered'] as const) {
    const v = Math.max(Number(base[k] ?? 0), Number(other[k] ?? 0));
    if (v > 0) out[k] = v;
  }
  for (const k of ['lastRecalledAt', 'lastUsedAt', 'promiseClosedAt'] as const) {
    if (toTime(other[k]) > toTime(out[k])) out[k] = other[k];
  }
  if (base.promiseCheered === true || other.promiseCheered === true) out.promiseCheered = true;
  const br = PROMISE_RANK[String(base.promiseState ?? '')] ?? -1;
  const or = PROMISE_RANK[String(other.promiseState ?? '')] ?? -1;
  if (or > br) out.promiseState = other.promiseState;
  return out;
}

/** 行键 */
export function rowKeyOf(table: string, row: Row): string {
  if (SINGLE_ROW_TABLES.has(table)) return '__single__';
  if (table === 'navigatorSessions') return sessionPairKey(row);
  if (table === 'todoCompletions') return `${String(row.todoId ?? '')}|${String(row.date ?? '')}`;
  if (table === 'dailyDivinations' || table === 'dailyEvents') return String(row.date ?? row.id ?? '');
  return String(row.id ?? stableStringify(row));
}

export const toTime = (v: unknown): number => {
  if (isDate(v)) return v.getTime();
  if (typeof v === 'string' || typeof v === 'number') { const t = new Date(v).getTime(); return isNaN(t) ? 0 : t; }
  return 0;
};
