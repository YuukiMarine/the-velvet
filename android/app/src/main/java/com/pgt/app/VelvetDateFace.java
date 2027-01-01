package com.pgt.app;

import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.RectF;
import android.graphics.Shader;

import java.util.Locale;

/**
 * 「日期牌」小组件（第 48 批 b）：首页右上角那块日期牌，原样贴到壁纸上。
 *
 * 和「此刻」的区别：没有底、不裁圆角，空的地方透出壁纸；不写几点，只有游戏里那几样——
 * 日期、星期、这会儿算哪一段、天上是什么。排法、大小、颜色都是 date.css 里的数，一格对一格，一个不改；
 * 组件拉多大就整块放多大。改了首页那块，这里和 iOS 的 VelvetDateFace.swift 要跟着改。
 *
 * 只有两处和首页不同，都因为桌面上没有「屏幕右边」可以伸出去：蓝的海浪往右多画一截再淡掉，黄的胶囊右头收成圆的。
 */
final class VelvetDateFace {

    private VelvetDateFace() { }

    private static final String[] MONTHS = { "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC" };

    /** 稿子实际画到哪：左、上、右、下，单位是 date.css 里的一格 */
    private static float[] edge(int kind) {
        switch (kind) {
            case VelvetSkin.P3: return new float[] { 7, 3, 246, 71 };
            case VelvetSkin.P4: return new float[] { 0, 5, 214, 120 };
            case VelvetSkin.P5: return new float[] { -7, -4, 182, 136 };
            default: return new float[] { 0, 0, 158, 92 };
        }
    }

    static void draw(VelvetPen p, VelvetSnapshot d) {
        VelvetSkyFace.Now n = new VelvetSkyFace.Now(d, VelvetTrial.now());
        float[] e = edge(p.s.kind);
        float w = e[2] - e[0], h = e[3] - e[1], k = Math.min(p.W / w, p.H / h);
        // 蓝、黄本来就是从右边伸进来的，宽出来的时候靠右；红和自定义是一整块，放中间
        float side = p.s.kind == VelvetSkin.P3 || p.s.kind == VelvetSkin.P4 ? 1 : 0.5f;
        p.c.save();
        p.c.translate((p.W - w * k) * side - e[0] * k, (p.H - h * k) / 2 - e[1] * k);
        p.c.scale(k, k);
        switch (p.s.kind) {
            case VelvetSkin.P3: sea(p, d, n); break;
            case VelvetSkin.P4: capsule(p, n); break;
            case VelvetSkin.P5: clippings(p, n); break;
            default: plain(p, n);
        }
        p.c.restore();
    }

    private static int hex(String s) { return VelvetSkin.hex(s); }

    /** 天上是什么，一行话；天气隔了一小时以上的，写明是几点的 */
    private static String say(VelvetSkyFace.Now n) { return n.old.length() > 0 ? n.say + " · " + n.old.replace(" 的天气", "") : n.say; }

    private static Paint fitted(Paint q, String t, float room) {
        float w = q.measureText(t);
        if (w > room) q.setTextSize(q.getTextSize() * room / w);
        return q;
    }

    private static void stroke(Paint q, float w, int color) {
        q.setStyle(Paint.Style.FILL_AND_STROKE);
        q.setStrokeWidth(w);
        q.setStrokeJoin(Paint.Join.ROUND);
        q.setColor(color);
    }

    // ── 蓝粉：海浪 ──────────────────────────────────────────────────────

    /** 四张浪，从后往前：上沿、下沿，各是水位加几个正弦（振幅、几个波、相位）。DateCard.tsx 的 BACK / FOOT / MID / LOW */
    private static final float[][][] WAVES = {
        { { 18, 4.4f, 1, 0.9f, 1.8f, 2, 2 }, { 52, 2.2f, 1, 2 } },
        { { 38, 1.5f, 1, 0 }, { 65, 3.2f, 1, 3.6f, 1.7f, 2, 1 } },
        { { 25, 4.4f, 1, 3.4f, 1.5f, 3, 1 }, { 57, 2.2f, 1, 4 } },
        { { 44, 2.8f, 2, 1.2f, 1.6f, 1, 4 }, { 59, 2.2f, 1, 1, 1.5f, 2, 3 } },
    };
    private static final float SEA_W = 222, SEA_END = 246;

    private static float swell(float[] v, float x) {
        double y = v[0];
        for (int i = 1; i < v.length; i += 3) y += v[i] * Math.sin(Math.PI * 2 * v[i + 1] * (x / SEA_W) + v[i + 2]);
        return (float) y;
    }

    private static Path lap(int i) {
        Path p = new Path();
        for (float x = -6; x <= SEA_END + 6; x += 3) { if (x == -6) p.moveTo(x, swell(WAVES[i][0], x)); else p.lineTo(x, swell(WAVES[i][0], x)); }
        for (float x = SEA_END + 6; x >= -6; x -= 3) p.lineTo(x, swell(WAVES[i][1], x));
        p.close();
        return p;
    }

    /** 字外面一圈深水色的光：几圈由粗到细、由淡到浓叠出来，压在浪和壁纸上都读得清 */
    private static void lit(VelvetPen p, String t, float x, float base, Paint q, int glow, int align) {
        int ink = q.getColor();
        float[] w = { 9, 6.4f, 4.2f, 2.4f }, a = { 0.16f, 0.24f, 0.34f, 0.46f };
        for (int i = 0; i < w.length; i++) { stroke(q, w[i], VelvetSkin.alpha(glow, a[i])); write(p, t, x, base, q, align); }
        q.setStyle(Paint.Style.FILL);
        q.setColor(ink);
        write(p, t, x, base, q, align);
    }

    /** align：0 从 x 往右，1 正中，2 写到 x 为止 */
    private static void write(VelvetPen p, String t, float x, float base, Paint q, int align) {
        if (align == 0) p.left(t, x, base, q);
        else if (align == 1) p.mid(t, x, base, q);
        else p.right(t, x, base, q);
    }

    private static void sea(VelvetPen p, VelvetSnapshot d, VelvetSkyFace.Now n) {
        boolean pink = "pink".equals(d.skin());
        int[] c = VelvetSkyFace.seaInk(p.s, pink, n.shadow);
        String word = n.shadow ? "DARKHOUR" : n.dow == 0 || n.dow == 6 ? "WEEKEND" : "WEEKDAY";
        Path[] w = new Path[4];
        for (int i = 0; i < 4; i++) w[i] = lap(i);
        // 浪和泡在水里的字画在一层上，两头一起淡掉
        RectF all = new RectF(0, 0, SEA_END, 74);
        int layer = p.c.saveLayer(all, null);
        Paint t = p.show("narrow", 44, c[0], 0, 1);
        t.setTextScaleX(196 / Math.max(1, t.measureText(word)));
        p.c.drawPath(w[0], VelvetPen.fill(VelvetSkin.alpha(c[2], 0.5f)));
        p.c.drawPath(w[1], VelvetPen.fill(VelvetSkin.alpha(c[5], 0.42f)));
        p.left(word, 26, 43, t);
        p.c.drawPath(w[2], VelvetPen.fill(VelvetSkin.alpha(c[3], 0.84f)));
        p.c.save();
        p.c.clipPath(w[2]);
        t.setColor(VelvetSkin.alpha(c[1], 0.72f));
        p.left(word, 26, 43, t);
        p.c.restore();
        p.c.drawPath(w[3], VelvetPen.fill(c[4]));
        Paint m = VelvetPen.fill(Color.BLACK);
        m.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.DST_IN));
        m.setShader(new LinearGradient(0, 0, SEA_END, 0, new int[] { 0, 0, Color.BLACK, Color.BLACK, 0 }, new float[] { 0, 6.7f / SEA_END, 53.3f / SEA_END, 222f / SEA_END, 1 }, Shader.TileMode.CLAMP));
        p.c.drawRect(-12, -6, SEA_END + 12, 80, m);
        p.c.restoreToCount(layer);

        int glow = c[7], gold = hex("#ffe31a"), tri = n.dow == 0 ? hex("#f0412a") : n.dow == 6 ? hex(pink ? "#a80e5a" : "#2ea0ee") : c[8];
        // 右边一格：月亮或天气，底下数着离满月几天。几样东西都从右往左排
        String say = say(n);
        Paint sq = fitted(p.label(11, gold), say, 76);
        float sky = Math.max(35, sq.measureText(say)), cx = 222 - 13 - sky / 2, right = 222 - 12.300f - sky - 9;
        p.c.drawCircle(cx, 28.5f, 17.5f, VelvetPen.fill(gold));
        p.c.drawCircle(cx, 28.5f, 15.5f, VelvetPen.fill(c[9]));
        if (n.icon != null) VelvetSkyFace.glyph(p, n.icon, cx, 28.5f, 26, Color.WHITE, gold);
        else VelvetSkyFace.moon(p, n.phase, cx, 28.5f, 15, gold, c[9]);
        lit(p, say, cx + 0.2f, 59, sq, glow, 1);
        // 星期：一枚倒三角
        p.c.drawPath(VelvetSkyFace.poly(right - 27, 10.8f, right, 10.8f, right - 13.5f, 32.8f), VelvetPen.fill(tri));
        p.mid(VelvetMonthFace.WEEK[n.dow], right - 13.5f, 23, p.label(13, Color.WHITE));
        // 日期：大斜体，斜杠压窄一点
        Paint q = p.show("blue", 32, Color.WHITE, 0.105f, 1), bar = p.show("blue", 32, Color.WHITE, 0.105f, 0.8f);
        q.setLetterSpacing(-0.03f);
        String mo = String.valueOf(n.month), dy = String.valueOf(n.day);
        float base = 36, xd = right - 31 - q.measureText(dy), slash = bar.measureText("/"), xs = xd - 2.6f - slash - slash * 0.125f, xm = xs - 1.6f - slash * 0.125f - q.measureText(mo);
        lit(p, mo, xm, base, q, glow, 0);
        lit(p, "/", xs, base, bar, glow, 0);
        lit(p, dy, xd, base, q, glow, 0);
        lit(p, n.slot, right - 0.4f, 55.2f, p.label(14, c[6]), glow, 2);
    }

    // ── 黄：胶囊 ────────────────────────────────────────────────────────

    /** 字外面描一圈黄边（.dt4-o），再写字面 */
    private static float ringed(VelvetPen p, String t, float x, float base, Paint q, int rim, int align) {
        int ink = q.getColor();
        stroke(q, 5.2f, rim);
        write(p, t, x, base, q, align);
        q.setStyle(Paint.Style.FILL);
        q.setColor(ink);
        write(p, t, x, base, q, align);
        return q.measureText(t);
    }

    private static void capsule(VelvetPen p, VelvetSkyFace.Now n) {
        int fill = hex("#fbef08"), end = hex("#b9ad0c"), rim = hex("#fdf20a"), ink = hex("#3c3c39"), dim = hex("#33504200");
        int week = n.dow == 6 ? hex("#0d8a84") : n.dow == 0 ? hex("#d8402c") : ink;
        // 胶囊
        Path cap = VelvetPen.round(0, 9, 214, 35, 13);
        Paint g = VelvetPen.fill(fill);
        g.setShader(new LinearGradient(0, 0, 214, 0, new int[] { fill, fill, end }, new float[] { 0, 0.4f, 1 }, Shader.TileMode.CLAMP));
        p.c.drawPath(cap, g);
        p.c.save();
        p.c.clipPath(cap);
        p.c.drawPath(VelvetSkyFace.poly(168, 35, 201.300f, 9, 214, 9, 214, 35), VelvetPen.fill(dim));
        p.c.restore();
        // 四分之一圆托着时段
        Path q = new Path();
        q.moveTo(58, 40);
        q.lineTo(116, 40);
        q.lineTo(116, 84);
        q.arcTo(new RectF(58, -4, 174, 84), 90, 90);
        q.close();
        p.c.drawPath(q, VelvetPen.fill(fill));
        p.c.save();
        p.c.clipPath(q);
        p.c.drawPath(VelvetSkyFace.poly(63.2f, 84, 119.5f, 40, 116, 40, 116, 84), VelvetPen.fill(dim));
        p.c.restore();

        // 日期的描边要压住胶囊，所以先描边、后写字；斜杠小一半，坐在同一条线上
        Paint num = p.show("yday", 38, ink, 0, 1), bar = p.show("yday", 19, ink, 0, 1);
        num.setLetterSpacing(-0.02f);
        String mo = String.valueOf(n.month), dy = String.valueOf(n.day);
        float base = 35.2f, x = 20, xs = x + num.measureText(mo) + 3, xd = xs + bar.measureText("/") + 2.2f, xw = xd + num.measureText(dy) + 11;
        ringed(p, mo, x, base, num, rim, 0);
        ringed(p, "/", xs, base, bar, rim, 0);
        ringed(p, dy, xd, base, num, rim, 0);
        Paint wk = p.note(14.5f, week);
        String cj = VelvetMonthFace.WEEK[n.dow], en = VelvetSkyFace.DAYS[n.dow].substring(0, 3);
        xw += ringed(p, "（" + cj + "）", xw - 6.1f, 27.3f, wk, rim, 0) - 6.1f - 2.9f;
        ringed(p, en, xw, 27.3f, wk, rim, 0);

        Paint sl = p.note(n.slot.length() > 2 ? 18.6f : 23, ink);
        ringed(p, n.slot, 113, 65.2f + sl.getTextSize() * 0.37f, sl, rim, 2);

        // 圆盘：沿对角线分两种深浅
        float cx = 150, cy = 68;
        Path in = new Path();
        in.addCircle(cx, cy, 23.7f, Path.Direction.CW);
        Path half = VelvetSkyFace.poly(cx + 28, cy - 28, cx + 28, cy + 28, cx - 28, cy + 28);
        p.c.drawCircle(cx, cy, 28, VelvetPen.fill(fill));
        p.c.drawCircle(cx, cy, 23.5f, VelvetPen.fill(hex("#42423f")));
        p.c.save();
        p.c.clipPath(in);
        p.c.drawPath(half, VelvetPen.fill(hex("#33332f")));
        if (n.icon != null) VelvetSkyFace.glyph(p, n.icon, cx, cy, 38, hex("#e9e9e4"), hex("#ff9d0a"));
        else VelvetSkyFace.moon(p, n.phase, cx, cy, 15, hex("#ffe600"), hex("#6b6a62"));
        // 图形的右下半边暗一档
        p.c.clipPath(half);
        if (n.icon != null) VelvetSkyFace.glyph(p, n.icon, cx, cy, 38, hex("#b6b6b2"), hex("#c77a08"));
        else VelvetSkyFace.moon(p, n.phase, cx, cy, 15, hex("#c7b300"), hex("#53534c"));
        p.c.restore();

        // 说明：一枚四角星，一行字，写到右边为止
        String say = say(n);
        Paint s = fitted(p.note(12.5f, ink), say, 150);
        float w = s.measureText(say), sx = 190 - w - 5 - 7.5f;
        ringed(p, say, 190 - w, 114.7f, s, rim, 0);
        p.c.drawCircle(sx, 109.7f, 7.5f, VelvetPen.fill(rim));
        p.c.drawPath(VelvetPen.star(sx, 109.7f, 5, 4, 0.34f, 0), VelvetPen.fill(ink));
    }

    // ── 红：叠着贴的剪字 ────────────────────────────────────────────────

    private static void clippings(VelvetPen p, VelvetSkyFace.Now n) {
        // 后面那张白纸：月亮或天气
        p.c.drawPath(VelvetSkyFace.poly(98, 12, 173.4f, 0, 180, 36, 106.2f, 50), VelvetPen.fill(Color.WHITE));
        if (n.icon != null) VelvetSkyFace.glyph(p, n.icon, 153, 23, 34, Color.BLACK, Color.BLACK);
        else { VelvetSkyFace.moon(p, n.phase, 153, 23, 17, Color.WHITE, Color.BLACK); p.c.drawCircle(153, 23, 15.5f, VelvetPen.line(Color.BLACK, 3)); }
        String say = say(n);
        Paint q = fitted(p.note(11.5f, Color.WHITE), say, 84);
        q.setLetterSpacing(0.02f);
        float w = q.measureText(say) + 16, x0 = 178 - w;
        p.c.save();
        p.c.rotate(-9, 178 - w / 2, 117.3f);
        p.c.drawPath(VelvetSkyFace.poly(x0, 110.2f, 178 - w * 0.02f, 108, 178, 125.1f, x0 + w * 0.03f, 126.6f), VelvetPen.fill(Color.BLACK));
        p.left(say, x0 + 8, 121.2f, q);
        p.c.restore();

        p.c.save();
        p.c.rotate(-13, 72, 81.6f);
        for (int i = 0; i < 4; i++) cut(p, n, i);
        p.c.restore();

        // 时段：斜贴的一条白纸
        Paint sl = p.label(19, Color.BLACK);
        float sw = sl.measureText(n.slot) + 18;
        p.c.save();
        p.c.rotate(-19, 2 + sw / 2, 114.5f);
        p.c.drawPath(VelvetSkyFace.poly(2, 102.6f, 2 + sw, 101, 2 + sw * 0.97f, 128, 2 + sw * 0.03f, 126.4f), VelvetPen.fill(Color.WHITE));
        p.left(n.slot, 11.2f, 122.2f, sl);
        p.c.restore();
    }

    /** 同一组字印四遍：最外一圈白、一圈黑、星期那圈白（周六青、周日红）、字面。相邻的描边连成一整块，不会互相咬掉 */
    private static void cut(VelvetPen p, VelvetSkyFace.Now n, int pass) {
        int c = pass == 0 || pass == 2 ? Color.WHITE : Color.BLACK, lip = n.dow == 6 ? hex("#12e6f5") : n.dow == 0 ? hex("#ff2a2a") : Color.WHITE;
        float big = pass == 0 ? 17 : pass == 1 ? 10 : 0, small = pass == 0 ? 14 : pass == 1 ? 9 : pass == 2 ? 4.5f : 0, pad = pass == 0 ? 7 : pass == 1 ? 3.5f : 0;
        if (pass < 3) {
            Paint m = p.show("yellow", 38, c, 0.249f, 1), d = p.show("red", 63, c, 0, 0.9f);
            d.setLetterSpacing(-0.035f);
            print(p, String.valueOf(n.month), 4.1f, 60.1f, m, big);
            print(p, String.valueOf(n.day), 50, 62.1f, d, big);
            p.c.save();
            p.c.rotate(-16, 29, 65.25f);
            p.c.drawRect(6 - pad, 63 - pad, 52 + pad, 67.5f + pad, VelvetPen.fill(c));
            p.c.restore();
        }
        ransom(p, VelvetSkyFace.DAYS[n.dow], VelvetMonthFace.WEEK[n.dow], pass == 2 ? lip : c, small);
    }

    private static void print(VelvetPen p, String t, float x, float base, Paint q, float edge) {
        if (edge > 0) { q.setStyle(Paint.Style.FILL_AND_STROKE); q.setStrokeWidth(edge); q.setStrokeJoin(Paint.Join.MITER); }
        p.left(t, x, base, q);
    }

    private static final String[] FACES = { "slab", "narrow", "red", "yellow", "slab" };
    private static final float[] TALL = { 0.94f, 1.02f, 0.86f, 1.06f, 1 };
    private static final boolean[] LOW = { true, false, true, false, false };

    /** 勒索信字的随机数：由词本身算出来，和网页端（p5r/Ransom.tsx）逐个字母一样 */
    private static final class Dice {
        private int h = (int) 2166136261L;
        Dice(String t) { for (int i = 0; i < t.length(); i++) h = (h ^ t.charAt(i)) * 16777619; }
        double roll() { h = (h ^ (h >>> 15)) * (int) 2246822507L; h = (h ^ (h >>> 13)) * (int) 3266489909L; h ^= h >>> 16; return (h & 0xffffffffL) / 4294967296.0; }
    }

    private static void ransom(VelvetPen p, String en, String cj, int color, float edge) {
        Dice r = new Dice(en);
        float fs = Math.min(20, 126 / (en.length() * 0.7f + 1.15f)), x = 46.2f, base = 66.5f + fs * 1.06f;
        int last = -1;
        for (int i = 0; i < en.length(); i++) {
            int f = (int) (r.roll() * FACES.length);
            if (f == last) f = (f + 1) % FACES.length;
            last = f;
            boolean small = LOW[f] && i > 0 && r.roll() < 0.42;
            if (i > 0) r.roll(); // 网页那边这里掷一次「要不要连纸剪下来」，日期牌上都不要
            String ch = small ? en.substring(i, i + 1).toLowerCase(Locale.US) : en.substring(i, i + 1);
            float size = Math.round(TALL[f] * (i == 0 ? 1.22 : 0.9 + r.roll() * 0.24) * 100) / 100f * fs;
            float dy = (float) ((r.roll() - 0.5) * 0.14) * size, turn = (float) ((r.roll() - 0.5) * 11);
            Paint q = p.show(FACES[f], size, color, 0, 1);
            float w = q.measureText(ch);
            x += size * 0.012f;
            p.c.save();
            p.c.translate(0, dy);
            p.c.rotate(turn, x + w / 2, base - size * 0.35f);
            print(p, ch, x, base, q, edge);
            p.c.restore();
            x += w + size * 0.012f;
        }
        float size = fs * 0.95f;
        Paint q = p.label(size, color);
        x += size * 0.18f;
        p.c.save();
        p.c.rotate(7, x + size / 2, base - size * 0.35f);
        print(p, cj, x - 0.7f, base - size * 0.05f, q, edge);
        p.c.restore();
    }

    // ── 自定义：首页那张卡右上角的「25 / DEC / FRI」 ───────────────────

    private static void plain(VelvetPen p, VelvetSkyFace.Now n) {
        VelvetSkin s = p.s;
        int paper = s.dark ? VelvetSkin.mix(s.bg, Color.BLACK, 0.1f) : Color.WHITE, ink = s.ink, gold = s.dark ? hex("#ffe9a8") : hex("#f8d778"), tint = VelvetSkin.mix(s.bg, s.accent, s.dark ? 0.3f : 0.16f), shade = VelvetSkin.mix(tint, s.ink, s.dark ? 0.22f : 0.18f);
        String day = String.valueOf(n.day), mo = MONTHS[n.month - 1], wk = VelvetSkyFace.DAYS[n.dow].substring(0, 3), say = say(n);
        Paint big = p.label(66, ink), sm = p.label(19, ink), t = p.label(13.5f, s.onAccent), q = fitted(p.note(12, ink), say, 84);
        float x = 7, w = big.measureText(day), rx = x + w + 9, sw = t.measureText(n.slot) + 15;
        // 先把整块的白边印出来，再印字：贴纸那样
        for (int pass = 0; pass < 2; pass++) {
            boolean back = pass == 0;
            sticker(p, day, x, 55, big, back ? 11 : 0, back ? paper : ink);
            sticker(p, mo, rx, 24, sm, back ? 9 : 0, back ? paper : ink);
            sticker(p, wk, rx, 45, sm, back ? 9 : 0, back ? paper : n.dow == 0 ? hex("#e5484d") : n.dow == 6 ? s.accent : VelvetSkin.mix(ink, paper, 0.35f));
            sticker(p, say, 32, 82, q, back ? 8 : 0, back ? paper : ink);
            p.c.drawCircle(17, 78, back ? 14.5f : 11, VelvetPen.fill(back ? paper : tint));
            p.c.drawPath(VelvetPen.round(rx - (back ? 4 : 0), 52 - (back ? 4 : 0), rx + sw + (back ? 4 : 0), 70 + (back ? 4 : 0), back ? 13 : 9), VelvetPen.fill(back ? paper : s.accent));
        }
        p.left(n.slot, rx + 7.5f, 66, t);
        if (n.icon != null) VelvetSkyFace.glyph(p, n.icon, 17, 78, 17, s.dark ? s.ink : VelvetSkin.mix(s.accent, Color.BLACK, 0.12f), gold);
        else VelvetSkyFace.moon(p, n.phase, 17, 78, 7.6f, gold, shade);
    }

    private static void sticker(VelvetPen p, String t, float x, float base, Paint q, float edge, int color) {
        q.setColor(color);
        q.setStyle(edge > 0 ? Paint.Style.FILL_AND_STROKE : Paint.Style.FILL);
        q.setStrokeWidth(edge);
        q.setStrokeJoin(Paint.Join.ROUND);
        p.left(t, x, base, q);
    }
}
