/**
 * 换装任务（第 51 批 b）：他说想换成什么样，这里单独开一个任务去做。
 *
 * 和助手是两条线。任务有自己的上下文（tailor/spec，每一轮从头拼，一直很短）；助手的上下文是它和用户的聊天记录，很珍贵，
 * 这边一个字都不往里塞，它只看得到一行进度（utils/navigatorDress 的 dressContextLine）。两头能传话：他在聊天里说的、
 * 和这身衣服有关的话，分诊认出来转过来（tellTailor），卡片底下也能直接跟任务说；任务做好一稿、要问一句、检查没过，都写在卡片上。
 *
 * 一稿 = 模型回「要改的地方」→ 并进去 → 校验。没过就把原因告诉它、让它自己改，最多三次。过了存进「主题包」，等他试穿。
 * 关掉聊天、切到别的页都接着做；App 被关掉了，下次打开停在上次做到的地方，点「接着做」。
 */
import { useAppStore } from '@/store';
import { chatStream, getDeliberateAIConfig } from '@/utils/aiClient';
import { AI_JOB_LABELS, registerAIJobSource } from '@/utils/aiJobs';
import { formatApiError } from '@/utils/tarotAI';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { zhCN } from '@/i18n/zh-CN';
import type { ExtendsId, ThemePack } from '@/themepack/contract';
import { LIMITS } from '@/themepack/contract';
import { TRIAL_SECONDS, applyPack, findPack, getActivePack, onTrialEnd } from '@/themepack/runtime';
import { deleteTailorRow, getTailorRow, putPackRow, putTailorRow } from '@/themepack/storage';
import type { ThemeType } from '@/types';
import { applyReply, bump, readReply, startFrom, type Raw } from './draft';
import { tailorMessages } from './spec';
import { tailorProgress, useTailor, type TailorJob, type TailorLine } from './state';

const get = () => useTailor.getState().job;
const save = () => { const job = get(); void (job ? putTailorRow({ ...job, got: 0 }) : deleteTailorRow()).catch(() => { /* 存不下：这次照样做，关掉就没了 */ }); };
const patch = (p: Partial<TailorJob>, keep = true) => {
  const job = get();
  if (!job) return;
  useTailor.setState({ job: { ...job, touchedAt: Date.now(), ...p } });
  if (keep) save();
};
const note = (who: TailorLine['who'], text: string) => { const job = get(); if (job && text) patch({ lines: [...job.lines, { who, text }].slice(-60) }); };

let controller: AbortController | null = null;
const MAX_TRIES = 3, MAX_TOKENS = 9000;
/** @copy */
const noAI = (): string => '还没接 AI：先去「设置 → AI 服务」填一个 Key。';
const where = (x: { path: string; message: string }): string => (x.path ? `${x.path}：${x.message}` : x.message);

/** 把「说了还没做进去的」做进去。正做着的那一轮先停掉，连同新说的一起重来 */
const work = async (): Promise<void> => {
  const begun = get();
  if (!begun) return;
  controller?.abort();
  const ac = new AbortController(), id = begun.id;
  controller = ac;
  const here = () => !ac.signal.aborted && get()?.id === id;
  const cfg = getDeliberateAIConfig(useAppStore.getState().settings);
  if (!cfg) { patch({ status: 'error', error: noAI() }); return; }
  patch({ status: 'writing', turn: begun.turn + 1, ask: null, error: undefined, got: 0, flaws: [], worn: begun.worn === 'kept' ? 'kept' : 'no' });
  let trouble: string[] = [];
  for (let n = 1; n <= MAX_TRIES; n++) {
    const job = get()!, now = job.todo.join('\n');
    let full = '', seen = 0, told = 0;
    const tick = (len: number) => { seen += len; if (Date.now() - told > 250 && here()) { told = Date.now(); patch({ got: seen }, false); } };
    try {
      const earlier = job.said.filter((s) => !job.todo.includes(s));
      for await (const d of chatStream(cfg, tailorMessages({ raw: job.raw, said: earlier, now, fresh: job.draft === 0, trouble }), {
        temperature: 0.7, maxTokens: MAX_TOKENS, jsonMode: true, signal: ac.signal, purpose: 'tailor', onReasoning: (r) => tick(r.length),
      })) { full += d; tick(d.length); }
    } catch (e) {
      if (here()) patch({ status: 'error', error: formatApiError(e) });
      return;
    }
    if (!here()) return;
    const reply = readReply(full);
    if (!reply) { trouble = ['回的不是一个读得出来的 JSON 对象：只回那个对象，前后不要有别的字']; note('check', copyText('写乱了，重来一次')); continue; }
    if (reply.ask) { note('tailor', reply.ask.q); patch({ status: 'asking', ask: reply.ask }); return; }
    const cur = get()!, next: Raw = { ...applyReply(cur.raw, reply), version: cur.draft ? bump(cur.raw.version) : cur.raw.version, making: { ...(cur.origin ? { from: cur.origin } : {}), said: cur.said.slice(-LIMITS.makingSaid) } };
    const { validatePack } = await import('@/themepack/validate');
    if (!here()) return;
    const report = validatePack(next, { messages: zhCN });
    if (!report.pack) {
      trouble = report.errors.map(where);
      note('check', copyFill('没过检查（{0}），自己在改', report.errors[0].message));
      continue;
    }
    const pack = report.pack, prev = get()!;
    note('tailor', reply.say || copyText('改好了。'));
    patch({
      raw: next, pack, draft: prev.draft + 1, status: 'ready', worn: 'no', todo: [],
      past: prev.pack ? [...prev.past, { raw: prev.raw, pack: prev.pack, draft: prev.draft }].slice(-5) : prev.past,
    });
    await putPackRow({ id: pack.id, installedAt: Date.now(), bytes: JSON.stringify(pack).length, pack }).catch(() => { /* 主题包列表里没有，卡片上照样能试穿 */ });
    return;
  }
  // @copy
  if (here()) patch({ status: 'error', error: `改了 ${MAX_TRIES} 次还是没过检查。换个说法，或者换个更强的模型再试。` });
};

// ── 他这头能做的 ──────────────────────────────────────────────────────────

const BASE: Record<ThemeType, ExtendsId> = { blue: 'blue', yellow: 'yellow', red: 'red', pink: 'pink', custom: 'neutral' };
export interface TailorStart { id: string; text: string; /** 从头做一份，不从现在这身改 */ fresh?: boolean; /** 从指定的一份改（主题包详情里的「接着改」） */ packId?: string }

/** 开一个新的。没接 AI 直接抛错，卡片上会说 */
export const startTailor = async ({ id, text, fresh = false, packId }: TailorStart): Promise<void> => {
  const { settings, user } = useAppStore.getState();
  if (!getDeliberateAIConfig(settings)) throw new Error(noAI());
  const pack = packId ? await findPack(packId) : getActivePack();
  const { raw, origin } = startFrom({
    pack, base: BASE[user?.theme ?? 'custom'], accent: settings.customThemeColor ?? '#3b5bdb', author: user?.name?.slice(0, 40) || copyText('我'), fresh, seed: Date.now().toString(36).slice(-5),
  });
  const now = Date.now();
  useTailor.setState({
    ready: true,
    job: { id, status: 'writing', startedAt: now, touchedAt: now, lines: [{ who: 'user', text }], said: [text], todo: [text], raw, pack: null, draft: 0, turn: 0, origin, past: [], ask: null, got: 0, worn: 'no', flaws: [] },
  });
  void work();
};

/** 跟任务说一句：回答它问的、说哪儿要改、催它接着做 */
export const tellTailor = (text: string): void => {
  const job = get(), said = text.trim().slice(0, 300);
  if (!job || !said) return;
  note('user', said);
  // 问答连在一起交给它，光一句「黑体」它不知道在答什么
  const full = job.status === 'asking' && job.ask ? `你问「${job.ask.q}」，我说：${said}` : said;
  patch({ said: [...job.said, full], todo: [...job.todo, full] });
  void work();
};
/** 试穿时量到的毛病交给它改：这不是他说的话，不进「做法」 */
export const fixFlaws = (): void => {
  const job = get();
  if (!job?.flaws.length) return;
  note('check', copyFill('试穿时有 {0} 处字看不清，在改', job.flaws.length));
  patch({ todo: [...job.todo, `装上以后这些字看不清，调颜色调到看得清，别的不动：${job.flaws.slice(0, 8).join('；')}`] });
  void work();
};
export const stopTailor = (): void => { controller?.abort(); controller = null; if (get()?.status === 'writing') patch({ status: 'stopped' }); };
export const resumeTailor = (): void => { const job = get(); if (job && job.todo.length) void work(); else if (job?.pack) patch({ status: 'ready' }); };
/** 退回上一稿（版本号接着往上走，免得和别处装着的混了） */
export const undoDraft = (): void => {
  const job = get(), last = job?.past[job.past.length - 1];
  if (!job || !last) return;
  controller?.abort();
  const raw = { ...last.raw, version: bump(job.raw.version) }, pack: ThemePack = { ...last.pack, version: raw.version as string };
  note('check', copyFill('退回第 {0} 稿', last.draft));
  patch({ raw, pack, past: job.past.slice(0, -1), status: 'ready', worn: 'no', todo: [], ask: null, flaws: [] });
  void putPackRow({ id: pack.id, installedAt: Date.now(), bytes: JSON.stringify(pack).length, pack }).catch(() => undefined);
};
export const closeTailor = (): void => { controller?.abort(); controller = null; useTailor.setState({ job: null }); save(); };

/** 上次做到哪儿了：聊天窗、主题包那页打开时读一次。做到一半被关掉的，停在原地等他点「接着做」 */
let reading: Promise<void> | null = null;
export const hydrateTailor = (): Promise<void> => (reading ??= (async () => {
  if (useTailor.getState().job) { useTailor.setState({ ready: true }); return; }
  const row = await getTailorRow().catch(() => null) as TailorJob | null;
  if (!useTailor.getState().job && row && typeof row.id === 'string' && Array.isArray(row.lines)) {
    useTailor.setState({ job: { ...row, got: 0, status: row.status === 'writing' ? 'stopped' : row.status, worn: row.worn === 'trying' ? 'back' : row.worn } });
  }
  useTailor.setState({ ready: true });
})());

// ── 试穿 ─────────────────────────────────────────────────────────────────

/** 试穿：换上十五秒，逛到哪页就量哪页的字；留没留下、哪儿看不清，都记回任务里。done(留下没有) */
export const tryOn = async (done?: (kept: boolean) => void): Promise<void> => {
  const pack = get()?.pack;
  if (!pack) return;
  const flaws = new Map<string, string>();
  let timer = 0;
  const look = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      void import('@/themepack/audit').then(({ auditPage }) => {
        // 手机上拍不了照，底色只认得准纯色；所以只报差得离谱的，别拿说不准的去烦他
        for (const f of auditPage()) if (f.kind === 'faint' && f.ratio! < f.need! * 0.5) flaws.set(`${f.where}|${f.ink}`, `「${f.text}」（字 ${f.ink}，底 ${f.back}）`);
      }).catch(() => undefined);
    }, 1100);
  };
  const offPage = useAppStore.subscribe((s, was) => { if (s.currentPage !== was.currentPage) look(); });
  const offEnd = onTrialEnd((id, kept) => {
    if (id !== pack.id) return;
    offEnd(); offPage(); window.clearTimeout(timer);
    patch({ worn: kept ? 'kept' : 'back', flaws: [...flaws.values()] });
    done?.(kept);
  });
  patch({ worn: 'trying', flaws: [] });
  await applyPack(pack, TRIAL_SECONDS);
  look();
};

// 顶上的横幅、底部栏的小圆点、写完提醒、切到后台续命，都认 aiJobs 那张表
registerAIJobSource(
  useTailor,
  // 做完一稿、要问一句，都算这一次有结果了
  ({ job }) => (job && job.status !== 'stopped' ? [{ key: 'dress', id: `${job.id}:${job.turn}`, label: AI_JOB_LABELS.dress, state: job.status === 'writing' ? 'running' : job.status === 'error' ? 'error' : 'done', startedAt: job.startedAt }] : []),
  ({ job }, key) => (key === 'dress' && job?.status === 'writing' ? { text: tailorProgress(job), pct: null } : null),
);
