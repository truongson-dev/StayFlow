package com.diid.stayflow.finance.application.port.outbound

import java.time.Instant

data class ReceivableRefundRecord(
    val id: String,
    val accommodationId: String,
    val debtId: String,
    val billingPaymentId: String,
    val amount: Long,
    val method: String,
    val cashEntryId: String,
    val createdAt: Instant,
)

fun interface ReceivableRefundLedger {
    fun insert(record: ReceivableRefundRecord)
}
