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

    static final int DAILY = 0, JOURNEY = 1, AGENDA = 2, TAROT = 3, CALENDAR = 4, MOMENT = 5, DATE = 6;

    /** 位图长边上限（见 VelvetPen 的类注释） */
    private static final int MAX_EDGE = 1080;

    private static final String[] WEEK = { "日", "一", "二", "三", "四", "五", "六" };

    private VelvetFaces() { }

    /** 1dp 画几个像素：屏幕密度，但长边不超过上限 */
    static float scale(float wDp, float hDp, float density) { return Math.min(density, MAX_EDGE / Math.max(wDp, hDp)); }

    /** 读屏念的那一句：和画面一样，只有数字（清单也不念标题） */
    static String spoken(Context ctx, VelvetSnapshot d, int which) {
        if (which == MOMENT || which == DATE) return VelvetSkyFace.spoken(d);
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
        /** 「此刻」：把几点也写进图里（设置里的样子、出图测试）。桌面上的留空，由 TextClock 自己走 */
        String clock;

        Box(int which, float wDp, float hDp, float density, float cornerDp) {
            float px = scale(wDp, hDp, density);
            wPx = Math.max(1, Math.round(wDp * px));
            hPx = Math.max(1, Math.round(hDp * px));
            boolean square = which == TAROT || (which == AGENDA && wDp < 220) || (which == MOMENT && wDp < 220 && hDp >= 100);
            strip = !square && which != CALENDAR && hDp < 100 && (which == MOMENT || hDp < wDp * 0.42f);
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
        VelvetPen p = new VelvetPen(ctx, VelvetSkin.of(d), bmp, b.k, b.radius, which == DATE);
        // 「此刻」「日期牌」不靠快照也画得出来：几号、月相都按手机的钟算
        if (!d.present && which != MOMENT && which != DATE) { notSynced(p); return bmp; }
        switch (which) {
            case DAILY: if (b.strip) dailyStrip(p, d); else daily(p, d); break;
            case JOURNEY: if (b.strip) journeyStrip(p, d); else journey(p, d); break;
            case AGENDA: VelvetListFace.draw(p, d, b); break;
            case TAROT: tarot(p, d); break;
            case MOMENT: VelvetSkyFace.draw(p, d, b); break;
            case DATE: VelvetDateFace.draw(p, d); break;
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
    static String leftText(int days) {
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
