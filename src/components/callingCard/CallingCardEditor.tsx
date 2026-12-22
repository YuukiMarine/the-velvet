import { useEffect, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useAppStore, toLocalDateKey } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { SheetModal } from '@/components/SheetModal';
import { AltButton, CheckRow, Chips, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { copyText } from '@/i18n/core';
import type { CallingCard, CallingCardMode, CallingCardTone, Todo } from '@/types';

interface Props {
  isOpen: boolean;
  /** 编辑模式：若传入则视为编辑现有卡，否则新建 */
  initialCard?: CallingCard | null;
  onClose: () => void;
}

const ICON_OPTIONS = ['✦', '⚔️', '🦋', '🔥', '◈', '✧', '🎯', '🏔️'];

const MODE_OPTIONS: Array<{ value: CallingCardMode; label: string }> = [
  { value: 'deadline', label: '日期' },
  { value: 'todos', label: '任务清单' },
  { value: 'both', label: '兼有' },
];

// 纹理 4 选：颜色统一跟随主题 primary，差异仅在图案
const TONE_OPTIONS: Array<{ id: Exclude<CallingCardTone, 'red' | 'blue' | 'gold'>; label: string }> = [
  { id: 'lines', label: '斜纹' },
  { id: 'grid',  label: '网格' },
  { id: 'dots',  label: '点阵' },
  { id: 'plain', label: '纯色' },
];

const TODOS_PER_PAGE = 5;
const TODOS_MAX = 7;

export function CallingCardEditor({ isOpen, initialCard, onClose }: Props) {
  const { saveCallingCard, todos, callingCards } = useAppStore(useShallow(s => ({ saveCallingCard: s.saveCallingCard, todos: s.todos, callingCards: s.callingCards })));

  // 表单状态
  const [mode, setMode] = useState<CallingCardMode>('deadline');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  // startDate：百分比起算点。默认今天；用户可以往前回拨（"3 个月前我就开始为它准备了"）
  // 也可以往后推（"下周一才正式启动"）。校验：不晚于 targetDate。
  const [startDate, setStartDate] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [linkedTodoIds, setLinkedTodoIds] = useState<string[]>([]);
  const [tone, setTone] = useState<CallingCardTone>('red');
  const [icon, setIcon] = useState('✦');
  const [pinned, setPinned] = useState(true);

  // todos 选择器分页
  const [todoPage, setTodoPage] = useState(0);

  // 初始化 / 切换条目时同步表单
  useEffect(() => {
    if (!isOpen) return;
    if (initialCard) {
      setMode(initialCard.mode);
      setTitle(initialCard.title);
      setSubtitle(initialCard.subtitle ?? '');
      setStartDate(initialCard.startDate);
      setTargetDate(initialCard.targetDate ?? '');
      setLinkedTodoIds(initialCard.linkedTodoIds ?? []);
      setTone(initialCard.tone);
      setIcon(initialCard.icon ?? '✦');
      setPinned(initialCard.pinned);
    } else {
      // 新建：起算 = 今天；目标 = 7 天后（起手值，用户会改）
      const d = new Date();
      d.setDate(d.getDate() + 7);
      setMode('deadline');
      setTitle('');
      setSubtitle('');
      setStartDate(toLocalDateKey());
      setTargetDate(toLocalDateKey(d));
      setLinkedTodoIds([]);
      setTone('lines');
      setIcon('✦');
      setPinned(true);
    }
    setTodoPage(0);
  }, [isOpen, initialCard]);

  const activeTodos: Todo[] = todos.filter(t => t.isActive);
  const totalPages = Math.max(1, Math.ceil(activeTodos.length / TODOS_PER_PAGE));
  const pageTodos = activeTodos.slice(todoPage * TODOS_PER_PAGE, (todoPage + 1) * TODOS_PER_PAGE);

  const toggleTodo = (id: string) => {
    setLinkedTodoIds(prev => {
      if (prev.includes(id)) return prev.filter(x => x !== id);
      if (prev.length >= TODOS_MAX) return prev; // 上限 7
      return [...prev, id];
    });
  };

  const needsDate = mode === 'deadline' || mode === 'both';
  const needsTodos = mode === 'todos' || mode === 'both';

  const titleOk = title.trim().length > 0;
  // 起算日要求：1) 必填（默认今天），2) 不晚于目标日（百分比公式 (today - start) / (target - start) 才有意义）
  const startDateOk = !needsDate || (startDate && (!targetDate || startDate <= targetDate));
  // 目标日：必填 + 不早于今天 + 不早于起算日
  const dateOk = !needsDate || (targetDate && targetDate >= toLocalDateKey() && targetDate >= startDate);
  const todosOk = !needsTodos || linkedTodoIds.length > 0;
  const canSave = titleOk && startDateOk && dateOk && todosOk;

  // 实时预览：剩余天数 + 总天数 + 已征途（与 store 的算法一致）
  const datePreview = (() => {
    if (!needsDate || !targetDate || !startDate) return null;
    const today = new Date(toLocalDateKey() + 'T00:00:00');
    const start = new Date(startDate + 'T00:00:00');
    const target = new Date(targetDate + 'T00:00:00');
    const total = Math.max(1, Math.round((target.getTime() - start.getTime()) / 86400000));
    const elapsed = Math.max(0, Math.round((today.getTime() - start.getTime()) / 86400000));
    const left = Math.max(0, Math.round((target.getTime() - today.getTime()) / 86400000));
    const pct = Math.min(100, Math.round((elapsed / total) * 100));
    return { total, elapsed, left, pct };
  })();

  // 已有钉选的提示（用户钉新的会替换旧的）
  const otherPinnedExists = pinned && callingCards.some(c => c.pinned && (!initialCard || c.id !== initialCard.id));

  const handleSave = async () => {
    if (!canSave) return;
    const now = new Date();
    const card: CallingCard = {
      id: initialCard?.id ?? uuidv4(),
      title: title.trim(),
      subtitle: subtitle.trim() || undefined,
      mode,
      targetDate: needsDate ? targetDate : undefined,
      // startDate：表单值优先（用户可改）；纯 todos 模式没日期，仍记一个今天值，
      // 方便未来切回 deadline 时不至于空
      startDate: needsDate ? startDate : (initialCard?.startDate ?? toLocalDateKey()),
      linkedTodoIds: needsTodos ? linkedTodoIds : undefined,
      tone,
      icon,
      pinned,
      archived: initialCard?.archived ?? false,
      archivedAt: initialCard?.archivedAt,
      archiveReason: initialCard?.archiveReason,
      cutInShown: initialCard?.cutInShown,
      ledgerWritten: initialCard?.ledgerWritten,
      // 防御：即便终端卡误入编辑器也不丢 terminal 元数据（正常不会，列表已过滤）
      terminal: initialCard?.terminal,
      createdAt: initialCard?.createdAt ?? now,
    };
    await saveCallingCard(card);
    onClose();
  };

  return (
    <SheetModal
      isOpen={isOpen}
      onClose={onClose}
      title={initialCard ? '编辑倒计时' : '新建倒计时'}
      footer={<SheetActions ok={<span>{initialCard ? '保存修改' : '✦ 立此宣告'}</span>} onOk={handleSave} onCancel={onClose} disabled={!canSave} />}
    >
      <div className="space-y-5 text-gray-800 dark:text-gray-100">
        <Field
          label="模式"
          group
          hint={mode === 'deadline'
            ? '只看日期：到那天自动归档（"时之至"）'
            : mode === 'todos'
              ? '只看任务：选定项全部完成时自动归档（"达成"）'
              : '两条都设：先到的为准（先做完所有任务 / 先到日子）'}
        >
          <Chips cols={3} label="模式" value={mode} onPick={setMode} items={MODE_OPTIONS.map(o => ({ ...o, label: copyText(o.label) }))} />
        </Field>

        <Field label="标题">
          <input
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value.slice(0, 30))}
            placeholder="例如 高考 / 婚礼 / v3 上线"
            className="w-full px-3 py-2"
            autoFocus
          />
        </Field>
        <Field label="宣告台词（可选）">
          <input
            type="text"
            value={subtitle}
            onChange={e => setSubtitle(e.target.value.slice(0, 40))}
            placeholder="命运在此倾覆 / 我宣告 …"
            className="w-full px-3 py-2"
          />
        </Field>

        {/* 日期：起算日 + 目标日 + 实时预览 */}
        {needsDate && (
          <div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="起算日">
                <input
                  type="date"
                  value={startDate}
                  onChange={e => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm tabular-nums"
                />
              </Field>
              <Field label="目标日">
                <input
                  type="date"
                  value={targetDate}
                  min={startDate || toLocalDateKey()}
                  onChange={e => setTargetDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm tabular-nums"
                />
              </Field>
            </div>
            <FormError>
              {!startDateOk ? '起算日不能晚于目标日' : !dateOk && targetDate ? '目标日不能早于今天' : null}
            </FormError>
            {/* 预览：共 N 天，还剩 X 天，已征途 Y 天，进度 Z% */}
            {datePreview && dateOk && startDateOk && (
              <div className="vf-group mt-3 text-xs font-bold tabular-nums leading-relaxed text-gray-700 dark:text-gray-200">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <span>共 {datePreview.total} 天 · 还剩 {datePreview.left} 天 · 已征途 {datePreview.elapsed} 天</span>
                  <span>{datePreview.pct}%</span>
                </div>
                <div className="relative h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                  <div className="absolute left-0 top-0 h-full rounded-full bg-primary" style={{ width: `${datePreview.pct}%` }} />
                </div>
              </div>
            )}
          </div>
        )}

        {/* 任务选择器 */}
        {needsTodos && (
          <Field label={`关联任务（已选 ${linkedTodoIds.length} / ${TODOS_MAX}）`} group>
            {activeTodos.length === 0 ? (
              <p className="py-2 text-[13px] leading-relaxed text-gray-500 dark:text-gray-400">
                还没有活跃任务。先到上方"任务"区添加，再回来选。
              </p>
            ) : (
              <>
                <div className="space-y-2">
                  {pageTodos.map(t => {
                    const selected = linkedTodoIds.includes(t.id);
                    const reachedCap = !selected && linkedTodoIds.length >= TODOS_MAX;
                    return (
                      <div key={t.id} className={reachedCap ? 'opacity-50' : undefined}>
                        <CheckRow
                          checked={selected}
                          onChange={() => toggleTodo(t.id)}
                          disabled={reachedCap}
                          title={<span className="block truncate">{t.title}</span>}
                          hint={t.repeatDaily ? '每日' : t.isLongTerm ? '长期' : '单次'}
                        />
                      </div>
                    );
                  })}
                </div>

                {totalPages > 1 && (
                  <div className="mt-3 flex items-center justify-between">
                    <AltButton className="vf-sm" onClick={() => setTodoPage(p => Math.max(0, p - 1))} disabled={todoPage === 0}>‹ 上一组</AltButton>
                    <div aria-hidden className="flex items-center gap-1.5">
                      {Array.from({ length: totalPages }).map((_, i) => (
                        <span key={i} className={`h-1.5 w-1.5 rounded-full ${i === todoPage ? 'bg-primary' : 'bg-gray-300 dark:bg-gray-600'}`} />
                      ))}
                    </div>
                    <AltButton className="vf-sm" onClick={() => setTodoPage(p => Math.min(totalPages - 1, p + 1))} disabled={todoPage >= totalPages - 1}>下一组 ›</AltButton>
                  </div>
                )}
              </>
            )}
          </Field>
        )}

        <Field label="纹理 / 图标" group>
          {/* 4 个纹理：格子里画一小块图案 */}
          <Chips
            cols={4}
            label="纹理"
            className="[&>button]:relative [&>button]:min-h-[52px] [&>button]:overflow-hidden"
            value={tone}
            onPick={setTone}
            items={TONE_OPTIONS.map(opt => ({
              value: opt.id as CallingCardTone,
              label: <><TexturePreview kind={opt.id} on={tone === opt.id} /><span className="relative">{opt.label}</span></>,
            }))}
          />
          <Chips cols={4} label="图标" className="mt-2" value={icon} onPick={setIcon} items={ICON_OPTIONS.map(em => ({ value: em, label: <span className="text-lg leading-none">{em}</span> }))} />
        </Field>

        <CheckRow
          checked={pinned}
          onChange={setPinned}
          title="📌 钉到首页"
          hint={otherPinnedExists ? '会替换当前已钉选的另一张卡' : '在 HERO 卡片上常驻显示这张卡'}
        />
      </div>
    </SheetModal>
  );
}

/**
 * 纹理预览：格子里渲染一小块 SVG 图案，颜色随 var(--color-primary) 变化。
 * 与 CallingCardCard 内的 TexturePattern 保持视觉一致。
 * 选中的那格底色就是强调色（红的整块红），图案改用字色才看得见；四边让开 3px，不压在格子的描边上。
 */
function TexturePreview({ kind, on }: { kind: 'lines' | 'grid' | 'dots' | 'plain'; on: boolean }) {
  if (kind === 'plain') return null;
  const stroke = on ? 'currentColor' : 'color-mix(in hsl, var(--color-primary) 70%, transparent)';
  return (
    <svg className="pointer-events-none absolute inset-[3px] h-[calc(100%-6px)] w-[calc(100%-6px)] rounded-[inherit]" aria-hidden>
      <defs>
        {kind === 'lines' && (
          <pattern id={`prev-${kind}`} patternUnits="userSpaceOnUse" width="10" height="10" patternTransform="rotate(-45)">
            <line x1="0" y1="0" x2="0" y2="10" stroke={stroke} strokeWidth="5" opacity="0.30" />
          </pattern>
        )}
        {kind === 'grid' && (
          <pattern id={`prev-${kind}`} patternUnits="userSpaceOnUse" width="14" height="14">
            <path d="M 14 0 L 0 0 0 14" fill="none" stroke={stroke} strokeWidth="0.7" opacity="0.40" />
          </pattern>
        )}
        {kind === 'dots' && (
          <pattern id={`prev-${kind}`} patternUnits="userSpaceOnUse" width="10" height="10">
            <circle cx="2" cy="2" r="1.0" fill={stroke} opacity="0.50" />
          </pattern>
        )}
      </defs>
      <rect width="100%" height="100%" fill={`url(#prev-${kind})`} />
    </svg>
  );
}
