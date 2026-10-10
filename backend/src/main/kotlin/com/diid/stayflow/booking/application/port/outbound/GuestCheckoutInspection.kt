package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.domain.model.InspectionOutcome

/** Read-only inspection fact of the guest's own stay. */
fun interface GuestCheckoutInspection {
    fun read(
        accommodationId: String,
        reservationId: String,
    ): InspectionOutcome?
}
