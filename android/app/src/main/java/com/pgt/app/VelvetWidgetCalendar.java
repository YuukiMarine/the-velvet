package com.pgt.app;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * 4×2 · 「月历」（第 38 批 g，hh 重画）：当月日历格 + 每天的记录深浅 + 截止日标记，左侧是日期与本月读数。
 * 只出数字，不显示任何任务标题。
 *
 * 【点哪天开哪天】整块仍是一张图，图上再盖一层看不见的 6 × 7 小格（widget_velvet_calendar.xml），
 * 位置按 VelvetMonthFace.Layout 算出来的边距对齐。点中的那天用 velvet://day/YYYY-MM-DD 带进 App，
 * 网页端 utils/deepLink.ts 接着翻到记录页、选中那天；点别处就只是打开 App。
 */
public class VelvetWidgetCalendar extends VelvetWidgetBase {

    private static final int[] ROWS = {
        R.id.velvet_w0, R.id.velvet_w1, R.id.velvet_w2, R.id.velvet_w3, R.id.velvet_w4, R.id.velvet_w5,
    };
    private static final int[] DAYS = {
        R.id.velvet_d0, R.id.velvet_d1, R.id.velvet_d2, R.id.velvet_d3, R.id.velvet_d4, R.id.velvet_d5, R.id.velvet_d6,
        R.id.velvet_d7, R.id.velvet_d8, R.id.velvet_d9, R.id.velvet_d10, R.id.velvet_d11, R.id.velvet_d12, R.id.velvet_d13,
        R.id.velvet_d14, R.id.velvet_d15, R.id.velvet_d16, R.id.velvet_d17, R.id.velvet_d18, R.id.velvet_d19, R.id.velvet_d20,
        R.id.velvet_d21, R.id.velvet_d22, R.id.velvet_d23, R.id.velvet_d24, R.id.velvet_d25, R.id.velvet_d26, R.id.velvet_d27,
        R.id.velvet_d28, R.id.velvet_d29, R.id.velvet_d30, R.id.velvet_d31, R.id.velvet_d32, R.id.velvet_d33, R.id.velvet_d34,
        R.id.velvet_d35, R.id.velvet_d36, R.id.velvet_d37, R.id.velvet_d38, R.id.velvet_d39, R.id.velvet_d40, R.id.velvet_d41,
    };

    /** 一次更新要按几种尺寸各铺一遍，同一天的 PendingIntent 造一次就够 */
    private final Map<String, PendingIntent> opened = new HashMap<>();

    @Override
    int which() { return VelvetFaces.CALENDAR; }

    @Override
    int layout() { return R.layout.widget_velvet_calendar; }

    @Override
    void dress(Context ctx, RemoteViews rv, VelvetSnapshot s, VelvetFaces.Box box, float ux, float uy) {
        if (!s.present) { rv.setViewVisibility(R.id.velvet_days, View.GONE); return; }
        VelvetMonthFace.Layout g = new VelvetMonthFace.Layout(VelvetSkin.of(s).kind, box.W, box.H, s.ymd());
        rv.setViewVisibility(R.id.velvet_days, View.VISIBLE);
        rv.setViewPadding(R.id.velvet_days,
            Math.round(g.gx * ux), Math.round(g.gy * uy),
            Math.round((box.W - g.gx - g.cw * 7) * ux), Math.round((box.H - g.gy - g.ch * g.rows) * uy));
        for (int i = 0; i < ROWS.length; i++) rv.setViewVisibility(ROWS[i], i < g.rows ? View.VISIBLE : View.GONE);
        boolean marks = s.monthMarks();
        PendingIntent app = launchApp(ctx);
        for (int i = 0; i < g.rows * 7; i++) {
            int d = i - g.first + 1;
            if (d < 1 || d > g.days) {
                // 换了月份之后，同一个格子可能从「某天」变成空的：不改掉的话还留着上个月那天的跳转
                rv.setOnClickPendingIntent(DAYS[i], app);
                rv.setContentDescription(DAYS[i], "");
                continue;
            }
            String key = String.format(Locale.US, "%04d-%02d-%02d", g.year, g.month, d);
            rv.setOnClickPendingIntent(DAYS[i], openDay(ctx, key));
            StringBuilder t = new StringBuilder().append(g.month).append(" 月 ").append(d).append(" 日");
            int rec = marks && d - 1 < s.monthRec.length ? s.monthRec[d - 1] : 0, due = marks && d - 1 < s.monthDue.length ? s.monthDue[d - 1] : 0;
            if (rec > 0) t.append("，记了 ").append(rec).append(" 条");
            if (due > 0) t.append("，").append(due).append(" 件截止");
            rv.setContentDescription(DAYS[i], t.toString());
        }
    }

    private PendingIntent openDay(Context ctx, String key) {
        PendingIntent p = opened.get(key);
        if (p != null) return p;
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("velvet://day/" + key), ctx, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        p = PendingIntent.getActivity(ctx, 0, i, flags);
        opened.put(key, p);
        return p;
    }
}
