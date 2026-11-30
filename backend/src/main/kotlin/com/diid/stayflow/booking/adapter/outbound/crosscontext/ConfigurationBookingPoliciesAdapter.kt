package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingPolicies
import com.diid.stayflow.booking.domain.model.BookingHoldPolicy
import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase

/** `booking.hold` and `booking.deposit` of the accommodation; an unreadable policy becomes BOOKING_UNAVAILABLE. */
class ConfigurationBookingPoliciesAdapter(
    private val policies: ReadPmsPoliciesUseCase,
) : BookingPolicies {
    override fun hold(accommodationId: String): BookingHoldPolicy {
        val effective = bookingContext { policies.execute(accommodationId) }
        val hold = effective.bookingHold
        return BookingHoldPolicy(
            hold.holdMinutes,
            effective.cashShiftMode.businessDayClosesAt,
        )
    }

    override fun depositPercent(accommodationId: String) =
        bookingContext { policies.execute(accommodationId) }.bookingDeposit.takeIf { it.enabled }?.percent
}
