package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.CheckoutChatStaff
import com.diid.stayflow.booking.application.port.outbound.CheckoutChatStaffDirectory
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.staff.application.query.ReadStaffIdentityContextQuery

class StaffCheckoutChatAdapter(
    private val staff: ReadStaffIdentityContextUseCase,
) : CheckoutChatStaffDirectory {
    override fun read(
        accommodationId: String,
        staffId: String,
    ): CheckoutChatStaff? =
        bookingContext {
            staff.execute(ReadStaffIdentityContextQuery(accommodationId, staffId = staffId))?.let {
                CheckoutChatStaff(it.id, it.name, it.active)
            }
        }
}
