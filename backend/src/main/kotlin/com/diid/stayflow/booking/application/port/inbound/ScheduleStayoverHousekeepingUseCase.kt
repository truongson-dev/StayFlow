package com.diid.stayflow.booking.application.port.inbound

/** Returns the number of bookings for which this pass created work. */
fun interface ScheduleStayoverHousekeepingUseCase {
    fun execute(): Int
}
