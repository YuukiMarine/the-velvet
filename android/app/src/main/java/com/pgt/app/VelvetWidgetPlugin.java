package com.pgt.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.os.Build;
import android.text.format.DateFormat;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * 小组件快照通道的原生一端（PRD_V2.6 §8）。
 *
 * 小组件跑在独立进程里，读不到 WebView 的 IndexedDB。App 在前台时把
 * 一小撮聚合数据序列化过来，这里落到 SharedPreferences，组件只读它。
 *
 * 写完立刻广播一次刷新：不广播的话，组件要等到下一个 updatePeriodMillis
 * （系统最短 30 分钟）才知道数据变了——用户勾完任务盯着桌面看半小时不动，
 * 会直接判定这功能坏了。
 *
 * 没有单独用 @capacitor/preferences 就是因为它只能写、不能顺带广播。
 */
@CapacitorPlugin(name = "VelvetWidget")
public class VelvetWidgetPlugin extends Plugin {

    public static final String PREFS = "velvet_widget";
    public static final String KEY_SNAPSHOT = "snapshot";

    @PluginMethod
    public void push(PluginCall call) {
        String json = call.getString("json");
        if (json == null) {
            call.reject("json is required");
            return;
        }
        Context ctx = getContext().getApplicationContext();
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        sp.edit().putString(KEY_SNAPSHOT, json).apply();
        TickBox.clear(ctx); // 网页算过的那几下，都在这份新快照里了
        notifyAllWidgets(ctx, null);
        // 常驻通知栏（第 38 批 h）的那条通知读的也是这份快照：勾完任务它也要跟着变
        VelvetKeepAliveService.refresh(ctx);
        call.resolve();
    }

    /** 在桌面上勾的、还没算进 App 的那几下（第 38 批 jj，见 TickBox） */
    @PluginMethod
    public void ticks(PluginCall call) {
        JSObject r = new JSObject();
        r.put("ticks", (Object) TickBox.forWeb(getContext().getApplicationContext()));
        call.resolve(r);
    }

    /** 这几下算好了。先只打个记号：桌面上的数还靠它们撑着，等下一份快照来了再删 */
    @PluginMethod
    public void settleTicks(PluginCall call) {
        TickBox.settle(getContext().getApplicationContext(), call.getArray("ids"));
        call.resolve();
    }

    /** 网页那边叫它们什么 ↔ 哪个组件、哪一块（第 48 批 b：设置里「桌面小组件」那一页） */
    private static final Object[][] NAMES = {
        { "daily", VelvetWidgetDaily.class, VelvetFaces.DAILY }, { "tarot", VelvetWidgetTarot.class, VelvetFaces.TAROT },
        { "journey", VelvetWidgetJourney.class, VelvetFaces.JOURNEY }, { "agenda", VelvetWidgetAgenda.class, VelvetFaces.AGENDA },
        { "calendar", VelvetWidgetCalendar.class, VelvetFaces.CALENDAR }, { "moment", VelvetWidgetMoment.class, VelvetFaces.MOMENT },
        { "date", VelvetWidgetDate.class, VelvetFaces.DATE },
    };

    private static Object[] named(PluginCall call) {
        String which = call.getString("which", "");
        for (Object[] n : NAMES) if (n[0].equals(which)) return n;
        return null;
    }

    /** 桌面上摆着哪几块，能不能在 App 里直接放 */
    @PluginMethod
    public void desk(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        JSObject on = new JSObject(), r = new JSObject();
        for (Object[] n : NAMES) {
            int[] ids = VelvetWidgetBase.idsOf(ctx, (Class<?>) n[1]);
            on.put((String) n[0], ids == null ? 0 : ids.length);
        }
        r.put("on", on);
        r.put("pin", Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && AppWidgetManager.getInstance(ctx).isRequestPinAppWidgetSupported());
        call.resolve(r);
    }

    /** 叫系统把这一块放到桌面：系统自己弹一张确认，放没放成看 desk。安卓 8 起才有；有的桌面不支持 */
    @PluginMethod
    public void pin(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        Object[] n = named(call);
        boolean asked = false;
        if (n != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
            asked = mgr.isRequestPinAppWidgetSupported() && mgr.requestPinAppWidget(new ComponentName(ctx, (Class<?>) n[1]), null, null);
        }
        JSObject r = new JSObject();
        r.put("asked", asked);
        call.resolve(r);
    }

    /** 照现在这份快照、现在的主题画一张，给设置里那一页看：桌面上放出来就是这个样子 */
    @PluginMethod
    public void look(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        Object[] n = named(call);
        if (n == null) { call.reject("which?"); return; }
        try {
            int which = (Integer) n[2];
            float w = Math.max(60, Math.min(420, call.getInt("w", 320))), h = Math.max(40, Math.min(420, call.getInt("h", 150)));
            VelvetFaces.Box box = new VelvetFaces.Box(which, w, h, Math.min(3, ctx.getResources().getDisplayMetrics().density), 22);
            box.clock = new SimpleDateFormat(DateFormat.is24HourFormat(ctx) ? "HH:mm" : "h:mm", Locale.US).format(new Date());
            Bitmap b = VelvetFaces.render(ctx, VelvetSnapshot.read(ctx), which, box);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            b.compress(Bitmap.CompressFormat.PNG, 100, out);
            b.recycle();
            JSObject r = new JSObject();
            r.put("src", "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            call.resolve(r);
        } catch (Throwable t) {
            call.reject("render failed");
        }
    }

    /** 小组件自己取天气的单子（第 48 批 b，见 VelvetSky）；plan 为空 = 不取了 */
    @PluginMethod
    public void sky(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        VelvetSky.setPlan(ctx, call.getString("plan"), call.getBoolean("again", false));
        notifyAllWidgets(ctx, null);
        call.resolve();
    }

    /** 自己取到的那一份，和上一次没取到是为什么 */
    @PluginMethod
    public void skyState(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        JSObject r = new JSObject();
        r.put("on", VelvetSky.on(ctx));
        r.put("own", VelvetSky.own(ctx));
        r.put("fail", VelvetSky.fail(ctx));
        call.resolve(r);
    }

    /** 通知全部规格重画（except = 自己已经画过的那一种）。组件没被添加到桌面时 ids 为空，循环自然空转。 */
    static void notifyAllWidgets(Context ctx, Class<?> except) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        for (Class<?> p : VelvetWidgetBase.PROVIDERS) {
            if (p == except) continue;
            int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, p));
            // 只发 ACTION_APPWIDGET_UPDATE 广播。notifyAppWidgetViewDataChanged
            // 是给 RemoteViewsService 撑的集合视图用的，这几块组件没有集合视图，
            // 调它只会在 logcat 里留一行没人看的警告。
            if (ids != null && ids.length > 0) {
                ctx.sendBroadcast(VelvetWidgetBase.updateIntent(ctx, p, ids));
            }
        }
    }
}
