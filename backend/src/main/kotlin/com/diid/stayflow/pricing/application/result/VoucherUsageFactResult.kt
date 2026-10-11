package com.diid.stayflow.pricing.application.result

/** `type` is `PERCENT` or `FIXED`; [discount] sums the redeemed discount amounts. */
data class VoucherUsageFactResult(
    val voucherId: String,
    val code: String,
    val type: String,
    val redemptions: Long,
    val discount: Long,
)
