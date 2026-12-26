package com.pgt.app;

import android.content.Context;
import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.os.Build;

import java.io.InputStream;

/**
 * 画小组件的那支笔（第 38 批 hh）：画布、皮肤、字体都在手上，几块组件只管排版，长相都从这里出。
 *
 * 【坐标】一律用「格子」：4×2 的基准是 340 × 160 格、4×1 是 340 × 72、2×2 是 155 × 155（见 VelvetFaces.box）。
 * 画布先缩放好，所以下面的数字和字号都是格子数，不用到处乘密度；iOS 那份（VelvetDraw.swift）用的是同一套数。
 *
 * 【为什么整块画成一张位图】RemoteViews 只认得有限几种控件，斜切板、毛边纸、斜体大数字、四角星没有一样摆得出来。
 * 位图走共享内存，不占 1 MB 的 Binder 缓冲；系统的限制是一次更新的位图总量 ≤ 1.5 屏，长边压在 1080 以内绰绰有余。
 *
 * 【字体】数字和固定的几句话用包里自带的那几个字（assets/widget，几十 KB，和 App 里同一套字形）；
 * 任务标题这类用户自己写的，用系统字体——自带的那几个字不够用。
 */
final class VelvetPen {

    static final float SKEW = -0.20f;
    /** 黄皮肤的牌、红皮肤的字块都是随手一贴的样子：歪一点 */
    private static final float CARD_TILT_P4 = -2.6f, CARD_TILT_P5 = -2.2f;

    final Canvas c;
    final VelvetSkin s;
    final Context ctx;
    /** 这块组件有多少格宽、多少格高 */
    final float W, H;
    /** 一格 = 几个像素（找图时按它挑解码尺寸） */
    private final float k;

    private static Typeface heavy, bold, serif;

    VelvetPen(Context ctx, VelvetSkin s, Bitmap bmp, float k, float radius) {
        this.ctx = ctx;
        this.s = s;
        this.k = k;
        this.W = bmp.getWidth() / k;
        this.H = bmp.getHeight() / k;
        c = new Canvas(bmp);
        c.scale(k, k);
        Path clip = new Path();
        clip.addRoundRect(new RectF(0, 0, W, H), radius, radius, Path.Direction.CW);
        c.clipPath(clip);
        c.drawColor(s.bg);
        fonts(ctx);
    }

    // ── 字体 ────────────────────────────────────────────────────────────

    private static void fonts(Context ctx) {
        if (heavy != null) return;
        heavy = face(ctx, "widget/velvet-heavy.ttf", Typeface.DEFAULT_BOLD);
        bold = face(ctx, "widget/velvet-bold.ttf", Typeface.DEFAULT_BOLD);
        serif = face(ctx, "widget/velvet-serif.ttf", Typeface.create(Typeface.SERIF, Typeface.BOLD));
    }

    private static Typeface face(Context ctx, String asset, Typeface fallback) {
        try {
            Typeface t = Typeface.createFromAsset(ctx.getAssets(), asset);
            return t == null ? fallback : t;
        } catch (Throwable t) {
            return fallback;
        }
    }

    /** 出图测试用：没有打包资源的环境里直接塞字体文件 */
    static void useFonts(Typeface h, Typeface b, Typeface se) { heavy = h; bold = b; serif = se; }

    private Paint pen(Typeface f, float size, int color) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG | Paint.LINEAR_TEXT_FLAG);
        p.setTypeface(f);
        p.setTextSize(size);
        p.setColor(color);
        return p;
    }

    /** 数字：蓝粉是斜的，黄的用衬线 */
    Paint num(float size, int color) {
        Paint p = pen(s.kind == VelvetSkin.P4 ? serif : heavy, size, color);
        if (s.kind == VelvetSkin.P3) p.setTextSkewX(SKEW);
        return p;
    }

    /** 固定的说明字：重的一档（标题、读数旁边的单位） */
    Paint label(float size, int color) { return pen(heavy, size, color); }

    /** 固定的说明字：轻一档（注脚） */
    Paint note(float size, int color) { return pen(bold, size, color); }

    /** 用户自己写的字（任务、宣告卡、伙伴昵称、牌名） */
    Paint user(float size, int color) { return pen(Typeface.create(Typeface.DEFAULT, Typeface.BOLD), size, color); }

    // ── 写字 ────────────────────────────────────────────────────────────

    /** 从 x 开始写，返回写完停在哪儿 */
    float left(String t, float x, float base, Paint p) {
        p.setTextAlign(Paint.Align.LEFT);
        c.drawText(t, x, base, p);
        return x + p.measureText(t);
    }

    /** 写到 x 为止，返回从哪儿开始的 */
    float right(String t, float x, float base, Paint p) {
        p.setTextAlign(Paint.Align.RIGHT);
        c.drawText(t, x, base, p);
        return x - p.measureText(t);
    }

    void mid(String t, float cx, float base, Paint p) {
        p.setTextAlign(Paint.Align.CENTER);
        c.drawText(t, cx, base, p);
    }

    /** 截到放得下为止，超出加省略号；按码点截，别把 emoji 劈成两半 */
    static String fit(String t, Paint p, float maxW) {
        if (t == null || t.length() == 0) return "";
        if (p.measureText(t) <= maxW) return t;
        int n = t.length();
        while (n > 0) {
            n = t.offsetByCodePoints(n, -1);
            String v = t.substring(0, n) + "…";
            if (p.measureText(v) <= maxW) return n == 0 ? "" : v;
        }
        return "";
    }

    /** 一组从长到短的说法里挑第一句放得下的 */
    static String pick(Paint p, float maxW, String... options) {
        for (String o : options) if (p.measureText(o) <= maxW) return o;
        return fit(options[options.length - 1], p, maxW);
    }

    /** 最多两行：第一行放满，余下的进第二行 */
    static String[] two(String t, Paint p, float maxW) {
        if (t == null || t.length() == 0) return new String[] { "", null };
        if (p.measureText(t) <= maxW) return new String[] { t, null };
        int n = t.length();
        while (n > 0 && p.measureText(t.substring(0, n)) > maxW) n = t.offsetByCodePoints(n, -1);
        if (n == 0) return new String[] { fit(t, p, maxW), null };
        // 断在英文单词 / 数字中间的，退到前面的空格
        if (n < t.length() && t.charAt(n) < 128 && t.charAt(n) != ' ' && t.charAt(n - 1) < 128) {
            int sp = t.lastIndexOf(' ', n - 1);
            if (sp > n / 2) n = sp;
        }
        // 第二行只剩一两个字太孤单：从第一行匀到三个字
        int tail = t.codePointCount(n, t.length()), head = t.codePointCount(0, n);
        if (tail > 0 && tail < 3 && head > 5 && t.charAt(n) > 127) n = t.offsetByCodePoints(n, tail - 3);
        String rest = t.substring(n).trim();
        return new String[] { t.substring(0, n).trim(), rest.length() == 0 ? null : fit(rest, p, maxW) };
    }

    // ── 形状 ────────────────────────────────────────────────────────────

    static Paint fill(int color) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(color);
        return p;
    }

    static Paint line(int color, float w) {
        Paint p = fill(color);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(w);
        p.setStrokeJoin(Paint.Join.ROUND);
        p.setStrokeCap(Paint.Cap.ROUND);
        return p;
    }

    /** 平行四边形 */
    static Path slab(float l, float t, float r, float b, float cut) {
        Path p = new Path();
        p.moveTo(l + cut, t);
        p.lineTo(r, t);
        p.lineTo(r - cut, b);
        p.lineTo(l, b);
        p.close();
        return p;
    }

    static Path round(float l, float t, float r, float b, float rad) {
        Path p = new Path();
        float m = Math.min(rad, Math.min(r - l, b - t) / 2f);
        p.addRoundRect(new RectF(l, t, r, b), m, m, Path.Direction.CW);
        return p;
    }

    /** 剪出来的四边形：四个角各自歪一点。同一个种子永远歪成同一个样子（iOS 用同一条式子） */
    static Path rough(float l, float t, float r, float b, float jag, int seed) {
        Path p = new Path();
        p.moveTo(l + jit(seed, 0) * jag, t + jit(seed, 1) * jag);
        p.lineTo(r - jit(seed, 2) * jag, t + jit(seed, 3) * jag);
        p.lineTo(r - jit(seed, 4) * jag, b - jit(seed, 5) * jag);
        p.lineTo(l + jit(seed, 6) * jag, b - jit(seed, 7) * jag);
        p.close();
        return p;
    }

    /** 0–1 的定数「随机」 */
    static float jit(int seed, int i) {
        double v = Math.sin(seed * 12.9898 + i * 78.233 + 1.7) * 43758.5453;
        return (float) (v - Math.floor(v));
    }

    static Path star(float cx, float cy, float r, int n, float inner, float rot) {
        Path p = new Path();
        for (int i = 0; i < n * 2; i++) {
            double a = Math.PI * i / n - Math.PI / 2 + rot;
            float q = i % 2 == 0 ? r : r * inner;
            float x = cx + (float) Math.cos(a) * q, y = cy + (float) Math.sin(a) * q;
            if (i == 0) p.moveTo(x, y);
            else p.lineTo(x, y);
        }
        p.close();
        return p;
    }

    /** 四角星（黄） */
    static Path spark(float cx, float cy, float r) { return star(cx, cy, r, 4, 0.36f, 0); }

    /** 五角星（红） */
    static Path penta(float cx, float cy, float r) { return star(cx, cy, r, 5, 0.45f, 0.16f); }

    /** 小块（日历格、热力格、签）：每套皮肤自己的形状 */
    Path plate(float l, float t, float r, float b, int seed) {
        float m = Math.min(r - l, b - t);
        switch (s.kind) {
            case VelvetSkin.P3: return slab(l, t, r, b, Math.min((r - l) * 0.13f, m * 0.24f));
            case VelvetSkin.P5: return rough(l, t, r, b, m * 0.13f, seed);
            case VelvetSkin.P4: return round(l, t, r, b, m * 0.42f);
            default: return round(l, t, r, b, m * 0.28f);
        }
    }

    // ── 底和装饰 ────────────────────────────────────────────────────────

    /**
     * 铺底：每套皮肤自己的场景（VelvetScene）。split = 左边那一栏到哪儿为止（红的大星垫在那一栏后面）；
     * veilH = 抬头到哪儿为止（黄的天收在这条线附近）；ghost = 蓝粉底上那个浅浅的英文词（可以没有）。
     */
    void backdrop(float split, float veilH, String ghost, float gx, float gBase, float gSize) {
        boolean strip = H < 100;
        switch (s.kind) {
            case VelvetSkin.P3: {
                VelvetScene.sea(this);
                if (ghost != null) {
                    Paint g = label(gSize, VelvetSkin.alpha(s.foam, 0.17f));
                    g.setTextSkewX(SKEW);
                    left(ghost, gx, gBase, g);
                }
                break;
            }
            case VelvetSkin.P4: {
                Paint a = line(s.veil, 17);
                c.drawCircle(8, H + 4, 78, a);
                a.setStrokeWidth(10);
                c.drawCircle(8, H + 4, 112, a);
                float from = Math.max(split + 8, W * (W < 200 ? 0.44f : 0.60f));
                VelvetScene.sky(this, from, strip ? H + 8 : Math.max(veilH + 26, 74));
                break;
            }
            case VelvetSkin.P5: {
                VelvetScene.burst(this, split * 0.42f, H * (strip ? 0.5f : 0.36f), strip ? 0.62f : 0.95f, split / (strip ? 80f : 116f), s.accent);
                dots(5, 5, 7, 1);
                break;
            }
            default: VelvetScene.rings(this);
        }
    }

    /** 红皮肤的网点：从一个角往外散。dir = 1 从左上角，-1 从右下角 */
    void dots(float x, float y, int n, int dir) {
        Paint dot = fill(Color.argb(89, 0, 0, 0));
        for (int i = 0; i < n; i++) for (int j = 0; j < n - i; j++) {
            c.drawCircle(x + i * 6.4f * dir, y + j * 6.4f * dir, 1.5f, dot);
        }
    }

    /** 放内容的那张纸 */
    void sheet(float l, float t, float r, float b) {
        switch (s.kind) {
            case VelvetSkin.P3: {
                float cut = 9;
                c.drawPath(slab(l, t, r, b, cut), fill(s.sheet));
                // 板底一道色边（和 App 里的白面板同一个做法）
                c.save();
                c.clipPath(slab(l, t, r, b, cut));
                c.drawRect(l, b - 2.6f, r, b, fill(s.sheetLine));
                c.restore();
                break;
            }
            case VelvetSkin.P5: {
                c.drawPath(rough(l - 3, t - 2, r + 4, b + 4, 6, 9), fill(s.sheetLine));
                c.drawPath(rough(l - 1, t, r + 2, b + 2, 5, 7), fill(Color.BLACK));
                c.drawPath(rough(l, t - 1, r + 2, b + 2, 5, 5), fill(s.sheet));
                break;
            }
            default:
                c.drawPath(round(l, t, r, b, s.kind == VelvetSkin.P4 ? 15 : 13), fill(s.sheet));
        }
    }

    // ── 零件 ────────────────────────────────────────────────────────────

    /** 进度条。onBg = 直接画在底上（空槽换一档颜色） */
    void bar(float x, float y, float w, float h, float percent, boolean onBg) {
        float q = Math.max(0, Math.min(100, percent)) / 100f;
        int slot = onBg ? s.trackBg : s.track, on = barColor(onBg);
        if (s.kind == VelvetSkin.P5) {
            Path all = rough(x, y, x + w, y + h, 1.6f, 21);
            c.drawPath(all, fill(slot));
            if (q > 0) {
                c.save();
                c.clipPath(all);
                float e = x + Math.max(h, w * q);
                Path f = new Path();
                f.moveTo(x, y); f.lineTo(e + h * 0.35f, y); f.lineTo(e - h * 0.35f, y + h); f.lineTo(x, y + h); f.close();
                c.drawPath(f, fill(on));
                c.restore();
            }
            return;
        }
        float cut = h * 0.62f;
        Path all = s.kind == VelvetSkin.P3 ? slab(x, y, x + w, y + h, cut) : round(x, y, x + w, y + h, h / 2f);
        c.drawPath(all, fill(slot));
        if (q <= 0) return;
        float e = x + Math.max(h * 1.3f, w * q);
        if (s.kind == VelvetSkin.P3) {
            c.save();
            c.clipPath(all);
            c.drawPath(slab(x, y, e, y + h, cut), fill(on));
            c.restore();
        } else {
            c.drawPath(round(x, y, e, y + h, h / 2f), fill(on));
        }
    }

    private int barColor(boolean onBg) {
        // 黄底上橙条不够显眼，用墨色；红碎片上红条看不见，用纸色
        if (onBg && s.kind == VelvetSkin.P4 && !s.dark) return s.ink;
        if (onBg && s.kind == VelvetSkin.P5) return s.onBg;
        // 水里的蓝条看不见，用白的
        if (onBg && s.kind == VelvetSkin.P3) return s.onBg;
        return s.accent;
    }

    /** 一块地方放热力图怎么分格：先保证放得下四周，格子尽量方；实在矮就只放两周 */
    static int[] heatShape(float w, float h) {
        float a = Math.min(w / 14, h / 2), b = Math.min(w / 7, h / 4);
        if (Math.max(a, b) < 8.5f) return h >= 20 && w / 7 > h ? new int[] { 1, 14 } : new int[] { 2, 7 };
        return a >= b ? new int[] { 2, 14 } : new int[] { 4, 7 };
    }

    /** 记录热力：rows × cols 格，最后一格是今天（描一圈）。v 是从旧到新的条数 */
    void heat(int[] v, float l, float t, float r, float b, int rows, int cols, boolean onBg) {
        int n = rows * cols;
        float cw = (r - l) / cols, ch = (b - t) / rows, g = Math.min(cw, ch) * 0.09f;
        // 红格子压在红碎片上看不见：先垫一块黑的（底本来就是黑，只有碎片那一截看得出来）
        if (onBg && s.kind == VelvetSkin.P5) c.drawPath(rough(l - 4, t - 3.5f, r + 4, b + 4, 2.5f, 51), fill(s.bg));
        for (int i = 0; i < n; i++) {
            int at = v.length - n + i;
            int count = at >= 0 ? v[at] : 0;
            float x = l + (i % cols) * cw, y = t + (i / cols) * ch;
            int color = count <= 0 && onBg ? s.trackBg : onBg && s.heatBg != null ? s.heatBg[VelvetSkin.step(count)] : s.shade(count);
            Path p = plate(x + g, y + g, x + cw - g, y + ch - g, i + 3);
            c.drawPath(p, fill(color));
            if (i == n - 1) c.drawPath(p, line(onBg ? s.onBg : s.ink, 1.7f));
        }
    }

    /** 一条任务前面的小记号；重要的换成星 */
    void bullet(float cx, float cy, float r, boolean important) {
        switch (s.kind) {
            case VelvetSkin.P3:
                if (important) {
                    Path p = new Path();
                    p.moveTo(cx - r * 0.95f, cy + r * 0.85f);
                    p.lineTo(cx + r * 0.35f, cy - r);
                    p.lineTo(cx + r * 1.05f, cy + r * 0.85f);
                    p.close();
                    c.drawPath(p, fill(s.due));
                } else c.drawPath(slab(cx - r, cy - r * 0.72f, cx + r, cy + r * 0.72f, r * 0.62f), fill(s.accent));
                break;
            case VelvetSkin.P4:
                if (important) c.drawPath(spark(cx, cy, r * 1.42f), fill(s.due));
                else c.drawCircle(cx, cy, r * 0.66f, fill(s.dark ? s.soft : s.accent));
                break;
            case VelvetSkin.P5:
                if (important) c.drawPath(penta(cx, cy, r * 1.3f), fill(s.star));
                else c.drawPath(rough(cx - r * 0.78f, cy - r * 0.78f, cx + r * 0.78f, cy + r * 0.78f, r * 0.5f, 3), fill(s.ink));
                break;
            default:
                if (important) c.drawPath(penta(cx, cy, r * 1.25f), fill(s.star));
                else c.drawCircle(cx, cy, r * 0.6f, fill(s.accent));
        }
    }

    /**
     * 桌面上能点的勾选框（第 38 批 jj）：样子和 App 首页那一排同一套——蓝粉斜框、黄 / 自定义圆圈、红方框。
     * 计次的里面是个「＋」，从底下往上按进度填；勾完填满、打勾。
     */
    void tick(float cx, float cy, boolean done, boolean count, float part, boolean important) {
        float r = 8.2f;
        Path box;
        int line, full, mark;
        switch (s.kind) {
            case VelvetSkin.P3: box = slab(cx - r, cy - r, cx + r, cy + r, 4); line = s.accent; full = s.accent; mark = s.onAccent; break;
            case VelvetSkin.P4: box = round(cx - r, cy - r, cx + r, cy + r, r); line = s.dark ? s.soft : s.ink; full = VelvetSkin.hex("#55c34f"); mark = Color.WHITE; break;
            case VelvetSkin.P5: box = rough(cx - r, cy - r, cx + r, cy + r, 1.8f, 33); line = s.ink; full = s.accent; mark = s.onAccent; break;
            default: box = round(cx - r, cy - r, cx + r, cy + r, r); line = s.accent; full = s.accent; mark = s.onAccent;
        }
        if (done) {
            c.drawPath(box, fill(full));
            Path v = new Path();
            v.moveTo(cx - 3.9f, cy + 0.3f); v.lineTo(cx - 1.1f, cy + 3.1f); v.lineTo(cx + 4.2f, cy - 3.2f);
            Paint q = line(mark, 2.4f);
            if (s.kind == VelvetSkin.P5) { q.setStrokeCap(Paint.Cap.SQUARE); q.setStrokeJoin(Paint.Join.MITER); }
            c.drawPath(v, q);
            return;
        }
        if (count && part > 0) {
            c.save();
            c.clipPath(box);
            float q = Math.min(1, part);
            c.drawRect(cx - r, cy + r - 2 * r * q, cx + r, cy + r, fill(VelvetSkin.mix(s.sheet, full, 0.34f)));
            c.restore();
        }
        c.drawPath(box, line(line, s.kind == VelvetSkin.P5 ? 2.5f : 2f));
        if (count) {
            Paint q = line(line, 2f);
            c.drawLine(cx - 3.4f, cy, cx + 3.4f, cy, q);
            c.drawLine(cx, cy - 3.4f, cx, cy + 3.4f, q);
        }
    }

    /** 早就做完的那种勾：不填满，只有淡淡的一块加一个勾，别抢没做完的 */
    void ticked(float cx, float cy) {
        float r = 7.4f;
        Path box = s.kind == VelvetSkin.P3 ? slab(cx - r, cy - r, cx + r, cy + r, 3.6f)
            : s.kind == VelvetSkin.P5 ? rough(cx - r, cy - r, cx + r, cy + r, 1.6f, 33) : round(cx - r, cy - r, cx + r, cy + r, r);
        c.drawPath(box, fill(s.track));
        Path v = new Path();
        v.moveTo(cx - 3.5f, cy + 0.3f); v.lineTo(cx - 1f, cy + 2.8f); v.lineTo(cx + 3.8f, cy - 2.9f);
        c.drawPath(v, line(s.kind == VelvetSkin.P4 && !s.dark ? VelvetSkin.hex("#3f9a3a") : s.accentInk, 2.1f));
    }

    /** 截止日记号，画在文字前面当图例（格子上的那枚见 VelvetMonthFace.due） */
    void dueMark(float cx, float cy, float r, boolean onBg) {
        switch (s.kind) {
            case VelvetSkin.P3: {
                Path p = new Path();
                p.moveTo(cx - r * 0.8f, cy - r * 0.7f);
                p.lineTo(cx + r * 0.9f, cy - r * 0.7f);
                p.lineTo(cx + r * 0.55f, cy + r * 0.75f);
                p.close();
                c.drawPath(p, fill(s.due));
                break;
            }
            case VelvetSkin.P4: c.drawPath(spark(cx, cy, r * 1.15f), fill(s.due)); break;
            case VelvetSkin.P5: c.drawPath(penta(cx, cy, r * 1.15f), fill(onBg ? s.onBg : s.due)); break;
            default: c.drawCircle(cx, cy, r * 0.6f, fill(s.due));
        }
    }

    /** 签：一小块底 + 几个字。返回右边缘。hot = 来不及了 */
    float chip(String t, float x, float cy, float size, int plate, int color, int seed) {
        Paint p = label(size, color);
        if (s.kind == VelvetSkin.P4) p.setTypeface(serif);
        if (s.kind == VelvetSkin.P3) p.setTextSkewX(SKEW);
        float h = size * 1.72f, pad = size * (s.kind == VelvetSkin.P3 ? 0.72f : 0.62f), w = p.measureText(t) + pad * 2;
        Path b;
        if (s.kind == VelvetSkin.P3) b = slab(x, cy - h / 2, x + w, cy + h / 2, h * 0.26f);
        else if (s.kind == VelvetSkin.P5) b = rough(x, cy - h / 2, x + w, cy + h / 2, h * 0.14f, seed);
        else b = round(x, cy - h / 2, x + w, cy + h / 2, h / 2f);
        c.drawPath(b, fill(plate));
        left(t, x + pad, cy + size * 0.36f, p);
        return x + w;
    }

    float chipWidth(String t, float size) {
        Paint p = label(size, 0);
        if (s.kind == VelvetSkin.P4) p.setTypeface(serif);
        return p.measureText(t) + size * (s.kind == VelvetSkin.P3 ? 0.72f : 0.62f) * 2;
    }

    /** 今日运势的签。蓝粉和自定义用运势自己的颜色（大吉是金的），黄红用皮肤自己的 */
    float fortune(VelvetSnapshot d, float right, float cy, float size) {
        String t = d.fortuneLabel;
        if (t == null || t.length() == 0) return right;
        float x = right - chipWidth(t, size);
        int plate, color;
        if (s.kind == VelvetSkin.P4) { plate = s.dark ? s.accent : s.ink; color = s.dark ? s.onAccent : s.bg; }
        else if (s.kind == VelvetSkin.P5) { plate = s.onAccent; color = s.accent; }
        else { plate = d.fortuneAccent; color = VelvetSkin.contrast(Color.WHITE, plate) >= 2.1 ? Color.WHITE : VelvetSkin.hex("#1a1206"); }
        chip(t, x, cy, size, plate, color, 13);
        return x;
    }

    /** 月相：暗面一圆，亮面两段弧（和网页端 moonLitPath 同一个办法） */
    void moon(double phase, float cx, float cy, float r, boolean onBg) {
        boolean lightInk = VelvetSkin.lum(onBg ? s.onBg : s.ink) > 0.4;
        int lit = s.kind == VelvetSkin.P4 && !s.dark ? s.ink : lightInk ? VelvetSkin.hex("#ffe9a8") : VelvetSkin.hex("#f5b920");
        int dim = onBg ? VelvetSkin.mix(s.bg, s.onBg, 0.22f) : VelvetSkin.mix(s.sheet, s.ink, 0.16f);
        if (s.kind == VelvetSkin.P4 && !s.dark) { lit = Color.WHITE; dim = s.ink; }
        c.drawCircle(cx, cy, r, fill(dim));
        float rx = (float) Math.max(0.01, Math.abs(Math.cos(2 * Math.PI * phase)) * r);
        boolean waxing = phase < 0.5, gibbous = phase > 0.25 && phase < 0.75;
        Path p = new Path();
        p.moveTo(cx, cy - r);
        p.arcTo(new RectF(cx - r, cy - r, cx + r, cy + r), -90, waxing ? 180 : -180);
        p.arcTo(new RectF(cx - rx, cy - r, cx + rx, cy + r), 90, gibbous == waxing ? 180 : -180);
        p.close();
        c.drawPath(p, fill(lit));
        if (s.kind == VelvetSkin.P4 && !s.dark) c.drawCircle(cx, cy, r, line(s.ink, r * 0.16f));
    }

    /** 红皮肤的剪贴字块（几号、连续几天）。返回右边缘 */
    float tiles(String t, float x, float top, float z) {
        int white = s.onAccent;
        float cx = x;
        for (int i = 0; i < t.length(); i++) {
            float w = z * 0.82f;
            boolean dark = i % 2 == 0;
            c.save();
            c.rotate(dark ? -4.5f : 3.5f, cx + w / 2, top + z / 2);
            if (!dark) c.translate(0, z * 0.055f);
            c.drawPath(rough(cx - 2.5f, top - 2.5f, cx + w + 2.5f, top + z + 2.5f, 2, 31 + i), fill(dark ? white : Color.BLACK));
            c.drawPath(rough(cx, top, cx + w, top + z, 2, 41 + i), fill(dark ? Color.BLACK : white));
            mid(t.substring(i, i + 1), cx + w / 2, top + z * 0.83f, label(z * 0.92f, dark ? white : s.accent));
            c.restore();
            cx += w + z * 0.08f;
        }
        return cx;
    }

    /** 字块要占多宽 */
    static float tilesWidth(String t, float z) { return t.length() * z * 0.90f - z * 0.08f; }

    /** 大数字：红的是字块，其余直接写。base = 基线，size = 字号。返回右边缘 */
    float big(String t, float x, float base, float size, int color) {
        if (s.kind == VelvetSkin.P5) {
            float z = size * 0.80f;
            return tiles(t, x + 1.5f, base - z * 0.90f, z);
        }
        // 蓝粉的大数字后面错开一道青影，和大牌上的罗马数字一个做法
        if (s.shade != 0 && color == s.hero) left(t, x + size * 0.045f, base + size * 0.035f, num(size, s.shade));
        return left(t, x - size * (s.kind == VelvetSkin.P3 ? 0.0f : 0.035f), base, num(size, color));
    }

    float bigWidth(String t, float size) {
        return s.kind == VelvetSkin.P5 ? tilesWidth(t, size * 0.80f) + 1.5f : num(size, 0).measureText(t);
    }

    // ── 塔罗牌 ──────────────────────────────────────────────────────────

    /** 牌面按皮肤取：assets/public/tarot/<p3|p4|p5>/<id>.webp（网页构建自带）。取不到就返回 null，画牌背 */
    Bitmap art(String set, String id, float widthInGrid) {
        if (id == null || id.length() == 0) return null;
        InputStream in = null;
        try {
            AssetManager am = ctx.getAssets();
            String path = "public/tarot/" + set + "/" + id + ".webp";
            in = am.open(path);
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inJustDecodeBounds = true;
            BitmapFactory.decodeStream(in, null, o);
            in.close();
            int want = Math.max(1, Math.round(widthInGrid * k)), sample = 1;
            while (o.outWidth / (sample * 2) >= want) sample *= 2;
            o.inJustDecodeBounds = false;
            o.inSampleSize = sample;
            in = am.open(path);
            return BitmapFactory.decodeStream(in, null, o);
        } catch (Throwable t) {
            return null;
        } finally {
            if (in != null) try { in.close(); } catch (Throwable ignored) { }
        }
    }

    /** 把图铺满一个框（可以倒过来）。vy = 竖着多出来的部分裁掉多少在上面（0 = 全裁下面）；zoom = 再放大一点，裁掉原画自带的边 */
    void picture(Bitmap art, float l, float t, float w, float h, float vy, float zoom, boolean upside) {
        c.save();
        if (upside) c.rotate(180, l + w / 2f, t + h / 2f);
        float q = Math.max(w / art.getWidth(), h / art.getHeight()) * zoom;
        Matrix m = new Matrix();
        m.setScale(q, q);
        m.postTranslate(l + (w - art.getWidth() * q) / 2f, t + (h - art.getHeight() * q) * vy);
        Paint p = new Paint(Paint.FILTER_BITMAP_FLAG | Paint.ANTI_ALIAS_FLAG);
        c.drawBitmap(art, m, p);
        c.restore();
    }

    private Path cardShape(float l, float t, float r, float b) {
        switch (s.kind) {
            case VelvetSkin.P3: return slab(l, t, r, b, (r - l) * 0.09f);
            case VelvetSkin.P5: return rough(l, t, r, b, (r - l) * 0.045f, 17);
            default: return round(l, t, r, b, (r - l) * (s.kind == VelvetSkin.P4 ? 0.105f : 0.11f));
        }
    }

    /**
     * 今天的牌：带框的一整张，下面压一枚牌名签。没抽的时候是牌背。
     * 牌面图上本来就印着罗马数字和英文名，这里只补中文名和逆位。tag = 要不要那枚签（4×1 的小牌、旁边已经写了牌名的不要）。
     */
    void card(VelvetSnapshot d, float x, float y, float w, float h, boolean tag) {
        boolean mini = w < 52;
        boolean drawn = d.tarotName != null && d.tarotName.length() > 0;
        Bitmap art = drawn ? art(d.tarotSet(), d.tarotId, w) : null;
        c.save();
        if (s.kind == VelvetSkin.P4) c.rotate(CARD_TILT_P4, x + w / 2, y + h / 2);
        else if (s.kind == VelvetSkin.P5) c.rotate(CARD_TILT_P5, x + w / 2, y + h / 2);
        float e = mini ? 1.6f : 3f;      // 框的厚度
        int frame = s.kind == VelvetSkin.P3 ? (s.dark ? s.accent : s.ink) : s.kind == VelvetSkin.PLAIN ? (s.dark ? s.track : Color.WHITE) : Color.WHITE;
        // 投影：黄的一层软的，红的一层硬的，自定义淡淡一层；蓝粉靠框本身
        if (s.kind == VelvetSkin.P5) c.drawPath(rough(x + e * 0.9f, y + e, x + w + e * 1.5f, y + h + e * 1.4f, 3, 19), fill(Color.BLACK));
        else if (s.kind != VelvetSkin.P3) c.drawPath(cardShape(x + 0.4f, y + e * 0.75f, x + w - 0.4f, y + h + e * 0.75f), fill(Color.argb(s.dark ? 90 : 38, 20, 12, 0)));
        c.drawPath(cardShape(x, y, x + w, y + h), fill(frame));
        Path in = cardShape(x + e, y + e, x + w - e, y + h - e);
        c.save();
        c.clipPath(in);
        if (art != null) picture(art, x + e, y + e, w - e * 2, h - e * 2, 0.5f, 1, d.tarotReversed);
        else cardBack(d, x + e, y + e, w - e * 2, h - e * 2, drawn, mini);
        c.restore();
        if (tag) nameTag(d, x, y, w, h, e, in, drawn);
        c.restore();
    }

    /** 牌背（今天还没抽 / 装的是没带小牌图的旧网页包） */
    private void cardBack(VelvetSnapshot d, float x, float y, float w, float h, boolean drawn, boolean mini) {
        float cx = x + w / 2, cy = y + h * (mini ? 0.5f : 0.43f);
        int base = s.kind == VelvetSkin.P4 ? VelvetSkin.hex(s.dark ? "#1a0e36" : "#131313")
            : s.kind == VelvetSkin.P5 ? s.accent : s.kind == VelvetSkin.P3 ? (s.dark ? s.veil : VelvetSkin.mix(s.accent, Color.BLACK, 0.12f)) : VelvetSkin.mix(s.accent, Color.BLACK, s.dark ? 0.55f : 0.08f);
        c.drawRect(x, y, x + w, y + h, fill(base));
        int lit = s.kind == VelvetSkin.P4 ? VelvetSkin.hex("#ffd900") : s.kind == VelvetSkin.P5 ? Color.BLACK : Color.WHITE;
        int faint = VelvetSkin.alpha(lit, s.kind == VelvetSkin.P5 ? 0.30f : 0.16f);
        if (s.kind == VelvetSkin.P3) {
            Path a = new Path();
            a.moveTo(x, y + h * 0.62f); a.lineTo(x + w, y + h * 0.18f); a.lineTo(x + w, y + h * 0.44f); a.lineTo(x, y + h * 0.88f); a.close();
            c.drawPath(a, fill(faint));
        } else {
            c.drawCircle(cx, cy, w * 0.40f, line(faint, w * 0.07f));
            if (!mini) c.drawCircle(cx, cy, w * 0.60f, line(faint, w * 0.05f));
        }
        if (drawn && d.tarotRoman != null && d.tarotRoman.length() > 0) {
            // 有牌没图：把罗马数字写大
            String t = d.tarotRoman;
            Paint p = num(w * 0.42f, lit);
            float mw = p.measureText(t);
            if (mw > w * 0.8f) p.setTextSize(w * 0.42f * w * 0.8f / mw);
            mid(t, cx, cy + p.getTextSize() * 0.36f, p);
        } else {
            Path m = s.kind == VelvetSkin.P5 ? penta(cx, cy, w * 0.27f) : spark(cx, cy, w * (s.kind == VelvetSkin.P4 ? 0.29f : 0.27f));
            c.drawPath(m, fill(lit));
        }
    }

    /** 牌名签。蓝粉是横过整张牌的一条、自定义是牌底一格，正好把原画印的英文名收住；黄红是贴上去的一小块 */
    private void nameTag(VelvetSnapshot d, float x, float y, float w, float h, float e, Path inside, boolean drawn) {
        String name = drawn ? d.tarotName + (d.tarotReversed ? " 逆" : "") : "今天没抽";
        float size = 12f * Math.max(1, h / 133), max = w * 0.98f;     // 牌大签也大，不然盖不住原画的英文名
        Paint p = drawn ? user(size, 0) : label(size, 0);
        if (s.kind == VelvetSkin.P3) p.setTextSkewX(SKEW);
        while (size > 9 && p.measureText(name) + size * 1.3f > max) { size -= 0.5f; p.setTextSize(size); }
        name = fit(name, p, max - size * 1.3f);
        float tw = p.measureText(name) + size * 1.3f, th = size * 1.66f, cx = x + w / 2, cy = y + h - th * 0.42f;
        int plate, color;
        Path b;
        switch (s.kind) {
            case VelvetSkin.P3:
                plate = s.accent; color = s.onAccent;
                cy = y + h - th * 0.64f;
                b = slab(x - 4, cy - th / 2, x + w + 1.5f, cy + th / 2, th * 0.28f);
                break;
            case VelvetSkin.P4:
                // 牌背是黑的，黑签贴上去看不见边：没抽的时候换成黄签
                plate = s.dark || !drawn ? VelvetSkin.hex("#ffd900") : s.ink; color = s.dark || !drawn ? VelvetSkin.hex("#131313") : VelvetSkin.hex("#ffd900");
                tw = Math.max(tw, w * 0.66f);
                b = round(cx - tw / 2, cy - th / 2, cx + tw / 2, cy + th / 2, th / 2);
                break;
            case VelvetSkin.P5:
                plate = s.onAccent; color = s.ink;
                c.drawPath(rough(cx - tw / 2 - 1.6f, cy - th / 2 - 1.4f, cx + tw / 2 + 1.8f, cy + th / 2 + 1.8f, 2.4f, 27), fill(Color.BLACK));
                b = rough(cx - tw / 2, cy - th / 2, cx + tw / 2, cy + th / 2, 2.4f, 23);
                break;
            default:
                plate = s.accent; color = s.onAccent;
                cy = y + h - e - th * 0.5f;
                b = new Path();
                b.addRect(x + e, cy - th * 0.55f, x + w - e, y + h, Path.Direction.CW);
                c.save();
                c.clipPath(inside);
                c.drawPath(b, fill(plate));
                c.restore();
                b = null;
        }
        if (b != null) c.drawPath(b, fill(plate));
        p.setColor(color);
        mid(name, cx, cy + size * 0.37f, p);
    }

    /** 组件圆角跟着系统走（安卓 12 起有公开的尺寸），老系统用 20dp */
    static float cornerDp(Context ctx) {
        if (Build.VERSION.SDK_INT >= 31) {
            try {
                float px = ctx.getResources().getDimension(android.R.dimen.system_app_widget_background_radius);
                float dp = px / ctx.getResources().getDisplayMetrics().density;
                if (dp >= 8) return Math.min(28, dp);
            } catch (Throwable ignored) { /* 个别 ROM 没有这个资源 */ }
        }
        return 20;
    }
}
