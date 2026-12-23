package com.pgt.app;

/**
 * 4×2 · 「征途」（PRD_V2.6 §8 规格三）：连续天数 + 今天的牌 + 宣告卡进度。可压成 4×1、拉高到 4×3。
 */
public class VelvetWidgetJourney extends VelvetWidgetBase {

    @Override
    int which() { return VelvetFaces.JOURNEY; }
}
