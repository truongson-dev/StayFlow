package com.diid.stayflow.notification

import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.service.NotificationAccessPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class NotificationAccessPolicyTest {
    private val now = Instant.parse("2026-09-11T00:00:00Z")
    private val policy = NotificationAccessPolicy()

    private fun check(
        active: Boolean = true,
        propertyActive: Boolean = true,
        actorScope: String = "hotel",
        manager: Boolean = false,
        start: Instant? = null,
        end: Instant? = null,
        ended: Instant? = null,
    ) = policy.requireStaff("STAFF", "staff", actorScope, "hotel", active, propertyActive, manager, start, end, ended, now)

    @Test fun `missing future expired and ended shifts have their own refusal code`() {
        listOf(
            Triple(null, null, null),
            Triple(now.plusSeconds(1), now.plusSeconds(60), null),
            Triple(now.minusSeconds(60), now, null),
            Triple(now.minusSeconds(60), now.plusSeconds(60), now),
        ).forEach { (start, end, ended) ->
            val failure = assertThrows(NotificationFailure::class.java) { check(start = start, end = end, ended = ended) }
            assertEquals("WORK_SHIFT_REQUIRED", failure.code)
        }
        check(start = now, end = now.plusSeconds(1))
        check(manager = true)
        policy.requireOwner("OWNER", "owner", true, true, true)
    }

    @Test fun `inactive identities properties and foreign tenants never become shift prompts`() {
        assertEquals("NOTIFICATION_FORBIDDEN", assertThrows(NotificationFailure::class.java) { check(active = false) }.code)
        assertEquals("NOTIFICATION_FORBIDDEN", assertThrows(NotificationFailure::class.java) { check(propertyActive = false) }.code)
        assertEquals("NOTIFICATION_NOT_FOUND", assertThrows(NotificationFailure::class.java) { check(actorScope = "other") }.code)
    }
}
