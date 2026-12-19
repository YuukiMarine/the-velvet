package com.pgt.app;

import android.content.Context;
import android.graphics.Bitmap;

/**
 * 4×2 · 「月历」（第 38 批 g）：当月日历格 + 每天的记录深浅 + 截止日标记，左侧是日期与本月读数。
 * 画面全部交给 VelvetP3（P3R 视觉语言）。只出数字，不显示任何任务标题。
 */
public class VelvetWidgetCalendar extends VelvetWidgetBase {

    @Override
    Bitmap face(Context ctx, VelvetSnapshot s, int wPx, int hPx) {
        return VelvetP3.calendar(ctx, s, wPx, hPx);
    }
}
