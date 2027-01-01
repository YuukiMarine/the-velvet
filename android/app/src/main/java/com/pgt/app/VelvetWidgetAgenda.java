package com.pgt.app;

import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;

/**
 * 4×2 · 「清单」（V2.7 规格四）：没做完的任务 + 完成进度 + BIG DEAL 倒计时。可压成 4×1、缩到 2×2，拉高多放几条。
 * 唯一显示任务标题的组件——隐私口径见 widgetSnapshot.ts 文件头的 V2.7 例外说明。
 *
 * 【在桌面上直接勾】（第 38 批 jj）图上盖着两列看不见的格子（widget_velvet_agenda.xml）：左边一列是勾选框，
 * 右边一列是刚勾完那几秒的「撤回」。每行摆在哪和画的时候用同一份 VelvetListFace.Rows，永远对得上。
 * 点了交给 VelvetTickReceiver；BIG DEAL 按步骤走，不在这里勾，点它和点标题一样打开 App。
 */
public class VelvetWidgetAgenda extends VelvetWidgetBase {

    private static final int[] TICKS = {
        R.id.velvet_t0, R.id.velvet_t1, R.id.velvet_t2, R.id.velvet_t3, R.id.velvet_t4, R.id.velvet_t5,
        R.id.velvet_t6, R.id.velvet_t7, R.id.velvet_t8, R.id.velvet_t9, R.id.velvet_t10, R.id.velvet_t11,
    };
    private static final int[] UNDOS = {
        R.id.velvet_u0, R.id.velvet_u1, R.id.velvet_u2, R.id.velvet_u3, R.id.velvet_u4, R.id.velvet_u5,
        R.id.velvet_u6, R.id.velvet_u7, R.id.velvet_u8, R.id.velvet_u9, R.id.velvet_u10, R.id.velvet_u11,
    };

    @Override
    int which() { return VelvetFaces.AGENDA; }

    @Override
    int layout() { return R.layout.widget_velvet_agenda; }

    @Override
    void dress(Context ctx, RemoteViews rv, VelvetSnapshot s, VelvetFaces.Box box, float ux, float uy) {
        VelvetListFace.Rows g = VelvetListFace.Rows.of(s, box);
        int shown = s.present && s.agendaKnown ? Math.min(g.shown, TICKS.length) : 0;
        rv.setViewVisibility(R.id.velvet_ticks, shown > 0 ? View.VISIBLE : View.GONE);
        rv.setViewVisibility(R.id.velvet_undos, shown > 0 ? View.VISIBLE : View.GONE);
        if (shown == 0) return;
        int top = Math.round(g.top * uy), foot = Math.round((box.H - g.top - g.pitch * shown) * uy);
        rv.setViewPadding(R.id.velvet_ticks, 0, top, Math.round((box.W - g.x0 - VelvetListFace.Rows.TICK_W) * ux), foot);
        rv.setViewPadding(R.id.velvet_undos, Math.round((g.x1 - VelvetListFace.Rows.UNDO_W) * ux), top, 0, foot);
        for (int i = 0; i < TICKS.length; i++) {
            if (i >= shown) {
                rv.setViewVisibility(TICKS[i], View.GONE);
                rv.setViewVisibility(UNDOS[i], View.GONE);
                continue;
            }
            VelvetSnapshot.AgendaItem it = s.agendaItems[i];
            boolean can = it.id.length() > 0, fresh = it.ticked || it.bumped;
            // 藏起来（INVISIBLE）不是收掉：收掉的话下面几行会往上顶
            rv.setViewVisibility(TICKS[i], can ? View.VISIBLE : View.INVISIBLE);
            rv.setViewVisibility(UNDOS[i], fresh ? View.VISIBLE : View.INVISIBLE);
            if (can) {
                // 勾完了还停在原地的：再点一下框，和点「撤回」一样
                rv.setOnClickPendingIntent(TICKS[i], it.ticked ? VelvetTickReceiver.undo(ctx, it.tick) : VelvetTickReceiver.tick(ctx, it.id));
                rv.setContentDescription(TICKS[i], (it.ticked ? "撤回：" : it.target > 1 ? "加一次：" : "勾掉：") + it.title);
            }
            if (fresh) {
                rv.setOnClickPendingIntent(UNDOS[i], VelvetTickReceiver.undo(ctx, it.tick));
                rv.setContentDescription(UNDOS[i], "撤回：" + it.title);
            }
        }
    }
}
