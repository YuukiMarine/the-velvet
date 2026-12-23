package com.pgt.app;

/**
 * 4×2 · 「清单」（V2.7 规格四）：没做完的任务 + 完成进度 + BIG DEAL 倒计时。可压成 4×1、缩到 2×2。
 * 唯一显示任务标题的组件——隐私口径见 widgetSnapshot.ts 文件头的 V2.7 例外说明。
 */
public class VelvetWidgetAgenda extends VelvetWidgetBase {

    @Override
    int which() { return VelvetFaces.AGENDA; }
}
