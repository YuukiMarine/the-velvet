/**
 * 云同步免责声明（FINAL_SPRINT_PRD FS1.2）。
 *
 * 出现时机两处：
 *   ① gate：首次登录云端 —— LoginModal 在表单前先出这一页，同意才进登录；
 *   ② catchup：存量已登录用户 —— 账号页补弹一次（不阻断，可以先不同意）。
 * 同意即写 settings.cloudConsentAt（ISO），随 settings 上云，多设备只需同意一次。
 *
 * ⚠️ 文案为骨架稿，终稿走文案总批；条款事实必须与代码口径一致（见 services/sync.ts 字段账本）。
 */
import { Mark, type MarkName } from '@/ui/Mark';
import { SheetModal } from '@/components/SheetModal';
import { SheetActions } from '@/ui/dialog/parts';
import { useBackHandler } from '@/utils/useBackHandler';

const CLAUSES: { icon: MarkName; title: string; body: string }[] = [
  {
    icon: 'candle',
    title: '用爱发电，不保证永远在线',
    body: '同步服务器开发者自费维护，哪天费用或精力跟不上可能会关停。如果真要关（大概不会）会提前公告，留出导出的时间。',
  },
  {
    icon: 'lock',
    title: '不看，不用，不给别人',
    body: '你的数据只用于"把这台设备的记录搬到另一台"这一件事。开发者不会翻阅内容，不做分析、不训练模型、不交给第三方。',
  },
  {
    icon: 'house',
    title: '有些东西只留在本机',
    body: '记账的每一笔、与助手和同伴的聊天原文、手机读到的步数和运动，只存在你的设备里，永远不上传（你点了「记下」的那一条算成长记录，和别的记录一起同步）。愿望清单、助手的记忆默认也留在本地，要不要上云，由你在「同步哪些内容」里打开。',
  },
  {
    icon: 'key',
    title: 'AI 的 API Key 默认只留在本机',
    body: 'Key 默认不上传。想换设备不用重填的话，在「同步哪些内容」里打开「AI 的 API Key」，它才会随设置同步。',
  },
  {
    icon: 'basket',
    title: '重要的东西请自己也存一份',
    body: '同步随时能关，云端数据能一键删掉。可以隔一阵子在「账号与数据」导出一份，自己留着。',
  },
];

const TEXT = {
  gate: {
    title: '用云同步之前',
    intro: '看完再决定。不同意也能照常使用，只是数据只留在这台设备上。',
    decline: '先不用云同步',
  },
  catchup: {
    title: '云同步的几点说明',
    intro: '你的账号已经在用云同步了，这几条补给你看。不同意的话下次进这一页还会再问一次。',
    decline: '先不同意',
  },
} as const;

/**
 * 要在两颗按钮里选一个：点外面、ESC、往下拖都不关（busy 常锁）。
 * 返回键：gate 等于「先不用云同步」（那时还没登录，退回去就是）；catchup 只吞掉，免得一次误触就当成表过态。
 */
export function CloudConsentModal({ isOpen, onAccept, onDecline, variant = 'catchup' }: {
  isOpen: boolean; onAccept: () => void; onDecline: () => void; variant?: 'gate' | 'catchup';
}) {
  const text = TEXT[variant];
  // SheetModal 锁着时会把返回键吞掉；这一条比它晚入栈，先轮到
  useBackHandler(isOpen && variant === 'gate', onDecline);
  return (
    <SheetModal
      isOpen={isOpen}
      onClose={onDecline}
      busy
      closeOnBackdrop={false}
      closable={false}
      title={text.title}
      footer={<SheetActions cancel={text.decline} onCancel={onDecline} ok="我明白了，继续" onOk={onAccept} />}
    >
      <p className="text-[14px] leading-relaxed">{text.intro}</p>
      <ul className="mt-4 space-y-4">
        {CLAUSES.map(c => (
          <li key={c.title} className="flex gap-3">
            <Mark name={c.icon} size={22} className="mt-0.5" />
            <div className="min-w-0">
              <b className="block text-[15px] font-black leading-relaxed">{c.title}</b>
              <p className="text-[13px] leading-relaxed">{c.body}</p>
            </div>
          </li>
        ))}
      </ul>
    </SheetModal>
  );
}
