package com.bankmanager.sms

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import com.bankmanager.database.DatabaseManager
import com.bankmanager.workers.SmsProcessingWorker
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

data class QueueStatusSnapshot(
    val pendingCount: Int,
    val failedCount: Int,
    val lastRunAtEpochMillis: Long?,
)

/**
 * Coordinates idempotent local ingestion of banking SMS envelopes into the encrypted SQLCipher queue
 * and schedules durable background processing via `WorkManager`.
 *
 * Never drops failed messages: failed processing keeps the row with `FAILED` status and increments
 * `attempt_count` so users can safely inspect and manually reprocess later.
 *
 * NOTE: Not yet compiled or tested on a physical Android device (Android SDK unavailable in sandbox).
 */
class SmsIngestionService private constructor(private val appContext: Context) {

    private val databaseManager: DatabaseManager by lazy {
        DatabaseManager.getInstance(appContext)
    }

    /**
     * Persists a single SMS envelope idempotently (by SHA-256 content hash) and schedules processing.
     * Returns true if newly enqueued, false if skipped as an exact duplicate.
     */
    fun persistAndEnqueue(envelope: SmsEnvelope): Boolean {
        val senderNormalized = BankingSenderMatcher.normalizeSender(envelope.sender)
        val contentHash = computeContentHash(
            senderNormalized = senderNormalized,
            body = envelope.body,
            receivedAtEpochMillis = envelope.receivedAtEpochMillis,
        )

        val inserted = databaseManager.insertRawSmsIfAbsent(
            deviceMessageId = envelope.deviceMessageId,
            senderRaw = envelope.sender,
            senderNormalized = senderNormalized,
            body = envelope.body,
            receivedAtEpochMillis = envelope.receivedAtEpochMillis,
            origin = envelope.origin.name,
            contentHash = contentHash,
        )

        if (inserted) {
            scheduleProcessingWorker()
        }
        return inserted
    }

    fun getQueueStatus(): QueueStatusSnapshot {
        return databaseManager.getQueueStatusSnapshot()
    }

    fun scheduleManualReprocess(messageId: String? = null): Int {
        val count = databaseManager.requeueForProcessing(messageId)
        if (count > 0) {
            scheduleProcessingWorker()
        }
        return count
    }

    fun scheduleProcessingWorker() {
        val request = OneTimeWorkRequestBuilder<SmsProcessingWorker>()
            .setBackoffCriteria(
                BackoffPolicy.EXPONENTIAL,
                30,
                TimeUnit.SECONDS,
            )
            .addTag(SmsProcessingWorker.WORK_TAG)
            .build()

        WorkManager.getInstance(appContext).enqueueUniqueWork(
            SmsProcessingWorker.UNIQUE_WORK_NAME,
            ExistingWorkPolicy.APPEND_OR_REPLACE,
            request,
        )
    }

    companion object {
        @Volatile
        private var instance: SmsIngestionService? = null

        fun getInstance(context: Context): SmsIngestionService {
            return instance ?: synchronized(this) {
                instance ?: SmsIngestionService(context.applicationContext).also { instance = it }
            }
        }

        /**
         * Buckets reception timestamp to the nearest 60-second window so carrier redeliveries
         * producing identical text within one minute deduplicate cleanly without hiding legitimate
         * repeated payments received later.
         */
        fun computeContentHash(
            senderNormalized: String,
            body: String,
            receivedAtEpochMillis: Long,
        ): String {
            val minuteBucket = receivedAtEpochMillis / 60_000L
            val canonical = "$senderNormalized|$minuteBucket|${body.trim()}"
            val digest = MessageDigest.getInstance("SHA-256").digest(canonical.toByteArray(Charsets.UTF_8))
            return digest.joinToString("") { byte -> "%02x".format(byte) }
        }
    }
}
