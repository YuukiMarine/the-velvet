package com.pgt.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.view.WindowManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

/**
 * 逆境试炼的网页入口（第 38 批 x）：registerPlugin('VelvetTrial')，网页那一侧是 utils/trialNative。只有安卓有。
 *
 *   · plan / clear —— 往后每一段几点结束、各种情形说什么，整张推过来 / 没有在走的了；
 *   · drain —— 取走人在通知上按过什么、离开几次；
 *   · screen —— 屏幕常亮（安卓的 WebView 没有网页那套 wakeLock）；
 *   · 事件 trialNative（该来取了 / 换段了）、trialOpen（点了倒计时那条通知进来的）。
 */
@CapacitorPlugin(name = "VelvetTrial")
public class VelvetTrialPlugin extends Plugin {

    static final String ACTION_OPEN = "com.pgt.app.TRIAL_OPEN";
    private static VelvetTrialPlugin instance;
    private final Handler main = new Handler(Looper.getMainLooper());

    private Context app() { return getContext().getApplicationContext(); }

    @Override
    public void load() { instance = this; }

    /** 网页活着就叫它一声；没在跑就算了，下次开起来它自己会取 */
    static void poke() {
        VelvetTrialPlugin p = instance;
        if (p != null) p.notifyListeners("trialNative", new JSObject());
    }

    @PluginMethod
    public void available(PluginCall call) {
        JSObject r = new JSObject();
        r.put("ok", true);
        call.resolve(r);
    }

    @PluginMethod
    public void plan(final PluginCall call) {
        final JSONObject o = call.getObject("plan");
        main.post(new Runnable() {
            @Override
            public void run() {
                JSObject r = new JSObject();
                boolean ok = false;
                try { ok = VelvetTrial.plan(app(), o); } catch (Throwable ignored) { /* 网页退回普通通知 */ }
                r.put("ok", ok);
                call.resolve(r);
            }
        });
    }

    @PluginMethod
    public void clear(final PluginCall call) {
        main.post(new Runnable() {
            @Override
            public void run() {
                try { VelvetTrial.clear(app()); } catch (Throwable ignored) { }
                call.resolve();
            }
        });
    }

    @PluginMethod
    public void drain(final PluginCall call) {
        main.post(new Runnable() {
            @Override
            public void run() {
                JSObject r = new JSObject();
                try {
                    JSONObject d = VelvetTrial.drain(app());
                    r.put("events", (Object) d.optJSONArray("events"));
                    r.put("away", (Object) d.optJSONArray("away"));
                } catch (Throwable ignored) { }
                call.resolve(r);
            }
        });
    }

    @PluginMethod
    public void screen(final PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        main.post(new Runnable() {
            @Override
            public void run() {
                Activity a = getActivity();
                if (a != null) {
                    if (on) a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
                call.resolve();
            }
        });
    }

    @Override
    protected void handleOnStart() {
        try { VelvetTrial.setVisible(app(), true); } catch (Throwable ignored) { }
    }

    @Override
    protected void handleOnStop() {
        try { VelvetTrial.setVisible(app(), false); } catch (Throwable ignored) { }
    }

    /** 冷启动和已经开着，都从这里过（BridgeActivity 建好之后会把启动它的 intent 也送来一次） */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (intent == null || !ACTION_OPEN.equals(intent.getAction())) return;
        intent.setAction(Intent.ACTION_MAIN); // 用过了：界面重建时系统会把同一个 intent 再送一遍
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        notifyListeners("trialOpen", new JSObject(), true);
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) instance = null;
    }
}
