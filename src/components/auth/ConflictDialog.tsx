import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { computeSyncDiff } from '@/services/sync';
import type { SyncDiff } from '@/services/sync';
import { useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { DownloadIcon, UploadIcon } from '@/components/icons';
import { SheetModal } from '@/components/SheetModal';
import { AltButton, DangerButton, Field, FormError } from '@/ui/dialog/parts';

interface Props {
  isOpen: boolean;
  onKeepLocal: () => Promise<void> | void;
  onKeepCloud: () => Promise<void> | void;
  onClose: () => void;
}

type Side = 'local' | 'cloud' | null;

/** 要在对比里展示的几张表（选择最有辨识度的几张，避免一屏塞满） */
const HIGHLIGHT_TABLES: Array<{ key: string; label: string }> = [
  { key: 'activities', label: '活动' },
  { key: 'todos', label: '任务' },
  { key: 'confidants', label: '同伴' },
  { key: 'summaries', label: '总结' },
  { key: 'dailyDivinations', label: '每日塔罗' },
  { key: 'longReadings', label: '中长期占卜' },
];

export const ConflictDialog = ({ isOpen, onKeepLocal, onKeepCloud, onClose }: Props) => {
  const [busy, setBusy] = useState<Side>(null);
  const [error, setError] = useState('');

  const [diff, setDiff] = useState<SyncDiff | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);
  /** 对账读数失败（含 SDK autocancel / 离线 / 权限）；与 diff=null 一起决定是否显示"—" */
  const [diffError, setDiffError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const localUserName = useAppStore(s => s.user?.name ?? '').toString();
  const cloudUser = useCloudStore(s => s.cloudUser);
  const cloudNickname =
    (cloudUser?.nickname as string | undefined) ||
    (cloudUser?.username as string | undefined) ||
    (cloudUser?.email as string | undefined) ||
    '云端档案';

  // 打开时加载对比数据。
  //
  // ⚠️ 失败必须显式记账（v2.7.0.4）：这里原来只 console.warn，diff 保持 null，
  // 而下面的呈现层是 `n ?? 0` —— 于是"读不到"被渲染成一排理直气壮的 **0**，
  // 用户看到「本机 0 条」很可能就选"保留云端"，把新设备上刚写的数据一把抹掉。
  // 现在读不到就是读不到：数字显示 "—"、顶上挂红字警示、给一颗重试。
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    setDiff(null);
    setError('');
    setDiffError(false);
    setLoadingDiff(true);
    computeSyncDiff()
      .then(d => {
        if (!alive) return;
        setDiff(d);
        // computeSyncDiff 也会**正常返回 null**（未登录 / 拿不到 userId），
        // 同样是"没读到数"，一起走失败态
        if (!d) setDiffError(true);
      })
      .catch(err => {
        console.warn('[ConflictDialog] computeSyncDiff failed', err);
        if (alive) setDiffError(true);
      })
      .finally(() => { if (alive) setLoadingDiff(false); });
    return () => { alive = false; };
  }, [isOpen, reloadKey]);

  const handle = async (choice: 'local' | 'cloud') => {
    setError('');
    setBusy(choice);
    try {
      if (choice === 'local') await onKeepLocal();
      else await onKeepCloud();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '同步失败，请稍后重试');
    } finally {
      setBusy(null);
    }
  };

  const tablesForDisplay =
    diff?.tables.filter(t => HIGHLIGHT_TABLES.some(h => h.key === t.key)) ?? [];

  const byKey = (key: string) => tablesForDisplay.find(t => t.key === key);

  // 关系到数据去留：点外面、返回键、ESC、往下拖都不关（busy 常锁），只有「稍后再决定」能走
  return (
    <SheetModal
      isOpen={isOpen}
      onClose={onClose}
      busy
      closeOnBackdrop={false}
      closable={false}
      title="两个房间的档案"
      footer={
        <button type="button" onClick={onClose} disabled={busy !== null} className="w-full rounded-xl bg-gray-100 disabled:opacity-50 dark:bg-gray-800">
          稍后再决定
        </button>
      }
    >
      <p className="text-[14px] leading-relaxed">本机与云端都有档案，看一眼再选择保留哪一份</p>

      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        <SideColumn
          title="本机"
          name={localUserName || '（未命名）'}
          total={diff?.localTotal}
          latest={diff?.localLatest}
          loading={loadingDiff}
          count={(key) => byKey(key)?.localCount}
          other={(key) => byKey(key)?.cloudCount}
        />
        <SideColumn
          title="云端"
          name={cloudNickname}
          total={diff?.cloudTotal}
          latest={diff?.cloudLatest}
          loading={loadingDiff}
          count={(key) => byKey(key)?.cloudCount}
          other={(key) => byKey(key)?.localCount}
        />
      </div>

      {/* 读数失败：明说读不到，并把重试放在手边。绝不拿 0 冒充"读到了" */}
      {diffError && !loadingDiff && (
        <>
          <FormError>没能读到两侧的条目数（网络或登录态问题）</FormError>
          <p className="mt-2.5 text-[13px] leading-relaxed">
            上面的「—」表示<b className="font-black">未知</b>，不是 0；在读到数字之前，请不要凭这一屏做覆盖决定。
          </p>
          <AltButton className="vf-sm mt-2" onClick={() => setReloadKey(k => k + 1)}>重试</AltButton>
        </>
      )}

      {diff?.recommend && diff.recommend !== 'skip' && (
        <p className="mt-3.5 text-[14px] font-black leading-relaxed">
          建议：总条目数看上去
          {diff.recommend === 'push' ? '本机更多' : '云端更多'}
          ，如果不确定，优先选
          {diff.recommend === 'push' ? '「保留本机」' : '「保留云端」'}
        </p>
      )}

      <p className="mt-2.5 text-[13px] leading-relaxed">
        被覆盖的一侧将永久消失，无法恢复。若想保险一点，可先到"设置 → 数据管理"导出本机备份。
      </p>

      {/* 失败的原因放在两颗按钮上面：放最底下的话，小屏上要再往下滚才看得见 */}
      <FormError>{error}</FormError>

      {/* 文案改成"谁动、往哪动"的一句话（用户口径：原来的"X 覆盖 Y"绕）。
          下载在上、上传在下（与 SyncDiffDialog 同序），方向箭头是最快分辨的那一眼。
          两颗都会抹掉一边，所以都用危险样式，谁也不当高亮的主按钮 */}
      <Choice
        disabled={busy !== null}
        loading={busy === 'cloud'}
        onClick={() => handle('cloud')}
        icon={<DownloadIcon className="h-[18px] w-[18px]" />}
        title="从云端下载并覆盖"
        subtitle="保留云端档案 · 本机现有数据会被替换"
      />
      <Choice
        disabled={busy !== null}
        loading={busy === 'local'}
        onClick={() => handle('local')}
        icon={<UploadIcon className="h-[18px] w-[18px]" />}
        title="上传本地数据覆盖云端"
        subtitle="保留本机档案 · 云端现有数据会被替换"
      />
    </SheetModal>
  );
};

// ── 一侧的档案 ─────────────────────────────────────────

function SideColumn({ title, name, total, latest, loading, count, other }: {
  title: string;
  name: string;
  total?: number;
  latest?: Date | null;
  loading: boolean;
  count: (key: string) => number | undefined;
  /** 对面那一侧的条数：比出多的一边，加粗；少的一边压淡 */
  other: (key: string) => number | undefined;
}) {
  return (
    // 两张卡一样高，条数贴着底排：小屏上「最近活动」折不折行，左右两栏都对得齐
    <Field group label={title} className="vf-group !flex flex-col">
      <div className="truncate text-[15px] font-black" title={name}>{name}</div>
      <div className="mt-0.5 text-[12px] leading-relaxed">
        {loading ? '读取中…' : `合计 ${total ?? '—'} 条`}
        <br />
        最近活动：{formatLatest(latest)}
      </div>
      <dl className="mt-auto space-y-1 pt-2 text-[13px]">
        {HIGHLIGHT_TABLES.map(t => {
          const n = count(t.key), m = other(t.key);
          const less = n !== undefined && m !== undefined && n < m, more = n !== undefined && m !== undefined && n > m;
          return (
            <div key={t.key} className={`flex items-center justify-between gap-2 ${more ? 'font-black' : less ? 'opacity-60' : ''}`}>
              <dt>{t.label}</dt>
              {/* n === undefined = 没读到，显示 — 而非 0（见上方 useEffect 注释：
                  伪造的 0 会诱导用户按"对面更多"去覆盖，直接丢数据） */}
              <dd className="tabular-nums">{loading ? '…' : n ?? '—'}</dd>
            </div>
          );
        })}
      </dl>
    </Field>
  );
}

function formatLatest(d: Date | null | undefined): string {
  if (!d) return '—';
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return '—';
  const diff = Date.now() - dt.getTime();
  if (diff < 60_000) return '刚刚';
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)} 小时前`;
  if (diff < 7 * 86400_000) return `${Math.floor(diff / 86400_000)} 天前`;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const Choice = ({ disabled, loading, onClick, icon, title, subtitle }: {
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
  icon: ReactNode;
  title: string;
  subtitle: string;
}) => (
  <DangerButton onClick={onClick} disabled={disabled}>
    <span className="flex items-center gap-3 px-4 py-2.5 text-left">
      <span className="shrink-0" aria-hidden>{icon}</span>
      <span className="min-w-0">
        <span className="block">{loading ? '处理中…' : title}</span>
        <span className="mt-0.5 block text-[12px] font-bold">{subtitle}</span>
      </span>
    </span>
  </DangerButton>
);
