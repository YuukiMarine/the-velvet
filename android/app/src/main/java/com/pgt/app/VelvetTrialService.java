package com.pgt.app;

import android.app.Notification;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

/**
 * 试炼走着的时候挂在通知栏 / 锁屏上的那条倒计时（第 38 批 x）。账和主意都在 VelvetTrial，这里只做三件事：
 *   · 挂着那条通知——钟面由系统自己走字，不耗电；挂着它的进程也不容易被当后台清掉，锁着屏「音律」才能一直响；
 *   · 听屏幕亮灭和解锁（这几个广播清单里登记不了，只能活着的时候听），好分清「锁屏」和「切走了」；
 *   · 收工 / 走完就自己撤掉。
 *
 * 和常驻通知栏（VelvetKeepAliveService）是两码事：那条是设置里手动开的，这条只在试炼的时候有。
 * targetSdk 升到 34+ 时同样要在清单里给它声明 foregroundServiceType（specialUse）。
 */
public class VelvetTrialService extends Service {

    private static final String TAG = "velvet-trial";
    static VelvetTrialService live;
    /** 系统起了服务、但 onStartCommand 还没来：这时候撤会被判「起了前台服务却不挂通知」 */
    private boolean ready;
    private BroadcastReceiver ears;

    static boolean start(Context c) {
        try {
            Intent i = new Intent(c, VelvetTrialService.class);
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
            else c.startService(i);
            return true;
        } catch (Throwable t) {
            // 安卓 12 起，App 在后台时多半不让起（到点的精确闹钟、点通知上的按钮、开机除外）
            Log.w(TAG, "start refused: " + t.getClass().getSimpleName());
            return false;
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        live = this;
        ears = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                String a = i.getAction();
                if (Intent.ACTION_DREAMING_STARTED.equals(a)) VelvetTrial.dreaming = true;
                else if (Intent.ACTION_DREAMING_STOPPED.equals(a)) VelvetTrial.dreaming = false;
                VelvetTrial.tick(c.getApplicationContext());
            }
        };
        IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        f.addAction(Intent.ACTION_SCREEN_ON);
        f.addAction(Intent.ACTION_USER_PRESENT);
        f.addAction(Intent.ACTION_DREAMING_STARTED);
        f.addAction(Intent.ACTION_DREAMING_STOPPED);
        registerReceiver(ears, f); // 全是系统自己才发得了的广播：官方说法是不用标 exported / not exported
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        live = this;
        ready = true;
        Notification n = VelvetTrial.current(getApplicationContext());
        try {
            // 起的工夫里已经收工了：按规矩先挂上再撤
            startForeground(VelvetTrial.NID, n != null ? n : TrialNotice.blank(this));
        } catch (Throwable t) {
            Log.w(TAG, "startForeground refused: " + t.getClass().getSimpleName());
            stopSelf();
            if (n != null) VelvetTrial.manager(this).notify(VelvetTrial.NID, n);
            return START_NOT_STICKY;
        }
        if (n == null) { quit(); return START_NOT_STICKY; }
        // 进程被系统收走又带着空 intent 拉起来：账在本机，走到此刻接着挂
        if (intent == null) VelvetTrial.tick(getApplicationContext());
        return START_STICKY;
    }

    /** 换成现在该挂的样子 */
    void put() {
        if (!ready) return; // onStartCommand 马上就到，它会挂最新的
        Notification n = VelvetTrial.current(getApplicationContext());
        if (n == null) { quit(); return; }
        try { startForeground(VelvetTrial.NID, n); } catch (Throwable t) { VelvetTrial.manager(this).notify(VelvetTrial.NID, n); }
    }

    @SuppressWarnings("deprecation") // stopForeground(int) 要 API 24
    void quit() {
        if (!ready) return;
        try {
            stopForeground(true);
        } catch (Throwable ignored) { }
        live = null;
        stopSelf();
    }

    @Override
    public void onDestroy() {
        if (live == this) live = null;
        try { unregisterReceiver(ears); } catch (Throwable ignored) { }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
