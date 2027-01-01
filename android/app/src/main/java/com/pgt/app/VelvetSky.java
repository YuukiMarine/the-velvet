package com.pgt.app;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;

/**
 * 小组件自己取天气（第 48 批 b）：设置 → 桌面小组件里开了「每小时取一次天气」才有。
 *
 * 去哪取、代码认成什么图标，都由 App 写成一张单子带过来（utils/weather.ts 的 widgetSkyPlan）：地址、
 * 代码 → 图标、代码 → 说法。这里只照单子发一次请求、认三种返回（和风新接口、和风 v7、Open-Meteo），不另抄一份表。
 * 单子里有用户自己的 KEY 和城市的经纬度，只存在本机；关掉开关就删。
 *
 * 【出错就停手】和风会把持续的错误请求当攻击、可能冻结账号：配置类的错（4xx，限流除外）记下来，
 * 直到 App 送来一张新单子都不再发；限流和服务端的错，等的时间一次比一次长，最长一天。
 */
final class VelvetSky {

    private VelvetSky() { }

    private static final String PLAN = "sky_plan", OWN = "sky_own", FAIL = "sky_fail";
    private static final int JOB = 42044, ONCE = 42045;
    private static final long HOUR = 3600000L;
    /** App 刚取过的不重复取 */
    private static final long FRESH = 20 * 60000L;

    private static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences(VelvetWidgetPlugin.PREFS, Context.MODE_PRIVATE); }

    private static JSONObject load(Context ctx, String key) {
        try {
            String s = prefs(ctx).getString(key, null);
            return s == null ? null : new JSONObject(s);
        } catch (Throwable t) { return null; }
    }

    /** App 送来单子；null = 不取了。每次打开 App 都会送一遍：和手上这张一样就什么都不动，again = 「再试一次」才把以前的错勾销 */
    static void setPlan(Context ctx, String json, boolean again) {
        if (json != null && !again && json.equals(prefs(ctx).getString(PLAN, null))) { arm(ctx); return; }
        SharedPreferences.Editor e = prefs(ctx).edit().remove(FAIL);
        if (json == null) e.remove(PLAN).remove(OWN); else e.putString(PLAN, json);
        e.apply();
        arm(ctx);
    }

    static boolean on(Context ctx) { return prefs(ctx).contains(PLAN); }

    /** 自己取到的那一份：{icon, text, temp, at}；没有就是 null */
    static JSONObject own(Context ctx) { return on(ctx) ? load(ctx, OWN) : null; }

    static JSONObject fail(Context ctx) { return load(ctx, FAIL); }

    /** 摆着要画天气的组件、单子也在、没有被错误叫停：排上每小时一次；不然撤掉 */
    static void arm(Context ctx) {
        try {
            JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            JSONObject f = fail(ctx);
            boolean want = on(ctx) && shown(ctx) && (f == null || !f.optBoolean("stop"));
            boolean has = false;
            for (JobInfo j : js.getAllPendingJobs()) has |= j.getId() == JOB;
            if (!want) { if (has) js.cancel(JOB); js.cancel(ONCE); return; }
            if (has) return;
            ComponentName me = new ComponentName(ctx, VelvetSkyJob.class);
            js.schedule(new JobInfo.Builder(JOB, me).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(HOUR).setPersisted(true).build());
            // 周期任务的第一次可能要等上一整个小时：先单独来一次
            js.schedule(new JobInfo.Builder(ONCE, me).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(500).setOverrideDeadline(15000).build());
        } catch (Throwable ignored) { /* 排不上（极少数 ROM）：天气退回「打开 App 才取」 */ }
    }

    static boolean shown(Context ctx) { return VelvetWidgetBase.placed(ctx, VelvetWidgetMoment.class) || VelvetWidgetBase.placed(ctx, VelvetWidgetDate.class); }

    /** 取一次。会阻塞（网络），别在主线程调。取到了就叫两块组件重画 */
    static void fetch(Context ctx) {
        JSONObject plan = load(ctx, PLAN), f = fail(ctx);
        long now = System.currentTimeMillis();
        if (plan == null || (f != null && (f.optBoolean("stop") || now < f.optLong("next")))) return;
        if (now - VelvetSnapshot.read(ctx).skyAt < FRESH) return;
        int status = 0;
        String title = "", type = "";
        try {
            String[] r = null;
            for (int i = 0; i < plan.getJSONArray("urls").length(); i++) {
                r = get(plan.getJSONArray("urls").getString(i));
                // 新接口在这台 Host 上不在，才退到后面那个旧的
                if (!"404".equals(r[0])) break;
            }
            if (r == null) return;
            status = Integer.parseInt(r[0]);
            JSONObject o = new JSONObject(r[1].length() > 0 ? r[1] : "{}");
            JSONObject err = o.optJSONObject("error");
            if (err != null) { title = err.optString("title"); type = err.optString("type"); }
            // v7 把错误码写在 200 的返回里
            String code = o.optString("code", "200");
            if (status == 200 && !"200".equals(code)) { try { status = Integer.parseInt(code); } catch (NumberFormatException e) { status = 500; } }
            if (status == 200) {
                JSONObject sky = parse(plan, o, now);
                if (sky != null && on(ctx)) {
                    prefs(ctx).edit().putString(OWN, sky.toString()).remove(FAIL).apply();
                    VelvetWidgetPlugin.notifyAllWidgets(ctx, null);
                    return;
                }
                status = 500;
            }
        } catch (Throwable t) { status = 0; }
        try {
            int n = Math.min(5, (f == null ? 0 : f.optInt("n")) + 1);
            boolean stop = status >= 400 && status < 500 && status != 429 && status != 408;
            // 断网的下个小时照常再试；限流、服务端出错的越等越久
            long wait = status == 0 ? 0 : Math.min(24 * HOUR, HOUR << (n - 1));
            prefs(ctx).edit().putString(FAIL, new JSONObject().put("at", now).put("status", status).put("title", title).put("type", type).put("n", n).put("stop", stop).put("next", now + wait - 5 * 60000L).toString()).apply();
            if (stop) arm(ctx);
        } catch (Throwable ignored) { }
    }

    /** 三种返回都认；认不出返回 null */
    static JSONObject parse(JSONObject plan, JSONObject o, long now) throws org.json.JSONException {
        String code, text = "";
        double temp;
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        int h = c.get(Calendar.HOUR_OF_DAY);
        boolean night = h < 6 || h >= 18;
        JSONObject v1 = o.optJSONObject("condition"), v7 = o.optJSONObject("now"), om = o.optJSONObject("current");
        if (v1 != null) {
            code = v1.optString("code");
            text = v1.optString("text");
            JSONObject t = o.optJSONObject("temperature");
            temp = t == null ? Double.NaN : t.optDouble("value");
        } else if (v7 != null) {
            code = v7.optString("icon");
            text = v7.optString("text");
            temp = v7.optDouble("temp");
        } else if (om != null) {
            code = String.valueOf(om.optInt("weather_code", -1));
            temp = om.optDouble("temperature_2m");
            night = om.optInt("is_day", 1) != 1;
            JSONObject words = plan.optJSONObject("words");
            text = words == null ? "" : words.optString(code);
        } else return null;
        if (Double.isNaN(temp)) return null;
        // 「白天的|夜里的」，只写一个的就是不分
        String[] icon = plan.getJSONObject("icons").optString(code, "unknown").split("\\|");
        return new JSONObject().put("icon", icon[night && icon.length > 1 ? 1 : 0]).put("text", text).put("temp", Math.round(temp)).put("at", now);
    }

    /** { 状态码, 正文 }。连不上会抛 */
    private static String[] get(String url) throws java.io.IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(12000);
            c.setReadTimeout(12000);
            c.setRequestProperty("Accept", "application/json");
            int status = c.getResponseCode();
            InputStream in = status < 400 ? c.getInputStream() : c.getErrorStream();
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            // 一份实时天气不到 2 KB，超过 64 KB 的肯定不是它
            if (in != null) for (int n; (n = in.read(buf)) > 0 && b.size() < 65536; ) b.write(buf, 0, n);
            return new String[] { String.valueOf(status), new String(b.toByteArray(), StandardCharsets.UTF_8) };
        } finally { c.disconnect(); }
    }
}
