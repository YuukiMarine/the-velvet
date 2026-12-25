package com.pgt.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.Iterator;
import java.util.List;

/**
 * 数步子（第 38 批 kk），默认关，设置页「步数和运动」里开。
 *
 * 【数从哪来】手机自带的计步（TYPE_STEP_COUNTER）：硬件自己数，给的是「开机以来一共几步」，重启归零。
 * 这里只管隔一阵抄一次表，两次之差记到那天头上，从打开开关那一刻数起。
 * 没接 Health Connect：安卓 14 才自带，客户端要 compileSdk 36，也没查到国产手机自带的健康会往里写。
 *
 * 【什么时候抄】App 开着、常驻通知栏在跑：一直听着；打开 App 时当场抄；开机、后台存活每次醒来也抄；
 * 每天快到零点闹钟叫一次——昨天和今天就在这儿分开。安卓 9 起在后台的 App 收不到计步，只有前台服务，
 * 和「打盹也能响」的闹钟叫醒的那十来秒例外，所以零点那次用的是后一种。
 *
 * 【隔了夜才抄到的】零点那次没响（被系统清掉了），昨晚到今早那一截分不清是哪天走的：按醒着的时间摊（6 点以前不算）。
 * 隔得更久的说不准，不算，从这会儿重新数。
 *
 * 只留最近十天，只在这台手机上；关掉就全清。
 */
final class VelvetSteps {

    private static final String TAG = "velvet-steps";
    private static final String PREFS = "velvet_steps", ON = "on", DAYS = "days";
    /** 上次抄到的：表上几步、什么时候、开机多久了、第几次开机 */
    private static final String COUNT = "count", AT = "at", UP = "up", BOOT = "boot";
    private static final int KEEP_DAYS = 10, REQ = 0x5e1a;
    private static final long HOUR = 3600_000L, DAWN_MS = 6 * HOUR, NIGHT_MS = 14 * HOUR;
    /** 一直听着的时候，攒几分钟送一次；有的手机不攒，走一步送一次，那就隔一会儿才落一次盘 */
    private static final int BATCH_US = 5 * 60 * 1_000_000;
    private static final long SAVE_MS = 20_000;
    /** 抄表时听到第一声以后再等一下：头一声可能是攒着的旧数 */
    private static final long SETTLE_MS = 250;
    static final long WAKE_MS = 8000;

    private static final Handler main = new Handler(Looper.getMainLooper());
    /** 一直挂着的那只耳朵。进程没了它就没了，下次醒来再挂 */
    private static Ear ear;

    private VelvetSteps() { }

    private static SharedPreferences sp(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static boolean on(Context c) { return sp(c).getBoolean(ON, false); }

    /** 安卓 10 起要「身体活动」这一条权限 */
    static boolean allowed(Context c) {
        return Build.VERSION.SDK_INT < 29 || c.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED;
    }

    /** 这台手机有没有计步。没给权限时系统不肯说，就看它自己报的配置 */
    static boolean able(Context c) {
        return allowed(c) ? sensor(c) != null : c.getPackageManager().hasSystemFeature(PackageManager.FEATURE_SENSOR_STEP_COUNTER);
    }

    private static SensorManager manager(Context c) { return (SensorManager) c.getSystemService(Context.SENSOR_SERVICE); }

    private static Sensor sensor(Context c) {
        SensorManager m = manager(c);
        return m == null ? null : m.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
    }

    /** 开：从这一刻数起。关：不再数，数过的也清掉 */
    static void set(Context c, boolean on) {
        synchronized (VelvetSteps.class) { sp(c).edit().clear().putBoolean(ON, on).apply(); }
        if (on) wake(c, null);
        else {
            arm(c);
            deaf(c);
        }
    }

    // ── 听 ───────────────────────────────────────────────────────────────

    private static class Ear implements SensorEventListener {
        final Context c;
        Ear(Context c) { this.c = c; }
        @Override
        public void onSensorChanged(SensorEvent e) { feed(c, (long) e.values[0], false); }
        @Override
        public void onAccuracyChanged(Sensor s, int accuracy) { }
    }

    /** 听一声就走的耳朵 */
    private static final class Once extends Ear implements Runnable {
        private final Runnable then;
        private boolean got, over;
        Once(Context c, Runnable then) { super(c); this.then = then; }
        @Override
        public void onSensorChanged(SensorEvent e) {
            if (over) return;
            feed(c, (long) e.values[0], true);
            if (!got) main.postDelayed(this, SETTLE_MS);
            got = true;
        }
        /** 收工：等够了，或者听到了 */
        @Override
        public void run() {
            if (over) return;
            over = true;
            main.removeCallbacks(this);
            SensorManager m = manager(c);
            if (m != null) m.unregisterListener(this);
            if (then != null) then.run();
        }
    }

    private static boolean tune(Context c, Ear e, int latencyUs) {
        try {
            SensorManager m = manager(c);
            Sensor s = sensor(c);
            return m != null && s != null && m.registerListener(e, s, SensorManager.SENSOR_DELAY_NORMAL, latencyUs, main);
        } catch (Throwable t) { // 个别 ROM 在这里抛安全异常
            Log.w(TAG, "listen: " + t.getClass().getSimpleName());
            return false;
        }
    }

    /** 一直挂着听：App 开着、常驻通知栏在跑的时候。官方说要数得全就别松手 */
    static void listen(Context context) {
        Context c = context.getApplicationContext();
        if (ear != null || !on(c) || !allowed(c)) return;
        Ear e = new Ear(c);
        if (tune(c, e, BATCH_US)) ear = e;
    }

    private static void deaf(Context c) {
        SensorManager m = manager(c);
        if (ear != null && m != null) m.unregisterListener(ear);
        ear = null;
    }

    /** 当场抄一次表：另挂一只耳朵，系统会马上把现在的数送过来。最多等 wait 毫秒，抄没抄到都会叫 then（在主线程） */
    static void sample(Context context, long wait, Runnable then) {
        Context c = context.getApplicationContext();
        Once once = new Once(c, then);
        main.postDelayed(once, on(c) && allowed(c) && tune(c, once, 0) ? wait : 0);
    }

    /** 醒来一次：耳朵挂好、零点的闹钟对好、抄一次表 */
    static void wake(Context c, Runnable then) {
        try { arm(c); } catch (Throwable t) { Log.w(TAG, "arm: " + t.getClass().getSimpleName()); }
        listen(c);
        sample(c, WAKE_MS, then);
    }

    // ── 零点 ─────────────────────────────────────────────────────────────

    /** 每天快到零点叫一次；没开就撤掉 */
    static void arm(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = PendingIntent.getBroadcast(c, REQ, new Intent(c, VelvetWatchReceiver.class).setAction(VelvetWatchReceiver.STEPS), VelvetTrial.flags());
        if (!on(c)) { am.cancel(pi); return; }
        long now = VelvetTrial.now(), at = dayStart(now, 1) - 30_000;
        if (at <= now + 5000) at = dayStart(now, 2) - 30_000;
        // 一天就这么一次，把手机叫醒也值得：不醒着抄，昨天和今天就混在一起了
        if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        else if (Build.VERSION.SDK_INT >= 23) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        else am.setExact(AlarmManager.RTC_WAKEUP, at, pi);
    }

    /** 那一刻所在的那天往后第 n 天的零点 */
    private static long dayStart(long at, int n) {
        Calendar k = Calendar.getInstance();
        k.setTimeInMillis(at);
        k.set(Calendar.HOUR_OF_DAY, 0);
        k.set(Calendar.MINUTE, 0);
        k.set(Calendar.SECOND, 0);
        k.set(Calendar.MILLISECOND, 0);
        k.add(Calendar.DAY_OF_MONTH, n);
        return k.getTimeInMillis();
    }

    private static String key(long at) { return VelvetSnapshot.localDateKey(new Date(at)); }

    // ── 记账 ─────────────────────────────────────────────────────────────

    /** 表上现在是 count 步：和上次之差，记到该记的那天。now = 当场抄的，马上落盘 */
    static synchronized void feed(Context c, long count, boolean now) {
        SharedPreferences p = sp(c);
        if (!p.getBoolean(ON, false) || count < 0) return;
        long at = VelvetTrial.now(), up = SystemClock.elapsedRealtime();
        long was = p.getLong(COUNT, -1), from = p.getLong(AT, at);
        if (!now && was >= 0 && at >= from && at - from < SAVE_MS && key(at).equals(key(from))) return;
        JSONObject days = days(p);
        if (was >= 0) {
            boolean same = sameBoot(c, p, up);
            // 重启过，或者表自己归了零：现在的数就是从零走出来的
            long add = same && count >= was ? count - was : count;
            if (!same) from = Math.max(from, at - up);
            from = Math.min(from, at); // 手机的钟往回拨过
            // 一秒走不出四步：表抽风了，这一截不算
            if (add <= (at - from) / 1000 * 4 + 200) spread(days, from, at, add);
        }
        put(days, key(at), 0);
        prune(days);
        SharedPreferences.Editor e = p.edit().putString(DAYS, days.toString()).putLong(COUNT, count).putLong(AT, at).putLong(UP, up);
        int boot = boot(c);
        if (boot >= 0) e.putInt(BOOT, boot);
        e.apply();
    }

    private static void spread(JSONObject days, long from, long at, long add) {
        String old = key(from), day = key(at);
        long mid = dayStart(at, 0);
        if (old.equals(day)) put(days, day, add);
        else if (at - from <= NIGHT_MS && old.equals(key(mid - 1))) {
            long late = mid - Math.max(from, dayStart(from, 0) + DAWN_MS), early = Math.max(0, at - mid - DAWN_MS);
            long then = Math.round((double) add * late / (late + early));
            put(days, old, then);
            put(days, day, add - then);
        }
    }

    private static int boot(Context c) {
        return Build.VERSION.SDK_INT >= 24 ? Settings.Global.getInt(c.getContentResolver(), Settings.Global.BOOT_COUNT, -1) : -1;
    }

    private static boolean sameBoot(Context c, SharedPreferences p, long up) {
        int n = boot(c);
        return n >= 0 && p.contains(BOOT) ? n == p.getInt(BOOT, -1) : up >= p.getLong(UP, 0);
    }

    private static JSONObject days(SharedPreferences p) {
        try { return new JSONObject(p.getString(DAYS, "{}")); } catch (JSONException e) { return new JSONObject(); }
    }

    /** 每天几步（YYYY-MM-DD → 步数） */
    static JSONObject days(Context c) { return days(sp(c)); }

    private static void put(JSONObject days, String day, long add) {
        try { days.put(day, days.optLong(day, 0) + add); } catch (JSONException ignored) { /* 键不会是空的 */ }
    }

    private static void prune(JSONObject days) {
        List<String> all = new ArrayList<>();
        for (Iterator<String> i = days.keys(); i.hasNext(); ) all.add(i.next());
        Collections.sort(all);
        for (int i = 0; i < all.size() - KEEP_DAYS; i++) days.remove(all.get(i));
    }

    static void resetForTest() { ear = null; }
}
