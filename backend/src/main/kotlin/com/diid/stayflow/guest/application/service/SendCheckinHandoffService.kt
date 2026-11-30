package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.command.SendCheckinHandoffCommand
import com.diid.stayflow.guest.application.port.inbound.SendCheckinHandoffUseCase
import com.diid.stayflow.guest.application.port.outbound.CheckinHandoffConnections
import com.diid.stayflow.guest.application.port.outbound.GuestCurrentActor
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.result.CheckinHandoffResult
import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.guest.domain.exception.GuestFailureKind
import com.diid.stayflow.guest.domain.exception.checkinGroupClosed
import com.diid.stayflow.guest.domain.exception.guestNotFound
import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.port.outbound.CheckinGroupRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import java.time.Clock
import java.util.Locale
import java.util.UUID

class SendCheckinHandoffService(
    private val work: GuestUnitOfWork,
    private val actors: GuestCurrentActor,
    private val access: CheckinHandoffAccess,
    private val groups: CheckinGroupRepository,
    private val identities: GuestIdentityRepository,
    private val connections: CheckinHandoffConnections,
    private val clock: Clock,
    private val boundary: GuestBoundary,
) : SendCheckinHandoffUseCase {
    override fun execute(command: SendCheckinHandoffCommand): CheckinHandoffResult =
        boundary.execute {
            val code = command.code?.trim()?.uppercase(Locale.ROOT)
            if (code == null || !Regex("[A-Z0-9]{6}").matches(code)) invalidGuestInput("code", "A six-character group code is required")
            val actor = actors.current()
            val event =
                work.execute {
                    access.require(actor, command.accommodationId)
                    val group = groups.findByCode(command.accommodationId, code) ?: guestNotFound()
                    if (!group.open(clock.instant())) checkinGroupClosed()
                    if (identities
                            .findByGroups(
                                command.accommodationId,
                                listOf(group.id),
                            ).none { !it.purged && it.reservationId == null }
                    ) {
                        checkinGroupClosed()
                    }
                    CheckinHandoffResult(UUID.randomUUID().toString(), command.accommodationId, group.id, group.code, clock.instant())
                }
            if (connections.publish(command.accommodationId, actor, event) == 0) {
                throw GuestFailure(
                    "GUEST_CHECKIN_DESK_OFFLINE",
                    GuestFailureKind.UNAVAILABLE,
                    "Open the Extension using the same account and accommodation, then try again",
                )
            }
            event
        }
}
