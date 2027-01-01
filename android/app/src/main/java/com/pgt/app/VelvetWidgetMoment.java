package com.pgt.app;

import android.content.Context;
import android.graphics.Paint;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

/**
 * 4×2 · 「此刻」（第 47 批 e）：几点、几号、周几、时段、月相或天气。拉矮了是 4×1，拉窄了是 2×2。
 *
 * 底图上没有时间（VelvetSkyFace），时间是一只 TextClock 自己走的：不用每分钟叫醒手机。
 * 四套皮肤各一只（字体、斜度写死在布局里），按皮肤露出一只，位置和字号按底图上留的那块来。
 */
public class VelvetWidgetMoment extends VelvetWidgetBase {

    private static final int[] CLOCKS = { R.id.velvet_clock_p3, R.id.velvet_clock_p4, R.id.velvet_clock_p5, R.id.velvet_clock_plain };

    @Override
    int which() { return VelvetFaces.MOMENT; }

    @Override
    int layout() { return R.layout.widget_velvet_moment; }

    @Override
    void dress(Context ctx, RemoteViews rv, VelvetSnapshot s, VelvetFaces.Box box, float ux, float uy) {
        VelvetSkin skin = VelvetSkin.of(s);
        VelvetSkyFace.Spot q = VelvetSkyFace.spot(skin, box);
        for (int i = 0; i < CLOCKS.length; i++) rv.setViewVisibility(CLOCKS[i], i == skin.kind ? View.VISIBLE : View.GONE);
        int id = CLOCKS[skin.kind];
        float u = Math.min(ux, uy), size = q.size * u;
        rv.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_PX, size);
        rv.setTextColor(id, q.color);
        // 文字那一行的顶到基线有多高，由字体定：拿同一份字量一下，基线才落在图上留的那条线上
        Paint.FontMetricsInt m = VelvetPen.clockFont(ctx, q.face, size).getFontMetricsInt();
        double a = -m.ascent, turn = Math.toRadians(q.turn);
        rv.setViewPadding(R.id.velvet_clock,
            Math.max(0, (int) Math.round(q.x * ux + a * Math.sin(turn))),
            Math.max(0, (int) Math.round(q.base * uy - a * Math.cos(turn))), 0, 0);
    }
}
