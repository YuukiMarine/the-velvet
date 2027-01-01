package com.pgt.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 快照的原生侧读法（PRD_V2.6 §8；v2.7.0.6 第 5 轮升到 v2）。
 *
 * 全部字段都当作"可能缺失"来读——快照是跨进程、跨版本的数据：
 * 用户可能刚升级 App 但组件进程还拿着旧结构，也可能装了组件却从没打开过 App。
 * 任何一个字段解析失败都不该让整块组件变成"加载失败"，缺什么画什么。
 *
 * v2：快照里带一份「明日预演」next。read() 按现在的本地日期在今天 / 明天之间挑；
 * 两份都过期就把最后一份留着，只换成真实日期、塔罗复位、连续天数标「待续」。
 * （安卓没有时间线：零点由 VelvetWidgetClock 的闹钟催一次重画，重画时在这里挑。）
 *
 * 第 38 批 jj：清单能在桌面上勾了。再往后几天的清单也写在快照里（ahead），几天没开 App 也是那天该做的事；
 * 勾了、还没算进 App 的（TickBox）在 read() 里叠上去——所有小组件和常驻通知都从这里读，看到的数是同一个。
 */
class VelvetSnapshot {

    /** 组件这一版认得的快照结构 */
    static final int VERSION = 2;
    /** 在桌面上刚勾的，在原地停这么久再沉下去：这几秒里能撤回（第 38 批 jj） */
    static final long LINGER_MS = 6000;

    /** 「清单」组件的一行未完成任务（V2.7） */
    static final class AgendaItem {
        String id = "";      // 任务编号（第 38 批 jj）：旧快照没有，就不能在桌面上勾
        String title = "";
        boolean important;   // App 内「⭐ 重要」旗标——组件侧画琥珀高亮
        int count;           // 计次任务的当前值 / 目标值（单次任务恒 0/1，组件不画）
        int target = 1;
        Integer daysLeft;    // 截止日（v2）：距截止几天（0=今天截止，负=已逾期）；null = 没设截止日
        boolean once;        // 做完就收走的（不重复）
        boolean longTerm;    // 长期任务：count 是所有天加起来的
        boolean auto;        // 数步数的：走够了自己会勾上（第 38 批 kk）
        String with = "";    // 一起进步：和谁、Ta 做完没有
        boolean nudged;      // Ta 今天催过
        /** 刚在桌面上勾完的：划掉，停几秒 */
        boolean ticked;
        /** 计次的刚加了一次、还没满 */
        boolean bumped;
        /** 今天在桌面上最近一次勾它：编号（撤回用）和时刻；没勾过 = null */
        String tick;
        long tickAt;
    }

    /** 最紧迫的一件 BIG DEAL（未收官里截止日最近的） */
    static final class AgendaDeal {
        String title = "";
        int done;            // 步骤进度
        int total;
        Integer daysLeft;    // 距截止几天（0=今天截止，负=已过期）；null = 没设截止日
        Integer timeUsed;    // 倒计时进度 0-100：立项→截止已流逝比例；null = 没设截止日
    }

    /** 名片状态（v2）：预设 emoji + 两三个字，24 小时后过期 */
    static final class Status {
        String emoji = "";
        String label = "";
        long until;          // 到期时刻 ms
    }

    /** 一起进步（v2）：今天最该提醒的那份约定 */
    static final class Pact {
        String partner = "";
        String title = "";
        /** nudged / partnerDone / mineDone / both / none */
        String state = "none";

        String line() {
            switch (state) {
                case "nudged": return partner + " 催你了";
                case "partnerDone": return partner + " 已完成";
                case "mineDone": return "等 " + partner;
                case "both": return "今天已同步";
                default: return "与 " + partner + " 一起";
            }
        }
    }

    boolean present;      // 有没有读到快照本体（没有 = 引导用户先打开一次 App）
    boolean trial = true; // 「逆境试炼」在设置里开着没有：关了的话，常驻通知上不放「开始试炼」
    int version = 1;
    long at;
    /** 这份读数对应的本地日期（YYYY-MM-DD） */
    String dateKey = "";
    /** 两份都过期：内容是最后一份的，日期块已换成真实日期 */
    boolean stale;
    String day = "--";
    String monthEn = "";
    String weekdayEn = "";

    String tarotId;       // 牌面图文件名（assets/public/tarot/<tarotSet>/<id>.webp），大牌小牌都有
    String tarotName;     // null = 今天还没抽
    String tarotRoman = "";
    boolean tarotReversed;

    int todosDone;
    int todosTotal;

    String moonName = "";
    double moonIllum;
    double moonPhase;

    int[] heat = new int[0];

    String cardTitle;     // null = 没有在途宣告卡
    int cardPercent;
    Integer cardDaysLeft; // 距宣告卡目标日几天（0=今天，负=已过）；null = 卡没设目标日
    /** 卡的类型（v2）：deadline = 纯倒计时（直接读「剩 N 天」）；todos / both 按完成度 */
    String cardMode = "both";

    /** 当前连续天数（与首页同口径） */
    int streak;
    /** 连续天数「待续」：明日预演 / 两份都过期时——今天还没记录，链是否续上要看今天 */
    boolean streakPending;
    /** 五项属性等级 + 该档满级；**刻意不带属性名**（用户自定义、可能私密，而组件摊在桌面上） */
    int[] levels = new int[0];
    int maxLevel = 5;
    /** 今日运势档（大吉/中吉/小吉/凶）与它的强调色；null = 今天还没抽 */
    String fortuneLabel;
    int fortuneAccent = Color.parseColor("#D4AF37");
    /**
     * 「清单」组件（V2.7）：未完成任务明细 + BIG DEAL。
     * agendaLeft = 未完成总数（可能多于 agendaItems 长度，抬头写「还剩 N 件」用；刚勾完还停在原地的不算）。
     */
    AgendaItem[] agendaItems = new AgendaItem[0];
    int agendaLeft;
    /** 到点提醒说的「还有 N 件」：数步数的不算，走够了自己会勾上，催错了更烦人（第 38 批 kk） */
    int remindLeft;
    /** 今天做完的名字，刚做完的在前：纸上还有空行时排在没做完的下面（第 38 批 jj） */
    String[] agendaDone = new String[0];
    AgendaDeal agendaDeal;
    /** 快照里没有这一天的清单（装上后还没打开过 App，或者一周没开了）：请人打开一次，不能画成「今天没有安排」 */
    boolean agendaKnown;
    /** 清单正好是这一天的（不是拿更早的顶着） */
    boolean listed;
    /** 有刚勾的还停在原地：到这一刻要再画一次；0 = 没有 */
    long sinkAt;
    /** 今天在桌面上勾完了几件 */
    int tickedDone;
    /** 在桌面上勾完的是哪几条：今天勾的，还有前几天勾完、今天不该再出现的 */
    final Set<String> tickedOff = new HashSet<>();
    /**
     * 「月历」组件（第 38 批 g）：这份读数所在自然月的按日数字，下标 0 = 1 号。
     * monthRec = 当天记录条数；monthDue = 当天截止的任务数。只有数字，不带任何标题。
     * monthYm = 这些数字属于哪个月（YYYY-MM）：两份读数都过期时日期会被换成真实日期，
     * 月份对不上就不能再拿来标格子（见 monthMarks）。
     */
    String monthYm = "";
    int[] monthRec = new int[0];
    int[] monthDue = new int[0];
    /** 那天拿的点数占这个月最高那天的百分之几；哪几天有要紧的记录（几号）。旧快照没有这两样（第 47 批 e） */
    int[] monthShare = new int[0], monthStar = new int[0];
    /** 快照里有没有 month 字段（升级后还没打开过 App 的旧快照没有：月历只画日期，不标记录与截止） */
    boolean monthKnown;
    Status status;
    Pact pact;
    /** 夜间模式：组件读不到 CSS，只能跟着快照走（红频道 App 侧恒为 false） */
    boolean dark;

    /** 天气（第 47 批 e）：App 上一次取到的。首页那块点成「月相」的、没配天气的是 null；skyAt = 什么时候取的 */
    String skyIcon, skyText = "";
    int skyTemp;
    long skyAt;
    /** 放多久算旧：要写明是几点的 */
    long skyStale = 3600000L;
    /** 影时间：周几（0 = 周日）、几点到几点。空 = 没开 */
    int[] shadowDays = new int[0];
    int shadowFrom = 20, shadowTo = 7;

    String channel = "neutral";
    int accent = Color.parseColor("#6366f1");
    /** App 现在用的皮肤（第 38 批 hh）：blue / pink / yellow / red / custom；旧快照没有这个字段 */
    private String skin = "";
    /** 牌面用哪一套图（第 38 批 hh）：p3 / p4 / p5 */
    private String tarotSet = "";

    /** 一份天气；比手上这份旧的不要 */
    private void sky(JSONObject v) {
        if (v == null || v.optString("icon", "").length() == 0 || v.optLong("at", 0) <= skyAt) return;
        skyIcon = v.optString("icon");
        skyText = v.optString("text", "");
        skyTemp = v.optInt("temp", 0);
        skyAt = v.optLong("at", 0);
    }

    /** 皮肤：旧快照只写了频道，粉色混在 p3 里认不出来，先按蓝的画，打开一次 App 就对了 */
    String skin() {
        if (!present) return "blue"; // 从没打开过：App 的默认皮肤就是蓝
        if (skin.length() > 0) return skin;
        return "p4".equals(channel) ? "yellow" : "p5".equals(channel) ? "red" : "p3".equals(channel) ? "blue" : "custom";
    }

    /** 牌面图在 assets/public/tarot/ 下的哪个文件夹 */
    String tarotSet() {
        if ("p3".equals(tarotSet) || "p4".equals(tarotSet) || "p5".equals(tarotSet)) return tarotSet;
        return "p4".equals(channel) || "p5".equals(channel) ? channel : "p3";
    }

    // ── 日期工具（与 Web 端 toLocalDateKey 同口径：本地日历日） ──

    static String localDateKey(Date d) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(d);
    }

    private static String enPart(Date d, String fmt) {
        return new SimpleDateFormat(fmt, Locale.US).format(d).toUpperCase(Locale.US);
    }

    /** 月历的按日数字还对得上这一帧的月份吗（旧快照没有 / 跨月之后的过期快照对不上） */
    boolean monthMarks() {
        return monthKnown && monthYm.length() == 7 && dateKey.startsWith(monthYm);
    }

    /** 这份读数的 [年, 月(1-12), 日]；dateKey 读不出来就用当下的日期 */
    int[] ymd() {
        try {
            if (dateKey.length() >= 10) {
                return new int[] {
                    Integer.parseInt(dateKey.substring(0, 4)),
                    Integer.parseInt(dateKey.substring(5, 7)),
                    Integer.parseInt(dateKey.substring(8, 10)),
                };
            }
        } catch (NumberFormatException ignored) { /* 落到下面 */ }
        Calendar c = Calendar.getInstance();
        return new int[] { c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH) };
    }

    /** 任务数是 0 的时候说什么 */
    String nothing() { return agendaKnown || !present ? "今天没有安排" : "打开一次 App"; }

    /** 连续天数的数字（待续时给「待续」） */
    String streakText() { return streakPending ? "待续" : String.valueOf(streak); }

    /** 截止日标签：null = 没截止日。compact=true 省掉空格（4×1） */
    static String deadlineTag(Integer d, boolean compact) {
        if (d == null) return null;
        if (d < 0) return "已逾期";
        if (d == 0) return "今天截止";
        return compact ? "剩" + d + "天" : "剩 " + d + " 天";
    }

    static VelvetSnapshot read(Context ctx) {
        return read(ctx, new Date(VelvetTrial.now()));
    }

    /** 按 `now` 那一刻的本地日期挑今天 / 明天那份；两份都过期就留最后一份、换真实日期 */
    static VelvetSnapshot read(Context ctx, Date now) {
        VelvetSnapshot chosen = new VelvetSnapshot();
        try {
            SharedPreferences sp = ctx.getSharedPreferences(
                VelvetWidgetPlugin.PREFS, Context.MODE_PRIVATE);
            String json = sp.getString(VelvetWidgetPlugin.KEY_SNAPSHOT, null);
            if (json == null || json.length() == 0) return chosen;

            JSONObject o = new JSONObject(json);
            String key = localDateKey(now);

            VelvetSnapshot today = new VelvetSnapshot();
            parseDay(o, today);
            VelvetSnapshot next = null;
            JSONObject n = o.optJSONObject("next");
            if (n != null) {
                next = new VelvetSnapshot();
                parseDay(n, next);
            }

            if (key.equals(today.dateKey)) {
                chosen = today;
                chosen.listed = true;
            } else if (next != null && key.equals(next.dateKey)) {
                // 零点过了：换成预演那份（明天还没抽塔罗、任务进度从零起；连续天数要看今天记不记）
                chosen = next;
                chosen.listed = true;
                chosen.streakPending = true;
            } else {
                // 两份都过期：内容留着，日期换成真的，塔罗复位，连续天数「待续」
                chosen = next != null ? next : today;
                chosen.stale = true;
                chosen.dateKey = key;
                Calendar c = Calendar.getInstance();
                c.setTime(now);
                chosen.day = String.format(Locale.US, "%02d", c.get(Calendar.DAY_OF_MONTH));
                chosen.monthEn = enPart(now, "MMM");
                chosen.weekdayEn = enPart(now, "EEE");
                chosen.tarotId = null;
                chosen.tarotName = null;
                chosen.tarotRoman = "";
                chosen.tarotReversed = false;
                chosen.fortuneLabel = null;
                chosen.streakPending = true;
                // 清单另有往后几天的；都用完了（一周没开过 App）就空着，别拿旧的顶。老版本写的快照没有这一项，照旧顶着
                JSONArray ahead = o.optJSONArray("ahead");
                if (ahead != null) {
                    chosen.noList();
                    for (int i = 0; i < ahead.length(); i++) {
                        JSONObject d = ahead.optJSONObject(i);
                        if (d == null || !key.equals(d.optString("dateKey"))) continue;
                        parseList(d, chosen);
                        chosen.listed = true;
                    }
                }
            }
            if (chosen.listed) chosen.lay(o, TickBox.all(ctx), now.getTime());

            // 整份共用的字段
            chosen.present = true;
            chosen.version = o.optInt("v", 1);
            chosen.at = o.optLong("at", 0L);
            chosen.maxLevel = Math.max(1, o.optInt("maxLevel", 5));
            JSONArray lv = o.optJSONArray("levels");
            if (lv != null) {
                chosen.levels = new int[lv.length()];
                for (int i = 0; i < lv.length(); i++) chosen.levels[i] = lv.optInt(i, 0);
            }
            chosen.trial = o.optBoolean("trial", true);
            chosen.dark = o.optBoolean("dark", false);
            chosen.sky(o.optJSONObject("sky"));
            // 组件自己取的（第 48 批 b）：两份里挑新的那份
            if (VelvetSky.on(ctx)) {
                chosen.skyStale = 2 * 3600000L;
                chosen.sky(VelvetSky.own(ctx));
            }
            JSONObject sh = o.optJSONObject("shadow");
            if (sh != null) {
                chosen.shadowDays = ints(sh.optJSONArray("days"));
                chosen.shadowFrom = sh.optInt("from", 20);
                chosen.shadowTo = sh.optInt("to", 7);
            }
            chosen.channel = o.optString("channel", "neutral");
            chosen.skin = o.optString("skin", "");
            chosen.tarotSet = o.optString("tarotSet", "");
            try {
                chosen.accent = Color.parseColor(o.optString("accent", "#6366f1"));
            } catch (IllegalArgumentException ignored) {
                // 颜色串脏了就用缺省，不因为一个颜色让整块组件空白
            }
            JSONObject st = o.optJSONObject("status");
            if (st != null) {
                Status v = new Status();
                v.emoji = st.optString("emoji", "");
                v.label = st.optString("label", "");
                v.until = st.optLong("until", 0L);
                // 到期就不挂了（VelvetWidgetClock 在到期那一刻催一次重画）
                if (v.label.length() > 0 && v.until > now.getTime()) chosen.status = v;
            }
            // 一起进步的状态是「今天」的：明日预演 / 过期时说不准，不挂
            JSONObject pj = o.optJSONObject("pact");
            if (pj != null && !chosen.stale && key.equals(today.dateKey)) {
                Pact v = new Pact();
                v.partner = pj.optString("partner", "");
                v.title = pj.optString("title", "");
                v.state = pj.optString("state", "none");
                if (v.partner.length() > 0) chosen.pact = v;
            }
        } catch (Exception ignored) {
            // 解析失败按"没有快照"处理，组件会显示引导文案
            chosen = new VelvetSnapshot();
            chosen.present = false;
        }
        return chosen;
    }

    // ── 桌面上勾的（第 38 批 jj） ─────────────────────────────────────

    private void noList() {
        todosDone = todosTotal = agendaLeft = remindLeft = 0;
        agendaItems = new AgendaItem[0];
        agendaDone = new String[0];
        agendaDeal = null;
        agendaKnown = false;
    }

    /** 快照里那一天、那条任务做了几次（那天的清单里没有它就是 0） */
    private static int countOn(JSONObject root, String day, String todo) {
        List<JSONObject> days = new ArrayList<>(Arrays.asList(root, root.optJSONObject("next")));
        JSONArray ahead = root.optJSONArray("ahead");
        for (int i = 0; ahead != null && i < ahead.length(); i++) days.add(ahead.optJSONObject(i));
        for (JSONObject d : days) {
            JSONObject ag = d == null || !day.equals(d.optString("dateKey")) ? null : d.optJSONObject("agenda");
            JSONArray items = ag == null ? null : ag.optJSONArray("items");
            for (int i = 0; items != null && i < items.length(); i++) {
                JSONObject it = items.optJSONObject(i);
                if (it != null && todo.equals(it.optString("id"))) return it.optInt("count", 0);
            }
        }
        return 0;
    }

    private AgendaItem item(String id) {
        for (AgendaItem it : agendaItems) if (id.length() > 0 && it.id.equals(id)) return it;
        return null;
    }

    /** 这条现在能不能再勾一下 */
    boolean canTick(String todo) {
        AgendaItem it = listed ? item(todo) : null;
        return it != null && it.count < it.target;
    }

    /** 在桌面上勾完了一条：少一件 */
    private void drop(AgendaItem it) {
        agendaLeft--;
        if (!it.auto) remindLeft--;
        tickedOff.add(it.id);
    }

    /**
     * 把勾了、还没算进 App 的叠上来。已经数进这份快照的（root.ticked）跳过。
     * 今天勾的：加一次，满了就是做完；刚勾的在原地停几秒，之后沉到「做完的」里。
     * 前几天勾的：每天重来的不相干；做完就收走的、长期任务做满了的，今天不该再出现。
     */
    private void lay(JSONObject root, List<TickBox.Tick> ticks, long now) {
        if (ticks.isEmpty() || !agendaKnown) return;
        Set<String> counted = new HashSet<>();
        JSONArray in = root.optJSONArray("ticked");
        for (int i = 0; in != null && i < in.length(); i++) counted.add(in.optString(i));

        List<AgendaItem> open = new ArrayList<>(Arrays.asList(agendaItems)), sunk = new ArrayList<>();
        Map<String, Integer> onDay = new HashMap<>();
        for (TickBox.Tick t : ticks) {
            AgendaItem it = item(t.todo);
            int when = t.day.compareTo(dateKey);
            if (it == null || when > 0 || counted.contains(t.id)) continue;
            if (when == 0) {
                if (it.count >= it.target) continue; // 满了的（另一台设备上也做了）：多出来的那下不算
                it.count++;
                it.tick = t.id;
                it.tickAt = t.at;
                continue;
            }
            int had;
            if (it.longTerm) had = ++it.count;
            else if (it.once) {
                String k = t.day + t.todo;
                had = (onDay.containsKey(k) ? onDay.get(k) : countOn(root, t.day, t.todo)) + 1;
                onDay.put(k, had);
            } else continue;
            if (had >= it.target && open.remove(it)) { todosTotal--; drop(it); }
        }

        List<AgendaItem> stay = new ArrayList<>();
        for (AgendaItem it : open) {
            boolean full = it.tick != null && it.count >= it.target;
            if (full) { tickedDone++; todosDone++; drop(it); }
            if (it.tick != null && now >= it.tickAt && now - it.tickAt < LINGER_MS) {
                long at = it.tickAt + LINGER_MS;
                sinkAt = sinkAt == 0 ? at : Math.min(sinkAt, at);
                it.ticked = full;
                it.bumped = !full;
            } else if (full) { sunk.add(it); continue; }
            stay.add(it);
        }
        agendaItems = stay.toArray(new AgendaItem[0]);
        agendaLeft = Math.max(0, agendaLeft);
        remindLeft = Math.max(0, remindLeft);
        if (!sunk.isEmpty()) {
            Collections.sort(sunk, (a, b) -> Long.compare(b.tickAt, a.tickAt));
            List<String> names = new ArrayList<>();
            for (AgendaItem it : sunk) names.add(it.title);
            names.addAll(Arrays.asList(agendaDone));
            agendaDone = names.toArray(new String[0]);
        }
        if (stale) return; // 隔了好几天的：中间断没断说不准，照旧写「待续」
        // 勾完一件就是那天记了一笔：连续天数、热力条、月历都跟着走，和打开 App 之后的数一样
        if (streakPending) { // 过了零点、还没开过 App：昨天那些也没数进来
            int n = doneOn(root, ticks, counted);
            if (n > 0 && lastOf(root.optJSONArray("heat")) == 0) streak = root.optInt("streak", 0) + 1;
            lit(1, n);
        }
        if (tickedDone > 0) {
            if (heat.length == 0 || heat[heat.length - 1] == 0) streak++;
            streakPending = false;
            lit(0, tickedDone);
        }
    }

    /** 那一天光靠桌面上勾的，做完了几件 */
    private static int doneOn(JSONObject d, List<TickBox.Tick> ticks, Set<String> counted) {
        JSONObject ag = d.optJSONObject("agenda");
        JSONArray items = ag == null ? null : ag.optJSONArray("items");
        String day = d.optString("dateKey");
        int done = 0;
        for (int i = 0; items != null && i < items.length(); i++) {
            JSONObject it = items.optJSONObject(i);
            if (it == null) continue;
            int more = 0;
            for (TickBox.Tick t : ticks) if (t.day.equals(day) && t.todo.equals(it.optString("id")) && !counted.contains(t.id)) more++;
            if (more > 0 && it.optInt("count", 0) + more >= it.optInt("target", 1)) done++;
        }
        return done;
    }

    private static int lastOf(JSONArray a) { return a == null || a.length() == 0 ? 0 : a.optInt(a.length() - 1, 0); }

    /** 往前第 back 天多记了 n 条 */
    private void lit(int back, int n) {
        if (heat.length > back) heat[heat.length - 1 - back] += n;
        int at = ymd()[2] - 1 - back;
        if (monthMarks() && at >= 0 && at < monthRec.length) monthRec[at] += n;
    }

    /** 一天的读数（今天与 next 同一形状） */
    private static void parseDay(JSONObject o, VelvetSnapshot s) {
        s.dateKey = o.optString("dateKey", "");
        s.day = o.optString("day", "--");
        s.monthEn = o.optString("monthEn", "");
        s.weekdayEn = o.optString("weekdayEn", "");

        JSONObject t = o.optJSONObject("tarot");
        if (t != null) {
            s.tarotId = t.optString("id", null);
            s.tarotName = t.optString("name", null);
            s.tarotRoman = t.optString("roman", "");
            s.tarotReversed = t.optBoolean("reversed", false);
        }

        JSONObject m = o.optJSONObject("moon");
        if (m != null) {
            s.moonName = m.optString("name", "");
            s.moonIllum = m.optDouble("illum", 0);
            s.moonPhase = m.optDouble("phase", 0);
        }

        JSONArray h = o.optJSONArray("heat");
        if (h != null) {
            s.heat = new int[h.length()];
            for (int i = 0; i < h.length(); i++) s.heat[i] = h.optInt(i, 0);
        }

        parseList(o, s);

        s.streak = o.optInt("streak", 0);
        JSONObject f = o.optJSONObject("fortune");
        if (f != null) {
            s.fortuneLabel = f.optString("label", null);
            try {
                s.fortuneAccent = Color.parseColor(f.optString("accent", "#D4AF37"));
            } catch (IllegalArgumentException ignored) { /* 颜色串脏了用缺省 */ }
        }

        JSONObject mo = o.optJSONObject("month");
        if (mo != null) {
            s.monthKnown = true;
            s.monthYm = mo.optString("ym", "");
            s.monthRec = ints(mo.optJSONArray("rec"));
            s.monthDue = ints(mo.optJSONArray("due"));
            s.monthShare = ints(mo.optJSONArray("share"));
            s.monthStar = ints(mo.optJSONArray("star"));
        }
    }

    /** 一天的清单、分数和宣告卡（往后几天的只有这几样） */
    private static void parseList(JSONObject o, VelvetSnapshot s) {
        JSONObject td = o.optJSONObject("todos");
        if (td != null) {
            s.todosDone = td.optInt("done", 0);
            s.todosTotal = td.optInt("total", 0);
        }

        JSONObject c = o.optJSONObject("card");
        if (c != null) {
            s.cardTitle = c.optString("title", null);
            s.cardPercent = c.optInt("percent", 0);
            // JSON null 与字段缺失都要落回 null（没设目标日），不能变成 0（今天到期）
            s.cardDaysLeft = c.isNull("daysLeft") ? null : (Integer) c.optInt("daysLeft");
            s.cardMode = c.optString("mode", "both");
        }

        JSONObject ag = o.optJSONObject("agenda");
        if (ag != null) {
            s.agendaKnown = true;
            JSONArray ai = ag.optJSONArray("items");
            if (ai != null) {
                s.agendaItems = new AgendaItem[ai.length()];
                for (int i = 0; i < ai.length(); i++) {
                    AgendaItem it = new AgendaItem();
                    JSONObject io = ai.optJSONObject(i);
                    if (io != null) {
                        it.id = io.optString("id", "");
                        it.title = io.optString("title", "");
                        it.important = io.optBoolean("important", false);
                        it.count = io.optInt("count", 0);
                        it.target = Math.max(1, io.optInt("target", 1));
                        if (!io.isNull("daysLeft")) it.daysLeft = io.optInt("daysLeft");
                        it.once = io.optBoolean("once", false);
                        it.longTerm = io.optBoolean("long", false);
                        it.auto = io.optBoolean("auto", false);
                        it.with = io.optString("with", "");
                        it.nudged = io.optBoolean("nudged", false);
                    }
                    s.agendaItems[i] = it;
                }
            }
            s.agendaLeft = Math.max(ag.optInt("left", 0), s.agendaItems.length);
            s.remindLeft = Math.max(0, s.agendaLeft - ag.optInt("auto", 0));
            JSONArray dn = ag.optJSONArray("done");
            s.agendaDone = new String[dn == null ? 0 : dn.length()];
            for (int i = 0; i < s.agendaDone.length; i++) s.agendaDone[i] = dn.optString(i, "");
            JSONObject dj = ag.optJSONObject("deal");
            s.agendaDeal = null;
            if (dj != null) {
                AgendaDeal d = new AgendaDeal();
                d.title = dj.optString("title", "");
                d.done = dj.optInt("done", 0);
                d.total = dj.optInt("total", 0);
                // JSON null 与字段缺失都要落回 null（没设截止日），不能变成 0（今天截止）
                if (!dj.isNull("daysLeft")) d.daysLeft = dj.optInt("daysLeft");
                if (!dj.isNull("timeUsed")) d.timeUsed = dj.optInt("timeUsed");
                s.agendaDeal = d;
            }
        }
    }

    private static int[] ints(JSONArray a) {
        int[] r = new int[a == null ? 0 : a.length()];
        for (int i = 0; i < r.length; i++) r[i] = Math.max(0, a.optInt(i, 0));
        return r;
    }
}
