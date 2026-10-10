package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.MarkNoShowBookingsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingPolicies
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.BookingHoldPolicy
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/**
 * No-shows once the business day of the arrival closed ([Booking.noShowFrom]). The deposit paid is kept, nothing more
 * is charged:
 *
 * ```text
 * CONFIRMED, no room in house ─► booking NO_SHOW, rows NO_SHOW, folio cancelled keeping the money paid
 * CHECKED_IN, rows PENDING    ─► those rows NO_SHOW and give their room back, the stay re-charged without them, the
 *                                voucher and the money paid each keep the rest of those rooms' share; a row reinstated
 *                                after its no-show (B79) waits for the close of the business date it was reinstated on;
 *                                when they were the last rooms of the group, its settled folios close ([GivenUpGroup])
 * ```
 */
class MarkNoShowBookingsService(
    private val runner: BookingJobRunner,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val policies: BookingPolicies,
    private val desk: BookingDesk,
    private val group: GivenUpGroup,
) : MarkNoShowBookingsUseCase {
    override fun execute(): Int {
        val cache = mutableMapOf<String, BookingHoldPolicy>()
        return runner.run(JOB, bookings::noShowCandidates) { candidate ->
            val scope = access.system(candidate.accommodationId, write = false)
            if (!scope.accommodation.native) return@run false
            val policy = cache.getOrPut(scope.id) { policies.hold(scope.id) }
            val current = bookings.find(scope.id, candidate.id, lock = true) ?: return@run false
            when {
                current.noShowDue(scope.now, scope.accommodation, policy) -> {
                    val next = current.markNoShow(scope.now, scope.accommodation, policy)
                    desk.close(scope, current, next, BookingHistoryAction.NO_SHOW, true, BookingDesk.NO_SHOW_FEE) { mapOf("fee" to it) }
                    true
                }

                current.pendingRoomsNoShowDue(scope.now, scope.accommodation, policy) -> {
                    pendingRoomsNoShow(scope, current, policy)
                }

                else -> {
                    false
                }
            }
        }
    }

    private fun pendingRoomsNoShow(
        scope: BookingScope,
        current: Booking,
        policy: BookingHoldPolicy,
    ): Boolean {
        val rooms = bookings.rooms(scope.id, listOf(current.id))
        val pending = rooms.filter { current.roomNoShowDue(it, scope.now, scope.accommodation, policy) }
        if (pending.isEmpty()) return false
        val next = current.markPendingRoomsNoShow(scope.now, scope.accommodation, policy)
        desk.save(next)
        pending.forEach { bookings.updateRoom(it.noShow(scope.now)) }
        val kept = bookings.rooms(scope.id, listOf(current.id)).filter { it.status.charged }
        val subtotal = kept.sumOf { it.roomTotal }
        desk.charge(scope, next, kept, subtotal, pending.sumOf { it.roomTotal })
        val fees = desk.chargeRoomFees(scope, next, pending, subtotal, BookingDesk.NO_SHOW_FEE)
        group.finish(scope, next.id)
        desk.record(scope, next, BookingHistoryAction.ROOM_NO_SHOW, mapOf("bookingRoomIds" to pending.map { it.id }, "fees" to fees))
        return true
    }

    private companion object {
        const val JOB = "booking-no-show"
    }
}
