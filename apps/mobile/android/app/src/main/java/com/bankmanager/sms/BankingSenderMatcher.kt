package com.bankmanager.sms

/**
 * Normalizes SMS sender addresses identically to `@bank-manager/parser`'s normalizeSender()
 * so banking-sender matching remains consistent across Kotlin and TypeScript layers.
 */
object BankingSenderMatcher {
    private const val PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹"
    private const val ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩"

    fun normalizeDigits(input: String): String {
        val sb = StringBuilder(input.length)
        for (ch in input) {
            val faIdx = PERSIAN_DIGITS.indexOf(ch)
            if (faIdx != -1) {
                sb.append(faIdx)
                continue
            }
            val arIdx = ARABIC_DIGITS.indexOf(ch)
            if (arIdx != -1) {
                sb.append(arIdx)
                continue
            }
            sb.append(ch)
        }
        return sb.toString()
    }

    fun normalizeSender(senderRaw: String): String {
        return normalizeDigits(senderRaw)
            .replace(Regex("\\s+"), "")
            .replace(Regex("^\\+98"), "0")
            .trim()
            .uppercase()
    }

    /**
     * Checks whether a normalized sender matches the user-configured or supported allow-list.
     * Returns true when allowList is empty only during explicit user-triggered inbox review;
     * live receivers should prefer an explicit allow-list to avoid persisting personal messages.
     */
    fun isCandidateBankingSender(
        senderRaw: String,
        allowList: Set<String>,
        allowAllWhenEmpty: Boolean = false,
    ): Boolean {
        if (allowList.isEmpty()) {
            return allowAllWhenEmpty
        }
        val normalized = normalizeSender(senderRaw)
        return allowList.any { entry ->
            val candidate = normalizeSender(entry)
            candidate.isNotEmpty() && (normalized == candidate || normalized.endsWith(candidate))
        }
    }
}
