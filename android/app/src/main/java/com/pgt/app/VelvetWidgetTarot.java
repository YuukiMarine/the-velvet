package com.pgt.app;

/**
 * 2×2 · 「牌与月」（PRD_V2.6 §8 规格二）：今天的牌（App 用哪套牌面就是哪套）+ 月相。
 */
public class VelvetWidgetTarot extends VelvetWidgetBase {

    @Override
    int which() { return VelvetFaces.TAROT; }
}
