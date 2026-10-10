package com.diid.stayflow.booking.application.result

/** Money in VND; paid is net of refunds, balance positive means collect and negative means credit to refund. */
data class BookingEditPreviewResult(
    val version: Long,
    val currentTotal: Long,
    val proposedTotal: Long,
    val paid: Long,
    val balance: Long,
    val vat: Long,
    val confirmationToken: String,
)
