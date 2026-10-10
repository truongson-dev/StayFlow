package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.command.PersonInput
import com.diid.stayflow.guest.application.port.outbound.CheckinGroupSecrets
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodation
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodations
import com.diid.stayflow.guest.application.port.outbound.GuestAuthorization
import com.diid.stayflow.guest.application.port.outbound.GuestCurrentActor
import com.diid.stayflow.guest.application.port.outbound.GuestProtectionUnavailable
import com.diid.stayflow.guest.application.port.outbound.PersonalDataProtection
import com.diid.stayflow.guest.application.result.GuestOperationException
import com.diid.stayflow.guest.application.result.GuestOperationFailureKind
import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.guest.domain.exception.GuestFailureKind
import com.diid.stayflow.guest.domain.exception.guestConflict
import com.diid.stayflow.guest.domain.exception.guestNotFound
import com.diid.stayflow.guest.domain.model.CheckinGroup
import com.diid.stayflow.guest.domain.model.Guest
import com.diid.stayflow.guest.domain.model.GuestIdentity
import com.diid.stayflow.guest.domain.model.GuestProfile
import com.diid.stayflow.guest.domain.model.Person
import com.diid.stayflow.guest.domain.model.PersonDraft
import com.diid.stayflow.guest.domain.port.outbound.CheckinGroupRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestRepository
import com.diid.stayflow.guest.domain.service.GuestCodes
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Resolves the group a guest's browser token names; an unknown or revoked token is unauthenticated. */
class CheckinGroupSessions(
    private val access: GuestAccess,
    private val groups: CheckinGroupRepository,
    private val secrets: CheckinGroupSecrets,
) {
    fun resolve(
        accommodationId: String,
        token: String?,
        lock: Boolean,
    ): Pair<GuestAccommodation, CheckinGroup> {
        val accommodation = access.public(accommodationId)
        val secret = token?.trim()?.takeIf { it.length in 1..MAX_TOKEN_LENGTH } ?: unauthenticated()
        val group = groups.findByToken(accommodation.id, secrets.hash(secret), lock) ?: unauthenticated()
        return accommodation to group
    }

    private fun unauthenticated(): Nothing =
        throw GuestFailure("GUEST_UNAUTHENTICATED", GuestFailureKind.UNAUTHENTICATED, "A valid check-in group token is required")

    companion object {
        private const val MAX_TOKEN_LENGTH = 128
    }
}
