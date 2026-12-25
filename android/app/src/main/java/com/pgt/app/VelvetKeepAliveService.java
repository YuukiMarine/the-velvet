package com.pgt.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/**
 * 常驻通知栏（第 38 批 h 起，ii 重做了那条通知）：一个只挂一条通知的前台服务，**默认关**，设置页「通知提醒」里手动开。
 *
 * 【它解决什么】这个 App 没有 FCM / 厂商推送，提醒全靠本地：预排的精确闹钟、JobScheduler 的轮询、
 * 以及网页侧当场发的那几条。进程被系统当「后台缓存进程」回收之后，第三类直接没了；
 * 一些 ROM 还会在清后台时把闹钟和轮询一起撤掉。挂着前台服务的进程优先级高一档，不在「可随手回收」那一批里。
 * 嫌它烦、又想在后台醒得过来：用不挂通知的「后台存活」（VelvetWatch），两样可以各开各的。
 *
 * 【它解决不了什么】国产 ROM 的「强行停止」式清理（一键加速、从最近任务划掉且没给自启动）——
 * 那是按包名整个停，前台服务也一起死。那一层只有用户自己在系统设置里放行（自启动 / 电池不限制 / 最近任务加锁），
 * 所以设置页同一张卡先说还差哪一步，再说常驻。
 *
 * 【那条通知上有什么】收着：今天做了几件 + 一条进度；拉开：下一条提醒几点，加三个按钮——
 *   · 记一句：就在通知里打字，不用进 App（NoteBox 收着，网页取走时按关键词算点）；
 *   · 开始试炼 / 助手：直接到那一页。
 * 只有数字和时刻，没有任务名字，锁屏上照样能看。
 *
 * 【不想看见它】安卓 13 起可以直接划掉（划掉之后不再重发，服务照跑）；安卓 8 起可以在系统里只关「常驻通知栏」这一类。
 *
 * 醒着的时候每 15 分钟顺手查一次「一起进步」和还没响的提醒。不持唤醒锁：CPU 睡了它也睡，准点的事仍然靠闹钟。
 *
 * targetSdk 33：只需要 FOREGROUND_SERVICE 一条权限。升到 34+ 时必须给 <service> 声明 foregroundServiceType
 * （这种用途对应 specialUse），否则 startForeground 直接抛异常——清单里留了注释。
 */
public class VelvetKeepAliveService extends Service {

    private static final String TAG = "velvet-resident";
    static final String PREFS = "velvet_keepalive";
    private static final String KEY_ON = "on", KEY_SWIPED = "swiped";
    static final String CHANNEL_ID = "velvet_resident";
    private static final String CHANNEL_NAME = "常驻通知栏";
    /** 通知 ID：41000–44999 已被提醒 / 一起进步 / AI 完成占用 */
    static final int NID = 45000;
    private static final long POLL_MS = 15L * 60 * 1000;
    /** 写完一句，「记下了」留多久 */
    private static final long NOTED_MS = 8000;
    /** 通知上的「开始试炼」「助手」进来时带的（BackgroundKeepAlivePlugin.handleOnNewIntent 收） */
    static final String ACTION_OPEN = "com.pgt.app.RESIDENT_OPEN", EXTRA_TO = "to";
    static final String TO_TRIAL = "trial", TO_NAVIGATOR = "navigator", TO_RECORD = "record";

    /** 服务此刻是不是活着（同进程内有效——服务和 WebView 在同一个进程） */
    static volatile boolean running;
    private static long notedAt;
    private static final Handler main = new Handler(Looper.getMainLooper());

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
            // 还没响的提醒对一遍、两条腿挂好、正文换到当下（过了零点、上一条提醒响过了）
            VelvetWatch.check(ctx, false);
            handler.postDelayed(this, POLL_MS);
        }
    };

    // ── 开关与自愈（都是静态入口：插件、开机广播、组件时钟共用） ─────────────

    private static SharedPreferences sp(Context ctx) { return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static boolean enabled(Context ctx) { return sp(ctx).getBoolean(KEY_ON, false); }

    /** 用户把那条通知划掉了（安卓 13 起才划得掉）：服务照跑，但别再把它发出来 */
    static boolean swiped(Context ctx) { return sp(ctx).getBoolean(KEY_SWIPED, false); }

    static void swipedAway(Context ctx) { if (enabled(ctx)) sp(ctx).edit().putBoolean(KEY_SWIPED, true).apply(); }

    /** 用户在系统里把「常驻通知栏」这一类关了：看不见，服务照跑 */
    static boolean hidden(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return false;
        NotificationChannel ch = VelvetTrial.manager(ctx).getNotificationChannel(CHANNEL_ID);
        return ch != null && ch.getImportance() == NotificationManager.IMPORTANCE_NONE;
    }

    /** 设置页的开关：记下选择，并立刻起 / 停。返回服务有没有起来（关的时候恒 false） */
    static boolean apply(Context ctx, boolean on) {
        sp(ctx).edit().putBoolean(KEY_ON, on).remove(KEY_SWIPED).apply();
        VelvetWatch.legs(ctx);
        VelvetWidgetClock.arm(ctx); // 零点要换到新的一天；桌面上没有组件时以前没人替它对这只闹钟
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
            // 安卓 12 起，App 在后台时多半不让起前台服务（关了电池优化、开机、改时间、精确闹钟到点等情形除外）
            Log.w(TAG, "start refused: " + t.getClass().getSimpleName());
            return false;
        }
    }

    /** 快照变了 / 过了零点 / 试炼开始了：同一个 ID 重发一遍就是更新。服务没在跑、或者被划掉了就什么都不做 */
    static void refresh(Context ctx) {
        if (!running || swiped(ctx)) return;
        try { VelvetTrial.manager(ctx).notify(NID, build(ctx)); } catch (Throwable ignored) { /* 通知发不出去不影响服务本身 */ }
    }

    /** 「记一句」发出去之后。没收下（空话）也要重发一遍：不发的话，系统那个「正在发送」的圈会一直转 */
    static void noted(final Context ctx, boolean kept) {
        if (!running) { revive(ctx); return; }
        if (kept) notedAt = VelvetTrial.now();
        refresh(ctx);
        main.postDelayed(new Runnable() {
            @Override
            public void run() { refresh(ctx); }
        }, NOTED_MS + 200);
    }

    // ── 通知 ──────────────────────────────────────────────────────────────

    private static void channel(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = VelvetTrial.manager(ctx);
        NotificationChannel old = nm.getNotificationChannel(CHANNEL_ID);
        if (old != null && CHANNEL_NAME.contentEquals(String.valueOf(old.getName()))) return;
        // 单独一个最低打扰的渠道：不响、不震、不上角标；嫌它占地方可以在系统里只关这一类，服务照跑
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("不响的那一条：今天做了几件、下一条提醒几点。关掉它，提醒照样来");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch); // 已经有了就只改名字和说明，用户自己调过的重要程度不会动
    }

    static Notification build(Context ctx) {
        channel(ctx);
        long now = VelvetTrial.now();
        VelvetSnapshot s;
        try { s = VelvetSnapshot.read(ctx, new Date(now)); } catch (Throwable t) { s = new VelvetSnapshot(); }
        boolean fresh = s.present && s.listed, some = fresh && s.todosTotal > 0;
        int done = Math.min(s.todosDone, s.todosTotal);

        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(ctx, CHANNEL_ID) : new Notification.Builder(ctx);
        b.setSmallIcon(R.drawable.ic_stat_velvet)
            .setColor(0xFF8B5CF6)   // 和其它提醒同一个着色（capacitor.config 的 iconColor、PactRefresh）
            .setContentTitle(some ? "今天 " + done + " / " + s.todosTotal : fresh ? "今天没有安排" : "靛蓝色房间")
            .setContentText(line(ctx, s, now))
            .setOngoing(Build.VERSION.SDK_INT < 33) // 13 起让人划得掉；更早的系统本来就不让划前台服务的通知
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(VelvetWidgetBase.launchApp(ctx))
            .setDeleteIntent(PendingIntent.getBroadcast(ctx, 0, new Intent(ctx, VelvetWatchReceiver.class).setAction(VelvetWatchReceiver.SWIPED), VelvetTrial.flags()));
        if (some) b.setProgress(s.todosTotal, done, false);
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_LOW);

        // 安卓 7 起才能在通知里打字；更早的点了去 App 里记
        if (Build.VERSION.SDK_INT >= 24) b.addAction(noteAction(ctx));
        else b.addAction(button("记一句", open(ctx, TO_RECORD, 3)));
        if (s.trial && !VelvetTrial.going(ctx)) b.addAction(button("开始试炼", open(ctx, TO_TRIAL, 1))); // 正走着：它自己有一条带倒计时的
        b.addAction(button("助手", open(ctx, TO_NAVIGATOR, 2)));
        return b.build();
    }

    /** 第二行：刚写的那句收下了没有 → 下一条提醒几点 → 连续几天。只有数字和时刻 */
    static String line(Context ctx, VelvetSnapshot s, long now) {
        int notes = NoteBox.count(ctx), ticks = TickBox.waiting(ctx);
        if (notes + ticks > 0) {
            return (notes > 0 ? "记下了 " + notes + " 句" : "") + (notes > 0 && ticks > 0 ? "、" : "")
                + (ticks > 0 ? "桌面上勾了 " + ticks + " 下" : "") + "，打开 App 就算进去";
        }
        if (now - notedAt < NOTED_MS && now >= notedAt) return "记下了";
        if (!s.present) return "打开一次 App，这里会显示今天的进度";
        long next = 0;
        try { next = VelvetReminders.next(ctx, now); } catch (Throwable ignored) { /* 读不出来就不说 */ }
        String tail = next > 0 ? "下一条提醒 " + clock(next, now)
            : s.streakPending ? "今天还没记" : s.streak > 0 ? "连续 " + s.streak + " 天" : "";
        if (!s.listed || s.todosTotal <= 0 || s.todosDone < s.todosTotal) return tail;
        return tail.isEmpty() ? "都做完了" : "都做完了 · " + tail;
    }

    private static final String[] WEEK = { "周日", "周一", "周二", "周三", "周四", "周五", "周六" };

    /** 今天的只写几点；明天的写「明天」；再往后写周几（提醒最多排到七天后） */
    private static String clock(long at, long now) {
        Calendar a = Calendar.getInstance(), d = Calendar.getInstance();
        a.setTimeInMillis(at);
        d.setTimeInMillis(now);
        String day = "";
        if (!same(a, d)) {
            d.add(Calendar.DATE, 1);
            day = same(a, d) ? "明天 " : WEEK[a.get(Calendar.DAY_OF_WEEK) - 1] + " ";
        }
        return day + new SimpleDateFormat("HH:mm", Locale.US).format(new Date(at));
    }

    private static boolean same(Calendar a, Calendar b) {
        return a.get(Calendar.YEAR) == b.get(Calendar.YEAR) && a.get(Calendar.DAY_OF_YEAR) == b.get(Calendar.DAY_OF_YEAR);
    }

    /** 直接开到某一页。号要各不相同：系统认按钮只看号和动作，不看带的那个 to */
    private static PendingIntent open(Context ctx, String to, int req) {
        Intent i = new Intent(ctx, MainActivity.class).setAction(ACTION_OPEN).putExtra(EXTRA_TO, to)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(ctx, req, i, VelvetTrial.flags());
    }

    @SuppressWarnings("deprecation") // 收图标号的那个构造 API 23 起换了签名；按钮上早就不显示图标了
    private static Notification.Action button(String label, PendingIntent pi) {
        return new Notification.Action.Builder(0, label, pi).build();
    }

    @SuppressWarnings("deprecation")
    private static Notification.Action noteAction(Context ctx) {
        // 打的字由系统塞进这个 intent 里带回来，所以它必须是「可改」的那种；接收器不导出，别的 App 发不进来
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 0, new Intent(ctx, VelvetWatchReceiver.class).setAction(VelvetWatchReceiver.NOTE), flags);
        return new Notification.Action.Builder(0, "记一句", pi)
            .addRemoteInput(new RemoteInput.Builder(VelvetWatchReceiver.INPUT).setLabel("做了什么，写一句").build())
            .build();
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
        VelvetSteps.listen(this); // 有前台服务在，后台也听得见计步（第 38 批 kk）
        sp(this).edit().remove(KEY_SWIPED).apply(); // 重新起来必须挂上（系统的规矩），所以它又看得见了
        handler.removeCallbacks(poll);
        handler.postDelayed(poll, POLL_MS);
        // 进程被回收后系统会带着空 intent 把服务重新拉起来
        return START_STICKY;
    }

    /** 从最近任务里划掉：多数系统只收界面，有的连进程一起收。约好几秒后回来看一眼 */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        VelvetWatch.soon(getApplicationContext());
        super.onTaskRemoved(rootIntent);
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
