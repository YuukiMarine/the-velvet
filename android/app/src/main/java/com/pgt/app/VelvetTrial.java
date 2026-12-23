package com.pgt.app;

import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Iterator;
import java.util.List;

/**
 * 逆境试炼的安卓侧总管（第 38 批 x）：通知栏 / 锁屏上走着的倒计时、到点那一声、数离开、严格模式。
 *
 * 【怎么分工】网页把往后每一段推过来（TrialBook），这里照表走：App 被划掉、网页没在跑，钟照走、到点照响、连着的下一场照接。
 * 人在通知上按了什么、离开几次、严格有没有触发，都按发生的时刻记下来，网页醒过来一并取走（drain）——结算和写记录只在网页那边。
 *
 * 【谁来叫醒】三样东西都通到 tick()：主线程的定时器（手机醒着时准）、精确闹钟（手机睡着时靠它）、
 * 以及屏幕亮灭 / 解锁 / 进出前台 / 通知上的按钮。tick 按「上次说到几点」算，多叫几次不会多说。
 *
 * 【什么算离开】专注中、没停着的时候：App 不在眼前，而手机亮着、解了锁、没在打电话。锁屏不算。不到 5 秒的一晃不算。
 * App 自己打开的相册 / 文件选择器也不算（excuse）。进程重启过、App 还没露过面之前不数（开机之后不能冤枉人）。
 *
 * 全部在主线程上跑（插件那边先切过来），所以没有锁。
 */
final class VelvetTrial {

    private static final String TAG = "velvet-trial";
    static final String PREFS = "velvet_trial";
    /** 走着的那条 / 到点那一声。45000 是常驻、46000–46019 是网页排的普通通知 */
    static final int NID = 46100, AID = 46101;
    static final String ACTION_ALARM = "alarm";
    private static final int REQ_ALARM = 0x7e1a;
    /** 不到这么久的一晃不算离开 */
    static final long BLINK_MS = 5000;
    /** 人在外面的时候隔多久看一眼（屏幕亮着才会看） */
    private static final long WATCH_MS = 5000;
    /** 按了「收工」等他再按一次，过了就当没按 */
    static final long ASK_MS = 10_000;
    /** 从 App 里打开的相册之类，最多容这么久 */
    private static final long EXCUSE_MS = 120_000;
    /** 换段之后留给网页换声音、补记录的工夫 */
    private static final long LINGER_MS = 10_000;

    private VelvetTrial() { }

    // ── 此刻的样子（进程没了就没了的） ───────────────────────────────────

    /** App 在不在眼前；这个进程里露过面没有 */
    static boolean visible, seen;
    static boolean dreaming;
    private static long excusedUntil, askUntil;
    private static boolean warned;

    /** 记在本机的 */
    private static boolean loaded;
    private static TrialBook book;
    private static JSONArray events = new JSONArray();
    /** 段 id → [离开几次, 一共多少毫秒] */
    private static JSONObject away = new JSONObject();
    /** 到这个时刻为止该说的都说过了 */
    private static long said;
    /** 这次离开从什么时候起、算在哪一段头上；0 = 没离开 */
    private static long since;
    private static String sinceId = "";

    private static final Handler main = new Handler(Looper.getMainLooper());
    private static Runnable next;
    private static PowerManager.WakeLock lock;
    /** 说好让手机醒到几点 */
    static long lockUntil;
    /** 上一眼在哪一段；没有 = 空串 */
    private static String lastSeg = "";

    /** 测试台要能拨钟 */
    static long clockForTest;
    static long now() { return clockForTest > 0 ? clockForTest : System.currentTimeMillis(); }

    private static SharedPreferences sp(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    private static void load(Context c) {
        if (loaded) return;
        loaded = true;
        SharedPreferences p = sp(c);
        book = TrialBook.parse(p.getString("book", null));
        said = p.getLong("said", 0);
        try { events = new JSONArray(p.getString("events", "[]")); } catch (JSONException e) { events = new JSONArray(); }
        try { away = new JSONObject(p.getString("away", "{}")); } catch (JSONException e) { away = new JSONObject(); }
        // 上一个进程死的时候人正在外面：那之后发生了什么没人知道（也许锁屏了），只算到最后看见的那一眼
        long s = p.getLong("since", 0);
        if (s > 0) {
            since = s;
            sinceId = p.getString("sinceId", "");
            comeBack(Math.max(s, p.getLong("lastLook", s)));
        }
    }

    private static void save(Context c) {
        sp(c).edit().putString("book", book == null ? null : book.json()).putLong("said", said)
            .putString("events", events.toString()).putString("away", away.toString())
            .putLong("since", since).putString("sinceId", sinceId).putLong("lastLook", now()).apply();
    }

    static void forgetForTest() {
        loaded = false; book = null; events = new JSONArray(); away = new JSONObject(); said = 0; since = 0; sinceId = "";
        visible = false; seen = false; dreaming = false; warned = false; excusedUntil = 0; askUntil = 0; clockForTest = 0;
        if (next != null) main.removeCallbacks(next);
        next = null;
        lock = null;
        lockUntil = 0;
        lastSeg = "";
        shown = null;
    }

    // ── 网页那边来的 ─────────────────────────────────────────────────────

    static boolean plan(Context c, JSONObject o) {
        TrialBook b = TrialBook.parse(o);
        if (b == null) return false;
        load(c);
        tick(c); // 旧表先走到此刻：正好卡在到点那一下换表，那一声别漏了
        // 网页做这张表的时候，可能还不知道人刚在通知上按过什么（还没取走）：照原来的时刻补上去，不然刚按的「继续」会被盖掉
        for (int i = 0; i < events.length(); i++) {
            JSONObject e = events.optJSONObject(i);
            if (e != null) b.apply(e.optString("type"), e.optString("id"), e.optLong("at"));
        }
        long now = now();
        TrialBook.Seg was = book == null ? null : book.at(now), is = b.at(now);
        if (was == null || is == null || !was.id.equals(is.id)) askUntil = 0;
        book = b;
        said = now;
        tick(c);
        return true;
    }

    /** 没有在走的了。到点那一声不撤：人还没看见 */
    static void clear(Context c) {
        load(c);
        tick(c);
        book = null;
        lastSeg = "";
        askUntil = 0;
        save(c);
        show(c);
    }

    /** 取走记下的事。离开次数按段累计：还没走完的段留着接着数，走完的交了就清 */
    static JSONObject drain(Context c) {
        load(c);
        JSONObject out = new JSONObject();
        JSONArray a = new JSONArray();
        try {
            for (Iterator<String> it = away.keys(); it.hasNext(); ) {
                String id = it.next();
                JSONArray v = away.getJSONArray(id);
                a.put(new JSONObject().put("id", id).put("leaves", v.getInt(0)).put("ms", v.getLong(1)));
                if (book == null || !book.ahead(id, now())) it.remove();
            }
            out.put("events", events).put("away", a);
        } catch (JSONException e) {
            Log.w(TAG, "drain: " + e.getMessage());
        }
        events = new JSONArray();
        save(c);
        return out;
    }

    static void setVisible(Context c, boolean on) {
        visible = on;
        if (on) {
            seen = true;
            excusedUntil = 0;
            manager(c).cancel(AID);   // 人来了，到点那一声就不用留着了
        }
        tick(c);
    }

    /** App 自己打开了别的界面（相册、文件、分享）：等它回来，不算离开 */
    static void excuse() { excusedUntil = now() + EXCUSE_MS; }

    // ── 通知上的按钮 ─────────────────────────────────────────────────────

    /** 前六个就是记给网页的名字（TrialNativeEventType）；「收工」要按两下，中间那两步只在这边 */
    static final String PAUSE = "pause", RESUME = "resume", FINISH = "finish", SKIP = "skip", STOP = "stop", REST = "rest", ASK = "ask", BACK = "back";

    /** id = 按钮是冲着哪一段画的：段已经换过去了的旧按钮不理 */
    static void act(Context c, String what, String id) {
        load(c);
        tick(c); // 先走到此刻：到点和按按钮几乎同时，算到点
        if (book == null) return;
        long now = now();
        TrialBook.Seg s = book.at(now);
        if (ASK.equals(what)) {
            if (s != null && s.id.equals(id)) askUntil = now + ASK_MS;
        } else {
            askUntil = 0;
            if (book.apply(what, id, now)) {
                said = now;
                log(id, what, now);
                if (REST.equals(what)) manager(c).cancel(AID);
                if (FINISH.equals(what)) {
                    boolean kept = book.doneMs(s, now) >= book.finish.optLong("minMs");
                    String text = kept ? book.fill(book.finish.optString("text"), s, now) : book.finish.optString("textShort");
                    TrialNotice.say(c, new TrialBook.Line(now, book.finish.optString("title"), text, false), null, false);
                }
            }
        }
        tick(c);
        VelvetTrialPlugin.poke();
    }

    private static void log(String id, String type, long at) {
        try { events.put(new JSONObject().put("id", id).put("type", type).put("at", at)); } catch (JSONException ignored) { }
    }

    // ── 往前走 ───────────────────────────────────────────────────────────

    /** 走到此刻：该说的说、离开的记、该收的收，再把通知和下一次叫醒对上。多叫几次没有坏处 */
    static void tick(Context c) {
        load(c);
        if (book == null) return;
        long now = now();
        List<TrialBook.Line> lines = book.due(said, now);
        said = Math.max(said, now);
        meter(c, now);
        if (!lines.isEmpty() && !inFront(c)) {
            TrialBook.Line last = lines.get(lines.size() - 1); // 睡过头了一次补好几句：只说最后一句
            TrialNotice.say(c, last, last.offerRest ? book : null, true);
        }
        TrialBook.Seg s = book.at(now);
        String id = s == null ? "" : s.id;
        boolean moved = !id.equals(lastSeg);
        lastSeg = id;
        if (moved) stayAwake(c, now + LINGER_MS);
        save(c);
        show(c);
        if (moved) VelvetTrialPlugin.poke();
    }

    /** 数离开。严格模式在这儿收工 */
    private static void meter(Context c, long now) {
        TrialBook.Seg s = book == null || book.pausedAt > 0 ? null : book.at(now);
        String id = s != null && s.focus ? s.id : null;
        if (since > 0 && !sinceId.equals(id)) {
            // 换段了 / 停下了：没数完的那次，数到那一段结束为止
            long end = now;
            if (book != null) for (TrialBook.Seg x : book.segs) if (x.id.equals(sinceId)) end = Math.min(now, Math.max(since, x.endsAt));
            comeBack(end);
        }
        if (id == null || !seen) { hushWarning(c); return; }
        if (!away.has(id)) tally(id, 0, 0); // 一次没离开也留个 0：和「没数过」不是一回事
        if (!outside(c) || inCall(c) || now < excusedUntil) {
            if (since > 0) comeBack(now);
            hushWarning(c);
            return;
        }
        if (since == 0) { since = now; sinceId = id; }
        if (book.strict == null) return;
        long limit = book.strict.optLong("ms");
        if (now - since >= limit) {
            log(id, "strict", since); // 停在离开的那一刻
            comeBack(now);
            book.over = true;
            warned = false;
            TrialNotice.say(c, new TrialBook.Line(now, book.strict.optString("endTitle"), book.strict.optString("endText"), false), null, true);
        } else if (!warned && now - since >= BLINK_MS) {
            warned = true;
            TrialNotice.warn(c, book.strict, since + limit - now);
        }
    }

    private static void hushWarning(Context c) {
        if (!warned) return;
        warned = false;
        manager(c).cancel(AID);
    }

    private static void comeBack(long at) {
        long d = at - since;
        if (d >= BLINK_MS) tally(sinceId, 1, d);
        since = 0;
        sinceId = "";
    }

    private static void tally(String id, int n, long ms) {
        try {
            JSONArray v = away.optJSONArray(id);
            away.put(id, new JSONArray().put((v == null ? 0 : v.getInt(0)) + n).put((v == null ? 0L : v.getLong(1)) + ms));
        } catch (JSONException ignored) { }
    }

    // ── 手机此刻什么情况 ─────────────────────────────────────────────────

    /** 手机亮着、解了锁，而 App 不在眼前 */
    private static boolean outside(Context c) { return !visible && !dreaming && awake(c) && !locked(c); }

    private static boolean awake(Context c) {
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        return pm == null || pm.isInteractive();
    }

    private static boolean locked(Context c) {
        KeyguardManager km = (KeyguardManager) c.getSystemService(Context.KEYGUARD_SERVICE);
        return km != null && km.isKeyguardLocked();
    }

    /** 响铃 / 通话 / 微信语音中（读这个不用权限） */
    private static boolean inCall(Context c) {
        AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        return am != null && am.getMode() != AudioManager.MODE_NORMAL;
    }

    /** 人正看着 App：到点的场面网页自己演，不用再响一声 */
    private static boolean inFront(Context c) { return visible && awake(c); }

    static NotificationManager manager(Context c) { return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); }

    // ── 通知、闹钟、定时器 ───────────────────────────────────────────────

    /** 上一次挂出去的是什么样：没变就不重发（人在外面时 5 秒看一次，不能每次都闪一下） */
    private static String shown;
    private static long shownBase;

    static boolean asking(long now) { return now < askUntil; }

    /** 有没有一场正走着（暂停、歇着都算） */
    static boolean going(Context c) {
        load(c);
        return book != null && book.at(now()) != null;
    }

    /** 现在该挂的那条；没有在走的 = null */
    static android.app.Notification current(Context c) {
        load(c);
        long now = now();
        TrialBook.Seg s = book == null ? null : book.at(now);
        return s == null ? null : TrialNotice.running(c, book, s, now, asking(now));
    }

    private static void show(Context c) {
        long now = now();
        TrialBook.Seg s = book == null ? null : book.at(now);
        rearm(c, s, now);
        if ((s == null) == (shown != null)) VelvetKeepAliveService.refresh(c); // 开场 / 收场：常驻那条上的「开始试炼」跟着收起 / 放出来
        if (s == null) {
            shown = null;
            if (VelvetTrialService.live != null) VelvetTrialService.live.quit();
            manager(c).cancel(NID);
            return;
        }
        String sig = s.id + '|' + book.pausedAt + '|' + asking(now) + '|' + s.title + '|' + book.fill(s.text, s, now);
        long base = SystemClock.elapsedRealtime() + s.endsAt - now;
        boolean up = VelvetTrialService.live != null;
        // 停着的时候钟面不动，base 会一直漂，不拿它比
        if (up && sig.equals(shown) && (book.pausedAt > 0 || Math.abs(base - shownBase) < 1500)) return;
        shown = sig;
        shownBase = base;
        if (up) VelvetTrialService.live.put();
        // 起不来（系统不让从后台起）：那就只挂一条普通的，钟一样走，到点靠闹钟
        else if (!VelvetTrialService.start(c)) manager(c).notify(NID, TrialNotice.running(c, book, s, now, asking(now)));
    }

    private static PendingIntent alarm(Context c) {
        Intent i = new Intent(c, VelvetTrialReceiver.class).setAction(ACTION_ALARM);
        return PendingIntent.getBroadcast(c, REQ_ALARM, i, flags());
    }

    static int flags() {
        return PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
    }

    /** 下一次什么时候叫醒：睡着靠闹钟，醒着靠定时器，先到的那个算 */
    private static void rearm(final Context c, TrialBook.Seg s, long now) {
        if (next != null) main.removeCallbacks(next);
        next = null;
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        long at = s == null ? Long.MAX_VALUE : book.nextAt(now);
        boolean exact = true;
        try {
            if (at == Long.MAX_VALUE) am.cancel(alarm(c));
            else {
                exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
                if (Build.VERSION.SDK_INT < 23) am.setExact(AlarmManager.RTC_WAKEUP, at, alarm(c));
                else if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(c));
                else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(c));
            }
        } catch (Throwable t) {
            exact = false;
            Log.w(TAG, "alarm: " + t.getClass().getSimpleName());
        }
        if (s == null) {
            if (lockUntil > now + LINGER_MS) stayAwake(c, now + LINGER_MS);
            return;
        }

        long wait = at == Long.MAX_VALUE ? Long.MAX_VALUE : at - now;
        if (asking(now)) wait = Math.min(wait, askUntil - now);
        if (s.focus && book.pausedAt <= 0 && seen && outside(c)) {
            wait = Math.min(wait, WATCH_MS);
            if (since > 0 && book.strict != null) {
                long left = since + book.strict.optLong("ms") - now;
                if (left > 0) wait = Math.min(wait, left);
            }
        }
        if (wait != Long.MAX_VALUE) {
            next = new Runnable() {
                @Override
                public void run() { tick(c); }
            };
            main.postDelayed(next, Math.max(50, wait + 20));
        }
        // 一轮里歇着的那几分钟别让手机睡过去：歇完「音律」要接着响，网页的定时器得走着。没有精确闹钟的机器也靠它准点
        boolean needed = (!s.focus && book.after(s) != null) || (!exact && book.pausedAt <= 0);
        long until = (needed ? s.endsAt : now) + LINGER_MS;
        if (needed || lockUntil > until) stayAwake(c, until);
    }

    /** 让手机的脑子醒到这个时刻（屏幕照熄）。以最后一次说的为准，往短了改也行 */
    private static void stayAwake(Context c, long until) {
        lockUntil = until;
        try {
            if (lock == null) {
                PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
                lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "velvet:trial");
                lock.setReferenceCounted(false);
            }
            lock.acquire(Math.max(1000, until - now()));
        } catch (Throwable ignored) { /* 拿不到就睡：到点还有闹钟 */ }
    }
}
