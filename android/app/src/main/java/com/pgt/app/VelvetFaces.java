package com.pgt.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;

import java.util.Calendar;

/**
 * 小组件的版面（第 38 批 hh 整个重排）：今日 / 征途 / 清单 / 牌与月；月历单独在 VelvetMonthFace。
 *
 * 【一套骨架】主角（几号、连续几天、2/5）直接写在底上，要细看的收进一张纸里——四套皮肤都是这个层次，
 * 换皮只换纸的样子、字块和颜色（都在 VelvetPen / VelvetSkin）。以前满屏英文眉标和 9dp 的小字，这一版全部撤掉：
 * 最小的字 11 格，正经内容 12.5 格起。
 *
 * 【尺寸】先按基准（340 × 160 / 340 × 72 / 155 × 155）等比放到最大，多出来的那一边交给版面自己伸：
 * 高了热力格变大、清单多排几行；宽了标题多露几个字。各家桌面的 4×2 从 276×220 到 380×150 都有，不能按死比例画。
 */
final class VelvetFaces {

    static final int DAILY = 0, JOURNEY = 1, AGENDA = 2, TAROT = 3, CALENDAR = 4;

    /** 位图长边上限（见 VelvetPen 的类注释） */
    private static final int MAX_EDGE = 1080;

    private static final String[] WEEK = { "日", "一", "二", "三", "四", "五", "六" };

    private VelvetFaces() { }

    /** 1dp 画几个像素：屏幕密度，但长边不超过上限 */
    static float scale(float wDp, float hDp, float density) { return Math.min(density, MAX_EDGE / Math.max(wDp, hDp)); }

    /** 读屏念的那一句：和画面一样，只有数字（清单也不念标题） */
    static String spoken(Context ctx, VelvetSnapshot d, int which) {
        if (!d.present) return ctx.getString(R.string.widget_face_desc);
        int[] ymd = d.ymd();
        StringBuilder t = new StringBuilder().append(ymd[1]).append(" 月 ").append(ymd[2]).append(" 日，").append(weekday(ymd));
        if (which == TAROT) t.append(d.tarotName == null ? "，今天还没抽牌" : "，今天的牌：" + d.tarotName + (d.tarotReversed ? "逆位" : ""));
        else {
            t.append(d.todosTotal > 0 ? "，今日任务 " + d.todosDone + "/" + d.todosTotal : "，" + d.nothing());
            if (which != AGENDA && !d.streakPending) t.append("，连续记录 ").append(d.streak).append(" 天");
        }
        return t.toString();
    }

    /** 一块组件该怎么画：几个像素、一格几个像素、走哪种版式 */
    static final class Box {
        final int wPx, hPx;
        /** 一格 = 几像素 */
        final float k;
        /** 圆角，单位是格 */
        final float radius;
        /** 单行（4×1） */
        final boolean strip;
        /** 方形（2×2） */
        final boolean square;
        final float W, H;
        /** 一格 = 几 dp：手指要点的地方按 dp 定大小 */
        final float dp;

        Box(int which, float wDp, float hDp, float density, float cornerDp) {
            float px = scale(wDp, hDp, density);
            wPx = Math.max(1, Math.round(wDp * px));
            hPx = Math.max(1, Math.round(hDp * px));
            boolean square = which == TAROT || (which == AGENDA && wDp < 220);
            strip = !square && which != CALENDAR && hDp < 100 && hDp < wDp * 0.42f;
            this.square = square;
            float rw = square ? 155 : which == CALENDAR && wDp < 270 ? 236 : 340, rh = square ? 155 : strip ? 72 : 160;
            float unit = Math.min(wDp / rw, hDp / rh);
            dp = unit;
            k = px * unit;
            radius = cornerDp / unit;
            W = wPx / k;
            H = hPx / k;
        }
    }

    static Bitmap render(Context ctx, VelvetSnapshot d, int which, Box b) {
        Bitmap bmp = Bitmap.createBitmap(b.wPx, b.hPx, Bitmap.Config.ARGB_8888);
        VelvetPen p = new VelvetPen(ctx, VelvetSkin.of(d), bmp, b.k, b.radius);
        if (!d.present) { notSynced(p); return bmp; }
        switch (which) {
            case DAILY: if (b.strip) dailyStrip(p, d); else daily(p, d); break;
            case JOURNEY: if (b.strip) journeyStrip(p, d); else journey(p, d); break;
            case AGENDA: if (b.strip) agendaStrip(p, d, b); else if (b.square) agendaSquare(p, d, b); else agenda(p, d, b); break;
            case TAROT: tarot(p, d); break;
            default: VelvetMonthFace.draw(p, d);
        }
        return bmp;
    }

    // ── 日期、连续天数这几句 ────────────────────────────────────────────

    static String weekday(int[] ymd) {
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(ymd[0], ymd[1] - 1, ymd[2]);
        return "周" + WEEK[c.get(Calendar.DAY_OF_WEEK) - 1];
    }

    private static String streakLine(VelvetSnapshot d) {
        return d.streakPending ? "今天待续" : "连续 " + d.streak + " 天";
    }

    /** 倒计时的说法 */
    private static String leftText(int days) {
        return days < 0 ? "已过期" : days == 0 ? "就是今天" : "剩 " + days + " 天";
    }

    private static float pct(VelvetSnapshot d) {
        return d.todosTotal > 0 ? d.todosDone * 100f / d.todosTotal : 0;
    }

    // ── 还没写过快照 ────────────────────────────────────────────────────

    private static void notSynced(VelvetPen p) {
        VelvetSkin s = p.s;
        p.backdrop(104, p.H * 0.34f, null, 0, 0, 0);
        float base = p.H / 2;
        Paint a = p.label(Math.min(17, p.W / 11f), s.onBg), b = p.note(Math.min(12.5f, p.W / 15f), s.onBgSoft);
        p.mid("打开一次靛蓝色房间", p.W / 2, base, a);
        if (p.H > 60) p.mid("今天的进度就会出现在这里", p.W / 2, base + a.getTextSize() + 5, b);
    }

    // ── 今日 ────────────────────────────────────────────────────────────

    /** 左边今天的牌；右边上面是几号，下面一张纸：任务走到哪、最近记得怎么样 */
    private static void daily(VelvetPen p, VelvetSnapshot d) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H, extra = H - 160;
        float ch = Math.min(Math.min(H - 27, 133 + extra * 0.5f), W * 0.36f / 0.625f), cw = ch * 0.625f;
        float cx = s.kind == VelvetSkin.P3 ? 12 : 14, cy = (H - ch) / 2 - 1, lx = cx + cw + 15, rx = W - 14;
        int[] ymd = d.ymd();
        float grow = Math.min(16, extra * 0.16f), size = 46 + grow, base = 14 + size * 0.74f + Math.min(8, extra * 0.08f);
        // 底纹那个英文月份让开「几月 / 周几」，从它们右边开始
        p.backdrop(cx + cw * 0.96f, base + 5, d.monthEn, lx + p.bigWidth(String.valueOf(ymd[2]), size) + 48, base + 1, 44);
        // 红的：右上角空着的那块画天边一排楼，楼脚正好踩在纸上
        if (s.kind == VelvetSkin.P5) VelvetScene.town(p, Math.max(W * 0.66f, lx + p.bigWidth(String.valueOf(ymd[2]), size) + 52), base + 12);
        p.card(d, cx, cy, cw, ch, true);

        // 几号
        float nx = p.big(String.valueOf(ymd[2]), lx, base, size, s.hero) + 10;
        Paint a = p.label(13, s.onBg);
        p.left(ymd[1] + " 月", nx, base - size * 0.42f, a);
        p.left(weekday(ymd), nx, base - 1.5f, p.label(13, s.onBgSoft));
        p.fortune(d, rx, base - size * 0.36f, 13);

        // 纸
        float l = lx - 2, t = base + 11, r = W - 11, b = H - 12, x0 = l + 14, x1 = r - 13;
        p.sheet(l, t, r, b);
        float g = Math.max(0, Math.min(9, (b - t - 90) * 0.1f)), y = t + 19 + g;
        if (d.todosTotal > 0) {
            p.left("今日任务", x0, y, p.label(12.5f, s.ink));
            p.right(d.todosDone + "/" + d.todosTotal, x1, y + 0.8f, p.num(17, s.accentInk));
            p.bar(x0, y + 7, x1 - x0, 8, pct(d), false);
            y += 15;
        } else {
            p.left(d.nothing(), x0, y, p.label(12.5f, s.ink));
        }
        y += 18 + g;
        int[] g2 = VelvetPen.heatShape(x1 - x0, b - 15 - y);
        p.left(g2[0] * g2[1] == 28 ? "近四周" : "近两周", x0, y, p.note(11.5f, s.soft));
        p.right(streakLine(d), x1, y, p.label(11.5f, s.ink));
        p.heat(d.heat, x0 - 1, y + 6, x1 + 1, b - 9, g2[0], g2[1], false);
    }

    /** 4×1：牌、几号、纸上两行（任务条 + 近两周） */
    private static void dailyStrip(VelvetPen p, VelvetSnapshot d) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H, ch = H - 15, cw = ch * 0.625f, mid = H / 2;
        int[] ymd = d.ymd();
        p.backdrop(74, H * 0.36f, null, 0, 0, 0);
        p.card(d, 12, 7.5f, cw, ch, false);
        float x = 12 + cw + 11;
        float nx = p.big(String.valueOf(ymd[2]), x, mid + 14.5f, 39, s.hero) + 8;
        p.left(ymd[1] + " 月", nx, mid - 3, p.label(12, s.onBg));
        p.left(weekday(ymd), nx, mid + 13.5f, p.label(12, s.onBgSoft));
        float l = nx + 36, t = 8, r = W - 9, b = H - 8, x0 = l + 13, x1 = r - 12;
        p.sheet(l, t, r, b);
        float y = t + 17;
        if (d.todosTotal > 0) {
            p.left("今日任务", x0, y, p.label(11.5f, s.ink));
            p.right(d.todosDone + "/" + d.todosTotal, x1, y + 0.6f, p.num(14.5f, s.accentInk));
            p.bar(x0, y + 5.5f, x1 - x0, 6, pct(d), false);
            p.heat(d.heat, x0 - 1, y + 16, x1 + 1, b - 7, 1, 14, false);
        } else {
            p.left(d.nothing(), x0, y, p.label(11.5f, s.ink));
            p.right(streakLine(d), x1, y, p.note(11, s.soft));
            p.heat(d.heat, x0 - 1, y + 9, x1 + 1, b - 7, 1, 14, false);
        }
    }

    // ── 征途 ────────────────────────────────────────────────────────────

    /** 顶上一行小字：日期、名片状态、月相 */
    private static void meta(VelvetPen p, VelvetSnapshot d) {
        VelvetSkin s = p.s;
        float W = p.W, base = 24.5f;
        int[] ymd = d.ymd();
        float ex = p.left(ymd[1] + " 月 " + ymd[2] + " 日", 15, base, p.label(12, s.onBg));
        ex = p.left(weekday(ymd), ex + 6, base, p.label(12, s.onBgSoft));
        float mx = W - 15;
        if (d.moonName.length() > 0) {
            Paint m = p.label(11.5f, s.onBgSoft);
            mx = p.right(VelvetPen.fit(d.moonName, m, 62), W - 15, base, m) - 5;
            p.moon(d.moonPhase, mx - 6, base - 4.2f, 6, true);
            mx -= 14;
        }
        if (d.status != null) {
            Paint sp = p.user(11, s.onBg);
            float room = mx - ex - 34;
            if (room > 24) {
                String t = VelvetPen.fit(d.status.emoji + " " + d.status.label, sp, room);
                float w = sp.measureText(t) + 14, x = ex + 10;
                p.c.drawPath(p.plate(x, base - 13.2f, x + w, base + 4.6f, 29), VelvetPen.fill(VelvetSkin.mix(s.bg, s.onBg, s.dark || s.kind == VelvetSkin.P5 || s.kind == VelvetSkin.P3 ? 0.22f : 0.09f)));
                p.left(t, x + 7, base - 0.3f, sp);
            }
        }
    }

    /** 左：连续几天；中：今天的牌；右：宣告卡。拉高了宣告卡挪到底下一整条 */
    private static void journey(VelvetPen p, VelvetSnapshot d) {
        if (p.H > 205) { journeyTall(p, d); return; }
        VelvetSkin s = p.s;
        float W = p.W, H = p.H, extra = H - 160, top = 36, bot = H - 12;
        p.backdrop(112, top - 4, null, 0, 0, 0);
        meta(p, d);

        // 连续几天
        float colL = 15, colR = 110, hh = Math.min(38, 31 + extra * 0.2f), hy = bot - hh;
        String num = String.valueOf(d.streak);
        float size = 58, unitW = p.label(13.5f, 0).measureText("天") + 6;
        while (size > 30 && p.bigWidth(num, size) + unitW > colR - colL) size -= 2;
        float mid = (top + hy) / 2, nb = mid - 8 + size * 0.36f;
        p.left("天", p.big(num, colL, nb, size, s.hero) + 6, nb - 0.5f, p.label(13.5f, s.onBg));
        p.left(d.streakPending ? "今天待续" : "连续记录", colL, nb + (s.kind == VelvetSkin.P5 ? 20.5f : 17), p.note(11.5f, s.onBgSoft));
        p.heat(d.heat, colL - 1, hy, colR, bot, 2, 7, true);

        // 今天的牌
        float ch = bot - top - 1, cw = ch * 0.625f, cx = 124;
        p.card(d, cx, top, cw, ch, true);
        if (d.fortuneLabel != null && d.fortuneLabel.length() > 0) p.fortune(d, cx + cw + 5, top + 11, 11.5f);

        // 宣告卡
        float l = cx + cw + 13, r = W - 11, x0 = l + 13, x1 = r - 12;
        p.sheet(l, top, r, bot);
        cardPanel(p, d, x0, top, x1, bot);
    }

    /** 4×3 往上：左边连续天数和四周热力，右边大一号的牌，底下一整条宣告卡 */
    private static void journeyTall(VelvetPen p, VelvetSnapshot d) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H, top = 36, sb = H - 12, st = sb - 58, zb = st - 13;
        float cw = Math.min((zb - top) * 0.625f, 128), ch = cw / 0.625f, cx = W - 16 - cw, cy = top + (zb - top - ch) / 2;
        p.backdrop(136, top - 4, null, 0, 0, 0);
        meta(p, d);
        p.card(d, cx, cy, cw, ch, true);
        if (d.fortuneLabel != null && d.fortuneLabel.length() > 0) p.fortune(d, cx + cw + 5, cy + 12, 12.5f);

        float x = 15, r = cx - 18, zone = zb - top;
        String num = String.valueOf(d.streak);
        float size = Math.min(84, zone * 0.52f), unitW = p.label(15, 0).measureText("天") + 8;
        while (size > 30 && p.bigWidth(num, size) + unitW > r - x) size -= 2;
        float nb = top + 4 + size * 0.76f;
        p.left("天", p.big(num, x, nb, size, s.hero) + 7, nb - 0.5f, p.label(15, s.onBg));
        float lb = nb + (s.kind == VelvetSkin.P5 ? 23 : 19);
        p.left(d.streakPending ? "今天待续" : "连续记录", x, lb, p.note(12.5f, s.onBgSoft));
        int[] g = VelvetPen.heatShape(r - x, zb - lb - 9);
        float gh = Math.min(zb - lb - 9, (r - x) / g[1] * g[0] * 1.25f);
        p.heat(d.heat, x - 1, zb - gh, r, zb, g[0], g[1], true);

        p.sheet(11, st, W - 11, sb);
        float x0 = 26, x1 = W - 25, base = st + 26;
        boolean has = d.cardTitle != null && d.cardTitle.length() > 0;
        if (!has) {
            p.left(d.todosTotal > 0 ? "今日任务" : d.nothing(), x0, base, p.label(14, s.ink));
            if (d.todosTotal > 0) {
                p.right(d.todosDone + "/" + d.todosTotal, x1, base + 1, p.num(22, s.accentInk));
                p.bar(x0, st + 37, x1 - x0, 8.5f, pct(d), false);
            } else p.left("还没有宣告卡", x0, base + 18, p.note(11.5f, s.soft));
            return;
        }
        float e = x1;
        if ("deadline".equals(d.cardMode) && d.cardDaysLeft != null) {
            int n = d.cardDaysLeft;
            if (n > 0) {
                e = p.right("天后", x1, base, p.label(12.5f, s.ink)) - 4;
                e = p.right(String.valueOf(n), e, base + 0.8f, p.num(25, s.accentInk));
            } else e = p.right(n < 0 ? "已过期" : "就是今天", x1, base, p.label(16, n < 0 ? s.soft : s.urgent));
        } else {
            e = p.right(d.cardPercent + "%", x1, base + 0.8f, p.num(24, s.accentInk));
            if (d.cardDaysLeft != null) e = p.right(leftText(d.cardDaysLeft), e - 9, base, p.label(12, d.cardDaysLeft <= 2 ? s.urgent : s.soft));
        }
        Paint tp = p.user(15, s.ink);
        p.left(VelvetPen.fit(d.cardTitle, tp, e - x0 - 12), x0, base, tp);
        p.bar(x0, st + 37, x1 - x0, 8.5f, d.cardPercent, false);
    }

    private static void cardPanel(VelvetPen p, VelvetSnapshot d, float x0, float t, float x1, float b) {
        VelvetSkin s = p.s;
        float w = x1 - x0;
        boolean has = d.cardTitle != null && d.cardTitle.length() > 0;
        if (!has) {
            p.left(VelvetPen.pick(p.label(13, s.ink), w, "还没有宣告卡", "没有宣告卡"), x0, t + 21, p.label(13, s.ink));
            Paint n = p.note(11, s.soft);
            p.left(VelvetPen.pick(n, w, "立一个倒计时或目标", "立一个倒计时"), x0, t + 37, n);
            if (d.todosTotal > 0) {
                p.left("今日任务", x0, b - 22, p.label(11.5f, s.ink));
                p.right(d.todosDone + "/" + d.todosTotal, x1, b - 21.5f, p.num(16, s.accentInk));
                p.bar(x0, b - 15, w, 7, pct(d), false);
            } else {
                p.left(d.nothing(), x0, b - 14, p.label(11.5f, s.ink));
            }
            return;
        }
        boolean countdown = "deadline".equals(d.cardMode) && d.cardDaysLeft != null;
        p.left("宣告卡", x0, t + 18, p.note(11, s.soft));
        if (!countdown && d.cardDaysLeft != null) {
            boolean hot = d.cardDaysLeft <= 2;
            Paint q = p.label(11, hot ? s.urgent : s.ink);
            p.right(VelvetPen.pick(q, w - 38, leftText(d.cardDaysLeft)), x1, t + 18, q);
        }
        Paint tp = p.user(14, s.ink);
        String[] lines = VelvetPen.two(d.cardTitle, tp, w);
        float gap = Math.max(0, Math.min(8, (b - t - 112) * 0.12f));
        p.left(lines[0], x0, t + 36 + gap, tp);
        if (lines[1] != null) p.left(lines[1], x0, t + 53 + gap, tp);
        float rb = b - 23, bw = 28;
        if (countdown) {
            int n = d.cardDaysLeft;
            if (n > 0) {
                float e = p.left(String.valueOf(n), x0, rb, p.num(bw, s.accentInk));
                p.left("天后", e + 4, rb - 0.5f, p.label(12.5f, s.ink));
            } else p.left(n < 0 ? "已过期" : "就是今天", x0, rb - 2, p.label(18, n < 0 ? s.soft : s.urgent));
        } else {
            float e = p.left(String.valueOf(d.cardPercent), x0, rb, p.num(bw, s.accentInk));
            p.left("%", e + 2.5f, rb - 0.5f, p.label(14, s.accentInk));
        }
        p.bar(x0, b - 16.5f, w, 7.5f, d.cardPercent, false);
    }

    /** 4×1：连续几天、牌、纸上两行（宣告卡一行、任务一行） */
    private static void journeyStrip(VelvetPen p, VelvetSnapshot d) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H, mid = H / 2, ch = H - 15, cw = ch * 0.625f;
        p.backdrop(92, H * 0.36f, null, 0, 0, 0);
        String num = String.valueOf(d.streak);
        float size = 41;
        while (size > 24 && p.bigWidth(num, size) > 66) size -= 1.5f;
        float nx = p.big(num, 14, mid + size * 0.37f, size, s.hero) + 7;
        p.left("天", nx, mid - 3, p.label(12, s.onBg));
        p.left(d.streakPending ? "待续" : "连续", nx, mid + 13, p.label(12, s.onBgSoft));
        float cx = nx + 34;
        p.card(d, cx, 7.5f, cw, ch, false);
        float l = cx + cw + 11, t = 8, r = W - 9, b = H - 8, x0 = l + 13, x1 = r - 12, w = x1 - x0;
        p.sheet(l, t, r, b);
        boolean has = d.cardTitle != null && d.cardTitle.length() > 0;
        if (has) {
            boolean countdown = "deadline".equals(d.cardMode) && d.cardDaysLeft != null;
            String big = countdown ? leftText(d.cardDaysLeft) : d.cardPercent + "%";
            Paint np = countdown ? p.label(12, s.accentInk) : p.num(14.5f, s.accentInk);
            float e = p.right(big, x1, t + 17.5f, np);
            Paint tp = p.user(12.5f, s.ink);
            p.left(VelvetPen.fit(d.cardTitle, tp, e - x0 - 8), x0, t + 17, tp);
            p.bar(x0, t + 23, w, 6, d.cardPercent, false);
        } else {
            p.left("还没有宣告卡", x0, t + 17, p.label(12, s.ink));
            p.heat(d.heat, x0 - 1, t + 22, x1 + 1, t + 32, 1, 14, false);
        }
        Paint n = p.note(11, s.soft);
        if (d.todosTotal > 0) {
            float e = p.left("今日任务", x0, b - 9, n);
            float e2 = p.right(d.todosDone + "/" + d.todosTotal, x1, b - 8.6f, p.num(13, s.ink));
            p.bar(e + 9, b - 15.5f, e2 - e - 18, 6, pct(d), false);
        } else p.left(d.nothing(), x0, b - 9, n);
    }

    // ── 清单 ────────────────────────────────────────────────────────────
    // 唯一把任务标题摆上桌面的组件（其余只出数字）：显示具体任务是用户点名要的，组件描述里写明了会显示标题。

    /**
     * 清单纸上每一行摆在哪（第 38 批 jj）：画和点用同一份，永远对得上。
     * 行高先保证手指点得准（四格宽的 28dp、两格宽的 25dp 起），剩下的地方再匀给各行。
     */
    static final class Rows {
        /** 勾选框那一列从 x0 往右占多宽、「撤回」那一列从 x1 往左占多宽 */
        static final float TICK_W = 26, UNDO_W = 46;
        /** 纸的四边；任务从 top 起，每行 pitch 高 */
        float l, t, r, b, x0, x1, top, pitch, dealT = -1, dealB;
        int shown;
        /** 露出来的里面还没做完的有几条（刚勾完、停在原地的不算） */
        int open;
        /** 没做完的下面还能排几条做完的 */
        int old;

        static Rows of(VelvetSnapshot d, Box box) {
            Rows g = new Rows();
            float W = box.W, H = box.H, dp = box.dp;
            boolean deal = d.agendaDeal != null;
            if (box.strip) {
                g.l = 8; g.t = 7; g.r = W - 8; g.b = H - 7;
                g.x0 = g.l + 11; g.x1 = g.r - 13;
                g.pitch = (g.b - g.t - 4) / 2;
                g.top = g.t + 2;
                if (deal) { g.dealT = g.top + 1; g.dealB = g.top + g.pitch - 2; g.top += g.pitch; }
                return g.show(d, deal ? 1 : 2);
            }
            float head = box.square ? (d.todosTotal > 0 ? 58 : 46) : 46, in = box.square ? 4 : 5;
            g.l = box.square ? 8 : 10; g.t = head; g.r = W - g.l; g.b = H - g.l;
            g.x0 = g.l + (box.square ? 9 : 12); g.x1 = g.r - (box.square ? 10 : 13);
            float y = g.t + in, end = g.b - in, least = (box.square ? 25 : 28) / dp;
            if (deal) { g.dealT = y; g.dealB = y + 28; y += 28 + 2; }
            int slots = Math.max(1, (int) Math.floor((end - y) / least + 0.02f));
            g.show(d, slots);
            g.old = Math.min(d.agendaDone.length, slots - g.shown);
            int lines = Math.max(1, g.shown + g.old);
            g.pitch = Math.min((end - y) / lines, Math.max(least, box.square ? 32 : 37));
            // 行少的时候别全挤在上面
            g.top = y + Math.min((end - y - g.pitch * lines) * 0.42f, 9);
            return g;
        }

        private Rows show(VelvetSnapshot d, int slots) {
            shown = Math.min(d.agendaItems.length, slots);
            for (int i = 0; i < shown; i++) if (!d.agendaItems[i].ticked) open++;
            return this;
        }

        float mid(int i) { return top + pitch * (i + 0.5f); }

        /** 蓝粉的纸是斜的：每一行跟着纸边往里挪一点，左右留的空才一样宽 */
        float lean(VelvetPen p, int i) { return p.s.kind == VelvetSkin.P3 ? 9 * ((b - mid(i)) / (b - t) - 0.5f) : 0; }
    }

    private static void agenda(VelvetPen p, VelvetSnapshot d, Box box) {
        VelvetSkin s = p.s;
        float W = p.W;
        Rows g = Rows.of(d, box);
        p.backdrop(92, 40, null, 0, 0, 0);
        // 抬头：2/5 + 任务条，右边挂宣告卡的倒计时
        float hx = 15;
        if (d.todosTotal > 0) hx = p.left(d.todosDone + "/" + d.todosTotal, 14, 36.5f, p.num(33, s.hero)) + 11;
        Paint lb = p.label(12.5f, s.onBg);
        boolean card = d.cardTitle != null && d.cardTitle.length() > 0;
        if (d.todosTotal > 0) {
            boolean all = d.agendaKnown && d.agendaLeft == 0;
            float e = p.left(all ? "今天的都做完了" : "今日任务", hx, 21, lb);
            // 纸上放不下全部：说一声还剩几件（以前单占一行，那一行现在留给能勾的）
            if (d.agendaLeft > g.open && d.agendaKnown) e = p.left("还剩 " + d.agendaLeft + " 件", e + 8, 21, p.note(11.5f, s.onBgSoft));
            if (card) {
                Paint q = p.label(11, s.onBg), u = p.user(11, s.onBgSoft);
                String tail = d.cardDaysLeft != null ? leftText(d.cardDaysLeft) : d.cardPercent + "%";
                if (W - 15 - q.measureText(tail) > e + 14) {
                    float x = p.right(tail, W - 15, 21, q);
                    String t = VelvetPen.fit(d.cardTitle, u, x - e - 20);
                    if (t.length() > 1) p.right(t, x - 6, 21, u);
                }
            }
            p.bar(hx, 28, W - 15 - hx, 8.5f, pct(d), true);
        } else {
            // 没有安排：这句话写在纸上，抬头给日期
            int[] ymd = d.ymd();
            float e = p.left(ymd[1] + " 月 " + ymd[2] + " 日", hx, 31, p.label(17, s.onBg));
            e = p.left(weekday(ymd), e + 8, 31, p.label(13, s.onBgSoft));
            if (card && d.cardDaysLeft != null) {
                Paint q = p.label(11.5f, s.onBg), u = p.user(11.5f, s.onBgSoft);
                float x = p.right(leftText(d.cardDaysLeft), W - 15, 30.5f, q);
                String t = VelvetPen.fit(d.cardTitle, u, x - e - 20);
                if (t.length() > 1) p.right(t, x - 6, 30.5f, u);
            }
        }
        p.sheet(g.l, g.t, g.r, g.b);
        list(p, d, g, 13.5f);
    }

    /** 2×2：分数、任务条，纸上三行 */
    private static void agendaSquare(VelvetPen p, VelvetSnapshot d, Box box) {
        VelvetSkin s = p.s;
        float W = p.W;
        Rows g = Rows.of(d, box);
        p.backdrop(84, 40, null, 0, 0, 0);
        if (d.todosTotal > 0) {
            float e = p.left(d.todosDone + "/" + d.todosTotal, 13, 37, p.num(32, s.hero));
            Paint n = p.label(12, s.onBg);
            String t = d.agendaLeft > g.open && d.agendaKnown ? "还剩 " + d.agendaLeft + " 件" : d.agendaKnown && d.agendaLeft == 0 ? "都做完了" : "今日任务";
            if (e + 8 + n.measureText(t) < W - 12) p.right(t, W - 13, 35, n);
            p.bar(13, 44, W - 26, 7.5f, pct(d), true);
        } else {
            int[] ymd = d.ymd();
            float e = p.left(ymd[1] + " 月 " + ymd[2] + " 日", 14, 32, p.label(16, s.onBg));
            p.left(weekday(ymd), e + 7, 32, p.label(12, s.onBgSoft));
        }
        p.sheet(g.l, g.t, g.r, g.b);
        list(p, d, g, 12.5f);
    }

    /** 4×1：两行都占满整宽，分数收在第二行右边 */
    private static void agendaStrip(VelvetPen p, VelvetSnapshot d, Box box) {
        VelvetSkin s = p.s;
        Rows g = Rows.of(d, box);
        p.backdrop(110, p.H * 0.4f, null, 0, 0, 0);
        p.sheet(g.l, g.t, g.r, g.b);
        if (!d.agendaKnown || (d.agendaDeal == null && d.agendaItems.length == 0)) {
            empty(p, d, g.x0 + 2, g.t, g.x1, g.b);
            return;
        }
        if (d.agendaDeal != null) dealRow(p, d.agendaDeal, g.x0 - 2, g.dealT, g.x1 + 4, g.dealB);
        // 最后一行右边：分数，再多还有几件。那行刚勾过的话，「撤回」照样在最右边，分数往左让
        int last = Math.max(0, g.shown - 1), more = d.agendaLeft - g.open;
        boolean alone = d.agendaDeal == null && g.shown == 1, undo = !alone && g.shown > 0 && fresh(d.agendaItems[last]);
        float y = g.mid(alone ? 1 : last), e = g.x1 - (undo ? undoWidth(p) : 0);
        if (d.todosTotal > 0) e = p.right(d.todosDone + "/" + d.todosTotal, e, y + 5.4f, p.num(15.5f, s.accentInk)) - 8;
        if (more > 0 && !undo) e = p.right("还有 " + more + " 件", e, y + 4.2f, p.note(11, s.soft)) - 8;
        for (int i = 0; i < g.shown; i++) itemRow(p, d.agendaItems[i], g.x0 + g.lean(p, i), g.x1 + g.lean(p, i), i == last && !alone ? e : g.x1 + g.lean(p, i), g.mid(i), 13);
        if (g.shown < (d.agendaDeal == null ? 2 : 1)) p.left(d.todosTotal > 0 ? "其余都做完了" : "今天没有别的安排", g.x0 + 3, y + 4.4f, p.note(12, s.soft));
    }

    private static void empty(VelvetPen p, VelvetSnapshot d, float x0, float t, float x1, float b) {
        VelvetSkin s = p.s;
        float cy = (t + b) / 2, w = x1 - x0;
        // 快照里最多带十二条：全在桌面上勾完了、后面还有的，请人进 App
        boolean more = d.agendaKnown && d.agendaLeft > 0, done = d.agendaKnown && d.todosTotal > 0 && !more;
        Paint a = p.label(14, s.ink), n = p.note(11.5f, s.soft);
        String big = more ? "还有 " + d.agendaLeft + " 件" : done ? "今天的都做完了" : d.nothing();
        String sub = more ? "打开 App 接着做" : !d.agendaKnown ? "任务就会出现在这里" : done ? "歇一会儿吧" : "去添一件今天要做的事";
        boolean two = b - t > 44;
        if (done && w > 150) p.bullet(x0 + 6, two ? cy - 6 : cy, 7, true);
        float x = done && w > 150 ? x0 + 20 : x0;
        p.left(VelvetPen.fit(big, a, x1 - x), x, two ? cy - 1 : cy + 5, a);
        if (two) p.left(VelvetPen.fit(sub, n, x1 - x), x, cy + 16, n);
    }

    /** 纸上的一列：BIG DEAL 一条、能勾的任务若干行；还有空地方才写一起进步那一句 */
    private static void list(VelvetPen p, VelvetSnapshot d, Rows g, float size) {
        VelvetSkin s = p.s;
        if (!d.agendaKnown || (d.agendaDeal == null && d.agendaItems.length == 0 && g.old == 0)) { empty(p, d, g.x0 + 2, g.t, g.x1, g.b); return; }
        if (d.agendaDeal != null) dealRow(p, d.agendaDeal, g.x0 - 3, g.dealT, g.x1 + 4, g.dealB);
        for (int i = 0; i < g.old; i++) doneRow(p, d.agendaDone[i], g.x0 + g.lean(p, g.shown + i), g.x1 + g.lean(p, g.shown + i), g.mid(g.shown + i), size + (g.pitch >= 34 ? 0.8f : 0));
        for (int i = 0; i < g.shown; i++) itemRow(p, d.agendaItems[i], g.x0 + g.lean(p, i), g.x1 + g.lean(p, i), g.x1 + g.lean(p, i), g.mid(i), size + (g.pitch >= 34 ? 0.8f : 0));
        if (d.agendaItems.length == 0 && g.old == 0) p.left(d.todosTotal > 0 ? "其余都做完了" : "今天没有别的安排", g.x0 + 3, g.mid(0) + 4.2f, p.note(12.5f, s.soft));
    }

    /** 今天做完的一条：淡一档，只留个勾。点它和点标题一样，打开 App */
    private static void doneRow(VelvetPen p, String title, float x0, float x1, float cy, float size) {
        p.ticked(x0 + 8.5f, cy);
        Paint u = p.user(size, VelvetSkin.mix(p.s.soft, p.s.sheet, 0.12f));
        p.left(VelvetPen.fit(title, u, x1 - x0 - 25), x0 + 25, cy + size * 0.35f, u);
    }

    /** 刚在桌面上勾过、还能撤回 */
    private static boolean fresh(VelvetSnapshot.AgendaItem it) { return it.ticked || it.bumped; }

    /** 「撤回」那枚小签连同左边的空，占多宽 */
    private static float undoWidth(VelvetPen p) { return p.chipWidth("撤回", 11) + 5; }

    /** 一条任务：勾选框、标题、右边是计次和截止。刚勾完的划掉，最右边（x1）是「撤回」；end = 字写到哪为止 */
    private static void itemRow(VelvetPen p, VelvetSnapshot.AgendaItem it, float x0, float x1, float end, float cy, float size) {
        VelvetSkin s = p.s;
        boolean narrow = x1 - x0 < 170, can = it.id.length() > 0;
        float base = cy + size * 0.35f, e = end, x = x0 + 25;
        if (can) p.tick(x0 + 8.5f, cy, it.ticked, it.target > 1, it.count / (float) it.target, it.important);
        else { p.bullet(x0 + 6, cy, 5, it.important); x = x0 + 17; }
        if (fresh(it)) {
            p.chip("撤回", x1 - p.chipWidth("撤回", 11) + 2, cy, 11, s.track, s.ink, 6);
            e = Math.min(e, x1 - undoWidth(p));
        } else {
            if (it.daysLeft != null && (!narrow || it.daysLeft <= 0)) {
                int n = it.daysLeft;
                String dl = narrow ? (n < 0 ? "逾期" : "今天") : VelvetSnapshot.deadlineTag(n, false);
                e = p.right(dl, e, base, p.label(size - 2, n <= 0 ? s.urgent : s.soft)) - 7;
            } else if (it.with.length() > 0 && !narrow) {
                e = p.right(it.with, e, base, p.user(size - 2.2f, it.nudged ? s.urgent : s.soft)) - 7;
            }
        }
        if (it.target > 1) e = p.right(it.count + "/" + it.target, e, base, p.num(size - 0.5f, it.bumped ? s.accentInk : s.soft)) - 7;
        if (it.important && !it.ticked && can) { p.bullet(x + 3.6f, cy, 3.9f, true); x += 11; }
        Paint u = p.user(size, it.ticked ? s.soft : s.ink);
        String t = VelvetPen.fit(it.title, u, e - x);
        float to = p.left(t, x, base, u);
        if (it.ticked) p.c.drawLine(x - 0.6f, cy + 0.6f, to + 1.4f, cy + 0.6f, VelvetPen.line(s.soft, 1.5f));
    }

    /** BIG DEAL：纸上最重的一条。底下一根细线 = 立项到截止走了多少 */
    private static void dealRow(VelvetPen p, VelvetSnapshot.AgendaDeal deal, float l, float t, float r, float b) {
        VelvetSkin s = p.s;
        boolean inkPlate = s.kind == VelvetSkin.P4 && !s.dark || s.kind == VelvetSkin.P5;
        int plate = inkPlate ? s.ink : s.accent;
        int on = s.kind == VelvetSkin.P4 && !s.dark ? VelvetSkin.hex("#fff6d0") : s.onAccent;
        Path shape = s.kind == VelvetSkin.P3 ? VelvetPen.slab(l, t, r, b, 7)
            : s.kind == VelvetSkin.P5 ? VelvetPen.rough(l, t, r, b, 3.2f, 11)
            : VelvetPen.round(l, t, r, b, s.kind == VelvetSkin.P4 ? 10 : 8);
        p.c.drawPath(shape, VelvetPen.fill(plate));
        boolean urgent = deal.daysLeft != null && deal.daysLeft <= 2;
        if (deal.timeUsed != null) {
            // 线收在板子里面：贴着底边画的话，浅色那截会和纸连成一片，板子像缺了一块
            float q = Math.max(0, Math.min(100, deal.timeUsed)) / 100f, a = l + 12, z = r - 12, y = b - 3.9f;
            int run = s.kind == VelvetSkin.P5 || (s.kind == VelvetSkin.P4 && !s.dark) ? s.accent : on;
            p.c.drawLine(a, y, z, y, VelvetPen.line(VelvetSkin.alpha(on, 0.24f), 1.9f));
            if (q > 0) p.c.drawLine(a, y, a + (z - a) * q, y, VelvetPen.line(run, 1.9f));
        }
        float cy = (t + b) / 2 - (deal.timeUsed != null ? 2.6f : 0), base = cy + 4.6f, e = r - 11;
        boolean narrow = r - l < 180;
        if (deal.daysLeft != null) {
            int n = deal.daysLeft;
            String lb = narrow ? (n > 0 ? n + " 天" : n == 0 ? "今天" : "逾期") : n > 0 ? "剩 " + n + " 天" : n == 0 ? "今天截止" : "已过截止";
            if (urgent) {
                int cp = s.kind == VelvetSkin.P5 ? s.accent : s.kind == VelvetSkin.P4 && !s.dark ? VelvetSkin.hex("#ffd900") : s.dark ? s.bg : Color.WHITE;
                int ct = s.kind == VelvetSkin.P5 ? s.onAccent : s.kind == VelvetSkin.P4 && !s.dark ? s.ink : s.urgent;
                float w = p.chipWidth(lb, 11);
                p.chip(lb, e - w + 3, cy, 11, cp, ct, 7);
                e -= w + 5;
            } else e = p.right(lb, e, base - 0.4f, p.label(11.5f, on)) - 9;
        }
        if (deal.total > 0 && !narrow) e = p.right(deal.done + "/" + deal.total, e, base, p.num(12.5f, VelvetSkin.mix(plate, on, 0.78f))) - 9;
        Paint u = p.user(13, on);
        p.left(VelvetPen.fit(deal.title, u, e - l - 12), l + 12, base, u);
    }

    // ── 牌与月 ──────────────────────────────────────────────────────────

    /** 方的：牌面满铺，下面一条写牌名和月相。拉宽了就换成「整张牌 + 右边的字」 */
    private static void tarot(VelvetPen p, VelvetSnapshot d) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H;
        if (W > H * 1.35f) { tarotWide(p, d); return; }
        boolean drawn = d.tarotName != null && d.tarotName.length() > 0;
        Bitmap art = drawn ? p.art(d.tarotSet(), d.tarotId, W) : null;
        float bh = 47;
        if (art != null) p.picture(art, 0, 0, W, H, H > W * 1.3f ? 0.35f : 0.16f, "p3".equals(d.tarotSet()) ? 1 : 1.09f, d.tarotReversed);
        else {
            p.backdrop(W * 0.7f, H * 0.34f, null, 0, 0, 0);
            float r = Math.min(W, H - bh) * 0.24f, cy = (H - bh) / 2 + 4;
            Path m = s.kind == VelvetSkin.P5 ? VelvetPen.penta(W / 2, cy, r) : VelvetPen.spark(W / 2, cy, r * 1.15f);
            p.c.drawPath(m, VelvetPen.fill(s.kind == VelvetSkin.P5 ? s.onBg : s.hero));
        }
        // 底下那条
        Path band = new Path();
        int plate, on, soft;
        float y = H - bh;
        switch (s.kind) {
            case VelvetSkin.P4:
                band = VelvetPen.round(-1, y, W + 1, H + 24, 17);
                plate = s.sheet; on = s.ink; soft = s.soft;
                break;
            case VelvetSkin.P5:
                p.c.drawPath(VelvetPen.rough(-6, y - 5, W + 6, H + 20, 7, 33), VelvetPen.fill(s.onAccent));
                band = VelvetPen.rough(-6, y - 1, W + 6, H + 20, 6, 35);
                plate = Color.BLACK; on = s.onAccent; soft = s.onBgSoft;
                break;
            case VelvetSkin.PLAIN:
                band = VelvetPen.round(-1, y, W + 1, H + 24, 15);
                plate = s.dark ? s.sheet : Color.WHITE; on = s.ink; soft = s.soft;
                break;
            default:
                band.moveTo(0, y + 9); band.lineTo(W, y - 3); band.lineTo(W, H); band.lineTo(0, H); band.close();
                plate = s.dark ? s.bg : s.ink; on = Color.WHITE; soft = VelvetSkin.mix(plate, Color.WHITE, 0.68f);
        }
        p.c.drawPath(band, VelvetPen.fill(plate));
        float x = 14, y1 = H - 24, y2 = H - 9.5f;
        Paint np = drawn ? p.user(17, on) : p.label(16, on), rp = p.label(11.5f, soft);
        if (s.kind == VelvetSkin.P3) np.setTextSkewX(VelvetPen.SKEW);
        float tail = drawn && d.tarotReversed ? rp.measureText("逆位") + 7 : 0;
        float ne = p.left(VelvetPen.fit(drawn ? d.tarotName : "今天还没抽", np, W - x * 2 - tail), x, y1, np);
        if (tail > 0) p.left("逆位", ne + 7, y1, rp);
        if (d.moonName.length() > 0) {
            p.moon(d.moonPhase, x + 5, y2 - 3.9f, 5, true);
            Paint m = p.label(11.5f, soft);
            p.left(VelvetPen.fit(d.moonName + " · " + Math.round(d.moonIllum * 100) + "%", m, W - x * 2 - 14), x + 14, y2, m);
        }
        p.fortune(d, W - 9, 19, 12.5f);
    }

    private static void tarotWide(VelvetPen p, VelvetSnapshot d) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H, ch = H - 27, cw = ch * 0.625f, x = 14 + cw + 18, r = W - 15;
        boolean drawn = d.tarotName != null && d.tarotName.length() > 0;
        p.backdrop(14 + cw, H * 0.34f, null, 0, 0, 0);
        p.card(d, 14, 12.5f, cw, ch, false);
        p.left("今天的牌", x, 29, p.label(12, s.onBgSoft));
        p.fortune(d, r, 25, 13);
        float size = 31;
        Paint np = drawn ? p.user(size, s.onBg) : p.label(size, s.onBg);
        if (s.kind == VelvetSkin.P3) np.setTextSkewX(VelvetPen.SKEW);
        String name = drawn ? d.tarotName : "还没抽";
        while (size > 16 && np.measureText(name) > r - x) np.setTextSize(size -= 1);
        float mid = H * 0.56f;
        p.left(VelvetPen.fit(name, np, r - x), x, mid, np);
        if (drawn) p.left(d.tarotReversed ? "逆位" : "正位", x, mid + 19, p.label(13, s.onBgSoft));
        if (d.moonName.length() > 0) {
            p.moon(d.moonPhase, x + 6.5f, H - 20.5f, 6.5f, true);
            Paint m = p.label(12.5f, s.onBg);
            p.left(VelvetPen.fit(d.moonName + " · " + Math.round(d.moonIllum * 100) + "%", m, r - x - 19), x + 19, H - 16, m);
        }
    }
}
