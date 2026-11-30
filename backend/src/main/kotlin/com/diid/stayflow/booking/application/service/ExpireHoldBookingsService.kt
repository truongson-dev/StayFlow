package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ExpireHoldBookingsUseCase
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/** Accommodations not run by StayFlow as PMS are skipped: their bookings are not StayFlow's to change. */
class ExpireHoldBookingsService(
    private val runner: BookingJobRunner,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val desk: BookingDesk,
) : ExpireHoldBookingsUseCase {
    override fun execute(): Int =
        runner.run(JOB, bookings::dueHolds) { candidate ->
            val scope = access.system(candidate.accommodationId, write = false)
            if (!scope.accommodation.native) return@run false
            val current = bookings.find(scope.id, candidate.id, lock = true) ?: return@run false
            if (!current.holdExpired(scope.now)) return@run false
            desk.close(scope, current, current.expire(scope.now), BookingHistoryAction.EXPIRED, keepPaid = false)
            true
        }

    private companion object {
        const val JOB = "booking-hold-expiry"
    }
}
