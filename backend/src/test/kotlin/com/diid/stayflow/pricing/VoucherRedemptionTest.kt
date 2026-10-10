package com.diid.stayflow.pricing

import com.diid.stayflow.pricing.domain.model.Voucher
import com.diid.stayflow.pricing.domain.model.VoucherRedemption
import com.diid.stayflow.pricing.domain.model.VoucherTerms
import com.diid.stayflow.pricing.domain.model.VoucherType
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Instant

/** A room that left loses its share of the voucher; the rooms that stay keep theirs. */
class VoucherRedemptionTest {
    private val now = Instant.parse("2026-09-25T03:00:00Z")
    private val redeemed = VoucherRedemption("r", "hotel", "v", "b", 60, now)

    private fun voucher(
        value: Long = 60,
        minSpend: Long = 0,
    ) = Voucher.rehydrate(
        "v",
        "hotel",
        "CODE",
        VoucherTerms(VoucherType.FIXED, value, 0, minSpend, null, null, 0, true),
        1,
        0,
        now,
        now,
    )

    private fun share(
        subtotal: Long,
        givenUp: Long,
        voucher: Voucher = voucher(),
    ) = voucher.shareFor(subtotal, givenUp, now, true)

    @Test fun `the discount follows the rooms that stay, rounded down`() {
        assertEquals(40, share(200, 100))
        assertEquals(59, share(299, 2))
        assertEquals(0, share(0, 300))
    }

    @Test fun `nothing given up leaves the discount as it was`() {
        assertEquals(60, share(300, 0))
        assertEquals(0, share(0, 0))
    }

    @Test fun `the rooms that left still count towards the minimum spend`() {
        assertEquals(40, share(200, 100, voucher(minSpend = 300)))
        assertEquals(0, share(200, 50, voucher(minSpend = 300)))
    }

    @Test fun `a very large stay does not overflow`() {
        assertEquals(50_000_000_000, share(4_000_000_000_000, 4_000_000_000_000, voucher(100_000_000_000)))
    }

    @Test fun `a room coming back takes its price off what was given up`() {
        val away = redeemed.copy(givenUpSubtotal = 100)
        assertEquals(150, VoucherRedemption.givenUpAfter(away, 50))
        assertEquals(0, VoucherRedemption.givenUpAfter(away, -100))
        // A room given up before the column existed is not owed anything back.
        assertEquals(0, VoucherRedemption.givenUpAfter(redeemed, -100))
        assertEquals(50, VoucherRedemption.givenUpAfter(null, 50))
    }
}
