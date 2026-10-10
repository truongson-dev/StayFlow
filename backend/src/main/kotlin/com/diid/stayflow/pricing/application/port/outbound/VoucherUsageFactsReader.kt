package com.diid.stayflow.pricing.application.port.outbound

import com.diid.stayflow.pricing.application.result.VoucherUsageFactResult
import java.time.Instant

/** Read-only aggregate of `voucher_redemptions`, always filtered by accommodation. */
fun interface VoucherUsageFactsReader {
    /** Redemptions with `from ≤ redeemed_at < to`, ordered by voucher code. */
    fun usage(
        accommodationId: String,
        from: Instant,
        to: Instant,
    ): List<VoucherUsageFactResult>
}
