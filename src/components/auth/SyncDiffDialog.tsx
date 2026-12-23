import type { SyncDiff } from '@/services/sync';
import { DownloadIcon, UploadIcon } from '@/components/icons';
import { SheetModal } from '@/components/SheetModal';
import { DangerButton, Field, SheetActions } from '@/ui/dialog/parts';
import { tableLabel } from '@/services/backupFormat';
import { agoText } from '@/utils/ago';

interface Props {
  isOpen: boolean;
  diff: SyncDiff | null;
  onKeepLocal: () => Promise<void> | void;
  onKeepCloud: () => Promise<void> | void;
  /** 不整体覆盖，改去「和云端对一对」逐表看、两边都留（第 38 批 i）。不传就不显示这个出口 */
  onReview?: () => void;
  onDismiss: () => void;
}

export function SyncDiffDialog({ isOpen, diff, onKeepLocal, onKeepCloud, onReview, onDismiss }: Props) {
  // diff 置空就是关：退场那一下 SheetModal 会留住上一帧，下面的派生值走空安全默认即可
  const changed = diff ? diff.tables.filter(t => t.diff !== 0) : [];
  const isConsistent = !!diff && !diff.hasDiff;
  const isMinor = !!diff && diff.hasDiff && !diff.significant;

  const headline = isConsistent
    ? '本地与云端数据一致'
    : isMinor
    ? '存在小幅差异，不会自动覆盖'
    : '本地与云端存在较大差异';
  const subline = isConsistent
    ? '所有同步表的条目数量相同，可放心跳过。'
    : isMinor
    ? '差距较小，通常是最近几条增减；如需同步请手动选择方向。'
    : '为避免误覆盖，请参考时间戳与条目差后确认同步方向。';

  const recommendLabel = diff?.recommend === 'push'
    ? '本地记录更多 → 可选择推送到云端'
    : diff?.recommend === 'pull'
    ? '云端记录更多 → 可选择拉取到本地'
    : '两侧记录总数相同';

  return (
    <SheetModal
      isOpen={isOpen && !!diff}
      // 只有真的点了（点外面、✕）才算「暂不处理」；返回键、ESC、往下拖都不算，免得手一滑把这次提醒划掉
      onClose={how => { if (how === 'tap') onDismiss(); }}
      title={isConsistent ? '两边一致' : '两边不同'}
      footer={
        isConsistent ? (
          <SheetActions ok="知道了" onOk={onDismiss} />
        ) : onReview ? (
          // 高亮的是两边都留的那条路，不是覆盖
          <SheetActions
            cancel="暂不处理"
            onCancel={onDismiss}
            ok={<>逐表对一对<small className="block text-[12px] leading-tight">不覆盖，两边都留</small></>}
            onOk={onReview}
          />
        ) : (
          <button type="button" onClick={onDismiss} className="w-full rounded-xl bg-gray-100 dark:bg-gray-800">暂不处理</button>
        )
      }
    >
      {diff && (
        <>
          <p className="text-[13px] leading-relaxed"><b className="block text-[15px] font-black">{headline}</b>{subline}</p>

          <div className="mt-3.5 grid grid-cols-2 gap-2.5">
            <SummaryCard label="本地" total={diff.localTotal} latest={diff.localLatest} />
            <SummaryCard label="云端" total={diff.cloudTotal} latest={diff.cloudLatest} />
          </div>

          {!isConsistent && <p className="mt-3.5 text-[14px] font-black leading-relaxed">{recommendLabel}</p>}

          {/* 差异明细 */}
          {changed.length > 0 && (
            <Field group label="条目差异（按云端 - 本地）" className="mt-3.5">
              {/* 一张网格（li 用 contents）：每行位数不一样，三列数字也对得齐 */}
              <ul className="vf-group grid grid-cols-[minmax(0,1fr)_auto_auto_auto] gap-x-3 gap-y-2 text-[13px] tabular-nums">
                {changed.map(t => (
                  <li key={t.key} className="contents">
                    <span className="truncate">{tableLabel(t.key)}</span>
                    <span className="text-right">本地 {t.localCount}</span>
                    <span className="text-right">云端 {t.cloudCount}</span>
                    <span className="text-right font-black">{t.diff > 0 ? '+' : ''}{t.diff}</span>
                  </li>
                ))}
              </ul>
            </Field>
          )}

          {/* 文案与 ConflictDialog 统一成"谁动、往哪动"（用户口径：「X 覆盖 Y」两句话长得太像，读一遍分不清方向）。
              上下排：两句是 8/10 个汉字，并排塞在半幅按钮里，小屏（SE 320px 宽）必折行断在「端」上。
              两颗都会抹掉一边，都用危险样式 */}
          {!isConsistent && (
            <>
              <DangerButton onClick={() => void onKeepCloud()}>
                <span className="inline-flex items-center gap-2"><DownloadIcon className="h-[18px] w-[18px]" />从云端下载并覆盖</span>
              </DangerButton>
              <DangerButton onClick={() => void onKeepLocal()}>
                <span className="inline-flex items-center gap-2"><UploadIcon className="h-[18px] w-[18px]" />上传本地数据覆盖云端</span>
              </DangerButton>
            </>
          )}

          <p className="mt-3.5 text-[12px] leading-relaxed">
            自动同步只动变了的内容；遇到会让某一边少掉一大截的情况（比如本机数据清空过），才弹出本窗口请你确认方向。
          </p>
        </>
      )}
    </SheetModal>
  );
}

function SummaryCard({ label, total, latest }: { label: string; total: number; latest: Date | null }) {
  return (
    <Field group label={label} className="vf-group">
      <div className="text-[26px] font-black leading-tight tabular-nums">{total}</div>
      <div className="text-[12px] leading-relaxed">条目总数<br />最新：{agoText(latest)}</div>
    </Field>
  );
}
