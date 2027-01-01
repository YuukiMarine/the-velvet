package com.pgt.app;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** 小组件自己取天气：系统每小时左右叫一次（逻辑见 VelvetSky）。onStartJob 在主线程，网络挪到子线程 */
public class VelvetSkyJob extends JobService {

    @Override
    public boolean onStartJob(final JobParameters params) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try { VelvetSky.fetch(getApplicationContext()); } catch (Throwable ignored) { /* 下个小时再说 */ }
                jobFinished(params, false);
            }
        }, "velvet-sky").start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) { return false; }
}
