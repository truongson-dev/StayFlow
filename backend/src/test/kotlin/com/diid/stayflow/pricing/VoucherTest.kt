package com.diid.stayflow.pricing

import com.diid.stayflow.pricing.domain.exception.PricingFailure
import com.diid.stayflow.pricing.domain.model.Voucher
import com.diid.stayflow.pricing.domain.model.VoucherTerms
import com.diid.stayflow.pricing.domain.model.VoucherType
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class VoucherTest {
    private val now = Instant.parse("2026-10-01T03:00:00Z")

    private fun terms(
        type: VoucherType = VoucherType.PERCENT,
        value: Long = 10,
        maxDiscount: Long = 0,
        minSpend: Long = 0,
        validFrom: Instant? = null,
        validTo: Instant? = null,
        quota: Int = 0,
        isActive: Boolean = true,
    ) = VoucherTerms(type, value, maxDiscount, minSpend, validFrom, validTo, quota, isActive)

    private fun voucher(
        terms: VoucherTerms = terms(),
        usedCount: Int = 0,
        version: Long = 0,
    ) = Voucher.rehydrate("v1", "a1", "SUMMER", terms, usedCount, version, now, now)

    private fun failure(block: () -> Unit) = assertThrows(PricingFailure::class.java, block)

    @Test fun `percent discounts round half up and respect the cap`() {
        assertEquals(123_457, voucher().discountFor(1_234_565, now, false))
        assertEquals(123_456, voucher().discountFor(1_234_564, now, false))
        assertEquals(100_000, voucher(terms(maxDiscount = 100_000)).discountFor(1_234_565, now, false))
        assertEquals(0, voucher().discountFor(0, now, false))
        assertEquals(1_000, voucher(terms(value = 100)).discountFor(1_000, now, false))
    }

    @Test fun `fixed discounts are capped by max discount and never exceed the subtotal`() {
        assertEquals(80_000, voucher(terms(VoucherType.FIXED, 80_000)).discountFor(1_000_000, now, false))
        assertEquals(50_000, voucher(terms(VoucherType.FIXED, 80_000, maxDiscount = 50_000)).discountFor(1_000_000, now, false))
        assertEquals(1_500_000, voucher(terms(VoucherType.FIXED, 2_000_000)).discountFor(1_500_000, now, false))
    }

    @Test fun `checks run in the DiPMS order`() {
        val everythingWrong = terms(isActive = false, validFrom = now.plusSeconds(1), quota = 1, minSpend = 10)
        assertEquals("PRICING_VOUCHER_INACTIVE", failure { voucher(everythingWrong, 5).discountFor(1, now, false) }.code)
        val notStarted = failure { voucher(terms(validFrom = now.plusSeconds(1), quota = 1), 5).discountFor(1, now, false) }
        assertEquals("PRICING_VOUCHER_NOT_STARTED", notStarted.code)
        assertEquals(mapOf("code" to "SUMMER", "validFrom" to "2026-10-01T03:00:01Z"), notStarted.params)
        val expired = failure { voucher(terms(validTo = now.minusMillis(1), quota = 1), 5).discountFor(1, now, false) }
        assertEquals("PRICING_VOUCHER_EXPIRED", expired.code)
        assertEquals("2026-10-01T02:59:59.999Z", expired.params["validTo"])
        val quota = failure { voucher(terms(quota = 1, minSpend = 10), 1).discountFor(1, now, false) }
        assertEquals("PRICING_VOUCHER_QUOTA_EXCEEDED", quota.code)
        assertEquals(1, quota.params["quota"])
        val spend = failure { voucher(terms(minSpend = 500_000)).discountFor(499_999, now, false) }
        assertEquals("PRICING_VOUCHER_MIN_SPEND", spend.code)
        assertEquals(500_000L, spend.params["minSpend"])
    }

    @Test fun `validity boundaries and minimum spend are inclusive`() {
        assertEquals(1_000, voucher(terms(validFrom = now, validTo = now, minSpend = 10_000)).discountFor(10_000, now, false))
    }

    @Test fun `quota zero is unlimited and the booking's own redemption is excluded`() {
        assertEquals(100, voucher(terms(quota = 0), 10_000).discountFor(1_000, now, false))
        assertEquals(100, voucher(terms(quota = 2), 1).discountFor(1_000, now, false))
        assertEquals("PRICING_VOUCHER_QUOTA_EXCEEDED", failure { voucher(terms(quota = 2), 2).discountFor(1_000, now, false) }.code)
        assertEquals(100, voucher(terms(quota = 2), 2).discountFor(1_000, now, true))
    }

    @Test fun `a booking re-pricing its own voucher keeps it past status, window and quota but not below minimum spend`() {
        // Deactivated, expired and over a lowered quota: the booking keeps the discount it was promised.
        val lapsed = voucher(terms(isActive = false, validTo = now.minusSeconds(1), quota = 1, minSpend = 500_000), 3)
        assertEquals(60_000, lapsed.discountFor(600_000, now, true))
        assertEquals(50_000, lapsed.discountFor(500_000, now, true))
        assertEquals(1_000, voucher(terms(validFrom = now.plusSeconds(1))).discountFor(10_000, now, true))
        // A stay shrunk below the minimum spend earns nothing, without failing the edit.
        assertEquals(0, lapsed.discountFor(499_999, now, true))
        assertEquals(0, voucher(terms(VoucherType.FIXED, 80_000, minSpend = 1_000_000)).discountFor(999_999, now, true))
        assertEquals(80_000, voucher(terms(VoucherType.FIXED, 80_000, minSpend = 1_000_000)).discountFor(1_000_000, now, true))
        // Caps still hold.
        assertEquals(20_000, voucher(terms(maxDiscount = 20_000), 3).discountFor(600_000, now, true))
        assertEquals(0, voucher().discountFor(0, now, true))
        // A booking applying the same lapsed voucher for the first time is refused as before.
        assertEquals("PRICING_VOUCHER_INACTIVE", failure { lapsed.discountFor(600_000, now, false) }.code)
        assertEquals("subtotal", failure { lapsed.discountFor(-1, now, true) }.params["field"])
    }

    @Test fun `terms validate values and windows`() {
        assertEquals("value", failure { terms(value = 101) }.params["field"])
        assertEquals("value", failure { terms(value = 0) }.params["field"])
        assertEquals(101, terms(VoucherType.FIXED, 101).value)
        assertEquals("maxDiscount", failure { terms(maxDiscount = -1) }.params["field"])
        assertEquals("minSpend", failure { terms(minSpend = -1) }.params["field"])
        assertEquals("quota", failure { terms(quota = -1) }.params["field"])
        assertEquals("validTo", failure { terms(validFrom = now, validTo = now.minusMillis(1)) }.params["field"])
        assertEquals("subtotal", failure { voucher().discountFor(-1, now, false) }.params["field"])
    }

    @Test fun `codes are normalized upper case and generated per business year`() {
        assertEquals("SUMMER_26", Voucher.normalizeCode("  summer_26 "))
        for (bad in listOf("A", "-AB", "HAS SPACE", "Đ1", "X".repeat(41))) {
            assertEquals("code", failure { Voucher.normalizeCode(bad) }.params["field"], bad)
        }
        assertEquals("V26-", Voucher.generatedPrefix(2026))
        assertEquals("V26-0007", Voucher.generatedCode(2026, 7))
        assertEquals("V26-12345", Voucher.generatedCode(2026, 12_345))
        assertEquals("V00-0001", Voucher.generatedCode(2100, 1))
    }

    @Test fun `operator edits are versioned while usage is not`() {
        val stale = failure { voucher(version = 3).revise(terms(value = 20), 2, now) }
        assertEquals("PRICING_STALE_VERSION", stale.code)
        assertEquals(3L, stale.params["version"])
        val revised = voucher(version = 3).revise(terms(value = 20), 3, now.plusSeconds(5))
        assertEquals(4, revised.version)
        assertEquals(20, revised.terms.value)
        assertEquals(now.plusSeconds(5), revised.updatedAt)
        val used = voucher(version = 3).redeemed(now)
        assertEquals(1, used.usedCount)
        assertEquals(3, used.version)
        assertEquals(0, used.released(now).usedCount)
        assertEquals(0, used.released(now).released(now).usedCount)
    }
}
