package com.bankmanager.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import java.util.concurrent.Executors

/**
 * Native Android BroadcastReceiver for incoming SMS intents (`SMS_RECEIVED`).
 *
 * Architectural rules enforced here:
 * - Does NOT depend on an active WebView, Activity, or React component.
 * - Uses `goAsync()` with a single background executor to persist minimal SMS envelopes promptly
 *   into the encrypted local queue, then immediately schedules `WorkManager`.
 * - Performs NO financial parsing or heavy computation inline.
 * - NEVER logs SMS body text, sender details, or extracted financial data.
 *
 * NOTE: Not yet compiled or tested on a physical Android device (Android SDK unavailable in sandbox).
 */
class SmsReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) {
            return
        }

        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
        if (messages.isNullOrEmpty()) {
            return
        }

        // Reassemble multipart PDU segments grouped by originating address.
        val groupedBodies = linkedMapOf<String, StringBuilder>()
        val groupedTimestamps = linkedMapOf<String, Long>()

        for (sms in messages) {
            val sender = sms.displayOriginatingAddress ?: sms.originatingAddress ?: continue
            val bodyPart = sms.displayMessageBody ?: sms.messageBody ?: continue
            val ts = sms.timestampMillis.takeIf { it > 0L } ?: System.currentTimeMillis()

            groupedBodies.getOrPut(sender) { StringBuilder() }.append(bodyPart)
            groupedTimestamps.putIfAbsent(sender, ts)
        }

        if (groupedBodies.isEmpty()) {
            return
        }

        val appContext = context.applicationContext
        val pendingResult = goAsync()

        INGEST_EXECUTOR.execute {
            try {
                val ingestionService = SmsIngestionService.getInstance(appContext)
                for ((sender, bodyBuilder) in groupedBodies) {
                    val receivedAt = groupedTimestamps[sender] ?: System.currentTimeMillis()
                    val envelope = SmsEnvelope(
                        deviceMessageId = "live:$receivedAt:${sender.hashCode()}",
                        sender = sender,
                        body = bodyBuilder.toString(),
                        receivedAtEpochMillis = receivedAt,
                        origin = SmsOrigin.LIVE_RECEIVER,
                    )
                    ingestionService.persistAndEnqueue(envelope)
                }
            } finally {
                pendingResult.finish()
            }
        }
    }

    companion object {
        private val INGEST_EXECUTOR = Executors.newSingleThreadExecutor { runnable ->
            Thread(runnable, "bm-sms-ingest").apply { isDaemon = true }
        }
    }
}
