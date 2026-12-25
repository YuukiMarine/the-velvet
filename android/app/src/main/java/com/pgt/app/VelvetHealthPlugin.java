package com.pgt.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONObject;

import java.util.Iterator;

/**
 * 步数和运动的网页入口（第 38 批 kk）：registerPlugin('VelvetHealth')，网页那一侧是 utils/nativeHealth。对位 iOS 的 VelvetHealthPlugin.swift。
 * 安卓只有步数（VelvetSteps），没有运动。
 *
 *   · state —— 数得了吗、开着没有、权限给了没有；
 *   · turn —— 开（先要「身体活动」权限，没给就不开）/ 关（数过的一并清掉）；
 *   · read —— 当场抄一次表，给最近几天的；
 *   · openSettings —— 权限被拒过以后系统不再弹窗，带人去应用详情里打开。
 */
@CapacitorPlugin(name = "VelvetHealth", permissions = @Permission(alias = "steps", strings = { Manifest.permission.ACTIVITY_RECOGNITION }))
public class VelvetHealthPlugin extends Plugin {

    /** 网页在等着画首页：抄表最多等这么久 */
    private static final long READ_MS = 1500;

    private Context app() { return getContext().getApplicationContext(); }

    /** 人回来了：耳朵挂好，抄一次 */
    @Override
    protected void handleOnStart() {
        try { VelvetSteps.wake(app(), null); } catch (Throwable ignored) { /* 下次再抄 */ }
    }

    private JSObject look() {
        Context c = app();
        JSObject r = new JSObject();
        r.put("source", "sensor");
        r.put("able", VelvetSteps.able(c));
        r.put("on", VelvetSteps.on(c));
        r.put("denied", !VelvetSteps.allowed(c));
        return r;
    }

    @PluginMethod
    public void state(PluginCall call) { call.resolve(look()); }

    @PluginMethod
    public void turn(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        if (on && VelvetSteps.able(app()) && !VelvetSteps.allowed(app())) {
            VelvetTrial.excuse(); // 系统弹窗盖在上面：正试炼着也不算「离开」
            requestPermissionForAlias("steps", call, "asked");
            return;
        }
        turn(call, on);
    }

    @PermissionCallback
    private void asked(PluginCall call) { turn(call, true); }

    private void turn(PluginCall call, boolean on) {
        Context c = app();
        VelvetSteps.set(c, on && VelvetSteps.allowed(c) && VelvetSteps.able(c));
        call.resolve(look());
    }

    @PluginMethod
    public void read(final PluginCall call) {
        final Context c = app();
        final int days = Math.max(1, Math.min(10, call.getInt("days", 4)));
        // 网页说开着、这头却没开（换手机时只搬过来一半）：从这会儿数起
        if (!VelvetSteps.on(c) && VelvetSteps.allowed(c) && VelvetSteps.able(c)) VelvetSteps.set(c, true);
        VelvetSteps.sample(c, READ_MS, new Runnable() {
            @Override
            public void run() {
                JSONObject all = VelvetSteps.days(c);
                String since = VelvetSnapshot.localDateKey(new java.util.Date(VelvetTrial.now() - (days - 1) * 86400_000L));
                JSArray steps = new JSArray();
                for (Iterator<String> i = all.keys(); i.hasNext(); ) {
                    String day = i.next();
                    if (day.compareTo(since) < 0) continue;
                    JSObject o = new JSObject();
                    o.put("day", day);
                    o.put("n", all.optLong(day, 0));
                    steps.put(o);
                }
                JSObject r = new JSObject();
                r.put("steps", (Object) steps);
                r.put("workouts", (Object) new JSArray());
                call.resolve(r);
            }
        });
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        VelvetTrial.excuse();
        try {
            getContext().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Throwable ignored) { /* 打不开就算了，卡上写着在哪儿 */ }
        call.resolve();
    }
}
