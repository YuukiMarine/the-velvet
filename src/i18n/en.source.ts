/**
 * 英文：按界面原句译的那部分。键是源码里的中文原句，一个字都不能差（tests/unit/i18n.test.ts 会挑出对不上的）；缺的退回中文。
 *
 *   npm run i18n:todo                     还没译的，按文件分好组
 *   npm run i18n:todo -- pages/Ledger     只看路径里带这一段的
 *
 * 专有名词写 {@shadow}，数量要变形的写 {0, plural, one{# day} other{# days}}。
 * 现在只译了各页都在用的词，够把这条路走通；还没到能给用户开语言开关的程度。
 */
export const enSource: Record<string, string> = {
  '靛蓝色房间': '{@app.name}', '逆影战场': '{@shadow} Battle', '同伴': '{@companion}', '羁绊': '{@bond}', '助手': '{@assistant}', '逆境试炼': '{@trial}', '逆流': '{@countercurrent}', '委托板': '{@quest.board}',
  '删除': 'Delete', '保存': 'Save', '返回': 'Back', '收起': 'Collapse', '展开': 'Expand', '取消': 'Cancel', '关闭': 'Close', '编辑': 'Edit', '撤销': 'Undo', '重试': 'Try again', '添加': 'Add', '完成': 'Done', '确认': 'Confirm', '重置': 'Reset',
  '知道了': 'Got it', '再想想': 'Not yet', '稍后再说': 'Later', '离开': 'Leave', '开始': 'Start', '暂停': 'Pause', '关掉': 'Turn off', '写好了': 'Done writing', '接着写': 'Keep writing', '再放一遍': 'Play again', '确认删除': 'Delete it',
  '处理中…': 'Working…', '保存中…': 'Saving…', '发送中…': 'Sending…', '加载中…': 'Loading…',
  '保存失败': 'Couldn\'t save', '发送失败': 'Couldn\'t send', '复制失败': 'Couldn\'t copy', '图片处理失败': 'Couldn\'t read that picture', '出了点问题': 'Something went wrong', '没存上，再试一次': 'Not saved. Try again', '没存上，稍后再试': 'Not saved. Try again later',
  '已复制': 'Copied', '已取消': 'Cancelled', '已归档': 'Archived', '改好了': 'Updated', '未登录': 'Signed out', '用户信息缺失': 'No account data', '找不到这个组织了': 'This {@org} no longer exists',
  '设置': 'Settings', '记录': 'Records', '任务': 'Tasks', '成就': 'Awards', '统计': 'Statistics', '菜单': 'Menu', '记账': 'Ledger', '目标': 'Goal', '愿望': 'Wishes', '总结': 'Summary', '成长总结': 'Growth summary', '记事本': 'Notebook',
  '本周目标': 'This week\'s goal', '今日任务': 'Today', '今日塔罗': 'Today\'s card', '中长期占卜': 'Long reading', '补记': 'Backfill', '归档': 'Archive', '重要': 'Important', '自定义': 'Custom', '属性': 'Attributes', '全部': 'All', '名字': 'Name', '日期': 'Date', '你': 'You', '我': 'Me',
  '正位': 'Upright', '逆位': 'Reversed', '塔罗': 'Tarot', '解读': 'Reading', '未来': 'Ahead',
  '知识': 'Knowledge', '胆量': 'Guts', '灵巧': 'Dexterity', '温柔': 'Kindness', '魅力': 'Charm',
  '今天': 'Today', '现在': 'Now', '晚上': 'Evening', '每日': 'Daily', '单次': 'Once', '今天截止': 'Due today', '就是今天': 'It\'s today', '{0} 天后': '{0, plural, one{In # day} other{In # days}}', '下一步': 'Next',
  '周一': 'Mon', '周二': 'Tue', '周三': 'Wed', '周四': 'Thu', '周五': 'Fri', '周六': 'Sat', '周日': 'Sun',
  '{0} 条': '{0, plural, one{# entry} other{# entries}}', '{0} 分钟': '{0} min', '还差 {0} pt': '{0} pt to go', '删除「{0}」？': 'Delete “{0}”?', '距 Lv.{0}': 'To Lv.{0}', '已达最高等级': 'Max level', '一条记录最多 {0} 张，多出的没有加': 'Up to {0} pictures per record. The rest were left out',
  '支出': 'Expense', '收入': 'Income', '转账': 'Transfer', '退款': 'Refund', '还款': 'Repayment', '对账': 'Reconcile', '账户': 'Accounts', '金额': 'Amount', '不指定账户': 'No account',
  '专注': 'Focus', '正计时': 'Stopwatch', '歇一会儿': 'Take a break',
  '弱点': 'Weakness', '伤害': 'Damage', '暴击': 'Critical', '蓄力': 'Charge', '强化': 'Buff', '回复': 'Heal', '增伤': 'Damage up', '易伤': 'Vulnerable', '共鸣': 'Resonance',
  '查看图片': 'View picture', '上一张': 'Previous', '下一张': 'Next', '功能入口': 'Shortcuts',
};
