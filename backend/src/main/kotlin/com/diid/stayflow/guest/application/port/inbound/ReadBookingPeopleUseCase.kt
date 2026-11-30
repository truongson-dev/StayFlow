package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.query.BookingPeopleQuery
import com.diid.stayflow.guest.application.result.ReservationPersonResult

/** Internal Booking integration; joins the caller transaction. */
fun interface ReadBookingPeopleUseCase {
    fun execute(query: BookingPeopleQuery): List<ReservationPersonResult>
}
