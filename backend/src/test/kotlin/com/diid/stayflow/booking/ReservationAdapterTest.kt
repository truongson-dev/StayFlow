package com.diid.stayflow.booking

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.authorization.application.result.AuthorizationDecisionResult
import com.diid.stayflow.booking.adapter.outbound.crosscontext.AuthenticationIdentityAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.AuthorizationCapabilityAdapter
import com.diid.stayflow.booking.application.port.outbound.ReservationCapability
import com.diid.stayflow.booking.application.result.ReservationOperationException
import com.diid.stayflow.booking.domain.exception.ReservationFailure
import com.diid.stayflow.booking.domain.model.ReservationActor
import com.diid.stayflow.booking.domain.model.ReservationActorKind
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class ReservationAdapterTest {
    @Test fun `identity adapter rejects malformed provider actors at boundary`() {
        val invalid =
            listOf(
                identity("OWNER", "", null),
                identity("OWNER", "owner", "hotel"),
                identity("STAFF", "staff", null),
                identity("GUEST", "reservation", " "),
                identity("UNKNOWN", "id", null),
            )
        invalid.forEach { source ->
            val failure =
                assertThrows<ReservationOperationException> {
                    AuthenticationIdentityAdapter(
                        ReadCurrentIdentityUseCase { source },
                    ).current()
                }
            assertEquals("RESERVATION_AUTHENTICATION_REQUIRED", failure.code)
        }
        assertEquals(
            ReservationActor(
                ReservationActorKind.STAFF,
                "staff",
                "hotel",
            ),
            AuthenticationIdentityAdapter(
                ReadCurrentIdentityUseCase {
                    identity("STAFF", "staff", "hotel")
                },
            ).current(),
        )
    }

    @Test fun `capabilities translate only inside adapter and denied provider codes remain local`() {
        val queries = mutableListOf<AuthorizeActionQuery>()
        val adapter =
            AuthorizationCapabilityAdapter(
                AuthorizeActionUseCase {
                    queries += it
                    AuthorizationDecisionResult(true)
                },
            )
        val actor = ReservationActor(ReservationActorKind.STAFF, "staff", "hotel")
        ReservationCapability.entries.forEach { adapter.requireCapability(actor, "hotel", it, true) }
        assertEquals(
            listOf("reservation.reservation.read", "reservation.reservation.update", "reservation.qr.generate"),
            queries.map {
                it.permissionCode
            },
        )
        assertTrue(queries.all { it.lock && it.accommodationId == "hotel" && it.actor.type == "STAFF" })
        val denied =
            AuthorizationCapabilityAdapter(
                AuthorizeActionUseCase { AuthorizationDecisionResult(false, "PROVIDER_PRIVATE_CODE", "NOT_FOUND") },
            )
        val failure = assertThrows<ReservationFailure> { denied.requireCapability(actor, "foreign", ReservationCapability.READ) }
        assertEquals("RESERVATION_NOT_FOUND", failure.code)
    }

    private fun identity(
        type: String,
        id: String,
        scope: String?,
    ) = AuthenticatedIdentityResult(type, id, scope, null, emptySet(), emptySet())
}
