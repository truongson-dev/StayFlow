package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.VerifiedAvailabilityCommand
import com.diid.stayflow.property.application.port.inbound.ChangeAccommodationAvailabilityUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyActionVerification
import com.diid.stayflow.property.application.port.outbound.PropertyAgencyContacts
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.application.port.outbound.PropertyCustomerAccounts
import com.diid.stayflow.property.application.port.outbound.PropertyMail
import com.diid.stayflow.property.application.port.outbound.PropertyMailContact
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.AccommodationResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.exception.conflict
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import java.time.Clock
import java.util.UUID

class ChangeAccommodationAvailabilityService(
    private val work: PropertyUnitOfWork,
    private val access: PropertyAccess,
    private val repository: AccommodationRepository,
    private val verification: PropertyActionVerification,
    private val material: PropertyActionMaterial,
    private val customers: PropertyCustomerAccounts,
    private val agencies: PropertyAgencyContacts,
    private val mail: PropertyMail,
    private val clock: Clock,
) : ChangeAccommodationAvailabilityUseCase {
    override fun execute(input: VerifiedAvailabilityCommand): AccommodationResult {
        val outcome =
            work.execute transaction@{
                val command = input.action
                access.availabilityAdministrator(command.actor, command.accommodationId)
                val action = if (command.suspended) PropertyCapability.ACCOMMODATION_SUSPEND else PropertyCapability.ACCOMMODATION_RESUME
                val before = access.require(command.actor, command.accommodationId, action)
                val binding = material.availability(command, before)
                // Rejections return normally so failed OTP attempts commit without any business writes.
                if (command.suspended &&
                    !verification.consume(command.actor, binding, input.challengeId, input.code)
                ) {
                    return@transaction null
                }
                val locked = access.require(command.actor, command.accommodationId, action, true)
                if (binding != material.availability(command, locked)) {
                    conflict("Accommodation changed after verification was requested", "PROPERTY_STALE_VERIFICATION")
                }
                val saved = repository.save(locked.changeAvailability(command.suspended, clock.instant()))
                announce(saved, command.actor)
                saved
            }
        return outcome?.toResult()
            ?: throw PropertyFailure("ACTION_VERIFICATION_FAILED", PropertyFailureKind.VERIFICATION_FAILED, "Action verification failed")
    }

    /**
     * Tells the Owner and the managing Agency, but never the side that acted: an Owner who suspends or resumes the hotel is
     * not mailed about it, and neither is the Agency when an Agency member did it. Admin and Staff act for neither side.
     */
    private fun announce(
        hotel: Accommodation,
        actor: PropertyActor,
    ) {
        if (actor.kind != PropertyActorKind.OWNER) {
            customers.contacts(setOf(hotel.ownerId))[hotel.ownerId]?.let {
                mail.availabilityChanged(PropertyMailContact(it.name, it.email), true, hotel.name, hotel.status == "suspended")
            }
        }
        if (actor.kind != PropertyActorKind.AGENCY) {
            hotel.agencyId?.let(agencies::of)?.let { mail.availabilityChanged(it, false, hotel.name, hotel.status == "suspended") }
        }
    }
}
