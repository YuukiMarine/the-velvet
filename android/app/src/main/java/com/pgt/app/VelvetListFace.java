package com.pgt.app;

import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;

/**
 * 「清单」小组件（第 47 批 e 重排）。
 *
 * 作者：字和空隙都太大，4×2 只放得下两三条，以前那样的疏密才对。现在一行 18dp 起，4×2 排得下六条（有大事时一条大事加五条）；
 * 样子跟 App 里的列表走：不再垫一整张白纸，字直接写在底上，下一件该做的那条亮起来——
 *   蓝粉  从左边伸进来的白条、上沿一道粉；其余白字写在水里
 *   黄    奶油卡上一条深灰带，上绿下红
 *   红    黑底上一条红纸；其余白字
 *   自定义 淡淡一条强调色
 * 唯一把任务标题摆上桌面的组件（其余只出数字），组件描述里写明了会显示标题。
 */
final class VelvetListFace {

    private VelvetListFace() { }

    /** 每一行摆在哪（第 38 批 jj）：画和点用同一份，永远对得上（VelvetWidgetAgenda 按它铺点击区） */
    static final class Rows {
        /** 勾选框那一列从 x0 往右占多宽、「撤回」那一列从 x1 往左占多宽 */
        static final float TICK_W = 26, UNDO_W = 46;
        /** 一行最矮几 dp：再矮手指就点不准了 */
        private static final float LEAST = 18;
        /** 任务从 top 起，每行 pitch 高 */
        float x0, x1, top, pitch, dealT = -1, dealB, from;
        int shown;
        /** 露出来的里面还没做完的有几条（刚勾完、停在原地的不算） */
        int open;
        /** 没做完的下面还能排几条做完的 */
        int old;

        static Rows of(VelvetSnapshot d, VelvetFaces.Box box) {
            Rows g = new Rows();
            float end;
            if (box.strip) { g.x0 = 11; g.x1 = box.W - 74; g.from = 5; end = box.H - 5; }
            else { g.x0 = box.square ? 9 : 12; g.x1 = box.W - (box.square ? 10 : 13); g.from = box.square ? 33 : 31; end = box.H - 6; }
            float least = LEAST / box.dp, room = end - g.from, y = g.from;
            int slots = Math.max(1, (int) Math.floor(room / least + 0.04f));
            boolean deal = d.agendaDeal != null;
            int rows = deal ? Math.max(1, slots - 1) : slots;
            g.shown = Math.min(d.agendaItems.length, rows);
            for (int i = 0; i < g.shown; i++) if (!d.agendaItems[i].ticked) g.open++;
            g.old = Math.min(d.agendaDone.length, rows - g.shown);
            int lines = Math.max(1, g.shown + g.old) + (deal ? 1 : 0);
            // 东西少的时候一行松一点，但不摊满整块
            g.pitch = Math.min(room / lines, Math.max(least, box.strip ? 21 : 23.5f));
            if (deal) { g.dealT = y; g.dealB = y + g.pitch - 1.5f; y += g.pitch; }
            g.top = y;
            return g;
        }

        float mid(int i) { return top + pitch * (i + 0.5f); }
    }

    /** 一行字用的几种颜色：写在底上、写在亮起来的那条上，各一份 */
    private static final class Tone {
        final int text, soft, hot, box, full, mark;
        Tone(int text, int soft, int hot, int box, int full, int mark) { this.text = text; this.soft = soft; this.hot = hot; this.box = box; this.full = full; this.mark = mark; }
    }

    private static int hex(String s) { return VelvetSkin.hex(s); }

    /** 写在底上的 */
    private static Tone plain(VelvetSkin s) {
        switch (s.kind) {
            case VelvetSkin.P3: return new Tone(Color.WHITE, VelvetSkin.mix(s.foam, Color.WHITE, 0.35f), hex(s.dark ? "#ff9dc0" : "#ffc0d8"), s.foam, s.foam, s.deep);
            case VelvetSkin.P4: return new Tone(s.ink, s.soft, s.urgent, s.dark ? s.soft : s.ink, hex("#55c34f"), Color.WHITE);
            case VelvetSkin.P5: return new Tone(s.onBg, s.onBgSoft, hex("#ff5a60"), s.onBg, s.accent, s.onAccent);
            default: return new Tone(s.ink, s.soft, s.urgent, s.accent, s.accent, s.onAccent);
        }
    }

    /** 写在亮起来的那条上的 */
    private static Tone lit(VelvetSkin s) {
        switch (s.kind) {
            case VelvetSkin.P3: return new Tone(s.ink, s.soft, s.urgent, s.accent, s.accent, s.onAccent);
            case VelvetSkin.P4: return s.dark ? new Tone(s.onAccent, hex("#5a4a10"), hex("#a3200c"), s.onAccent, hex("#2f8a2b"), Color.WHITE) : new Tone(hex("#ffe52e"), hex("#cfc69a"), hex("#ffb060"), hex("#ffe52e"), hex("#55c34f"), Color.WHITE);
            case VelvetSkin.P5: return new Tone(Color.WHITE, hex("#ffd2cf"), Color.WHITE, Color.WHITE, Color.BLACK, Color.WHITE);
            default: return plain(s);
        }
    }

    static void draw(VelvetPen p, VelvetSnapshot d, VelvetFaces.Box box) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H;
        Rows g = Rows.of(d, box);
        p.backdrop(box.strip ? 90 : 84, 30, null, 0, 0, 0);
        // 蓝粉：列表那一截把水压暗一档，白字才稳；黄：列表垫一张奶油卡
        if (s.kind == VelvetSkin.P3) p.c.drawRect(0, box.strip ? 0 : g.from - 2, W, H, VelvetPen.fill(VelvetSkin.alpha(s.deep, 0.34f)));
        if (s.kind == VelvetSkin.P4) p.c.drawPath(VelvetPen.round(5, g.from - 3, box.strip ? g.x1 + 8 : W - 5, H - 3, 13), VelvetPen.fill(s.sheet));
        // 红：星只垫在抬头后面，列表那一截是黑的（红字红星叠在一起看不清）
        if (s.kind == VelvetSkin.P5) {
            Path night = VelvetPen.rough(-8, g.from - (box.strip ? 10 : 2), box.strip ? g.x1 + 10 : W + 8, H + 10, 5, 23);
            p.c.drawPath(night, VelvetPen.fill(Color.BLACK));
            // 两道暗红：条目少的时候下面不是一整块死黑
            p.c.save();
            p.c.clipPath(night);
            for (float x : new float[] { 0.40f, 0.78f }) p.c.drawPath(VelvetPen.slab(W * (x - 0.10f), 0, W * (x + 0.14f), H, W * 0.10f), VelvetPen.fill(hex("#2a0006")));
            p.c.restore();
        }
        if (box.strip) side(p, d, g); else head(p, d, g, box.square);
        float size = box.square ? 12 : 12.5f;
        if (!d.agendaKnown || (d.agendaDeal == null && d.agendaItems.length == 0 && g.old == 0)) { empty(p, d, g, box); return; }
        if (d.agendaDeal != null) deal(p, d.agendaDeal, g);
        int next = -1;
        for (int i = 0; i < g.shown && next < 0; i++) if (!d.agendaItems[i].ticked) next = i;
        for (int i = 0; i < g.shown + g.old; i++) {
            boolean on = i == next;
            if (on) lamp(p, g, i, box);
            else if (i + 1 < g.shown + g.old && i + 1 != next) p.c.drawLine(g.x0 + 2, g.top + g.pitch * (i + 1), g.x1, g.top + g.pitch * (i + 1), VelvetPen.line(VelvetSkin.alpha(s.kind == VelvetSkin.P3 || s.kind == VelvetSkin.P5 ? Color.WHITE : s.ink, 0.14f), 0.7f));
            Tone t = on ? lit(s) : plain(s);
            if (i < g.shown) item(p, d.agendaItems[i], g.x0, g.x1, g.mid(i), size, t, on && !box.square);
            else gone(p, d.agendaDone[i - g.shown], g.x0, g.x1, g.mid(i), size, t);
        }
        if (d.agendaItems.length == 0 && g.old == 0) p.left(d.todosTotal > 0 ? "其余都做完了" : "今天没有别的安排", g.x0 + 3, g.mid(0) + 4.2f, p.note(12, plain(s).soft));
    }

    // ── 抬头 ────────────────────────────────────────────────────────────

    /** 一行说完：2/5、任务条、宣告卡还剩几天 */
    private static void head(VelvetPen p, VelvetSnapshot d, Rows g, boolean square) {
        VelvetSkin s = p.s;
        float W = p.W, base = 22;
        if (d.todosTotal <= 0) {
            int[] ymd = d.ymd();
            float e = p.left(ymd[1] + " 月 " + ymd[2] + " 日", g.x0, base - 0.5f, p.label(15, s.onBg));
            p.left(VelvetFaces.weekday(ymd), e + 7, base - 0.5f, p.label(12, s.onBgSoft));
            if (!square) card(p, d, e + 40, base - 1.5f);
            return;
        }
        float x = p.left(d.todosDone + "/" + d.todosTotal, g.x0, base + 1, p.num(square ? 21 : 23, s.hero)) + 9;
        boolean all = d.agendaKnown && d.agendaLeft == 0;
        // 排不下全部：说一声还剩几件
        String say = all ? (square ? "都做完了" : "今天的都做完了") : d.agendaKnown && d.agendaLeft > g.open ? "还剩 " + d.agendaLeft + " 件" : "今日任务";
        x = p.left(say, x, base - 1.5f, p.label(12, s.onBg)) + 10;
        float e = square ? W - 11 : card(p, d, x + 46, base - 1.5f);
        if (e - x > 24) p.bar(x, base - 8.6f, e - x, 6, d.todosDone * 100f / d.todosTotal, true);
    }

    /** 宣告卡：名字 + 剩 12 天，贴着右边写；返回从哪儿开始的 */
    private static float card(VelvetPen p, VelvetSnapshot d, float least, float base) {
        VelvetSkin s = p.s;
        float e = p.W - 13;
        if (d.cardTitle == null || d.cardTitle.length() == 0) return e;
        Paint q = p.label(11, s.onBg), u = p.user(11, s.onBgSoft);
        String tail = d.cardDaysLeft != null ? VelvetFaces.leftText(d.cardDaysLeft) : d.cardPercent + "%";
        if (e - q.measureText(tail) < least) return e;
        float x = p.right(tail, e, base, q);
        String t = VelvetPen.fit(d.cardTitle, u, Math.min(96, x - 5 - least));
        if (t.length() > 1) x = p.right(t, x - 5, base, u);
        return x - 10;
    }

    /** 4×1：分数竖着摆在右边 */
    private static void side(VelvetPen p, VelvetSnapshot d, Rows g) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H, cx = W - 34;
        if (d.todosTotal <= 0) {
            int[] ymd = d.ymd();
            p.mid(ymd[1] + "/" + ymd[2], cx, H / 2 + 1, p.num(21, s.hero));
            p.mid(VelvetFaces.weekday(ymd), cx, H / 2 + 17, p.label(11, s.onBg));
            return;
        }
        boolean more = d.agendaKnown && d.agendaLeft > g.open;
        float y = H / 2 + (more ? 9 : 6);
        p.mid(d.todosDone + "/" + d.todosTotal, cx, y, p.num(more ? 24 : 27, s.hero));
        p.bar(cx - 24, y + 7, 48, 5.5f, d.todosDone * 100f / d.todosTotal, true);
        if (more) p.mid("还剩 " + d.agendaLeft + " 件", cx, H / 2 - 17, p.label(10.5f, s.onBg));
    }

    // ── 一行 ────────────────────────────────────────────────────────────

    /** 下一件该做的：整条亮起来 */
    private static void lamp(VelvetPen p, Rows g, int i, VelvetFaces.Box box) {
        VelvetSkin s = p.s;
        float t = g.top + g.pitch * i + 0.5f, b = t + g.pitch - 1, r = box.strip ? g.x1 + 6 : p.W - 7;
        switch (s.kind) {
            case VelvetSkin.P3:
                p.c.drawPath(VelvetPen.round(-12, t - 1.6f, r + 1.4f, b - 1, 4), VelvetPen.fill(s.due));
                p.c.drawPath(VelvetPen.round(-12, t, r, b, 4), VelvetPen.fill(s.dark ? hex("#e9fff6") : Color.WHITE));
                break;
            case VelvetSkin.P4: {
                float l = 5;
                Path q = VelvetPen.slab(l, t, r, b, 0);
                p.c.drawPath(q, VelvetPen.fill(s.dark ? s.accent : hex("#332e2a")));
                p.c.drawRect(l, t, r, t + 1.1f, VelvetPen.fill(hex("#74d63c")));
                p.c.drawRect(l, b - 1.1f, r, b, VelvetPen.fill(hex("#e5243a")));
                break;
            }
            case VelvetSkin.P5:
                p.c.drawPath(VelvetPen.rough(-6, t - 1, r + 2, b + 1.5f, 3.4f, 17), VelvetPen.fill(Color.WHITE));
                p.c.drawPath(VelvetPen.rough(-6, t, r, b + 0.5f, 3, 19), VelvetPen.fill(s.accent));
                break;
            default:
                p.c.drawPath(VelvetPen.round(6, t, r, b, 7), VelvetPen.fill(VelvetSkin.mix(s.bg, s.accent, s.dark ? 0.24f : 0.13f)));
                p.c.drawPath(VelvetPen.round(6, t + 3, 8.6f, b - 3, 2), VelvetPen.fill(s.accent));
        }
    }

    private static boolean fresh(VelvetSnapshot.AgendaItem it) { return it.ticked || it.bumped; }

    /** 勾选框、标题、右边是计次和截止。刚勾完的划掉，最右边是「撤回」 */
    private static void item(VelvetPen p, VelvetSnapshot.AgendaItem it, float x0, float x1, float cy, float size, Tone t, boolean tag) {
        VelvetSkin s = p.s;
        boolean narrow = x1 - x0 < 170, can = it.id.length() > 0;
        float base = cy + size * 0.35f, e = x1, x = x0 + 20;
        if (can) tick(p, x0 + 7, cy, 6, it.ticked, it.target > 1, it.count / (float) it.target, t);
        else { p.bullet(x0 + 6, cy, 4.2f, it.important); x = x0 + 16; }
        if (fresh(it)) {
            float w = p.chipWidth("撤回", 10.5f);
            p.chip("撤回", x1 - w + 2, cy, 10.5f, s.track, s.ink, 6);
            e = x1 - w - 5;
        } else if (it.daysLeft != null && (!narrow || it.daysLeft <= 0)) {
            int n = it.daysLeft;
            e = p.right(narrow ? (n < 0 ? "逾期" : "今天") : VelvetSnapshot.deadlineTag(n, false), e, base, p.label(size - 2, n <= 0 ? t.hot : t.soft)) - 7;
        } else if (it.with.length() > 0 && !narrow) {
            e = p.right(it.with, e, base, p.user(size - 2, it.nudged ? t.hot : t.soft)) - 7;
        } else if (tag && it.target <= 1 && s.kind != VelvetSkin.PLAIN) {
            Paint q = p.num(size - 2, s.kind == VelvetSkin.P3 ? s.due : t.text);
            e = p.right("NEXT", e, base, q) - 7;
        }
        if (it.target > 1) e = p.right(it.count + "/" + it.target, e, base, p.num(size - 0.5f, it.bumped ? t.full : t.soft)) - 7;
        if (it.important && !it.ticked && can) { star(p, x + 3.6f, cy, t); x += 11; }
        Paint u = p.user(size, it.ticked ? t.soft : t.text);
        float to = p.left(VelvetPen.fit(it.title, u, e - x), x, base, u);
        if (it.ticked) p.c.drawLine(x - 0.6f, cy + 0.6f, to + 1.4f, cy + 0.6f, VelvetPen.line(t.soft, 1.4f));
    }

    /** 重要：每套皮肤自己的符号。写在红条上的星得换成白的才看得见 */
    private static void star(VelvetPen p, float cx, float cy, Tone t) {
        if (p.s.kind == VelvetSkin.P5) p.c.drawPath(VelvetPen.penta(cx, cy, 4.9f), VelvetPen.fill(t.box));
        else if (p.s.kind == VelvetSkin.P4 && t.text != p.s.ink) p.c.drawPath(VelvetPen.spark(cx, cy, 5.4f), VelvetPen.fill(t.text));
        else p.bullet(cx, cy, 3.8f, true);
    }

    /** 今天做完的一条：淡一档，只留个勾。点它和点标题一样，打开 App */
    private static void gone(VelvetPen p, String title, float x0, float x1, float cy, float size, Tone t) {
        Path v = new Path();
        v.moveTo(x0 + 3.2f, cy + 0.3f); v.lineTo(x0 + 6, cy + 3.1f); v.lineTo(x0 + 11.4f, cy - 3.3f);
        p.c.drawPath(v, VelvetPen.line(VelvetSkin.alpha(t.full, 0.85f), 2));
        Paint u = p.user(size, VelvetSkin.alpha(t.text, 0.55f));
        p.left(VelvetPen.fit(title, u, x1 - x0 - 20), x0 + 20, cy + size * 0.35f, u);
    }

    /** 勾选框：蓝粉斜框、黄 / 自定义圆圈、红方框。计次的里面从底下往上按进度填，中间一个「＋」 */
    private static void tick(VelvetPen p, float cx, float cy, float r, boolean done, boolean count, float part, Tone t) {
        int kind = p.s.kind;
        Path box = kind == VelvetSkin.P3 ? VelvetPen.slab(cx - r, cy - r, cx + r, cy + r, 3) : kind == VelvetSkin.P5 ? VelvetPen.rough(cx - r, cy - r, cx + r, cy + r, 1.4f, 33) : VelvetPen.round(cx - r, cy - r, cx + r, cy + r, r);
        if (done) {
            p.c.drawPath(box, VelvetPen.fill(t.full));
            Path v = new Path();
            v.moveTo(cx - 3, cy + 0.2f); v.lineTo(cx - 0.8f, cy + 2.4f); v.lineTo(cx + 3.3f, cy - 2.5f);
            p.c.drawPath(v, VelvetPen.line(t.mark, 1.9f));
            return;
        }
        if (count && part > 0) {
            p.c.save();
            p.c.clipPath(box);
            p.c.drawRect(cx - r, cy + r - 2 * r * Math.min(1, part), cx + r, cy + r, VelvetPen.fill(VelvetSkin.alpha(t.full, 0.38f)));
            p.c.restore();
        }
        p.c.drawPath(box, VelvetPen.line(t.box, 1.6f));
        if (count) {
            Paint q = VelvetPen.line(t.box, 1.5f);
            p.c.drawLine(cx - 2.6f, cy, cx + 2.6f, cy, q);
            p.c.drawLine(cx, cy - 2.6f, cx, cy + 2.6f, q);
        }
    }

    /** BIG DEAL：列表最上面一条。底下一根细线 = 立项到截止走了多少 */
    private static void deal(VelvetPen p, VelvetSnapshot.AgendaDeal d, Rows g) {
        VelvetSkin s = p.s;
        float l = g.x0 - 3, r = g.x1 + 4, t = g.dealT, b = g.dealB, cy = (t + b) / 2 - (d.timeUsed != null ? 1 : 0), base = cy + 4.3f, e = r - 8;
        int plate = s.kind == VelvetSkin.P3 ? VelvetSkin.alpha(s.deep, 0.72f) : s.kind == VelvetSkin.P5 ? s.sheet : s.kind == VelvetSkin.P4 && !s.dark ? hex("#ffe08a") : s.kind == VelvetSkin.P4 ? s.track : s.accent;
        int on = s.kind == VelvetSkin.P3 ? Color.WHITE : s.kind == VelvetSkin.P5 || s.kind == VelvetSkin.P4 ? s.ink : s.onAccent;
        int run = s.kind == VelvetSkin.P3 ? s.sheetLine : s.kind == VelvetSkin.PLAIN ? s.onAccent : s.kind == VelvetSkin.P4 && !s.dark ? hex("#c25a00") : s.accent;
        Path shape = s.kind == VelvetSkin.P3 ? VelvetPen.slab(l, t, r, b, 5) : s.kind == VelvetSkin.P5 ? VelvetPen.rough(l, t, r, b, 2.6f, 11) : VelvetPen.round(l, t, r, b, 7);
        p.c.drawPath(shape, VelvetPen.fill(plate));
        if (d.timeUsed != null) {
            float q = Math.max(0, Math.min(100, d.timeUsed)) / 100f;
            p.c.save();
            p.c.clipPath(shape);
            p.c.drawRect(l, b - 2, r, b, VelvetPen.fill(VelvetSkin.alpha(run, 0.28f)));
            p.c.drawRect(l, b - 2, l + (r - l) * q, b, VelvetPen.fill(run));
            p.c.restore();
        }
        boolean narrow = r - l < 180;
        if (d.daysLeft != null) {
            int n = d.daysLeft;
            String lb = narrow ? (n > 0 ? n + " 天" : n == 0 ? "今天" : "逾期") : n > 0 ? "剩 " + n + " 天" : n == 0 ? "今天截止" : "已过截止";
            e = p.right(lb, e, base - 0.3f, p.label(11, n <= 2 ? (s.kind == VelvetSkin.P3 ? plain(s).hot : s.kind == VelvetSkin.PLAIN ? on : s.urgent) : on)) - 8;
        }
        if (d.total > 0 && !narrow) e = p.right(d.done + "/" + d.total, e, base, p.num(12, VelvetSkin.alpha(on, 0.8f))) - 8;
        float x = l + 9;
        x = p.left("BIG", x, base - 0.3f, p.num(10.5f, run)) + 6;
        Paint u = p.user(12.5f, on);
        p.left(VelvetPen.fit(d.title, u, e - x), x, base, u);
    }

    private static void empty(VelvetPen p, VelvetSnapshot d, Rows g, VelvetFaces.Box box) {
        Tone t = plain(p.s);
        float b = p.H - 5, cy = (g.from + b) / 2, w = g.x1 - g.x0;
        // 快照里最多带十二条：全在桌面上勾完了、后面还有的，请人进 App
        boolean more = d.agendaKnown && d.agendaLeft > 0, done = d.agendaKnown && d.todosTotal > 0 && !more, two = b - g.from > 44;
        Paint a = p.label(14, t.text), n = p.note(11.5f, t.soft);
        String big = more ? "还有 " + d.agendaLeft + " 件" : done ? "今天的都做完了" : d.nothing();
        String sub = more ? "打开 App 接着做" : !d.agendaKnown ? "任务就会出现在这里" : done ? "歇一会儿吧" : "去添一件今天要做的事";
        float x = g.x0 + 3;
        if (done && w > 150) { p.bullet(x + 6, two ? cy - 6 : cy, 7, true); x += 20; }
        p.left(VelvetPen.fit(big, a, g.x1 - x), x, two ? cy - 1 : cy + 5, a);
        if (two) p.left(VelvetPen.fit(sub, n, g.x1 - x), x, cy + 16, n);
    }
}
