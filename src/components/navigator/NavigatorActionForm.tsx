/**
 * NavigatorActionForm — 黑猫菜单层的统一迷你表单（与确认卡同构：表单产出的就是 NavigatorDraft）。
 *
 * 用途双栖（已确认设计）：
 *   1. chips 直接新建（空白草稿）；2. 确认卡上「编辑」回改参数（带值草稿）。
 * 提交只回传草稿，不落库——落库统一走确认卡的「确认」（executeDraft）。
 * 皮肤：board 频道 = P3R（p3-modal-14 稿 1:1）——LOG 竖排幽灵字 + 大黑斜体标题 +
 * 浅青斜切字段面 + 属性加点浅青斜条（青三角 ∓ 钮、逐级错位）+ 洋红旗重要事件 +
 * 「写好了」蓝斜块（洋红角）/「取消」白斜块（青角）；其余 = 中性深色兜底。
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { zClass } from '@/utils/zIndex';
import { useModalA11y } from '@/utils/useModalA11y';
import { useBackHandler } from '@/utils/useBackHandler';
import { CATEGORY_KEYS, CATEGORY_META, INCOME_TYPES, INCOME_META, sanitizeMoneyInput } from '@/utils/ledgerFormat';
import { accountLabel, defaultAccountFor, findAccount, isDebtKind, kindMeta, pickerAccounts } from '@/utils/ledgerAccounts';
import { ledgerDraftProblem } from '@/utils/navigatorLedger';
import { TRIAL_PRESETS, TRIAL_STOPWATCH_PASS_MIN } from '@/utils/trial';
import { WishMountPicker } from '@/components/wish/WishMountPicker';
import {
  ACTION_META, ATTR_IDS, draftReady, navAttrName,
  type NavigatorDraft,
} from '@/utils/navigatorRegistry';
import { P3R, slantClip, SlantButton } from '@/components/p3r/kit';
import { useAppStore, toLocalDateKey } from '@/store';
import { P5Collage } from '@/components/p5r/kit';
import { prepareActivityImage, MAX_IMAGES_PER_ACTIVITY, type PreparedImage } from '@/utils/activityImages';

/** 表单频道皮：p3=P3R 亮蓝斜面（原 bright）/ p4=黄综艺 / p5=红黑剪报。主题→频道映射在调用方。 */
/** 与 UIChannel 同口径：neutral（自定义主题）走下面各处的暗色分支——它们本来就写好了，只是以前没人传得进来 */
export type NavFormChannel = 'p3' | 'p4' | 'p5' | 'neutral';

interface Props {
  /** null = 关闭 */
  draft: NavigatorDraft | null;
  channel: NavFormChannel;
  /** 记录卡随草稿一起回传的图片（第 28 批）：没确认前只在内存里，确认时随记录存 */
  images?: PreparedImage[];
  onSubmit: (d: NavigatorDraft, images: PreparedImage[]) => void;
  onClose: () => void;
}

/** 表单左缘竖排幽灵词（整行横排词顺时针 90°，定稿口径） */
const FORM_GHOST: Record<NavigatorDraft['kind'], string> = {
  activity: 'LOG',
  todo: 'TODO',
  ledger: 'NOTE',
  completeTodo: 'DONE',
  editTodo: 'EDIT',
  bigdeal: 'DEAL',
  remember: 'MEMO',
  forget: 'FADE',
  trial: 'FOCUS',
};

/** 右上角装饰性无衬线大字（与左缘竖排词呼应，另择词避免重复） */
const CORNER_GHOST: Record<NavigatorDraft['kind'], string> = {
  activity: 'REC.',
  todo: 'PLAN',
  ledger: 'YEN',
  completeTodo: 'CLR',
  editTodo: 'FIX',
  bigdeal: 'BIG',
  remember: 'KEEP',
  forget: 'BYE',
  trial: 'TIME',
};

/** 青色三角步进钮（p3-modal-14 稿：◀− / ▶＋） */
const TriStepBtn = ({ dir, disabled, onClick, label }: {
  dir: 'left' | 'right';
  disabled: boolean;
  onClick: () => void;
  label: string;
}) => (
  <button
    type="button"
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
    className="relative flex h-9 w-10 shrink-0 items-center justify-center disabled:opacity-30"
  >
    <span aria-hidden className="absolute inset-0" style={{ background: 'var(--p3r-cyan, #35d1e8)', clipPath: dir === 'left' ? 'polygon(100% 0, 100% 100%, 0 50%)' : 'polygon(0 0, 0 100%, 100% 50%)' }} />
    <span className="relative text-[15px] font-black leading-none text-white" style={dir === 'left' ? { marginLeft: 10 } : { marginRight: 10 }}>
      {dir === 'left' ? '−' : '＋'}
    </span>
  </button>
);

export const NavigatorActionForm = ({ draft, channel, images, onSubmit, onClose }: Props) => {
  const open = draft !== null;
  const a11yRef = useModalA11y(open, onClose, { closeOnEscape: true, trapFocus: true });
  useBackHandler(open, onClose);
  // key 由调用方通过重新挂载保证草稿刷新（draft 变化即换 key），这里持一份可编辑副本
  const [d, setD] = useState<NavigatorDraft | null>(draft);
  if (draft !== null && d === null) setD(draft);
  if (draft === null && d !== null) setD(null);
  // 记录卡的图片（第 28 批）：表单打开时从卡上现有的接过来；最多 3 张；选图时压成配图规格（与记录页同一套）
  const imagesRef = useRef(images);
  imagesRef.current = images;
  const [imgs, setImgs] = useState<PreparedImage[]>(() => images ?? []);
  const [imgBusy, setImgBusy] = useState(false);
  const [imgHint, setImgHint] = useState<string | null>(null);
  const imgFileRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (draft) { setImgs(imagesRef.current ?? []); setImgHint(null); }
  }, [draft]);
  const addImages = async (files: File[]) => {
    if (!files.length || imgBusy) return;
    setImgBusy(true);
    setImgHint(null);
    try {
      const room = MAX_IMAGES_PER_ACTIVITY - imgs.length;
      const take = files.slice(0, Math.max(0, room));
      const prepared: PreparedImage[] = [];
      for (const f of take) prepared.push(await prepareActivityImage(f));
      setImgs((prev) => [...prev, ...prepared].slice(0, MAX_IMAGES_PER_ACTIVITY));
      if (files.length > take.length) setImgHint(`一条记录最多 ${MAX_IMAGES_PER_ACTIVITY} 张，多出的没有加`);
    } catch (e) {
      setImgHint(e instanceof Error ? e.message : '图片处理失败');
    } finally {
      setImgBusy(false);
    }
  };
  // 第 13 轮 2.4：金额框持一份文本草稿——原来每键 Number() 回写，"12." 立刻变 12、"0." / "." 被清空，小数点永远打不出来
  const [amountText, setAmountText] = useState(() => (draft?.kind === 'ledger' && draft.amount ? String(draft.amount) : ''));
  const ledgerAmount = d?.kind === 'ledger' ? d.amount : undefined;
  useEffect(() => {
    if (ledgerAmount === undefined) return;
    if (Number(amountText) !== ledgerAmount) setAmountText(ledgerAmount ? String(ledgerAmount) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledgerAmount]);

  // 记账卡的账户（第 38 批 k）：从账户表里选，不再手敲名字（以前敲成「微信支付」就多出一个账户）
  const ledgerAccounts = useAppStore((s) => s.ledgerAccounts);

  if (typeof document === 'undefined') return null;

  // p3 沿用原 bright 全套分支；p5=红黑剪报（纸底/黑描边/硬影）、p4=黄综艺（黄纸/黑描边/橙落影）
  const bright = channel === 'p3';
  const p5 = channel === 'p5';
  const p4 = channel === 'p4';

  const ink = bright ? { color: P3R.ink } : undefined;
  const panelCls = bright
    ? 'shadow-[0_24px_60px_rgba(6,30,90,.4)]'
    : p5
      ? 'border-[3px] border-[#050505] bg-[#f0e9df] text-[#131313] shadow-[10px_10px_0_rgba(0,0,0,0.5)]'
      : p4
        ? 'border-[3px] border-[#131313] text-[#131313] shadow-[0_8px_0_#ff9a00]'
        : 'border border-white/10 bg-[#15181f] text-gray-100 shadow-2xl';
  const labelCls = bright
    ? 'mb-2 block text-[15px] font-black'
    : p5 || p4
      ? 'mb-1.5 block text-[13px] font-black'
      : 'mb-1.5 block text-xs font-bold text-gray-400';
  const inputCls = bright
    ? 'navform-input w-full px-4 py-3 text-[16px] font-bold outline-none'
    : p5
      ? 'w-full border-[3px] border-[#050505] bg-white px-3 py-2.5 text-[16px] font-bold text-[#131313] outline-none placeholder:text-[#131313]/30 focus:shadow-[3px_3px_0_#050505]'
      : p4
        ? 'w-full rounded-[12px] border-[3px] border-[#131313] bg-white px-3 py-2.5 text-[16px] font-bold text-[#131313] outline-none placeholder:text-[#131313]/30 focus:border-[#20bff2]'
        : 'w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2.5 text-[16px] outline-none placeholder:text-gray-500 focus:border-primary';
  const inputStyle = bright ? { ...ink, clipPath: slantClip(12), background: 'var(--navform-field, #dbeff8)' } : ink;
  const chipCls = (active: boolean) => bright
    ? `px-3.5 py-1.5 text-xs font-black transition [clip-path:polygon(8px_0,100%_0,calc(100%_-_8px)_100%,0_100%)] ${active ? 'bg-[#1b57ff] text-white shadow-[0_6px_16px_rgba(27,87,255,.3)]' : 'bg-white shadow-[0_4px_12px_rgba(7,40,120,.10)]'}`
    : p5
      ? `border-2 border-[#050505] px-3 py-1.5 text-xs font-black transition ${active ? 'bg-[#c00008] text-white shadow-[2px_2px_0_#050505]' : 'bg-white text-[#131313]'}`
      : p4
        ? `rounded-full border-2 border-[#131313] px-3 py-1.5 text-xs font-black transition ${active ? 'bg-[#131313] text-[#ffe100]' : 'bg-white text-[#131313]'}`
        : `rounded-full px-3 py-1.5 text-xs font-bold transition ${active ? 'bg-primary text-white' : 'border border-white/15 bg-white/5 text-gray-300'}`;
  const stepBtnCls = p5
    ? 'flex h-8 w-8 items-center justify-center border-2 border-[#050505] bg-white text-sm font-black text-[#131313] disabled:opacity-30'
    : p4
      ? 'flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#131313] bg-white text-sm font-black text-[#131313] disabled:opacity-30'
      : 'flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-sm font-bold disabled:opacity-30';

  const patch = (p: Partial<NavigatorDraft>) => setD((prev) => (prev ? ({ ...prev, ...p } as NavigatorDraft) : prev));

  // ── 记账卡 ──
  const todayKey = toLocalDateKey();
  const accountOptions = pickerAccounts(ledgerAccounts ?? []);
  /** 草稿里的账户名对到账户表上（老版本留下的草稿里可能是手敲的名字：对不上就当没选） */
  const pickedAccount = (name?: string) => findAccount(ledgerAccounts ?? [], name)?.name ?? '';
  const optionText = (name: string) => {
    const a = findAccount(ledgerAccounts ?? [], name);
    return a ? `${kindMeta(a.kind).icon} ${accountLabel(a)}${a.archived ? '（已停用）' : ''}` : name;
  };
  /** 下拉里的账户：在用的 + 草稿里选着的那个（哪怕它停用了，也得看得出选的是谁） */
  const optionsWith = (current: string) => {
    const names = accountOptions.map((a) => a.name);
    return current && !names.includes(current) ? [current, ...names] : names;
  };
  /** 交回去的草稿：记账卡的账户名收成账户表里的名字（对不上的当没选） */
  const outgoing: NavigatorDraft | null = d && d.kind === 'ledger'
    ? { ...d, channel: pickedAccount(d.channel), toChannel: d.direction === 'transfer' ? pickedAccount(d.toChannel) : undefined }
    : d;
  const ready = !!outgoing && draftReady(outgoing);
  const submit = () => { if (outgoing && ready) onSubmit(outgoing, outgoing.kind === 'activity' ? imgs : []); };
  const switchLedgerDirection = (dir: 'expense' | 'income' | 'transfer') => setD((prev) => {
    if (!prev || prev.kind !== 'ledger' || prev.direction === dir) return prev;
    const st = useAppStore.getState();
    const accounts = st.ledgerAccounts ?? [];
    const entries = st.ledgerEntries ?? [];
    // 账户还是预选的那个（没动过）：跟着换成这个方向上次用的——工资进的卡和平时刷的卡往往不是同一张
    const untouched = !prev.channel || (prev.direction !== 'transfer' && prev.channel === defaultAccountFor(entries, accounts, prev.direction));
    return {
      ...prev,
      direction: dir,
      channel: untouched ? defaultAccountFor(entries, accounts, dir) : prev.channel,
      toChannel: dir === 'transfer' ? prev.toChannel : undefined,
      refund: dir === 'expense' ? prev.refund : undefined,
    };
  });

  const body = d && (
    <div className="space-y-4">
      {d.kind === 'remember' && (
        <div>
          <label className={labelCls} style={ink}>要记住的事（写成关于你的一句话）</label>
          <textarea
            value={d.text}
            onChange={(e) => patch({ text: e.target.value.slice(0, 80) })}
            rows={3}
            placeholder="例：我对花生过敏"
            aria-label="要记住的事"
            className={`${inputCls} resize-none`}
            style={inputStyle}
          />
          <p className={bright ? 'mt-1.5 text-[12px] font-bold text-[#4b8fd9]' : 'mt-1.5 text-[11px] text-gray-400'}>会置顶记下，不会被遗忘；记事本里随时能改、能删。</p>
        </div>
      )}
      {d.kind === 'forget' && (
        <div>
          <label className={labelCls} style={ink}>要忘掉的这条</label>
          <p className={`${inputCls} whitespace-pre-wrap`} style={inputStyle}>{d.memoText}</p>
          <p className={bright ? 'mt-1.5 text-[12px] font-bold text-[#4b8fd9]' : 'mt-1.5 text-[11px] text-gray-400'}>确认后它不再想起、不再提；记事本的「已作废」里还能看到。</p>
        </div>
      )}
      {d.kind === 'activity' && (
        <>
          {/* 挂到愿望（PRD_V2.6 §1.3）：黑猫这张卡也要有，否则从黑猫记的事永远不计入愿望进度 */}
          <WishMountPicker compact value={d.wishId} onChange={(wishId) => patch({ wishId })} />
          <div>
            <label className={labelCls} style={ink} htmlFor="nav-form-text">做了什么</label>
            {bright ? (
              <div className="relative">
                <textarea
                  id="nav-form-text"
                  autoFocus
                  rows={4}
                  value={d.text}
                  onChange={(e) => patch({ text: e.target.value })}
                  placeholder="用一句话描述你的行动…"
                  className={`${inputCls} resize-none`}
                  style={inputStyle}
                />
                <span aria-hidden className="pointer-events-none absolute bottom-2 right-1 h-[12px] w-[20px]" style={{ background: 'var(--p3r-cyan, #35d1e8)', clipPath: 'polygon(35% 0, 100% 0, 65% 100%, 0 100%)' }} />
              </div>
            ) : (
              <textarea
                id="nav-form-text"
                autoFocus
                rows={3}
                value={d.text}
                onChange={(e) => patch({ text: e.target.value })}
                placeholder="用一句话描述你的行动…"
                className={`${inputCls} resize-none`}
                style={ink}
              />
            )}
          </div>
          <div>
            <div className={labelCls} style={ink}>加点（0–5）</div>
            <div className="space-y-2">
              {ATTR_IDS.map((id, i) => bright ? (
                // p3-modal-14 稿：浅青斜条行，逐级右移错位；青三角 ∓ 钮 + 大黑数字
                <div key={id} className="flex items-center gap-2 py-1.5 pl-5 pr-3" style={{ background: 'var(--navform-field, #dbeff8)', clipPath: slantClip(12), marginLeft: i * 7, marginRight: (4 - i) * 3 }}>
                  <span className="w-14 truncate text-[16px] font-black" style={ink}>{navAttrName(id)}</span>
                  <span className="flex-1" />
                  <TriStepBtn dir="left" disabled={d.points[id] <= 0} label={`${navAttrName(id)} 减一`}
                    onClick={() => patch({ points: { ...d.points, [id]: d.points[id] - 1 } })} />
                  <span className="w-12 text-center text-[24px] font-black italic leading-none" style={ink}>{d.points[id]}</span>
                  <TriStepBtn dir="right" disabled={d.points[id] >= 5} label={`${navAttrName(id)} 加一`}
                    onClick={() => patch({ points: { ...d.points, [id]: d.points[id] + 1 } })} />
                </div>
              ) : (
                <div key={id} className="flex items-center gap-3">
                  <span className="w-16 truncate text-sm font-bold">{navAttrName(id)}</span>
                  <button type="button" className={stepBtnCls} disabled={d.points[id] <= 0}
                    onClick={() => patch({ points: { ...d.points, [id]: d.points[id] - 1 } })} aria-label={`${navAttrName(id)} 减一`}>−</button>
                  <span className="w-6 text-center text-sm font-black">{d.points[id]}</span>
                  <button type="button" className={stepBtnCls} disabled={d.points[id] >= 5}
                    onClick={() => patch({ points: { ...d.points, [id]: d.points[id] + 1 } })} aria-label={`${navAttrName(id)} 加一`}>＋</button>
                </div>
              ))}
            </div>
          </div>
          {bright ? (
            <button type="button" onClick={() => patch({ important: !d.important })} className="flex items-center gap-2.5 text-[16px] font-black" style={ink} aria-pressed={d.important}>
              <span aria-hidden className="h-0 w-0 border-t-[18px] border-r-[22px] border-r-transparent transition-colors" style={{ borderTopColor: d.important ? 'var(--p3r-magenta, #f0417f)' : '#bcd3e2' }} />
              重要事件{d.important ? '（已标记）' : ''}
            </button>
          ) : (
            <button type="button" onClick={() => patch({ important: !d.important })} className={chipCls(d.important)}>
              ⭐ 重要事件{d.important ? '（已标记）' : ''}
            </button>
          )}
          {/* 图片（第 28 批）：最多 3 张，确认时随记录存进图片表（卡片没确认就只在内存里） */}
          <div>
            <div className={labelCls} style={ink}>图片（可选，最多 {MAX_IMAGES_PER_ACTIVITY} 张）</div>
            <div className="flex flex-wrap items-center gap-2" data-form-images>
              {imgs.map((im, i) => (
                <span key={i} className="relative inline-block">
                  <img src={im.thumbDataUrl} alt={`附图 ${i + 1}`} className="h-14 w-14 rounded-lg object-cover" draggable={false} />
                  <button
                    type="button"
                    aria-label="移除这张图"
                    onClick={() => setImgs((prev) => prev.filter((_, j) => j !== i))}
                    className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-[10px] font-black text-white"
                  >
                    ✕
                  </button>
                </span>
              ))}
              {imgs.length < MAX_IMAGES_PER_ACTIVITY && (
                <>
                  <input
                    ref={imgFileRef}
                    data-testid="card-image-input"
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void addImages(files); }}
                  />
                  <button type="button" onClick={() => imgFileRef.current?.click()} disabled={imgBusy} className={chipCls(false)} style={bright ? ink : undefined}>
                    {imgBusy ? '处理中…' : imgs.length ? '＋ 再加一张' : '＋ 添加图片'}
                  </button>
                </>
              )}
            </div>
            {imgHint && <p className={bright ? 'mt-1.5 text-[12px] font-bold text-[#4b8fd9]' : 'mt-1.5 text-[11px] text-gray-400'}>{imgHint}</p>}
          </div>
        </>
      )}

      {d.kind === 'todo' && (
        <>
          <div>
            <label className={labelCls} style={ink} htmlFor="nav-form-title">任务名</label>
            <input
              id="nav-form-title"
              autoFocus
              value={d.title}
              onChange={(e) => patch({ title: e.target.value })}
              placeholder="要做的事…"
              className={inputCls}
              style={inputStyle}
            />
          </div>
          <div>
            <div className={labelCls} style={ink}>绑定属性</div>
            <div className="flex flex-wrap gap-1.5">
              {ATTR_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  // 主属性切到与副属性同名时清掉副奖励，避免同维双发
                  onClick={() => patch(d.extraAttribute === id ? { attribute: id, extraAttribute: null } : { attribute: id })}
                  className={chipCls(d.attribute === id)}
                  style={bright && d.attribute !== id ? ink : undefined}
                >
                  {navAttrName(id)}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-6">
            <div>
              <div className={labelCls} style={ink}>奖励点数</div>
              <div className="flex items-center gap-2">
                {bright ? (
                  <>
                    <TriStepBtn dir="left" disabled={d.points <= 1} label="点数减一" onClick={() => patch({ points: d.points - 1 })} />
                    <span className="w-8 text-center text-[22px] font-black italic" style={ink}>{d.points}</span>
                    <TriStepBtn dir="right" disabled={d.points >= 5} label="点数加一" onClick={() => patch({ points: d.points + 1 })} />
                  </>
                ) : (
                  <>
                    <button type="button" className={stepBtnCls} disabled={d.points <= 1}
                      onClick={() => patch({ points: d.points - 1 })} aria-label="点数减一">−</button>
                    <span className="w-6 text-center text-sm font-black">{d.points}</span>
                    <button type="button" className={stepBtnCls} disabled={d.points >= 5}
                      onClick={() => patch({ points: d.points + 1 })} aria-label="点数加一">＋</button>
                  </>
                )}
              </div>
            </div>
            <div>
              <div className={labelCls} style={ink}>频率</div>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => patch({ repeatDaily: false })} className={chipCls(!d.repeatDaily)} style={bright && d.repeatDaily ? ink : undefined}>单次</button>
                <button type="button" onClick={() => patch({ repeatDaily: true })} className={chipCls(d.repeatDaily)} style={bright && !d.repeatDaily ? ink : undefined}>每日</button>
              </div>
            </div>
          </div>
          <div>
            <div className={labelCls} style={ink}>副奖励（可选）</div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => patch({ extraAttribute: null })} className={chipCls(d.extraAttribute === null)} style={bright && d.extraAttribute !== null ? ink : undefined}>
                无
              </button>
              {ATTR_IDS.filter((id) => id !== d.attribute).map((id) => (
                <button key={id} type="button" onClick={() => patch({ extraAttribute: id })} className={chipCls(d.extraAttribute === id)} style={bright && d.extraAttribute !== id ? ink : undefined}>
                  {navAttrName(id)}
                </button>
              ))}
            </div>
            {d.extraAttribute && (
              <div className="mt-2 flex items-center gap-2">
                <span className={bright || p5 || p4 ? 'text-[13px] font-black' : 'text-xs font-bold text-gray-400'} style={ink}>
                  {navAttrName(d.extraAttribute)} 点数
                </span>
                {bright ? (
                  <>
                    <TriStepBtn dir="left" disabled={d.extraPoints <= 1} label="副奖励点数减一" onClick={() => patch({ extraPoints: d.extraPoints - 1 })} />
                    <span className="w-8 text-center text-[22px] font-black italic" style={ink}>{d.extraPoints}</span>
                    <TriStepBtn dir="right" disabled={d.extraPoints >= 5} label="副奖励点数加一" onClick={() => patch({ extraPoints: d.extraPoints + 1 })} />
                  </>
                ) : (
                  <>
                    <button type="button" className={stepBtnCls} disabled={d.extraPoints <= 1}
                      onClick={() => patch({ extraPoints: d.extraPoints - 1 })} aria-label="副奖励点数减一">−</button>
                    <span className="w-6 text-center text-sm font-black">{d.extraPoints}</span>
                    <button type="button" className={stepBtnCls} disabled={d.extraPoints >= 5}
                      onClick={() => patch({ extraPoints: d.extraPoints + 1 })} aria-label="副奖励点数加一">＋</button>
                  </>
                )}
              </div>
            )}
          </div>
          {/* 截止日 / 时刻（第 28 批）：只记日子和几点，不发通知；与每日互斥（填了日子就按单次） */}
          {!d.repeatDaily && (
            <div>
              <label className={labelCls} style={ink} htmlFor="nav-form-todo-deadline">截止（可选）</label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="nav-form-todo-deadline"
                  type="date"
                  value={d.deadline ?? ''}
                  min={toLocalDateKey()}
                  onChange={(e) => patch({ deadline: e.target.value || undefined, ...(e.target.value ? {} : { deadlineTime: undefined }) })}
                  className={inputCls}
                  style={inputStyle}
                />
                {d.deadline && (
                  <input
                    type="time"
                    aria-label="截止时刻"
                    value={d.deadlineTime ?? ''}
                    onChange={(e) => patch({ deadlineTime: e.target.value || undefined })}
                    className={inputCls}
                    style={inputStyle}
                  />
                )}
                {d.deadline && (
                  <button type="button" onClick={() => patch({ deadline: undefined, deadlineTime: undefined })} className={chipCls(false)} style={bright ? ink : undefined}>清除</button>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {d.kind === 'trial' && (() => {
        // 开一场试炼（第 38 批 n）：和试炼页立约那几项一样——做什么、记在哪一项、守多久
        const boundTodo = d.todoId ? useAppStore.getState().todos.find((t) => t.id === d.todoId) : undefined;
        // 助手给的时长不在那几档里（比如 40 分）：多出一枚选中的档位，别悄悄改成别的
        const spans = TRIAL_PRESETS.includes(d.minutes) ? TRIAL_PRESETS : [...TRIAL_PRESETS, d.minutes].sort((a, b) => a - b);
        // 说明小字：红 / 黄两套的纸面上，通用的浅灰看不清——跟着面板的字色走、压淡一点（夜间的黄主题面板是紫的，同样适用）
        const hintCls = bright ? 'mt-1.5 text-[12px] font-bold text-[#4b8fd9]' : p5 || p4 ? 'mt-1.5 text-[11px] font-bold opacity-60' : 'mt-1.5 text-[11px] text-gray-400';
        return (
          <>
            <div>
              <label className={labelCls} style={ink} htmlFor="nav-form-trial-label">这一场做什么</label>
              <input
                id="nav-form-trial-label"
                autoFocus
                value={d.label}
                onChange={(e) => patch({ label: e.target.value.slice(0, 60) })}
                placeholder="可以不写"
                className={inputCls}
                style={inputStyle}
              />
              {boundTodo && <p className={hintCls}>对着任务「{boundTodo.title}」开的：守完可以在结果卡里顺手勾掉。</p>}
            </div>
            <div>
              <div className={labelCls} style={ink}>记在哪一项</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="记在哪一项属性">
                {ATTR_IDS.map((id) => (
                  <button key={id} type="button" aria-pressed={d.attribute === id} onClick={() => patch({ attribute: id })}
                    className={chipCls(d.attribute === id)} style={bright && d.attribute !== id ? ink : undefined}>
                    {navAttrName(id)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className={labelCls} style={ink}>守多久</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="守多久">
                {spans.map((m) => {
                  const on = d.mode === 'countdown' && d.minutes === m;
                  return (
                    <button key={m} type="button" aria-pressed={on} onClick={() => patch({ mode: 'countdown', minutes: m })}
                      className={chipCls(on)} style={bright && !on ? ink : undefined}>
                      {m} 分
                    </button>
                  );
                })}
                <button type="button" aria-pressed={d.mode === 'stopwatch'} onClick={() => patch({ mode: 'stopwatch' })}
                  className={chipCls(d.mode === 'stopwatch')} style={bright && d.mode !== 'stopwatch' ? ink : undefined}>
                  正计时
                </button>
              </div>
              <p className={hintCls}>
                {d.mode === 'stopwatch' ? `满 ${TRIAL_STOPWATCH_PASS_MIN} 分钟算通过，自己收工。` : '守到点算通过；确认后钟马上开始走。'}
              </p>
            </div>
          </>
        );
      })()}

      {d.kind === 'editTodo' && (() => {
        // 改待办（第 13 轮）：表单里显示「改后的样子」，跟原任务一样的字段存成 undefined——卡片只列真正改了的
        const orig = useAppStore.getState().todos.find((t) => t.id === d.todoId);
        if (!orig) return <p className={labelCls} style={ink}>这条任务已经不在清单里了。</p>;
        const curTitle = d.title ?? orig.title;
        const curAttr = d.attribute ?? orig.attribute;
        const curPoints = d.points ?? orig.points;
        const curDaily = d.repeatDaily ?? !!orig.repeatDaily;
        const curDeadline = d.deadline ?? orig.deadline ?? '';
        const curTime = d.deadlineTime ?? orig.deadlineTime ?? '';
        const setTime = (v: string) => patch({ deadlineTime: v === (orig.deadlineTime ?? '') ? undefined : v });
        const setPoints = (v: number) => patch({ points: v === orig.points ? undefined : v });
        const setDaily = (v: boolean) => patch({
          repeatDaily: v === !!orig.repeatDaily ? undefined : v,
          // 每日与截止互斥：改成每日就清截止
          ...(v && curDeadline ? { deadline: orig.deadline ? '' : undefined } : {}),
        });
        const setDeadline = (v: string) => patch({
          deadline: v === (orig.deadline ?? '') ? undefined : v,
          ...(v && curDaily ? { repeatDaily: orig.repeatDaily ? false : undefined } : {}),
        });
        return (
          <>
            <p className={`[overflow-wrap:anywhere] ${bright || p5 || p4 ? 'text-[14px] font-black' : 'text-sm font-bold text-gray-300'}`} style={ink}>
              修改「{orig.title}」
            </p>
            <div>
              <div className={labelCls} style={ink}>这条任务</div>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => patch({ archive: undefined })} className={chipCls(!d.archive)} style={bright && d.archive ? ink : undefined}>继续做</button>
                <button type="button" onClick={() => patch({ archive: true })} className={chipCls(!!d.archive)} style={bright && !d.archive ? ink : undefined}>不做了（移到归档）</button>
              </div>
            </div>
            {!d.archive && (
              <>
                <div>
                  <label className={labelCls} style={ink} htmlFor="nav-form-edit-title">任务名</label>
                  <input
                    id="nav-form-edit-title"
                    value={curTitle}
                    onChange={(e) => patch({ title: e.target.value === orig.title ? undefined : e.target.value })}
                    className={inputCls}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <div className={labelCls} style={ink}>绑定属性</div>
                  <div className="flex flex-wrap gap-1.5">
                    {ATTR_IDS.map((id) => (
                      <button key={id} type="button" onClick={() => patch({ attribute: id === orig.attribute ? undefined : id })}
                        className={chipCls(curAttr === id)} style={bright && curAttr !== id ? ink : undefined}>
                        {navAttrName(id)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-6">
                  <div>
                    <div className={labelCls} style={ink}>奖励点数</div>
                    <div className="flex items-center gap-2">
                      {bright ? (
                        <>
                          <TriStepBtn dir="left" disabled={curPoints <= 1} label="点数减一" onClick={() => setPoints(curPoints - 1)} />
                          <span className="w-8 text-center text-[22px] font-black italic" style={ink}>{curPoints}</span>
                          <TriStepBtn dir="right" disabled={curPoints >= 5} label="点数加一" onClick={() => setPoints(curPoints + 1)} />
                        </>
                      ) : (
                        <>
                          <button type="button" className={stepBtnCls} disabled={curPoints <= 1} onClick={() => setPoints(curPoints - 1)} aria-label="点数减一">−</button>
                          <span className="w-6 text-center text-sm font-black">{curPoints}</span>
                          <button type="button" className={stepBtnCls} disabled={curPoints >= 5} onClick={() => setPoints(curPoints + 1)} aria-label="点数加一">＋</button>
                        </>
                      )}
                    </div>
                  </div>
                  {!orig.isBigDeal && (
                    <div>
                      <div className={labelCls} style={ink}>频率</div>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => setDaily(false)} className={chipCls(!curDaily)} style={bright && curDaily ? ink : undefined}>单次</button>
                        <button type="button" onClick={() => setDaily(true)} className={chipCls(curDaily)} style={bright && !curDaily ? ink : undefined}>每日</button>
                      </div>
                    </div>
                  )}
                </div>
                {!curDaily && (
                  <div>
                    <label className={labelCls} style={ink} htmlFor="nav-form-edit-deadline">截止日（可空）</label>
                    <div className="flex items-center gap-2">
                      <input id="nav-form-edit-deadline" type="date" value={curDeadline} onChange={(e) => setDeadline(e.target.value)} className={inputCls} style={inputStyle} />
                      {curDeadline && (
                        <input type="time" aria-label="截止时刻" value={curTime} onChange={(e) => setTime(e.target.value)} className={inputCls} style={inputStyle} />
                      )}
                      {curDeadline && (
                        <button type="button" onClick={() => { setDeadline(''); if (orig.deadlineTime) patch({ deadlineTime: '' }); }} className={chipCls(false)} style={bright ? ink : undefined}>清除</button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        );
      })()}

      {d.kind === 'bigdeal' && (
        <>
          <div>
            <label className={labelCls} style={ink} htmlFor="nav-form-deal-title">这件大事</label>
            <input
              id="nav-form-deal-title"
              autoFocus
              value={d.title}
              onChange={(e) => patch({ title: e.target.value })}
              placeholder="想搞定的一件大事…"
              className={inputCls}
              style={inputStyle}
            />
          </div>
          <div>
            <div className={labelCls} style={ink}>拆好的小步（可改可删）</div>
            <div className="space-y-1.5">
              {d.steps.map((s, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    value={s}
                    onChange={(e) => patch({ steps: d.steps.map((x, j) => (j === i ? e.target.value : x)) })}
                    placeholder="一个够得着的小步…"
                    className={inputCls}
                    style={inputStyle}
                  />
                  <button
                    type="button"
                    aria-label="删除这一步"
                    onClick={() => patch({ steps: d.steps.filter((_, j) => j !== i) })}
                    className="shrink-0 p-1 text-base font-black opacity-40 hover:opacity-80"
                  >
                    ✕
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => patch({ steps: [...d.steps, ''] })}
                className={chipCls(false)}
                style={bright ? ink : undefined}
              >
                + 再加一步
              </button>
            </div>
          </div>
          <div>
            <div className={labelCls} style={ink}>绑定属性 · 每步 +{d.points}</div>
            <div className="flex flex-wrap gap-1.5">
              {ATTR_IDS.map((id) => (
                <button key={id} type="button" onClick={() => patch({ attribute: id })} className={chipCls(d.attribute === id)} style={bright && d.attribute !== id ? ink : undefined}>
                  {navAttrName(id)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={labelCls} style={ink} htmlFor="nav-form-deal-deadline">截止日（可选）</label>
            <input
              id="nav-form-deal-deadline"
              type="date"
              value={d.deadline}
              onChange={(e) => patch({ deadline: e.target.value })}
              className={inputCls}
              style={inputStyle}
            />
          </div>
        </>
      )}

      {d.kind === 'ledger' && (() => {
        const chan = pickedAccount(d.channel);
        const toChan = pickedAccount(d.toChannel);
        const repay = d.direction === 'transfer' && isDebtKind(findAccount(ledgerAccounts ?? [], toChan)?.kind);
        const problem = d.amount > 0 ? ledgerDraftProblem({ ...d, channel: chan, toChannel: toChan }) : null;
        const hintCls = bright ? 'mt-1.5 text-[12px] font-bold text-[#4b8fd9]' : p5 || p4 ? 'mt-1.5 text-[11px] font-bold text-[#131313]/60' : 'mt-1.5 text-[11px] text-gray-400';
        return (
          <>
            <div className="flex gap-1.5" role="group" aria-label="记账方向">
              {([['expense', '支出'], ['income', '收入'], ['transfer', '转账']] as const).map(([dir, label]) => (
                <button key={dir} type="button" aria-pressed={d.direction === dir} onClick={() => switchLedgerDirection(dir)} className={chipCls(d.direction === dir)} style={bright && d.direction !== dir ? ink : undefined}>{label}</button>
              ))}
            </div>
            <div>
              <label className={labelCls} style={ink} htmlFor="nav-form-amount">金额（¥）</label>
              <input
                id="nav-form-amount"
                autoFocus
                type="text"
                inputMode="decimal"
                value={amountText}
                onChange={(e) => {
                  const v = sanitizeMoneyInput(e.target.value);
                  setAmountText(v);
                  const n = Number(v);
                  patch({ amount: Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0 });
                }}
                placeholder="0.00"
                className={inputCls}
                style={inputStyle}
              />
            </div>
            {d.direction === 'expense' && (
              <div>
                <div className={labelCls} style={ink}>类目</div>
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORY_KEYS.map((t) => (
                    <button key={t} type="button" onClick={() => patch({ type: t })} className={chipCls(d.type === t)} style={bright && d.type !== t ? ink : undefined}>
                      {CATEGORY_META[t].icon} {CATEGORY_META[t].label}
                    </button>
                  ))}
                </div>
                <div className="mt-2.5">
                  <button type="button" aria-pressed={!!d.refund} onClick={() => patch({ refund: d.refund ? undefined : true })} className={chipCls(!!d.refund)} style={bright && !d.refund ? ink : undefined}>
                    ↩ 这是退款 / 报销
                  </button>
                  {d.refund && <p className={hintCls}>钱退回来了：从支出里冲减，不算收入。</p>}
                </div>
              </div>
            )}
            {d.direction === 'income' && (
              <div>
                <div className={labelCls} style={ink}>来源</div>
                <div className="flex gap-1.5">
                  {INCOME_TYPES.map((t) => (
                    <button key={t} type="button" onClick={() => patch({ incomeType: t })} className={chipCls(d.incomeType === t)} style={bright && d.incomeType !== t ? ink : undefined}>
                      {INCOME_META[t].label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {d.direction === 'transfer' ? (
              <>
                <div>
                  <label className={labelCls} style={ink} htmlFor="nav-form-channel">从哪个账户转出</label>
                  <select id="nav-form-channel" value={chan} onChange={(e) => patch({ channel: e.target.value })} className={inputCls} style={inputStyle}>
                    <option value="">请选择…</option>
                    {optionsWith(chan).map((n) => <option key={n} value={n} disabled={n === toChan}>{optionText(n)}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelCls} style={ink} htmlFor="nav-form-to-channel">转到哪个账户</label>
                  <select id="nav-form-to-channel" value={toChan} onChange={(e) => patch({ toChannel: e.target.value })} className={inputCls} style={inputStyle}>
                    <option value="">请选择…</option>
                    {optionsWith(toChan).map((n) => <option key={n} value={n} disabled={n === chan}>{optionText(n)}</option>)}
                  </select>
                  <p className={hintCls}>
                    {problem ?? (repay ? '这是还款：不算支出——刷卡那时已经算过了。' : '钱在自己的账户之间挪：不算收入也不算支出。')}
                  </p>
                </div>
              </>
            ) : accountOptions.length > 0 || chan ? (
              <div>
                <label className={labelCls} style={ink} htmlFor="nav-form-channel">{d.direction === 'income' ? '到账账户' : d.refund ? '退回到哪个账户' : '付款账户'}（可选）</label>
                <select id="nav-form-channel" value={chan} onChange={(e) => patch({ channel: e.target.value })} className={inputCls} style={inputStyle}>
                  <option value="">不指定</option>
                  {optionsWith(chan).map((n) => <option key={n} value={n}>{optionText(n)}</option>)}
                </select>
              </div>
            ) : null}
            <div>
              <label className={labelCls} style={ink} htmlFor="nav-form-ledger-date">日期</label>
              <input
                id="nav-form-ledger-date"
                type="date"
                value={d.date ?? todayKey}
                onChange={(e) => patch({ date: e.target.value && e.target.value !== todayKey ? e.target.value : undefined })}
                className={inputCls}
                style={inputStyle}
              />
            </div>
            <div>
              <label className={labelCls} style={ink} htmlFor="nav-form-note">备注（可选）</label>
              <input
                id="nav-form-note"
                value={d.note}
                onChange={(e) => patch({ note: e.target.value.slice(0, 30) })}
                placeholder={d.direction === 'transfer' ? '还信用卡 / 提现…' : '星巴克咖啡…'}
                className={inputCls}
                style={inputStyle}
              />
            </div>
          </>
        );
      })()}
    </div>
  );

  return createPortal(
    <AnimatePresence>
      {open && d && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={`fixed inset-0 ${zClass.confirm} flex items-end justify-center bg-black/70 px-3 pb-4 pt-10 backdrop-blur-sm sm:items-center sm:p-6`}
          onMouseDown={onClose}
        >
          <motion.div
            ref={a11yRef}
            role="dialog"
            aria-modal="true"
            aria-label={ACTION_META[d.kind].label}
            initial={{ y: 18, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 12, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className={`relative w-full max-w-md overflow-hidden ${panelCls}`}
            // 底板走 CSS 变量（第 37 批）：白天是原来的浅青 / 浅黄，夜间按频道翻成深色（index.css 的 --navform-*）——
            // 以前写死浅色，字却跟着夜间变浅，蓝 / 粉 / 黄夜间成了浅底浅字
            style={bright
              ? { clipPath: 'polygon(0 2%, 100% 0, 99% 100%, 0 98%)', background: 'var(--navform-panel, #f4fafd)' }
              : p5
                ? { clipPath: 'polygon(0 1.5%, 100% 0, 99.2% 100%, 0.8% 98.5%)' }
                : p4
                  ? { borderRadius: '22px', background: 'var(--navform-p4-panel, #fff7b0)' }
                  : { borderRadius: '1.25rem' }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* LOG/TODO/NOTE 竖排幽灵字（整行横排词顺时针 90°，沿左缘）——三频道各自的水印色 */}
            <div aria-hidden className="pointer-events-none absolute inset-y-0 left-[-14px] flex w-[72px] select-none items-center justify-center overflow-hidden">
              <span className="whitespace-nowrap font-black italic leading-none" style={{ fontFamily: 'Arial, sans-serif', fontSize: '4.8rem', color: bright ? 'rgba(53,209,232,0.22)' : p5 ? 'rgba(192,0,8,0.13)' : p4 ? 'rgba(255,106,0,0.20)' : 'rgba(255,255,255,0.05)', transform: 'rotate(90deg)' }}>
                {FORM_GHOST[d.kind]}
              </span>
            </div>
            {/* 右上角装饰性无衬线大字（水印层，被内容盖压；与左缘竖排词呼应） */}
            <span aria-hidden className="pointer-events-none absolute right-4 top-[52px] select-none whitespace-nowrap font-black italic leading-none" style={{ fontFamily: 'Arial, sans-serif', fontSize: '2.7rem', color: bright ? 'rgba(27,87,255,0.11)' : p5 ? 'rgba(5,5,5,0.08)' : p4 ? 'rgba(19,19,19,0.08)' : 'rgba(255,255,255,0.04)', letterSpacing: '0.03em' }}>
              {CORNER_GHOST[d.kind]}
            </span>
            {/* p4 签名细节：右上角半调点阵 */}
            {p4 && (
              <span aria-hidden className="pointer-events-none absolute right-3 top-3 h-10 w-20 opacity-20" style={{ backgroundImage: 'radial-gradient(circle, #131313 1.4px, transparent 1.9px)', backgroundSize: '8px 8px' }} />
            )}

            {bright ? (
              <header className="relative flex items-center gap-2.5 px-5 pt-5">
                <span aria-hidden className="h-[24px] w-[9px] shrink-0" style={{ background: 'var(--p3r-cyan, #35d1e8)', transform: 'skewX(-18deg)' }} />
                <h2 className="flex-1 text-[26px] font-black italic leading-none" style={{ color: P3R.ink, fontFamily: '"Noto Sans SC Black", "Velvet Sans SC", sans-serif' }}>
                  {ACTION_META[d.kind].label}
                </h2>
                <button
                  type="button"
                  aria-label="关闭"
                  onClick={onClose}
                  className="flex h-9 w-12 shrink-0 items-center justify-center text-lg font-black text-white"
                  style={{ background: 'var(--p3r-cyan, #35d1e8)', clipPath: slantClip(10) }}
                >
                  ✕
                </button>
              </header>
            ) : p5 ? (
              <header className="relative flex items-center gap-2.5 px-5 pt-5">
                <span aria-hidden className="h-[22px] w-[9px] shrink-0 bg-[#c00008]" style={{ transform: 'skewX(-16deg)' }} />
                {/* 拼贴瓷砖题（用户点名：与全站 P5 表单同语法；显式四色循环防黑底暗字） */}
                <div role="heading" aria-level={2} aria-label={ACTION_META[d.kind].label} className="flex-1">
                  <P5Collage
                    size={24}
                    gap={3}
                    tiles={Array.from(ACTION_META[d.kind].label).map((ch, i) => {
                      const pal = [
                        { bg: '#f0e9df', fg: '#c00008' },
                        { bg: '#050505', fg: '#f8f8f6' },
                        { bg: '#c00008', fg: '#f8f8f6' },
                        { bg: '#9b9791', fg: '#050505' },
                      ][i % 4];
                      return { ch, bg: pal.bg, fg: pal.fg };
                    })}
                  />
                </div>
                <button
                  type="button"
                  aria-label="关闭"
                  onClick={onClose}
                  className="flex h-9 w-11 shrink-0 items-center justify-center border-[3px] border-[#050505] bg-[#050505] text-lg font-black text-[#f0e9df]"
                >
                  ✕
                </button>
              </header>
            ) : p4 ? (
              <header className="relative flex items-center gap-2.5 px-5 pt-5">
                <span aria-hidden className="h-4 w-4 shrink-0 rounded-full border-2 border-[#131313]" style={{ background: 'radial-gradient(circle at 42% 36%, #ffc23f 0 45%, #f9a11b 46% 100%)' }} />
                <h2 className="flex-1 text-[22px] font-black leading-none text-[#131313]" style={{ fontFamily: 'var(--p4-display-font, Georgia, serif)' }}>
                  {ACTION_META[d.kind].label}
                </h2>
                <button
                  type="button"
                  aria-label="关闭"
                  onClick={onClose}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-[3px] border-[#131313] bg-[#131313] text-base font-black text-[#ffe100]"
                >
                  ✕
                </button>
              </header>
            ) : (
              <header className="flex items-center gap-2 px-5 pt-4">
                <span aria-hidden>{ACTION_META[d.kind].icon}</span>
                <h2 className="flex-1 text-base font-black">{ACTION_META[d.kind].label}</h2>
                <button
                  type="button"
                  aria-label="关闭"
                  onClick={onClose}
                  className="flex h-8 w-8 items-center justify-center text-lg font-black text-gray-400"
                >
                  ✕
                </button>
              </header>
            )}
            <div className={`relative max-h-[62vh] overflow-y-auto overflow-x-hidden py-4 ${bright ? 'pl-8 pr-5' : 'px-5'}`}>{body}</div>
            <footer className={`relative flex gap-2.5 pb-5 ${bright ? 'pl-8 pr-5' : 'px-5'}`}>
              {bright ? (
                <>
                  <SlantButton
                    tone="primary"
                    magentaCorner
                    disabled={!ready}
                    className="min-h-12 flex-1 text-[17px]"
                    onClick={submit}
                  >
                    写好了
                  </SlantButton>
                  <button
                    type="button"
                    onClick={onClose}
                    className="relative min-h-12 bg-white px-6 text-[15px] font-black"
                    style={{ color: P3R.ink, clipPath: slantClip(10), boxShadow: '0 8px 20px rgba(7,40,120,.12)' }}
                  >
                    取消
                    <span aria-hidden className="absolute bottom-0 right-1 h-[8px] w-[14px]" style={{ background: 'var(--p3r-cyan, #35d1e8)', clipPath: 'polygon(35% 0, 100% 0, 65% 100%, 0 100%)' }} />
                  </button>
                </>
              ) : p5 ? (
                <>
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={submit}
                    className="min-h-11 flex-1 border-[3px] border-[#050505] bg-[#c00008] px-4 text-[15px] font-black text-white shadow-[4px_4px_0_#050505] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-[1px_1px_0_#050505] disabled:opacity-40"
                  >
                    写好了
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-11 border-[3px] border-[#050505] bg-white px-5 text-sm font-black text-[#131313] shadow-[4px_4px_0_#050505] transition active:translate-x-0.5 active:translate-y-0.5 active:shadow-[1px_1px_0_#050505]"
                  >
                    取消
                  </button>
                </>
              ) : p4 ? (
                <>
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={submit}
                    className="min-h-11 flex-1 rounded-full border-[3px] border-[#131313] bg-[#131313] px-4 text-[15px] font-black tracking-[0.08em] text-[#ffe100] shadow-[0_5px_0_#ff6a00] transition active:translate-y-0.5 active:shadow-[0_1px_0_#ff6a00] disabled:opacity-40"
                  >
                    写好了
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-11 rounded-full border-[3px] border-[#131313] bg-white px-5 text-sm font-black text-[#131313] transition hover:bg-[#fff4b8]"
                  >
                    取消
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={submit}
                    className="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-bold text-white disabled:opacity-40"
                  >
                    写好了
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-11 rounded-xl border border-white/15 px-4 text-sm font-bold text-gray-300"
                  >
                    取消
                  </button>
                </>
              )}
            </footer>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
