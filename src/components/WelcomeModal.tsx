/**
 * 第一次打开（或者重置之后）：标题画面 → 名字 → 五项属性 → 快速上手 → 馆长的赐福 → 进首页。
 *
 * 标题画面三个频道各一张（components/title）：NEW GAME 建档 / LOAD GAME 接着上次的来 / CONFIG 先挑频道。
 * 快速上手是一扇整屏的教学窗（title/Tutorial）；其余几步都是标准抽屉，频道、昼夜、主题包、键盘避让和返回键都跟别处一样。
 * 返回键 / 往下拉 = 退一步；退到头是标题画面。
 */
import { useState, useRef, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import type { AttributeId, AttributeNames, ThemeType } from '@/types';
import { useBoldness } from '@/utils/boldness';
import { triggerThemeSwitchFeedback } from '@/utils/feedback';
import { LoginModal } from '@/components/auth/LoginModal';
import { SheetModal } from '@/components/SheetModal';
import { TalkBox } from '@/components/talk/Talk';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { AltButton, Chips, Field, FormError, FormNote, SheetActions } from '@/ui/dialog/parts';
import { useUiChannel } from '@/ui/useUiChannel';
import { SlotScope } from '@/themepack/SlotScope';
import { usePack } from '@/themepack/runtime';
import { TitleP3 } from '@/components/title/TitleP3';
import { TitleP4 } from '@/components/title/TitleP4';
import { TitleP5 } from '@/components/title/TitleP5';
import { Tutorial, type GuideCard } from '@/components/title/Tutorial';
import type { TitleEntry, TitleProps } from '@/components/title/types';
import type { MarkName } from '@/ui/marks';
import { useAnyOverlayOpen } from '@/ui/overlayPause';
import { syncOnLogin } from '@/services/sync';
import { copyTable, copyText, latinName, useT } from '@/i18n/core';
import './welcome.css';

const ATTR_IDS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];
const BLANK: AttributeNames = { knowledge: '', guts: '', dexterity: '', kindness: '', charm: '' };

/** 五项属性的起手名字：挑一套，填进下面五格，每格还能再改 */
const PRESETS: Array<{ label: string; names: AttributeNames }> = [
  { label: '学习成长', names: copyTable({ knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' }) },
  { label: '冒险勇士', names: copyTable({ knowledge: '智慧', guts: '勇气', dexterity: '敏捷', kindness: '仁慈', charm: '威望' }) },
  { label: '自己起', names: BLANK },
];
const presetNames = (i: number) => Object.fromEntries(ATTR_IDS.map((id) => [id, copyText(PRESETS[i].names[id])])) as AttributeNames;

const PLACEHOLDERS: Record<AttributeId, string> = copyTable({
  knowledge: '如：知识、智慧、学识…',
  guts: '如：胆量、勇气、意志…',
  dexterity: '如：灵巧、敏捷、技艺…',
  kindness: '如：温柔、仁慈、共情…',
  charm: '如：魅力、威望、气质…',
});

/**
 * 快速上手的七张卡（2026-08-03 按用户口径重排）。
 *   · 「愿望」不单开一张，并进任务里一句带过；
 *   · 爬塔并入「逆影战场」—— 它不是另一个玩法，是战场里往上走的那条线；
 *   · 全文不出现「黑猫」：那是开发期的临时代号，对外一律叫「助手」（内置人格里叫「黑猫」的角色是它的名字，保留）。
 */
const GUIDE: GuideCard[] = copyTable([
  {
    title: '记录', word: 'JOURNAL', mark: 'pen' as MarkName,
    points: [
      '在「行动」页写下你做了什么，用大白话就行',
      '点「分析关键词」自动配点，也可以自己调每项属性（0–5）',
      '忘了记也没关系——一周内的事都能补，选个日期就行',
      '标成「重要事件」的，日历上会用琥珀色圆点亮出来',
      '「统计」页有每周 / 每月的 AI 总结，替你回头看一眼',
    ],
  },
  {
    title: '任务', word: 'TASKS', mark: 'check' as MarkName,
    points: [
      '建任务时绑定属性与点数，完成就自动加点',
      '「每日重复」用来养习惯，「长期目标」记累计次数',
      '大事可以拆成子步，一步步勾掉，收官时有一次结算',
      '还没想清楚的事先写成「愿望」，想动手了再转成任务',
    ],
  },
  {
    title: '成就与技能', word: 'GROWTH', mark: 'trophy' as MarkName,
    points: [
      '成就达成后要你自己去点亮 —— 那一下是留给你的仪式',
      '技能跟属性等级绑定，够级了在「技能」页解锁',
      '解锁之后，对应属性的每次加点都会多拿一点',
      '「统计」页看成长曲线、属性分布和连续天数',
    ],
  },
  {
    title: '同伴', word: 'CONFIDANT', mark: 'cards' as MarkName,
    points: [
      '用 22 张大阿卡纳代表你身边重要的人或关系',
      '记录互动会涨亲密度，等级上去解锁道具与日常加成',
      '每天可以向同伴祈愿（凌晨 4 点重置），互相祈愿双方都多拿',
      '登录后输入对方 UserID 就能缔结 COOP，亲密度与历史双向同步',
    ],
  },
  {
    title: '记账', word: 'LEDGER', mark: 'receipt' as MarkName,
    points: [
      '一句话记一笔，AI 替你认出金额和类目',
      '首页看总余额与本月预算环，还有「今天还可以花多少」',
      '「成长」类的支出会回过来给属性加点 —— 花在自己身上的不算白花',
      '可以给一笔标「值 / 不值」，月底回头看的时候最有用',
    ],
  },
  {
    title: '逆影战场', word: 'BATTLE', mark: 'swords' as MarkName,
    points: [
      '「影时间」降临时（默认周五至周日 20:00），暗影出现',
      '先召唤属于你的 Persona，为五项属性各绑一套技能',
      '出招看局势：伤害、暴击、蓄力、易伤各有各的用处',
      '打赢有大量属性点；拖着不打，暗影会自己回血',
      '想再往深处走，就顺着高塔一层层往上爬，越高奖励越重',
    ],
  },
  {
    title: '助手', word: 'NAVIGATOR', mark: 'compass' as MarkName,
    points: [
      '底部中央的键随时叫出来，说人话就能记账、加任务、写记录',
      '它记得你手头在做的事，会在合适的时候提一句',
      '人格可以换，也可以自己捏一个',
      '聊天原文只存在你的设备上，永远不上传',
    ],
  },
]);

/** 标题画面上能先挑的四个频道；自定义颜色要调色，留到设置里 */
const LOOKS: Array<{ value: ThemeType; label: string; color: string }> = copyTable([
  { value: 'blue', label: '蓝', color: '#2a4bff' }, { value: 'yellow', label: '黄', color: '#ffcf00' }, { value: 'red', label: '红', color: '#d90014' }, { value: 'pink', label: '粉', color: '#f25aa6' },
]);

/** 自定义主题没有频道画面，一张干净的底 */
const TitlePlain = ({ entries, title, latin, lead }: TitleProps) => (
  <div className="wl-plain">
    <header><p>{latin}</p><h1>{title}</h1><small>{lead}</small></header>
    <nav aria-label="开始">
      {entries.map((e, i) => <button key={e.key} type="button" data-menu-key={e.key} onClick={e.onPress} className={i ? 'wl-ghost' : 'bg-primary text-white'}>{e.name}</button>)}
    </nav>
  </div>
);
const TITLES = { p3: TitleP3, p4: TitleP4, p5: TitleP5, neutral: TitlePlain };

const Cover = ({ hush, busy, ...p }: Omit<TitleProps, 'at' | 'live'> & { /** 教学窗开着：标志和菜单先收起来，只留景 */ hush: boolean; /** 盖着抽屉也照常动：正在挑频道，要看的就是它 */ busy: boolean }) => {
  const live = useBoldness(), covered = useAnyOverlayOpen(), Form = TITLES[useUiChannel()], [at, setAt] = useState(0);
  // 手指按下去（或者键盘走到）先选中，松手才进；按住划开就只是换了选中项
  const pick = (el: EventTarget) => { const key = (el as HTMLElement).closest('[data-menu-key]')?.getAttribute('data-menu-key'); if (key) setAt(p.entries.findIndex((e) => e.key === key)); };
  return <main className="wl-cover" data-paused={(covered && !busy) || undefined} data-hush={hush || undefined} onPointerDown={(e) => pick(e.target)} onFocus={(e) => pick(e.target)}><Form {...p} at={at} live={live} /></main>;
};

type Sheet = 'name' | 'attrs' | 'blessing' | 'import' | 'look';
/** 快速上手是自己一扇窗（Tutorial），其余几步都在同一张抽屉里 */
type Step = Sheet | 'guide';
const TITLE: Record<Sheet, string> = copyTable({ name: '你叫什么名字？', attrs: '五项属性', blessing: '馆长的赐福', import: '接着上次的来', look: '换个频道' });
const GHOST: Record<Sheet, string> = copyTable({ name: 'WHO ARE\nYOU?', attrs: 'STATUS', blessing: 'CONTRACT', import: 'LOAD', look: 'CONFIG' });
const BACK: Record<Step, Step | null> = { name: null, attrs: 'name', guide: 'attrs', blessing: 'guide', import: null, look: null };

/** 换一步，正文从旁边滑进来；还没动过（刚打开抽屉）时不播，抽屉自己有入场 */
const Swap = ({ id, dir, children }: { id: string; dir: number; children: ReactNode }) => {
  const live = useBoldness();
  return (
    <AnimatePresence mode="wait" initial={false} custom={dir}>
      <motion.div
        key={id} initial={live ? { opacity: 0, x: dir * 34 } : false} animate={{ opacity: 1, x: 0 }}
        exit={live ? { opacity: 0, x: dir * -22, transition: { duration: 0.09 } } : { opacity: 0, transition: { duration: 0 } }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
};

/** 建了档就整个卸掉：下回「清空数据」再回到这里，一切从头，不会还停在上次那一步 */
export const WelcomeModal = () => (useAppStore((s) => s.user) ? null : <Welcome />);

const Welcome = () => {
  const { createUser, importData, setTheme } = useAppStore(useShallow((s) => ({ createUser: s.createUser, importData: s.importData, setTheme: s.setTheme })));
  const pack = usePack();
  const cloudEnabled = useCloudStore((s) => s.cloudEnabled);
  const t = useT();

  const [step, setStep] = useState<Step | null>(null);
  // 抽屉收下去的时候还要看得见刚才那一步的内容
  const [shown, setShown] = useState<Sheet>('name');
  const [dir, setDir] = useState(1);
  const [name, setName] = useState('');
  const [preset, setPreset] = useState(0);
  const [names, setNames] = useState<AttributeNames>(() => presetNames(0));
  const [card, setCard] = useState(0);
  const [bless, setBless] = useState<AttributeId | null>(null);
  const [backup, setBackup] = useState('');
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  /** 建档 / 导入没成时要看得见原因，不能只是「点了没反应」 */
  const [error, setError] = useState<string | null>(null);
  const [login, setLogin] = useState(false);
  const [look, setLook] = useState<ThemeType>('blue');
  const file = useRef<HTMLInputElement>(null);

  const go = (next: Step | null, d = 1) => { setError(null); setDir(d); setStep(next); if (next && next !== 'guide') setShown(next); };
  const back = () => {
    if (busy) return;
    if (step === 'guide' && card > 0) { turn(card - 1); return; }
    if (step) go(BACK[step], -1);
  };
  const run = async (job: () => Promise<unknown>, failed: string) => {
    if (busy) return;
    setBusy(true); setError(null);
    // 成了的话 user 会落进 store，这个组件整个卸掉，不用收拾
    try { await job(); } catch (e) { setError(e instanceof Error && e.message ? e.message : failed); setBusy(false); }
  };
  const readFile = (f: File) => {
    if (!f.name.endsWith('.json') && f.type !== 'application/json') { setError('请选择 JSON 格式的备份文件'); return; }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => { setBackup(String(reader.result ?? '')); setFileName(f.name); };
    reader.onerror = () => setError('这个文件读不出来，换一份试试');
    reader.readAsText(f, 'utf-8');
  };

  const named = name.trim().length > 0, filled = ATTR_IDS.every((id) => names[id].trim().length > 0);
  const turn = (i: number) => { if (i >= 0 && i < GUIDE.length && i !== card) { setDir(i > card ? 1 : -1); setCard(i); } };

  const VIEW: Record<Sheet, { body: ReactNode; foot: ReactNode }> = {
    name: {
      body: (
        <Field label="称呼" hint="可以是你的名字、代号或任何你喜欢的称呼">
          <input type="text" autoFocus value={name} maxLength={40} enterKeyHint="next" placeholder="输入你的昵称" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && named) go('attrs'); }} className="w-full px-4 py-3" />
        </Field>
      ),
      foot: <SheetActions ok="下一步" onOk={() => go('attrs')} disabled={!named} onCancel={back} cancel="返回" />,
    },
    attrs: {
      body: (
        <div className="space-y-4">
          <Field group label="挑一套名字" hint="每一格都能再改。技能和成就的说明会跟着这些名字走，之后在「设置」里也能改。">
            <Chips cols={3} label="挑一套名字" value={preset} onPick={(i) => { setPreset(i); setNames(presetNames(i)); }} items={PRESETS.map((p, i) => ({ value: i, label: copyText(p.label) }))} />
          </Field>
          <ul className="wl-attrs">
            {ATTR_IDS.map((id, i) => (
              <li key={id}>
                <span aria-hidden className="vf-face"><P5AttrGlyph id={id} size={21} color="currentColor" /></span>
                <input type="text" value={names[id]} maxLength={12} aria-label={`第 ${i + 1} 项属性的名字`} placeholder={copyText(PLACEHOLDERS[id])} onChange={(e) => setNames({ ...names, [id]: e.target.value })} className="w-full px-4 py-2.5" />
              </li>
            ))}
          </ul>
        </div>
      ),
      foot: <SheetActions ok="下一步" onOk={() => { setCard(0); go('guide'); }} disabled={!filled} onCancel={back} cancel="返回" />,
    },
    blessing: {
      body: (
        <div className="space-y-5">
          <div>
            <TalkBox side="them" name={copyText('馆长')} fresh><>你好，{name.trim()}。既然你踏入了靛蓝色房间，说明你并非等闲之辈。</></TalkBox>
            <TalkBox side="them" last fresh>作为初次来访的礼遇，馆长将为你的专长赐予一项永久祝福。</TalkBox>
          </div>
          <Field group label="你最擅长的领域" hint={bless ? <>以后每次给「{names[bless]}」加点，都多拿 1 点。</> : '选中的那项，以后每次加点都多拿 1 点。'}>
            <Chips cols={5} big label="你最擅长的领域" className="wl-bless" value={bless ?? ''} onPick={(id) => setBless(id as AttributeId)} items={ATTR_IDS.map((id) => ({ value: id, label: <><P5AttrGlyph id={id} size={24} color="currentColor" /><b>{names[id]}</b></> }))} />
          </Field>
          <FormError>{error && <><b>建档没能完成：</b><span className="break-all">{error}</span></>}</FormError>
        </div>
      ),
      foot: <SheetActions ok={busy ? '正在建档…' : error ? '再试一次' : '接受赐福'} onOk={() => void run(() => createUser(name.trim(), names, bless ?? undefined), copyText('建档失败，请重试'))} disabled={!bless} busy={busy} onCancel={back} cancel="返回" />,
    },
    import: {
      body: (
        <div className="space-y-5">
          {cloudEnabled && (
            <Field group label="从云端" hint="邮箱验证码登录，自动拉取你的所有数据。">
              <button type="button" onClick={() => setLogin(true)} className="w-full rounded-xl bg-primary py-3 font-bold text-white">登录云端同步</button>
            </Field>
          )}
          <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) readFile(f); }}>
            <Field label="从本地备份" hint="导入会覆盖当前所有数据。">
              <textarea rows={4} value={backup} placeholder={'粘贴备份 JSON 文本\n（以 {"user":... 开头）'} onChange={(e) => { setBackup(e.target.value); setFileName(''); setError(null); }} className="w-full px-4 py-3 text-[13px]" />
            </Field>
            <input ref={file} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); e.target.value = ''; }} />
            <AltButton className="mt-3 w-full" onClick={() => file.current?.click()}>{fileName ? '换一份文件' : '选择备份文件'}</AltButton>
            <FormNote>{fileName && <>已读入 {fileName}</>}</FormNote>
          </div>
          <FormError>{error}</FormError>
        </div>
      ),
      foot: <SheetActions ok={busy ? '正在导入…' : '确认导入'} onOk={() => void run(() => importData(backup), copyText('导入失败，请检查备份文件格式'))} disabled={!backup.trim()} busy={busy} onCancel={back} cancel="返回" />,
    },
    look: {
      body: (
        <Field group label="主题色" hint="标题画面就跟着换了，挑个顺眼的开始。建档之后在「设置」里还能再换，也能自己调颜色。">
          <Chips cols={4} big label="主题色" className="wl-look" value={pack ? '' : look} onPick={(v) => { setLook(v as ThemeType); triggerThemeSwitchFeedback(v as ThemeType); void setTheme(v as ThemeType); }} items={LOOKS.map((x) => ({ value: x.value, label: <><i aria-hidden style={{ background: x.color }} /><b>{copyText(x.label)}</b></> }))} />
        </Field>
      ),
      foot: <SheetActions ok="就用这个" onOk={back} />,
    },
  };
  const view = VIEW[shown];
  const entries: TitleEntry[] = [
    { key: 'new', word: t('welcome.new.word'), name: t('welcome.new.name'), note: t('welcome.new.note'), onPress: () => go('name') },
    { key: 'load', word: t('welcome.load.word'), name: t('welcome.load.name'), note: t('welcome.load.note'), onPress: () => go('import') },
    { key: 'look', word: t('welcome.look.word'), name: t('welcome.look.name'), note: t('welcome.look.note'), onPress: () => go('look') },
  ];

  return (
    <>
      <SlotScope slot="menu"><Cover hush={step === 'guide'} busy={step === 'look'} entries={entries} title={copyText('靛蓝色房间')} latin={latinName()} lead={t('welcome.lead')} /></SlotScope>
      <Tutorial open={step === 'guide'} cards={GUIDE} at={card} dir={dir} onTurn={turn} onSkip={() => go('blessing')} onDone={() => go('blessing')} onBack={back} />
      <SheetModal isOpen={step !== null && step !== 'guide'} onClose={back} title={copyText(TITLE[shown])} closable={false} closeOnBackdrop={false} busy={busy} seeThrough={shown === 'look'} footer={view.foot} ghost={copyText(GHOST[shown])}>
        <Swap id={shown} dir={dir}>{view.body}</Swap>
      </SheetModal>
      <LoginModal
        isOpen={login} onClose={() => setLogin(false)} origin="welcome"
        onSuccess={async () => {
          try { if (await syncOnLogin() === 'conflict') useCloudStore.getState().setConflictPending(true); } catch { /* sync 自己记了 lastError */ }
        }}
      />
    </>
  );
};
