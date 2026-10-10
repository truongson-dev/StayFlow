package com.diid.stayflow.billing.application.port.outbound

fun interface BillingStayStatuses {
    fun read(
        accommodationId: String,
        reservationIds: Set<String>,
    ): Map<String, String>
}
