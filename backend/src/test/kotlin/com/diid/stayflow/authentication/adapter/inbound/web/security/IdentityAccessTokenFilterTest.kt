package com.diid.stayflow.authentication.adapter.inbound.web.security

import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.springframework.http.HttpMethod
import org.springframework.mock.web.MockFilterChain
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher
import java.util.Collections

class IdentityAccessTokenFilterTest {
    private val filter =
        IdentityAccessTokenFilter(
            object : AuthenticateAccessUseCase {
                override fun execute(query: AuthenticateAccessQuery): AuthenticatedIdentityResult {
                    if (query.accessToken != TOKEN) throw IdentityAuthenticationException()
                    return AuthenticatedIdentityResult("STAFF", "staff-1", "acc-1", null, emptySet(), emptySet())
                }
            },
        )

    @AfterEach fun clear() = SecurityContextHolder.clearContext()

    @Test fun `the bearer scheme is case-insensitive and later readers see the canonical spelling`() {
        for (scheme in listOf("Bearer", "bearer", "BEARER")) {
            SecurityContextHolder.clearContext()
            val request = MockHttpServletRequest("GET", "/api/booking/accommodations/acc-1/bookings")
            request.addHeader("Authorization", "$scheme $TOKEN")
            val chain = MockFilterChain()
            val response = MockHttpServletResponse()
            filter.doFilter(request, response, chain)
            assertEquals(200, response.status, scheme)
            assertNotNull(SecurityContextHolder.getContext().authentication, scheme)
            val forwarded = chain.request as jakarta.servlet.http.HttpServletRequest
            assertEquals("Bearer $TOKEN", forwarded.getHeader("authorization"), scheme)
            assertEquals(listOf("Bearer $TOKEN"), Collections.list(forwarded.getHeaders("Authorization")), scheme)
        }
    }

    @Test fun `another scheme or a wrong token is still 401`() {
        for (header in listOf("Basic $TOKEN", "Bearer wrong", "bearer wrong", "Bearer$TOKEN")) {
            SecurityContextHolder.clearContext()
            val request = MockHttpServletRequest("GET", "/api/booking/accommodations/acc-1/bookings")
            request.addHeader("Authorization", header)
            val chain = MockFilterChain()
            val response = MockHttpServletResponse()
            filter.doFilter(request, response, chain)
            assertEquals(401, response.status, header)
            assertNull(chain.request, header)
        }
    }

    @Test fun `a token that does not verify goes on anonymous on a route that asks for it, and is still 401 elsewhere`() {
        val lenient =
            IdentityAccessTokenFilter(
                object : AuthenticateAccessUseCase {
                    override fun execute(query: AuthenticateAccessQuery): AuthenticatedIdentityResult =
                        if (query.accessToken == TOKEN) {
                            AuthenticatedIdentityResult("STAFF", "staff-1", "acc-1", null, emptySet(), emptySet())
                        } else {
                            throw IdentityAuthenticationException()
                        }
                },
                PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, "/api/telemetry/client-errors"),
            )

        fun send(
            method: String,
            path: String,
            header: String,
        ): Pair<MockHttpServletResponse, MockFilterChain> {
            SecurityContextHolder.clearContext()
            val request = MockHttpServletRequest(method, path)
            request.addHeader("Authorization", header)
            val chain = MockFilterChain()
            val response = MockHttpServletResponse()
            lenient.doFilter(request, response, chain)
            return response to chain
        }
        for (header in listOf("Bearer expired", "Basic $TOKEN")) {
            val (response, chain) = send("POST", "/api/telemetry/client-errors", header)
            assertEquals(200, response.status, header)
            assertNotNull(chain.request, header)
            assertNull(SecurityContextHolder.getContext().authentication, header)
            assertEquals(401, send("POST", "/api/task/anything", header).first.status, header)
            assertEquals(401, send("GET", "/api/telemetry/client-errors", header).first.status, header)
        }
        val (valid, chain) = send("POST", "/api/telemetry/client-errors", "Bearer $TOKEN")
        assertEquals(200, valid.status)
        assertNotNull(chain.request)
        assertNotNull(SecurityContextHolder.getContext().authentication, "a valid token on that route still signs the caller in")
    }

    private companion object {
        const val TOKEN = "valid-token"
    }
}
