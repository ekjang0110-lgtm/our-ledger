package app.ourledger.notif;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** 인터넷이 다시 될 때 대기열을 보낸다. */
public class FlushJob extends JobService {
    @Override public boolean onStartJob(final JobParameters params) {
        Sender.flushAsync(this, () -> jobFinished(params, false));
        return true;
    }
    @Override public boolean onStopJob(JobParameters params) { return true; }
}
