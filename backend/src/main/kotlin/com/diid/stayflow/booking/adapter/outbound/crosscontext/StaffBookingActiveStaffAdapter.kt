package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingActiveStaff
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.staff.application.query.ReadStaffIdentityContextQuery

/** Shifts are deliberately not read, as for bottleneck alerts: the profile only has to be active. */
class StaffBookingActiveStaffAdapter(
    private val staff: ReadStaffIdentityContextUseCase,
) : BookingActiveStaff {
    override fun ids(
        accommodationId: String,
        staffIds: Set<String>,
    ): Set<String> =
        bookingContext {
            staffIds.filter { staff.execute(ReadStaffIdentityContextQuery(accommodationId, staffId = it))?.active == true }.toSet()
        }
}
