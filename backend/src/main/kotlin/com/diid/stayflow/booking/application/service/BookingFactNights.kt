package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingFactRecord
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingStayObservation
import com.diid.stayflow.booking.domain.service.BookingStayReporting
import java.time.temporal.ChronoUnit

/**
 * The nights a booking sold, for every system read of booking facts: the accepted admitted-room nights, else the
 * commercial schedule or quote. A same-date DAY or an after-midnight OVERNIGHT stay still sold a night.
 */
internal fun BookingFactRecord.nights(
    admissions: List<BookingStayObservation>,
    accommodation: BookingAccommodation,
): Int =
    BookingStayReporting.summarize(admissions, checkOutAt, accommodation)?.nights
        ?: maxOf(ChronoUnit.DAYS.between(accommodation.dateOf(checkInAt), accommodation.dateOf(checkOutAt)).toInt(), pricedNights)
