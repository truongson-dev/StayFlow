package com.diid.stayflow.guest

import com.diid.stayflow.guest.application.command.GuestActor
import com.diid.stayflow.guest.application.port.inbound.ReadGuestIdentityUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestAuditEvent
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.query.GuestIdentityQuery
import com.diid.stayflow.guest.application.result.GuestOperationException
import com.diid.stayflow.guest.application.result.GuestOperationFailureKind
import com.diid.stayflow.guest.application.service.GuestAuditTrail
import com.diid.stayflow.guest.application.service.ViewGuestIdentityService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class GuestIdentityViewTest {
    private val events = mutableListOf<GuestAuditEvent>()
    private val now = Instant.parse("2026-10-31T01:00:00Z")
    private val query = GuestIdentityQuery("hotel", "identity")
    private val work =
        object : GuestUnitOfWork {
            override fun <T> execute(block: () -> T) = block()

            override fun <T> executeNew(block: () -> T) = block()
        }

    private fun view(failure: GuestOperationException) =
        ViewGuestIdentityService(
            ReadGuestIdentityUseCase { throw failure },
            work,
            GuestAuditTrail({ events.add(it) }, { GuestActor("STAFF", "reception", "hotel") }),
            Clock.fixed(now, ZoneOffset.UTC),
        )

    @Test fun `authorized purged view is audited without personal values`() {
        val failure = GuestOperationException("GUEST_IDENTITY_PURGED", GuestOperationFailureKind.GONE, "Deleted")
        assertEquals(failure, assertThrows(GuestOperationException::class.java) { view(failure).execute(query) })
        assertEquals(1, events.size)
        assertEquals("guest.identity_viewed", events.single().actionCode)
        assertEquals("reception", events.single().actorId)
        assertEquals(now, events.single().occurredAt)
        assertEquals(emptyMap<String, Any?>(), events.single().details)
        assertEquals(emptyMap<String, Any?>(), events.single().changes)
    }

    @Test fun `denied and unavailable reads do not record a successful view`() {
        for (kind in listOf(
            GuestOperationFailureKind.FORBIDDEN,
            GuestOperationFailureKind.NOT_FOUND,
            GuestOperationFailureKind.UNAVAILABLE,
        )) {
            val failure = GuestOperationException("GUEST_${kind.name}", kind, "Unavailable")
            assertThrows(GuestOperationException::class.java) { view(failure).execute(query) }
        }
        assertEquals(emptyList<GuestAuditEvent>(), events)
    }
}
