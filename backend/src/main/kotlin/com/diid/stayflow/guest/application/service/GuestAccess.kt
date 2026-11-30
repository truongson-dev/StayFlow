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

/** Staff calls use Authorization; public declarations require assigned coverage; system facts remain available. */
class GuestAccess(
    private val actors: GuestCurrentActor,
    private val authorization: GuestAuthorization,
    private val accommodations: GuestAccommodations,
    private val subscription: com.diid.stayflow.guest.application.port.outbound.GuestSubscription,
) {
    fun staff(
        accommodationId: String,
        permission: String,
    ): GuestAccommodation {
        authorization.require(actors.current(), accommodationId, permission)
        return system(accommodationId)
    }

    fun system(accommodationId: String): GuestAccommodation = accommodations.find(accommodationId) ?: guestNotFound()

    /** Unknown, deleted or inactive accommodations look the same to anonymous callers. */
    fun public(accommodationId: String): GuestAccommodation {
        val accommodation = accommodations.find(accommodationId)?.takeIf { it.open } ?: guestNotFound()
        subscription.requireAssigned(accommodation.id)
        return accommodation
    }

    companion object {
        const val GUEST_READ = "guest.guest.read"
        const val GUEST_CREATE = "guest.guest.create"
        const val GUEST_UPDATE = "guest.guest.update"
        const val IDENTITY_READ = "guest.identity.read"
        const val CHECKIN_GROUP_READ = "guest.checkin_group.read"
    }
}
