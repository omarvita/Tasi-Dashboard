package com.omarvita.tasi

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/** Runs the check about every two hours; Android restarts it by itself after a reboot. */
class CheckWorker(c: Context, p: WorkerParameters) : Worker(c, p) {
    override fun doWork(): Result = try { Checker.run(applicationContext); Result.success() } catch (e: Exception) {
        Store.setStatus(applicationContext, "Last check failed: ${e.message ?: e.javaClass.simpleName}")
        if (runAttemptCount < 3) Result.retry() else Result.success()
    }

    companion object {
        private val online = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        fun schedule(c: Context) = WorkManager.getInstance(c).enqueueUniquePeriodicWork("check", ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequest.Builder(CheckWorker::class.java, 2, TimeUnit.HOURS).setConstraints(online).build())
        fun now(c: Context) = WorkManager.getInstance(c).enqueueUniqueWork("check-now", ExistingWorkPolicy.REPLACE, OneTimeWorkRequest.Builder(CheckWorker::class.java).setConstraints(online).build())
    }
}
