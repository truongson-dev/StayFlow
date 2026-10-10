package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.CreateAccommodationCommand
import com.diid.stayflow.property.application.port.inbound.CreateAccommodationUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyAgencyAssignments
import com.diid.stayflow.property.application.port.outbound.PropertyAgencyContacts
import com.diid.stayflow.property.application.port.outbound.PropertyBusinessDays
import com.diid.stayflow.property.application.port.outbound.PropertyChannels
import com.diid.stayflow.property.application.port.outbound.PropertyCustomerAccounts
import com.diid.stayflow.property.application.port.outbound.PropertyMail
import com.diid.stayflow.property.application.port.outbound.PropertyMailContact
import com.diid.stayflow.property.application.port.outbound.PropertySubscriptionCover
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.AccommodationResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.exception.invalid
import com.diid.stayflow.property.domain.exception.missing
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.OwnerAgencyAssignment
import com.diid.stayflow.property.domain.model.RoomStatus
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import java.time.Clock
import java.util.UUID

class CreateAccommodationService(
    private val work: PropertyUnitOfWork,
    private val access: PropertyAccess,
    private val repository: AccommodationRepository,
    private val clock: Clock,
    private val customers: PropertyCustomerAccounts,
    private val statuses: RoomStatusRepository,
    private val channels: PropertyChannels,
    private val assignments: PropertyAgencyAssignments,
    private val businessDays: PropertyBusinessDays,
    private val subscriptionCover: PropertySubscriptionCover,
    private val agencies: PropertyAgencyContacts,
    private val mail: PropertyMail,
) : CreateAccommodationUseCase {
    override fun execute(input: CreateAccommodationCommand): AccommodationResult =
        work
            .execute {
                customers.prepareLocks(input.actor.id, input.ownerId, input.customer?.email)
                access.create(input.actor)
                val organizationId = requireNotNull(input.actor.agencyOrganizationId)
                assignments.lockCreator(input.actor.id, organizationId)
                if ((input.customer == null) == (input.ownerId == null)) invalid("Provide a new customer or an existing owner, not both")
                val created = input.customer?.let(customers::create)
                val ownerId =
                    input.ownerId?.let { id ->
                        if (id.isBlank()) invalid("Owner identifier must not be blank")
                        if (!customers.activeOwner(id, true)) missing()
                        repository.lockOwnerAgencyAssignment(id)
                        val existing =
                            repository.findManagedOwner(id, organizationId, true, input.actor.agencyAccommodationIds) ?: missing()
                        if (existing.ownerId != id || existing.agencyId != input.actor.agencyOrganizationId ||
                            existing.deletedAt != null
                        ) {
                            missing()
                        }
                        if (input.actor.agencyAccommodationIds != null && existing.id !in input.actor.agencyAccommodationIds) missing()
                        id
                    } ?: requireNotNull(created).ownerId.also(repository::lockOwnerAgencyAssignment)
                OwnerAgencyAssignment.requireOrganization(repository.list(ownerId, null, 0, Int.MAX_VALUE), organizationId)
                val d = input.details
                val now = clock.instant()
                val accommodation =
                    repository.save(
                        Accommodation.create(
                            UUID.randomUUID().toString(),
                            ownerId,
                            d.name,
                            d.code,
                            d.type,
                            d.address,
                            d.hotline,
                            d.email,
                            now = now,
                            agencyId = requireNotNull(input.actor.agencyOrganizationId),
                            timeZone = d.timeZone ?: Accommodation.DEFAULT_TIME_ZONE,
                        ),
                    )
                RoomStatus.defaults(accommodation.id, now) { UUID.randomUUID().toString() }.forEach(statuses::save)
                // Staff open the app to an empty channel list otherwise (R7-android-25).
                channels.provisionDefaults(accommodation.id)
                assignments.created(accommodation.id, input.actor.id, organizationId)
                // A new hotel runs StayFlow natively, so it starts accounting tracking as a switch to StayFlow does.
                businessDays.initialize(accommodation.id)
                // A new Owner's first hotel starts its one free trial; a later one joins the Owner's plan if its limit allows.
                val trialEndsAt = subscriptionCover.cover(ownerId, accommodation.id)
                // Only a newly created Owner is told; an existing Owner already knows the Agency and its plan.
                input.customer?.let {
                    mail.hotelOpenedForNewOwner(
                        PropertyMailContact(it.name.trim(), it.email.trim().lowercase()),
                        accommodation.name,
                        accommodation.timeZone,
                        agencies.of(organizationId),
                        requireNotNull(created).usesExistingLogin,
                        trialEndsAt,
                    )
                }
                accommodation.toResult().copy(usesExistingLogin = created?.usesExistingLogin)
            }
}
