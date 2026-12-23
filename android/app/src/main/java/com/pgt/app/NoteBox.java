package com.pgt.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Date;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

/**
 * 在通知栏里「记一句」写下、网页还没收走的那几句（第 38 批 ii）。
 *
 * 点数、技能加成、连续天数都只有网页那边会算，所以这里只负责收着：什么时候写的、写了什么。
 * 网页醒着就当场来取，没在跑就等下次打开；取走之后要回一声（drop）才删——中途被杀也不会丢，也不会记两遍。
 */
final class NoteBox {

    private static final String PREFS = "velvet_notes";
    private static final String KEY = "box";
    /** 一句最多多长 / 最多攒几句（攒到头，再写就顶掉最早的——正常人不会攒到） */
    static final int MAX_LEN = 200;
    private static final int MAX = 50;

    private NoteBox() { }

    private static SharedPreferences sp(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static synchronized JSONArray all(Context c) {
        try { return new JSONArray(sp(c).getString(KEY, "[]")); } catch (JSONException e) { return new JSONArray(); }
    }

    static int count(Context c) { return all(c).length(); }

    /** 那天写过没有（网页收走了的不算：它收的时候自己会重排提醒） */
    static boolean wroteOn(Context c, Date day) {
        String key = VelvetSnapshot.localDateKey(day);
        JSONArray a = all(c);
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o != null && key.equals(VelvetSnapshot.localDateKey(new Date(o.optLong("at"))))) return true;
        }
        return false;
    }

    /** 空话不收。收下了返回 true */
    static synchronized boolean add(Context c, CharSequence raw, long at) {
        String text = raw == null ? "" : raw.toString().replaceAll("\\s+", " ").trim();
        if (text.isEmpty()) return false;
        if (text.length() > MAX_LEN) {
            int end = MAX_LEN;
            if (Character.isHighSurrogate(text.charAt(end - 1))) end--; // 别把表情劈成两半
            text = text.substring(0, end);
        }
        JSONArray old = all(c), next = new JSONArray();
        try {
            for (int i = Math.max(0, old.length() - MAX + 1); i < old.length(); i++) next.put(old.get(i));
            next.put(new JSONObject().put("id", UUID.randomUUID().toString()).put("text", text).put("at", at));
        } catch (JSONException e) {
            return false;
        }
        // commit 不是 apply：写完这句进程随时可能被收走
        return sp(c).edit().putString(KEY, next.toString()).commit();
    }

    static synchronized void drop(Context c, JSONArray ids) {
        if (ids == null || ids.length() == 0) return;
        Set<String> gone = new HashSet<>();
        for (int i = 0; i < ids.length(); i++) gone.add(ids.optString(i));
        JSONArray old = all(c), next = new JSONArray();
        for (int i = 0; i < old.length(); i++) {
            JSONObject o = old.optJSONObject(i);
            if (o != null && !gone.contains(o.optString("id"))) next.put(o);
        }
        sp(c).edit().putString(KEY, next.toString()).commit();
    }
}
