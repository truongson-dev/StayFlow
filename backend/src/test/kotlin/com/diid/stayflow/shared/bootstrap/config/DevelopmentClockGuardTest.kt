package com.diid.stayflow.shared.bootstrap.config

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import java.time.Clock
import java.time.Duration
import java.time.Instant

class DevelopmentClockGuardTest {
    private val development = mapOf(DevelopmentClockGuard.DEPLOYMENT to "development")

    private fun clock(
        environment: Map<String, String>,
        push: Boolean = false,
        diflow: Boolean = false,
    ) = DevelopmentClockGuard.clock(environment, push, diflow)

    private fun refusal(
        environment: Map<String, String>,
        push: Boolean = false,
        diflow: Boolean = false,
    ) = assertThrows(IllegalStateException::class.java) { clock(environment, push, diflow) }.message!!

    @Test fun `without an offset every deployment gets the system UTC clock, whatever else is enabled`() {
        for (environment in listOf(
            emptyMap(),
            mapOf(DevelopmentClockGuard.DEPLOYMENT to "production"),
            mapOf(DevelopmentClockGuard.OFFSET to "", DevelopmentClockGuard.DEPLOYMENT to "production"),
            mapOf(DevelopmentClockGuard.OFFSET to "  "),
        )) {
            assertEquals(Clock.systemUTC(), clock(environment, push = true, diflow = true))
        }
    }

    @ParameterizedTest
    @ValueSource(strings = ["development", "staging"])
    fun `an allowed deployment runs behind wall time by exactly the offset`(deployment: String) {
        val environment = mapOf(DevelopmentClockGuard.DEPLOYMENT to deployment)
        val offset = clock(environment + (DevelopmentClockGuard.OFFSET to "-P3DT2H"))
        val drift = Duration.between(offset.instant(), Instant.now()).minus(Duration.parse("P3DT2H"))
        assertTrue(drift.abs() < Duration.ofSeconds(5), "drift $drift")
        val limit = clock(environment + (DevelopmentClockGuard.OFFSET to "-P31D"))
        assertTrue(Duration.between(limit.instant(), Instant.now()) >= Duration.ofDays(31).minusSeconds(5))
    }

    @ParameterizedTest
    @ValueSource(strings = ["production", "Development", "Staging", ""])
    fun `an offset outside the allowed deployments refuses startup`(deployment: String) {
        val message = refusal(mapOf(DevelopmentClockGuard.OFFSET to "-PT1H", DevelopmentClockGuard.DEPLOYMENT to deployment))
        assertTrue(message.contains("STAYFLOW_DEPLOYMENT_ENVIRONMENT=development"), message)
    }

    @Test fun `an offset with no deployment marker refuses startup`() {
        refusal(mapOf(DevelopmentClockGuard.OFFSET to "-PT1H"))
    }

    @ParameterizedTest
    @ValueSource(strings = ["P1D", "PT0S", "-P32D", "-PT744H1S", "-3d", "yesterday"])
    fun `only a negative ISO-8601 offset of at most 31 days is accepted`(offset: String) {
        refusal(development + (DevelopmentClockGuard.OFFSET to offset))
    }

    @ParameterizedTest
    @ValueSource(strings = ["development", "staging"])
    fun `guest web push refuses an offset but is allowed on wall clock`(deployment: String) {
        val environment = mapOf(DevelopmentClockGuard.DEPLOYMENT to deployment)
        assertEquals(Clock.systemUTC(), DevelopmentClockGuard.clock(environment, false, false, true))
        assertThrows(IllegalStateException::class.java) {
            DevelopmentClockGuard.clock(environment + (DevelopmentClockGuard.OFFSET to "-P1D"), false, false, true)
        }
    }

    @ParameterizedTest
    @ValueSource(strings = ["development", "staging"])
    fun `push or DiFlow delivery cannot run with an offset`(deployment: String) {
        val offset = mapOf(DevelopmentClockGuard.DEPLOYMENT to deployment, DevelopmentClockGuard.OFFSET to "-P1D")
        assertTrue(refusal(offset, push = true).contains("push"))
        assertTrue(refusal(offset, diflow = true).contains("DiFlow"))
    }
}
