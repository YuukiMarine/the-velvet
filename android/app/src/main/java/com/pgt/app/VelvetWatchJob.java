package com.pgt.app;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** 「后台存活」的一条腿：系统大约每 15 分钟叫一次（第 38 批 ii，见 VelvetWatch） */
public class VelvetWatchJob extends JobService {

    @Override
    public boolean onStartJob(JobParameters params) {
        try { VelvetWatch.check(getApplicationContext(), false); } catch (Throwable ignored) { /* 下一次再来 */ }
        return false; // 一眨眼就做完，没有留在后面的事
    }

    @Override
    public boolean onStopJob(JobParameters params) { return false; }
}
