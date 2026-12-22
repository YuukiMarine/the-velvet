package com.pgt.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.text.format.DateUtils;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

/**
 * 试炼的两条通知长什么样（第 38 批 x）。
 *
 *   · 走着的那条（NID）：左边做什么、几点到点，右边一个大号的倒计时，系统自己走字；底下两个按钮。不响不震。
 *   · 说一声的那条（AID）：到点、下一场开始、停太久、严格模式喊人回来。会响，人一回到 App 就撤。
 *
 * 锁屏上：写着任务名字，所以按「私密」发——用户在系统里选了「隐藏敏感内容」时，锁屏上只露倒计时，不露在做什么。
 */
final class TrialNotice {

    /** 走着的那条：和普通提醒同级（低一级的在有些锁屏上会被收起来），但不出声 */
    static final String CH_RUN = "velvet_trial";
    /** 到点那一声：会响、会从顶上弹出来 */
    static final String CH_BELL = "velvet_trial_bell";
    private static final int TINT = 0xFF8B5CF6; // 和其它提醒同一个着色
    private static final String APP_NAME = "逆境试炼";

    private TrialNotice() { }

    private static void channels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = VelvetTrial.manager(c);
        if (nm.getNotificationChannel(CH_RUN) == null) {
            NotificationChannel ch = new NotificationChannel(CH_RUN, "试炼倒计时", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("试炼的时候挂在通知栏和锁屏上的那条倒计时，不出声");
            ch.setSound(null, null);
            ch.enableVibration(false);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        if (nm.getNotificationChannel(CH_BELL) == null) {
            NotificationChannel ch = new NotificationChannel(CH_BELL, "试炼到点", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("到点、歇完、停太久的时候说一声");
            ch.enableVibration(true);
            nm.createNotificationChannel(ch);
        }
    }

    private static Notification.Builder base(Context c, String channel) {
        channels(c);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, channel) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat_velvet).setColor(TINT).setContentIntent(open(c));
        return b;
    }

    /** 点开：直接到试炼页 */
    private static PendingIntent open(Context c) {
        Intent i = new Intent(c, MainActivity.class).setAction(VelvetTrialPlugin.ACTION_OPEN)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, 0, i, VelvetTrial.flags());
    }

    @SuppressWarnings("deprecation") // 收图标号的那个构造 API 23 起换了签名；按钮上早就不显示图标了
    private static void button(Context c, Notification.Builder b, String action, String label, String id) {
        Intent i = new Intent(c, VelvetTrialReceiver.class).setAction(action).putExtra(VelvetTrialReceiver.EXTRA_ID, id);
        b.addAction(new Notification.Action.Builder(0, label, PendingIntent.getBroadcast(c, 0, i, VelvetTrial.flags())).build());
    }

    // ── 走着的那条 ───────────────────────────────────────────────────────

    static Notification running(Context c, TrialBook book, TrialBook.Seg s, long now, boolean asking) {
        boolean paused = book.pausedAt > 0;
        String title = paused ? book.pause.optString("title") : s.title;
        String text = paused ? book.pause.optString("text") : book.fill(s.text, s, now);
        if (asking) text = book.fill(book.finish.optString(book.doneMs(s, now) >= book.finish.optLong("minMs") ? "ask" : "askShort"), s, now);

        Notification.Builder b = base(c, CH_RUN);
        b.setOngoing(true).setOnlyAlertOnce(true).setContentTitle(title).setContentText(text).setCategory("stopwatch"); // CATEGORY_STOPWATCH 要 API 31
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);

        boolean up = book.countUp && s.focus;
        long left = book.leftMs(s, now), done = book.doneMs(s, now);
        // 钟面从开机时间往两头数。倒计时多给 999 毫秒：系统往下取整，App 里是往上取整，差一秒看着就不是同一个钟
        long base = SystemClock.elapsedRealtime() + (up ? -done : left + 999);
        String still = paused ? DateUtils.formatElapsedTime(up ? done / 1000 : (left + 999) / 1000) : null;
        clockFace(c, b, title, text, base, !up, still);
        b.setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(hidden(c, s.focus ? "试炼中" : "歇一会儿", base, !up, still));

        if (asking) {
            button(c, b, VelvetTrial.FINISH, "收工", s.id);
            button(c, b, VelvetTrial.BACK, "接着试炼", s.id);
        } else if (!s.focus) {
            boolean more = book.after(s) != null;
            button(c, b, VelvetTrial.SKIP, more ? "不歇了" : "歇够了", s.id);
            if (more) button(c, b, VelvetTrial.STOP, "到此为止", s.id);
        } else {
            button(c, b, paused ? VelvetTrial.RESUME : VelvetTrial.PAUSE, paused ? "继续" : "暂停", s.id);
            button(c, b, VelvetTrial.ASK, "收工", s.id);
        }
        return b.build();
    }

    /** 左边两行字，右边大号的钟。安卓 7 以前没有往下数的钟：第二行写着几点到点，看那个 */
    private static void clockFace(Context c, Notification.Builder b, String title, String text, long base, boolean down, String still) {
        b.setShowWhen(false);
        if (Build.VERSION.SDK_INT < 24) {
            if (!down && still == null) b.setShowWhen(true).setWhen(System.currentTimeMillis() - (SystemClock.elapsedRealtime() - base)).setUsesChronometer(true);
            return;
        }
        b.setStyle(new Notification.DecoratedCustomViewStyle())
            .setCustomContentView(face(c, title, text, base, down, still, false))
            .setCustomBigContentView(face(c, title, text, base, down, still, true));
    }

    private static RemoteViews face(Context c, String title, String text, long base, boolean down, String still, boolean tall) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.notif_trial);
        v.setTextViewText(R.id.trial_title, title);
        int line = tall ? R.id.trial_more : R.id.trial_text; // 展开了有地方折行，收着只能一行
        v.setTextViewText(line, text);
        v.setViewVisibility(line, View.VISIBLE);
        // 跟着系统字号放大，但有个头：收着的只有 48dp 高，再大第二行就被切掉半截；展开的再大，按钮就被挤出去了
        float scale = Math.min(c.getResources().getConfiguration().fontScale, tall ? 1.4f : 1.08f);
        v.setTextViewTextSize(R.id.trial_title, TypedValue.COMPLEX_UNIT_DIP, 16 * scale);
        v.setTextViewTextSize(line, TypedValue.COMPLEX_UNIT_DIP, 14 * scale);
        v.setTextViewTextSize(R.id.trial_clock, TypedValue.COMPLEX_UNIT_DIP, 28 * scale);
        v.setTextViewTextSize(R.id.trial_still, TypedValue.COMPLEX_UNIT_DIP, 28 * scale);
        v.setViewVisibility(R.id.trial_clock, still == null ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.trial_still, still == null ? View.GONE : View.VISIBLE);
        if (still != null) v.setTextViewText(R.id.trial_still, still);
        else {
            v.setChronometerCountDown(R.id.trial_clock, down);
            v.setChronometer(R.id.trial_clock, base, null, true);
        }
        return v;
    }

    private static Notification hidden(Context c, String title, long base, boolean down, String still) {
        Notification.Builder b = base(c, CH_RUN).setContentTitle(APP_NAME).setContentText(title);
        clockFace(c, b, APP_NAME, title, base, down, still);
        return b.build();
    }

    /** 服务起到一半就收工了：按规矩挂一下马上撤的那条 */
    static Notification blank(Context c) { return base(c, CH_RUN).setContentTitle(APP_NAME).setContentText("收工了").build(); }

    // ── 说一声 ───────────────────────────────────────────────────────────

    /** rest = 单独一场走满了，底下带一个「歇 5 分钟」。loud = 要不要出声（自己按的收工不用） */
    static void say(Context c, TrialBook.Line line, TrialBook rest, boolean loud) {
        Notification.Builder b = base(c, loud ? CH_BELL : CH_RUN);
        b.setContentTitle(line.title).setContentText(line.text).setStyle(new Notification.BigTextStyle().bigText(line.text))
            .setAutoCancel(true).setShowWhen(true).setWhen(line.at).setCategory(Notification.CATEGORY_REMINDER);
        if (rest != null && rest.rest != null) button(c, b, VelvetTrial.REST, rest.rest.optString("label"), rest.segs.get(rest.segs.size() - 1).id);
        post(c, b, "有一条试炼的提醒", loud);
    }

    /** 严格：人走了，喊他回来，带着还剩几秒 */
    static void warn(Context c, JSONObject strict, long leftMs) {
        Notification.Builder b = base(c, CH_BELL);
        b.setContentTitle(strict.optString("warnTitle")).setContentText(strict.optString("warnText")).setAutoCancel(true)
            .setCategory(Notification.CATEGORY_REMINDER).setShowWhen(true).setWhen(System.currentTimeMillis() + leftMs);
        if (Build.VERSION.SDK_INT >= 24) b.setUsesChronometer(true).setChronometerCountDown(true);
        post(c, b, strict.optString("warnTitle"), true);
    }

    @SuppressWarnings("deprecation") // 安卓 8 以前没有渠道，响不响写在通知自己身上
    private static void post(Context c, Notification.Builder b, String shortTitle, boolean loud) {
        if (Build.VERSION.SDK_INT < 26 && loud) b.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        b.setVisibility(Notification.VISIBILITY_PRIVATE)
            .setPublicVersion(base(c, loud ? CH_BELL : CH_RUN).setContentTitle(APP_NAME).setContentText(shortTitle).build());
        NotificationManager nm = VelvetTrial.manager(c);
        nm.cancel(VelvetTrial.AID); // 换掉上一句：同一个号直接覆盖，有的系统不会再响
        nm.notify(VelvetTrial.AID, b.build());
    }
}
