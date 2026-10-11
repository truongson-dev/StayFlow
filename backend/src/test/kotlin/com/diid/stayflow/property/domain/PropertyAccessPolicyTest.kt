package com.diid.stayflow.property.domain

import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind
import com.diid.stayflow.property.domain.service.PropertyAccessPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class PropertyAccessPolicyTest {
    private val now = Instant.parse("2026-09-06T12:00:00Z")
    private val policy = PropertyAccessPolicy()
    private val hotel = Accommodation.create("hotel", "owner", "Hotel", "H", "hotel", null, null, null, now = now, agencyId = "agency")
    private val owner = PropertyActor(PropertyActorKind.OWNER, "owner", null)
    private val staff = PropertyActor(PropertyActorKind.STAFF, "staff", "hotel")

    @Test fun `only the owning global Owner may manage a suspended property`() {
        policy.requireAccess(owner, hotel.changeAvailability(true, now))
        assertThrows(PropertyFailure::class.java) { policy.requireOwner(staff) }
        assertThrows(PropertyFailure::class.java) { policy.requireOwner(owner.copy(accommodationId = "hotel")) }
        val failure = assertThrows(PropertyFailure::class.java) { policy.requireAccess(owner.copy(id = "other"), hotel) }
        assertEquals(PropertyFailureKind.NOT_FOUND, failure.kind)
    }

    @Test fun `Staff scope and property lifecycle constrain access independently of permission grants`() {
        policy.requireAccess(staff, hotel)
        assertEquals(
            PropertyFailureKind.NOT_FOUND,
            assertThrows(PropertyFailure::class.java) {
                policy.requireAccess(staff.copy(accommodationId = "other"), hotel)
            }.kind,
        )
        assertEquals(
            PropertyFailureKind.FORBIDDEN,
            assertThrows(PropertyFailure::class.java) {
                policy.requireAccess(staff, hotel.changeAvailability(true, now))
            }.kind,
        )
        assertThrows(PropertyFailure::class.java) { policy.requireAccess(staff.copy(kind = PropertyActorKind.GUEST), hotel) }
    }

    @Test fun `deleted accommodation is unavailable to every actor`() {
        for (actor in listOf(owner, staff)) {
            assertEquals(
                PropertyFailureKind.NOT_FOUND,
                assertThrows(PropertyFailure::class.java) {
                    policy.requireAccess(
                        actor,
                        Accommodation.rehydrate(
                            hotel.id,
                            hotel.ownerId,
                            hotel.name,
                            hotel.code,
                            hotel.type,
                            hotel.address,
                            hotel.hotline,
                            hotel.email,
                            hotel.status,
                            now,
                            hotel.createdAt,
                            now,
                        ),
                    )
                }.kind,
            )
        }
    }
}
