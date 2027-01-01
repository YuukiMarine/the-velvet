package com.pgt.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/**
 * 小组件的「时钟」（v2.7.0.6 第 5 轮）。
 *
 * 安卓组件没有时间线：App 不推、系统不催，过了零点它就一直停在昨天。这里补三件事：
 *   · 零点闹钟（inexact，不需要精确闹钟权限；零点后几分钟内到就行）：到点催全部组件重画，
 *     重画时 VelvetSnapshot.read 会按新日期换成快照里的「明日预演」；
 *   · 名片状态到期的那一刻也催一次（到期后不该还挂着旧状态）；在桌面上刚勾完的那行，沉下去的那一刻也是（第 38 批 jj）；
 *   · 用户改了系统时间 / 时区、或手机重启后，闹钟要重新对表。
 * 每次组件重画都会再 arm 一次（幂等：同一个 PendingIntent 反复 set 只留最后一份）。
 */
public class VelvetWidgetClock extends BroadcastReceiver {

    static final String ACTION_TICK = "com.pgt.app.VELVET_WIDGET_TICK";
    private static final int REQ = 0x5e17;

    @Override
    public void onReceive(Context context, Intent intent) {
        Context ctx = context.getApplicationContext();
        // 零点 / 到期 / 时间变了 / 开机：全部重画一遍（读法按当下日期挑今天或明天那份），再把下一个零点对上
        VelvetWidgetPlugin.notifyAllWidgets(ctx, null);
        VelvetTickReceiver.later(ctx);
        // 常驻通知栏 / 后台存活（第 38 批 h / ii）：开机 / 改时间这两类广播允许从后台起前台服务，趁机把它补起来，
        // 还没响的提醒整本对一遍；零点那一下起不了服务也没关系（revive 自己吞异常），至少把正文换到新的一天
        try { VelvetWatch.check(ctx, intent == null || !ACTION_TICK.equals(intent.getAction())); } catch (Throwable ignored) { /* 别连累下面的 */ }
        // 试炼（第 38 批 x）：重启把闹钟清了、改时间把钟面弄歪了——走到此刻，重新挂上
        try { VelvetTrial.tick(ctx); } catch (Throwable ignored) { /* 别连累下面的零点闹钟 */ }
        arm(ctx);
    }

    private static PendingIntent tick(Context ctx) {
        Intent i = new Intent(ctx, VelvetWidgetClock.class);
        i.setAction(ACTION_TICK);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(ctx, REQ, i, flags);
    }

    /** 把闹钟对到下一个零点（名片状态更早到期就对到那一刻）；桌面上没有我们的组件、常驻也没开就不设 */
    static void arm(Context ctx) {
        try {
            // 桌面上没有组件、也没开常驻：没有谁需要在零点被催
            if (!VelvetWidgetBase.anyPlaced(ctx) && !VelvetKeepAliveService.enabled(ctx)) { disarm(ctx); return; }
            long at = VelvetWidgetBase.nextMidnightMs();
            VelvetSnapshot s = VelvetSnapshot.read(ctx);
            if (s.status != null && s.status.until > VelvetTrial.now() && s.status.until < at) {
                at = s.status.until + 1000L;
            }
            if (s.sinkAt > 0 && s.sinkAt < at) at = s.sinkAt + 1000L;
            // 「此刻」摆着的话，换时段、影时间开关、天气放旧了也要重画一次（第 47 批 e）；时间自己会走，不归这里管
            if (VelvetWidgetBase.placed(ctx, VelvetWidgetMoment.class)) at = Math.min(at, VelvetSkyFace.nextTurn(s, VelvetTrial.now()));
            AlarmManager am = VelvetWidgetBase.alarms(ctx);
            if (am == null) return;
            PendingIntent pi = tick(ctx);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                // 不精确 + 允许在 Doze 里响：零点后几分钟内换过来就够了，不用申请精确闹钟权限
                am.setAndAllowWhileIdle(AlarmManager.RTC, at, pi);
            } else {
                am.set(AlarmManager.RTC, at, pi);
            }
        } catch (Throwable ignored) {
            // 闹钟设不上（极少数 ROM）：组件退回「App 推一次刷一次」的老口径
        }
    }

    static void disarm(Context ctx) {
        try {
            AlarmManager am = VelvetWidgetBase.alarms(ctx);
            if (am != null) am.cancel(tick(ctx));
        } catch (Throwable ignored) { }
    }
}
