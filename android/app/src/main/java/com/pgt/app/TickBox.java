package com.pgt.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * 在桌面「清单」上勾的、还没算进 App 的那几下（第 38 批 jj）。
 *
 * 点数、连续天数、一起进步打卡都只有网页那边会算，这里只管收着：勾了哪条、几点勾的。桌面上的数字由 VelvetSnapshot 把它们叠上去。
 * 网页打开后一下一下地算，算完一下回一声（settle）——中途被杀也不会丢、不会算两遍；
 * 等它推来一份已经数进去的新快照，这几下才真正删掉（clear），桌面上不会先掉回去再跳上来。
 */
final class TickBox {

    private static final String PREFS = "velvet_ticks", KEY = "box";
    /** 正常人攒不到：一周没开 App、天天勾满也就两三百下。攒到头就不收了，不顶掉前面的 */
    private static final int MAX = 500;
    /** 刚勾上就又点到「撤回」的：手快点了两下，不当真 */
    private static final long DOUBLE_MS = 500;

    static final class Tick {
        String id = "", todo = "", day = "";
        long at;
        /** 网页算过了，等新快照来了就删 */
        boolean ok;
    }

    private TickBox() { }

    private static SharedPreferences sp(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    /** 按勾的先后 */
    static synchronized List<Tick> all(Context c) {
        List<Tick> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(sp(c).getString(KEY, "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.optJSONObject(i);
                if (o == null) continue;
                Tick t = new Tick();
                t.id = o.optString("id"); t.todo = o.optString("todo"); t.day = o.optString("day"); t.at = o.optLong("at"); t.ok = o.optBoolean("ok");
                if (t.id.length() > 0 && t.todo.length() > 0) out.add(t);
            }
        } catch (JSONException ignored) { /* 当没有 */ }
        return out;
    }

    private static JSONObject json(Tick t) throws JSONException {
        JSONObject o = new JSONObject().put("id", t.id).put("todo", t.todo).put("day", t.day).put("at", t.at);
        return t.ok ? o.put("ok", true) : o;
    }

    private static boolean save(Context c, List<Tick> l) {
        JSONArray a = new JSONArray();
        try { for (Tick t : l) a.put(json(t)); } catch (JSONException e) { return false; }
        // commit 不是 apply：点完这一下进程随时可能被收走
        return sp(c).edit().putString(KEY, a.toString()).commit();
    }

    static synchronized boolean add(Context c, String todo, String day, long at) {
        List<Tick> l = all(c);
        if (l.size() >= MAX) return false;
        Tick t = new Tick();
        t.id = UUID.randomUUID().toString(); t.todo = todo; t.day = day; t.at = at;
        l.add(t);
        return save(c, l);
    }

    /** 撤回：还没算进 App 的才撤得掉 */
    static synchronized boolean undo(Context c, String id, long now) {
        List<Tick> l = all(c);
        for (int i = 0; i < l.size(); i++) {
            Tick t = l.get(i);
            if (!t.id.equals(id)) continue;
            if (t.ok || (now >= t.at && now - t.at < DOUBLE_MS)) return false;
            l.remove(i);
            return save(c, l);
        }
        return false;
    }

    /** 还没算进 App 的有几下 */
    static int waiting(Context c) {
        int n = 0;
        for (Tick t : all(c)) if (!t.ok) n++;
        return n;
    }

    /** 给网页的 */
    static JSONArray forWeb(Context c) {
        JSONArray a = new JSONArray();
        try { for (Tick t : all(c)) if (!t.ok) a.put(json(t)); } catch (JSONException ignored) { /* 给多少算多少 */ }
        return a;
    }

    static synchronized void settle(Context c, JSONArray ids) {
        Set<String> did = new HashSet<>();
        for (int i = 0; ids != null && i < ids.length(); i++) did.add(ids.optString(i));
        if (did.isEmpty()) return;
        List<Tick> l = all(c);
        for (Tick t : l) if (did.contains(t.id)) t.ok = true;
        save(c, l);
    }

    /** 新快照来了：网页算过的都在里面了 */
    static synchronized void clear(Context c) {
        List<Tick> l = all(c), left = new ArrayList<>();
        for (Tick t : l) if (!t.ok) left.add(t);
        if (left.size() < l.size()) save(c, left);
    }
}
