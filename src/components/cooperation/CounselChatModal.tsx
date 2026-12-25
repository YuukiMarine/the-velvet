/**
 * 谏言聊天窗（PRD §19.5）。
 * - 每 3 天一次、一次 1 小时（冷却照旧，用户定：留出余地给沉淀）；到点原文删除、归档才留摘要——那是谏言的隐私承诺。
 * - 吐泡按段（空行切，最多 4 段），段间按长短停 0.35～0.9 秒；以前一句一个气泡、每句停 1 秒，
 *   六句话模型 0.24 秒写完、界面 6.1 秒才放完，期间输入框锁着。
 * - 输入框不再锁：回复途中发话 = 打断（已经写出来的留成一段「已打断」，然后接着回新的话）；空着输入框时有「打断」。
 * - 连着的几段只在第一段上写「残响 · 21:00」。
 * - 壳子是标准的 SheetModal，一问一答用三作的对白框（components/talk），离开 / 归档用标准确认窗（第 38 批 ci）。
 * - 性能：倒计时拆成独立小组件，整窗不每秒重渲；到点按真实时钟收窗口。
 */

import { memo, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, type ReactNode } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { copyText, useCopyVersion } from '@/i18n/core';
import { counselHasKey, streamCounselReply } from '@/utils/counselAI';
import { useUiChannel } from '@/ui/useUiChannel';
import { SheetModal } from '@/components/SheetModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AltButton, Chips, Field, FormError } from '@/ui/dialog/parts';
import { Choices } from '@/ui/dialog/confirmViews';
import { Murmur, TalkBox, TalkDots } from '@/components/talk/Talk';
import { P5Spine } from '@/components/talk/P5Talk';
import type { CounselMessage, Confidant } from '@/types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** 快捷入口：从同伴详情页进入，会自动 @ 这位同伴 */
  initialMentionId?: string;
}

/** 可被 AbortSignal 打断的定时器 */
function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
    const t = setTimeout(() => resolve(), ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
  });
}

/** 段间停顿：按这段长短 0.35～0.9 秒（低帧 / 关粗犷度时直出） */
const paceOf = (text: string): number => {
  if (typeof document !== 'undefined' && document.documentElement.getAttribute('data-boldness') === '0') return 0;
  return Math.min(900, Math.max(350, text.length * 12));
};
/** 一次回复最多切 4 段（超出的并进第 4 段） */
const MAX_SEGMENTS = 4;
/** 输入框最高长到这么高（约 5 行），再多就在里面滚 */
const INPUT_MAX = 132;

export function CounselChatModal({ isOpen, onClose, initialMentionId }: Props) {
  const {
    settings, counselSession, confidants, startCounselSession, appendCounselMessage, archiveCounselSession,
    expireCounselIfNeeded, buildCounselContext, getCounselCooldown,
  } = useAppStore(useShallow(s => ({
    settings: s.settings, counselSession: s.counselSession, confidants: s.confidants, startCounselSession: s.startCounselSession,
    appendCounselMessage: s.appendCounselMessage, archiveCounselSession: s.archiveCounselSession, expireCounselIfNeeded: s.expireCounselIfNeeded,
    buildCounselContext: s.buildCounselContext, getCounselCooldown: s.getCounselCooldown,
  })));
  const hasApiKey = counselHasKey(settings);
  const [lastConnectError, setLastConnectError] = useState<string | null>(null);
  useEffect(() => { if (!isOpen) setLastConnectError(null); }, [isOpen]);

  // 到点收窗口：倒计时小组件每秒按真实时钟看一眼，到点叫一声（不再每秒整窗重渲）。
  // 不用一个一小时的定时器：iOS 切后台时 JS 定时器整段暂停，回来以后还要再等剩下的那么久。
  // 收窗口会把会话从库里删掉（隐私承诺），store 里随之变空——ended 记住「刚才那场散了」，好显示「已经过去了」那页
  const [ended, setEnded] = useState(false);
  useEffect(() => { if (!isOpen) setEnded(false); }, [isOpen]);
  const onTimerExpire = useCallback(() => { setEnded(true); void expireCounselIfNeeded(); }, [expireCounselIfNeeded]);

  // 输入与 @ 选择
  const [input, setInput] = useState('');
  const [selectedMentions, setSelectedMentions] = useState<string[]>(() => (initialMentionId ? [initialMentionId] : []));
  useEffect(() => {
    if (isOpen && initialMentionId) setSelectedMentions([initialMentionId]);
    if (!isOpen) { setSelectedMentions([]); setInput(''); }
  }, [isOpen, initialMentionId]);
  const [pickerOpen, setPickerOpen] = useState(false);

  // 回复状态：replying = 模型在写 / 段在放；liveText = 正在写的那一段（还没成段落库）
  const [replying, setReplying] = useState(false);
  const [liveText, setLiveText] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const runningRef = useRef<Promise<void> | null>(null);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${Math.min(el.scrollHeight, INPUT_MAX)}px`;
  }, [input]);

  const [archiveConfirm, setArchiveConfirm] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);

  const activeConfidants = useMemo(() => confidants.filter(c => !c.archivedAt), [confidants]);
  const confidantById = useCallback((id: string) => activeConfidants.find(c => c.id === id), [activeConfidants]);

  /** 10 回合 @ 冷却：一个同伴被 @ 后 10 个用户回合内仍在上下文里（描边表示「已在上下文」） */
  const currentUserTurn = useMemo(() => counselSession?.messages.filter(m => m.role === 'user').length ?? 0, [counselSession?.messages]);
  const isMentionActive = useCallback((id: string): boolean => {
    const lt = counselSession?.mentionLastTurn?.[id];
    return typeof lt === 'number' && currentUserTurn - lt < 10;
  }, [counselSession?.mentionLastTurn, currentUserTurn]);

  const sessionExpired = !!counselSession && (counselSession.expired || Date.now() > new Date(counselSession.expiresAt).getTime());
  const sessionLive = !!counselSession && !sessionExpired;
  // 三天冷却（照旧）：从点「开始对话」那一刻算；窗口开着时不算锁
  const cooldown = getCounselCooldown();
  const locked = cooldown.locked && !sessionLive;
  // 渲染时发现已经过点（切后台回来 / 时钟跳了，定时器还没来得及响）：照样收窗口
  useEffect(() => {
    if (isOpen && sessionExpired) { setEnded(true); void expireCounselIfNeeded(); }
  }, [isOpen, sessionExpired, expireCounselIfNeeded]);
  const showExpired = ended && !sessionLive;

  /**
   * 一次回复：流进来的字先攒着，攒够一段（空行）就落成一个气泡，段间停一小会儿；
   * 被打断（回复途中发话 / 点打断）时，已经写出来的那半段落成「已打断」的一段。
   */
  const runAssistantStream = useCallback(async (opts: { greeting?: boolean } = {}) => {
    const ac = new AbortController();
    abortRef.current = ac;
    setReplying(true);
    setLiveText('');
    setLastConnectError(null);
    const ctx = buildCounselContext();
    let buffer = '';
    let shown = 0;
    let segments = 0;
    let done = false;
    let errored = false;
    const flush = async (text: string, interrupted = false) => {
      const content = text.replace(/^\s+|\s+$/g, '');
      if (!content) return false;
      const msg: CounselMessage = { id: uuidv4(), role: 'assistant', content, timestamp: new Date(), interrupted };
      try { await appendCounselMessage(msg); return true; } catch (err) { console.warn('append assistant msg failed:', err); return false; }
    };
    const producer = (async () => {
      try {
        for await (const chunk of streamCounselReply(ctx, ac.signal, {
          ...opts,
          onFallback: (reason, err) => { if (reason === 'connect-error') setLastConnectError(err?.message || '无法连接到 AI 服务'); },
        })) {
          buffer += chunk;
          setLiveText(buffer.slice(shown));
        }
      } catch (err) {
        if (!(err instanceof Error && err.name === 'AbortError')) {
          errored = true;
          setLastConnectError(err instanceof Error ? err.message : '未知错误');
        }
      } finally {
        done = true;
      }
    })();
    try {
      for (;;) {
        if (ac.signal.aborted) break;
        const pending = buffer.slice(shown);
        const brk = segments < MAX_SEGMENTS - 1 ? pending.match(/\n\s*\n/) : null;
        if (brk && brk.index !== undefined) {
          const para = pending.slice(0, brk.index);
          shown += brk.index + brk[0].length;
          setLiveText(buffer.slice(shown));
          if (await flush(para)) {
            segments++;
            await sleepWithAbort(paceOf(para), ac.signal);
          }
          continue;
        }
        if (done) {
          const rest = buffer.slice(shown);
          shown = buffer.length;
          setLiveText('');
          const saved = await flush(rest);
          if (!saved && segments === 0 && errored) await flush(copyText('（回复失败，请稍后再试）'));
          break;
        }
        await sleepWithAbort(60, ac.signal);
      }
    } catch { /* 打断 */ }
    if (ac.signal.aborted) {
      // 被打断：已经写出来的那半段留成「已打断」
      const rest = buffer.slice(shown);
      shown = buffer.length;
      await flush(rest, true);
    }
    await producer.catch(() => {});
    setLiveText('');
    setReplying(false);
    if (abortRef.current === ac) abortRef.current = null;
  }, [appendCounselMessage, buildCounselContext]);

  const startReply = useCallback((opts: { greeting?: boolean } = {}) => {
    const run = runAssistantStream(opts);
    runningRef.current = run;
    void run.finally(() => { if (runningRef.current === run) runningRef.current = null; });
    return run;
  }, [runAssistantStream]);

  /** 打断正在放的回复，等它收好尾（半段落成「已打断」） */
  const interrupt = useCallback(async () => {
    abortRef.current?.abort();
    await runningRef.current?.catch(() => {});
  }, []);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || !sessionLive) return;
    setInput('');
    if (replying) await interrupt(); // 回复途中发话 = 打断
    const msgMentions = [...selectedMentions];
    const userMsg: CounselMessage = {
      id: uuidv4(), role: 'user', content: text, timestamp: new Date(),
      mentions: msgMentions.length ? msgMentions : undefined,
    };
    try { await appendCounselMessage(userMsg); } catch { return; }
    setSelectedMentions([]);
    void startReply();
  };

  /** 开始对话：直到点这一下才建会话（1 小时窗口从这一刻算），然后残响先开口 */
  const handleStart = async () => {
    if (replying || locked) return;
    if (!counselSession || sessionExpired) {
      try {
        await startCounselSession([...selectedMentions]);
      } catch (err) {
        if (err instanceof Error) setLastConnectError(err.message);
        return;
      }
    }
    setEnded(false);
    void startReply({ greeting: true });
  };

  const requestExit = () => {
    if (archiving) return;
    if (!counselSession || counselSession.messages.length === 0 || !sessionLive) { void interrupt(); onClose(); return; }
    setExitOpen(true);
  };
  const handleExitStay = async () => { await interrupt(); setExitOpen(false); onClose(); };
  const doArchive = async () => {
    setArchiving(true);
    try { await interrupt(); await archiveCounselSession(); } catch (err) { console.error('archive failed:', err); }
    finally { setArchiving(false); setExitOpen(false); setArchiveConfirm(false); onClose(); }
  };

  const toggleMention = (id: string) => setSelectedMentions(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));

  const messages = counselSession?.messages ?? [];
  const [nextMonth, nextDay] = (cooldown.nextAvailableDate ?? '').split('-').slice(1).map(Number);
  const chatting = sessionLive && !showExpired;
  const people = (
    <Chips
      label="关心的人" value={selectedMentions} onPick={toggleMention} className="max-h-40 overflow-y-auto"
      items={activeConfidants.map(c => ({ value: c.id, label: <>{c.name}{isMentionActive(c.id) && <small className="ml-1.5 opacity-75">在聊</small>}</> }))}
    />
  );
  const troubles = <FormError>{lastConnectError && <>无法连接到 AI 服务。刚才这次临时退回了离线回复，网络恢复后再发一条试试。<small className="mt-1 block truncate font-normal opacity-80">{lastConnectError}</small></>}</FormError>;

  return (
    <>
      <SheetModal
        isOpen={isOpen}
        onClose={(how) => { if (how === 'key' && pickerOpen) setPickerOpen(false); else requestExit(); }}
        busy={archiving}
        title="谏言"
        ghost="TALK"
        stage="talk"
        closable
        maxHeightClass="h-[92dvh] max-h-[92dvh]"
        titleSide={chatting && counselSession ? <CounselTimer expiresAt={counselSession.expiresAt} onExpire={onTimerExpire} /> : undefined}
        footer={chatting ? (
          <>
            {pickerOpen && activeConfidants.length > 0 && <div className="vf-group mb-2.5">{people}</div>}
            {selectedMentions.length > 0 && (
              <div className="vf-chips mb-2.5">
                {selectedMentions.map(id => {
                  const c = confidantById(id);
                  return c && <button key={id} type="button" className="vf-chip vf-sm" aria-pressed aria-label={`不提${c.name}了`} onClick={() => toggleMention(id)}>@{c.name} ×</button>;
                })}
              </div>
            )}
            <div className="flex items-end gap-2">
              {activeConfidants.length > 0 && (
                <AltButton aria-label="选择同伴" aria-expanded={pickerOpen} onClick={() => setPickerOpen(v => !v)} className="h-[46px] w-[46px] shrink-0 !px-0 text-lg">@</AltButton>
              )}
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void handleSend(); } }}
                rows={1}
                enterKeyHint="send"
                placeholder={replying ? '想插话就直接说' : '把它说出来…'}
                aria-label="给残响的话"
                className="min-h-[46px] w-full min-w-0 flex-1 resize-none"
              />
              {replying && !input.trim()
                ? <AltButton onClick={() => void interrupt()} className="h-[46px] shrink-0">打断</AltButton>
                : <button type="button" onClick={() => void handleSend()} disabled={!input.trim()} className="h-[46px] shrink-0 rounded-xl bg-primary px-5 font-bold text-white disabled:opacity-50">发送</button>}
            </div>
            <div className="mt-1.5 flex items-center justify-between px-1 text-xs font-bold">
              <span className="opacity-80">{messages.length} 条消息</span>
              <AltButton className="vf-sm" onClick={() => setArchiveConfirm(true)} disabled={messages.length === 0}>归档这次谈话</AltButton>
            </div>
          </>
        ) : undefined}
      >
        {chatting ? (
          <Thread
            messages={messages} replying={replying} liveText={liveText} confidantById={confidantById}
            notice={!hasApiKey && <p className="vf-group mb-4 text-[13px] font-semibold leading-relaxed">尚未配置 AI 密钥，现在是简版离线回复。到「设置 → AI 服务」填入密钥后，残响才会真正用心听你说。</p>}
          >
            {troubles}
          </Thread>
        ) : (
          <div className="flex min-h-full flex-col justify-center gap-5 py-2">
            {showExpired ? (
              <div data-counsel-expired>
                <Murmur>
                  一小时的窗口已经合上，聊天记录随之散去。{'\n'}
                  {locked ? <>这次的冷却会到 {nextMonth} 月 {nextDay} 日，之后再来找残响。</> : <>想说的话还没说完，可以再开一次。</>}
                </Murmur>
                <Choices options={[{ label: '离开', kind: locked ? 'primary' : 'cancel', onClick: onClose }, ...(locked ? [] : [{ label: '再开一次', kind: 'primary' as const, onClick: () => void handleStart() }])]} />
              </div>
            ) : locked ? (
              <div data-counsel-cooldown>
                <Murmur>每 3 天一次，留出余地给沉淀。{'\n'}下一次可在 {nextMonth} 月 {nextDay} 日开启（还有 {cooldown.daysLeft} 天）。</Murmur>
                <Choices options={[{ label: '先回到房间', kind: 'primary', onClick: onClose }]} />
              </div>
            ) : (
              <>
                <div>
                  <Murmur>房间的尽头，有人一直注视着你。{'\n'}准备好了就按下去，Ta 会先开口。</Murmur>
                  <Choices options={[{ label: '开始对话', kind: 'primary', onClick: () => void handleStart() }]} busy={replying} />
                </div>
                <p className="tk-hint">每 3 天可以开一次，开始后一小时内随便聊，到点原文就散了；想留个念想可以归档成一小段摘要。关于哪位同伴，聊天时 @ Ta。</p>
                {!hasApiKey && <p className="tk-hint">尚未配置 AI 密钥，会用简版离线回复。到「设置 → AI 服务」填入密钥后，残响才会真正用心听你说。</p>}
                {activeConfidants.length > 0 && <Field label="想聊到谁" hint="可以先不选，聊的时候随时能 @ Ta" group>{people}</Field>}
                {troubles}
              </>
            )}
          </div>
        )}
      </SheetModal>

      {/* 到点散了的话，两个确认窗也跟着收 */}
      <ConfirmDialog
        isOpen={isOpen && exitOpen && (sessionLive || archiving)}
        title="要离开了吗？"
        description="可以先暂离，一小时内回来接着聊；也可以就此结束，把这次谈话归档成一小段摘要。"
        busy={archiving}
        onConfirm={() => void handleExitStay()}
        onCancel={() => setExitOpen(false)}
        actions={[
          { label: '再想想', tone: 'cancel', onClick: () => setExitOpen(false) },
          { label: '暂离 · 一小时内可回来', tone: 'primary', onClick: () => void handleExitStay() },
          { label: archiving ? '正在归档…' : '结束对话 · 归档这次谈话', tone: 'danger', onClick: () => void doArchive() },
        ]}
      />
      <ConfirmDialog
        isOpen={isOpen && archiveConfirm && (sessionLive || archiving)}
        title="归档这次谈话？"
        description="会把刚才的聊天浓缩成 ≤100 字的摘要放进归档库，原文随窗口关闭散去。"
        confirmText="归档"
        cancelText="再想想"
        busy={archiving}
        onConfirm={() => void doArchive()}
        onCancel={() => setArchiveConfirm(false)}
      />
    </>
  );
}

// ── 小组件 ──────────────────────────────────────────────────────

/** 倒计时：自己每秒跳，不牵动整窗；到点叫一次 onExpire（按真实时钟判，切后台回来下一秒就判出来） */
function CounselTimer({ expiresAt, onExpire }: { expiresAt: Date | string; onExpire: () => void }) {
  const [now, setNow] = useState(Date.now());
  const fired = useRef(false);
  useEffect(() => {
    fired.current = false;
    const end = new Date(expiresAt).getTime();
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t >= end && !fired.current) { fired.current = true; onExpire(); }
    };
    const id = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [expiresAt, onExpire]);
  const remain = Math.max(0, new Date(expiresAt).getTime() - now);
  const mm = String(Math.floor(remain / 60000)).padStart(2, '0');
  const ss = String(Math.floor((remain % 60000) / 1000)).padStart(2, '0');
  return <span role="timer" className="tk-clock" aria-label={`窗口还剩 ${mm} 分 ${ss} 秒`} data-low={remain < 5 * 60 * 1000 || undefined} data-counsel-timer>{mm}:{ss}</span>;
}

function formatTime(ts: Date | string | undefined): string {
  if (!ts) return '';
  const d = typeof ts === 'string' ? new Date(ts) : ts;
  if (isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 一问一答的长条。滚动的是外面那层 .vs-body：停在底下时一直贴着底（键盘弹出、字一段段冒出来、报错条冒出来都算），往上翻着看就不拽人 */
function Thread({ messages, replying, liveText, confidantById, notice, children }: {
  messages: CounselMessage[]; replying: boolean; liveText: string; confidantById: (id: string) => Confidant | undefined;
  /** 摆在最前面、跟着往上翻走的话 */
  notice?: ReactNode;
  /** 接在最后一段后面的（刚才没连上） */
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [born] = useState(() => Date.now());
  const stuck = useRef(true);
  const p5 = useUiChannel() === 'p5';
  const mine = messages.filter(m => m.role === 'user').length;
  useLayoutEffect(() => {
    const el = ref.current, box = el?.parentElement;
    if (!el || !box) return;
    const end = () => { if (stuck.current) box.scrollTop = box.scrollHeight; };
    const look = () => { stuck.current = box.scrollHeight - box.scrollTop - box.clientHeight < 60; };
    end();
    box.addEventListener('scroll', look, { passive: true });
    const ro = new ResizeObserver(end);
    ro.observe(el);
    ro.observe(box);
    return () => { box.removeEventListener('scroll', look); ro.disconnect(); };
  }, []);
  // 自己刚说了一句：不管翻到哪，都回到底下
  useLayoutEffect(() => {
    const box = ref.current?.parentElement;
    if (!box) return;
    stuck.current = true;
    box.scrollTop = box.scrollHeight;
  }, [mine]);
  const last = messages[messages.length - 1];
  return (
    <div ref={ref} className="relative pb-2" data-counsel-list>
      {p5 && <P5Spine containerRef={ref} count={messages.length + (replying ? 1 : 0)} phase={replying ? 'live' : 'idle'} />}
      {notice && <div className="relative z-[1]">{notice}</div>}
      {/* 残响的话是在「正在说」那只框里冒出来的，落库换成这一条时不再进一次场 */}
      {messages.map((m, i) => (
        <Line key={m.id} message={m} prev={messages[i - 1]} confidantById={confidantById} last={!replying && m === last} fresh={m.role === 'user' && new Date(m.timestamp).getTime() > born} />
      ))}
      {replying && (
        <TalkBox
          key={messages.length} side="them" last live fresh label="残响正在说"
          name={last?.role === 'assistant' ? undefined : copyText('残响')} time={last?.role === 'assistant' ? undefined : formatTime(new Date())}
        >
          {liveText.trim() || <TalkDots />}
        </TalkBox>
      )}
      <div className="relative z-[1]">{children}</div>
    </div>
  );
}

/** 一段话：连着的同一个人只在第一段上写名字和时间（隔 >5 分钟、或者 @ 了人，再写一次） */
const Line = memo(function Line({ message, prev, confidantById, last, fresh }: {
  message: CounselMessage; prev?: CounselMessage; confidantById: (id: string) => Confidant | undefined; last: boolean; fresh: boolean;
}) {
  useCopyVersion();
  const mine = message.role === 'user';
  const names = message.mentions?.map(id => confidantById(id)?.name).filter(Boolean) ?? [];
  const gap = prev ? new Date(message.timestamp).getTime() - new Date(prev.timestamp).getTime() : Infinity;
  const head = !prev || prev.role !== message.role || gap > 5 * 60 * 1000 || names.length > 0;
  return (
    <TalkBox
      side={mine ? 'me' : 'them'} fresh={fresh} last={last}
      name={!mine && head ? copyText('残响') : undefined}
      time={head ? formatTime(message.timestamp) : undefined}
      tags={names.length > 0 ? names.map(n => <span key={n}>@{n}</span>) : undefined}
      foot={message.interrupted && !mine ? copyText('已打断') : undefined}
    >
      <span className="sr-only">{mine ? '你：' : '残响：'}</span>{message.content}{message.interrupted && !mine && '…'}
    </TalkBox>
  );
});
