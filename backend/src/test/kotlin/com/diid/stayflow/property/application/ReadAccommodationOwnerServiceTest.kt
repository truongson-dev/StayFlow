package com.diid.stayflow.property.application

import com.diid.stayflow.property.application.command.CustomerDetails
import com.diid.stayflow.property.application.port.outbound.PropertyAuthorization
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.application.port.outbound.PropertyCustomerAccounts
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.query.ReadAccommodationQuery
import com.diid.stayflow.property.application.result.AccommodationOwnerResult
import com.diid.stayflow.property.application.service.PropertyAccess
import com.diid.stayflow.property.application.service.ReadAccommodationOwnerService
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.exception.forbidden
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import com.diid.stayflow.property.domain.service.PropertyAccessPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Instant

class ReadAccommodationOwnerServiceTest {
    private val now = Instant.parse("2026-09-06T12:00:00Z")
    private val hotel = Accommodation.create("hotel", "owner", "Hotel", "H", "hotel", null, null, null, now = now, agencyId = "agency")
    private val contact = AccommodationOwnerResult("Lâm phạm", "owner@example.com", null, true)
    private val repository = mock(AccommodationRepository::class.java).also { `when`(it.find("hotel", false)).thenReturn(hotel) }
    private val customers =
        object : PropertyCustomerAccounts {
            var asked: Set<String>? = null
            var known: Map<String, AccommodationOwnerResult> = mapOf("owner" to contact)

            override fun prepareLocks(
                agencyId: String,
                ownerId: String?,
                email: String?,
            ) = error("not used")

            override fun activeOwner(
                id: String,
                lock: Boolean,
            ) = true

            override fun create(input: CustomerDetails) = error("not used")

            override fun contacts(ownerIds: Set<String>): Map<String, AccommodationOwnerResult> {
                asked = ownerIds
                return known
            }
        }

    /** [managers] are the Staff the Authorization context grants tenant administration; every other capability is granted. */
    private fun service(managers: Set<String> = emptySet()) =
        ReadAccommodationOwnerService(
            object : PropertyUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()
            },
            PropertyAccess(
                object : PropertyAuthorization {
                    override fun requireCapability(
                        actor: PropertyActor,
                        accommodationId: String?,
                        capability: PropertyCapability,
                        lock: Boolean,
                    ) {
                        if (capability == PropertyCapability.TENANT_ADMINISTER && actor.id !in managers) forbidden()
                    }

                    override fun allows(
                        actor: PropertyActor,
                        accommodationId: String,
                        capability: PropertyCapability,
                    ) = capability != PropertyCapability.TENANT_ADMINISTER || actor.id in managers
                },
                repository,
                PropertyAccessPolicy(),
            ),
            customers,
        )

    private fun read(
        service: ReadAccommodationOwnerService,
        actor: PropertyActor,
    ) = service.execute(ReadAccommodationQuery(actor, "hotel"))

    @Test fun `the owning Owner reads their own contact`() {
        assertEquals(contact, read(service(), PropertyActor(PropertyActorKind.OWNER, "owner", null)))
        assertEquals(setOf("owner"), customers.asked)
    }

    @Test fun `a manager who represents the Owner reads the contact but an ordinary Staff does not`() {
        val staff = PropertyActor(PropertyActorKind.STAFF, "staff", "hotel")
        assertEquals(contact, read(service(managers = setOf("staff")), staff))
        customers.asked = null
        val failure = assertThrows(PropertyFailure::class.java) { read(service(), staff) }
        assertEquals(PropertyFailureKind.FORBIDDEN, failure.kind)
        assertEquals(null, customers.asked)
    }

    @Test fun `Admin and every Agency are forbidden from the hotel owner endpoint`() {
        for (actor in listOf(
            PropertyActor(PropertyActorKind.ADMIN, "admin", null),
            PropertyActor(PropertyActorKind.AGENCY, "agency", null),
            PropertyActor(PropertyActorKind.AGENCY, "other", null),
        )) {
            val failure = assertThrows(PropertyFailure::class.java) { read(service(), actor) }
            assertEquals(PropertyFailureKind.FORBIDDEN, failure.kind)
            assertEquals(null, customers.asked)
        }
    }

    @Test fun `another Owner never learns whose hotel it is`() {
        val failure =
            assertThrows(PropertyFailure::class.java) { read(service(), PropertyActor(PropertyActorKind.OWNER, "stranger", null)) }
        assertEquals(PropertyFailureKind.NOT_FOUND, failure.kind)
        assertEquals(null, customers.asked)
    }

    @Test fun `an Owner account that no longer exists reads as not found instead of an empty row`() {
        customers.known = emptyMap()
        val failure = assertThrows(PropertyFailure::class.java) { read(service(), PropertyActor(PropertyActorKind.OWNER, "owner", null)) }
        assertEquals(PropertyFailureKind.NOT_FOUND, failure.kind)
    }

    @Test fun `a manager sees the real inactive Owner state`() {
        customers.known = mapOf("owner" to contact.copy(active = false))
        val result = read(service(managers = setOf("staff")), PropertyActor(PropertyActorKind.STAFF, "staff", "hotel"))
        assertEquals(false, result.active)
    }
}
