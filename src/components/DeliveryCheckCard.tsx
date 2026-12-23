/**
 * 「送达保障」卡的旧版（竖排设置页）长相（第 38 批 h，只有安卓）。
 * 状态与动作在 useDeliveryCheck；新版宫格设置页那张见 pages/settings/sections/DeliveryCard。
 * 测试钩子和新版一致：data-testid=delivery-card、data-delivery-item=<id> + data-ok、开关 aria-label「常驻模式」。
 */
import type { ReactNode } from 'react';
import { Mark } from '@/ui/Mark';
import { Toggle } from '@/components/Toggle';
import { DELIVERY_COPY, useDeliveryCheck } from '@/components/useDeliveryCheck';

const MARK: Record<'true' | 'false' | 'unknown', { cls: string; ch: ReactNode }> = {
  true: { cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300', ch: <Mark name="tick" size={10} /> },
  false: { cls: 'bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-300', ch: '!' },
  unknown: { cls: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400', ch: '?' },
};

/** remindersOn：每日提醒总开关。关着时只有「常驻还开着」才显示这张卡（好让人能把它关掉） */
export default function DeliveryCheckCard({ remindersOn }: { remindersOn: boolean }) {
  const d = useDeliveryCheck();
  if (!d.supported || !d.state) return null;
  if (!remindersOn && !d.state.enabled) return null;
  return (
    <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-700" data-testid="delivery-card">
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="text-sm font-bold text-gray-800 dark:text-white">{DELIVERY_COPY.title}</h4>
        <span className="text-[11px] font-semibold text-gray-400">{d.problems ? `${d.problems} 项待放行` : '查得到的都已放行'}</span>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{DELIVERY_COPY.lead}</p>

      {/* 常驻模式 */}
      <div className="mt-3 flex items-start justify-between gap-3 border-t border-gray-100 pt-3 dark:border-gray-800/60">
        <div className="flex-1">
          <h5 className="text-sm font-bold text-gray-800 dark:text-white">{DELIVERY_COPY.residentLabel}</h5>
          <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{DELIVERY_COPY.residentDesc}</p>
        </div>
        <div className="mt-0.5 flex-shrink-0">
          <Toggle checked={d.state.enabled} onChange={v => void d.toggleResident(v)} aria-label={DELIVERY_COPY.residentLabel} />
        </div>
      </div>
      {d.hiccup === 'revived' && (
        <p className="mt-2 rounded-lg bg-gray-100 px-3 py-2 text-xs leading-relaxed text-gray-600 dark:bg-gray-800 dark:text-gray-300">{DELIVERY_COPY.residentRevived}</p>
      )}
      {d.hiccup === 'refused' && (
        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-600 dark:bg-red-900/20 dark:text-red-400">{DELIVERY_COPY.residentRefused}</p>
      )}

      {/* 送达体检 */}
      <div className="mt-3 border-t border-gray-100 pt-3 dark:border-gray-800/60">
        <h5 className="text-xs font-bold tracking-wide text-gray-600 dark:text-gray-300">{DELIVERY_COPY.checkTitle}</h5>
        <div className="mt-1 divide-y divide-gray-100 dark:divide-gray-800/60">
          {d.items.map(item => {
            const key = item.ok === null ? 'unknown' : (String(item.ok) as 'true' | 'false');
            const mark = MARK[key];
            return (
              <div key={item.id} className="py-2.5" data-delivery-item={item.id} data-ok={key}>
                <div className="flex items-start gap-2.5">
                  <span aria-hidden className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${mark.cls}`}>{mark.ch}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-gray-800 dark:text-gray-100">{item.label}</div>
                    <div className={`mt-0.5 text-xs leading-relaxed ${item.ok === false ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`}>{item.status}</div>
                  </div>
                  {item.action && (
                    <button
                      onClick={() => void d.open(item.action!.page)}
                      aria-label={`${item.label}：${item.action.label}`}
                      className={`flex-shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                        item.ok === false
                          ? 'bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-300'
                          : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200'
                      }`}
                    >
                      {item.action.label}
                    </button>
                  )}
                </div>
                {/* 厂商的几步指引：占满整行 */}
                {item.steps && (
                  <div className="mt-1.5 pl-[30px] text-xs leading-relaxed text-gray-500 dark:text-gray-400" data-delivery-steps>
                    <div>{item.vendor ? `${item.vendor}上大致是这样（系统版本不同，叫法会有出入）：` : '各家系统叫法不同，大致是这样：'}</div>
                    <ol className="mt-1 list-decimal space-y-1 pl-4">
                      {item.steps.map((s, i) => <li key={i}>{s}</li>)}
                    </ol>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 一分钟后的测试提醒 */}
      <button
        onClick={() => void d.armTest()}
        aria-label={DELIVERY_COPY.testLabel}
        className="mt-2 w-full rounded-xl bg-gray-100 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
      >
        {d.test === 'armed' ? '已排好 · 再排一次' : DELIVERY_COPY.testLabel}
      </button>
      {d.test === 'armed' && <p className="mt-2 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{DELIVERY_COPY.testArmed}</p>}
      {d.test === 'failed' && <p className="mt-2 text-xs leading-relaxed text-red-600 dark:text-red-400">{DELIVERY_COPY.testFailed}</p>}
    </div>
  );
}
