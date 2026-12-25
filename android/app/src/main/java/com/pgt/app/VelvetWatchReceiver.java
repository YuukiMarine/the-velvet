package com.pgt.app;

import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/**
 * 叫醒「后台存活」的闹钟和系统广播，以及常驻那条通知上的动作（第 38 批 ii）。不导出：只有系统和自己的 PendingIntent 叫得到它。
 */
public class VelvetWatchReceiver extends BroadcastReceiver {

    static final String TICK = "com.pgt.app.WATCH_TICK", BACK = "com.pgt.app.WATCH_BACK";
    /** 每天快到零点那一声：抄一次步数，好把昨天和今天分开（第 38 批 kk，见 VelvetSteps） */
    static final String STEPS = "com.pgt.app.STEPS_MIDNIGHT";
    static final String NOTE = "com.pgt.app.RESIDENT_NOTE", SWIPED = "com.pgt.app.RESIDENT_SWIPED";
    /** 通知里那个输入框的名字 */
    static final String INPUT = "note";

    @Override
    public void onReceive(Context context, Intent intent) {
        Context c = context.getApplicationContext();
        String a = intent == null ? null : intent.getAction();
        if (NOTE.equals(a)) {
            Bundle b = RemoteInput.getResultsFromIntent(intent);
            boolean kept = b != null && NoteBox.add(c, b.getCharSequence(INPUT), VelvetTrial.now());
            if (kept) {
                try { VelvetReminders.revise(c, VelvetTrial.now()); } catch (Throwable ignored) { /* 晚上多提醒一句，不碍事 */ }
            }
            VelvetKeepAliveService.noted(c, kept);
            if (kept) BackgroundKeepAlivePlugin.poke();
        } else if (SWIPED.equals(a)) {
            VelvetKeepAliveService.swipedAway(c);
        } else if (STEPS.equals(a)) {
            final PendingResult hold = goAsync(); // 计步要过一会儿才送来：先别收工
            VelvetSteps.wake(c, new Runnable() {
                @Override
                public void run() { if (hold != null) hold.finish(); }
            });
        } else {
            // 每 45 分钟的那一声、刚被划掉、App 更新、闹钟权限变了。后两样要整本重排
            VelvetWatch.check(c, !TICK.equals(a) && !BACK.equals(a));
        }
    }
}
