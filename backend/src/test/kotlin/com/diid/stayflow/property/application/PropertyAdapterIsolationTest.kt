package com.diid.stayflow.property.application

import com.diid.stayflow.authentication.application.command.ConsumeActionVerificationCommand
import com.diid.stayflow.authentication.application.command.RequestActionVerificationCommand
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestRoomActivationVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.VerifyRoomActivationUseCase
import com.diid.stayflow.authentication.application.result.ActionVerificationException
import com.diid.stayflow.authentication.application.result.ActionVerificationResult
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.application.result.ChallengeResult
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.authorization.application.result.AuthorizationDecisionResult
import com.diid.stayflow.property.adapter.outbound.crosscontext.AuthenticationActionAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.AuthenticationIdentityAdapter
import com.diid.stayflow.property.adapter.outbound.crosscontext.AuthorizationPermissionAdapter
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.application.port.outbound.PropertyVerificationAction
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.exception.missing
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.Test

class PropertyAdapterIsolationTest {
    private val noAgencyMembership =
        com.diid.stayflow.agency.application.port.inbound
            .ReadAgencyMemberContextUseCase { null }
    private val owner = PropertyActor(PropertyActorKind.OWNER, "owner", null)

    private fun identity(
        type: String = "OWNER",
        scope: String? = null,
    ) = AuthenticatedIdentityResult(type, "actor", scope, null, emptySet(), emptySet())

    @Test fun `provider actor codes become local kinds and unknown or malformed identities fail closed`() {
        for ((code, kind, scope) in listOf(
            Triple("OWNER", PropertyActorKind.OWNER, null),
            Triple("STAFF", PropertyActorKind.STAFF, "hotel"),
            Triple("GUEST", PropertyActorKind.GUEST, "hotel"),
        )) {
            val actor = AuthenticationIdentityAdapter(ReadCurrentIdentityUseCase { identity(code, scope) }, noAgencyMembership).current()
            assertEquals(kind, actor.kind)
            assertEquals(scope, actor.accommodationId)
        }
        for (value in listOf(null, identity("unknown"), identity("OWNER", "hotel"), identity("STAFF"))) {
            val failure =
                assertThrows(PropertyFailure::class.java) {
                    AuthenticationIdentityAdapter(ReadCurrentIdentityUseCase { value }, noAgencyMembership).current()
                }
            assertEquals(PropertyFailureKind.UNAUTHENTICATED, failure.kind)
        }
    }

    @Test fun `local capability and actor are translated only at the Authorization adapter`() {
        var captured: AuthorizeActionQuery? = null
        val adapter =
            AuthorizationPermissionAdapter(
                AuthorizeActionUseCase { query ->
                    captured = query
                    AuthorizationDecisionResult(true)
                },
                org.mockito.Mockito.mock(com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase::class.java),
                org.mockito.Mockito.mock(
                    com.diid.stayflow.authorization.application.port.inbound.AuthorizeTenantAdministrationUseCase::class.java,
                ),
            )
        adapter.requireCapability(owner, "hotel", PropertyCapability.ROOM_DELETE, true)
        assertEquals("property.room.delete", captured!!.permissionCode)
        assertEquals("OWNER", captured!!.actor.type)
        assertEquals("owner", captured!!.actor.id)
        assertEquals("hotel", captured!!.accommodationId)
        assertTrue(captured!!.lock)
    }

    @Test fun `OTP request uses provider identity representation without leaking it into Property actor`() {
        var captured: RequestActionVerificationCommand? = null
        val adapter =
            AuthenticationActionAdapter(
                RequestActionVerificationUseCase { command ->
                    captured = command
                    ChallengeResult("challenge")
                },
                ConsumeActionVerificationUseCase {
                    ActionVerificationResult(true)
                },
                RequestRoomActivationVerificationUseCase { error("unused") },
                VerifyRoomActivationUseCase { error("unused") },
            )
        assertEquals(
            "challenge",
            adapter.request(owner, PropertyVerificationAction("property.room.activate", "room", "local-canonical-action")),
        )
        assertEquals("OWNER", captured!!.actorType)
        assertNull(captured!!.actorAccommodationId)
        assertEquals("local-canonical-action", captured!!.actionMaterial)
        assertEquals("property.room.activate", captured!!.scope.operation)
        assertEquals("room", captured!!.scope.targetId)
        assertTrue(
            adapter.consume(
                owner,
                PropertyVerificationAction("property.room.activate", "room", "local-canonical-action"),
                "challenge",
                "123456",
            ),
        )
    }

    @Test fun `OTP provider errors become stable local codes and preserve retry delay`() {
        for ((provider, local, kind) in listOf(
            Triple("OTP_COOLDOWN", "PROPERTY_VERIFICATION_COOLDOWN", PropertyFailureKind.COOLDOWN),
            Triple("AUTHENTICATION_UNAVAILABLE", "PROPERTY_VERIFICATION_UNAVAILABLE", PropertyFailureKind.UNAVAILABLE),
            Triple("AUTHENTICATION_FAILED", "AUTHENTICATION_REQUIRED", PropertyFailureKind.UNAUTHENTICATED),
            Triple("provider-private-new-code", "PROPERTY_INVALID_INPUT", PropertyFailureKind.INVALID_INPUT),
        )) {
            val adapter =
                AuthenticationActionAdapter(
                    RequestActionVerificationUseCase { throw ActionVerificationException(provider, 42) },
                    ConsumeActionVerificationUseCase {
                        ActionVerificationResult(false)
                    },
                    RequestRoomActivationVerificationUseCase { error("unused") },
                    VerifyRoomActivationUseCase { error("unused") },
                )
            val failure =
                assertThrows(
                    PropertyFailure::class.java,
                ) { adapter.request(owner, PropertyVerificationAction("property.room.activate", "room", "action")) }
            assertEquals(local, failure.code)
            assertEquals(kind, failure.kind)
            assertEquals(42L, failure.retryAfterSeconds)
        }
    }

    @Test fun `room activation verification maps missing proof to REQUIRED and session loss to unauthenticated`() {
        var captured: ConsumeActionVerificationCommand? = null
        val adapter =
            AuthenticationActionAdapter(
                RequestActionVerificationUseCase { error("unused") },
                ConsumeActionVerificationUseCase { error("unused") },
                RequestRoomActivationVerificationUseCase { ChallengeResult("activate-challenge") },
                VerifyRoomActivationUseCase { command ->
                    captured = command
                    ActionVerificationResult(command.code == "123456")
                },
            )
        assertEquals(
            "activate-challenge",
            adapter.requestActivate(owner, PropertyVerificationAction("property.room.activate", "room", "activate-material")),
        )
        val required =
            adapter.verifyActivate(
                owner,
                PropertyVerificationAction("property.room.activate", "room", "activate-material"),
                null,
                null,
            )
        assertFalse(required.accepted)
        assertEquals("ACTION_VERIFICATION_REQUIRED", required.failureCode)
        assertEquals("", captured!!.challengeId)
        assertEquals("", captured!!.code)
        assertEquals("activate-material", captured!!.actionMaterial)
        val failed =
            adapter.verifyActivate(
                owner,
                PropertyVerificationAction("property.room.activate", "room", "activate-material"),
                "challenge",
                "000000",
            )
        assertFalse(failed.accepted)
        assertEquals("ACTION_VERIFICATION_FAILED", failed.failureCode)
        assertTrue(
            adapter
                .verifyActivate(
                    owner,
                    PropertyVerificationAction("property.room.activate", "room", "activate-material"),
                    "challenge",
                    "123456",
                ).accepted,
        )
        val lost =
            AuthenticationActionAdapter(
                RequestActionVerificationUseCase { error("unused") },
                ConsumeActionVerificationUseCase { error("unused") },
                RequestRoomActivationVerificationUseCase {
                    error("unused")
                },
                VerifyRoomActivationUseCase { throw ActionVerificationException("UNAUTHENTICATED") },
            )
        val failure =
            assertThrows(PropertyFailure::class.java) {
                lost.verifyActivate(owner, PropertyVerificationAction("property.room.activate", "room", "activate-material"), null, null)
            }
        assertEquals(PropertyFailureKind.UNAUTHENTICATED, failure.kind)
        assertEquals("AUTHENTICATION_REQUIRED", failure.code)
    }

    @Test fun `Authorization provider errors do not become Property public error codes`() {
        val adapter =
            AuthorizationPermissionAdapter(
                AuthorizeActionUseCase {
                    AuthorizationDecisionResult(false, "private-code", "NOT_FOUND")
                },
                org.mockito.Mockito.mock(com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase::class.java),
                org.mockito.Mockito.mock(
                    com.diid.stayflow.authorization.application.port.inbound.AuthorizeTenantAdministrationUseCase::class.java,
                ),
            )
        val failure = assertThrows(PropertyFailure::class.java) { adapter.requireCapability(owner, "hotel", PropertyCapability.ROOM_READ) }
        assertEquals("PROPERTY_NOT_FOUND", failure.code)
        assertEquals(PropertyFailureKind.NOT_FOUND, failure.kind)
    }
}
