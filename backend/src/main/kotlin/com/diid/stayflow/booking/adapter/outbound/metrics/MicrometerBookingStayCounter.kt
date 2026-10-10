package com.diid.stayflow.booking.adapter.outbound.metrics

import com.diid.stayflow.booking.application.port.outbound.BookingStayCounter
import com.diid.stayflow.shared.infrastructure.metrics.OperationalMetrics

/** `stayflow_checkins_total` and `stayflow_checkouts_total`, counted after the booking transaction commits. */
class MicrometerBookingStayCounter(
    private val metrics: OperationalMetrics,
) : BookingStayCounter {
    override fun checkedIn() = metrics.checkedIn()

    override fun checkedOut() = metrics.checkedOut()
}
