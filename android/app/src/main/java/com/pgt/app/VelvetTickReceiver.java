package com.pgt.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import java.util.Date;

/**
 * 在桌面「清单」上点了一下（第 38 批 jj）：勾上、计次加一、撤回。不导出：只有自己的 PendingIntent 叫得到它。
 *
 * 点完当场重画。刚勾的那行在原地停几秒，到点再画一次让它沉下去。那几秒里进程要是被收走了，零点那只闹钟顺路会来补一次
 * （VelvetWidgetClock.arm）；再晚也不会错——撤回能不能点，看的是那行还在不在，不看秒数。
 */
public class VelvetTickReceiver extends BroadcastReceiver {

    private static final String TICK = "com.pgt.app.WIDGET_TICK", UNDO = "com.pgt.app.WIDGET_UNDO";
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static Runnable sink;

    static PendingIntent tick(Context c, String todo) { return tap(c, TICK, todo); }

    static PendingIntent undo(Context c, String tick) { return tap(c, UNDO, tick); }

    private static PendingIntent tap(Context c, String action, String id) {
        // 编号放在网址里：系统认 PendingIntent 只看动作和网址，另外带的东西不算，放那儿各行会互相顶掉
        Intent i = new Intent(action, new Uri.Builder().scheme("velvet").authority("tick").appendPath(id).build(), c, VelvetTickReceiver.class);
        return PendingIntent.getBroadcast(c, 0, i, VelvetTrial.flags());
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        Context c = context.getApplicationContext();
        String id = intent == null || intent.getData() == null ? null : intent.getData().getLastPathSegment();
        if (id == null) return;
        long now = VelvetTrial.now();
        Date at = new Date(now);
        if (UNDO.equals(intent.getAction())) TickBox.undo(c, id, now);
        // 手快点了两下、或者过了零点桌面还没翻篇：照现在的清单看这条还能不能勾，不能就只重画
        else if (VelvetSnapshot.read(c, at).canTick(id)) TickBox.add(c, id, VelvetSnapshot.localDateKey(at), now);
        agenda(c);
        VelvetWidgetPlugin.notifyAllWidgets(c, VelvetWidgetAgenda.class);
        VelvetKeepAliveService.refresh(c);
        later(c);
    }

    /** 清单自己当场画：发广播去催要慢一拍 */
    private static void agenda(Context c) {
        int[] ids = VelvetWidgetBase.idsOf(c, VelvetWidgetAgenda.class);
        if (ids != null && ids.length > 0) new VelvetWidgetAgenda().onUpdate(c, AppWidgetManager.getInstance(c), ids);
    }

    /** 有停在原地的，到点再画一次；都沉下去了，晚上的提醒跟着改口 */
    static void later(final Context c) {
        if (sink != null) main.removeCallbacks(sink);
        sink = null;
        long now = VelvetTrial.now(), at = VelvetSnapshot.read(c, new Date(now)).sinkAt;
        if (at == 0) {
            try { VelvetReminders.revise(c, now); } catch (Throwable ignored) { /* 晚上多提醒一句，不碍事 */ }
            return;
        }
        sink = new Runnable() {
            @Override
            public void run() {
                sink = null;
                agenda(c);
                later(c);
            }
        };
        main.postDelayed(sink, Math.max(0, at - now) + 30);
    }
}
