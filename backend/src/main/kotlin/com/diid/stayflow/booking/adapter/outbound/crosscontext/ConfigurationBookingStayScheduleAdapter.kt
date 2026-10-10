package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingStaySchedule
import com.diid.stayflow.booking.application.port.outbound.BookingStayTimes
import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase

class ConfigurationBookingStayScheduleAdapter(
    private val policies: ReadPmsPoliciesUseCase,
) : BookingStaySchedule {
    override fun read(accommodationId: String): BookingStayTimes =
        bookingContext { policies.execute(accommodationId).stayCheckInOut }.let { BookingStayTimes(it.checkIn, it.checkOut) }
}
