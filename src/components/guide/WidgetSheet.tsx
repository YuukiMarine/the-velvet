/**
 * 设置 → 桌面小组件（第 48 批 c）：七块长什么样、怎么放到桌面、天气要不要自己取。
 *
 * 安卓 8 起、桌面也支持的，点一下系统就来问放不放；iPhone 不让 App 自己放，写清楚怎么加；网页版放不了，也直说。
 * 样子：安卓当场按你现在的数据和主题画（VelvetWidget.look），别处用打包好的样图（public/widgets/<主题>-<哪块>.webp）。
 */
import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { SheetModal } from '@/components/SheetModal';
import { Toggle } from '@/components/Toggle';
import { copyText } from '@/i18n/core';
import { useAppStore } from '@/store';
import { AltButton } from '@/ui/dialog/parts';
import { openSettingsAt } from '@/pages/settings/nav';
import { OPEN_METEO_SITE, QWEATHER_SITE, attributionLabel, weatherConfigOf, weatherReady, widgetSkyError } from '@/utils/weather';
import { pinWidget, widgetDesk, widgetLook, widgetSkyState, widgetSupported, type WidgetName, type WidgetSkyState } from '@/utils/nativeWidget';
import { startCoach } from '@/utils/guide';
import { noteWidgetsPlaced } from '@/utils/starter';
import { syncWidgetSky } from '@/utils/widgetSky';
import { pushWidgetSnapshotNow } from '@/utils/widgetSnapshot';
import type { GuideSheetProps } from './GuideHost';
import './guide.css';

interface Face { id: WidgetName; name: string; what: string; /** 样图多宽多高（dp） */ w: number; h: number; /** 天气、时段会画在上面 */ sky?: boolean }
// @copy
const IOS_DATE: Partial<Face> = { what: '首页右上角那块，原样搬过来', w: 338, h: 158 };
// @copy
const FACES: Face[] = [
  { id: 'moment', name: '此刻', what: '时间、日期、天气或月相，能拉成三种大小', w: 340, h: 160, sky: true },
  { id: 'date', name: '日期牌', what: '首页右上角那块，安卓上是透明底，直接贴在壁纸上', w: 300, h: 150, sky: true },
  { id: 'agenda', name: '清单', what: '点左边的框直接勾，会显示任务标题', w: 340, h: 160 },
  { id: 'calendar', name: '月历', what: '点哪天看哪天，拉高就是整张', w: 340, h: 160 },
  { id: 'daily', name: '今日', what: '今天的塔罗、任务、近四周的记录', w: 340, h: 160 },
  { id: 'journey', name: '征途', what: '连续几天、月相、宣告卡还剩几天', w: 340, h: 160 },
  { id: 'tarot', name: '牌与月', what: '今天的牌和月相，小小一块', w: 160, h: 160 },
];
type Desk = Awaited<ReturnType<typeof widgetDesk>>;

/** 一块的样子：先放样图，安卓画好了换成真的 */
const Look = ({ face, skin, live, ios }: { face: Face; skin: string; live: boolean; ios: boolean }) => {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!live) return;
    let on = true;
    void widgetLook(face.id, face.w, face.h).then((v) => { if (on && v) setSrc(v); });
    return () => { on = false; };
  }, [face, live, skin]);
  return (
    <span className="gw-pic" data-bare={(face.id === 'date' && !ios) || undefined} style={{ aspectRatio: `${face.w} / ${face.h}`, maxWidth: face.w === face.h ? '52%' : undefined }}>
      <img src={src ?? `${import.meta.env.BASE_URL}widgets/${skin}-${face.id}${face.id === 'date' && ios ? '-ios' : ''}.webp`} alt="" loading="lazy" decoding="async" />
    </span>
  );
};

const clockOf = (ms: number): string => { const d = new Date(ms), day = d.toDateString() === new Date().toDateString() ? '' : `${d.getMonth() + 1}/${d.getDate()} `; return `${day}${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** 「每小时取一次天气」：开关、上次取得怎么样 */
const SkyRow = ({ desk, onLeave }: { desk: Desk; onLeave: () => void }) => {
  const settings = useAppStore((s) => s.settings), update = useAppStore((s) => s.updateSettings);
  const cfg = weatherConfigOf(settings), ready = weatherReady(cfg), on = !!settings.weatherWidget, provider = settings.weatherProvider ?? 'qweather';
  const [state, setState] = useState<WidgetSkyState | null>(null);
  const look = useCallback(() => { void widgetSkyState().then(setState); }, []);
  // 开着的时候隔几秒看一眼：刚打开的那一次，取到了当场就写出来
  useEffect(() => { look(); if (!on) return; const t = window.setInterval(look, 4000); return () => window.clearInterval(t); }, [on, look]);
  const placed = !!((desk?.on.moment ?? 0) + (desk?.on.date ?? 0));
  const flip = async (v: boolean) => { await update({ weatherWidget: v }); await pushWidgetSnapshotNow(); look(); };
  const fail = state?.fail && (!state.own || state.fail.at > state.own.at) ? state.fail : null;
  const say = !ready ? '还没配天气，配好才取得到'
    : !on ? '不打开 App 也会换成新的。KEY 和城市只存在这台手机上'
      : fail ? widgetSkyError(cfg, fail).message
        : state?.own ? `${clockOf(state.own.at)} 取到：${state.own.text} ${state.own.temp}°`
          : placed ? '正在去取，取到了桌面上会自己换' : '把「此刻」或「日期牌」放到桌面就开始取';
  return (
    <div className="gw-sky" data-setting-row="weatherWidget">
      <div className="gw-line">
        <span><b>每小时取一次天气</b><small data-warn={(on && !!fail) || undefined}>{say}</small></span>
        {ready ? <Toggle checked={on} onChange={(v) => { void flip(v); }} aria-label="每小时取一次天气" /> : <AltButton className="gw-key" onClick={() => { onLeave(); startCoach({ id: 'sky-setup', steps: [{ go: () => openSettingsAt('display'), at: '[data-setting-row="weather"]', text: copyText('在这里配天气'), note: copyText('配好再回来打开「每小时取一次」') }] }); }}>去配天气</AltButton>}
      </div>
      {on && fail?.stop && <AltButton className="gw-key" onClick={() => { void syncWidgetSky({ again: true }).then(look); }}>改好了，再试一次</AltButton>}
      {/* 两家都要求注明来源 */}
      {ready && <small className="gw-from">天气来自 <a href={provider === 'openmeteo' ? OPEN_METEO_SITE : QWEATHER_SITE} target="_blank" rel="noopener noreferrer">{attributionLabel(provider)}</a></small>}
    </div>
  );
};

// @copy
const HOW = {
  ios: ['在桌面空白处按住，直到图标开始晃', '点左上角「编辑」，再点「添加小组件」', '搜「靛蓝色房间」，挑一块，点「添加小组件」'],
  android: ['在桌面空白处按住', '点「小组件」，往下找「靛蓝色房间」', '按住想要的那块，拖到桌面上'],
};

export default function WidgetSheet({ isOpen, onClose }: GuideSheetProps) {
  const skin = useAppStore((s) => s.user?.theme ?? 'blue'), native = widgetSupported(), ios = Capacitor.getPlatform() === 'ios';
  const [desk, setDesk] = useState<Desk>(null), [asked, setAsked] = useState<WidgetName | null>(null);
  const check = useCallback(() => { void widgetDesk().then((d) => { setDesk(d); noteWidgetsPlaced(d?.on); }); }, []);
  useEffect(() => {
    if (!isOpen || !native) return;
    void pushWidgetSnapshotNow();
    check();
    // 系统那张确认点完、从桌面回来：再问一遍摆上了没有
    const back = () => { if (document.visibilityState === 'visible') { check(); window.setTimeout(check, 1200); } };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, [isOpen, native, check]);
  const pin = async (id: WidgetName) => { setAsked((await pinWidget(id)) ? id : null); window.setTimeout(check, 1500); window.setTimeout(check, 4500); };
  const steps = native && !desk?.pin ? HOW[ios ? 'ios' : 'android'] : null;
  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title="桌面小组件" ghost="WIDGET">
      <div className="gw">
        {!native && <p className="gw-tip">小组件要装手机版才有，安卓和 iPhone 都行。网页版只能看看样子。</p>}
        {steps && <ol className="gw-how">{steps.map((s, i) => <li key={s}><b aria-hidden>{i + 1}</b><span>{s}</span></li>)}</ol>}
        {FACES.map((x, i) => {
          // iPhone 的小组件一定有圆角和底：「日期牌」垫着首页的背景，不是透明的
          const f = ios && x.id === 'date' ? { ...x, ...IOS_DATE } : x;
          const n = desk?.on[f.id] ?? 0;
          return (
            <section key={f.id} className="gw-one" data-widget={f.id}>
              <Look face={f} skin={skin} live={native && !ios} ios={ios} />
              <div className="gw-line">
                <span><b>{f.name}{n > 0 && <em>已放上</em>}</b><small>{f.what}</small></span>
                {desk?.pin && <AltButton className="gw-key" data-testid={`pin-${f.id}`} onClick={() => { void pin(f.id); }}>{n > 0 ? '再放一块' : '放到桌面'}</AltButton>}
              </div>
              {asked === f.id && !n && <p className="gw-tip">系统会弹一张确认。没弹出来的话，在桌面空白处按住，从「小组件」里拖。</p>}
              {/* 天气只画在前两块上：开关跟着它们 */}
              {native && i === 1 && <SkyRow desk={desk} onLeave={onClose} />}
            </section>
          );
        })}
      </div>
    </SheetModal>
  );
}
