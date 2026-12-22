package com.pgt.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 试炼的闹钟和通知上的按钮（第 38 批 x）。不导出：只有自己的 PendingIntent 叫得到它 */
public class VelvetTrialReceiver extends BroadcastReceiver {

    static final String EXTRA_ID = "seg";

    @Override
    public void onReceive(Context context, Intent intent) {
        Context c = context.getApplicationContext();
        String a = intent == null ? null : intent.getAction();
        if (a == null || VelvetTrial.ACTION_ALARM.equals(a)) VelvetTrial.tick(c);
        else VelvetTrial.act(c, a, intent.getStringExtra(EXTRA_ID));
    }
}
