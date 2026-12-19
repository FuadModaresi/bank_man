package com.bankmanager.sms

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * JVM unit test verifying sender normalization parity with `@bank-manager/parser`.
 * Execute on a workstation/CI runner with JDK 17+ and Android SDK via `./gradlew testDebugUnitTest`.
 */
class BankingSenderMatcherTest {

    @Test
    fun normalizesPersianArabicAndCountryPrefixDigits() {
        assertEquals("030000000", BankingSenderMatcher.normalizeSender("+۹۸ 3000 0000"))
        assertEquals("0982000", BankingSenderMatcher.normalizeSender("+٩٨ 2000".replace(" ", "")))
        assertEquals("SYNTH_BANK", BankingSenderMatcher.normalizeSender(" synth_bank "))
    }

    @Test
    fun matchesAllowListUsingNormalizedSuffix() {
        val allowList = setOf("30000000", "SYNTH_BANK")
        assertTrue(BankingSenderMatcher.isCandidateBankingSender("+9830000000", allowList))
        assertTrue(BankingSenderMatcher.isCandidateBankingSender("synth_bank", allowList))
        assertFalse(BankingSenderMatcher.isCandidateBankingSender("+989120000000", allowList))
    }

    @Test
    fun computesDeterministicMinuteBucketContentHash() {
        val t1 = 1_766_059_200_000L // exact minute boundary
        val t2 = t1 + 15_000L       // 15s later, same bucket
        val t3 = t1 + 65_000L       // next minute bucket

        val h1 = SmsIngestionService.computeContentHash("SYNTH", "msg body", t1)
        val h2 = SmsIngestionService.computeContentHash("SYNTH", "msg body", t2)
        val h3 = SmsIngestionService.computeContentHash("SYNTH", "msg body", t3)

        assertEquals(h1, h2)
        assertFalse(h1 == h3)
    }
}
