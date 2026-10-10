package com.diid.stayflow.authorization.application

import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestRevokePermissionsVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.VerifyRevokePermissionsUseCase
import com.diid.stayflow.authentication.application.result.ActionVerificationException
import com.diid.stayflow.authentication.application.result.ActionVerificationResult
import com.diid.stayflow.authorization.adapter.outbound.crosscontext.AuthenticationActionVerificationAdapter
import com.diid.stayflow.authorization.adapter.outbound.crosscontext.PropertyContextAdapter
import com.diid.stayflow.authorization.application.port.outbound.ActionVerificationFailure
import com.diid.stayflow.authorization.application.port.outbound.ActionVerificationFailureKind
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationVerificationAction
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.result.AccommodationContextResult
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class AuthorizationAdapterTest {
    @Test fun `provider lifecycle translates to local scope flags without leaking status names`() {
        var status = "active"
        var deletedAt: Instant? = null
        val adapter =
            PropertyContextAdapter(
                object : ReadAccommodationContextUseCase {
                    override fun execute(
                        accommodationId: String,
                        lock: Boolean,
                    ) = AccommodationContextResult(accommodationId, "owner", "Hotel", status, deletedAt)
                },
            )
        assertTrue(adapter.find("hotel")!!.availableToStaff)
        status = "suspended"
        assertFalse(adapter.find("hotel")!!.availableToStaff)
        assertTrue(adapter.find("hotel")!!.visible)
        status = "unknown-provider-state"
        assertFalse(adapter.find("hotel")!!.availableToStaff)
        deletedAt = Instant.EPOCH
        assertFalse(adapter.find("hotel")!!.visible)
    }

    @Test fun `provider verification failures become local typed failures before leaving adapter`() {
        val expected =
            mapOf(
                "OTP_COOLDOWN" to ActionVerificationFailureKind.COOLDOWN,
                "AUTHENTICATION_UNAVAILABLE" to ActionVerificationFailureKind.UNAVAILABLE,
                "INVALID_INPUT" to ActionVerificationFailureKind.INVALID_INPUT,
                "AUTHENTICATION_FAILED" to ActionVerificationFailureKind.UNAUTHENTICATED,
                "NEW_PROVIDER_ERROR" to ActionVerificationFailureKind.UNAUTHENTICATED,
            )
        for ((code, kind) in expected) {
            val request = RequestActionVerificationUseCase { throw ActionVerificationException(code, 20) }
            val consume =
                ConsumeActionVerificationUseCase {
                    com.diid.stayflow.authentication.application.result
                        .ActionVerificationResult(false)
                }
            val adapter =
                AuthenticationActionVerificationAdapter(
                    request,
                    consume,
                    RequestRevokePermissionsVerificationUseCase {
                        request.execute(it)
                    },
                    VerifyRevokePermissionsUseCase { consume.execute(it) },
                )
            val failure =
                assertThrows(ActionVerificationFailure::class.java) {
                    adapter.request(
                        AuthorizationActor(AuthorizationActorType.OWNER, "owner"),
                        AuthorizationVerificationAction("authorization.staff.revoke", "staff", "server-material"),
                    )
                }
            assertEquals(kind, failure.kind)
            assertNotEquals(code, failure.code)
            assertEquals(if (kind == ActionVerificationFailureKind.COOLDOWN) 20L else null, failure.retryAfterSeconds)
        }
    }
}
