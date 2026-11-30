package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.command.MarkCheckinGroupUsedCommand
import com.diid.stayflow.guest.application.command.RegisterStayIdentitiesCommand
import com.diid.stayflow.guest.application.command.ScheduleIdentityPurgeCommand
import com.diid.stayflow.guest.application.port.inbound.MarkCheckinGroupUsedUseCase
import com.diid.stayflow.guest.application.port.inbound.PurgeGuestIdentitiesUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadCheckinGroupForReceptionUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadCheckinGroupUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestIdentityUseCase
import com.diid.stayflow.guest.application.port.inbound.RecognizeReturningGuestUseCase
import com.diid.stayflow.guest.application.port.inbound.RegisterStayIdentitiesUseCase
import com.diid.stayflow.guest.application.port.inbound.ScheduleIdentityPurgeUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestRetentionPolicies
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.port.outbound.PersonalDataProtection
import com.diid.stayflow.guest.application.query.CheckinGroupCodeQuery
import com.diid.stayflow.guest.application.query.GuestIdentityQuery
import com.diid.stayflow.guest.application.query.RecognizeGuestQuery
import com.diid.stayflow.guest.application.result.IdentityResult
import com.diid.stayflow.guest.application.result.ReceptionCheckinGroupResult
import com.diid.stayflow.guest.application.result.RegisteredIdentityResult
import com.diid.stayflow.guest.domain.exception.guestConflict
import com.diid.stayflow.guest.domain.exception.guestNotFound
import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.model.AgeGroup
import com.diid.stayflow.guest.domain.model.IdentityRole
import com.diid.stayflow.guest.domain.port.outbound.CheckinGroupRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestRepository
import com.diid.stayflow.guest.domain.service.CheckinGroupRules
import com.diid.stayflow.guest.domain.service.IdentityMerge
import com.diid.stayflow.guest.domain.service.PersonRules
import java.time.Clock
import java.time.Duration
import java.util.Locale

class RecognizeReturningGuestService(
    private val work: GuestUnitOfWork,
    private val identities: GuestIdentityRepository,
    private val protection: PersonalDataProtection,
    private val boundary: GuestBoundary,
) : RecognizeReturningGuestUseCase {
    override fun execute(query: RecognizeGuestQuery): String? =
        boundary.execute {
            val key = PersonRules.documentKey(query.documentType, query.documentNumber) ?: return@execute null
            work.execute { identities.recognizedGuestId(query.accommodationId, protection.identityHash(query.accommodationId, key)) }
        }
}
