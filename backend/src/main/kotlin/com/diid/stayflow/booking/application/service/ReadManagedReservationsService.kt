package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ListManagedReservationsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadManagedReservationUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.query.ManagedReservationQuery
import com.diid.stayflow.booking.application.query.ManagedReservationsQuery
import com.diid.stayflow.booking.application.result.ManagedReservationsResult
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository

class ReadManagedReservationsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val repository: ManagedReservationRepository,
    private val views: ManagedReservationViews,
) : ReadManagedReservationUseCase,
    ListManagedReservationsUseCase {
    override fun execute(query: ManagedReservationQuery) =
        bookingOperation {
            val scope = access.require(query.accommodationId, "reservation.reservation.read")
            work.execute { views.detail(scope, query.reservationId) }
        }

    override fun execute(query: ManagedReservationsQuery) =
        bookingOperation {
            val scope = access.require(query.accommodationId, "reservation.reservation.read")
            if (query.offset < 0 || query.limit !in 1..500) invalidField("page", "offset >= 0 and limit 1..500 are required")
            work.execute {
                val rows = repository.list(scope.id, query.inHouse, query.offset, query.limit + 1, query.checkoutPending)
                ManagedReservationsResult(
                    views.rows(scope, rows.take(query.limit)),
                    query.offset,
                    query.limit,
                    rows.size > query.limit,
                    scope.accommodation.zone.id,
                    scope.accommodation.native,
                )
            }
        }
}
