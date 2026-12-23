import { useState } from 'react';
import type { ReactNode } from 'react';
import { useAppStore } from '@/store';
import { BufferedTextInput } from '@/components/ui/BufferedTextInput';
import { Btn, LinkValue, Note, Pick, PickGrid, Row, Say, inputClass } from '@/pages/settings/kit';
import { copyTable, copyText } from '@/i18n/core';
import {
  OPEN_METEO_SITE, QWEATHER_CONSOLE, QWEATHER_SITE,
  fetchWeatherNow, normalizeQWeatherHost, qweatherHostHint, qweatherHostIssue, qweatherKeyHint, qweatherKeyIssue,
  searchCity, weatherBlockedError, weatherMissing, weatherReady, type WeatherCity,
} from '@/utils/weather';

/**
 * 设置 → 天气。隐私口径写在界面上：Key 与城市不上云，只随本地备份走
 * （services/sync.ts 的 push 剔除段 + pull 回填段，与背景图同一组）。
 * 和风按现行文档走：API Host 必填（公共域名已停服）、三步拿 KEY、粘贴识别（Host 贴进 KEY 栏、开发者 ID 当 KEY…）、按类说清楚的报错、来源标注。
 */
const MISSING = copyTable({ key: 'API KEY', host: 'API Host', city: '城市' } as const);
const Out = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer" className="cg-link">{children}</a>;

export function WeatherSettings() {
  const settings = useAppStore((s) => s.settings), updateSettings = useAppStore((s) => s.updateSettings);
  const provider = settings.weatherProvider ?? 'qweather', wind = provider === 'qweather', city = settings.weatherCity;
  const [q, setQ] = useState(''), [hits, setHits] = useState<WeatherCity[] | null>(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // 引导默认收起（展开占地太多，用户口径），点标题才打开
  const [guide, setGuide] = useState(false);

  const cfg = { provider, apiKey: settings.weatherApiKey, host: settings.weatherApiHost, city };
  const keyIssue = qweatherKeyIssue(settings.weatherApiKey), hostIssue = qweatherHostIssue(settings.weatherApiHost);
  const missing = weatherMissing(cfg), ready = weatherReady(cfg), blocked = ready ? weatherBlockedError(cfg) : null;
  const locked = wind && (missing.includes('key') || missing.includes('host'));
  const swap = (id: 'qweather' | 'openmeteo') => { updateSettings({ weatherProvider: id }); setMsg(null); setHits(null); };

  const run = async (job: () => Promise<void>, fallback: string) => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try { await job(); } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : fallback }); } finally { setBusy(false); }
  };
  const search = () => q.trim() && void run(async () => {
    setHits(null);
    const list = await searchCity(q.trim(), cfg);
    setHits(list);
    if (!list.length) setMsg({ ok: false, text: copyText('没找到这个地名，换个写法试试（区县名通常比街道名好用）') });
  }, copyText('检索失败'));
  const test = () => void run(async () => {
    const w = await fetchWeatherNow(cfg, { force: true });
    setMsg({ ok: true, text: `${city?.name}　${w.text} ${w.temp}°C　体感 ${w.feelsLike}°C` });
  }, copyText('取数失败'));

  return (
    <>
      <Row id="weather" attrs={{ 'data-testid': 'weather-settings' }}>
        <div className="cg-stack">
          <Say>配好之后，首页的<b>月相</b>点一下就能切成天气，切换会被记住。<b>Key 与城市只存本机</b>——不随云同步上传，但会进本地备份文件。</Say>
          <PickGrid label="天气服务商">
            <Pick on={wind} onPick={() => swap('qweather')} label="和风天气" sub="需 KEY · 国内节点 · 区县级" />
            <Pick on={!wind} onPick={() => swap('openmeteo')} label="Open-Meteo" sub="免 Key · 服务器在欧美" />
          </PickGrid>
        </div>
      </Row>

      {wind && (
        <>
          {/* 用户最常卡住的地方：Host 在「设置」里、KEY 在「项目」里，凭据要选 API KEY */}
          <Row attrs={{ 'data-testid': 'weather-guide' }} open={guide} onClick={() => setGuide(!guide)} label="怎么拿到 KEY 和 Host" control={<LinkValue>三步</LinkValue>}>
            <div className="cg-stack">
              <Say>① 打开 <Out href={QWEATHER_CONSOLE}>和风天气控制台 ↗</Out>，注册登录后进「项目管理」→「创建项目」，名字随便填。</Say>
              <Say>② 进入这个项目，点「添加凭据」，身份认证方式选 <b>API KEY</b>（不要选 JSON Web Token），保存后复制那一长串 KEY。</Say>
              <Say>③ 回到控制台左侧「设置」，复制 <b>API Host</b>（形如 abc123xyz.re.qweatherapi.com），填到下面。</Say>
              <Say>每月 5 万次以内免费，超出部分按量计费；本 App 每 10 分钟最多取一次，一般用不完。不要给这条凭据设「应用限制」，否则 App 的请求会被拒。</Say>
            </div>
          </Row>
          <Row label="API KEY">
            <div className="cg-stack">
              <BufferedTextInput value={settings.weatherApiKey ?? ''} onCommit={(v) => updateSettings({ weatherApiKey: v.replace(/[\u200b-\u200d\ufeff]/g, '').trim() || undefined })} placeholder="控制台 → 项目管理 → 凭据里的 API KEY" className={inputClass()} aria-label="和风天气 API KEY" />
              {keyIssue && keyIssue !== 'missing' && <Note tone="warn" testId="weather-key-hint">{qweatherKeyHint(keyIssue)}</Note>}
            </div>
          </Row>
          <Row label="API Host" desc="必填">
            <div className="cg-stack">
              <BufferedTextInput value={settings.weatherApiHost ?? ''} onCommit={(v) => updateSettings({ weatherApiHost: normalizeQWeatherHost(v) || undefined })} placeholder="如 abc123xyz.re.qweatherapi.com" type="url" inputMode="url" className={inputClass()} aria-label="和风天气 API Host" />
              {hostIssue && (hostIssue !== 'missing' || settings.weatherApiKey?.trim()) && <Note tone="warn" testId="weather-host-hint">{qweatherHostHint(hostIssue)}</Note>}
              <Say>不想注册？<button type="button" className="cg-link" onClick={() => swap('openmeteo')}>先用 Open-Meteo</button>，免 Key，但服务器在欧美，国内偶尔连不上。</Say>
            </div>
          </Row>
        </>
      )}

      {city && <Row free label="现在的城市" control={<><LinkValue go={false}>{city.name}</LinkValue><Btn small tone="soft" onClick={() => updateSettings({ weatherCity: undefined })}>清除</Btn></>} />}
      <Row label={city ? '换一个城市' : '城市'}>
        <div className="cg-stack">
          <div className="cg-ask">
            <BufferedTextInput value={q} onCommit={setQ} debounceMs={200} placeholder="搜城市 / 区县，如「杭州」「朝阳」" className={inputClass()} aria-label="搜索城市" />
            <Btn disabled={busy || locked} onClick={search}>{busy ? '…' : '搜索'}</Btn>
          </div>
          {locked && <Say>先填好 API KEY 和 API Host，才能用和风搜城市。</Say>}
          {hits && hits.length > 0 && (
            <PickGrid cols={1} label="搜到的城市">
              {hits.map((c, i) => <Pick key={`${c.id ?? ''}${c.lat}${c.lon}${i}`} on={false} label={c.name} sub={`${c.lat.toFixed(2)}, ${c.lon.toFixed(2)}`} onPick={() => { updateSettings({ weatherCity: c }); setHits(null); setMsg(null); }} />)}
            </PickGrid>
          )}
          {missing.length > 0 && <Note testId="weather-missing">还差：{missing.map((m) => copyText(MISSING[m])).join('、')}</Note>}
          <Btn tone="soft" disabled={busy || !ready} onClick={test}>{ready ? '测试取数' : '填齐上面几项再测试'}</Btn>
          {/* 配置类错误之后不会再自动重试，改好后点一次「测试取数」 */}
          {!msg && blocked && <Note tone="warn" testId="weather-blocked"><span className="whitespace-pre-wrap">上次取数没成功：{blocked.message}{blocked.config ? '\n改好后点一次「测试取数」，首页才会重新取。' : ''}</span></Note>}
          {msg && <Note tone={msg.ok ? 'info' : 'warn'} testId="weather-msg"><span className="whitespace-pre-wrap">{msg.text}</span></Note>}
          {/* 和风「注明来源」与 Open-Meteo 的 CC BY 4.0 都要求显示名字 + 链接 */}
          <Say testId="weather-attribution-settings">{wind ? <>天气服务由 <Out href={QWEATHER_SITE}>和风天气</Out> 驱动</> : <>天气数据来自 <Out href={OPEN_METEO_SITE}>Open-Meteo</Out>（CC BY 4.0）</>}</Say>
        </div>
      </Row>
    </>
  );
}
