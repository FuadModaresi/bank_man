package com.bankmanager.sms

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.provider.Telephony
import androidx.core.content.ContextCompat

enum class SmsOrigin {
    LIVE_RECEIVER,
    INBOX_IMPORT,
}

data class SmsEnvelope(
    val deviceMessageId: String,
    val sender: String,
    val body: String,
    val receivedAtEpochMillis: Long,
    val origin: SmsOrigin,
)

/**
 * Reads historical SMS messages strictly after explicit user disclosure and runtime `READ_SMS` consent.
 *
 * Applies minimal projection (`_ID`, `ADDRESS`, `BODY`, `DATE`), optional sender allow-list filtering,
 * timestamp cursoring, and hard pagination limits so personal conversations are not needlessly loaded.
 *
 * NOTE: Not yet compiled or tested on a physical Android device (Android SDK unavailable in sandbox).
 */
class SmsInboxReader(private val context: Context) {

    fun hasReadSmsPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.READ_SMS,
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun readAfter(
        sinceEpochMillis: Long? = null,
        limit: Int = DEFAULT_LIMIT,
        senderAllowList: Set<String> = emptySet(),
    ): List<SmsEnvelope> {
        if (!hasReadSmsPermission()) {
            throw SecurityException("READ_SMS permission has not been granted by the user.")
        }

        val safeLimit = limit.coerceIn(1, MAX_LIMIT)
        val projection = arrayOf(
            Telephony.Sms.Inbox._ID,
            Telephony.Sms.Inbox.ADDRESS,
            Telephony.Sms.Inbox.BODY,
            Telephony.Sms.Inbox.DATE,
        )

        val selection: String?
        val selectionArgs: Array<String>?
        if (sinceEpochMillis != null && sinceEpochMillis > 0L) {
            selection = "${Telephony.Sms.Inbox.DATE} >= ?"
            selectionArgs = arrayOf(sinceEpochMillis.toString())
        } else {
            selection = null
            selectionArgs = null
        }

        val sortOrder = "${Telephony.Sms.Inbox.DATE} DESC"
        val results = mutableListOf<SmsEnvelope>()

        context.contentResolver.query(
            Telephony.Sms.Inbox.CONTENT_URI,
            projection,
            selection,
            selectionArgs,
            sortOrder,
        )?.use { cursor ->
            val idIdx = cursor.getColumnIndexOrThrow(Telephony.Sms.Inbox._ID)
            val addrIdx = cursor.getColumnIndexOrThrow(Telephony.Sms.Inbox.ADDRESS)
            val bodyIdx = cursor.getColumnIndexOrThrow(Telephony.Sms.Inbox.BODY)
            val dateIdx = cursor.getColumnIndexOrThrow(Telephony.Sms.Inbox.DATE)

            while (cursor.moveToNext() && results.size < safeLimit) {
                val sender = cursor.getString(addrIdx) ?: continue
                if (!BankingSenderMatcher.isCandidateBankingSender(
                        senderRaw = sender,
                        allowList = senderAllowList,
                        allowAllWhenEmpty = true,
                    )
                ) {
                    continue
                }

                val id = cursor.getLong(idIdx)
                val body = cursor.getString(bodyIdx) ?: continue
                val dateMs = cursor.getLong(dateIdx)

                results.add(
                    SmsEnvelope(
                        deviceMessageId = "inbox:$id",
                        sender = sender,
                        body = body,
                        receivedAtEpochMillis = dateMs,
                        origin = SmsOrigin.INBOX_IMPORT,
                    ),
                )
            }
        }

        return results
    }

    companion object {
        const val DEFAULT_LIMIT = 200
        const val MAX_LIMIT = 1000
    }
}
