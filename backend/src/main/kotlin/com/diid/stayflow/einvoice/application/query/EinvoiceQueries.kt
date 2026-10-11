package com.diid.stayflow.einvoice.application.query

/** [status] is one of the invoice statuses or null for all; [page] from 0, [size] 1–100. */
data class ListEinvoicesQuery(
    val accommodationId: String,
    val status: String?,
    val page: Int,
    val size: Int,
)

data class EinvoiceQuery(
    val accommodationId: String,
    val id: String,
)

data class AccommodationEinvoiceQuery(
    val accommodationId: String,
)
