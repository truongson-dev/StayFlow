package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.ReadStayArrivalFactsUseCase
import com.diid.stayflow.booking.application.query.StayArrivalFactsQuery
import com.diid.stayflow.guest.application.port.inbound.ReadStayGuestFactsUseCase
import com.diid.stayflow.guest.application.query.StayGuestFactsQuery
import com.diid.stayflow.reporting.application.port.outbound.ReportingStayArrivals
import com.diid.stayflow.reporting.application.port.outbound.ReportingStayGuests
import com.diid.stayflow.reporting.domain.model.StayArrivalFact
import com.diid.stayflow.reporting.domain.model.StayGuestFact
import java.time.Instant

class StayArrivalsReportingAdapter(
    private val arrivals: ReadStayArrivalFactsUseCase,
) : ReportingStayArrivals {
    override fun arrivals(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<StayArrivalFact> =
        reportingContext {
            arrivals.execute(StayArrivalFactsQuery(accommodationId, from, until)).map {
                StayArrivalFact(
                    requireNotNull(it.bookingId ?: it.reservationId),
                    it.bookingId == null,
                    it.status,
                    it.source,
                    it.createdAt,
                    it.checkInAt,
                    it.nights,
                )
            }
        }
}

/** Reads only the common data a guest shares (age group, gender, birth year, nationality); the sensitive data stays in Guest. */
class StayGuestsReportingAdapter(
    private val guests: ReadStayGuestFactsUseCase,
) : ReportingStayGuests {
    override fun guests(
        accommodationId: String,
        arrivals: List<StayArrivalFact>,
    ): List<StayGuestFact> =
        reportingContext {
            val bookings =
                arrivals
                    .filterNot { it.desk }
                    .map { it.stayId }
                    .sorted()
                    .chunked(ID_PAGE)
            val desk =
                arrivals
                    .filter { it.desk }
                    .map { it.stayId }
                    .sorted()
                    .chunked(ID_PAGE)
            val queries =
                bookings.map { StayGuestFactsQuery(accommodationId, it.toSet(), emptySet()) } +
                    desk.map { StayGuestFactsQuery(accommodationId, emptySet(), it.toSet()) }
            queries.flatMap { query ->
                guests.execute(query).map {
                    StayGuestFact(requireNotNull(it.bookingId ?: it.reservationId), it.ageGroup, it.gender, it.birthYear, it.nationality)
                }
            }
        }
}
