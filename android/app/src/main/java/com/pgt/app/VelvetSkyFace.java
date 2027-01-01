package com.pgt.app;

import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;

import java.util.Calendar;
import java.util.Locale;

/**
 * 「此刻」小组件（第 47 批 e）：几点、几号、周几、这会儿算哪一段、天上是什么——首页右上角那块日期牌搬到桌面上
 * （components/home/DateCard.tsx、date.css），形状和颜色都取自那里：
 *   蓝粉  海浪从右边漫过来，WEEKDAY / WEEKEND 泡在水里；月亮旁边数着离满月的天数；影时间里整块变绿
 *   黄    胶囊从右边伸进来，四分之一圆托着时段，圆盘里是月亮或天气，背后一片天
 *   红    月、日、星期是叠着贴的剪字，天画在后面那张白纸上，时段另贴一条
 *   自定义 圆角卡
 *
 * 【时间】图上不画，只留好位置（Spot）：由桌面自己走字的 TextClock 写（VelvetWidgetMoment），不用每分钟叫醒手机。
 * 【时段、月相】按手机的钟自己算，和 App 同一套规则（utils/dayTime.ts、utils/moonPhase.ts）；换段的那一刻由 VelvetWidgetClock 催一次重画。
 * 【天气】App 取到时带过来的。首页那块点成「月相」的、没配天气的、隔了六小时以上的，都画月亮；隔了一小时以上的写明是几点的。
 */
final class VelvetSkyFace {

    private VelvetSkyFace() { }

    /** 出图测试用：把这几个字按真机上的位置写进图里 */
    static String preview;

    // ── 此刻 ────────────────────────────────────────────────────────────

    private static final long HOUR = 3600000L;
    private static final String[] MOONS = { "新月", "娥眉月", "上弦月", "盈凸月", "满月", "亏凸月", "下弦月", "残月" };
    private static final String[] DAYS = { "SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY" };
    /** 一天分成几段：从几点起 */
    private static final int[] SLOT_AT = { 0, 5, 9, 12, 14, 17, 19, 22 };
    private static final String[] SLOT = { "深夜", "清晨", "上午", "中午", "下午", "傍晚", "夜晚", "深夜" };

    static String slotOf(int hour) {
        int i = SLOT_AT.length - 1;
        while (hour < SLOT_AT[i]) i--;
        return SLOT[i];
    }

    /** 下一次要换样子的时刻：换时段、影时间开关。正点那一分钟内到就行 */
    static long nextTurn(VelvetSnapshot d, long now) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 5);
        c.set(Calendar.MILLISECOND, 0);
        for (int i = 0; i < 25; i++) {
            c.add(Calendar.HOUR_OF_DAY, 1);
            int h = c.get(Calendar.HOUR_OF_DAY);
            if (d.shadowDays.length > 0 && (h == d.shadowFrom || h == d.shadowTo)) break;
            boolean turn = false;
            for (int s : SLOT_AT) turn |= s == h;
            if (turn) break;
        }
        long at = c.getTimeInMillis();
        // 天气放久了要写明是几点的，再久就换回月亮
        if (d.skyIcon != null) for (long t : new long[] { d.skyAt + HOUR, d.skyAt + 6 * HOUR }) if (t > now && t < at) at = t + 1000;
        return at;
    }

    /** 画的时候要知道的几样 */
    private static final class Now {
        final int month, day, dow;
        final String slot;
        /** 影时间 */
        final boolean shadow;
        final double phase;
        /** 天气；null = 画月亮 */
        final String icon;
        /** 一行的说法、大一点的那个词、旧了的话是几点的 */
        final String say, old;

        Now(VelvetSnapshot d, long at) {
            Calendar c = Calendar.getInstance();
            c.setTimeInMillis(at);
            month = c.get(Calendar.MONTH) + 1;
            day = c.get(Calendar.DAY_OF_MONTH);
            dow = c.get(Calendar.DAY_OF_WEEK) - 1;
            int h = c.get(Calendar.HOUR_OF_DAY);
            shadow = dark(d, dow, h);
            slot = shadow ? "影时间" : slotOf(h);
            c.set(Calendar.HOUR_OF_DAY, 12);
            c.set(Calendar.MINUTE, 0);
            c.set(Calendar.SECOND, 0);
            phase = VelvetMonthFace.phaseAt(c.getTimeInMillis());
            long age = at - d.skyAt;
            boolean w = d.skyIcon != null && d.skyAt > 0 && age >= -HOUR && age < 6 * HOUR;
            icon = w ? d.skyIcon : null;
            if (w) {
                say = (d.skyText.length() > 0 ? d.skyText + " " : "") + d.skyTemp + "°";
                Calendar t = Calendar.getInstance();
                t.setTimeInMillis(d.skyAt);
                old = age > HOUR ? String.format(Locale.US, "%d:%02d 的天气", t.get(Calendar.HOUR_OF_DAY), t.get(Calendar.MINUTE)) : "";
            } else {
                int pct = (int) Math.round((1 - Math.cos(2 * Math.PI * phase)) / 2 * 100);
                int kind = d.skin().equals("blue") || d.skin().equals("pink") ? VelvetSkin.P3 : 0, left = daysToFull(at);
                boolean half = Math.round(phase * 8) % 4 == 2;
                say = kind == VelvetSkin.P3 && isWater(d) ? (left == 0 ? "FULL" : half ? "HALF " + left : "LIMIT " + left) : MOONS[(int) Math.round(phase * 8) % 8] + " " + pct + "%";
                old = "";
            }
        }
    }

    static String spoken(VelvetSnapshot d) {
        Now n = new Now(d, VelvetTrial.now());
        return n.month + " 月 " + n.day + " 日，星期" + VelvetMonthFace.WEEK[n.dow] + "，" + n.slot + "，" + (n.icon != null ? n.say : MOONS[(int) Math.round(n.phase * 8) % 8]);
    }

    private static boolean isWater(VelvetSnapshot d) { return "blue".equals(d.skin()) || "pink".equals(d.skin()); }

    /** constants 里的 isInShadowTime：同日窗口，或者跨夜窗口（凌晨算前一天的） */
    static boolean dark(VelvetSnapshot d, int dow, int h) {
        if (d.shadowDays.length == 0) return false;
        int s = d.shadowFrom, e = d.shadowTo;
        if (s < e) return has(d.shadowDays, dow) && h >= s && h < e;
        return h >= s && has(d.shadowDays, dow) || h < e && has(d.shadowDays, (dow + 6) % 7);
    }

    private static boolean has(int[] v, int x) {
        for (int i : v) if (i == x) return true;
        return false;
    }

    /** 离下一次满月还有几天，当天是 0（utils/moonPhase.ts 的 daysToFullMoon） */
    static int daysToFull(long at) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(at);
        for (int i = 0; i < 32; i++) {
            if (VelvetMonthFace.quarter(c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH)) == 2) return i;
            c.add(Calendar.DAY_OF_MONTH, 1);
        }
        return 0;
    }

    // ── 时间写在哪 ──────────────────────────────────────────────────────

    /** 时间的左端、基线、字号（单位：格）和颜色、斜几度、横着压多少。TextClock 照着摆 */
    static final class Spot {
        final String face;
        final float x, base, size, turn, wide;
        final int color;
        Spot(String face, float x, float base, float size, float turn, float wide, int color) { this.face = face; this.x = x; this.base = base; this.size = size; this.turn = turn; this.wide = wide; this.color = color; }
    }

    /** 红的那几个字斜着写：角度、横压的比例写死在布局里（widget_velvet_moment.xml），这里的数要和它一样 */
    static final float RED_TURN = -5, RED_WIDE = 0.74f;

    static Spot spot(VelvetSkin s, VelvetFaces.Box b) {
        float H = b.H;
        switch (s.kind) {
            case VelvetSkin.P3: return b.strip ? new Spot("blue", 12, H / 2 + 18, 50, 0, 1, Color.WHITE) : b.square ? new Spot("blue", 9, H * 0.5f + 19, 45, 0, 1, Color.WHITE) : new Spot("blue", 13, H - 21, 72, 0, 1, Color.WHITE);
            case VelvetSkin.P4: {
                int ink = VelvetSkin.hex(s.dark ? "#fff7d0" : "#2f2f2b");
                return b.strip ? new Spot("ynum", 14, H / 2 + 17, 48, 0, 1, ink) : b.square ? new Spot("ynum", 11, H * 0.5f + 17, 47, 0, 1, ink) : new Spot("ynum", 15, H * 0.5f + 42, 61, 0, 1, ink);
            }
            case VelvetSkin.P5: return b.strip ? new Spot("red", 13, H / 2 + 22, 46, RED_TURN, RED_WIDE, Color.WHITE) : b.square ? new Spot("red", 11, H - 12, 41, RED_TURN, RED_WIDE, Color.WHITE) : new Spot("red", 13, H * 0.5f + 32, 51, RED_TURN, RED_WIDE, Color.WHITE);
            default: return b.strip ? new Spot("heavy", 14, H / 2 + 17, 47, 0, 1, s.ink) : b.square ? new Spot("heavy", 12, H * 0.5f + 18, 46, 0, 1, s.ink) : new Spot("heavy", 15, H * 0.5f + 32, 66, 0, 1, s.ink);
        }
    }

    static void draw(VelvetPen p, VelvetSnapshot d, VelvetFaces.Box b) {
        Now n = new Now(d, VelvetTrial.now());
        switch (p.s.kind) {
            case VelvetSkin.P3: water(p, d, n, b); break;
            case VelvetSkin.P4: capsule(p, n, b); break;
            case VelvetSkin.P5: clippings(p, n, b); break;
            default: card(p, n, b);
        }
        if (preview != null) {
            Spot q = spot(p.s, b);
            p.c.save();
            if (q.turn != 0) p.c.rotate(q.turn, q.x, q.base);
            p.left(preview, q.x, q.base, p.show(q.face, q.size, q.color, 0, q.wide));
            p.c.restore();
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

    /** 字外面描一圈再写字面。w = 描多宽（两边各一半） */
    private static float ring(VelvetPen p, String t, float x, float base, Paint face, int color, float w, int align) {
        Paint o = new Paint(face);
        o.setStyle(Paint.Style.STROKE);
        o.setStrokeWidth(w);
        o.setStrokeJoin(Paint.Join.ROUND);
        o.setColor(color);
        if (align == 0) { p.left(t, x, base, o); return p.left(t, x, base, face); }
        if (align == 1) { p.mid(t, x, base, o); p.mid(t, x, base, face); return x; }
        p.right(t, x, base, o);
        return p.right(t, x, base, face);
    }

    // ── 圆盘里的东西 ────────────────────────────────────────────────────

    private static void moon(VelvetPen p, double phase, float cx, float cy, float r, int lit, int shade) {
        p.c.drawCircle(cx, cy, r, VelvetPen.fill(shade));
        float rx = (float) Math.max(0.01, Math.abs(Math.cos(2 * Math.PI * phase)) * r);
        boolean waxing = phase < 0.5, gibbous = phase > 0.25 && phase < 0.75;
        Path q = new Path();
        q.moveTo(cx, cy - r);
        q.arcTo(new RectF(cx - r, cy - r, cx + r, cy + r), -90, waxing ? 180 : -180);
        q.arcTo(new RectF(cx - rx, cy - r, cx + rx, cy + r), 90, gibbous == waxing ? 180 : -180);
        q.close();
        p.c.drawPath(q, VelvetPen.fill(lit));
    }

    /** 云（WeatherGlyph.tsx 的 CLOUD，32 格一幅） */
    private static void cloud(VelvetPen p, float dx, float dy, float k, int ink) {
        p.c.save();
        p.c.translate(dx, dy);
        p.c.scale(k, k);
        Paint f = VelvetPen.fill(ink);
        p.c.drawCircle(9, 17, 5, f);
        p.c.drawCircle(15.9f, 14, 6.6f, f);
        p.c.drawCircle(22.7f, 16.7f, 5.35f, f);
        p.c.drawRect(9, 15, 22.7f, 22, f);
        p.c.restore();
    }

    private static void dash(VelvetPen p, float x1, float y1, float x2, float y2, int c, float w) { p.c.drawLine(x1, y1, x2, y2, VelvetPen.line(c, w)); }

    /** 天气图形：和 App 里同一套（components/sky/WeatherGlyph.tsx） */
    static void glyph(VelvetPen p, String icon, float cx, float cy, float size, int ink, int hot) {
        p.c.save();
        p.c.translate(cx - size / 2, cy - size / 2);
        p.c.scale(size / 32f, size / 32f);
        switch (icon) {
            case "clear-day":
                for (int i = 0; i < 8; i++) { double a = i * Math.PI / 4; dash(p, 16 + (float) Math.cos(a) * 9.5f, 16 + (float) Math.sin(a) * 9.5f, 16 + (float) Math.cos(a) * 13.5f, 16 + (float) Math.sin(a) * 13.5f, hot, 2.4f); }
                p.c.drawCircle(16, 16, 7, VelvetPen.fill(hot));
                break;
            case "clear-night": {
                // 两圆相减的月牙
                Path m = new Path();
                m.moveTo(22.4f, 21.6f);
                m.cubicTo(18.5f, 26.3f, 11.4f, 26.2f, 8.1f, 21);
                m.cubicTo(4.4f, 14.8f, 9.2f, 6.2f, 18.6f, 6.6f);
                m.cubicTo(13.4f, 11.2f, 15.2f, 20.2f, 22.4f, 21.6f);
                m.close();
                p.c.drawPath(m, VelvetPen.fill(ink));
                p.c.drawPath(VelvetPen.star(25, 12, 4.2f, 4, 0.34f, 0), VelvetPen.fill(hot));
                break;
            }
            case "partly": p.c.drawCircle(21.5f, 11, 5.4f, VelvetPen.fill(hot)); cloud(p, -1.5f, 2.5f, 0.94f, ink); break;
            case "cloudy": cloud(p, 3, -3, 0.72f, hot); cloud(p, 0, 2, 1, ink); break;
            case "overcast": cloud(p, 2, -3.5f, 0.8f, VelvetSkin.alpha(ink, 0.62f)); cloud(p, -1, 2.5f, 0.94f, ink); break;
            case "rain": {
                cloud(p, 0, -3, 0.94f, ink);
                float[] x = { 9.5f, 16, 22.5f };
                for (int i = 0; i < 3; i++) dash(p, x[i], 22 + (i == 1 ? 0 : 1), x[i] - 2, 28 + (i == 1 ? 0 : 1), hot, 2.4f);
                break;
            }
            case "heavy-rain": {
                cloud(p, 0, -4, 0.94f, ink);
                float[] x = { 8, 12.5f, 17, 21.5f, 26 };
                for (int i = 0; i < 5; i++) dash(p, x[i], 20 + (i % 2) * 1.5f, x[i] - 2.4f, 28 + (i % 2) * 1.5f, hot, 2.2f);
                break;
            }
            case "thunder": cloud(p, 0, -4.5f, 0.94f, ink); p.c.drawPath(poly(17.5f, 18, 11, 26.5f, 15.6f, 26.5f, 13.8f, 32, 21, 23, 16.2f, 23), VelvetPen.fill(hot)); break;
            case "snow": {
                cloud(p, 0, -4, 0.94f, ink);
                float[] at = { 10, 25, 16, 27.5f, 22, 25 };
                for (int i = 0; i < 6; i += 2) {
                    float x = at[i], y = at[i + 1];
                    dash(p, x - 3, y, x + 3, y, hot, 1.9f); dash(p, x, y - 3, x, y + 3, hot, 1.9f);
                    dash(p, x - 2.1f, y - 2.1f, x + 2.1f, y + 2.1f, hot, 1.9f); dash(p, x - 2.1f, y + 2.1f, x + 2.1f, y - 2.1f, hot, 1.9f);
                }
                break;
            }
            case "fog": cloud(p, 0, -5, 0.9f, ink); for (int i = 0; i < 3; i++) dash(p, 5 + i * 1.5f, 22 + i * 4, 27 - i * 1.5f, 22 + i * 4, hot, 2.4f); break;
            case "haze": p.c.drawCircle(16, 13, 6, VelvetPen.fill(hot)); for (int i = 0; i < 3; i++) dash(p, 4 + i * 2, 22 + i * 4, 28 - i * 2, 22 + i * 4, ink, 2.6f); break;
            case "wind": {
                Path a = new Path(), b = new Path();
                a.moveTo(3, 11); a.lineTo(19, 11); a.cubicTo(24.4f, 11, 24.4f, 3, 19, 3); a.cubicTo(16.8f, 3, 15, 4.8f, 15, 7);
                b.moveTo(3, 18); b.lineTo(23, 18); b.cubicTo(27.6f, 18, 27.6f, 24.8f, 23, 24.8f); b.cubicTo(21.1f, 24.8f, 19.6f, 23.3f, 19.6f, 21.4f);
                p.c.drawPath(a, VelvetPen.line(ink, 2.6f)); p.c.drawPath(b, VelvetPen.line(hot, 2.6f)); dash(p, 3, 25, 14, 25, ink, 2.6f);
                break;
            }
            default: // 认不出来：温度计，不画问号
                p.c.drawPath(VelvetPen.round(13, 4, 19, 21, 3), VelvetPen.fill(ink));
                p.c.drawCircle(16, 24, 6, VelvetPen.fill(hot));
                p.c.drawPath(VelvetPen.round(14.6f, 9, 17.4f, 22, 1.4f), VelvetPen.fill(hot));
        }
        p.c.restore();
    }

    // ── 蓝粉：海浪 ──────────────────────────────────────────────────────

    /** 四张浪，从后往前：水位、起伏（振幅、几个波、相位），上沿和下沿。和 DateCard 的 BACK / FOOT / MID / LOW 同一份数 */
    private static final float[][][] WAVES = {
        { { 18, 4.4f, 1, 0.9f, 1.8f, 2, 2 }, { 52, 2.2f, 1, 2 } },
        { { 38, 1.5f, 1, 0 }, { 65, 3.2f, 1, 3.6f, 1.7f, 2, 1 } },
        { { 25, 4.4f, 1, 3.4f, 1.5f, 3, 1 }, { 57, 2.2f, 1, 4 } },
        { { 44, 2.8f, 2, 1.2f, 1.6f, 1, 4 }, { 59, 2.2f, 1, 1, 1.5f, 2, 3 } },
    };

    private static float swell(float[] v, float u) {
        double y = v[0];
        for (int i = 1; i < v.length; i += 3) y += v[i] * Math.sin(Math.PI * 2 * v[i + 1] * u + v[i + 2]);
        return (float) y;
    }

    private static Path lap(int i, float x0, float w, float y0, float ky) {
        Path p = new Path();
        int n = 40;
        for (int j = 0; j <= n; j++) { float u = j / (float) n, x = x0 - 4 + (w + 8) * u, y = y0 + swell(WAVES[i][0], u) * ky; if (j == 0) p.moveTo(x, y); else p.lineTo(x, y); }
        for (int j = n; j >= 0; j--) { float u = j / (float) n; p.lineTo(x0 - 4 + (w + 8) * u, y0 + swell(WAVES[i][1], u) * ky); }
        p.close();
        return p;
    }

    /** 字、字泡在水里的亮面、四张浪、时段、描边、星期那块、月亮暗面 */
    private static int[] seaInk(VelvetSkin s, boolean pink, boolean shadow) {
        String[] v = shadow ? new String[] { "#043a10", "#b6ff5c", "#6dff39", "#27d41c", "#0b7d16", "#14a51f", "#b6ff7a", "#033a0a", "#0a0f33", "#12163f" }
            : pink && s.dark ? new String[] { "#38082a", "#ff8cc4", "#c63a83", "#a02468", "#7a1550", "#b33a7c", "#ffd9ea", "#2c0718", "#2a0418", "#2a0818" }
            : pink ? new String[] { "#6d0d42", "#ffb0d6", "#ff7db8", "#ff4d9d", "#d9156b", "#ff8cc4", "#ffe9f4", "#8f0c55", "#3a0524", "#3a0a24" }
            : s.dark ? new String[] { "#06302e", "#43e39a", "#1fae8a", "#0f8a6c", "#08604f", "#17907a", "#a8ffd2", "#03251f", "#04231f", "#0a2a2a" }
            : new String[] { "#101a68", "#3fc6ff", "#4b86ff", "#1c5cff", "#0a2cff", "#2f63ff", "#3ff0ff", "#0422c8", "#0a0f33", "#12163f" };
        int[] c = new int[v.length];
        for (int i = 0; i < v.length; i++) c[i] = hex(v[i]);
        return c;
    }

    private static void water(VelvetPen p, VelvetSnapshot d, Now n, VelvetFaces.Box b) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H;
        int[] c = seaInk(s, "pink".equals(d.skin()), n.shadow);
        if (n.shadow) {
            // 影时间：底也是绿的
            Paint g = VelvetPen.fill(Color.BLACK);
            g.setShader(new LinearGradient(0, 0, 0, H, hex("#1c9a2a"), hex("#04260b"), Shader.TileMode.CLAMP));
            p.c.drawRect(0, 0, W, H, g);
        } else VelvetScene.sea(p, false);
        float y0 = b.strip ? 1 : H * 0.26f, ky = (H - y0) / (b.strip ? 68f : 70f), wx = b.strip ? 118 : b.square ? 8 : 62, ww = W - wx + (b.strip ? 2 : 4);
        String word = n.shadow ? "DARKHOUR" : n.dow == 0 || n.dow == 6 ? "WEEKEND" : "WEEKDAY";
        float[] alpha = { 0.5f, 0.42f, 0.84f, 1 };
        Path[] w = new Path[4];
        for (int i = 0; i < 4; i++) w[i] = lap(i, 0, W, y0, ky);
        Paint t = p.show("narrow", 40 * ky * 1.1f, c[0], 0, 1);
        t.setTextScaleX(ww / Math.max(1, t.measureText(word)));
        float base = y0 + 43 * ky;
        p.c.drawPath(w[0], VelvetPen.fill(VelvetSkin.alpha(c[2], alpha[0])));
        p.c.drawPath(w[1], VelvetPen.fill(VelvetSkin.alpha(c[5], alpha[1])));
        p.left(word, wx, base, t);
        p.c.drawPath(w[2], VelvetPen.fill(VelvetSkin.alpha(c[3], alpha[2])));
        p.c.save();
        p.c.clipPath(w[2]);
        t.setColor(VelvetSkin.alpha(c[1], 0.50f));
        p.left(word, wx, base, t);
        p.c.restore();
        p.c.drawPath(w[3], VelvetPen.fill(c[4]));

        int tri = n.dow == 0 ? hex("#f0412a") : n.dow == 6 ? ("pink".equals(d.skin()) ? hex("#a80e5a") : hex("#2ea0ee")) : c[8], glow = VelvetSkin.alpha(c[7], 0.72f), gold = hex("#ffe31a");
        String date = n.month + "/" + n.day;
        if (b.strip) {
            float e = ring(p, date, 168, H / 2 - 4, p.show("blue", 27, Color.WHITE, 0.05f, 1), glow, 4, 0) + 5;
            tile(p, n, e, H / 2 - 27, 21, tri);
            ring(p, n.slot, 169, H / 2 + 18, p.label(14, c[6]), glow, 4, 0);
            orb(p, n, W - 41, H / 2 - 9, 17.5f, gold, c[9], Color.WHITE, 2.4f);
            ring(p, n.say, W - 41, H / 2 + 24, fitted(p.label(11, gold), n.say, 74), glow, 3.6f, 1);
        } else if (b.square) {
            float e = ring(p, date, 11, 34, p.show("blue", 29, Color.WHITE, 0.05f, 1), glow, 4, 0) + 5;
            tile(p, n, e, 11, 21, tri);
            float y = H - 27;
            orb(p, n, 27, y, 14, gold, c[9], Color.WHITE, 2.2f);
            ring(p, n.say, 48, y - 1, fitted(p.label(13, gold), n.say, W - 58), glow, 4, 0);
            ring(p, n.old.length() > 0 ? n.old : n.slot, 48, y + 14, p.label(n.old.length() > 0 ? 9.5f : 11.5f, c[6]), glow, 3.4f, 0);
        } else {
            float e = ring(p, date, 14, 47, p.show("blue", 43, Color.WHITE, 0.05f, 1), glow, 5, 0) + 7;
            tile(p, n, e, 14, 29, tri);
            ring(p, n.slot, e + 37, 46, p.label(17, c[6]), glow, 5, 0);
            orb(p, n, W - 52, 48, 27, gold, c[9], Color.WHITE, 3);
            ring(p, n.say, W - 52, 96, fitted(p.label(14, gold), n.say, 92), glow, 5, 1);
            if (n.old.length() > 0) ring(p, n.old, W - 52, 110, p.label(9.5f, Color.WHITE), glow, 4, 1);
        }
    }

    private static Paint fitted(Paint p, String t, float room) {
        float w = p.measureText(t);
        if (w > room) p.setTextSize(p.getTextSize() * room / w);
        return p;
    }

    /** 星期：一枚倒三角，里面一个字 */
    private static void tile(VelvetPen p, Now n, float x, float y, float w, int color) {
        p.c.drawPath(poly(x, y, x + w, y, x + w / 2, y + w * 0.82f), VelvetPen.fill(color));
        p.mid(VelvetMonthFace.WEEK[n.dow], x + w / 2, y + w * 0.47f, p.label(w * 0.48f, Color.WHITE));
    }

    /** 一圈边、里面是月亮或天气 */
    private static void orb(VelvetPen p, Now n, float cx, float cy, float r, int rim, int shade, int ink, float w) {
        p.c.drawCircle(cx, cy, r, VelvetPen.fill(shade));
        if (n.icon != null) glyph(p, n.icon, cx, cy, r * 1.44f, ink, rim);
        else moon(p, n.phase, cx, cy, r - w * 1.1f, rim, shade);
        p.c.drawCircle(cx, cy, r, VelvetPen.line(rim, w));
    }

    // ── 黄：胶囊 ────────────────────────────────────────────────────────

    private static void capsule(VelvetPen p, Now n, VelvetFaces.Box b) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H;
        int fill = hex("#fbef08"), end = hex("#b9ad0c"), rim = hex("#fdf20a"), ink = hex("#3c3c39"), disc = hex("#42423f"), disc2 = hex("#33332f"), moon = hex("#ffe600"), shade = hex("#6b6a62"), dim = hex("#33504200");
        int week = n.dow == 6 ? hex("#0d8a84") : n.dow == 0 ? hex("#d8402c") : ink;
        // 底：黄，几道同心的深一点的弧，右边一只圆窗露出天
        p.c.drawColor(s.bg);
        Paint a = VelvetPen.line(s.veil, b.strip ? 12 : 17);
        p.c.drawCircle(6, H + 6, H * 0.52f, a);
        p.c.drawCircle(6, H + 6, H * 0.78f, a);
        float cx = W - (b.strip ? 46 : b.square ? 12 : 74), cy = b.strip ? H * 0.58f : b.square ? H - 2 : H * 0.42f, r = b.strip ? 64 : b.square ? 50 : 112;
        sky(p, cx, cy, r);

        String date = n.month + "/" + n.day, en = DAYS[n.dow].substring(0, 3);
        Paint num = p.show("ynum", b.strip ? 28 : b.square ? 32 : 36, ink, 0, 1);
        float x0 = b.strip ? 162 : b.square ? 16 : 120, top = b.strip ? 9 : b.square ? 13 : 16, h = b.strip ? 19 : b.square ? 21 : 26, mid = top + h / 2;
        // 胶囊从右边伸进来
        Path cap = VelvetPen.round(x0, top, W + 40, top + h, h / 2);
        Paint g = VelvetPen.fill(fill);
        g.setShader(new LinearGradient(x0, 0, W, 0, new int[] { fill, fill, end }, new float[] { 0, 0.4f, 1 }, Shader.TileMode.CLAMP));
        p.c.drawPath(cap, g);
        p.c.save();
        p.c.clipPath(cap);
        p.c.drawPath(poly(W - 46, top + h, W - 20, top, W + 2, top, W + 2, top + h), VelvetPen.fill(dim));
        p.c.restore();
        float ry = num.getTextSize() * 0.35f;
        float e = ring(p, date, x0 + h * 0.62f, mid + ry, num, rim, 5, 0) + 4;
        Paint wk = p.label(b.strip ? 12 : b.square ? 12 : 14, week);
        ring(p, b.square ? VelvetMonthFace.WEEK[n.dow] : "（" + VelvetMonthFace.WEEK[n.dow] + "）" + en, e + (b.square ? 3 : 0), mid + wk.getTextSize() * 0.36f, wk, rim, 4.4f, 0);

        float dx, dy, dr;
        if (b.strip) { dx = W - 35; dy = H - 23; dr = 16; }
        else if (b.square) { dx = 30; dy = H - 29; dr = 16.5f; }
        else { dx = W - 62; dy = 84; dr = 30; }
        if (!b.square && !b.strip) {
            // 四分之一圆托着时段
            float qw = 64, qh = 46, ql = dx - dr - qw - 4, qt = top + h + 6;
            Path q = new Path();
            q.moveTo(ql, qt);
            q.lineTo(ql + qw, qt);
            q.lineTo(ql + qw, qt + qh);
            q.cubicTo(ql + qw * 0.45f, qt + qh, ql, qt + qh * 0.55f, ql, qt);
            q.close();
            p.c.drawPath(q, VelvetPen.fill(fill));
            p.c.save();
            p.c.clipPath(q);
            p.c.drawPath(poly(ql + qw * 0.5f, qt + qh, ql + qw, qt + qh * 0.2f, ql + qw, qt + qh), VelvetPen.fill(dim));
            p.c.restore();
            Paint sl = p.label(n.slot.length() > 2 ? 19 : 26, ink);
            ring(p, n.slot, ql + qw - 2, qt + qh * 0.5f + sl.getTextSize() * 0.36f, sl, rim, 5, 2);
        }
        // 圆盘：沿对角线分两种深浅
        p.c.drawCircle(dx, dy, dr, VelvetPen.fill(disc));
        Path all = new Path();
        all.addCircle(dx, dy, dr, Path.Direction.CW);
        p.c.save();
        p.c.clipPath(all);
        Path half = poly(dx + dr, dy - dr, dx + dr, dy + dr, dx - dr, dy + dr);
        p.c.drawPath(half, VelvetPen.fill(disc2));
        if (n.icon != null) glyph(p, n.icon, dx, dy, dr * 1.42f, hex("#e9e9e4"), hex("#ff9d0a"));
        else {
            moon(p, n.phase, dx, dy, dr * 0.62f, moon, shade);
            p.c.clipPath(half);
            p.c.drawPath(half, VelvetPen.fill(hex("#38000000")));
        }
        p.c.restore();
        p.c.drawCircle(dx, dy, dr, VelvetPen.line(fill, b.strip ? 3 : b.square ? 3 : 5));
        // 说明：一枚四角星，一行字
        Paint q = p.label(b.strip ? 11.5f : 13, ink);
        if (b.strip) {
            float x = ring(p, n.say, dx - dr - 8, H - 15, fitted(q, n.say, 78), rim, 4, 2);
            ring(p, n.slot, x - 7, H - 15, p.label(n.slot.length() > 2 ? 12.5f : 15.5f, ink), rim, 4.4f, 2);
        }
        else if (b.square) {
            ring(p, n.say, 54, dy - 1, fitted(q, n.say, W - 64), rim, 4, 0);
            ring(p, n.old.length() > 0 ? n.old : n.slot, 54, dy + 14, p.label(n.old.length() > 0 ? 9.5f : 12, ink), rim, 4, 0);
        } else {
            float w = ring(p, n.say, W - 22, H - 17, fitted(q, n.say, 120), rim, 4.6f, 2) - 15;
            p.c.drawCircle(w, H - 21.5f, 8.2f, VelvetPen.fill(rim));
            p.c.drawPath(VelvetPen.star(w, H - 21.5f, 6.4f, 4, 0.34f, 0), VelvetPen.fill(ink));
            if (n.old.length() > 0) ring(p, n.old, W - 22, H - 4.5f, p.label(9, ink), rim, 3.6f, 2);
        }
    }

    /** 圆窗里的天：白天有云，夜里有星 */
    private static void sky(VelvetPen p, float cx, float cy, float r) {
        VelvetSkin s = p.s;
        Path q = new Path();
        q.addCircle(cx, cy, r, Path.Direction.CW);
        p.c.save();
        p.c.clipPath(q);
        Paint g = VelvetPen.fill(s.sky);
        g.setShader(new LinearGradient(0, cy - r, 0, cy + r * 0.8f, s.sky, s.haze, Shader.TileMode.CLAMP));
        p.c.drawCircle(cx, cy, r, g);
        if (s.dark) for (int i = 0; i < 18; i++) p.c.drawCircle(cx - r + VelvetPen.jit(5, i) * r * 2, cy - r + VelvetPen.jit(6, i) * r * 2, 0.5f + VelvetPen.jit(7, i) * 0.9f, VelvetPen.fill(Color.WHITE));
        else {
            Paint w = VelvetPen.fill(Color.WHITE);
            VelvetScene.cloud(p, cx + r * 0.30f, cy + r * 0.62f, r * 0.52f, w);
            VelvetScene.cloud(p, cx - r * 0.50f, cy + r * 0.22f, r * 0.26f, w);
        }
        p.c.restore();
    }

    // ── 红：叠着贴的剪字 ────────────────────────────────────────────────

    private static void clippings(VelvetPen p, Now n, VelvetFaces.Box b) {
        float W = p.W, H = p.H;
        int red = hex("#c00008");
        p.c.drawColor(Color.BLACK);
        // 底：几块红的、灰的碎片，左上角网点
        if (!b.square) {
            p.c.drawPath(poly(W * 0.50f, -2, W * 0.78f, -2, W * 0.62f, H + 2, W * 0.36f, H + 2), VelvetPen.fill(red));
            p.c.drawPath(poly(W * 0.88f, -2, W + 2, -2, W + 2, H * 0.62f), VelvetPen.fill(hex("#6f6b66")));
        }
        VelvetScene.burst(p, b.square ? W * 0.62f : W * 0.20f, b.square ? H * 0.36f : H * 0.50f, b.strip ? 0.46f : b.square ? 0.72f : 0.92f, b.strip ? 1.7f : b.square ? 1 : 1.15f, red);
        p.dots(5, 5, b.strip ? 5 : 7, 1);
        // 时间后面垫一条黑的，白边：不管背后是什么都读得清
        Spot t = spot(p.s, b);
        float tw = t.size * (b.square ? 2.72f : 2.66f), th = t.size;
        p.c.save();
        p.c.rotate(t.turn, t.x, t.base);
        p.c.drawPath(poly(-20, t.base - th * 0.94f, t.x + tw + 5, t.base - th * 0.98f, t.x + tw, t.base + th * 0.24f, -20, t.base + th * 0.28f), VelvetPen.fill(Color.WHITE));
        p.c.drawPath(poly(-20, t.base - th * 0.86f, t.x + tw + 1, t.base - th * 0.90f, t.x + tw - 3, t.base + th * 0.16f, -20, t.base + th * 0.20f), VelvetPen.fill(Color.BLACK));
        p.c.restore();

        float k = b.strip ? 0.56f : b.square ? 0.72f : 0.98f, x = b.strip ? 158 : b.square ? 12 : W - 179, y = b.strip ? (H - 92 * k) / 2 - 2 : b.square ? 0 : (H - 136) / 2 - 3;
        // 白纸：月亮或天气
        float px = b.strip ? W - 76 : b.square ? W - 58 : W - 92, py = b.strip ? 3 : b.square ? 2 : 4, pw = b.strip ? 78 : b.square ? 60 : 94, ph = b.strip ? 44 : b.square ? 38 : 56;
        p.c.drawPath(poly(px, py + ph * 0.24f, px + pw * 0.92f, py, px + pw, py + ph * 0.72f, px + pw * 0.10f, py + ph), VelvetPen.fill(Color.WHITE));
        float ox = px + pw * (b.strip ? 0.56f : 0.66f), oy = py + ph * 0.48f, or = ph * 0.34f;
        if (n.icon != null) glyph(p, n.icon, ox, oy, or * 2.3f, Color.BLACK, red);
        else { moon(p, n.phase, ox, oy, or, Color.WHITE, Color.BLACK); p.c.drawCircle(ox, oy, or, VelvetPen.line(Color.BLACK, or * 0.18f)); }

        p.c.save();
        p.c.translate(x, y);
        p.c.scale(k, k);
        p.c.save();
        p.c.rotate(-13, 72, 82);
        for (int i = 0; i < 4; i++) pasted(p, n, i);
        p.c.restore();
        p.c.restore();

        // 时段：斜贴的一条白纸；天上是什么：黑底白字
        if (b.strip) {
            strip(p, n.slot, 12.5f, W - 73, H - 23, -8, Color.WHITE, Color.BLACK);
            strip(p, n.say, 10.5f, W - 46, H - 11, -4, Color.BLACK, Color.WHITE);
        } else if (b.square) {
            strip(p, n.slot, 13, W - 32, H * 0.415f, -12, Color.WHITE, Color.BLACK);
            strip(p, n.say, 10, W - 33, H * 0.555f, -7, Color.BLACK, Color.WHITE);
        } else {
            strip(p, n.slot, 19, x + 34, y + 117, -17, Color.WHITE, Color.BLACK);
            strip(p, n.say + (n.old.length() > 0 ? " · " + n.old.replace(" 的天气", "") : ""), 12, W - 50, H - 24, -8, Color.BLACK, Color.WHITE);
        }
    }

    /** 一条纸，几个字。cx, cy = 正中 */
    private static void strip(VelvetPen p, String t, float size, float cx, float cy, float turn, int paper, int ink) {
        Paint q = p.label(size, ink);
        float w = q.measureText(t) / 2 + size * 0.5f, h = size * 0.72f;
        cx = Math.min(cx, p.W - 7 - w); // 长的往左收，别出边
        p.c.save();
        p.c.rotate(turn, cx, cy);
        p.c.drawPath(poly(cx - w, cy - h * 0.88f, cx + w, cy - h, cx + w * 0.97f, cy + h, cx - w * 0.95f, cy + h * 0.9f), VelvetPen.fill(paper));
        p.mid(t, cx, cy + size * 0.36f, q);
        p.c.restore();
    }

    /** 同一组字印四遍：最外一圈白、一圈黑、星期那圈白（周六青、周日红）、字面。相邻的描边连成一整块，不会互相咬掉 */
    private static void pasted(VelvetPen p, Now n, int pass) {
        int lip = n.dow == 6 ? hex("#12e6f5") : n.dow == 0 ? hex("#ff2a2a") : Color.WHITE, c = pass == 0 || pass == 2 ? Color.WHITE : Color.BLACK;
        float big = pass == 0 ? 17 : pass == 1 ? 10 : 0, small = pass == 0 ? 14 : pass == 1 ? 9 : pass == 2 ? 4.5f : 0;
        if (pass < 3) {
            Paint m = p.show("yellow", 38, c, 0.25f, 1), d = p.show("red", 63, c, 0, 0.9f);
            d.setLetterSpacing(-0.035f);
            print(p, String.valueOf(n.month), 8, 59, m, big);
            print(p, String.valueOf(n.day), 50, 65, d, big);
            p.c.save();
            p.c.rotate(-16, 29, 65);
            float o = pass == 0 ? 7 : pass == 1 ? 3.5f : 0;
            p.c.drawRect(6 - o, 63 - o, 52 + o, 67.5f + o, VelvetPen.fill(c));
            p.c.restore();
        }
        String en = DAYS[n.dow];
        float fs = Math.min(20, 126 / (en.length() * 0.7f + 1.15f)), x = 47;
        String[] face = { "slab", "red", "yellow", "red", "slab" };
        for (int i = 0; i <= en.length(); i++) {
            boolean cj = i == en.length();
            String t = cj ? VelvetMonthFace.WEEK[n.dow] : en.substring(i, i + 1);
            if (!cj && i % 3 == 1) t = t.toLowerCase(Locale.US);
            Paint q = cj ? p.label(fs * 0.95f, 0) : p.show(face[i % 5], fs * (0.94f + VelvetPen.jit(61, i) * 0.16f), 0, 0, 0.86f);
            q.setColor(pass == 2 ? lip : c);
            float w = q.measureText(t), turn = cj ? 7 : (VelvetPen.jit(62, i) - 0.5f) * 12;
            if (cj) x += fs * 0.18f;
            p.c.save();
            p.c.rotate(turn, x + w / 2, 79);
            print(p, t, x, 84 + (VelvetPen.jit(63, i) - 0.5f) * 2, q, small);
            p.c.restore();
            x += w + 0.4f;
        }
    }

    private static void print(VelvetPen p, String t, float x, float base, Paint q, float edge) {
        if (edge > 0) { q.setStyle(Paint.Style.FILL_AND_STROKE); q.setStrokeWidth(edge); q.setStrokeJoin(Paint.Join.ROUND); }
        p.left(t, x, base, q);
    }

    // ── 自定义：圆角卡 ──────────────────────────────────────────────────

    private static void card(VelvetPen p, Now n, VelvetFaces.Box b) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H;
        VelvetScene.rings(p);
        int tint = VelvetSkin.mix(s.bg, s.accent, s.dark ? 0.24f : 0.13f), gold = s.dark ? hex("#ffe9a8") : hex("#f8d778"), shade = VelvetSkin.mix(tint, s.ink, s.dark ? 0.22f : 0.18f), ink = s.dark ? s.ink : VelvetSkin.mix(s.accent, Color.BLACK, 0.12f);
        String date = n.month + " 月 " + n.day + " 日", wk = "星期" + VelvetMonthFace.WEEK[n.dow];
        if (b.strip) {
            p.left(date, 166, H / 2 - 5, p.label(15, s.ink));
            p.left("周" + VelvetMonthFace.WEEK[n.dow] + " · " + n.slot, 166, H / 2 + 15, p.label(12.5f, s.soft));
            plainOrb(p, n, W - 40, H / 2 - 9, 18, tint, gold, shade, ink);
            p.mid(n.say, W - 40, H / 2 + 24, fitted(p.label(10.5f, s.ink), n.say, 76));
        } else if (b.square) {
            p.left(date, 13, 27, p.label(14.5f, s.ink));
            p.left(wk + " · " + n.slot, 13, 43, p.label(11, s.soft));
            plainOrb(p, n, 28, H - 27, 15, tint, gold, shade, ink);
            p.left(n.say, 50, H - (n.old.length() > 0 ? 28 : 22.5f), fitted(p.label(12.5f, s.ink), n.say, W - 60));
            if (n.old.length() > 0) p.left(n.old, 50, H - 14, p.label(9.5f, s.soft));
        } else {
            float e = p.left(date, 16, 36, p.label(18, s.ink));
            p.left(wk, e + 8, 36, p.label(14, s.soft));
            float w = p.label(13, 0).measureText(n.slot);
            p.c.drawPath(VelvetPen.round(16, H - 34, 16 + w + 18, H - 13, 11), VelvetPen.fill(s.accent));
            p.left(n.slot, 25, H - 19, p.label(13, s.onAccent));
            plainOrb(p, n, W - 62, H * 0.5f - 12, 34, tint, gold, shade, ink);
            p.mid(n.say, W - 62, H * 0.5f + 42, fitted(p.label(14, s.ink), n.say, 110));
            if (n.old.length() > 0) p.mid(n.old, W - 62, H * 0.5f + 57, p.label(10, s.soft));
        }
    }

    private static void plainOrb(VelvetPen p, Now n, float cx, float cy, float r, int tint, int gold, int shade, int ink) {
        p.c.drawCircle(cx, cy, r, VelvetPen.fill(tint));
        if (n.icon != null) glyph(p, n.icon, cx, cy, r * 1.42f, ink, gold);
        else {
            float m = r * 0.66f, u = m / 21;
            moon(p, n.phase, cx, cy, m, gold, shade);
            float[] pits = { -9, -8, 5.2f, 8.5f, -11, 3, 11, 5.5f, 5.6f, -4, 10.5f, 3.6f, -14.5f, 5, 2.2f };
            for (int i = 0; i < pits.length; i += 3) p.c.drawCircle(cx + pits[i] * u, cy + pits[i + 1] * u, pits[i + 2] * u, VelvetPen.fill(VelvetSkin.alpha(Color.BLACK, 0.11f)));
            p.c.drawCircle(cx, cy, m, VelvetPen.line(VelvetSkin.alpha(s(p), 0.16f), Math.max(0.8f, m * 0.05f)));
        }
    }

    private static int s(VelvetPen p) { return p.s.ink; }
}
