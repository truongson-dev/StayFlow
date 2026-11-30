package com.diid.stayflow.staff

import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.result.ActionVerificationException
import com.diid.stayflow.staff.adapter.outbound.crosscontext.AuthenticationStaffActionAdapter
import com.diid.stayflow.staff.application.port.outbound.StaffActor
import com.diid.stayflow.staff.application.port.outbound.StaffVerificationAction
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.exception.StaffFailureKind
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

/** B58: an OTP resend cooldown tells the Owner how long to wait instead of reading as a failed verification. */
class StaffActionAdapterTest {
    private val owner = StaffActor("OWNER", "owner-1", "acc-1")

    @Test fun `a cooldown keeps its own code and the retry delay`() {
        val failure =
            assertThrows<StaffFailure> {
                adapter("OTP_COOLDOWN", 42).request(owner, StaffVerificationAction("staff.create-manager", "hotel", "staff-create"))
            }

        assertEquals("STAFF_VERIFICATION_COOLDOWN", failure.code)
        assertEquals(StaffFailureKind.COOLDOWN, failure.kind)
        assertEquals(42L, failure.retryAfterSeconds)
    }

    @Test fun `other provider errors stay a failed verification without a delay`() {
        for ((provider, kind) in listOf(
            "AUTHENTICATION_UNAVAILABLE" to StaffFailureKind.UNAVAILABLE,
            "AUTHENTICATION_FAILED" to StaffFailureKind.UNAUTHENTICATED,
            "provider-private-new-code" to StaffFailureKind.INVALID_INPUT,
        )) {
            val failure =
                assertThrows<StaffFailure> {
                    adapter(provider, null).request(owner, StaffVerificationAction("staff.create-manager", "hotel", "staff-create"))
                }

            assertEquals("STAFF_VERIFICATION_FAILED", failure.code, provider)
            assertEquals(kind, failure.kind, provider)
            assertNull(failure.retryAfterSeconds, provider)
        }
    }

    private fun adapter(
        provider: String,
        retryAfterSeconds: Long?,
    ) = AuthenticationStaffActionAdapter(
        RequestActionVerificationUseCase { throw ActionVerificationException(provider, retryAfterSeconds) },
        ConsumeActionVerificationUseCase { error("unused") },
    )
}
