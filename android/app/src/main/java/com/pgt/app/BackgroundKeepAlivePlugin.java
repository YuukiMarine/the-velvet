package com.pgt.app;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * AI 后台续命（第 29 批 · PRD §24.19 B，§21.3 ④）的安卓侧（对位 iOS 的 BackgroundKeepAlivePlugin.swift）。
 *
 * Capacitor 退后台不暂停 WebView（定时器 / 网络照跑），拦路的是省电：CPU 睡过去正在流的请求就断。
 * 网页侧「有任务在跑」时调 begin → 拿一个 PARTIAL_WAKE_LOCK，最多 60 秒自动释放（和 iOS 的 30 秒一个口径：只救短任务）；
 * 任务全部结束调 end 立刻释放。重复 begin = 重新计 60 秒。不做前台服务（通知栏常驻、商店审核都麻烦）；
 * 华为 / 小米那种直接杀进程的省电策略不归它管。manifest 要有 WAKE_LOCK。
 *
 * 第 38 批 h 加了「常驻模式」的三个入口（只有安卓有；iOS 的方法表里没有，网页侧只在安卓调）：
 *   · setResident / residentState —— 开关与现状（服务本体见 VelvetKeepAliveService）；
 *   · residentState 里顺带带上「送达体检」要的三项系统状态：通知总开关、电池优化、精确闹钟；
 *   · openSettings —— 跳到对应的系统设置页（哪一页打不开就退回本应用的详情页）。
 * 开关的值存在原生这一侧（SharedPreferences），不进应用设置：它是「这台手机」的事，不该跟着云同步跑到别的设备上。
 */
@CapacitorPlugin(name = "BackgroundKeepAlive")
public class BackgroundKeepAlivePlugin extends Plugin {

    private static final long MAX_MS = 60_000L;
    /** 开常驻之后等服务落定的时间 */
    static final long SETTLE_MS = 450L;
    private PowerManager.WakeLock lock;

    private PowerManager.WakeLock lock() {
        if (lock == null) {
            PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
            lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "velvet:ai-keepalive");
            lock.setReferenceCounted(false);
        }
        return lock;
    }

    @PluginMethod
    public void begin(PluginCall call) {
        JSObject r = new JSObject();
        try {
            PowerManager.WakeLock l = lock();
            if (l.isHeld()) l.release();
            l.acquire(MAX_MS);
            r.put("ok", true);
        } catch (Exception e) {
            r.put("ok", false);
        }
        call.resolve(r);
    }

    @PluginMethod
    public void end(PluginCall call) {
        try {
            if (lock != null && lock.isHeld()) lock.release();
        } catch (Exception ignored) {
            // 已经超时自动释放过了
        }
        call.resolve();
    }

    // ── 常驻模式（第 38 批 h） ────────────────────────────────────────────

    /** 插件随 WebView 一起起来 = App 正在前台：开着常驻但服务没在跑（被杀过 / 刚开机没起成）就在这儿补起 */
    @Override
    public void load() {
        try { VelvetKeepAliveService.revive(getContext().getApplicationContext()); } catch (Throwable ignored) { }
    }

    private JSObject state() {
        Context c = getContext().getApplicationContext();
        JSObject r = new JSObject();
        r.put("enabled", VelvetKeepAliveService.enabled(c));
        r.put("running", VelvetKeepAliveService.running);
        boolean battery = true;
        try {
            if (Build.VERSION.SDK_INT >= 23) {
                PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
                battery = pm != null && pm.isIgnoringBatteryOptimizations(c.getPackageName());
            }
        } catch (Throwable ignored) { }
        r.put("batteryUnrestricted", battery);
        boolean notif = true;
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 24 && nm != null) notif = nm.areNotificationsEnabled();
        } catch (Throwable ignored) { }
        r.put("notificationsOn", notif);
        boolean exact = true;
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
                exact = am != null && am.canScheduleExactAlarms();
            }
        } catch (Throwable ignored) { }
        r.put("exactAlarmsOn", exact);
        r.put("brand", (Build.MANUFACTURER == null ? "" : Build.MANUFACTURER).toLowerCase(java.util.Locale.US));
        r.put("sdk", Build.VERSION.SDK_INT);
        return r;
    }

    @PluginMethod
    public void setResident(final PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        try { VelvetKeepAliveService.apply(getContext().getApplicationContext(), on); } catch (Throwable ignored) { }
        if (!on) {
            call.resolve(state());
            return;
        }
        // 服务的 onStartCommand 在主线程上晚一拍才跑：等它落定再回话，网页拿到的 running 才是真的
        //（起不来的情形——系统拒绝挂前台——也要这一拍之后才看得出来）
        new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
            @Override
            public void run() {
                call.resolve(state());
            }
        }, SETTLE_MS);
    }

    @PluginMethod
    public void residentState(PluginCall call) {
        call.resolve(state());
    }

    /** page: battery（电池优化）/ notifications（本应用的通知设置）/ alarms（精确闹钟）/ app（应用详情：自启动、后台限制多半从这里进） */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Context c = getContext();
        String page = call.getString("page", "app");
        Uri pkg = Uri.parse("package:" + c.getPackageName());
        Intent i = null;
        if ("battery".equals(page) && Build.VERSION.SDK_INT >= 23) {
            PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
            boolean ok = pm != null && pm.isIgnoringBatteryOptimizations(c.getPackageName());
            // 还没放行：直接弹系统的「允许忽略电池优化」确认框；已经放行了就去列表页（让他能看到 / 改回去）
            i = ok ? new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                   : new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg);
        } else if ("notifications".equals(page) && Build.VERSION.SDK_INT >= 26) {
            i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName());
        } else if ("alarms".equals(page) && Build.VERSION.SDK_INT >= 31) {
            i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg);
        }
        JSObject r = new JSObject();
        r.put("ok", launch(c, i) || launch(c, new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)));
        call.resolve(r);
    }

    private static boolean launch(Context c, Intent i) {
        if (i == null) return false;
        try {
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
            return true;
        } catch (Throwable t) {
            // 这台机器没有这个设置页（厂商裁掉了）：让调用方退回应用详情页
            return false;
        }
    }

    @Override
    protected void handleOnDestroy() {
        try {
            if (lock != null && lock.isHeld()) lock.release();
        } catch (Exception ignored) { }
    }
}
