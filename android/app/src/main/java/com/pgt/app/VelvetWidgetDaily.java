package com.pgt.app;

/**
 * 4×2 · 「今日」（PRD_V2.6 §8 规格一）：今天的牌 + 几号 + 任务进度 + 最近的记录。可压成 4×1、拉高到 4×3。
 */
public class VelvetWidgetDaily extends VelvetWidgetBase {

    @Override
    int which() { return VelvetFaces.DAILY; }
}
