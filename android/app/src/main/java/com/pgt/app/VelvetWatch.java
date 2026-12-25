package com.pgt.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

import com.getcapacitor.JSObject;

/**
 * 后台存活（第 38 批 ii）：**不挂通知**的那一种，默认关，设置页「通知提醒」里开。
 *
 * 【怎么做到的】没有前台服务的进程，系统想收就收，这一点拦不住；能做的是被收走以后**自己醒得过来**。留两条腿，互相照应：
 *   · 系统的定时任务（JobScheduler）：约 15 分钟一次，重启手机后还在；
 *   · 一只不精确的闹钟：约 45 分钟一次，手机睡着就等它醒，不专门叫醒它。
 * 有的系统清后台只撤闹钟，有的只撤任务：哪条先醒，都会把另一条重新挂上。
 * 另外开机、App 更新、改时间 / 时区、闹钟权限变了，系统也会叫一声（VelvetWidgetClock / VelvetWatchReceiver）。
 *
 * 【醒来做什么】check：把还没响的提醒照原样再排一遍（闹钟被清掉了就等于补上）；该响没响的补发；
 * 常驻通知栏开着却没在跑就拉起来；开了步数的顺手抄一次表；记一笔「醒过一次」——设置页要拿它说实话：系统到底让不让它醒。
 *
 * 【做不到什么】被系统「强行停止」（一键清理、没给自启动）之后，闹钟和任务会一起没，也没有谁再叫得动它，
 * 直到人自己打开 App。这一层只有用户在系统里放行，所以设置页把它和放行的几步放在一起。
 * 不用无障碍服务、循环放一段没声音的音乐、一像素的窗口这类办法：费电，也骗人。
 */
final class VelvetWatch {

    private static final String TAG = "velvet-watch";
    private static final String PREFS = "velvet_watch";
    private static final String ON = "on", LAST = "last";
    /** 这一趟：什么时候走开的、中间醒过几次、补发过几条；GAP 开头的是上一趟的总账 */
    private static final String LEFT = "left", AWAY = "away", LATE = "late", GAP = "gap", GAP_WAKES = "gapWakes", GAP_LATE = "gapLate";
    static final int JOB_ID = 45045;
    /** 系统给的下限就是 15 分钟 */
    static final long PERIOD_MS = 15L * 60 * 1000;
    static final long TICK_MS = 45L * 60 * 1000;
    /** 出去这么久才算一趟：刚切走就回来的说明不了什么 */
    static final long TRIP_MS = 60L * 60 * 1000;
    private static final int REQ_TICK = 0x5e18, REQ_BACK = 0x5e19;

    private VelvetWatch() { }

    private static SharedPreferences sp(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static boolean on(Context c) { return sp(c).getBoolean(ON, false); }

    static void set(Context c, boolean on) {
        sp(c).edit().clear().putBoolean(ON, on).apply(); // 从头记：关掉那阵子的账不作数
        legs(c);
    }

    /** 该不该有这两条腿：常驻通知栏开着也算——它要是被停掉，得有人把它拉起来 */
    private static boolean wanted(Context c) { return on(c) || VelvetKeepAliveService.enabled(c); }

    // ── 两条腿 ───────────────────────────────────────────────────────────

    /** 该挂的挂上，不该挂的撤掉。多叫几次没有坏处 */
    static void legs(Context c) {
        boolean want = wanted(c);
        try { job(c, want); } catch (Throwable t) { Log.w(TAG, "job: " + t.getClass().getSimpleName()); }
        try { tick(c, want); } catch (Throwable t) { Log.w(TAG, "tick: " + t.getClass().getSimpleName()); }
    }

    private static void job(Context c, boolean want) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        if (!want) { js.cancel(JOB_ID); return; }
        // 已经排着就不动：重排会把「离上次多久」清零，老是重排就老也轮不到
        for (JobInfo j : js.getAllPendingJobs()) if (j.getId() == JOB_ID) return;
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(c, VelvetWatchJob.class)).setPeriodic(PERIOD_MS).setPersisted(true).build());
    }

    private static void tick(Context c, boolean want) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = knock(c, VelvetWatchReceiver.TICK, REQ_TICK);
        if (!want) { am.cancel(pi); return; }
        long at = VelvetTrial.now() + TICK_MS;
        // RTC 不是 RTC_WAKEUP：手机睡着就等它自己醒，不为这个把它叫起来
        if (Build.VERSION.SDK_INT >= 23) am.setAndAllowWhileIdle(AlarmManager.RTC, at, pi);
        else am.set(AlarmManager.RTC, at, pi);
    }

    /** 过几秒回来看一眼。从最近任务里划掉的时候用：多数系统只收界面，有的会连进程一起收 */
    static void soon(Context c) {
        try {
            AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
            if (am == null || !wanted(c)) return;
            PendingIntent pi = knock(c, VelvetWatchReceiver.BACK, REQ_BACK);
            long at = VelvetTrial.now() + 4000;
            // 精确闹钟到点的那一刻，安卓 12 起也允许从后台把前台服务拉起来
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            else if (Build.VERSION.SDK_INT >= 23) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            else am.setExact(AlarmManager.RTC_WAKEUP, at, pi);
        } catch (Throwable t) {
            Log.w(TAG, "soon: " + t.getClass().getSimpleName());
        }
    }

    private static PendingIntent knock(Context c, String action, int req) {
        return PendingIntent.getBroadcast(c, req, new Intent(c, VelvetWatchReceiver.class).setAction(action), VelvetTrial.flags());
    }

    // ── 醒了 ─────────────────────────────────────────────────────────────

    /** all = 整本重排（开机、App 更新、闹钟权限变了）；平时只管往后一天的 */
    static void check(Context c, boolean all) {
        // 步数和提醒不是一回事：开没开后台存活都抄（开机、改时间也从这儿过，零点那只闹钟要重新对）
        try { VelvetSteps.wake(c, null); } catch (Throwable t) { Log.w(TAG, "steps: " + t.getClass().getSimpleName()); }
        if (!wanted(c)) return;
        // 人正在用 App 的时候不碰：网页自己会排，这会儿插手可能把刚撤掉的又排回去
        if (!VelvetTrial.visible) {
            long now = VelvetTrial.now();
            int late = 0;
            try { VelvetReminders.revise(c, now); } catch (Throwable t) { Log.w(TAG, "revise: " + t); }
            try { late = VelvetReminders.mend(c, now, all); } catch (Throwable t) { Log.w(TAG, "mend: " + t); }
            SharedPreferences p = sp(c);
            p.edit().putLong(LAST, now).putInt(AWAY, p.getInt(AWAY, 0) + 1).putInt(LATE, p.getInt(LATE, 0) + late).apply();
        }
        VelvetKeepAliveService.revive(c);
        VelvetKeepAliveService.refresh(c);
        legs(c);
    }

    /** 人走开 / 回来：量一量这一趟里它自己醒过几次 */
    static void seen(Context c, boolean here) {
        if (!wanted(c)) return;
        SharedPreferences p = sp(c);
        long now = VelvetTrial.now(), left = p.getLong(LEFT, 0);
        if (!here) {
            p.edit().putLong(LEFT, now).putInt(AWAY, 0).putInt(LATE, 0).apply();
            return;
        }
        if (left > 0 && now - left >= TRIP_MS) {
            p.edit().putLong(GAP, now - left).putInt(GAP_WAKES, p.getInt(AWAY, 0)).putInt(GAP_LATE, p.getInt(LATE, 0)).remove(LEFT).apply();
        }
        legs(c); // 开着 App 就顺手挂好：被「强行停止」过的话，两条腿都没了
    }

    /** 给设置页的：开没开、上次醒来的时刻、上一趟出去了多久（0 = 还没有过一小时以上的）、中间醒了几次、补了几条 */
    static JSObject state(Context c) {
        SharedPreferences p = sp(c);
        JSObject r = new JSObject();
        r.put("on", on(c));
        r.put("last", p.getLong(LAST, 0));
        r.put("gapMs", p.getLong(GAP, 0));
        r.put("gapWakes", p.getInt(GAP_WAKES, 0));
        r.put("gapLate", p.getInt(GAP_LATE, 0));
        return r;
    }
}
