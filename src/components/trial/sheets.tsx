/**
 * 试炼的几张小面板（第 38 批 v）：收工、随手记、往短了改、怎么算。
 */
import { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '@/store';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkPop } from '@/components/ledger/ui/Pop';
import { LkBtn, LkField, LkSwitchRow } from '@/components/ledger/ui/parts';
import { showLkToast } from '@/components/ledger/ui/toast';
import {
  TRIAL_ATTR_MAX, TRIAL_DAILY_POINT_CAP, TRIAL_FINE_DAILY_MAX, TRIAL_FINE_GRACE_SEC, TRIAL_MIN_RECORD_MIN, TRIAL_PAUSE_MAX_MIN, TRIAL_PRESETS, TRIAL_RUN_POINT_CAP, TRIAL_STOPWATCH_CAP_MIN, TRIAL_STOPWATCH_PASS_MIN, TRIAL_UNIT_MIN,
  amendedTrial, elapsedSec, fmtClock, fmtMinutes, remainingSec, trialAttrsOf, trialDayKey, trialDayTotals, trialOf, trialPointsOf, type TrialRun,
} from '@/utils/trial';
import { finishTrial, shortenTrial, type TrialResult } from '@/utils/trialRun';
import { TRIAL_NOTE_MAX, addTrialNote, dropTrialNote, restoreTrialNote, useTrialNotes } from '@/utils/trialNotes';
import { Ruler } from './Ruler';
import { useFineBlock, type Names } from './shared';

// ── 收工 ─────────────────────────────────────────────────────────────

export function EndPop({ open, run, now, names, onClose }: { open: boolean; run: TrialRun | null; now: number; names: Names; onClose: () => void }) {
  const live = !!run && run.phase === 'focus';
  const sec = live ? elapsedSec(run, now) : 0;
  const min = Math.floor(sec / 60);
  const short = sec < TRIAL_MIN_RECORD_MIN * 60;
  const sw = live && run.mode === 'stopwatch';
  const passed = sw && sec >= TRIAL_STOPWATCH_PASS_MIN * 60;
  const later = live && run.series ? run.series.total - run.series.index : 0;
  // 没走满扣 1 点：会扣的写在字里也写在按钮上；不扣的说清楚为什么
  const block = useFineBlock(run?.attribute ?? 'knowledge', trialDayKey(run?.startedAt ?? now));
  const name = run ? names[run.attribute] : '';
  const staked = live && !!run.fine && remainingSec(run, now) > 0;
  const free = !staked ? '' : sec < TRIAL_FINE_GRACE_SEC ? '还没满 1 分钟，不扣点。'
    : block ? `${{ zero: `${name}已经是 0`, max: `今天已经扣过 ${TRIAL_FINE_DAILY_MAX} 点`, tide: `逆流今天扣过${name}` }[block]}，这次不扣。` : '';
  const fining = staked && !free;
  const end = (discard?: boolean) => { onClose(); void finishTrial(discard ? { discard: true } : {}); };
  return (
    <LkPop open={open && live} onClose={onClose} title="收工" testId="trial-end-pop">
      <div className="tr-pop">
        <p className="tr-lead">
          {short
            ? <>才 {fmtClock(sec)}。不满 {TRIAL_MIN_RECORD_MIN} 分钟的一场不留记录。</>
            : passed
              ? <>已经专注 <b>{fmtMinutes(min)}</b>，算通过。</>
              : <>已经专注 <b>{fmtMinutes(min)}</b>，{sw ? `满 ${TRIAL_STOPWATCH_PASS_MIN} 分钟才算通过` : `离约定还差 ${live ? fmtClock(remainingSec(run, now)) : ''}`}。现在收工，时间照样记下，只是不算通过。</>}
          {later > 0 && <>后面还有 {later} 场，也一起收了。</>}
          {fining ? <b className="bad" data-testid="trial-end-fine">没走满，扣 1 点{name}。</b> : free}
        </p>
        {passed ? (
          <><LkBtn tone="pri" onClick={() => end()} data-testid="trial-end-ok">收工，记下 {min} 分钟</LkBtn><LkBtn onClick={onClose}>接着试炼</LkBtn></>
        ) : (
          <><LkBtn tone="pri" onClick={onClose}>接着试炼</LkBtn><LkBtn onClick={() => end()} data-testid="trial-end-ok">{short ? (fining ? '收工，扣 1 点' : '收工，不留记录') : `收工，记下 ${min} 分钟${fining ? '，扣 1 点' : ''}`}</LkBtn></>
        )}
        {!short && <button type="button" className="lk-link dng" onClick={() => end(true)} data-testid="trial-end-discard">收工，但这一场不留记录{fining && '（照样扣）'}</button>}
      </div>
    </LkPop>
  );
}

// ── 随手记 ───────────────────────────────────────────────────────────

export function NotesPop({ open, onClose }: { open: boolean; onClose: () => void }) {
  const notes = useTrialNotes((s) => s.notes);
  const [text, setText] = useState('');
  useEffect(() => { if (!open) setText(''); }, [open]);
  const add = () => { if (addTrialNote(text)) setText(''); };
  return (
    <LkPop open={open} onClose={onClose} title="随手记" testId="trial-notes">
      <div className="tr-pop">
        <p className="lk-fine">想起别的事？记一句，先接着做手上的。收工的时候会列出来，点一下变成任务。</p>
        <form onSubmit={(e) => { e.preventDefault(); add(); }}>
          <LkField autoFocus aria-label="记一句" placeholder="记一句" value={text} maxLength={TRIAL_NOTE_MAX} enterKeyHint="done" onChange={(e) => setText(e.target.value)}
            suf={<LkBtn type="submit" tone="pri" size="xs" disabled={!text.trim()} data-testid="trial-note-add">记下</LkBtn>} />
        </form>
        {notes.length > 0 && (
          <div>
            {[...notes].reverse().map((n) => (
              <div key={n.id} className="tr-note">
                <LkIcon name="note" size={17} /><span className="t">{n.text}</span>
                <button type="button" aria-label={`删掉「${n.text}」`} onClick={() => { dropTrialNote(n.id); showLkToast({ text: '删掉了', icon: 'trash', action: { label: '撤销', run: () => restoreTrialNote(n) } }); }}><LkIcon name="x" size={18} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    </LkPop>
  );
}

// ── 往短了改 ─────────────────────────────────────────────────────────

/** 指针靠右：能选的都比现在短，全在左边 */
const PTR_RIGHT = 236;

export function ShortenPop({ open, result, names, onClose }: { open: boolean; result: TrialResult | null; names: Names; onClose: () => void }) {
  const activities = useAppStore((s) => s.activities);
  const was = result?.minutes ?? 0;
  // 尺子：10、15……一直到原来的分钟数
  const values = useMemo(() => {
    const out: number[] = [];
    for (let m = TRIAL_MIN_RECORD_MIN; m < was; m += 5) out.push(m);
    if (was) out.push(was);
    return out;
  }, [was]);
  const quick = TRIAL_PRESETS.filter((m) => m < was && values.includes(m));
  const [min, setMin] = useState(was);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setMin(was); }, [open, was]);
  const row = result?.activityId ? activities.find((a) => a.id === result.activityId) : undefined;
  const t = row ? trialOf(row) : null;
  const attrs = row ? trialAttrsOf(row) : [];
  const next = t && row ? amendedTrial(t, min, trialDayTotals(activities, trialDayKey(row.date)), attrs) : null;
  const had = t ? trialPointsOf(t, attrs) : {};
  const back = next ? attrs.map((k) => ({ k, n: (had[k] ?? 0) - (next.points[k] ?? 0) })).filter((x) => x.n > 0) : [];
  const save = async () => {
    if (busy || min >= was) return;
    setBusy(true);
    try {
      const ok = await shortenTrial(min);
      showLkToast(ok ? { text: `改成 ${fmtMinutes(min)}了` } : { text: '没改成，再试一次', icon: 'alert' });
      if (ok) onClose();
    } finally { setBusy(false); }
  };
  return (
    <LkPop open={open && !!t} onClose={onClose} title="实际专注了多久" testId="trial-shorten-pop"
      foot={<LkBtn tone="pri" disabled={min >= was || busy} onClick={() => void save()} data-testid="trial-shorten-ok">{min >= was ? '先拨到短一点的时间' : `改成 ${fmtMinutes(min)}`}</LkBtn>}>
      <div className="tr-pop">
        <div className="tr-dur">
          <div className="tr-big"><span className="n">{min}</span><b>分钟</b></div>
          {quick.length > 0 && (
            <div className="tr-durside">
              <div className="tr-quick" role="group" aria-label="常用时长">
                {quick.map((m) => <button key={m} type="button" aria-pressed={min === m} aria-label={`${m} 分钟`} onClick={() => setMin(m)}><span>{m}</span></button>)}
              </div>
            </div>
          )}
        </div>
        {values.length > 1 && <Ruler key={`${open}-${was}`} values={values} value={min} onChange={setMin} label="实际专注了多久" ptr={PTR_RIGHT} big={(v) => v % 15 === 0 || v === was} />}
        <p className="lk-fine">
          只能往短了改。
          {min < was && (back.length ? `会退掉${back.map((x) => ` ${names[x.k]} ${x.n} 点`).join('、')}。` : '点数不变。')}
          {t?.passed && next && !next.passed && '这一场就不算通过了。'}
        </p>
      </div>
    </LkPop>
  );
}

// ── 怎么算 ───────────────────────────────────────────────────────────

export function RulesPop({ open, onClose, nativeSide }: { open: boolean; onClose: () => void; nativeSide: boolean }) {
  const fine = useAppStore((s) => s.settings.trialFineEnabled === true);
  const updateSettings = useAppStore((s) => s.updateSettings);
  return (
    <LkPop open={open} onClose={onClose} title="试炼怎么算" testId="trial-rules">
      <ul className="tr-rules">
        <li><b>通过</b>：走满约定的时间就算。正计时满 {TRIAL_STOPWATCH_PASS_MIN} 分钟算，最长 {fmtMinutes(TRIAL_STOPWATCH_CAP_MIN)}，到时候替你收工。</li>
        <li><b>提前收工</b>：够 {TRIAL_MIN_RECORD_MIN} 分钟照样记下时间，只是不算通过；不够就不留记录。</li>
        <li><b>点数</b>：一天里累计每满 {TRIAL_UNIT_MIN} 分钟，选的每一项各 +1，零头当天攒着。最多选 {TRIAL_ATTR_MAX} 项，一场所有点数加起来最多 +{TRIAL_RUN_POINT_CAP}，分不匀的时候先给先选的。一天最多 {TRIAL_DAILY_POINT_CAP} 点；满了以后时间照记、照样算通过。</li>
        <li><b>逆流</b>：连着几天没长的那一项正在往下掉。对着它通过一场，额外 +1，这次逆流也就顶回去了；每项每天一次。试炼中的时候，逆流先等着，不弹窗也不扣点。</li>
        <li><b>没走满扣 1 点</b>：平时没有这一条，自己打开才算，开关在最下面。只管倒计时：没走满就收工，从先选的那一项扣 1 点，不管这一场留不留记录。头 1 分钟反悔不扣；一天最多扣 {TRIAL_FINE_DAILY_MAX} 点，扣到 0 为止；逆流当天扣过的那一项不再扣。走满了也不多给点。</li>
        <li><b>暂停</b>：停满 {TRIAL_PAUSE_MAX_MIN} 分钟，就按停之前的时间收工。</li>
        <li><b>连续试炼</b>：一场接一场，中间歇 5 分钟，每满 4 场歇 15 分钟。随时可以提前开、换一件、或者不接了。</li>
        <li><b>离开</b>：切去别的 App、锁屏，钟都照走。{nativeSide ? '离开过几次、共多久，结果里会写；开了「严格」，离开超过 30 秒当场收工（锁屏不算）。' : ''}</li>
        <li><b>音律</b>：白噪音，或者你自己导入过的歌，只在试炼中响。首页的背景音乐这时候让位，歇着再回来。</li>
        <li><b>战场</b>：每通过一场，那晚的备战抽取多看 1 张牌，最多多 2 张。</li>
        <li>每一场就是一条普通的记录：连续天数、委托板、SP 都照常算它。</li>
      </ul>
      <div className="tr-stake"><LkSwitchRow checked={fine} onChange={(v) => void updateSettings({ trialFineEnabled: v })} label="没走满扣 1 点" sub={fine ? '开着：从下一场起算' : '关着'} /></div>
    </LkPop>
  );
}
