package com.pgt.app;

import android.graphics.Color;

/**
 * 小组件的皮肤（第 38 批 hh）：App 用哪套，桌面上就是哪套。
 *
 * 以前所有组件都是一张蓝的。现在四种「画法」× 各自的颜色：
 *   · P3    蓝 / 粉：整块沉在水里，斜切板、斜体大数字带一道青影；
 *   · P4    黄：一角蓝天，奶油纸、药丸形、衬线数字、四角星、米字花；
 *   · P5    红：黑底一颗炸开的红星，剪贴字块、毛边纸、五角星、天边一排楼；
 *   · PLAIN 自定义：圆角卡片，强调色用用户自己挑的那个。
 * 夜间按快照的 dark 位换一组颜色（红的本来就不进夜间）。
 *
 * 【和谁对齐】颜色取自网页端 index.css 里同一套变量（--p3r-* / --p4-* / :root.dark 的覆盖值）。
 * 组件进程读不到 CSS，只能各写一份；iOS 那份在 VelvetPalette.swift，改色时三边一起改。
 */
final class VelvetSkin {

    static final int P3 = 0, P4 = 1, P5 = 2, PLAIN = 3;

    final int kind;
    final boolean dark;

    /** 整块的底、底上的装饰（圆环 / 网点） */
    int bg, veil;
    /** 场景用的几样（见 VelvetScene）：水底、水光；天顶、天边。shade = 大数字后面那道影，0 = 没有 */
    int deep, foam, sky, haze, shade;
    /** 直接写在底上的字：正文、次要、大数字 */
    int onBg, onBgSoft, hero;
    /** 放内容的那张纸，和纸上的字 */
    int sheet, sheetLine, ink, soft;
    /** 强调色、压在强调色上的字、当文字用的强调色（保证读得清） */
    int accent, onAccent, accentInk;
    /** 进度条的空槽：纸上的、底上的 */
    int track, trackBg;
    /** 截止日记号；来不及了（逾期 / 今天 / 两天内）；重要 */
    int due, urgent, star;
    /** 月历里「今天」那一格 */
    int today, onToday;
    /** 记录深浅四档，和没记的那一格；heatBg = 直接画在底上时换一套（水里的蓝格子看不见），没有就用同一套 */
    final int[] heat = new int[4];
    int[] heatBg;
    int none;

    private VelvetSkin(int kind, boolean dark) {
        this.kind = kind;
        this.dark = dark;
    }

    static int hex(String s) { return Color.parseColor(s); }

    /** a 往 b 走 t（0–1） */
    static int mix(int a, int b, float t) {
        return Color.rgb(
            Math.round(Color.red(a) + (Color.red(b) - Color.red(a)) * t),
            Math.round(Color.green(a) + (Color.green(b) - Color.green(a)) * t),
            Math.round(Color.blue(a) + (Color.blue(b) - Color.blue(a)) * t));
    }

    static int alpha(int color, float a) {
        return Color.argb(Math.round(255 * a), Color.red(color), Color.green(color), Color.blue(color));
    }

    /** 亮度（sRGB → 线性），算对比度用 */
    static double lum(int c) {
        return 0.2126 * lin(Color.red(c)) + 0.7152 * lin(Color.green(c)) + 0.0722 * lin(Color.blue(c));
    }

    private static double lin(int v) {
        double x = v / 255.0;
        return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    }

    static double contrast(int a, int b) {
        double x = lum(a), y = lum(b);
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    }

    /** 用户挑的颜色可能太浅或太深：往黑 / 白方向挪到在 bg 上读得清为止 */
    static int legible(int color, int bg, double want) {
        int to = lum(bg) > 0.4 ? Color.BLACK : Color.WHITE;
        for (int i = 0; i <= 10; i++) {
            int v = mix(color, to, i * 0.09f);
            if (contrast(v, bg) >= want) return v;
        }
        return to;
    }

    /** 压在 plate 上的字用深的还是浅的 */
    int on(int plate) {
        int a = lum(ink) < lum(bg) || kind == P5 ? ink : bg;
        int b = kind == P5 ? hex("#f8f8f6") : lum(ink) < lum(bg) ? Color.WHITE : ink;
        return contrast(a, plate) >= contrast(b, plate) ? a : b;
    }

    static VelvetSkin of(VelvetSnapshot s) {
        String k = s == null ? "blue" : s.skin();
        boolean dark = s != null && s.dark;
        if ("yellow".equals(k)) return yellow(dark);
        if ("red".equals(k)) return red();
        if ("pink".equals(k)) return pink(dark);
        if ("custom".equals(k)) return plain(dark, s.accent);
        return blue(dark);
    }

    private void steps(float a, float b, float c, float d) {
        float[] t = { a, b, c, d };
        for (int i = 0; i < 4; i++) heat[i] = mix(sheet, accent, t[i]);
    }

    private static VelvetSkin blue(boolean dark) {
        VelvetSkin s = new VelvetSkin(P3, dark);
        if (dark) {
            s.bg = hex("#0c3a4a"); s.deep = hex("#050d1f"); s.foam = hex("#7fffd0"); s.veil = hex("#0d2b26"); s.sheet = hex("#10203f"); s.sheetLine = hex("#1f6b52");
            s.ink = hex("#e9f6f1"); s.soft = hex("#9fb6c6"); s.accent = hex("#3ecf8e"); s.onAccent = hex("#062015");
            s.track = hex("#223a66"); s.none = hex("#1a2d55"); s.due = hex("#ff5a93"); s.urgent = hex("#ff8fb4"); s.star = hex("#fbbf24");
            s.onToday = s.bg;
        } else {
            s.bg = hex("#1478ff"); s.deep = hex("#0322a0"); s.foam = hex("#9df3ff"); s.veil = hex("#e2f2fa"); s.sheet = Color.WHITE; s.sheetLine = hex("#21e2ff");
            s.ink = hex("#0a1230"); s.soft = hex("#5d6b86"); s.accent = hex("#1b57ff"); s.onAccent = Color.WHITE;
            s.track = hex("#dbe8f2"); s.none = hex("#e6eff6"); s.due = hex("#f0417f"); s.urgent = hex("#d81e60"); s.star = hex("#f59e0b");
            s.onToday = Color.WHITE;
        }
        return s.settle().dive();
    }

    private static VelvetSkin pink(boolean dark) {
        VelvetSkin s = new VelvetSkin(P3, dark);
        if (dark) {
            s.bg = hex("#5a1840"); s.deep = hex("#14050e"); s.foam = hex("#ffb3d6"); s.veil = hex("#2f1226"); s.sheet = hex("#2a1020"); s.sheetLine = hex("#7a2d54");
            s.ink = hex("#ffeaf4"); s.soft = hex("#d9aec4"); s.accent = hex("#ff5fa2"); s.onAccent = hex("#2b0714");
            s.track = hex("#4a2038"); s.none = hex("#3d1830"); s.due = hex("#ff9a55"); s.urgent = hex("#ffb27a"); s.star = hex("#fbbf24");
            s.onToday = s.bg;
        } else {
            s.bg = hex("#ff5fa6"); s.deep = hex("#a30b4e"); s.foam = hex("#ffe1f0"); s.veil = hex("#fbe3ef"); s.sheet = Color.WHITE; s.sheetLine = hex("#ffb0d4");
            s.ink = hex("#2b0a1c"); s.soft = hex("#836274"); s.accent = hex("#e11d74"); s.onAccent = Color.WHITE;
            s.track = hex("#f6dce8"); s.none = hex("#fbe9f2"); s.due = hex("#ff8a3d"); s.urgent = hex("#c2410c"); s.star = hex("#f59e0b");
            s.onToday = Color.WHITE;
        }
        return s.settle().dive();
    }

    private static VelvetSkin yellow(boolean dark) {
        VelvetSkin s = new VelvetSkin(P4, dark);
        if (dark) {
            s.bg = hex("#241447"); s.sky = hex("#0b0628"); s.haze = hex("#3b2a86"); s.veil = hex("#2f1c5c"); s.sheet = hex("#33205f"); s.sheetLine = hex("#47327c");
            s.ink = hex("#f3ecff"); s.soft = hex("#b7a6dc"); s.accent = hex("#ffd900"); s.onAccent = hex("#131313");
            s.track = hex("#4b3685"); s.none = hex("#3d2870"); s.due = hex("#8fd0f4"); s.urgent = hex("#ffab8a"); s.star = hex("#ffd900");
        } else {
            s.bg = hex("#ffd900"); s.sky = hex("#3a9cf4"); s.haze = hex("#b4e4ff"); s.veil = hex("#ffcb0a"); s.sheet = hex("#fff6d0"); s.sheetLine = hex("#f0dc8c");
            s.ink = hex("#131313"); s.soft = hex("#716746"); s.accent = hex("#f9a11b"); s.onAccent = hex("#131313");
            s.track = hex("#f0e1a4"); s.none = hex("#f7eab4"); s.due = hex("#2e6be0"); s.urgent = hex("#cf3418"); s.star = hex("#f08a00");
        }
        s.settle();
        s.onBg = s.ink;
        s.onBgSoft = dark ? s.soft : hex("#473b00");
        s.hero = s.ink;                       // 黄底上橙字读不清，大数字一律墨色
        s.accentInk = s.ink;
        s.today = s.ink;
        s.onToday = dark ? s.bg : hex("#ffd900");
        s.trackBg = dark ? hex("#4b3685") : hex("#e8bf00");
        if (dark) {
            s.heat[0] = hex("#48338a"); s.heat[1] = hex("#6b50b8"); s.heat[2] = hex("#a68ce8"); s.heat[3] = hex("#ffd900");
        }
        return s;
    }

    private static VelvetSkin red() {
        VelvetSkin s = new VelvetSkin(P5, false);
        s.bg = Color.BLACK; s.veil = hex("#8e0000"); s.sheet = hex("#f0e9df"); s.sheetLine = hex("#f8f8f6");
        s.ink = hex("#050505"); s.soft = hex("#66625b"); s.accent = hex("#c00008"); s.onAccent = hex("#f8f8f6");
        s.track = hex("#d6ccbd"); s.none = hex("#e0d7ca"); s.due = hex("#050505"); s.urgent = hex("#c00008"); s.star = hex("#c00008");
        s.onBg = hex("#f8f8f6"); s.onBgSoft = hex("#c9c3b9"); s.hero = hex("#f8f8f6"); s.accentInk = s.accent;
        s.trackBg = hex("#4a4744");
        s.today = s.ink; s.onToday = hex("#f8f8f6");
        s.steps(.20f, .46f, .80f, 1f);
        return s;
    }

    private static VelvetSkin plain(boolean dark, int color) {
        VelvetSkin s = new VelvetSkin(PLAIN, dark);
        if (dark) {
            s.bg = hex("#111827"); s.sheet = hex("#1f2937"); s.ink = hex("#f3f4f6"); s.soft = hex("#9ca3af");
            s.track = hex("#374151"); s.none = hex("#2b3646"); s.due = hex("#f87171"); s.urgent = hex("#fca5a5"); s.star = hex("#fbbf24");
            s.onToday = s.bg;
        } else {
            s.bg = Color.WHITE; s.sheet = hex("#f3f4f8"); s.ink = hex("#111827"); s.soft = hex("#616876");
            s.track = hex("#dfe2ea"); s.none = hex("#e6e8ef"); s.due = hex("#ef4444"); s.urgent = hex("#dc2626"); s.star = hex("#f59e0b");
            s.onToday = Color.WHITE;
        }
        s.sheetLine = s.sheet;
        s.accent = legible(color, s.sheet, 1.9);
        s.veil = mix(s.bg, s.accent, dark ? 0.16f : 0.09f);
        s.onAccent = contrast(Color.WHITE, s.accent) >= 2.6 ? Color.WHITE : hex("#111827");
        s.settle();
        s.accentInk = legible(color, s.sheet, 3.4);
        s.hero = legible(color, s.bg, 3.4);
        return s;
    }

    /** 没单独指定的那几样，按这套颜色推出来 */
    private VelvetSkin settle() {
        onBg = ink; onBgSoft = soft; hero = accent; accentInk = accent; trackBg = track;
        today = ink;
        if (onToday == 0) onToday = bg;
        steps(.17f, .40f, .70f, 1f);
        return this;
    }

    /** 蓝粉沉在水里：直接写在底上的字全换成浅的，热力格、进度条也换一套在水里看得见的 */
    private VelvetSkin dive() {
        onBg = Color.WHITE; onBgSoft = mix(foam, Color.WHITE, 0.35f); hero = Color.WHITE;
        shade = dark ? mix(accent, bg, 0.25f) : mix(foam, sheetLine, 0.6f);
        trackBg = mix(bg, deep, 0.62f);
        heatBg = new int[] { mix(bg, foam, 0.34f), mix(bg, foam, 0.62f), foam, Color.WHITE };
        return this;
    }

    /** 记了几条 → 第几档 */
    static int step(int count) { return count >= 6 ? 3 : count >= 4 ? 2 : count >= 2 ? 1 : 0; }

    /** 记了几条 → 深浅。0 条是「没记」那一格的颜色 */
    int shade(int count) {
        return count <= 0 ? none : heat[step(count)];
    }
}
