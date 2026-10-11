package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.query.VoucherUsageFactsQuery
import com.diid.stayflow.pricing.application.result.VoucherUsageFactResult

/**
 * System read for the vouchers report: redemptions still held, by `redeemed_at` on business dates `[from, to]` of the
 * accommodation (at most 366 days), per voucher. Released redemptions are gone. No actor; joins the caller's
 * transaction.
 */
fun interface ReadVoucherUsageFactsUseCase {
    fun execute(query: VoucherUsageFactsQuery): List<VoucherUsageFactResult>
}
