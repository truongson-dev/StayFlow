package com.diid.stayflow.communication.application

import com.diid.stayflow.communication.application.port.outbound.CommunicationGuestContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationProperty
import com.diid.stayflow.communication.application.port.outbound.CommunicationPropertyContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationSubscription
import com.diid.stayflow.communication.application.service.CommunicationAuthorizationService
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class CommunicationAuthorizationServiceTest {
    private val now = Instant.parse("2026-10-28T03:00:00Z")
    private val rooms = mapOf("room-b" to "hotel-b", "room-c" to "hotel-c")
    private val stays = mutableMapOf("stay-c" to CommunicationGuestContext("room-c", now.plusSeconds(3_600)))
    private val service =
        CommunicationAuthorizationService(
            actors = { true },
            properties =
                object : CommunicationProperty {
                    override fun read(accommodationId: String) = CommunicationPropertyContext("owner-$accommodationId", true)

                    override fun roomActiveIn(
                        roomId: String,
                        accommodationId: String,
                    ) = rooms[roomId] == accommodationId
                },
            reservations = { stays[it] },
            staff = { _, _ -> null },
            capabilities = { _, _, _, _ -> },
            roles = { _, _ -> emptySet() },
            clock = Clock.fixed(now, ZoneOffset.UTC),
            subscription =
                object : CommunicationSubscription {
                    override fun requireAssigned(accommodationId: String) {}

                    override fun requireFeature(
                        accommodationId: String,
                        permission: String,
                    ) = error("Validation reads no plan feature")
                },
        )
    private val guest = CommunicationActor(CommunicationActorKind.GUEST, "stay-c", "hotel-c")

    @Test fun `a guest of its own hotel is allowed`() {
        service.validate(guest, "hotel-c")
    }

    @Test fun `a valid guest of another hotel is forbidden, not unauthenticated`() {
        val failure = assertThrows(CommunicationFailure::class.java) { service.validate(guest, "hotel-b") }
        assertEquals("COMMUNICATION_FORBIDDEN", failure.code)
    }

    @Test fun `an expired or unknown guest stay is unauthenticated`() {
        stays["stay-c"] = CommunicationGuestContext("room-c", now)
        assertEquals(
            "COMMUNICATION_UNAUTHENTICATED",
            assertThrows(CommunicationFailure::class.java) { service.validate(guest, "hotel-c") }.code,
        )
        val unknown = CommunicationActor(CommunicationActorKind.GUEST, "stay-x", "hotel-c")
        assertEquals(
            "COMMUNICATION_UNAUTHENTICATED",
            assertThrows(CommunicationFailure::class.java) { service.validate(unknown, "hotel-c") }.code,
        )
    }
}
