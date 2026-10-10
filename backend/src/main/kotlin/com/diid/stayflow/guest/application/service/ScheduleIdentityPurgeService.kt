package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.command.ScheduleIdentityPurgeCommand
import com.diid.stayflow.guest.application.port.inbound.ScheduleIdentityPurgeUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import java.time.Clock

/** A checkout, cancel, hold expiry or no-show queues the booking's identities, their profiles and the booker. */
class ScheduleIdentityPurgeService(
    private val work: GuestUnitOfWork,
    private val access: GuestAccess,
    private val identities: GuestIdentityRepository,
    private val retention: IdentityRetention,
    private val clock: Clock,
    private val boundary: GuestBoundary,
) : ScheduleIdentityPurgeUseCase {
    override fun execute(command: ScheduleIdentityPurgeCommand): Int =
        boundary.execute {
            work.execute {
                access.system(command.accommodationId)
                val rows = identities.findByBooking(command.accommodationId, command.bookingId)
                retention.schedule(
                    command.accommodationId,
                    rows,
                    listOfNotNull(command.bookerGuestId),
                    command.closedAt,
                    clock.instant(),
                )
                rows.size
            }
        }
}
