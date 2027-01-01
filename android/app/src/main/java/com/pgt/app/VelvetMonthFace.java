package com.pgt.app;

import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Shader;

import java.util.Calendar;
import java.util.TimeZone;

/**
 * 「月历」小组件（第 47 批 e 重画）：和 App 记录页的月历一个样（components/records/MonthCal.tsx、month.css），颜色也取自那里。
 *   蓝粉  大圆盘和两圈水光，斜的大月份；月相日画成月亮，今天垫一枚粉色尖三角，连着记了几天就连一条线
 *   黄    橙色大圆盘，圆角方格；记过的日子右下角一朵小花，今天是柠檬黄的格子
 *   红    整块斜着的剪字大数字，今天盖一块红纸；月份写在撕下来的白纸上
 *   自定义 圆角卡和圆点
 * 只有数字，不带任何任务标题。
 *
 * 点哪天就打开哪天的记录：格子的位置由 Layout 算，画的时候用、铺点击区的时候也用（VelvetWidgetCalendar）。
 * 两种排法：横着的左边一栏月份、右边整月；拉高了换成月份在顶上、整月在下面，就是 App 里那一屏。
 */
final class VelvetMonthFace {

    static final String[] WEEK = { "日", "一", "二", "三", "四", "五", "六" };
    private static final String[] WEEK_EN = { "SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT" };
    private static final String[] WEEK_EN4 = { "Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat" };
    /** 红的星期是大小写混着剪的 */
    private static final String[] WEEK_CUT = { "SuN", "MoN", "TUE", "WeD", "THu", "FRi", "SAT" };
    private static final String[] MONTH_EN = { "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December" };

    private VelvetMonthFace() { }

    // ── 月相 ────────────────────────────────────────────────────────────
    // 和 utils/moonPhase.ts 同一条式子、同一个起点：桌面上的月亮和 App 里永远是同一天

    private static final double SYNODIC_MS = 29.530588 * 86400000, NEW_MOON = utc(2000, 1, 6, 18, 14);

    private static double utc(int y, int m, int d, int h, int min) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        c.clear();
        c.set(y, m - 1, d, h, min, 0);
        return c.getTimeInMillis();
    }

    /** 这一天里月亮正好走到：0 新月、1 上弦、2 满月、3 下弦；-1 = 都不是 */
    static int quarter(int y, int m, int d) {
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(y, m - 1, d);
        double q = SYNODIC_MS / 4, from = c.getTimeInMillis() - NEW_MOON;
        c.add(Calendar.DAY_OF_MONTH, 1);
        double to = c.getTimeInMillis() - NEW_MOON, at = Math.ceil(from / q);
        return at * q < to ? (int) (((at % 4) + 4) % 4) : -1;
    }

    /** 0 新月 → 0.5 满月 → 1 */
    static double phaseAt(long ms) {
        double m = 29.530588853 * 86400000, p = ((ms - NEW_MOON) % m + m) % m;
        return p / m;
    }

    // ── 版面 ────────────────────────────────────────────────────────────

    /** 单位都是格 */
    static final class Layout {
        final int year, month, today, first, days, rows;
        final boolean stack;
        /** 左栏宽；叠放时是整宽 */
        final float side;
        /** 叠放时顶上那条多高 */
        final float band;
        /** 格子区左上角、一格多大、周几那行的基线、底下留多少 */
        final float gx, gy, cw, ch, head, foot;
        /** 红：整块斜着几度 */
        final float tilt;

        Layout(int kind, float W, float H, int[] ymd) {
            year = ymd[0]; month = ymd[1]; today = ymd[2];
            Calendar c = Calendar.getInstance();
            c.clear();
            c.set(year, month - 1, 1);
            first = c.get(Calendar.DAY_OF_WEEK) - 1;
            days = c.getActualMaximum(Calendar.DAY_OF_MONTH);
            rows = (first + days + 6) / 7;
            stack = H > W * 0.62f;
            float padR = kind == VelvetSkin.P5 ? 9 : 8, edge = kind == VelvetSkin.P3 ? 7 : kind == VelvetSkin.P5 ? 11 : 9;
            if (stack) {
                float k = Math.min(W / 390f, H / 400f);
                band = Math.max(40, (kind == VelvetSkin.P3 ? 112 : kind == VelvetSkin.P5 ? 92 : 66) * k);
                foot = H > 250 ? 26 : 7;
                side = W;
                gx = edge + 2;
                head = band + 11;
            } else {
                band = 0;
                foot = kind == VelvetSkin.P5 ? 9 : kind == VelvetSkin.P3 ? 7 : 6;
                // 格子最扁到 1.75 : 1；再宽的地方让给左边
                float least = W < 300 ? 62 : 104, most = (H - 24 - foot) / rows * 1.75f * 7;
                side = Math.max(least, W - padR - most);
                gx = side + 2;
                head = kind == VelvetSkin.P5 ? 20 : 17;
            }
            gy = head + (stack ? 6 : 5);
            cw = (W - padR - gx) / 7f;
            ch = (H - foot - gy) / rows;
            tilt = kind != VelvetSkin.P5 ? 0 : stack ? -3.2f : -2.2f;
        }

        /** 第 d 天的格子 */
        float cellX(int d) { return gx + ((first + d - 1) % 7) * cw; }
        float cellY(int d) { return gy + ((first + d - 1) / 7) * ch; }
    }

    /** 这个月的几个读数，几套皮肤都要用 */
    private static final class Read {
        boolean marks, late;
        int kept, next = -1, top = 1;
        String sum, due, brief, few;

        Read(VelvetSnapshot d, Layout g) {
            marks = d.monthMarks();
            int over = 0;
            for (int i = 1; marks && i <= g.days; i++) {
                if (i <= g.today && at(d.monthRec, i) > 0) { kept++; top = Math.max(top, at(d.monthRec, i)); }
                if (at(d.monthDue, i) > 0) { if (i < g.today) over++; else if (next < 0) next = i; }
            }
            late = next < 0 && over > 0;
            sum = !marks ? "打开一次 App" : kept == 0 ? "还没有记录" : "记了 " + kept + " 天";
            due = !marks ? "" : next == g.today ? "今天截止" : next == g.today + 1 ? "明天截止" : next > 0 ? (next - g.today) + " 天后截止" : late ? over + " 天有逾期" : "";
            // 三格宽的左栏只放得下两三个字
            brief = !marks ? "" : next == g.today ? "今天" : next == g.today + 1 ? "明天" : next > 0 ? (next - g.today) + " 天" : late ? "逾期" : "";
            few = !marks || kept == 0 ? sum : kept + " 天";
        }
    }

    private static int at(int[] v, int day) { return day - 1 < v.length ? v[day - 1] : 0; }

    /** 点子多大、哪天是要紧的日子：App 里按那天拿的点数算；旧快照没带，就按条数 */
    private static float share(VelvetSnapshot d, Read r, int i) {
        return d.monthShare.length > 0 ? at(d.monthShare, i) / 100f : at(d.monthRec, i) / (float) r.top;
    }

    private static boolean star(VelvetSnapshot d, int i) {
        for (int x : d.monthStar) if (x == i) return true;
        return false;
    }

    static void draw(VelvetPen p, VelvetSnapshot d) {
        Layout g = new Layout(p.s.kind, p.W, p.H, d.ymd());
        Read r = new Read(d, g);
        switch (p.s.kind) {
            case VelvetSkin.P3: water(p, d, g, r); break;
            case VelvetSkin.P4: disc(p, d, g, r); break;
            case VelvetSkin.P5: cut(p, d, g, r); break;
            default: card(p, d, g, r);
        }
    }

    private static int hex(String s) { return VelvetSkin.hex(s); }

    private static Path poly(float... v) {
        Path p = new Path();
        p.moveTo(v[0], v[1]);
        for (int i = 2; i < v.length; i += 2) p.lineTo(v[i], v[i + 1]);
        p.close();
        return p;
    }

    /** 字外面先描一圈，再写字面 */
    private static void ringed(VelvetPen p, String t, float cx, float base, Paint face, int ring, float w) {
        Paint o = new Paint(face);
        o.setStyle(Paint.Style.STROKE);
        o.setStrokeWidth(w);
        o.setStrokeJoin(Paint.Join.ROUND);
        o.setColor(ring);
        p.mid(t, cx, base, o);
        p.mid(t, cx, base, face);
    }

    // ── 蓝粉：P3R 的 CALENDAR ───────────────────────────────────────────

    /** 圆盘从亮到深五档、圈、大月份、尖角、周六、周日、今天、月亮、坑、月亮的暗面 */
    private static int[] tide(VelvetSkin s, boolean pink) {
        String[] v = !pink && !s.dark ? new String[] { "#42a7ff", "#3594fe", "#2565d3", "#0c2a8c", "#03114e", "#aae0ff", "#050543", "#52f9ff", "#42feff", "#ff6a80", "#ff2f9b", "#ffe36b", "#1a1030" }
            : !pink ? new String[] { "#4fe3a4", "#2fc98a", "#12895f", "#07554a", "#032c2e", "#b8ffe0", "#02201f", "#6dffb0", "#7ff5ff", "#ff8a92", "#ff2f9b", "#eaff8f", "#02201f" }
            : !s.dark ? new String[] { "#ff9ccb", "#ff7ab8", "#dc3a86", "#98145a", "#56062f", "#ffd6ea", "#45052a", "#ffd0e6", "#ffc4e4", "#ffc9a8", "#ff3d98", "#ffe6b8", "#45052a" }
            : new String[] { "#c94e8c", "#a83672", "#7c1c52", "#4d0c34", "#2a051d", "#ffb8da", "#1f0315", "#ff9ccc", "#ffb6dc", "#ffb59c", "#ff3d98", "#ffdcae", "#1f0315" };
        int[] c = new int[v.length];
        for (int i = 0; i < v.length; i++) c[i] = hex(v[i]);
        return c;
    }

    private static void water(VelvetPen p, VelvetSnapshot d, Layout g, Read r) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H;
        int[] c = tide(s, "pink".equals(d.skin()));
        // 底是那一页的水；大圆盘从左上角压下来，外面两圈水光
        VelvetScene.sea(p, false);
        float cx = g.stack ? W * 0.23f : W * 0.36f, cy = g.stack ? H * 0.46f : H * 0.78f, rad = g.stack ? Math.max(W * 0.76f, H * 0.62f) : W * 0.55f;
        Paint w = VelvetPen.fill(c[0]);
        w.setShader(new LinearGradient(0, 0, 0, H, new int[] { c[0], c[1], c[2], c[3], c[4] }, new float[] { 0, 0.16f, 0.40f, 0.68f, 1 }, Shader.TileMode.CLAMP));
        p.c.drawCircle(cx, cy, rad, w);
        float[][] halo = { { 4, 7, 0.22f }, { 8.6f, 1.1f, 0.62f }, { 14.5f, 9.5f, 0.13f }, { 20, 0.9f, 0.34f } };
        for (float[] h : halo) p.c.drawCircle(cx, cy, rad + h[0], VelvetPen.line(VelvetSkin.alpha(c[5], h[2]), h[1]));

        String mon = String.valueOf(g.month), year = String.valueOf(g.year);
        if (g.stack) {
            float k = g.band / 112f, x = W * 0.48f;
            // 下个月那枚尖角从右边伸进来
            p.c.drawPath(poly(W - 129 * k, 21 * k, W + 2, -28 * k, W + 2, 124 * k), VelvetPen.fill(c[7]));
            p.right(String.valueOf(g.month % 12 + 1), W - 11 * k, 68 * k, p.show("blue", 46 * k, c[6], 0, 1));
            p.c.drawPath(poly(W - 62 * k, 44 * k, W - 48 * k, 52 * k, W - 62 * k, 60 * k), VelvetPen.line(hex("#ff3355"), 1.8f * k));
            Paint big = p.show("blue", (mon.length() > 1 ? 142 : 150) * k, c[6], 0, 1);
            big.setLetterSpacing(-0.05f);
            p.mid(mon, x, 106 * k, big);
            p.left("CALENDAR", 11, 38 * k, p.show("blue", 22.5f * k, Color.WHITE, 0, 1));
            p.right(year, 11 + p.show("blue", 22.5f * k, 0, 0, 1).measureText("CALENDAR"), 54 * k, p.show("blue", 12 * k, Color.WHITE, 0, 1));
            float prev = p.left(String.valueOf((g.month + 10) % 12 + 1), 13, 98 * k, p.show("blue", 46 * k, c[6], 0, 1)) + 6 * k;
            p.c.drawPath(poly(prev + 14 * k, 74 * k, prev, 82 * k, prev + 14 * k, 90 * k), VelvetPen.line(hex("#ff3355"), 1.8f * k));
            if (g.foot > 20) foot(p, g, r, 14, W - 14, H - 10, c);
        } else {
            boolean slim = g.side < 90;
            float room = g.side - (slim ? 16 : 8);
            Paint word = p.show("blue", 15.5f, Color.WHITE, 0, 1);
            word.setTextSize(Math.min(15.5f, 15.5f * (room - 2) / word.measureText("CALENDAR")));
            float e = p.left("CALENDAR", 11, 22, word);
            if (!slim) p.right(year, e, 31.5f, p.show("blue", 8.5f, Color.WHITE, 0, 1));
            Paint big = p.show("blue", 88, c[6], 0, 1);
            big.setLetterSpacing(-0.05f);
            big.setTextSize(Math.min(slim ? 58 : 84, 88 * (room - 3) / big.measureText(mon)));
            p.left(mon, 6, slim ? 78 : 98, big);
            // 读数：一块青色的签，贴着左边
            Paint q = p.label(slim ? 10.5f : 12, c[6]);
            String sum = VelvetPen.fit(slim ? r.few : r.sum, q, room - 14);
            float tw = 10 + q.measureText(sum) + 13, ty = slim ? 95 : 108;
            p.c.drawPath(poly(-2, ty, tw, ty, tw - 5, ty + 19, -2, ty + 19), VelvetPen.fill(c[7]));
            p.left(sum, 10, ty + 14, q);
            if (r.due.length() > 0) {
                Paint u = p.label(slim ? 10.5f : 12, Color.WHITE);
                flag(p, 14, H - 19, 4.6f, c[7], false);
                p.left(VelvetPen.fit(slim ? r.brief : r.due, u, room - 14), 22, H - 14.5f, u);
            }
        }

        // 星期、日子
        float hs = Math.min(10, g.cw * 0.31f);
        for (int i = 0; i < 7; i++) p.mid(WEEK_EN[i], g.gx + g.cw * (i + 0.5f), g.head, p.label(hs, i == 0 ? c[9] : i == 6 ? c[8] : Color.WHITE));
        float size = Math.min(g.ch * 0.56f, g.cw * 0.50f), lune = Math.min(g.cw, g.ch) * 0.47f;
        // 先铺月亮和今天那枚尖三角，再走线，最后写字：线压不住字
        for (int i = 1; i <= g.days; i++) {
            float x = g.cellX(i) + g.cw / 2, y = g.cellY(i) + g.ch * 0.46f;
            int q = quarter(g.year, g.month, i);
            if (q >= 0) lune(p, q, x, y, lune, c[11], s.dark);
            if (i == g.today) {
                float z = Math.min(g.cw / 50f, g.ch / 42f);
                p.c.drawPath(poly(x, y - 23.5f * z, x + 30 * z, y + 9 * z, x - 35 * z, y + 23 * z), VelvetPen.fill(c[10]));
            }
        }
        if (r.marks) run(p, d, g, r, g.ch * 0.93f, Color.WHITE, 1.3f);
        for (int i = 1; i <= g.days; i++) {
            int col = (g.first + i - 1) % 7, q = quarter(g.year, g.month, i);
            float x = g.cellX(i) + g.cw / 2, y = g.cellY(i) + g.ch * 0.46f;
            Paint n = p.label(size, q == 2 && i != g.today ? c[12] : i == g.today ? Color.WHITE : col == 0 ? c[9] : col == 6 ? c[8] : Color.WHITE);
            n.setTextSkewX(-0.2f);
            n.setTextScaleX(1.06f);
            if (i != g.today && (q == 1 || q == 3)) ringed(p, String.valueOf(i), x, y + size * 0.36f, n, c[6], 2.2f);
            else p.mid(String.valueOf(i), x, y + size * 0.36f, n);
            if (r.marks && at(d.monthDue, i) > 0) flag(p, x + Math.min(g.cw * 0.47f, size * (i > 9 ? 0.92f : 0.66f)), g.cellY(i) + g.ch * 0.13f, Math.min(4.6f, g.ch * 0.15f), c[7], true);
        }
    }

    /** 底下一行读数（叠放时） */
    private static void foot(VelvetPen p, Layout g, Read r, float x0, float x1, float base, int[] c) {
        p.left(r.sum, x0, base, p.label(12.5f, p.s.kind == VelvetSkin.P3 ? c[7] : p.s.onBg));
        if (r.due.length() == 0) return;
        float e = p.right(r.due, x1, base, p.label(12.5f, p.s.onBg));
        flag(p, e - 8, base - 4.5f, 4.8f, p.s.kind == VelvetSkin.P3 ? c[7] : p.s.kind == VelvetSkin.P5 ? Color.WHITE : p.s.urgent, false);
    }

    /** 截止那天的小旗。ring = 压在别的东西上，描一圈深的 */
    private static void flag(VelvetPen p, float cx, float cy, float r, int color, boolean ring) {
        Path q = poly(cx - r * 0.75f, cy - r, cx + r, cy - r * 0.72f, cx + r * 0.42f, cy - r * 0.05f, cx + r, cy + r * 0.5f, cx - r * 0.38f, cy + r * 0.32f, cx - r * 0.38f, cy + r * 1.15f, cx - r * 0.75f, cy + r * 1.15f);
        if (ring) p.c.drawPath(q, VelvetPen.line(p.s.kind == VelvetSkin.P3 ? p.s.deep : p.s.kind == VelvetSkin.P5 ? Color.BLACK : p.s.kind == VelvetSkin.P4 ? p.s.sheet : p.s.bg, r * 0.55f));
        p.c.drawPath(q, VelvetPen.fill(color));
    }

    /** 这一天的月亮：亮面、暗面和坑；新月只留一道边（calArt.tsx 的 Lune） */
    private static void lune(VelvetPen p, int q, float cx, float cy, float r, int lit, boolean dark) {
        float k = r / 21f;
        int shade = dark ? hex("#9e011614") : hex("#9e030830"), pit = dark ? hex("#52467814") : hex("#4db07600");
        if (q == 2) p.c.drawCircle(cx, cy, 25 * k, VelvetPen.fill(VelvetSkin.alpha(lit, 0.22f)));
        p.c.drawCircle(cx, cy, r, VelvetPen.fill(shade));
        p.c.drawCircle(cx, cy, r, VelvetPen.line(q == 0 ? VelvetSkin.alpha(lit, 0.55f) : hex("#57c8d4ff"), 1));
        if (q == 0) return;
        Path m = new Path();
        m.addCircle(cx, cy, r, Path.Direction.CW);
        p.c.save();
        p.c.clipPath(m);
        // 上弦亮右边、下弦亮左边；明暗界线微微鼓出去一点
        if (q == 1) p.c.clipRect(cx - 1, cy - r, cx + r, cy + r);
        else if (q == 3) p.c.clipRect(cx - r, cy - r, cx + 1, cy + r);
        p.c.drawCircle(cx, cy, r, VelvetPen.fill(lit));
        float[] pits = { -9, -8, 5.2f, 8.5f, -11, 3, 11, 5.5f, 5.6f, -4, 10.5f, 3.6f, -14.5f, 5, 2.2f };
        for (int i = 0; i < pits.length; i += 3) p.c.drawCircle(cx + pits[i] * k, cy + pits[i + 1] * k, pits[i + 2] * k, VelvetPen.fill(pit));
        p.c.restore();
    }

    /** 记过的日子：连着几天就连一条线，点子的大小是那天的多少，要紧的那天点子变成星 */
    private static void run(VelvetPen p, VelvetSnapshot d, Layout g, Read r, float at, int color, float w) {
        float u = Math.min(1, Math.min(g.cw / 48f, g.ch / 40f) + 0.16f);
        for (int i = 1; i <= Math.min(g.days, g.today); i++) {
            if (at(d.monthRec, i) <= 0) continue;
            float x = g.cellX(i) + g.cw / 2, y = g.cellY(i) + at;
            int col = (g.first + i - 1) % 7;
            // 这一行里往右接着的那天也记了：连过去；行首、行末伸到格子边上，看得出接着上一行
            if (i < g.today && at(d.monthRec, i + 1) > 0) p.c.drawRect(x, y - w / 2, x + (col == 6 ? g.cw / 2 : g.cw), y + w / 2, VelvetPen.fill(color));
            if (col == 0 && i > 1 && at(d.monthRec, i - 1) > 0) p.c.drawRect(x - g.cw / 2, y - w / 2, x, y + w / 2, VelvetPen.fill(color));
        }
        for (int i = 1; i <= Math.min(g.days, g.today); i++) {
            if (at(d.monthRec, i) <= 0) continue;
            float x = g.cellX(i) + g.cw / 2, y = g.cellY(i) + at;
            if (star(d, i)) p.c.drawPath(VelvetPen.star(x, y, 7.6f * u, 5, 0.46f, 0), VelvetPen.fill(Color.WHITE));
            else p.c.drawCircle(x, y, (2.5f + 2.25f * share(d, r, i)) * u, VelvetPen.fill(color));
        }
    }

    // ── 黄：P4R 的合体预报 ──────────────────────────────────────────────

    private static void disc(VelvetPen p, VelvetSnapshot d, Layout g, Read r) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H;
        int a = hex(s.dark ? "#100ab4" : "#ffad0c"), b = hex(s.dark ? "#0c069c" : "#ff9b00"), rim = hex(s.dark ? "#2747c8" : "#fff200"), ink = s.dark ? Color.WHITE : hex("#35281a");
        int tile = hex(s.dark ? "#706062e2" : "#70fff6d0"), full = hex(s.dark ? "#5b5de0" : "#fff7d6"), chip = hex(s.dark ? "#9e4846c4" : "#8cfff6d0"), lemon = hex(s.dark ? "#e6fb3c" : "#fff200"), lemonInk = hex(s.dark ? "#2e330b" : "#2e2b20");
        int sun = hex(s.dark ? "#ff6a94" : "#d01c26"), sat = hex(s.dark ? "#4fe9f0" : "#0b6f9c"), badge = hex(s.dark ? "#2a1090" : "#e06a00"), petal = hex(s.dark ? "#b7b0ff" : "#fff3c4"), due = hex(s.dark ? "#e0365a" : "#c0131e");
        // 黄底上一只橙色大圆盘，边上一圈柠檬黄；盘里斜着分两种深浅
        float cx = g.stack ? W * 0.5f : g.gx + g.cw * 3.5f, cy = g.stack ? H * 0.60f : H * 0.60f, rad = g.stack ? Math.max(W * 0.64f, H * 0.56f) : g.cw * 3.5f + 42;
        p.c.drawColor(hex(s.dark ? "#1b0f5c" : "#ffd900"));
        Path all = new Path();
        all.addCircle(cx, cy, rad, Path.Direction.CW);
        p.c.save();
        p.c.clipPath(all);
        p.c.drawColor(a);
        p.c.drawPath(poly(cx + rad, cy - rad, cx + rad, cy + rad, cx - rad, cy + rad), VelvetPen.fill(b));
        // 盘底浅浅一个斜的大月份
        Paint ghost = p.show("yellow", g.stack ? H * 0.56f : H * 0.96f, s.dark ? hex("#424660ff") : hex("#4dffe23c"), 0.2f, 1);
        p.right(String.valueOf(g.month), W - 6, H - 6, ghost);
        p.c.restore();
        p.c.drawCircle(cx, cy, rad - 3, VelvetPen.line(rim, 6));

        String name = MONTH_EN[g.month - 1], year = String.valueOf(g.year);
        if (g.stack) {
            float k = Math.max(0.62f, g.band / 66f);
            Paint t = p.show("yellow", 29 * k, ink, 0, 1), y = p.show("yellow", 13 * k, ink, 0, 1);
            float w = y.measureText(year) + 7 * k + t.measureText(name), x = (W - w) / 2, base = g.band - 15 * k;
            x = p.left(year, x, base, y) + 7 * k;
            p.left(name, x, base, t);
            if (g.foot > 20) {
                float e = p.left(r.sum, 20, H - 10, p.label(12.5f, ink));
                if (r.due.length() > 0) { flag(p, e + 16, H - 14.5f, 4.8f, due, false); p.left(r.due, e + 25, H - 10, p.label(12.5f, ink)); }
            }
        } else {
            boolean slim = g.side < 90;
            float room = g.side - 18;
            Paint t = p.show("yellow", 25, ink, 0, 1);
            t.setTextSize(Math.min(25, 25 * (room - 2) / t.measureText(slim ? name.substring(0, 3) : name)));
            p.left(year, 12, 25, p.show("yellow", 12, ink, 0, 1));
            p.left(slim ? name.substring(0, 3) : name, 11, 48, t);
            // 读数：一朵小花，旁边写着
            float y = slim ? 78 : 102;
            if (!slim) bloom(p, 21, y - 4.5f, 9, badge, petal);
            Paint q = p.label(slim ? 11 : 12.5f, ink);
            p.left(VelvetPen.fit(slim ? r.few : r.sum, q, room - (slim ? 0 : 20)), slim ? 12 : 34, y, q);
            if (r.due.length() > 0) {
                flag(p, slim ? 15 : 21, y + 19.5f, 5, due, false);
                p.left(VelvetPen.fit(slim ? r.brief : r.due, q, room - (slim ? 12 : 20)), slim ? 24 : 34, y + 24, q);
            }
        }

        float gap = Math.min(1.9f, g.cw * 0.06f), hs = Math.min(10.5f, g.cw * 0.33f);
        for (int i = 0; i < 7; i++) {
            float x = g.gx + g.cw * i;
            p.c.drawPath(VelvetPen.round(x + gap, g.head - hs * 0.98f, x + g.cw - gap, g.head + hs * 0.36f, 3.4f), VelvetPen.fill(chip));
            p.mid(WEEK_EN4[i], x + g.cw / 2, g.head, p.show("flare", hs, i == 0 ? sun : i == 6 ? sat : ink, 0, 1));
        }
        float size = Math.min(g.ch * 0.74f, g.cw * 0.62f);
        for (int i = 1; i <= g.days; i++) {
            int col = (g.first + i - 1) % 7, c = col == 0 ? sun : col == 6 ? sat : ink;
            float l = g.cellX(i) + gap, t = g.cellY(i) + gap, rr = l + g.cw - gap * 2, bb = t + g.ch - gap * 2, cr = Math.min(7.5f, (bb - t) * 0.26f);
            boolean now = i == g.today, kept = r.marks && i <= g.today && at(d.monthRec, i) > 0;
            if (i <= g.today) p.c.drawPath(VelvetPen.round(l, t, rr, bb, cr), VelvetPen.fill(now ? lemon : kept ? full : tile));
            p.mid(String.valueOf(i), (l + rr) / 2 - 0.5f, (t + bb) / 2 + size * 0.33f, p.show("flare", size, now ? lemonInk : i > g.today ? VelvetSkin.alpha(c, 0.55f) : c, 0.18f, 1));
            if (kept) {
                float q = Math.min(g.cw, g.ch) * (0.17f + 0.05f * share(d, r, i));
                if (star(d, i)) { p.c.drawCircle(rr - q * 0.5f, bb - q * 0.5f, q, VelvetPen.fill(lemonInk)); p.c.drawPath(VelvetPen.star(rr - q * 0.5f, bb - q * 0.5f, q * 0.86f, 4, 0.34f, 0), VelvetPen.fill(lemon)); }
                else bloom(p, rr - q * 0.5f, bb - q * 0.5f, q, badge, petal);
            }
            if (r.marks && at(d.monthDue, i) > 0) flag(p, l + 2, bb - 2.5f, Math.min(4.8f, g.ch * 0.15f), due, true);
        }
    }

    /** P4R 每格右下角那朵六瓣小花 */
    private static void bloom(VelvetPen p, float cx, float cy, float r, int badge, int petal) {
        p.c.drawCircle(cx, cy, r, VelvetPen.fill(badge));
        Paint q = VelvetPen.line(petal, r * 0.30f);
        for (int i = 0; i < 6; i++) {
            double a = Math.PI / 3 * i + 0.26;
            p.c.drawLine(cx + (float) Math.cos(a) * r * 0.30f, cy + (float) Math.sin(a) * r * 0.30f, cx + (float) Math.cos(a) * r * 0.62f, cy + (float) Math.sin(a) * r * 0.62f, q);
        }
    }

    // ── 红：P5R 的 CALENDAR ─────────────────────────────────────────────

    private static void cut(VelvetPen p, VelvetSnapshot d, Layout g, Read r) {
        float W = p.W, H = p.H;
        int num = hex("#d8d8d8"), red = hex("#d40000"), sat = hex("#00c4d0"), paper = Color.WHITE, black = hex("#050000");
        p.c.drawColor(hex("#090100"));
        int shade = hex("#2a0006");
        p.c.drawPath(poly(W * 0.52f, 0, W * 0.74f, 0, W * 0.66f, H, W * 0.46f, H), VelvetPen.fill(shade));
        p.c.drawPath(poly(W * 0.86f, 0, W + 2, 0, W + 2, H * 0.7f), VelvetPen.fill(shade));

        String name = MONTH_EN[g.month - 1].substring(0, 3).toUpperCase(java.util.Locale.US), year = String.valueOf(g.year);
        if (g.stack) {
            float k = g.band / 92f, pw = 246 * k, x = W - pw;
            p.c.drawPath(poly(x, 0, x + pw * 0.62f, 0, x + pw * 0.67f, 17 * k, x + pw * 0.72f, 0, W + 2, 0, W + 2, 56 * k, x + pw * 0.42f, 70 * k, x + pw * 0.16f, 92 * k), VelvetPen.fill(paper));
            p.mid(name, x + pw * 0.60f, 51 * k, p.show("red", 40 * k, black, 0, 0.84f));
            p.c.save();
            p.c.rotate(-3, 20, 40 * k);
            p.left(year, 13, 50 * k, p.show("red", 32 * k, num, 0, 0.72f));
            p.c.restore();
            if (g.foot > 20) foot(p, g, r, 14, W - 14, H - 9, null);
        } else {
            boolean slim = g.side < 90;
            float w = g.side - 4, bottom = slim ? 46 : 54;
            p.c.drawPath(poly(-2, -2, w * 0.34f, -2, w * 0.40f, 8, w * 0.47f, -2, w, -2, w * 0.90f, bottom * 0.72f, w * 0.44f, bottom * 0.80f, w * 0.30f, bottom, -2, bottom * 0.86f), VelvetPen.fill(paper));
            Paint t = p.show("red", 32, black, 0, 0.84f);
            t.setTextSize(Math.min(32, 32 * (w - 24) / t.measureText(name)));
            p.left(name, 11, slim ? 28 : 34, t);
            p.c.save();
            p.c.rotate(-4, 20, 76);
            p.left(year, 12, slim ? 66 : 80, p.show("red", slim ? 16 : 25, num, 0, 0.72f));
            p.c.restore();
            // 读数：一条白纸
            Paint q = p.label(slim ? 10.5f : 12, black);
            String sum = VelvetPen.fit(slim ? r.few : r.sum, q, g.side - 24);
            float tw = 12 + q.measureText(sum) + 11, ty = slim ? 78 : 98;
            p.c.drawPath(poly(-2, ty + 2.5f, tw, ty, tw - 4, ty + 20, -2, ty + 22), VelvetPen.fill(paper));
            p.left(sum, 12, ty + 15, q);
            if (r.due.length() > 0) {
                Paint u = p.label(slim ? 10.5f : 12, Color.WHITE);
                flag(p, 16, ty + 36, 5, Color.WHITE, false);
                p.left(VelvetPen.fit(slim ? r.brief : r.due, u, g.side - 30), 25, ty + 40.5f, u);
            }
        }

        // 整块斜着写；点击区还是正的，差不到半格
        float mx = g.gx + g.cw * 3.5f, my = (g.gy + H - g.foot) / 2;
        p.c.save();
        p.c.rotate(g.tilt, mx, my);
        float hs = Math.min(13, g.cw * 0.40f);
        for (int i = 0; i < 7; i++) {
            Paint q = p.show("red", hs, i == 0 ? red : i == 6 ? sat : num, 0, 0.72f);
            p.mid(WEEK_CUT[i], g.gx + g.cw * (i + 0.5f), g.head + ((i * 2) % 3 - 1) * hs * 0.07f, q);
        }
        float size = Math.min(g.ch * 0.92f, g.cw * 0.95f);
        for (int i = 1; i <= g.days; i++) {
            int col = (g.first + i - 1) % 7;
            float l = g.cellX(i), t = g.cellY(i), x = l + g.cw / 2, base = t + g.ch * 0.43f + size * 0.36f;
            if (i == g.today) p.c.drawPath(poly(l - 1, t + g.ch * 0.24f, l + g.cw * 0.92f, t - g.ch * 0.06f, l + g.cw + 1.5f, t + g.ch * 0.70f, l + g.cw * 0.14f, t + g.ch * 0.98f), VelvetPen.fill(red));
            p.mid(String.valueOf(i), x, base, p.show("red", size, i == g.today ? black : col == 0 ? red : col == 6 ? sat : num, 0, 0.70f));
        }
        if (r.marks) run(p, d, g, r, g.ch * 0.93f, Color.WHITE, 1.5f);
        for (int i = 1; r.marks && i <= g.days; i++) if (at(d.monthDue, i) > 0) flag(p, g.cellX(i) + g.cw * (i > 9 ? 0.95f : 0.80f), g.cellY(i) + g.ch * 0.06f, Math.min(4.8f, g.ch * 0.15f), Color.WHITE, true);
        p.c.restore();
    }

    // ── 自定义：圆角卡和圆点 ────────────────────────────────────────────

    private static void card(VelvetPen p, VelvetSnapshot d, Layout g, Read r) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H;
        VelvetScene.rings(p);
        String small = MONTH_EN[g.month - 1].substring(0, 3).toUpperCase(java.util.Locale.US) + " " + g.year;
        int rest = hex(s.dark ? "#ff8fa0" : "#f2506c");
        if (g.stack) {
            p.mid(small, W / 2, g.band * 0.40f, p.label(Math.max(8.5f, g.band * 0.17f), s.soft));
            p.mid(g.year + " 年 " + g.month + " 月", W / 2, g.band * 0.80f, p.label(Math.min(20, g.band * 0.34f), s.ink));
            if (g.foot > 20) foot(p, g, r, 16, W - 16, H - 10, null);
        } else {
            boolean slim = g.side < 90;
            p.left(small, 15, 27, p.label(10.5f, s.soft));
            float e = p.left(String.valueOf(g.month), 13, 68, p.label(slim ? 28 : 44, s.hero));
            p.left("月", e + 3, 67, p.label(slim ? 11 : 17, s.ink));
            Paint q = p.label(slim ? 11 : 12.5f, s.ink);
            float y = slim ? 92 : 100;
            p.c.drawCircle(18, y - 4.4f, 3, VelvetPen.fill(s.accent));
            p.left(VelvetPen.fit(slim ? r.few : r.sum, q, g.side - 32), 27, y, q);
            if (r.due.length() > 0) {
                flag(p, 18.5f, y + 18.5f, 4.8f, s.urgent, false);
                p.left(VelvetPen.fit(slim ? r.brief : r.due, q, g.side - 32), 27, y + 23, q);
            }
        }
        for (int i = 0; i < 7; i++) p.mid(WEEK[i], g.gx + g.cw * (i + 0.5f), g.head, p.label(Math.min(10.5f, g.cw * 0.36f), i == 0 || i == 6 ? rest : s.soft));
        float size = Math.min(Math.min(g.ch * 0.54f, g.cw * 0.48f), 17);
        for (int i = 1; i <= g.days; i++) {
            int col = (g.first + i - 1) % 7;
            float l = g.cellX(i), t = g.cellY(i), x = l + g.cw / 2;
            boolean now = i == g.today, kept = r.marks && i <= g.today && at(d.monthRec, i) > 0;
            if (now) {
                float m = Math.max(1.5f, (g.cw - g.ch * 1.35f) / 2);
                p.c.drawPath(VelvetPen.round(l + m, t + 0.6f, l + g.cw - m, t + g.ch - 0.6f, Math.min(9, g.ch * 0.3f)), VelvetPen.fill(VelvetSkin.mix(s.bg, s.accent, s.dark ? 0.28f : 0.16f)));
            }
            p.mid(String.valueOf(i), x, t + g.ch * 0.42f + size * 0.36f, p.label(size, now ? s.hero : col == 0 || col == 6 ? rest : s.ink));
            if (kept) p.c.drawCircle(x, t + g.ch * 0.84f, (1.1f + 1.3f * share(d, r, i)) * Math.min(1.5f, g.ch / 24f), VelvetPen.fill(s.accent));
            if (kept && star(d, i)) p.c.drawCircle(x + size * 0.76f, t + g.ch * 0.16f, Math.min(2.6f, g.ch * 0.09f), VelvetPen.fill(s.star));
            if (r.marks && at(d.monthDue, i) > 0) flag(p, x - size * 0.98f, t + g.ch * 0.22f, Math.min(4, g.ch * 0.14f), s.urgent, false);
        }
    }
}
