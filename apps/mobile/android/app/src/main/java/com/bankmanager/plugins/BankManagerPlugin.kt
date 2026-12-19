package com.bankmanager.plugins

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.bankmanager.sms.SmsInboxReader
import com.bankmanager.sms.SmsIngestionService
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.time.Instant

/**
 * Capacitor plugin bridging TypeScript `NativeSmsBridge` calls to native Kotlin SMS ingestion,
 * Android Keystore/SQLCipher queue status, and WorkManager controls.
 *
 * NOTE: Not yet compiled or tested on a physical Android device (Android SDK unavailable in sandbox).
 *
 * Store policy requirement: UI MUST present an explicit Persian pre-permission disclosure dialog
 * explaining local-only processing BEFORE invoking `requestSmsPermissions`.
 */
@CapacitorPlugin(
    name = "BankManagerSms",
    permissions = [
        Permission(
            alias = "sms",
            strings = [
                Manifest.permission.RECEIVE_SMS,
                Manifest.permission.READ_SMS,
            ],
        ),
    ],
)
class BankManagerPlugin : Plugin() {

    private val inboxReader: SmsInboxReader by lazy { SmsInboxReader(context.applicationContext) }
    private val ingestionService: SmsIngestionService by lazy {
        SmsIngestionService.getInstance(context.applicationContext)
    }

    @PluginMethod
    fun getCapabilities(call: PluginCall) {
        val result = JSObject()
        result.put("platform", "ANDROID_NATIVE")
        result.put("supportsLiveSmsCollection", true)
        result.put("supportsHistoricalInboxRead", true)
        result.put("supportsBackgroundProcessing", true)
        result.put(
            "message",
            "پل بومی اندروید (Kotlin + WorkManager) متصل است. وضعیت مجوزها باید پیش از دریافت پیامک بررسی شود.",
        )
        call.resolve(result)
    }

    @PluginMethod
    fun getPermissionStatus(call: PluginCall) {
        call.resolve(buildPermissionEnvelope())
    }

    @PluginMethod
    fun requestSmsPermissions(call: PluginCall) {
        val receiveGranted = isGranted(Manifest.permission.RECEIVE_SMS)
        val readGranted = isGranted(Manifest.permission.READ_SMS)

        if (receiveGranted && readGranted) {
            call.resolve(buildPermissionEnvelope())
            return
        }

        requestPermissionForAlias("sms", call, "onSmsPermissionResult")
    }

    @PermissionCallback
    private fun onSmsPermissionResult(call: PluginCall) {
        val receiveGranted = isGranted(Manifest.permission.RECEIVE_SMS)
        val readGranted = isGranted(Manifest.permission.READ_SMS)

        if (!receiveGranted || !readGranted) {
            val requiresRestricted = isLikelySideloadedOnAndroid14Plus()
            val error = JSObject()
            error.put("ok", false)
            error.put(
                "errorCode",
                if (requiresRestricted) "RESTRICTED_SETTING_REQUIRED" else "PERMISSION_DENIED",
            )
            error.put(
                "errorMessage",
                if (requiresRestricted) {
                    "در اندروید ۱۴/۱۵ برای نصب خارج از مارکت، ابتدا از تنظیمات برنامه گزینه Allow restricted settings را فعال کنید."
                } else {
                    "مجوز دریافت یا خواندن پیامک توسط کاربر اعطا نشد."
                },
            )
            error.put("data", buildPermissionPayload())
            call.resolve(error)
            return
        }

        call.resolve(buildPermissionEnvelope())
    }

    @PluginMethod
    fun readHistoricalInbox(call: PluginCall) {
        if (!isGranted(Manifest.permission.READ_SMS)) {
            val err = JSObject()
            err.put("ok", false)
            err.put("errorCode", "PERMISSION_DENIED")
            err.put("errorMessage", "مجوز READ_SMS فعال نیست.")
            call.resolve(err)
            return
        }

        val sinceIso = call.getString("since")
        val limit = call.getInt("limit") ?: SmsInboxReader.DEFAULT_LIMIT
        val allowListArray = call.getArray("senderAllowList")

        val sinceEpochMs = sinceIso?.let {
            try {
                Instant.parse(it).toEpochMilli()
            } catch (_: Exception) {
                null
            }
        }

        val allowList = mutableSetOf<String>()
        if (allowListArray != null) {
            for (i in 0 until allowListArray.length()) {
                val entry = allowListArray.optString(i)
                if (entry.isNotBlank()) {
                    allowList.add(entry)
                }
            }
        }

        try {
            val envelopes = inboxReader.readAfter(
                sinceEpochMillis = sinceEpochMs,
                limit = limit,
                senderAllowList = allowList,
            )

            val jsonItems = JSArray()
            for (env in envelopes) {
                // Persist idempotently in local encrypted queue as well.
                ingestionService.persistAndEnqueue(env)

                val item = JSObject()
                item.put("deviceMessageId", env.deviceMessageId)
                item.put("sender", env.sender)
                item.put("body", env.body)
                item.put("receivedAt", Instant.ofEpochMilli(env.receivedAtEpochMillis).toString())
                item.put("origin", env.origin.name)
                jsonItems.put(item)
            }

            val response = JSObject()
            response.put("ok", true)
            response.put("data", jsonItems)
            call.resolve(response)
        } catch (e: Exception) {
            val err = JSObject()
            err.put("ok", false)
            err.put("errorCode", "NATIVE_ERROR")
            err.put("errorMessage", e::class.java.simpleName)
            call.resolve(err)
        }
    }

    @PluginMethod
    fun getQueueStatus(call: PluginCall) {
        try {
            val snapshot = ingestionService.getQueueStatus()
            val data = JSObject()
            data.put("pendingCount", snapshot.pendingCount)
            data.put("failedCount", snapshot.failedCount)
            snapshot.lastRunAtEpochMillis?.let {
                data.put("lastRunAt", Instant.ofEpochMilli(it).toString())
            }
            data.put("workerState", if (snapshot.pendingCount > 0) "RUNNING" else "IDLE")

            val response = JSObject()
            response.put("ok", true)
            response.put("data", data)
            call.resolve(response)
        } catch (e: Exception) {
            val err = JSObject()
            err.put("ok", false)
            err.put("errorCode", "NATIVE_ERROR")
            err.put("errorMessage", e::class.java.simpleName)
            call.resolve(err)
        }
    }

    @PluginMethod
    fun triggerManualReprocess(call: PluginCall) {
        val messageId = call.getString("messageId")
        try {
            val enqueued = ingestionService.scheduleManualReprocess(messageId)
            val data = JSObject()
            data.put("enqueued", enqueued)

            val response = JSObject()
            response.put("ok", true)
            response.put("data", data)
            call.resolve(response)
        } catch (e: Exception) {
            val err = JSObject()
            err.put("ok", false)
            err.put("errorCode", "NATIVE_ERROR")
            err.put("errorMessage", e::class.java.simpleName)
            call.resolve(err)
        }
    }

    private fun buildPermissionEnvelope(): JSObject {
        val envelope = JSObject()
        envelope.put("ok", true)
        envelope.put("data", buildPermissionPayload())
        return envelope
    }

    private fun buildPermissionPayload(): JSObject {
        val data = JSObject()
        val aliasState = getPermissionState("sms")
        val restrictedRequired = isLikelySideloadedOnAndroid14Plus() &&
            (!isGranted(Manifest.permission.RECEIVE_SMS) || !isGranted(Manifest.permission.READ_SMS))

        data.put("receiveSms", mapPermissionState(Manifest.permission.RECEIVE_SMS, aliasState, restrictedRequired))
        data.put("readSms", mapPermissionState(Manifest.permission.READ_SMS, aliasState, restrictedRequired))
        data.put("requiresRestrictedSettingsUnlock", restrictedRequired)
        return data
    }

    private fun mapPermissionState(
        permission: String,
        aliasState: PermissionState,
        restrictedRequired: Boolean,
    ): String {
        if (isGranted(permission)) return "GRANTED"
        if (restrictedRequired) return "RESTRICTED_SETTING_REQUIRED"
        return when (aliasState) {
            PermissionState.PROMPT -> "NOT_REQUESTED"
            PermissionState.DENIED -> {
                val canAskAgain = activity?.shouldShowRequestPermissionRationale(permission) ?: false
                if (canAskAgain) "DENIED" else "PERMANENTLY_DENIED"
            }
            else -> "DENIED"
        }
    }

    private fun isGranted(permission: String): Boolean {
        return ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
    }

    /**
     * Heuristic detecting likely sideloaded installs on Android 14/15+ where `RECEIVE_SMS`
     * may be hard-restricted until the user unlocks "Allow restricted settings" in App Info.
     */
    private fun isLikelySideloadedOnAndroid14Plus(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            return false
        }
        val installer = try {
            context.packageManager.getInstallSourceInfo(context.packageName).installingPackageName
        } catch (_: Exception) {
            null
        }
        val trustedStores = setOf(
            "com.android.vending",
            "com.farsitel.bazaar",
            "ir.mservices.market",
        )
        return installer == null || installer !in trustedStores
    }
}
