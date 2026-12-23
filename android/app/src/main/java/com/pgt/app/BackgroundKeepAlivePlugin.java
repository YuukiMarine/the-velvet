package com.pgt.app;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;

import com.getcapacitor.JSArray;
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
 * 第 38 批 h / ii：提醒能不能准时到（只有安卓有；iOS 的方法表里没有，网页侧只在安卓调）：
 *   · residentState —— 现状一把抓：通知总开关、电池优化、精确闹钟、常驻通知栏、后台存活；
 *   · setResident / setWatch —— 两个开关（见 VelvetKeepAliveService / VelvetWatch），开哪个都行，都开也行；
 *   · openSettings —— 跳到对应的系统设置页（哪一页打不开就退回本应用的详情页）；
 *   · notes / dropNotes —— 取走人在通知栏里「记一句」写下的那些（见 NoteBox）；
 *   · 事件 residentNote（刚写了一句，该来取了）、residentOpen（点了通知上的「开始试炼」「助手」进来的）。
 * 两个开关的值存在原生这一侧（SharedPreferences），不进应用设置：它是「这台手机」的事，不该跟着云同步跑到别的设备上。
 */
@CapacitorPlugin(name = "BackgroundKeepAlive")
public class BackgroundKeepAlivePlugin extends Plugin {

    private static final long MAX_MS = 60_000L;
    /** 开常驻之后等服务落定的时间 */
    static final long SETTLE_MS = 450L;
    private PowerManager.WakeLock lock;
    private static BackgroundKeepAlivePlugin instance;

    private Context app() { return getContext().getApplicationContext(); }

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

    // ── 提醒能不能准时到（第 38 批 h / ii） ───────────────────────────────

    /** 插件随 WebView 一起起来 = App 正在前台：开着常驻但服务没在跑（被杀过 / 刚开机没起成）就在这儿补起 */
    @Override
    public void load() {
        instance = this;
        try { VelvetKeepAliveService.revive(app()); } catch (Throwable ignored) { }
    }

    /** 网页活着就叫它来取刚写的那句；没在跑就算了，下次开起来它自己会取 */
    static void poke() {
        BackgroundKeepAlivePlugin p = instance;
        if (p != null) p.notifyListeners("residentNote", new JSObject());
    }

    /** 人回来 / 走开：两条腿对一遍，顺便记这一趟走了多久、中间醒过几次 */
    @Override
    protected void handleOnStart() {
        try { VelvetWatch.seen(app(), true); } catch (Throwable ignored) { }
    }

    @Override
    protected void handleOnStop() {
        try { VelvetWatch.seen(app(), false); } catch (Throwable ignored) { }
    }

    /** 点了常驻通知上的「开始试炼」「助手」。冷启动和已经开着都从这里过（同 VelvetTrialPlugin） */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (intent == null || !VelvetKeepAliveService.ACTION_OPEN.equals(intent.getAction())) return;
        intent.setAction(Intent.ACTION_MAIN); // 用过了：界面重建时系统会把同一个 intent 再送一遍
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        JSObject r = new JSObject();
        r.put("to", intent.getStringExtra(VelvetKeepAliveService.EXTRA_TO));
        notifyListeners("residentOpen", r, true);
    }

    @PluginMethod
    public void notes(PluginCall call) {
        JSObject r = new JSObject();
        r.put("notes", (Object) NoteBox.all(app()));
        call.resolve(r);
    }

    /** 网页记好了才叫删：中途被杀，那几句还在 */
    @PluginMethod
    public void dropNotes(PluginCall call) {
        JSArray ids = call.getArray("ids");
        NoteBox.drop(app(), ids);
        VelvetKeepAliveService.refresh(app());
        call.resolve();
    }

    /** 网页重排了提醒：常驻那条上写着「下一条提醒几点」，跟着换 */
    @PluginMethod
    public void refreshResident(PluginCall call) {
        VelvetKeepAliveService.refresh(app());
        call.resolve();
    }

    private JSObject state() {
        Context c = app();
        JSObject r = new JSObject();
        r.put("enabled", VelvetKeepAliveService.enabled(c));
        r.put("running", VelvetKeepAliveService.running);
        r.put("hidden", VelvetKeepAliveService.hidden(c));
        r.put("swiped", VelvetKeepAliveService.swiped(c));
        r.put("watch", VelvetWatch.state(c));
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
        try { VelvetKeepAliveService.apply(app(), on); } catch (Throwable ignored) { }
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

    @PluginMethod
    public void setWatch(PluginCall call) {
        try { VelvetWatch.set(app(), Boolean.TRUE.equals(call.getBoolean("enabled", false))); } catch (Throwable ignored) { }
        call.resolve(state());
    }

    /**
     * 各家「自启动管理」那一页的入口。没有公开的标准，是各路开发者摸出来的（对照开源库 AutoStarter 的清单），
     * 系统版本一换就可能改名、也可能不让别人开：挨个试，全都不行就去应用详情页，自启动开关多半也在那儿。
     */
    private static final String[][] AUTOSTART = {
        { "com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity" },
        { "com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity" },
        { "com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity" },
        { "com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity" },
        { "com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity" },
        { "com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity" },
        { "com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity" },
        { "com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity" },
        { "com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity" },
        { "com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity" },
        { "com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager" },
        { "com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity" },
        { "com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity" },
        { "com.asus.mobilemanager", "com.asus.mobilemanager.autostart.AutoStartActivity" },
        { "com.letv.android.letvsafe", "com.letv.android.letvsafe.AutobootManageActivity" },
    };

    /**
     * page: battery（电池优化）/ notifications（本应用的通知设置）/ alarms（精确闹钟）/ resident（只管常驻那一类通知）/
     * autostart（各家的自启动管理）/ app（应用详情：后台限制多半从这里进）。
     * 回话里的 page 是真正打开的那一页：想去的打不开，就是 app。
     */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Context c = getContext();
        VelvetTrial.excuse(); // 是 App 自己带人出去的：正试炼着也不算「离开」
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
        } else if ("resident".equals(page) && Build.VERSION.SDK_INT >= 26) {
            i = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName())
                .putExtra(Settings.EXTRA_CHANNEL_ID, VelvetKeepAliveService.CHANNEL_ID);
        }
        boolean there = launch(c, i);
        if (!there && "autostart".equals(page)) {
            for (String[] a : AUTOSTART) {
                there = launch(c, new Intent().setComponent(new ComponentName(a[0], a[1])));
                if (there) break;
            }
        }
        JSObject r = new JSObject();
        r.put("page", there ? page : "app");
        r.put("ok", there || launch(c, new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)));
        call.resolve(r);
    }

    private static boolean launch(Context c, Intent i) {
        if (i == null) return false;
        try {
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
            return true;
        } catch (Throwable t) {
            // 这台机器没有这个设置页（厂商裁掉了），或者不让别的 App 开：让调用方换下一个 / 退回应用详情页
            return false;
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) instance = null;
        try {
            if (lock != null && lock.isHeld()) lock.release();
        } catch (Exception ignored) { }
    }
}
