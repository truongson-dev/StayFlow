package com.diid.stayflow.notification.adapter

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.notification.adapter.outbound.crosscontext.AuthenticationGuestWebPushIdentity
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class GuestWebPushIdentityTest {
    private fun adapter(identity: AuthenticatedIdentityResult?) =
        AuthenticationGuestWebPushIdentity(
            object : ReadCurrentIdentityUseCase {
                override fun execute() = identity
            },
        )

    private val guest = AuthenticatedIdentityResult("GUEST", "stay", "hotel", null, emptySet(), emptySet(), sessionId = "device")

    @Test fun `only authenticated guest cookie supplies scoped push identity`() {
        val actor = adapter(guest).current()
        assertEquals("device", actor.sessionId)
        assertEquals("hotel", actor.accommodationId)
        assertEquals("stay", actor.reservationId)
    }

    @Test fun `bearer guest staff and unauthenticated callers cannot register guest push`() {
        for (identity in listOf(null, guest.copy(sessionId = null), guest.copy(type = "STAFF"), guest.copy(accommodationId = null))) {
            val failure = assertThrows(NotificationFailure::class.java) { adapter(identity).current() }
            assertEquals("NOTIFICATION_UNAUTHENTICATED", failure.code)
        }
    }
}
