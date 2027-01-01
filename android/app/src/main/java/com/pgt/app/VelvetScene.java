package com.pgt.app;

import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Shader;

/**
 * 小组件背后的画面（第 41 批 eu）：以前是一块平底加一两样装饰，现在每套皮肤有自己的场景，和 App 里、和今天那张牌是同一个世界。
 *   · 蓝粉：整块沉在水里——顶上是透着光的水面，几道光柱斜着打下来，边上两枚气泡（P3R 的菜单、作者的水下大牌）；
 *   · 黄：右上角斜切进来一块蓝天白云（P4R、作者的黄大牌）；夜里是满天星；
 *   · 红：一颗炸开的大红星垫在日期后面；「今日」右上角空着，天上是红黑相间的弧、底下一排黑白的楼（P5R 的日历页）；
 *   · 自定义：强调色画两道环。
 * 只画底，不碰字：字的位置、手指点的地方都没变。iOS 那份在 VelvetScene.swift，顶点一样。
 */
final class VelvetScene {

    private VelvetScene() { }

    private static Path poly(float... v) {
        Path p = new Path();
        p.moveTo(v[0], v[1]);
        for (int i = 2; i < v.length; i += 2) p.lineTo(v[i], v[i + 1]);
        p.close();
        return p;
    }

    private static Paint fade(float y0, float y1, int a, int b) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setShader(new LinearGradient(0, y0, 0, y1, a, b, Shader.TileMode.CLAMP));
        return p;
    }

    /** 从左到右一道水波：顶上封到画面外，下沿起伏 */
    private static Path swell(float w, float y, float amp, float slip) {
        Path p = new Path();
        p.moveTo(0, -2);
        p.lineTo(w, -2);
        p.lineTo(w, y);
        float step = w / 4;
        for (int i = 3; i >= 0; i--) {
            float a = (float) Math.sin(i * 2.1 + slip) * amp, b = (float) Math.sin(i * 1.3 + slip + 1.4) * amp;
            p.cubicTo(step * (i + 0.66f), y + a, step * (i + 0.33f), y + b, step * i, y + (a + b) * 0.3f);
        }
        p.close();
        return p;
    }

    // ── 蓝粉 ────────────────────────────────────────────────────────────

    static void sea(VelvetPen p) { sea(p, true); }

    /** bubbles = 右下角那两枚气泡；那里要写字的就不画 */
    static void sea(VelvetPen p, boolean bubbles) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H;
        p.c.drawRect(0, 0, W, H, fade(0, H, s.bg, s.deep));
        // 斜插下来的暗柱、透下来的光
        p.c.drawPath(poly(W * 0.86f, 0, W * 1.02f, 0, W * 0.74f, H, W * 0.50f, H), VelvetPen.fill(VelvetSkin.alpha(s.deep, 0.42f)));
        p.c.drawPath(poly(W * 0.40f, 0, W * 0.47f, 0, W * 0.30f, H, W * 0.16f, H), VelvetPen.fill(VelvetSkin.alpha(s.foam, 0.13f)));
        p.c.drawPath(poly(W * 0.56f, 0, W * 0.60f, 0, W * 0.47f, H, W * 0.40f, H), VelvetPen.fill(VelvetSkin.alpha(s.foam, 0.10f)));
        // 水面
        p.c.drawPath(swell(W, 13, 4.6f, 0.4f), VelvetPen.fill(VelvetSkin.alpha(s.foam, 0.20f)));
        p.c.drawPath(swell(W, 5.4f, 3.2f, 2.2f), VelvetPen.fill(VelvetSkin.alpha(s.foam, 0.46f)));
        // 气泡
        if (!bubbles) return;
        float bx = W - 13, by = H - 15;
        p.c.drawCircle(bx, by, 4.2f, VelvetPen.line(VelvetSkin.alpha(s.foam, 0.62f), 1.2f));
        p.c.drawCircle(bx - 9, by - 11, 2.2f, VelvetPen.line(VelvetSkin.alpha(s.foam, 0.62f), 1.1f));
    }

    // ── 黄 ──────────────────────────────────────────────────────────────

    /** 天从哪儿切进来：右上角一块四边形，左边那条斜着 */
    static void sky(VelvetPen p, float from, float low) {
        VelvetSkin s = p.s;
        float W = p.W, H = p.H;
        Path q = poly(from, -2, W + 2, -2, W + 2, low, from + (W - from) * 0.30f, low * 0.86f);
        p.c.save();
        p.c.clipPath(q);
        p.c.drawRect(0, 0, W, low + 2, fade(0, low, s.sky, s.haze));
        if (s.dark) {
            for (int i = 0; i < 16; i++) p.c.drawCircle(from + VelvetPen.jit(5, i) * (W - from), VelvetPen.jit(6, i) * low, 0.5f + VelvetPen.jit(7, i) * 0.9f, VelvetPen.fill(Color.WHITE));
        } else {
            // 两团云：一串圆叠出来，底边平着
            Paint w = VelvetPen.fill(Color.WHITE);
            cloud(p, from + (W - from) * 0.72f, low * 0.86f, (W - from) * 0.30f, w);
            cloud(p, from + (W - from) * 0.34f, low * 0.52f, (W - from) * 0.15f, w);
        }
        p.c.restore();
    }

    static void cloud(VelvetPen p, float cx, float base, float r, Paint w) {
        float[] at = { -0.95f, 0.26f, -0.52f, 0.42f, 0, 0.56f, 0.50f, 0.40f, 0.94f, 0.24f };
        for (int i = 0; i < at.length; i += 2) p.c.drawCircle(cx + at[i] * r, base - at[i + 1] * r * 0.52f, at[i + 1] * r, w);
        p.c.drawRect(cx - r * 1.05f, base - r * 0.10f, cx + r * 1.05f, base + r * 0.16f, w);
    }

    // ── 红 ──────────────────────────────────────────────────────────────

    /** App 里那颗炸开的星（burst.ts 的 STAR） */
    private static final float[] BURST = { -30, -135, 17, -63, 130, -110, 83, -30, 163, 33, 57, 45, 53, 128, -12, 68, -158, 137, -83, 40, -158, -38, -60, -53 };

    static void burst(VelvetPen p, float cx, float cy, float k, float sx, int color) {
        float[] v = new float[BURST.length];
        for (int i = 0; i < v.length; i += 2) { v[i] = cx + BURST[i] * k * sx; v[i + 1] = cy + BURST[i + 1] * k; }
        p.c.drawPath(poly(v), VelvetPen.fill(color));
    }

    /** 右边天上的弧、底下一排楼。base = 楼脚；从 l 画到右边 */
    static void town(VelvetPen p, float l, float base) {
        VelvetSkin s = p.s;
        float W = p.W;
        p.c.save();
        p.c.clipPath(poly(l + 26, -2, W + 2, -2, W + 2, base, l, base));
        float cx = W - 34, cy = base + 78;
        for (int i = 0; i < 5; i++) p.c.drawCircle(cx, cy, 96 + i * 22, VelvetPen.line(s.accent, 11));
        float x = l + 4;
        for (int i = 0; x < W; i++) {
            float w = 9 + VelvetPen.jit(41, i) * 9, h = 8 + VelvetPen.jit(43, i) * VelvetPen.jit(44, i) * 30, top = base - h, lean = (x + w / 2 - cx) * 0.05f;
            int face = i % 3 == 0 ? VelvetSkin.hex("#f4f1ea") : i % 3 == 1 ? VelvetSkin.hex("#a9a6a2") : VelvetSkin.hex("#5b5960"), glass = i % 3 == 2 ? VelvetSkin.hex("#d8d4cc") : VelvetSkin.hex("#1b1a1d");
            p.c.drawPath(poly(x + lean, top, x + w + lean, top, x + w, base, x, base), VelvetPen.fill(face));
            p.c.drawPath(poly(x + w + lean, top, x + w + lean + 2.6f, top + 1.6f, x + w + 2.6f, base, x + w, base), VelvetPen.fill(Color.BLACK));
            for (float y = top + 3; y < base - 2; y += 4.2f) p.c.drawRect(x + 2 + lean * 0.5f, y, x + w - 2 + lean * 0.5f, y + 1.6f, VelvetPen.fill(glass));
            x += w + 2.6f + VelvetPen.jit(47, i) * 2;
        }
        p.c.restore();
    }

    // ── 自定义 ──────────────────────────────────────────────────────────

    static void rings(VelvetPen p) {
        VelvetSkin s = p.s;
        p.c.drawCircle(-6, -10, 96, VelvetPen.fill(s.veil));
        p.c.drawCircle(-6, -10, 104, VelvetPen.line(VelvetSkin.alpha(s.accent, 0.30f), 3));
        p.c.drawCircle(-6, -10, 116, VelvetPen.line(VelvetSkin.alpha(s.accent, 0.14f), 6));
    }
}
