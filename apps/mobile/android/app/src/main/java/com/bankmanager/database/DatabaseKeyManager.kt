package com.bankmanager.database

import android.content.Context
import com.bankmanager.security.AndroidKeyStoreManager
import java.io.File
import java.security.SecureRandom

/**
 * Generates and protects the SQLCipher database encryption key.
 *
 * Security invariants:
 * - A cryptographically random 32-byte (256-bit) key is generated once per device install.
 * - Only the AES-256-GCM Android-Keystore-wrapped ciphertext blob is written to private `noBackupFilesDir`.
 * - Plaintext keys are NEVER stored in SharedPreferences, source code, logs, or ordinary files.
 *
 * NOTE: Not yet compiled or tested on a physical Android device (Android SDK unavailable in sandbox).
 */
class DatabaseKeyManager(private val context: Context) {

    private val keyStoreManager = AndroidKeyStoreManager(context.applicationContext)
    private val wrappedKeyFile = File(context.noBackupFilesDir, WRAPPED_KEY_FILENAME)

    /**
     * Returns the decrypted 32-byte SQLCipher key strictly in memory.
     * Callers should zeroize (`fill(0)`) the returned array immediately after database initialization.
     */
    @Synchronized
    fun getOrCreateDatabaseKey(): ByteArray {
        if (wrappedKeyFile.exists()) {
            val blob = wrappedKeyFile.readBytes()
            return keyStoreManager.decryptFromLocalStorage(blob)
        }

        val rawKey = ByteArray(DATABASE_KEY_BYTES)
        SecureRandom().nextBytes(rawKey)
        val wrappedBlob = keyStoreManager.encryptForLocalStorage(rawKey)

        // Write atomically via temp file inside noBackupFilesDir.
        val tempFile = File(context.noBackupFilesDir, "$WRAPPED_KEY_FILENAME.tmp")
        tempFile.writeBytes(wrappedBlob)
        if (!tempFile.renameTo(wrappedKeyFile)) {
            tempFile.delete()
            rawKey.fill(0)
            throw IllegalStateException("Failed to persist wrapped database key atomically.")
        }

        return rawKey
    }

    companion object {
        private const val WRAPPED_KEY_FILENAME = "bm_db_key.wrapped"
        private const val DATABASE_KEY_BYTES = 32
    }
}
