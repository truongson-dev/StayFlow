package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.command.CheckinGroupTokenCommand
import com.diid.stayflow.guest.application.command.CreateCheckinGroupCommand
import com.diid.stayflow.guest.application.port.inbound.CreateCheckinGroupUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadOwnCheckinGroupUseCase
import com.diid.stayflow.guest.application.port.outbound.CheckinGroupSecrets
import com.diid.stayflow.guest.application.port.outbound.GuestRetentionPolicies
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.port.outbound.PersonalDataProtection
import com.diid.stayflow.guest.application.result.CheckinGroupResult
import com.diid.stayflow.guest.application.result.CreatedCheckinGroupResult
import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.guest.domain.exception.GuestFailureKind
import com.diid.stayflow.guest.domain.exception.guestNotFound
import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.model.CheckinGroup
import com.diid.stayflow.guest.domain.model.CheckinGroupStatus
import com.diid.stayflow.guest.domain.model.IdentityRole
import com.diid.stayflow.guest.domain.port.outbound.CheckinGroupRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import com.diid.stayflow.guest.domain.service.CheckinGroupRules
import com.diid.stayflow.guest.domain.service.IdentityMerge
import com.diid.stayflow.guest.domain.service.PersonRules
import java.time.Clock
import java.util.Locale
import java.util.UUID

class ReadOwnCheckinGroupService(
    private val work: GuestUnitOfWork,
    private val sessions: CheckinGroupSessions,
    private val identities: GuestIdentityRepository,
    private val views: GuestViews,
    private val boundary: GuestBoundary,
) : ReadOwnCheckinGroupUseCase {
    override fun execute(command: CheckinGroupTokenCommand): CheckinGroupResult =
        boundary.execute {
            work.execute {
                val (_, group) = sessions.resolve(command.accommodationId, command.groupToken, lock = false)
                views.group(group, identities.findByGroups(group.accommodationId, listOf(group.id)))
            }
        }
}
