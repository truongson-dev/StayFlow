package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingOnShiftStaff
import com.diid.stayflow.staff.application.port.inbound.ReadOnDutyStaffContextUseCase
import java.time.Instant

class StaffBookingOnShiftAdapter(
    private val onDuty: ReadOnDutyStaffContextUseCase,
) : BookingOnShiftStaff {
    override fun ids(
        accommodationId: String,
        now: Instant,
    ): Set<String> = bookingContext { onDuty.execute(accommodationId, now).map { it.id }.toSet() }
}
