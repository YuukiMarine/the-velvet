package com.pgt.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * 逆境试炼在原生这一侧的账（第 38 批 x）——纯逻辑，不碰安卓的任何东西。
 *
 * 网页把「往后每一段几点结束、每种情形说什么」整张表推过来（utils/trialPlan 的 TrialPlan），这里照着表回答三件事：
 * 现在在哪一段、下一次该醒是几点、醒来该说什么。人在通知上按了暂停 / 继续 / 不歇了 / 歇一会儿，表跟着挪——
 * 那时候网页可能根本没在跑，所以挪法必须和网页那边（utils/trial 的 pauseRun / resumeRun / seriesFocusOf）算出来的一样。
 * 结算、写记录永远只在网页那边：这里只记「什么时候发生了什么」。
 */
final class TrialBook {

    static final class Seg {
        final String id;
        final boolean focus;
        /** 一共多长，不算停过的时间 */
        final long ms;
        long endsAt;
        final String title, text, doneTitle, doneText;

        private Seg(JSONObject o) {
            id = o.optString("id");
            focus = "focus".equals(o.optString("phase"));
            ms = o.optLong("ms");
            endsAt = o.optLong("endsAt");
            title = o.optString("title");
            text = o.optString("text");
            doneTitle = o.optString("doneTitle");
            doneText = o.optString("doneText");
        }

        private JSONObject json() throws JSONException {
            return new JSONObject().put("id", id).put("phase", focus ? "focus" : "rest").put("ms", ms).put("endsAt", endsAt)
                .put("title", title).put("text", text).put("doneTitle", doneTitle).put("doneText", doneText);
        }
    }

    /** 要说的一句 */
    static final class Line {
        final long at;
        final String title, text;
        /** 单独一场走满了：这句底下带一个「歇 5 分钟」 */
        final boolean offerRest;

        Line(long at, String title, String text, boolean offerRest) {
            this.at = at;
            this.title = title;
            this.text = text;
            this.offerRest = offerRest;
        }
    }

    final List<Seg> segs = new ArrayList<>();
    private final List<Line> extras = new ArrayList<>();
    final boolean countUp;
    final JSONObject pause, finish;
    /** 没有 = 不是严格 */
    final JSONObject strict;
    /** 走满以后能接的那段休息；没有 = 不给 */
    JSONObject rest;
    /** 停着：从哪一刻起。0 = 没停 */
    long pausedAt;
    /** 手动收工 / 停太久 / 离开太久：后面的都不作数了 */
    boolean over;

    private TrialBook(JSONObject o) {
        JSONArray a = o.optJSONArray("segments");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject s = a.optJSONObject(i);
            if (s != null) segs.add(new Seg(s));
        }
        JSONArray x = o.optJSONArray("extras");
        for (int i = 0; x != null && i < x.length(); i++) {
            JSONObject e = x.optJSONObject(i);
            if (e != null) extras.add(new Line(e.optLong("at"), e.optString("title"), e.optString("text"), false));
        }
        countUp = o.optBoolean("countUp");
        pause = orEmpty(o.optJSONObject("pause"));
        finish = orEmpty(o.optJSONObject("finish"));
        strict = o.optJSONObject("strict");
        rest = o.optJSONObject("rest");
        pausedAt = o.optLong("pausedAt");
        over = o.optBoolean("over");
    }

    private static JSONObject orEmpty(JSONObject o) { return o == null ? new JSONObject() : o; }

    /** 读不懂 / 一段都没有 = null（当没有在走的） */
    static TrialBook parse(JSONObject o) {
        if (o == null) return null;
        TrialBook b = new TrialBook(o);
        return b.segs.isEmpty() ? null : b;
    }

    static TrialBook parse(String json) {
        if (json == null || json.isEmpty()) return null;
        try { return parse(new JSONObject(json)); } catch (JSONException e) { return null; }
    }

    String json() {
        try {
            JSONArray a = new JSONArray();
            for (Seg s : segs) a.put(s.json());
            JSONArray x = new JSONArray();
            for (Line e : extras) x.put(new JSONObject().put("at", e.at).put("title", e.title).put("text", e.text));
            JSONObject o = new JSONObject().put("segments", a).put("extras", x).put("countUp", countUp)
                .put("pause", pause).put("finish", finish).put("pausedAt", pausedAt).put("over", over);
            if (strict != null) o.put("strict", strict);
            if (rest != null) o.put("rest", rest);
            return o.toString();
        } catch (JSONException e) {
            return "";
        }
    }

    // ── 现在什么样 ────────────────────────────────────────────────────────

    /** 现在在哪一段；停着 = 停下那一刻在的那一段。走完了 / 收工了 = null */
    Seg at(long now) {
        if (over) return null;
        long t = pausedAt > 0 ? pausedAt : now;
        for (Seg s : segs) if (t < s.endsAt) return s;
        return null;
    }

    Seg after(Seg s) {
        int i = segs.indexOf(s);
        return i >= 0 && i + 1 < segs.size() ? segs.get(i + 1) : null;
    }

    /** 这一段还没走完（正在走，或者排在后面） */
    boolean ahead(String id, long now) {
        if (over) return false;
        long t = pausedAt > 0 ? pausedAt : now;
        for (Seg s : segs) if (s.id.equals(id) && t < s.endsAt) return true;
        return false;
    }

    /** 这一段还剩多少毫秒 */
    long leftMs(Seg s, long now) {
        return Math.max(0, Math.min(s.ms, s.endsAt - (pausedAt > 0 ? pausedAt : now)));
    }

    /** 这一段已经走了多少毫秒（停着的不算） */
    long doneMs(Seg s, long now) { return s.ms - leftMs(s, now); }

    /** 下一次该醒是几点；没有了 = Long.MAX_VALUE */
    long nextAt(long now) {
        long best = Long.MAX_VALUE;
        if (over) return best;
        if (pausedAt > 0) {
            for (long t : new long[] { pausedAt + pause.optLong("warnMs"), pausedAt + pause.optLong("maxMs") }) if (t > now) best = Math.min(best, t);
            return best;
        }
        for (Seg s : segs) if (s.endsAt > now) best = Math.min(best, s.endsAt);
        for (Line e : extras) if (e.at > now) best = Math.min(best, e.at);
        return best;
    }

    /** from 之后、now 为止该说的话，按时间先后。停到头了顺带收掉 */
    List<Line> due(long from, long now) {
        List<Line> out = new ArrayList<>();
        if (over) return out;
        if (pausedAt > 0) {
            Seg s = at(now);
            if (s == null) return out;
            long warn = pausedAt + pause.optLong("warnMs"), end = pausedAt + pause.optLong("maxMs");
            if (now >= end) {
                over = true;
                boolean kept = doneMs(s, now) >= finish.optLong("minMs");
                out.add(new Line(end, pause.optString("endTitle"), kept ? fill(pause.optString("endText"), s, now) : finish.optString("textShort"), false));
            } else if (warn > from && now >= warn) {
                out.add(new Line(warn, pause.optString("warnTitle"), fill(pause.optString("warnText"), s, now), false));
            }
            return out;
        }
        for (int i = 0; i < segs.size(); i++) {
            Seg s = segs.get(i);
            if (s.endsAt > from && s.endsAt <= now) {
                out.add(new Line(s.endsAt, s.doneTitle, fill(s.doneText, s, now), rest != null && s.focus && i == segs.size() - 1));
            }
        }
        for (Line e : extras) if (e.at > from && e.at <= now) out.add(e);
        Collections.sort(out, new Comparator<Line>() {
            @Override
            public int compare(Line a, Line b) { return Long.compare(a.at, b.at); }
        });
        return out;
    }

    // ── 人在通知上按了什么 ───────────────────────────────────────────────

    /**
     * 按了一下（或者严格模式收工），id = 冲着哪一段按的，type 就是记给网页的那个名字。返回 false = 按晚了、段已经换了，不作数。
     * 网页推新表来的时候可能还不知道刚按的这几下，也靠它按原来的时刻补到新表上（VelvetTrial.plan）。
     */
    boolean apply(String type, String id, long at) {
        if ("rest".equals(type)) return takeRest(id, at);
        Seg s = at(at);
        if (s == null || !s.id.equals(id)) return false;
        switch (type) {
            case "pause": return pause(at);
            case "resume": return resume(at);
            case "skip": return skip(at);
            case "stop": return !s.focus && finish(at);
            case "finish":
            case "strict": return s.focus && finish(at);
            default: return false;
        }
    }

    /** 往后推（或往前拉）from 之后的每一段 */
    private void shift(long from, long by) {
        for (Seg s : segs) if (s.endsAt > from) s.endsAt += by;
        for (int i = 0; i < extras.size(); i++) {
            Line e = extras.get(i);
            if (e.at > from) extras.set(i, new Line(e.at + by, e.title, e.text, e.offerRest));
        }
    }

    /** 只有正在走的一场停得了；歇着的时候没有「暂停」 */
    boolean pause(long now) {
        Seg s = at(now);
        if (s == null || !s.focus || pausedAt > 0) return false;
        pausedAt = now;
        return true;
    }

    boolean resume(long now) {
        if (over || pausedAt <= 0 || now >= pausedAt + pause.optLong("maxMs")) return false;
        long from = pausedAt;
        pausedAt = 0;
        shift(from, Math.max(0, now - from));
        return true;
    }

    boolean finish(long now) {
        if (at(now) == null) return false;
        over = true;
        return true;
    }

    /** 不歇了：后面还有就马上开下一场，没有就到此为止 */
    boolean skip(long now) {
        Seg s = at(now);
        if (s == null || s.focus) return false;
        long end = s.endsAt;
        shift(end, now - end);
        s.endsAt = now;
        return true;
    }

    /** 单独一场走满了：接一段休息 */
    boolean takeRest(String after, long now) {
        if (over || rest == null || at(now) != null || !segs.get(segs.size() - 1).id.equals(after)) return false;
        try {
            Seg s = new Seg(new JSONObject(rest.toString()).put("phase", "rest").put("endsAt", now + rest.optLong("ms")));
            segs.clear();
            extras.clear();
            segs.add(s);
            rest = null;
            return true;
        } catch (JSONException e) {
            return false;
        }
    }

    // ── 说法 ──────────────────────────────────────────────────────────────

    /** 把空着的钟点和分钟数填上（网页那边 fillPlanText 是同一套） */
    String fill(String text, Seg s, long now) {
        Seg next = after(s);
        return text.replace("{end}", clock(s.endsAt)).replace("{next}", next == null ? "" : clock(next.endsAt))
            .replace("{done}", minutes(doneMs(s, now) / 60_000L));
    }

    static String clock(long ms) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(ms);
        return String.format(Locale.US, "%02d:%02d", c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE));
    }

    /** 「45 分钟」「1 小时 20 分」「2 小时」 */
    static String minutes(long min) {
        long h = min / 60, m = min % 60;
        if (h == 0) return m + " 分钟";
        return m == 0 ? h + " 小时" : h + " 小时 " + m + " 分";
    }
}
