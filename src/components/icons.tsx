/**
 * icons — 行动域共享图标（UI_AUDIT_V2.5.md §3.2：收敛 6 处重复 inline SVG path）。
 *
 * 约束：
 *   - viewBox="0 0 16 16"，path / fill / stroke 与原 inline SVG 逐字一致
 *     （只做收敛，不做重绘——替换后零视觉 diff）；
 *   - 一律 currentColor：颜色永远由父级 text-* 类控制，图标自身不带色；
 *   - className 默认 'w-3.5 h-3.5'（全部现存调用点的事实尺寸），可覆盖；
 *     不给默认尺寸的 SVG 会撑满容器，按钮里会爆框，故必须兜底；
 *   - 图标都是装饰性的（语义由外层按钮的 title/aria-label 承担），统一
 *     aria-hidden。
 */

export interface IconProps {
  className?: string;
}

/** 铅笔（编辑）。原 Todos.tsx:1390、Achievements.tsx:424/889/1028 共 4 处重复 */
export const EditIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true">
    <path d="M11.5 2.5a1.5 1.5 0 012.121 2.121L5.561 12.682l-2.829.707.707-2.829L11.5 2.5z" />
  </svg>
);

/** 垃圾桶（删除）。原 Todos.tsx:187/1399/1473、Achievements.tsx:402/435/1041 共 6 处重复 */
export const TrashIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true">
    <path d="M5 2h6l1 1H3L5 2zm-2 2h10l-1 9H4L3 4zm3 2v6h1V6H6zm3 0v6h1V6H9z" />
  </svg>
);

/** 归档（收进盒子）。以前画的是漏斗，看着像「筛选」 */
export const ArchiveIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true">
    <path fillRule="evenodd" d="M1.500 2h13v3.600h-13ZM2.500 6.700h11V14h-11Zm3.300 1.500v1.500h4.400V8.200Z" />
  </svg>
);

/** 两张错开的牌（抽签） */
export const DrawIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true">
    <path d="M1.200 4.300 4 3.500v9.700l-.5.100Z" /><path fillRule="evenodd" d="m5.200 2.200 8-.9 1.300 12-8 .900Zm4.100 3 .5 2 2 .1-1.700 1.100.6 2-1.600-1.300-1.700 1.200.6-2-1.600-1.200 2-.1Z" />
  </svg>
);

/** 钉着的委托单 */
export const BoardIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true">
    <path fillRule="evenodd" d="M2.500 3h3.300a2.300 2.300 0 0 1 4.400 0h3.300v12h-11ZM8 2.300a1 1 0 1 0 0 2 1 1 0 0 0 0-2ZM4.700 7v1.400h6.600V7Zm0 3v1.400h4.600V10Z" />
  </svg>
);

/** 漏斗（筛选） */
export const FilterIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true"><path d="M.800 1.500h14.400L10 8.300v6.200l-4-2V8.300Z" /></svg>
);

/** 折线往上走的一页纸（总结） */
export const ReportIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M2 .500h12v15H2Zm2 10.800 2.900-3.200 2.300 2L12.200 5.400l-1.200-.9-2.100 3.200-2.200-1.900L4 8.900Zm0 1.700v1h8v-1Z" /></svg>
);

/** 放大镜（搜索） */
export const FindIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="6.500" cy="6.500" r="4.700" /><path d="m10 10 4.800 4.800" strokeLinecap="round" /></svg>
);

/** 叉（清掉、收起） */
export const CrossIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="2.600" aria-hidden="true"><path d="m2.500 2.500 11 11m0-11-11 11" strokeLinecap="round" /></svg>
);

/** 喇叭（分享给大家） */
export const ShoutIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true"><path d="M1 5.500h3.200L11 1.500v12L4.200 9.800H1Zm3.500 5.300h2.200l1 4H5.200ZM12.500 5c1.700.700 1.700 4.300 0 5Z" /></svg>
);

/** 照着再来一次 */
export const AgainIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.800" aria-hidden="true">
    <path d="M2.500 8A5.500 5.500 0 1 1 13 5.500" strokeLinecap="round" /><path d="M13 2.200v3.300H9.700" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 往回绕的箭头（恢复 / 撤销完成） */
export const RestoreIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.900" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5.600 2 2.500 5.100l3.100 3.100" /><path d="M2.800 5.100h6.400a4.200 4.200 0 0 1 0 8.400H5.500" />
  </svg>
);

/**
 * 云端下载（拉取覆盖本机）/ 上传（推送覆盖云端）。
 *
 * 这一对只服务同步方向的选择：两颗按钮的文案都是「…覆盖…」，读起来很像，
 * 箭头方向是最快分辨方向的那一眼（用户口径）。托盘同形、只有箭头反向——
 * 成对时方向差才读得出来，两个图标各画各的就失去对比意义了。
 * 与本文件其余图标不同，这两个用 24 网格（线条图标在 16 网格上会糊）。
 */
export const DownloadIcon = ({ className = 'w-4 h-4' }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4" />
    <path d="M7 10l5 5 5-5" />
    <path d="M12 15V3" />
  </svg>
);

export const UploadIcon = ({ className = 'w-4 h-4' }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4" />
    <path d="M7 8l5-5 5 5" />
    <path d="M12 3v12" />
  </svg>
);

/** 加到日历（第 29 批）：日历框 + 顶上两个环 */
export const CalendarIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </svg>
);

/** 上移 / 下移（第 31 批 · 任务长按菜单） */
export const MoveUpIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </svg>
);
export const MoveDownIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    <path d="M12 5v14M6 13l6 6 6-6" />
  </svg>
);

/** 沙漏（逆境试炼 / 番茄钟）。stroke 图标，任务长按菜单里「开一场试炼」用 */
export const HourglassIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 2h8M4 14h8" />
    <path d="M5 2v1.8c0 1 .5 2 1.4 2.6L8 8l1.6-1.6c.9-.6 1.4-1.6 1.4-2.6V2M5 14v-1.8c0-1 .5-2 1.4-2.6L8 8l1.6 1.6c.9.6 1.4 1.6 1.4 2.6V14" />
  </svg>
);

/** 更多操作：三个点 */
export const MoreIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="2.400" /><circle cx="12" cy="12" r="2.400" /><circle cx="19" cy="12" r="2.400" /></svg>
);

/** 四角星：愿望、达成 */
export const StarIcon = ({ className = 'w-3.5 h-3.5' }: IconProps) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 1c1 7 4 10 11 11-7 1-10 4-11 11-1-7-4-10-11-11 7-1 10-4 11-11Z" /></svg>
);
