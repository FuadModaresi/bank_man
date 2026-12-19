package com.bankmanager.workers

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.bankmanager.database.DatabaseManager

/**
 * Durable background `WorkManager` worker processing queued banking SMS messages.
 *
 * Architectural notes:
 * - Executes completely independent of whether the WebView or React UI is open.
 * - Phase 2 marks newly captured messages as `NEEDS_REVIEW` without dropping them so Phase 5's
 *   verified bank-specific parser strategies can process them deterministically later.
 * - Failed database operations retry with exponential backoff up to [MAX_ATTEMPTS].
 *
 * NOTE: Not yet compiled or tested on a physical Android device (Android SDK unavailable in sandbox).
 */
class SmsProcessingWorker(
    appContext: Context,
    workerParams: WorkerParameters,
) : CoroutineWorker(appContext, workerParams) {

    override suspend fun doWork(): Result {
        val db = DatabaseManager.getInstance(applicationContext)
        return try {
            val batch = db.loadPendingBatch(limit = BATCH_SIZE)
            var shouldRetry = false

            for (record in batch) {
                val nextAttempt = record.attemptCount + 1
                try {
                    // Phase 2 PoC preserves raw SMS safely for Phase 5 parser execution.
                    // Never discard or claim parsed financial transactions before Phase 5 parsers exist.
                    db.markProcessingResult(
                        id = record.id,
                        status = DatabaseManager.STATUS_NEEDS_REVIEW,
                        attemptCount = nextAttempt,
                        lastErrorCode = "PARSER_PHASE5_PENDING",
                    )
                } catch (e: Exception) {
                    val terminal = nextAttempt >= MAX_ATTEMPTS
                    db.markProcessingResult(
                        id = record.id,
                        status = if (terminal) DatabaseManager.STATUS_FAILED else DatabaseManager.STATUS_RETRY,
                        attemptCount = nextAttempt,
                        lastErrorCode = e::class.java.simpleName,
                    )
                    if (!terminal) {
                        shouldRetry = true
                    }
                }
            }

            db.recordWorkerRunTimestamp(System.currentTimeMillis())
            if (shouldRetry) Result.retry() else Result.success()
        } catch (_: Exception) {
            if (runAttemptCount >= MAX_ATTEMPTS) Result.failure() else Result.retry()
        }
    }

    companion object {
        const val UNIQUE_WORK_NAME = "bank_manager_sms_processing"
        const val WORK_TAG = "bm_sms_worker"
        private const val BATCH_SIZE = 50
        private const val MAX_ATTEMPTS = 5
    }
}
