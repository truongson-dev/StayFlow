package com.diid.stayflow.shared.infrastructure.metrics

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Duration

class ClientErrorRateLimiterTest {
    private val clock = SteppingClock()

    @Test fun `an address may report up to the limit per window and is told how long to wait after that`() {
        val limiter = ClientErrorRateLimiter(clock, 60, 3)
        repeat(3) { assertNull(limiter.retryAfterSeconds("1.1.1.1")) }
        clock.advance(Duration.ofSeconds(20))
        assertEquals(40L, limiter.retryAfterSeconds("1.1.1.1"))
        assertNull(limiter.retryAfterSeconds("2.2.2.2"))
    }

    @Test fun `the window reopens once it has passed`() {
        val limiter = ClientErrorRateLimiter(clock, 60, 1)
        assertNull(limiter.retryAfterSeconds("1.1.1.1"))
        assertTrue(limiter.retryAfterSeconds("1.1.1.1")!! >= 1)
        clock.advance(Duration.ofSeconds(60))
        assertNull(limiter.retryAfterSeconds("1.1.1.1"))
    }

    @Test fun `a flood from many addresses cannot grow the table past its bound`() {
        val limiter = ClientErrorRateLimiter(clock, 60, 5, maxKeys = 3)
        listOf("a", "b", "c").forEach { assertNull(limiter.retryAfterSeconds(it)) }
        assertEquals(60L, limiter.retryAfterSeconds("d"))
        assertNull(limiter.retryAfterSeconds("a")) // a known address is still served
        clock.advance(Duration.ofSeconds(61))
        assertNull(limiter.retryAfterSeconds("d")) // expired windows made room
    }
}
