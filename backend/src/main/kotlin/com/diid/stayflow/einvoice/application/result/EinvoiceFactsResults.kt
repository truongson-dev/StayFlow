package com.diid.stayflow.einvoice.application.result

import java.time.Instant
import java.time.LocalDate

data class EinvoiceFactsResult(
    val accommodationId: String,
    val from: LocalDate,
    val to: LocalDate,
    val issued: List<IssuedEinvoiceFactResult>,
    val pending: List<PendingEinvoiceFactResult>,
    val pendingTotal: Long = pending.size.toLong(),
)

/** [issuedOn] is the business date of [issuedAt]. */
data class IssuedEinvoiceFactResult(
    val id: String,
    val issuedAt: Instant,
    val issuedOn: LocalDate,
    val invoiceNo: String?,
    val buyerName: String,
    val baseAmount: Long,
    val vatPercent: Int,
    val vatAmount: Long,
    val total: Long,
)

/** [since] is the last status change. */
data class PendingEinvoiceFactResult(
    val id: String,
    val code: String,
    val status: String,
    val since: Instant,
)
