package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadStayArrivalFactsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingFactsReader
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.ReservationReportingReader
import com.diid.stayflow.booking.application.query.StayArrivalFactsQuery
import com.diid.stayflow.booking.application.result.StayArrivalFactResult
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import java.time.Duration
import java.time.temporal.ChronoUnit

class ReadStayArrivalFactsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingFactsReader,
    private val reservations: ReservationReportingReader,
) : ReadStayArrivalFactsUseCase {
    override fun execute(query: StayArrivalFactsQuery): List<StayArrivalFactResult> =
        bookingOperation {
            if (query.until.isBefore(query.from)) invalidField("until", "until must not be before from")
            if (Duration.between(query.from, query.until) > MAX_SPAN) invalidField("until", "At most ${MAX_SPAN.toDays()} days")
            work.execute {
                val scope = access.system(query.accommodationId, write = false)
                val arriving = bookings.arriving(scope.id, query.from, query.until)
                val admissions = bookings.admissions(scope.id, arriving.map { it.id })
                val booked =
                    arriving.map {
                        StayArrivalFactResult(
                            it.id,
                            null,
                            it.status,
                            it.source,
                            it.createdAt,
                            it.checkInAt,
                            it.nights(admissions[it.id].orEmpty(), scope.accommodation),
                        )
                    }
                val desk =
                    reservations.deskArrivals(scope.id, query.from, query.until).map {
                        val departure = it.checkedOutAt ?: it.expiresAt
                        StayArrivalFactResult(
                            null,
                            it.id,
                            if (it.status == BookingRoomStatus.CHECKED_OUT) "CHECKED_OUT" else "CHECKED_IN",
                            DESK_SOURCE,
                            it.checkedInAt,
                            it.checkedInAt,
                            maxOf(
                                1,
                                ChronoUnit.DAYS
                                    .between(scope.accommodation.dateOf(it.checkedInAt), scope.accommodation.dateOf(departure))
                                    .toInt(),
                            ),
                        )
                    }
                booked + desk
            }
        }

    private companion object {
        val MAX_SPAN: Duration = Duration.ofDays(367)
        const val DESK_SOURCE = "WALKIN"
    }
}
