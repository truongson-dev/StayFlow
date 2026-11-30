package com.diid.stayflow.shared.infrastructure.metrics

import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import jakarta.servlet.FilterChain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockAsyncContext
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.context.SecurityContextHolder
import java.time.Duration

class RequestActivityFilterTest {
    private val clock = SteppingClock()
    private val registry = SimpleMeterRegistry()
    private val activity = RequestActivity(registry, clock) { "Hotel" }
    private val filter =
        RequestActivityFilter(activity) {
            (it as? String)?.let { id ->
                ActivityActor("STAFF:$id", "receptionist", "acc-1")
            }
        }

    @AfterEach fun clear() = SecurityContextHolder.clearContext()

    private fun signIn(principal: String?) {
        SecurityContextHolder.getContext().authentication =
            principal?.let { UsernamePasswordAuthenticationToken(it, null, emptyList()) }
    }

    private fun online() =
        registry
            .find(MetricNames.USERS_ONLINE)
            .tag("role", "receptionist")
            .gauge()
            ?.value() ?: 0.0

    @Test fun `an authenticated request is recorded and an anonymous one is not`() {
        signIn(null)
        filter.doFilter(MockHttpServletRequest("GET", "/api/x"), MockHttpServletResponse(), FilterChain { _, _ -> })
        assertEquals(0.0, online())
        signIn("1")
        filter.doFilter(MockHttpServletRequest("GET", "/api/x"), MockHttpServletResponse(), FilterChain { _, _ -> })
        assertEquals(1.0, online())
    }

    @Test fun `a request that turned asynchronous holds its principal online until the stream completes`() {
        signIn("1")
        val request = MockHttpServletRequest("GET", "/api/notification/stream")
        request.isAsyncSupported = true
        filter.doFilter(request, MockHttpServletResponse(), FilterChain { rq, _ -> rq.startAsync() })
        clock.advance(Duration.ofMinutes(30))
        assertEquals(1.0, online())
        (request.asyncContext as MockAsyncContext).complete()
        assertEquals(0.0, online())
    }

    @Test fun `a failing actor mapping never fails the request`() {
        val brittle = RequestActivityFilter(activity) { throw IllegalStateException("odd principal") }
        signIn("1")
        var reached = false
        brittle.doFilter(MockHttpServletRequest("GET", "/api/x"), MockHttpServletResponse(), FilterChain { _, _ -> reached = true })
        assertEquals(true, reached)
    }
}
