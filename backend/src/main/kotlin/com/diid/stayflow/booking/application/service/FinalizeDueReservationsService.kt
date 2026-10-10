package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.FinalizeDueReservationsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingAudit
import com.diid.stayflow.booking.application.port.outbound.BookingAuditEvent
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutFailures
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.domain.model.ReservationCheckoutCandidate
import com.diid.stayflow.booking.domain.model.StayKind
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import java.time.Clock

/**
 * Finalizes Guest QR stays past their expiry: room DIRTY and one cleaning task. Every other kind stays in house overdue
 * ([StayKind.endsAtExpiry]): a booking's or walk-in's stay until its checkout (decision B4), an external PMS hotel's
 * arrival until the desk checks it out or the PMS reports the room dirty (T11).
 */
class FinalizeDueReservationsService(
    private val repository: ReservationRepository,
    private val locked: LockedReservationReader,
    private val checkout: ReservationCheckout,
    private val work: ReservationUnitOfWork,
    private val clock: Clock,
    private val failures: ReservationCheckoutFailures,
    private val audit: BookingAudit,
) : FinalizeDueReservationsUseCase {
    private var cursor: ReservationCheckoutCandidate? = null

    @Synchronized override fun execute(): Int {
        val candidates =
            work.execute {
                val page = repository.checkoutCandidates(clock.instant(), cursor, 100)
                if (page.isEmpty() && cursor != null) repository.checkoutCandidates(clock.instant(), null, 100) else page
            }
        cursor = candidates.lastOrNull()
        var completed = 0
        for (candidate in candidates) {
            try {
                val changed =
                    work.execute transaction@{
                        val current = locked.read(candidate.accommodationId, candidate.id, available = false)
                        val now = clock.instant()
                        if (!current.kind.endsAtExpiry || current.checkoutFinalizedAt != null || current.isActive(now)) {
                            return@transaction false
                        }
                        checkout.finish(current, now)
                        audit.record(
                            BookingAuditEvent(
                                current.accommodationId,
                                "stay.expired",
                                "SYSTEM",
                                null,
                                "reservation",
                                current.id,
                                now,
                                details = mapOf("source" to "expiry_scheduler"),
                                links = listOf("room" to current.roomId),
                            ),
                        )
                        true
                    }
                if (changed) completed++
            } catch (failure: Exception) {
                failures.report(candidate.id, failure)
            }
        }
        return completed
    }
}
