package com.pgt.app;

/**
 * 「日期牌」（第 48 批 b）：首页右上角那块原样贴在壁纸上，透明底、不裁圆角。默认 3×2，能横竖拉。
 * 画法在 VelvetDateFace；时段、影时间、天气放旧了要换样子的时刻和「此刻」是同一套（VelvetWidgetClock）。
 */
public class VelvetWidgetDate extends VelvetWidgetBase {

    @Override
    int which() { return VelvetFaces.DATE; }

    @Override
    int layout() { return R.layout.widget_velvet_bare; }
}
