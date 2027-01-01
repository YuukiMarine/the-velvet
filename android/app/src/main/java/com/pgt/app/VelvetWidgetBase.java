package com.pgt.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.util.DisplayMetrics;
import android.util.SizeF;
import android.widget.RemoteViews;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.Map;

/**
 * 各种规格共用的骨架（PRD_V2.6 §8）。
 *
 * v2.6.1 起画法整个换掉：不再用 RemoteViews 控件拼版，每种尺寸一张**整块位图**（为什么见 VelvetPen 的类注释）。
 * 子类只回答「我是哪一块」，版面在 VelvetFaces / VelvetMonthFace，长相跟着 App 的皮肤走（VelvetSkin，第 38 批 hh）。
 * 点击拉起 MainActivity——组件是入口不是终点；月历再多一层：点哪天就开哪天（见 VelvetWidgetCalendar）。
 *
 * 第 5 轮两处改动：
 *   ① 按**每种尺寸**各画一张：以前只按 MIN_WIDTH × MIN_HEIGHT 画一张再 fitXY 铺满，
 *      竖屏下组件实际是 minW × maxH，位图被竖向拉伸（字是扁的）。API 31 起按系统给的
 *      SIZES 逐个出图（RemoteViews 按尺寸自选），更老的按「横屏 / 竖屏」出两张。
 *   ② 每次重画都把下一个零点的闹钟对上（见 VelvetWidgetClock）：过了零点组件要换成
 *      快照里的「明日预演」，不催它自己不会动。
 */
abstract class VelvetWidgetBase extends AppWidgetProvider {

    /**
     * 全部规格的 provider。加新规格只改这一处——零点闹钟要不要留（anyPlaced）、
     * App 写完快照后催谁重画（VelvetWidgetPlugin.notifyAllWidgets）都读它；
     * 以前两边各抄一份，漏加一边就是「新组件不刷新 / 过了零点不翻页」。
     */
    static final Class<?>[] PROVIDERS = new Class<?>[] {
        VelvetWidgetDaily.class, VelvetWidgetTarot.class, VelvetWidgetJourney.class,
        VelvetWidgetAgenda.class, VelvetWidgetCalendar.class, VelvetWidgetMoment.class,
        VelvetWidgetDate.class,
    };

    /** 这是哪一块（VelvetFaces.DAILY …） */
    abstract int which();

    /** 用哪个布局：默认就是一张图铺满 */
    int layout() { return R.layout.widget_velvet_face; }

    /** 图上还要再铺东西的在这里铺（月历的点击区）。ux / uy = 一格在组件里实际占几个像素 */
    void dress(Context ctx, RemoteViews rv, VelvetSnapshot s, VelvetFaces.Box box, float ux, float uy) { }

    /** 构造一个指向某个 provider 的更新广播（插件写完快照后用它催刷新） */
    static Intent updateIntent(Context ctx, Class<?> provider, int[] ids) {
        Intent i = new Intent(ctx, provider);
        i.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
        return i;
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) render(ctx, mgr, id);
        VelvetWidgetClock.arm(ctx);
        VelvetSky.arm(ctx);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager mgr, int id, Bundle newOptions) {
        // 用户拖动改变了组件尺寸 → 位图要按新尺寸重画，否则会被拉伸糊掉
        render(ctx, mgr, id);
    }

    @Override
    public void onDisabled(Context ctx) {
        // onDisabled 是「**这一种**规格的最后一块被移除」，别的规格可能还摆在桌面上：
        // 直接 disarm 会让剩下的组件过了零点不翻页。交给 arm 自己判断——桌面上一块都不剩它才撤闹钟。
        VelvetWidgetClock.arm(ctx);
        VelvetSky.arm(ctx);
    }

    void render(Context ctx, AppWidgetManager mgr, int id) {
        VelvetSnapshot s = VelvetSnapshot.read(ctx);
        Bundle opts = mgr.getAppWidgetOptions(id);
        // 组件实际尺寸（dp）——位图必须按它算，写死 px 在高密度屏上会缩成一团
        int minW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250);
        int minH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110);
        int maxW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minW);
        int maxH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minH);
        if (minW <= 0) minW = 250;
        if (minH <= 0) minH = 110;
        if (maxW <= 0) maxW = minW;
        if (maxH <= 0) maxH = minH;

        RemoteViews rv;
        ArrayList<SizeF> sizes = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            sizes = opts.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && sizes != null && !sizes.isEmpty()) {
            // 系统给了这块组件在各种姿态下的精确尺寸：逐个出图，RemoteViews 按当下尺寸自选
            Map<SizeF, RemoteViews> byS = new HashMap<>();
            float[] all = new float[sizes.size() * 2];
            for (int i = 0; i < sizes.size(); i++) { all[i * 2] = sizes.get(i).getWidth(); all[i * 2 + 1] = sizes.get(i).getHeight(); }
            float d = density(ctx, all);
            for (SizeF sz : sizes) byS.put(sz, build(ctx, s, sz.getWidth(), sz.getHeight(), d));
            rv = new RemoteViews(byS);
        } else if (maxW != minW || maxH != minH) {
            // 老系统：AppWidget 的口径是竖屏 = minW × maxH、横屏 = maxW × minH
            float d = density(ctx, minW, maxH, maxW, minH);
            RemoteViews portrait = build(ctx, s, minW, maxH, d);
            RemoteViews landscape = build(ctx, s, maxW, minH, d);
            rv = new RemoteViews(landscape, portrait);
        } else {
            rv = build(ctx, s, minW, minH, density(ctx, minW, minH));
        }
        mgr.updateAppWidget(id, rv);
    }

    /**
     * 画多细。系统规定一次更新里所有位图加起来不能超过 1.5 屏，超了**整次更新都不要**（组件停在旧样子上）——
     * 四种姿态各一张、又被拉到 4×4 的时候会顶到，这里按 1.1 屏封顶，不够就一起画粗一点。
     */
    static float density(Context ctx, float... wh) {
        DisplayMetrics m = ctx.getResources().getDisplayMetrics();
        double sum = 0;
        for (int i = 0; i + 1 < wh.length; i += 2) {
            float k = VelvetFaces.scale(wh[i], wh[i + 1], m.density);
            sum += (double) wh[i] * wh[i + 1] * k * k;
        }
        double most = 1.1 * Math.max(480d * 800, (double) m.widthPixels * m.heightPixels);
        return sum <= most ? m.density : (float) (m.density * Math.sqrt(most / sum));
    }

    /** 按一个 dp 尺寸画一张位图并塞进布局 */
    private RemoteViews build(Context ctx, VelvetSnapshot s, float wDp, float hDp, float density) {
        RemoteViews rv = new RemoteViews(ctx.getPackageName(), layout());
        VelvetFaces.Box box = new VelvetFaces.Box(which(), wDp, hDp, density, VelvetPen.cornerDp(ctx));
        try {
            // 从没打开过 App / 快照读不出来：render 会画「打开一次靛蓝色房间」，别只给一块空白
            rv.setImageViewBitmap(R.id.velvet_face, VelvetFaces.render(ctx, s, which(), box));
        } catch (Throwable t) {
            // 画崩了也要给出一块能读的组件，而不是让启动器显示「加载中」的灰块
            try { rv.setImageViewBitmap(R.id.velvet_face, VelvetFaces.render(ctx, new VelvetSnapshot(), which(), box)); } catch (Throwable ignored) { }
        }
        rv.setContentDescription(R.id.velvet_face, VelvetFaces.spoken(ctx, s, which()));
        rv.setOnClickPendingIntent(R.id.velvet_root, launchApp(ctx));
        // 图按 density 画、按屏幕真实密度铺满：点击区要用真实的像素
        float real = ctx.getResources().getDisplayMetrics().density;
        try { dress(ctx, rv, s, box, wDp * real / box.W, hDp * real / box.H); } catch (Throwable ignored) { /* 点不开某一天，也别让整块组件没了 */ }
        return rv;
    }

    static PendingIntent launchApp(Context ctx) {
        Intent i = new Intent(ctx, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(ctx, 0, i, flags);
    }

    /** 让子类少写一遍「这块 provider 的全部 id」 */
    static int[] idsOf(Context ctx, Class<?> provider) {
        return AppWidgetManager.getInstance(ctx)
            .getAppWidgetIds(new ComponentName(ctx, provider));
    }

    /** 下一个本地零点（毫秒）；再往后推 20 秒，免得闹钟卡在 23:59:59 的边上 */
    static long nextMidnightMs() {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(VelvetTrial.now());
        c.add(Calendar.DAY_OF_YEAR, 1);
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 20);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }

    /** 当前有没有任何一块我们的组件被放在桌面上 */
    static boolean anyPlaced(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        for (Class<?> p : PROVIDERS) {
            int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, p));
            if (ids != null && ids.length > 0) return true;
        }
        return false;
    }

    /** 某一种规格有没有摆在桌面上 */
    static boolean placed(Context ctx, Class<?> provider) {
        int[] ids = idsOf(ctx, provider);
        return ids != null && ids.length > 0;
    }

    /** AlarmManager 句柄（VelvetWidgetClock 用） */
    static AlarmManager alarms(Context ctx) {
        return (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
    }
}
