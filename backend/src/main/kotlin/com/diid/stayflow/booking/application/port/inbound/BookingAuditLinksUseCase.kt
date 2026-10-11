package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.BookingAuditLinksResult

/** Internal scoped facts for audit capture. Caller already authorized and owns the transaction. */
fun interface BookingAuditLinksUseCase {
    fun execute(
        accommodationId: String,
        bookingId: String,
    ): BookingAuditLinksResult?
}
