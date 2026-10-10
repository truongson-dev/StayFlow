package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.ReservationOccupants
import com.diid.stayflow.booking.application.result.ManagedReservationResult
import com.diid.stayflow.booking.application.result.ReservationNightPriceResult
import com.diid.stayflow.booking.application.result.ReservationOccupantResult
import com.diid.stayflow.booking.application.result.ReservationPriceResult
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.AdmittedStay
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository

/**
 * Batch projections keep personal data and financial permissions independent. A group admitted at an external PMS hotel
 * reads like any stay, without a rate plan or price (T11).
 */
class ManagedReservationViews(
    private val reservations: ManagedReservationRepository,
    private val catalog: BookingRoomCatalog,
    private val occupants: ReservationOccupants,
    private val access: BookingAccess,
    private val checkout: ManagedCheckoutStages,
) {
    fun detail(
        scope: BookingScope,
        id: String,
    ) = rows(scope, listOf(reservations.findStay(scope.id, id) ?: missing("Reservation not found"))).single()

    fun rows(
        scope: BookingScope,
        rows: List<AdmittedStay>,
    ): List<ManagedReservationResult> {
        if (rows.isEmpty()) return emptyList()
        val rooms = catalog.rooms(scope.id, rows.map { it.roomId }.toSet()).associateBy { it.roomId }
        val types = catalog.roomTypes(scope.id).associateBy { it.id }
        val people =
            occupants.read(scope.id, rows.map { it.id }.toSet(), access.seesIdentityNames(scope)).groupBy { it.reservationId }
        val stages = checkout.read(scope, rows)
        val seesPrice = access.seesFolio(scope)
        return rows.map { row ->
            val room = rooms[row.roomId] ?: missing("Room not found")
            ManagedReservationResult(
                row.id,
                row.bookingId,
                row.code,
                row.status.name,
                row.roomId,
                room.roomCode,
                row.roomTypeId,
                types[row.roomTypeId]?.name.orEmpty(),
                row.ratePlan?.name,
                row.checkedInAt,
                row.expiresAt,
                row.checkedOutAt,
                row.status == BookingRoomStatus.IN_HOUSE && !scope.now.isBefore(row.expiresAt),
                people[row.id].orEmpty().map {
                    ReservationOccupantResult(it.identityId, it.guestId, it.ageGroup.name, it.isPrimary, it.fullName, it.erased)
                },
                row.price?.takeIf { seesPrice }?.let { price ->
                    ReservationPriceResult(
                        price.baseAmount,
                        price.total,
                        price.dates.map { ReservationNightPriceResult(it.date, it.amount, it.roomId, it.roomTypeId) },
                    )
                },
                scope.accommodation.zone.id,
                scope.accommodation.native,
                stages[row.id]?.name,
            )
        }
    }
}
