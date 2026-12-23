/** 举报：先选理由（App Store 对用户内容的要求）。公告板上的一条、作战的那句话和分工都走这里 */
import { ActionSheet } from '@/components/ActionSheet';
import { copyText } from '@/i18n/core';
import { reportPostFromUi } from '@/services/orgSync';
import type { OrgPost } from '@/types';
import { REPORT_REASONS, errText } from './feed';

export const ReportSheet = ({ post, done, onClose, onSay }: { post: OrgPost | null; /** 报完说什么 */ done: string; onClose: () => void; onSay: (s: string) => void }) => (
  <ActionSheet
    isOpen={!!post} onClose={onClose} title="举报的理由"
    actions={REPORT_REASONS.map((r) => ({
      label: copyText(r.label),
      onClick: () => { if (post) void reportPostFromUi(post, r.id).then(() => onSay(done), (e) => onSay(errText(e, copyText('举报没发出去，稍后再试')))); },
    }))}
  />
);
