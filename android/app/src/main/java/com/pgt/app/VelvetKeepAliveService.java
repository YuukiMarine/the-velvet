package com.pgt.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;

/**
 * 常驻模式（第 38 批 h）：一个只挂一条通知的前台服务，**默认关**，设置页「通知提醒 → 送达保障」里手动开。
 *
 * 【它解决什么】这个 App 没有 FCM / 厂商推送，提醒全靠本地：预排的精确闹钟、JobScheduler 的轮询、
 * 以及网页侧当场发的那几条。进程被系统当「后台缓存进程」回收之后，第三类直接没了；
 * 一些 ROM 还会在清后台时把闹钟和轮询一起撤掉。挂着前台服务的进程优先级高一档，不在「可随手回收」那一批里。
 *
 * 【它解决不了什么】国产 ROM 的「强行停止」式清理（一键加速、从最近任务划掉且没给自启动）——
 * 那是按包名整个停，前台服务也一起死。那一层只有用户自己在系统设置里放行（自启动 / 电池不限制 / 最近任务加锁），
 * 所以设置页同一张卡里配了体检和跳转，常驻只是其中一项。
 *
 * 【顺带做的两件事】
 *   · 常驻通知的正文是今天的读数（任务进度 / 连续天数），取自小组件那份快照——不新增数据通道，只有数字；
 *   · 醒着的时候每 15 分钟顺手查一次「一起进步」（复用 PactRefresh.check；系统的周期任务照旧）。
 *     不持唤醒锁：CPU 睡了它也睡，准点的事仍然靠闹钟。
 *
 * targetSdk 33：只需要 FOREGROUND_SERVICE 一条权限。升到 34+ 时必须给 <service> 声明 foregroundServiceType
 * （这种用途对应 specialUse），否则 startForeground 直接抛异常——清单里留了注释。
 */
public class VelvetKeepAliveService extends Service {

    private static final String TAG = "velvet-resident";
    static final String PREFS = "velvet_keepalive";
    private static final String KEY_ON = "on";
    static final String CHANNEL_ID = "velvet_resident";
    /** 通知 ID：41000–44999 已被提醒 / 一起进步 / AI 完成占用 */
    static final int NID = 45000;
    private static final long POLL_MS = 15L * 60 * 1000;

    /** 服务此刻是不是活着（同进程内有效——服务和 WebView 在同一个进程） */
    static volatile boolean running;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable poll = new Runnable() {
        @Override
        public void run() {
            final Context ctx = getApplicationContext();
            // 一起进步：阻塞式网络请求，不能在主线程；没登录 / 没开时 check 自己会立刻返回
            new Thread(new Runnable() {
                @Override
                public void run() {
                    try { PactRefresh.check(ctx); } catch (Throwable ignored) { /* 下一轮再说 */ }
                }
            }, "velvet-resident-poll").start();
            // 顺带把正文对到当下（过了零点、名片状态到期这类没人催的变化）
            refresh(ctx);
            handler.postDelayed(this, POLL_MS);
        }
    };

    // ── 开关与自愈（都是静态入口：插件、开机广播、组件时钟共用） ─────────────

    static boolean enabled(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ON, false);
    }

    /** 设置页的开关：记下选择，并立刻起 / 停。返回服务有没有起来（关的时候恒 false） */
    static boolean apply(Context ctx, boolean on) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_ON, on).apply();
        if (!on) {
            try { ctx.stopService(new Intent(ctx, VelvetKeepAliveService.class)); } catch (Throwable ignored) { }
            running = false;
            return false;
        }
        return start(ctx);
    }

    /** 开着但没在跑（被系统杀过 / 刚开机 / App 刚被拉起）：试着起一次。起不来不算错，下次进前台再试 */
    static void revive(Context ctx) {
        if (enabled(ctx) && !running) start(ctx);
    }

    private static boolean start(Context ctx) {
        try {
            Intent i = new Intent(ctx, VelvetKeepAliveService.class);
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i);
            else ctx.startService(i);
            return true;
        } catch (Throwable t) {
            // Android 12+：App 在后台时不许起前台服务（开机广播、改时间等少数情形豁免）
            Log.w(TAG, "start refused: " + t.getClass().getSimpleName());
            return false;
        }
    }

    /** 快照变了 / 过了零点：同一个 ID 重发一遍就是更新。服务没在跑就什么都不做 */
    static void refresh(Context ctx) {
        if (!running) return;
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(NID, build(ctx));
        } catch (Throwable ignored) { /* 通知发不出去不影响服务本身 */ }
    }

    // ── 通知 ──────────────────────────────────────────────────────────────

    /** 常驻通知的正文：只有数字，和「今日」组件同一条隐私线 */
    static String line(VelvetSnapshot s) {
        if (s == null || !s.present) return "打开一次 App，这里会显示今天的进度";
        String todo = s.todosTotal > 0 ? "今日任务 " + s.todosDone + "/" + s.todosTotal : "今天没有安排";
        String streak = s.streakPending ? "今天待续" : "连续 " + s.streak + " 天";
        return todo + " · " + streak;
    }

    static Notification build(Context ctx) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm != null && nm.getNotificationChannel(CHANNEL_ID) == null) {
            // 单独一个最低打扰的渠道：不响、不震、不上角标；嫌它占地方可以在系统里只关这一个渠道，服务照跑
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "常驻模式", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("让提醒在后台不容易被系统清掉的那条常驻通知");
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        String text;
        try { text = line(VelvetSnapshot.read(ctx)); } catch (Throwable t) { text = "提醒在后台守着"; }
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(ctx, CHANNEL_ID)
            : new Notification.Builder(ctx);
        b.setSmallIcon(R.drawable.ic_stat_velvet)
            .setColor(0xFF8B5CF6)   // 和其它提醒同一个着色（capacitor.config 的 iconColor、PactRefresh）
            .setContentTitle("靛蓝色房间 · 常驻中")
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setContentIntent(VelvetWidgetBase.launchApp(ctx));
        if (Build.VERSION.SDK_INT >= 21) {
            b.setCategory(Notification.CATEGORY_SERVICE).setVisibility(Notification.VISIBILITY_PUBLIC);
        }
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_LOW);
        return b.build();
    }

    // ── 生命周期 ──────────────────────────────────────────────────────────

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!enabled(this)) {
            // 开关已经关了（关和起撞在一起）：按规矩先挂上再撤，免得系统判「起了前台服务却不 startForeground」
            try { startForeground(NID, build(this)); } catch (Throwable ignored) { }
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            startForeground(NID, build(this));
        } catch (Throwable t) {
            // 被系统在后台重启时可能不让挂：放弃这一次，等 App 下次进前台 revive
            Log.w(TAG, "startForeground refused: " + t.getClass().getSimpleName());
            stopSelf();
            return START_NOT_STICKY;
        }
        running = true;
        handler.removeCallbacks(poll);
        handler.postDelayed(poll, POLL_MS);
        // 进程被回收后系统会带着空 intent 把服务重新拉起来
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        handler.removeCallbacks(poll);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
