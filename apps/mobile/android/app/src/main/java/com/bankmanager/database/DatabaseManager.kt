package com.bankmanager.database

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import com.bankmanager.sms.QueueStatusSnapshot
import net.zetetic.database.sqlcipher.SupportOpenHelperFactory
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteOpenHelper
import java.util.UUID

data class PendingSmsRecord(
    val id: String,
    val senderRaw: String,
    val senderNormalized: String,
    val body: String,
    val receivedAtEpochMillis: Long,
    val attemptCount: Int,
)

/**
 * SQLCipher-encrypted local database manager for native Android SMS ingestion queue.
 *
 * Schema v1 creates durable local-only queue tables so incoming SMS messages captured by
 * `SmsReceiver` survive app kills, parser failures, and WebView suspension without data loss.
 *
 * NOTE: Not yet compiled or tested on a physical Android device (Android SDK unavailable in sandbox).
 * Full domain tables (banks, accounts, transactions, etc.) land in Phase 4.
 */
class DatabaseManager private constructor(private val context: Context) {

    private val keyManager = DatabaseKeyManager(context.applicationContext)
    private var helper: SupportSQLiteOpenHelper? = null

    @Synchronized
    fun openEncryptedDatabase(): SupportSQLiteDatabase {
        helper?.let { return it.writableDatabase }

        System.loadLibrary("sqlcipher")
        val rawKey = keyManager.getOrCreateDatabaseKey()
        val factory: SupportSQLiteOpenHelper.Factory = SupportOpenHelperFactory(rawKey)

        val config = SupportSQLiteOpenHelper.Configuration.builder(context)
            .name(DATABASE_NAME)
            .callback(object : SupportSQLiteOpenHelper.Callback(SCHEMA_VERSION) {
                override fun onConfigure(db: SupportSQLiteDatabase) {
                    db.setForeignKeyConstraintsEnabled(true)
                }

                override fun onCreate(db: SupportSQLiteDatabase) {
                    db.execSQL(CREATE_RAW_SMS_QUEUE_SQL)
                    db.execSQL(CREATE_CONTENT_HASH_INDEX_SQL)
                    db.execSQL(CREATE_STATUS_INDEX_SQL)
                    db.execSQL(CREATE_SMS_METADATA_SQL)
                    applyV2DomainTables(db)
                }

                override fun onUpgrade(
                    db: SupportSQLiteDatabase,
                    oldVersion: Int,
                    newVersion: Int,
                ) {
                    if (oldVersion < 2 && newVersion >= 2) {
                        applyV2DomainTables(db)
                    }
                }
            })
            .build()

        val created = factory.create(config)
        helper = created
        return try {
            created.writableDatabase
        } finally {
            rawKey.fill(0)
        }
    }

    fun insertRawSmsIfAbsent(
        deviceMessageId: String,
        senderRaw: String,
        senderNormalized: String,
        body: String,
        receivedAtEpochMillis: Long,
        origin: String,
        contentHash: String,
    ): Boolean {
        val db = openEncryptedDatabase()
        val now = System.currentTimeMillis()
        val values = ContentValues().apply {
            put("id", UUID.randomUUID().toString())
            put("device_message_id", deviceMessageId)
            put("sender_raw", senderRaw)
            put("sender_normalized", senderNormalized)
            put("body", body)
            put("received_at_ms", receivedAtEpochMillis)
            put("ingested_at_ms", now)
            put("origin", origin)
            put("content_hash", contentHash)
            put("processing_status", STATUS_PENDING)
            put("attempt_count", 0)
            put("updated_at_ms", now)
        }
        val rowId = db.insert(TABLE_RAW_SMS_QUEUE, SQLiteDatabase.CONFLICT_IGNORE, values)
        return rowId != -1L
    }

    fun loadPendingBatch(limit: Int = 50): List<PendingSmsRecord> {
        val db = openEncryptedDatabase()
        val out = mutableListOf<PendingSmsRecord>()
        val query = """
            SELECT id, sender_raw, sender_normalized, body, received_at_ms, attempt_count
            FROM $TABLE_RAW_SMS_QUEUE
            WHERE processing_status IN (?, ?)
            ORDER BY received_at_ms ASC
            LIMIT ?
        """.trimIndent()

        db.query(query, arrayOf(STATUS_PENDING, STATUS_RETRY, limit)).use { cursor ->
            while (cursor.moveToNext()) {
                out.add(
                    PendingSmsRecord(
                        id = cursor.getString(0),
                        senderRaw = cursor.getString(1),
                        senderNormalized = cursor.getString(2),
                        body = cursor.getString(3),
                        receivedAtEpochMillis = cursor.getLong(4),
                        attemptCount = cursor.getInt(5),
                    ),
                )
            }
        }
        return out
    }

    fun markProcessingResult(
        id: String,
        status: String,
        attemptCount: Int,
        lastErrorCode: String? = null,
    ) {
        val db = openEncryptedDatabase()
        val now = System.currentTimeMillis()
        val values = ContentValues().apply {
            put("processing_status", status)
            put("attempt_count", attemptCount)
            put("last_error_code", lastErrorCode)
            put("updated_at_ms", now)
        }
        db.update(TABLE_RAW_SMS_QUEUE, SQLiteDatabase.CONFLICT_NONE, values, "id = ?", arrayOf(id))
    }

    fun recordWorkerRunTimestamp(epochMillis: Long) {
        val db = openEncryptedDatabase()
        val values = ContentValues().apply {
            put("meta_key", META_LAST_WORKER_RUN)
            put("meta_value", epochMillis.toString())
        }
        db.insert(TABLE_SMS_METADATA, SQLiteDatabase.CONFLICT_REPLACE, values)
    }

    fun requeueForProcessing(messageId: String?): Int {
        val db = openEncryptedDatabase()
        val values = ContentValues().apply {
            put("processing_status", STATUS_PENDING)
            put("updated_at_ms", System.currentTimeMillis())
        }
        return if (messageId.isNullOrBlank()) {
            db.update(
                TABLE_RAW_SMS_QUEUE,
                SQLiteDatabase.CONFLICT_NONE,
                values,
                "processing_status IN (?, ?)",
                arrayOf(STATUS_FAILED, STATUS_NEEDS_REVIEW),
            )
        } else {
            db.update(
                TABLE_RAW_SMS_QUEUE,
                SQLiteDatabase.CONFLICT_NONE,
                values,
                "id = ?",
                arrayOf(messageId),
            )
        }
    }

    fun getQueueStatusSnapshot(): QueueStatusSnapshot {
        val db = openEncryptedDatabase()
        val pending = countByStatus(db, arrayOf(STATUS_PENDING, STATUS_RETRY))
        val failed = countByStatus(db, arrayOf(STATUS_FAILED))
        var lastRun: Long? = null

        db.query(
            "SELECT meta_value FROM $TABLE_SMS_METADATA WHERE meta_key = ? LIMIT 1",
            arrayOf(META_LAST_WORKER_RUN),
        ).use { cursor ->
            if (cursor.moveToFirst()) {
                lastRun = cursor.getString(0)?.toLongOrNull()
            }
        }

        return QueueStatusSnapshot(
            pendingCount = pending,
            failedCount = failed,
            lastRunAtEpochMillis = lastRun,
        )
    }

    private fun countByStatus(db: SupportSQLiteDatabase, statuses: Array<String>): Int {
        val placeholders = statuses.joinToString(",") { "?" }
        db.query(
            "SELECT COUNT(*) FROM $TABLE_RAW_SMS_QUEUE WHERE processing_status IN ($placeholders)",
            statuses,
        ).use { cursor ->
            return if (cursor.moveToFirst()) cursor.getInt(0) else 0
        }
    }

    /**
     * Runs SQLite quick_check without altering or destroying user data.
     * Callers must present explicit recovery/backup-restore UI if this returns false.
     */
    fun verifyIntegrityCheck(): Boolean {
        val db = openEncryptedDatabase()
        db.query("PRAGMA quick_check").use { cursor ->
            return cursor.moveToFirst() && cursor.getString(0).equals("ok", ignoreCase = true)
        }
    }

    @Synchronized
    fun closeDatabase() {
        helper?.close()
        helper = null
    }

    companion object {
        const val DATABASE_NAME = "bank_manager_local.db"
        const val SCHEMA_VERSION = 2

        const val TABLE_RAW_SMS_QUEUE = "raw_sms_queue"
        const val TABLE_SMS_METADATA = "sms_ingestion_metadata"
        const val META_LAST_WORKER_RUN = "last_worker_run_ms"

        const val STATUS_PENDING = "PENDING"
        const val STATUS_RETRY = "RETRY"
        const val STATUS_NEEDS_REVIEW = "NEEDS_REVIEW"
        const val STATUS_PARSED = "PARSED"
        const val STATUS_FAILED = "FAILED"

        private val CREATE_RAW_SMS_QUEUE_SQL = """
            CREATE TABLE IF NOT EXISTS $TABLE_RAW_SMS_QUEUE (
                id TEXT PRIMARY KEY NOT NULL,
                device_message_id TEXT NOT NULL,
                sender_raw TEXT NOT NULL,
                sender_normalized TEXT NOT NULL,
                body TEXT NOT NULL,
                received_at_ms INTEGER NOT NULL,
                ingested_at_ms INTEGER NOT NULL,
                origin TEXT NOT NULL,
                content_hash TEXT NOT NULL,
                processing_status TEXT NOT NULL,
                attempt_count INTEGER NOT NULL DEFAULT 0,
                last_error_code TEXT,
                updated_at_ms INTEGER NOT NULL
            )
        """.trimIndent()

        private val CREATE_CONTENT_HASH_INDEX_SQL = """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_raw_sms_content_hash
            ON $TABLE_RAW_SMS_QUEUE (content_hash)
        """.trimIndent()

        private val CREATE_STATUS_INDEX_SQL = """
            CREATE INDEX IF NOT EXISTS idx_raw_sms_status
            ON $TABLE_RAW_SMS_QUEUE (processing_status, received_at_ms)
        """.trimIndent()

        private val CREATE_SMS_METADATA_SQL = """
            CREATE TABLE IF NOT EXISTS $TABLE_SMS_METADATA (
                meta_key TEXT PRIMARY KEY NOT NULL,
                meta_value TEXT NOT NULL
            )
        """.trimIndent()

        private fun applyV2DomainTables(db: SupportSQLiteDatabase) {
            db.execSQL(
                """
                CREATE TABLE IF NOT EXISTS banks (
                    id TEXT PRIMARY KEY NOT NULL,
                    name_fa TEXT NOT NULL,
                    name_en TEXT,
                    code TEXT,
                    sms_senders_json TEXT NOT NULL DEFAULT '[]',
                    is_active INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """.trimIndent(),
            )
            db.execSQL(
                """
                CREATE TABLE IF NOT EXISTS accounts (
                    id TEXT PRIMARY KEY NOT NULL,
                    bank_id TEXT NOT NULL REFERENCES banks(id),
                    title TEXT NOT NULL,
                    type TEXT NOT NULL,
                    currency TEXT NOT NULL CHECK(currency IN ('IRR','IRT')),
                    identifiers_json TEXT NOT NULL DEFAULT '[]',
                    last_sms_observed_balance_irr INTEGER,
                    last_sms_observed_at TEXT,
                    is_disabled INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    deleted_at TEXT
                )
                """.trimIndent(),
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS idx_accounts_bank ON accounts (bank_id)")
            db.execSQL(
                """
                CREATE TABLE IF NOT EXISTS categories (
                    id TEXT PRIMARY KEY NOT NULL,
                    name_fa TEXT NOT NULL,
                    name_en TEXT,
                    kind TEXT NOT NULL,
                    parent_id TEXT,
                    is_system INTEGER NOT NULL DEFAULT 0,
                    sort_order INTEGER NOT NULL DEFAULT 100,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    deleted_at TEXT
                )
                """.trimIndent(),
            )
            db.execSQL(
                """
                CREATE TABLE IF NOT EXISTS transactions (
                    id TEXT PRIMARY KEY NOT NULL,
                    account_id TEXT NOT NULL REFERENCES accounts(id),
                    type TEXT NOT NULL CHECK(type IN ('INCOME','EXPENSE','TRANSFER','REFUND','FEE')),
                    amount INTEGER NOT NULL CHECK(amount > 0),
                    currency TEXT NOT NULL CHECK(currency IN ('IRR','IRT')),
                    normalized_amount_irr INTEGER,
                    transaction_at TEXT NOT NULL,
                    received_at TEXT,
                    category_id TEXT REFERENCES categories(id),
                    description TEXT,
                    reference_number TEXT,
                    deduplication_key TEXT,
                    source TEXT NOT NULL CHECK(source IN ('SMS','MANUAL','FILE')),
                    source_message_id TEXT,
                    parser_version TEXT,
                    confidence TEXT,
                    transfer_group_id TEXT,
                    sms_observed_balance_irr INTEGER,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    deleted_at TEXT
                )
                """.trimIndent(),
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS idx_tx_account_date ON transactions (account_id, transaction_at)")
            db.execSQL("CREATE INDEX IF NOT EXISTS idx_tx_ref ON transactions (account_id, reference_number)")
            db.execSQL("CREATE INDEX IF NOT EXISTS idx_tx_source_msg ON transactions (source_message_id)")
            db.execSQL("CREATE INDEX IF NOT EXISTS idx_tx_transfer_group ON transactions (transfer_group_id)")
            db.execSQL(
                """
                CREATE TABLE IF NOT EXISTS parser_runs (
                    id TEXT PRIMARY KEY NOT NULL,
                    message_id TEXT NOT NULL,
                    parser_id TEXT NOT NULL,
                    parser_version TEXT NOT NULL,
                    status TEXT NOT NULL,
                    confidence TEXT,
                    confidence_score REAL,
                    warnings_json TEXT NOT NULL DEFAULT '[]',
                    errors_json TEXT NOT NULL DEFAULT '[]',
                    produced_transaction_id TEXT,
                    executed_at TEXT NOT NULL
                )
                """.trimIndent(),
            )
            db.execSQL(
                """
                CREATE TABLE IF NOT EXISTS transaction_audits (
                    id TEXT PRIMARY KEY NOT NULL,
                    transaction_id TEXT NOT NULL,
                    action TEXT NOT NULL,
                    actor TEXT NOT NULL,
                    changed_fields_json TEXT NOT NULL DEFAULT '[]',
                    previous_state_json TEXT,
                    next_state_json TEXT,
                    reason TEXT,
                    occurred_at TEXT NOT NULL
                )
                """.trimIndent(),
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS idx_audit_tx ON transaction_audits (transaction_id, occurred_at)")
            db.execSQL(
                """
                CREATE TABLE IF NOT EXISTS import_jobs (
                    id TEXT PRIMARY KEY NOT NULL,
                    source_type TEXT NOT NULL,
                    status TEXT NOT NULL,
                    total_records INTEGER NOT NULL DEFAULT 0,
                    imported_records INTEGER NOT NULL DEFAULT 0,
                    duplicate_records INTEGER NOT NULL DEFAULT 0,
                    failed_records INTEGER NOT NULL DEFAULT 0,
                    started_at TEXT NOT NULL,
                    completed_at TEXT,
                    summary_notes TEXT
                )
                """.trimIndent(),
            )
            db.execSQL(
                """
                CREATE TABLE IF NOT EXISTS backup_history (
                    id TEXT PRIMARY KEY NOT NULL,
                    format_version TEXT NOT NULL,
                    direction TEXT NOT NULL,
                    status TEXT NOT NULL,
                    includes_raw_sms INTEGER NOT NULL DEFAULT 0,
                    record_counts_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    error_code TEXT
                )
                """.trimIndent(),
            )
            db.execSQL(
                """
                CREATE TABLE IF NOT EXISTS app_settings (
                    id TEXT PRIMARY KEY NOT NULL CHECK(id = 'singleton'),
                    locale TEXT NOT NULL,
                    calendar_system TEXT NOT NULL,
                    display_currency TEXT NOT NULL,
                    auto_sms_parsing_enabled INTEGER NOT NULL,
                    include_raw_sms_in_backup_by_default INTEGER NOT NULL DEFAULT 0 CHECK(include_raw_sms_in_backup_by_default = 0),
                    lock_timeout_seconds INTEGER NOT NULL,
                    schema_version INTEGER NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """.trimIndent(),
            )
        }

        @Volatile
        private var instance: DatabaseManager? = null

        fun getInstance(context: Context): DatabaseManager {
            return instance ?: synchronized(this) {
                instance ?: DatabaseManager(context.applicationContext).also { instance = it }
            }
        }
    }
}
