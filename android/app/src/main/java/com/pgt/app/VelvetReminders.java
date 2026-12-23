package com.pgt.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import com.capacitorjs.plugins.localnotifications.LocalNotification;
import com.capacitorjs.plugins.localnotifications.LocalNotificationManager;
import com.capacitorjs.plugins.localnotifications.LocalNotificationSchedule;
import com.capacitorjs.plugins.localnotifications.NotificationStorage;
import com.capacitorjs.plugins.localnotifications.TimedNotificationPublisher;
import com.getcapacitor.CapConfig;
import com.getcapacitor.JSObject;

import org.json.JSONException;
import org.json.JSONObject;

import java.text.ParseException;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.List;

/**
 * 排好还没响的那些提醒（第 38 批 ii）。
 *
 * 账是本地通知插件自己记的：排一条存一条，响过就删。所以翻账就能知道
 *   · 时刻还没到的：闹钟可能还在、也可能被系统清掉了（系统不让查）——照原样再排一遍，两种情况都对；
 *   · 时刻过了却还在账上的：没响成。刚过去不久的补发，过了时候的划掉。
 * 插件只在开机时这么做一次（LocalNotificationRestoreReceiver），「后台存活」每次醒来都做一次（VelvetWatch.check）。
 */
final class VelvetReminders {

    /** 时段提醒占 41000–41998；41999 是「发一条试试」那条，它要验的就是准不准时，补发没有意义 */
    private static final int SLOT_FROM = 41000, SLOT_TO = 41999;
    /** 助手找你 */
    private static final int TALK_FROM = 43000, TALK_TO = 43050;
    /** 晚了这么久以内还补发 */
    static final long LATE_MS = 2L * 60 * 60 * 1000;
    /** 刚到点的先不动：系统可能正在送 */
    static final long GRACE_MS = 90_000;
    /** 快到点的也不动：别在它响的前一刻撤了重排 */
    private static final long CLOSE_MS = 20_000;
    /** 平时醒来只管往后一天的；大动静（更新、闹钟权限变了）才整本重排 */
    private static final long AHEAD_MS = 26L * 60 * 60 * 1000;

    private VelvetReminders() { }

    private static boolean slot(int id) { return id >= SLOT_FROM && id < SLOT_TO; }
    private static boolean talk(int id) { return id >= TALK_FROM && id < TALK_TO; }

    /** 只要「某一刻响一次」的；循环的插件自己会接 */
    private static LocalNotification read(NotificationStorage box, String key) {
        LocalNotification n = box.getSavedNotification(key);
        if (n == null || n.getId() == null) return null;
        LocalNotificationSchedule s = n.getSchedule();
        return s == null || s.getAt() == null || Boolean.TRUE.equals(s.getRepeats()) ? null : n;
    }

    /** 下一条时段提醒几点响；没有 = 0。助手找你的不报：什么时候来找你是个惊喜 */
    static long next(Context c, long now) {
        NotificationStorage box = new NotificationStorage(c);
        long best = 0;
        for (String key : box.getSavedNotificationIds()) {
            LocalNotification n = read(box, key);
            if (n == null || !slot(n.getId())) continue;
            long at = n.getSchedule().getAt().getTime();
            if (at > now && (best == 0 || at < best)) best = at;
        }
        return best;
    }

    /** 走一遍账。返回补发了几条 */
    static int mend(Context c, long now, boolean all) {
        NotificationStorage box = new NotificationStorage(c);
        List<LocalNotification> again = new ArrayList<>(), late = new ArrayList<>();
        for (String key : box.getSavedNotificationIds()) {
            LocalNotification n = read(box, key);
            if (n == null) continue;
            int id = n.getId();
            long at = n.getSchedule().getAt().getTime();
            if (at > now) {
                if (at > now + CLOSE_MS && (all || at < now + AHEAD_MS)) again.add(n);
                continue;
            }
            if (now - at < GRACE_MS || (!slot(id) && !talk(id))) continue; // 别的模块的，它们自己有数
            cancel(c, id); // 开机时插件给它补排的那一声（15 秒后）也撤掉，免得说两遍
            box.deleteNotification(key);
            if (worth(id, at, now)) {
                n.setSchedule(null); // 没有时刻 = 现在就发
                late.add(n);
            }
        }
        if (again.isEmpty() && late.isEmpty()) return 0;
        LocalNotificationManager m = new LocalNotificationManager(box, null, c, CapConfig.loadDefault(c));
        if (!again.isEmpty() && m.schedule(null, again) != null) {
            // 网页要是正好在同一时刻撤了 / 换了其中一条，刚排上的就是旧的：照账再对一次
            for (LocalNotification n : again) {
                LocalNotification is = read(box, n.getId().toString());
                if (is == null) cancel(c, n.getId());
                else if (!is.getSource().equals(n.getSource())) m.schedule(null, Collections.singletonList(is));
            }
        }
        return !late.isEmpty() && m.schedule(null, late) != null ? late.size() : 0;
    }

    /** 晚了还说不说：两小时以内、还是同一天（文案说的都是「今天」）；助手的话夜里不说（和网页那边一个规矩） */
    static boolean worth(int id, long at, long now) {
        if (now - at > LATE_MS || !sameDay(at, now)) return false;
        Calendar b = Calendar.getInstance();
        b.setTimeInMillis(now);
        int min = b.get(Calendar.HOUR_OF_DAY) * 60 + b.get(Calendar.MINUTE);
        return !talk(id) || (min >= 8 * 60 + 30 && min < 22 * 60 + 30);
    }

    private static boolean sameDay(long x, long y) {
        Calendar a = Calendar.getInstance(), b = Calendar.getInstance();
        a.setTimeInMillis(x);
        b.setTimeInMillis(y);
        return a.get(Calendar.YEAR) == b.get(Calendar.YEAR) && a.get(Calendar.DAY_OF_YEAR) == b.get(Calendar.DAY_OF_YEAR);
    }

    // ── 今天已经在通知栏里记过一笔了 ─────────────────────────────────────

    /**
     * 「今天还没记录」那条就别再说了。App 开着时网页自己会重排，这里管的是它没在跑的时候。
     * 哪条是它，看排的时候打的记号（utils/notifications 的 extra.record）；同一个时段还有别的话可说（extra.logged）就换成那句，没有就撤掉。
     */
    static void logged(Context c, long now) {
        NotificationStorage box = new NotificationStorage(c);
        for (String key : box.getSavedNotificationIds()) {
            LocalNotification n = read(box, key);
            if (n == null || !slot(n.getId()) || n.getExtra() == null || !n.getExtra().optBoolean("record")) continue;
            long at = n.getSchedule().getAt().getTime();
            if (!sameDay(at, now) || (at <= now && now - at < GRACE_MS)) continue; // 别天的照旧；刚到点的系统可能正在送
            LocalNotification other = instead(n);
            if (other == null) {
                cancel(c, n.getId());
                box.deleteNotification(key);
                continue;
            }
            box.appendNotifications(Collections.singletonList(other)); // 该响没响的也换：待会儿补发的就是这一句
            if (at > now) new LocalNotificationManager(box, null, c, CapConfig.loadDefault(c)).schedule(null, Collections.singletonList(other));
        }
    }

    /** 同一条、同一刻，换一句话 */
    private static LocalNotification instead(LocalNotification n) {
        JSONObject say = n.getExtra().optJSONObject("logged");
        if (say == null) return null;
        try {
            JSObject o = new JSObject(n.getSource());
            o.put("title", say.optString("title"));
            o.put("body", say.optString("body"));
            JSONObject extra = o.getJSONObject("extra");
            extra.remove("record");
            extra.remove("logged");
            return LocalNotification.buildNotificationFromJSObject(o);
        } catch (JSONException | ParseException e) {
            return null;
        }
    }

    /** 和插件排的那条对得上：同一个接收器、同一个号 */
    private static void cancel(Context c, int id) {
        int flags = PendingIntent.FLAG_NO_CREATE;
        if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
        PendingIntent pi = PendingIntent.getBroadcast(c, id, new Intent(c, TimedNotificationPublisher.class), flags);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (pi != null && am != null) am.cancel(pi);
    }
}
