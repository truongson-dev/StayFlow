package com.diid.stayflow.authentication

import com.diid.stayflow.authentication.application.port.outbound.CurrentIdentity
import com.diid.stayflow.authentication.application.port.outbound.UserOnboarding
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.application.service.UserOnboardingService
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class UserOnboardingTest {
    private val records = mutableSetOf<Triple<String, String, String>>()
    private val repository =
        object : UserOnboarding {
            override fun seen(
                subjectType: String,
                subjectId: String,
                platform: String,
            ) = Triple(subjectType, subjectId, platform) in records

            override fun finish(
                subjectType: String,
                subjectId: String,
                platform: String,
                outcome: String,
                at: Instant,
            ) {
                records +=
                    Triple(subjectType, subjectId, platform)
            }
        }
    private var identity: AuthenticatedIdentityResult? = null
    private val service = UserOnboardingService(CurrentIdentity { identity }, repository, Clock.fixed(Instant.EPOCH, ZoneOffset.UTC))

    private fun actor(
        type: String,
        id: String = "same-id",
    ) = AuthenticatedIdentityResult(type, id, null, null, emptySet(), emptySet())

    @Test fun `all human account types can save their own preference without hotel permissions`() {
        for (type in listOf("OWNER", "STAFF", "AGENCY", "ADMIN")) {
            identity = actor(type)
            assertFalse(service.seen("CONSOLE"))
            service.finish("CONSOLE", "SKIPPED")
            assertTrue(service.seen("CONSOLE"))
        }
    }

    @Test fun `account and platform changes never inherit another guide decision`() {
        identity = actor("STAFF", "first")
        service.finish("EXTENSION", "COMPLETED")
        assertFalse(service.seen("MOBILE"))
        identity = actor("STAFF", "second")
        assertFalse(service.seen("EXTENSION"))
        identity = actor("OWNER", "first")
        assertFalse(service.seen("EXTENSION"))
    }

    @Test fun `anonymous guest and unknown identities cannot read or write guide records`() {
        for (type in listOf(null, "GUEST", "SERVICE")) {
            identity = type?.let { actor(it) }
            assertThrows(IdentityAuthenticationException::class.java) { service.seen("CONSOLE") }
            assertThrows(IdentityAuthenticationException::class.java) { service.finish("CONSOLE", "COMPLETED") }
        }
        assertTrue(records.isEmpty())
    }

    @Test fun `unsupported platform and nonterminal outcomes are rejected`() {
        identity = actor("OWNER")
        for (platform in listOf("", "console", "PWA", "CONSOLE/other")) {
            assertThrows(IdentityAuthenticationException::class.java) { service.seen(platform) }
            assertThrows(IdentityAuthenticationException::class.java) { service.finish(platform, "COMPLETED") }
        }
        for (outcome in listOf("", "STARTED", "DONE", "skipped")) {
            assertThrows(IdentityAuthenticationException::class.java) {
                service.finish("MOBILE", outcome)
            }
        }
        assertTrue(records.isEmpty())
    }
}
