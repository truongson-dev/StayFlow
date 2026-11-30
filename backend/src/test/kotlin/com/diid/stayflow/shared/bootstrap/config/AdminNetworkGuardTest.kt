package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.adapter.inbound.web.security.AdminNetworkMarker
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletRequest

class AdminNetworkGuardTest {
    private val production = mapOf(DevelopmentClockGuard.DEPLOYMENT to "production")
    private val secret = "k".repeat(AdminNetworkGuard.SECRET_MIN_LENGTH)

    private fun presenting(value: String) = MockHttpServletRequest().apply { addHeader(AdminNetworkMarker.HEADER, value) }

    private fun refusal(
        environment: Map<String, String>,
        enforced: Boolean,
        secret: String,
    ) = assertThrows(IllegalStateException::class.java) { AdminNetworkGuard.marker(environment, enforced, secret) }.message!!

    @Test fun `production runs enforced with a long enough secret and admits only the right header`() {
        val marker = AdminNetworkGuard.marker(production, enforced = true, secret = secret)
        assertTrue(marker.admits(presenting(secret)))
        assertFalse(marker.admits(MockHttpServletRequest()))
        assertFalse(marker.admits(presenting("other")))
    }

    @Test fun `production refuses to start without a secret or with a short one`() {
        assertTrue(refusal(production, true, "").contains(AdminNetworkGuard.SECRET))
        assertTrue(refusal(production, true, "   ").contains(AdminNetworkGuard.SECRET))
        assertTrue(refusal(production, true, "short").contains("at least"))
    }

    @Test fun `production can break the glass by turning enforcement off, and then admits every request`() {
        val marker = AdminNetworkGuard.marker(production, enforced = false, secret = secret)
        assertTrue(marker.admits(MockHttpServletRequest()))
    }

    @Test fun `a short secret is refused everywhere, so a weak value never reaches a real deployment by accident`() {
        for (environment in listOf(emptyMap(), mapOf(DevelopmentClockGuard.DEPLOYMENT to "staging"))) {
            assertTrue(refusal(environment, true, "short").contains("at least"))
        }
    }

    @Test fun `outside production a blank secret admits nobody and unenforced admits everybody`() {
        for (environment in listOf(emptyMap(), mapOf(DevelopmentClockGuard.DEPLOYMENT to "staging"))) {
            assertFalse(AdminNetworkGuard.marker(environment, true, "").admits(MockHttpServletRequest()))
            assertTrue(AdminNetworkGuard.marker(environment, false, "").admits(MockHttpServletRequest()))
        }
    }

    @Test fun `the enforcement setting is read strictly and a blank or misspelled value stops the start`() {
        assertTrue(AdminNetworkGuard.enforced("true"))
        assertTrue(AdminNetworkGuard.enforced(" TRUE "))
        assertFalse(AdminNetworkGuard.enforced("false"))
        for (raw in listOf("", "  ", "yes", "0", "flase")) {
            val message = assertThrows(IllegalStateException::class.java) { AdminNetworkGuard.enforced(raw) }.message!!
            assertTrue(message.contains(AdminNetworkGuard.ENFORCED) && message.contains("true or false"), message)
        }
    }
}
