package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadReservationRevenueAccountsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.ReservationOccupants
import com.diid.stayflow.booking.application.port.outbound.ReservationReportingReader
import com.diid.stayflow.booking.application.query.ReservationRevenueAccountsQuery
import com.diid.stayflow.booking.application.result.ReservationRevenueAccountResult
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.RatePlan
import java.time.temporal.ChronoUnit

class ReadReservationRevenueAccountsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val reservations: ReservationReportingReader,
    private val occupants: ReservationOccupants,
) : ReadReservationRevenueAccountsUseCase {
    override fun execute(query: ReservationRevenueAccountsQuery) =
        bookingOperation {
            if (query.reservationIds.size > 500) invalidField("reservationIds", "At most 500 reservations can be read at once")
            work.execute {
                val scope = access.system(query.accommodationId, write = false)
                val rows = reservations.find(scope.id, query.reservationIds)
                val people =
                    occupants
                        .read(scope.id, rows.map { it.id }.toSet(), includeNames = false)
                        .groupBy { it.reservationId }
                rows.map { row ->
                    ReservationRevenueAccountResult(
                        row.id,
                        row.status.name,
                        "WALKIN",
                        people[row.id].orEmpty().singleOrNull { it.isPrimary }?.guestId,
                        if (row.ratePlan == RatePlan.HOUR) {
                            0
                        } else {
                            maxOf(
                                row.pricedDates
                                    .map { it.date }
                                    .distinct()
                                    .size,
                                ChronoUnit.DAYS
                                    .between(
                                        scope.accommodation.dateOf(row.checkInAt),
                                        scope.accommodation.dateOf(row.checkOutAt),
                                    ).toInt(),
                            )
                        },
                    )
                }
            }
        }
}
