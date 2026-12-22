/** 主题包的小样：按包的颜色和形制画一张巴掌大的界面，不用真的换上去就能看个大概 */
import type { PackColors, ThemePack } from '@/themepack/contract';
import { darkSetOf, ownForm, resolveRoles } from '@/themepack/css';
import { formTurn, recolorValue } from '@/themepack/recolor';
import type { Form } from '@/themepack/recolor';

/** 三套形制各取四个代表色，按包的颜色转过去 */
const SAMPLE: Record<Form, { stage: string; surface: string; ink: string; accent: string; second: string }> = {
  p3: { stage: '#0f7fe8', surface: '#ffffff', ink: '#0a1230', accent: '#1442ff', second: '#13dcf5' },
  p4: { stage: '#ffd900', surface: '#fffdf0', ink: '#22070f', accent: '#f9a11b', second: '#ff9d00' },
  p5: { stage: '#050505', surface: '#f0e9df', ink: '#050505', accent: '#c00008', second: '#f0e9df' },
};

/** 粉和蓝是同一套形制，没写颜色的粉包得自己给一支粉 */
const PINK: PackColors = { light: { stage: '#fff0f7', surface: '#ffffff', ink: '#3a0626', accent: '#ec4899' } };
const colorsOf = (pack: ThemePack) => {
  const form = ownForm(pack), colors = pack.colors ?? (pack.extends === 'pink' ? PINK : null);
  if (form) {
    if (!colors) return SAMPLE[form];
    const turn = formTurn(form, colors, false);
    return Object.fromEntries(Object.entries(SAMPLE[form]).map(([k, v]) => [k, recolorValue(v, turn)])) as typeof SAMPLE.p3;
  }
  const r = resolveRoles(colors!.light);
  return { stage: r.stage, surface: r.surface, ink: r.ink, accent: r.accent, second: r.accent2 };
};

/** 三块面板的轮廓：斜切 / 胶囊 / 撕纸 / 圆角 */
const panel = (form: Form | null, radius: number, x: number, y: number, w: number, h: number, i: number): string => {
  if (form === 'p3') return `M${x + 5} ${y}H${x + w}L${x + w - 5} ${y + h}H${x}Z`;
  if (form === 'p5') { const d = i % 2 ? 2 : -1; return `M${x + 1} ${y + d}L${x + w} ${y - d}L${x + w - 2} ${y + h}L${x} ${y + h - 1.5}Z`; }
  const r = Math.min(form === 'p4' ? 7 : radius / 3, h / 2);
  return `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;
};

export const PackThumb = ({ pack, className = 'h-[76px] w-[54px]' }: { pack: ThemePack; className?: string }) => {
  const form = ownForm(pack), c = colorsOf(pack), radius = pack.shape.radius;
  const night = form || !pack.colors ? null : resolveRoles(darkSetOf(pack.colors));
  const art = pack.assets.images['stage.light'];
  return (
    <span aria-hidden className={`relative block shrink-0 overflow-hidden ${className}`} style={{ background: c.stage, borderRadius: form === 'p5' || form === 'p3' ? 0 : 8, boxShadow: 'inset 0 0 0 1px rgba(128,128,128,.35)' }}>
      {art && <img src={art} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      <svg viewBox="0 0 54 76" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        {night && !art && <path d="M54 0V76H26Z" fill={night.stage} />}
        <path d={form === 'p3' ? 'M9 7H36L33 14H6Z' : 'M6 7H34V14H6Z'} fill={form === 'p4' ? c.ink : form ? c.surface : c.ink} />
        <path d={panel(form, radius, 5, 20, 44, 17, 0)} fill={c.surface} />
        <path d="M10 26H34M10 31H27" stroke={c.ink} strokeWidth={2} strokeOpacity={0.75} />
        <path d={panel(form, radius, 5, 41, 20, 13, 1)} fill={c.accent} />
        <path d={panel(form, radius, 29, 41, 20, 13, 2)} fill={c.surface} />
        <path d="M34 47.500H44" stroke={c.ink} strokeWidth={2} strokeOpacity={0.6} />
        <path d="M0 63H54V76H0Z" fill={form === 'p5' ? c.accent : c.surface} />
        {[9, 27, 45].map((x, i) => <circle key={x} cx={x} cy={69.5} r={i === 1 ? 4.500 : 2.500} fill={i === 1 ? (form === 'p5' ? c.surface : c.accent) : c.ink} fillOpacity={i === 1 ? 1 : 0.5} />)}
      </svg>
    </span>
  );
};
