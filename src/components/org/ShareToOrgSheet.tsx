/**
 * 分享到据点：记录页长按一条、或者公告板上「分享记录」选一条之后到这里。
 * 选组织（加入了两个时）→ 改那一句（默认是记录原文的前 20 个字）→ 看一眼大家会看到什么 → 分享；分享完可以直接去公告板。
 * 别人看到的只有这一句和加点，不带记录原文；同一个组织每人每天 3 条。
 */
import { useEffect, useMemo, useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { refreshBoard, shareActivity } from '@/services/orgSync';
import { getUserId } from '@/services/pocketbase';
import { useAppStore } from '@/store';
import { useCloudSocialStore } from '@/store/cloudSocial';
import type { Activity } from '@/types';
import { Chips, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { ORG_POSTS_PER_DAY, ORG_POST_TEXT_MAX, buildPostSnapshot, cleanSnapshotNames, defaultShareText, displayCodename, myPostsToday } from '@/utils/orgLogic';
import { useSkin } from './base/Base';
import { errText, snapChips } from './feed';
import { Letter } from './Letter';
import { OrgEmblem } from './OrgEmblem';

/** initialOrgId：从据点页分享时先选好正在看的那个组织；不给就是第一个（自己建的排前面） */
export const ShareToOrgSheet = ({ activity, onClose, initialOrgId }: { activity: Activity | null; onClose: () => void; initialOrgId?: string | null }) => {
  const skin = useSkin(), orgs = useCloudSocialStore((s) => s.orgs), names = useAppStore((s) => s.settings.attributeNames), go = useAppStore((s) => s.setCurrentPage);
  const [orgId, setOrgId] = useState<string | null>(null), [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState<string | null>(null);
  // 每次打开从头来；顺手拉一次公告板，「今天还能分享几条」要算上别的设备上分享的
  useEffect(() => {
    if (!activity) return;
    setOrgId(initialOrgId ?? null); setText(defaultShareText(activity.description)); setBusy(false); setError(''); setDone(null);
    for (const v of orgs) void refreshBoard(v.org.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activity?.id]);

  const view = orgs.find((v) => v.org.id === orgId) ?? orgs[0], left = view ? Math.max(0, ORG_POSTS_PER_DAY - myPostsToday(view.posts, getUserId() ?? '')) : 0;
  const chips = useMemo(() => activity && view ? snapChips(cleanSnapshotNames(buildPostSnapshot(activity, names, { codename: displayCodename(view.me), tarotId: view.me.tarotId }))) : [], [activity, view, names]);
  const submit = async () => {
    if (!activity || !view) return;
    setBusy(true); setError('');
    try { await shareActivity(view.org.id, activity, text); setDone(view.org.id); } catch (e) { setError(errText(e, copyText('没分享出去，稍后再试'))); } finally { setBusy(false); }
  };
  const see = () => {
    const s = useCloudSocialStore.getState();
    s.setHideoutOrgId(done); s.setHideoutSection('board'); onClose(); go('hideout');
  };

  return (
    <SheetModal
      isOpen={!!activity} onClose={onClose} title={done ? '分享好了' : '分享到据点'} busy={busy}
      footer={done ? <SheetActions ok="去公告板看看" onOk={see} cancel="好" onCancel={onClose} />
        : <SheetActions busy={busy} disabled={!view || !text.trim() || left <= 0} onOk={() => void submit()} ok={busy ? '分享中…' : left <= 0 ? copyFill('今天的 {0} 条用完了', ORG_POSTS_PER_DAY) : '分享'} />}
    >
      <div className="space-y-5">
      {!done && orgs.length > 1 && <Field group label="分享到"><Chips cols={2} label="分享到哪个组织" value={view?.org.id ?? ''} onPick={(v) => { setOrgId(String(v)); setError(''); }} items={orgs.map(({ org }) => ({ value: org.id, label: <span className="inline-flex min-w-0 items-center gap-2"><OrgEmblem id={org.emblem} size={18} />{org.name}</span> }))} /></Field>}
      {!done && <Field label="说一句" hint={`${Array.from(text).length} / ${ORG_POST_TEXT_MAX}`}><input className="w-full px-3 py-2.5" placeholder="比如：跑完了第一个五公里" value={text} onChange={(e) => { setText(Array.from(e.target.value).slice(0, ORG_POST_TEXT_MAX).join('')); setError(''); }} /></Field>}
      {view && (
        <Field group label={done ? copyFill('已分享到「{0}」', view.org.name) : '大家会看到'}>
          <div className={`oc-page og-${skin} os-look`}><ul className={`ofs of-${skin}`}><Letter mine m={view.me} name={displayCodename(view.me)} time={copyText('刚刚')} text={text.trim() || copyText('（写一句）')} chips={chips} /></ul></div>
        </Field>
      )}
      {done ? <p className="vf-h">大家打开据点的公告板就能看到，可以给你贴标签打气。</p>
        : view && <p className="vf-h">只分享这一句和加点，不带记录原文。{left > 0 ? copyFill('今天还能在「{0}」分享 {1} 条。', view.org.name, left) : copyFill('今天在「{0}」已经分享了 {1} 条，明天再来。', view.org.name, ORG_POSTS_PER_DAY)}</p>}
      {error && <FormError>{error}</FormError>}
      </div>
    </SheetModal>
  );
};
