package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.ReadBookingAttentionFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadOccupancyFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadOverdueStayFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationHistoryCoverageUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationRevenueAccountsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomTypeOccupancyFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStayRevenueFactsUseCase
import com.diid.stayflow.booking.application.query.BookingFactsQuery
import com.diid.stayflow.booking.application.query.OccupancyFactsQuery
import com.diid.stayflow.booking.application.query.OverdueStayFactsQuery
import com.diid.stayflow.booking.application.query.ReservationRevenueAccountsQuery
import com.diid.stayflow.reporting.application.port.outbound.ReportingBookings
import com.diid.stayflow.reporting.domain.model.BookingAttentionFact
import com.diid.stayflow.reporting.domain.model.InHouseBookingFact
import com.diid.stayflow.reporting.domain.model.OccupancyDayFact
import com.diid.stayflow.reporting.domain.model.RevenueAccountFact
import com.diid.stayflow.reporting.domain.model.RoomBookingFact
import com.diid.stayflow.reporting.domain.model.RoomTypeNightsFact
import com.diid.stayflow.reporting.domain.model.StayHistoryCoverage
import com.diid.stayflow.reporting.domain.model.StayRevenueFact
import java.time.Instant
import java.time.LocalDate

class BookingReportingAdapter(
    private val occupancy: ReadOccupancyFactsUseCase,
    private val roomTypeOccupancy: ReadRoomTypeOccupancyFactsUseCase,
    private val bookings: ReadBookingFactsUseCase,
    private val roomBookings: ReadRoomBookingFactsUseCase,
    private val stayRevenue: ReadStayRevenueFactsUseCase,
    private val overdueStays: ReadOverdueStayFactsUseCase,
    private val nativeAccounts: ReadReservationRevenueAccountsUseCase,
    private val history: ReadReservationHistoryCoverageUseCase,
    private val attention: ReadBookingAttentionFactsUseCase,
) : ReportingBookings {
    override fun occupancy(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<OccupancyDayFact> =
        reportingContext {
            occupancy.execute(OccupancyFactsQuery(accommodationId, from, to)).map {
                OccupancyDayFact(it.date, it.roomNightsSold.toLong(), it.roomRevenueSold, it.dayUseSold.toLong(), it.dayUseRevenue)
            }
        }

    override fun roomTypeNights(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<RoomTypeNightsFact> =
        reportingContext {
            roomTypeOccupancy.execute(OccupancyFactsQuery(accommodationId, from, to)).map {
                RoomTypeNightsFact(it.roomTypeId, it.roomNightsSold.toLong(), it.roomRevenueSold)
            }
        }

    override fun bookings(
        accommodationId: String,
        bookingIds: Set<String>,
    ): List<RevenueAccountFact> =
        reportingContext {
            val booked =
                bookingIds.filter { reservationAccountId(it) == null }.sorted().chunked(ID_PAGE).flatMap { page ->
                    bookings.execute(BookingFactsQuery(accommodationId, page.toSet())).map {
                        RevenueAccountFact(it.id, it.status, it.source, it.bookerGuestId, it.nights)
                    }
                }
            val native =
                bookingIds.mapNotNull(::reservationAccountId).sorted().chunked(ID_PAGE).flatMap { page ->
                    nativeAccounts.execute(ReservationRevenueAccountsQuery(accommodationId, page.toSet())).map {
                        RevenueAccountFact(
                            revenueAccountKey(null, it.reservationId),
                            it.status,
                            it.source,
                            it.primaryGuestId,
                            it.nights,
                            bookingId = null,
                            reservationId = it.reservationId,
                        )
                    }
                }
            booked + native
        }

    override fun roomBookings(accommodationId: String): List<RoomBookingFact> =
        reportingContext {
            roomBookings.execute(accommodationId).map { room ->
                RoomBookingFact(
                    room.roomId,
                    room.businessStates,
                    room.inHouse.map { InHouseBookingFact(it.bookingId, it.code, it.overdue, it.checkOutAt, it.reservationId) },
                )
            }
        }

    override fun attention(accommodationId: String): List<BookingAttentionFact> =
        reportingContext {
            attention.execute(accommodationId).map { BookingAttentionFact(it.state, it.unassigned) }
        }

    override fun overdueStays(
        accommodationId: String,
        at: Instant,
    ): List<RoomBookingFact> =
        reportingContext {
            overdueStays.execute(OverdueStayFactsQuery(accommodationId, at)).groupBy { it.roomId }.map { (roomId, stays) ->
                RoomBookingFact(
                    roomId,
                    emptySet(),
                    stays.map { InHouseBookingFact(it.bookingId, it.code, true, it.checkOutAt, it.reservationId, it.reservationCode) },
                )
            }
        }

    override fun historyCoverage(
        accommodationId: String,
        at: Instant,
    ): StayHistoryCoverage =
        reportingContext {
            val coverage = history.execute(OverdueStayFactsQuery(accommodationId, at))
            StayHistoryCoverage(coverage.complete, coverage.knownFrom)
        }

    override fun stayRevenue(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<StayRevenueFact> =
        reportingContext {
            stayRevenue.execute(OccupancyFactsQuery(accommodationId, from, to)).map {
                StayRevenueFact(revenueAccountKey(it.bookingId, it.reservationId), it.roomTypeId, it.date, it.amount)
            }
        }
}
