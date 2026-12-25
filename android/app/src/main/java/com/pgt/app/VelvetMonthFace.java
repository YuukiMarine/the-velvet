package com.pgt.app;

import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;

import java.util.Calendar;

/**
 * 「月历」小组件（第 38 批 hh 重画）。
 *
 * 左边一栏：几号、周几、这个月记了几天、最近的一个截止；右边整月的格子——记得越多颜色越深，
 * 有截止的那天右上角一枚记号（每套皮肤自己的符号），今天那格整块反色。只有数字，不带任何任务标题。
 *
 * 点哪天就打开哪天的记录：格子的位置由 Layout 算，画的时候用、铺点击区的时候也用（VelvetWidgetCalendar），
 * 所以两边永远对得上。拉高了换成「顶上一条、下面整幅日历」，拉得很宽时格子不跟着变扁，多出来的宽度留给左边。
 */
final class VelvetMonthFace {

    static final String[] WEEK = { "日", "一", "二", "三", "四", "五", "六" };

    private VelvetMonthFace() { }

    /** 版面：单位都是格 */
    static final class Layout {
        final int year, month, today, first, days, rows;
        final boolean stack;
        /** 左栏宽（叠放时是整宽） */
        final float colW;
        /** 纸的四边（蓝粉和自定义没有纸，只当边界用） */
        final float l, t, r, b;
        /** 格子区左上角、一格多大、周几那行的基线 */
        final float gx, gy, cw, ch, head;

        Layout(int kind, float W, float H, int[] ymd) {
            year = ymd[0]; month = ymd[1]; today = ymd[2];
            Calendar c = Calendar.getInstance();
            c.clear();
            c.set(year, month - 1, 1);
            first = c.get(Calendar.DAY_OF_WEEK) - 1;
            days = c.getActualMaximum(Calendar.DAY_OF_MONTH);
            rows = (first + days + 6) / 7;
            stack = H > W * 0.62f;
            boolean paper = kind == VelvetSkin.P4 || kind == VelvetSkin.P5;
            float pad = paper ? 7 : 0, foot = paper ? 5 : 0, up = stack ? 15 : 13;
            t = stack ? 80 : 10;
            r = W - 11;
            b = H - 10;
            head = t + up;
            gy = head + 5;
            ch = (b - foot - gy) / rows;
            // 格子最扁到 2.1 : 1；再宽的地方让给左边
            float side = W < 300 ? 64 : 104, most = ch * 2.1f * 7 + pad * 2;
            colW = stack ? W : Math.max(side, r - 6 - most);
            l = stack ? 12 : colW + 6;
            gx = l + pad;
            cw = (r - pad - gx) / 7f;
        }

        /** 第 d 天的格子（带间隙前） */
        float cellX(int d) { return gx + ((first + d - 1) % 7) * cw; }
        float cellY(int d) { return gy + ((first + d - 1) / 7) * ch; }
    }

    static void draw(VelvetPen p, VelvetSnapshot d) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H;
        Layout g = new Layout(s.kind, W, H, d.ymd());
        boolean marks = d.monthMarks();

        int recDays = 0, next = -1, late = 0;
        for (int i = 1; marks && i <= g.days; i++) {
            if (i <= g.today && at(d.monthRec, i) > 0) recDays++;
            if (at(d.monthDue, i) > 0) {
                if (i < g.today) late++;
                else if (next < 0) next = i;
            }
        }
        String day = String.valueOf(g.today), wk = VelvetFaces.weekday(d.ymd()), mon = g.month + " 月";
        String rec = !marks ? "打开一次 App" : recDays == 0 ? "还没有记录" : "记了 " + recDays + " 天";
        String due = !marks ? "这里就会更新"
            : next == g.today ? "今天截止" : next == g.today + 1 ? "明天截止" : next > 0 ? (next - g.today) + " 天后截止"
            : late > 0 ? late + " 天有逾期" : "本月没有截止";
        boolean mark = marks && (next > 0 || late > 0);

        float size = 13;
        if (g.stack) {
            // 顶上一条
            p.backdrop(W * 0.52f, 84, d.monthEn, Math.min(118, W * 0.36f), 60, Math.min(54, W * 0.155f));
            float ds = 50, base = 56, nx = p.big(day, 15, base, ds, s.hero) + 10;
            p.left(mon, nx, 34, p.label(size, s.onBg));
            p.left(wk, nx, 54, p.label(size, s.onBgSoft));
            Paint q = p.label(size, s.onBg);
            float x = W - 16;
            p.right(rec, x, 34, q);
            float e = p.right(due, x, 54, q);
            if (mark) p.dueMark(e - 9, 54 - size * 0.37f, 5.2f, true);
        } else if (g.colW < 90) {
            // 三格宽：左边只放得下日期
            p.backdrop(g.colW, H * 0.34f, null, 0, 0, 0);
            p.left(mon, 13, 27, p.label(size, s.onBg));
            p.big(day, 12, 72, s.kind == VelvetSkin.P5 ? 36 : 42, s.hero);
            p.left(wk, 13, 92, p.label(size, s.onBgSoft));
            if (marks) {
                Paint q = p.label(size, s.onBg);
                p.left("记 " + recDays + " 天", 13, 117, p.label(12.5f, s.onBg));
                if (mark) {
                    p.dueMark(18, 137 - size * 0.37f, 5.2f, true);
                    p.left(next == g.today ? "今天" : next > 0 ? (next - g.today) + " 天" : "逾期", 28, 137, q);
                }
            }
        } else {
            boolean wide = g.colW > 215;
            p.backdrop(wide ? 150 : g.colW, H * 0.34f, d.monthEn, 10, H - 11, ghostSize(p, d.monthEn, wide ? 190 : g.colW - 12));
            float x = 15, x2 = wide ? 122 : x, y1 = wide ? 70 : 113;
            float e = p.left(mon, x, 27, p.label(size, s.onBg));
            p.left(wk, e + 6, 27, p.label(size, s.onBgSoft));
            p.big(day, x - 1, 82, 57, s.hero);
            Paint q = p.label(size, s.onBg);
            p.left(rec, x2, y1, q);
            if (mark) p.dueMark(x2 + 4, y1 + 22 - size * 0.37f, 5.2f, true);
            p.left(due, x2 + (mark ? 14 : 0), y1 + 22, q);
        }
        grid(p, d, g, marks);
    }

    private static float ghostSize(VelvetPen p, String t, float room) {
        if (p.s.kind != VelvetSkin.P3 || t == null || t.length() == 0) return 0;
        return Math.min(74, 60 * room / p.label(60, 0).measureText(t));
    }

    private static int at(int[] v, int day) { return day - 1 < v.length ? v[day - 1] : 0; }

    private static void grid(VelvetPen p, VelvetSnapshot d, Layout g, boolean marks) {
        VelvetSkin s = p.s;
        boolean paper = s.kind == VelvetSkin.P4 || s.kind == VelvetSkin.P5;
        if (paper) p.sheet(g.l, g.t, g.r, g.b);
        for (int i = 0; i < 7; i++) {
            int col = i == 0 || i == 6 ? (s.kind == VelvetSkin.P4 ? s.ink : s.accentInk) : s.soft;
            p.mid(WEEK[i], g.gx + g.cw * (i + 0.5f), g.head, p.label(10.5f, col));
        }
        float gap = 1.6f, size = Math.min(Math.min(g.ch * 0.56f, g.cw * 0.5f), 15.5f);
        // 今天那格画在最后：它比别的格子大一圈，会压到邻居
        for (int pass = 0; pass < 2; pass++) for (int i = 1; i <= g.days; i++) {
            if ((i == g.today) != (pass == 1)) continue;
            float l = g.cellX(i) + gap, t = g.cellY(i) + gap, r = l + g.cw - gap * 2, b = t + g.ch - gap * 2;
            if (s.kind == VelvetSkin.P4 && g.cw > g.ch * 1.5f) {
                float m = (r - l - (b - t) * 1.42f) / 2f;
                if (m > 0) { l += m; r -= m; }
            }
            int n = marks ? at(d.monthRec, i) : 0, col;
            if (i == g.today) {
                p.c.drawPath(p.plate(l - 1.5f, t - 1.5f, r + 1.5f, b + 1.5f, i), VelvetPen.fill(s.today));
                col = s.onToday;
            } else if (i < g.today && n > 0) {
                int plate = s.shade(n);
                p.c.drawPath(p.plate(l, t, r, b, i), VelvetPen.fill(plate));
                col = s.on(plate);
            } else if (i > g.today) {
                col = s.ink;
            } else {
                col = VelvetSkin.mix(paper ? s.sheet : s.bg, s.soft, 0.68f);
            }
            float fs = i == g.today ? size * 1.12f : size;
            p.mid(String.valueOf(i), (l + r) / 2f, (t + b) / 2f + fs * 0.36f, p.num(fs, col));
            if (marks && at(d.monthDue, i) > 0) due(p, l, t, r, b, i == g.today);
        }
    }

    /** 有截止的那天：右上角一枚看得见的记号 */
    private static void due(VelvetPen p, float l, float t, float r, float b, boolean today) {
        VelvetSkin s = p.s;
        float k = Math.min(r - l, b - t);
        switch (s.kind) {
            case VelvetSkin.P3: {
                float z = k * 0.42f, cut = Math.min((r - l) * 0.13f, k * 0.24f);
                Path q = new Path();
                q.moveTo(r - z * 1.25f, t);
                q.lineTo(r, t);
                q.lineTo(r - cut * z / (b - t), t + z);
                q.close();
                p.c.drawPath(q, VelvetPen.fill(s.due));
                break;
            }
            case VelvetSkin.P4: {
                Path q = VelvetPen.star(r - k * 0.12f, t + k * 0.16f, k * 0.31f, 4, 0.38f, 0);
                p.c.drawPath(q, VelvetPen.line(s.sheet, k * 0.12f));
                p.c.drawPath(q, VelvetPen.fill(s.due));
                break;
            }
            case VelvetSkin.P5: {
                Path q = VelvetPen.star(r + k * 0.02f, t + k * 0.08f, k * 0.31f, 5, 0.44f, 0.2f);
                Paint o = VelvetPen.line(s.sheet, k * 0.15f);
                o.setStrokeJoin(Paint.Join.MITER);
                p.c.drawPath(q, o);
                p.c.drawPath(q, VelvetPen.fill(today ? s.accent : s.due));
                break;
            }
            default: {
                float z = k * 0.15f;
                p.c.drawCircle(r - z * 0.7f, t + z * 0.7f, z * 1.55f, VelvetPen.fill(s.bg));
                p.c.drawCircle(r - z * 0.7f, t + z * 0.7f, z, VelvetPen.fill(s.due));
            }
        }
    }
}
