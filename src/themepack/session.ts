/**
 * 「现在用的是哪一份包」——存在 localStorage，只属于这台设备。
 *
 * 首帧就要有颜色：index.html 里有一段内联脚本，在画第一笔之前把这里存的 css 贴上（键名和字段两处一致，改一处要改两处）。
 * trial 不为空 = 刚换上、还没点「保留」。这时 App 被关掉或崩了，下次开机自动退回 prev。
 * half = 长相、用法各开没开；没写就是都开着。关了长相的，css 存空的，首帧就不贴。
 */
export const SESSION_KEY = 'velvet:themePack.v1';
export const STYLE_ID = 'vt-pack-style';

export interface PackHalves { look: boolean; use: boolean }
export interface PackSession { v: 1; id: string; css: string; trial: { prev: string | null } | null; half?: PackHalves }

export const readSession = (): PackSession | null => {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    return s && s.v === 1 && typeof s.id === 'string' && typeof s.css === 'string' ? s as PackSession : null;
  } catch { return null; }
};
export const writeSession = (s: PackSession | null): void => {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch { /* 隐私模式 / 存满：这次照样生效，下次开机回到原来的皮肤 */ }
};
