package com.diid.stayflow.authentication.adapter.inbound.web.security

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockFilterChain
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse

class AdminNetworkMarkerTest {
    private val secret = "s".repeat(40)

    private fun request(
        path: String = "/api/auth/otp/request",
        vararg edge: String,
    ) = MockHttpServletRequest("GET", path).apply { edge.forEach { addHeader(AdminNetworkMarker.HEADER, it) } }

    @Test fun `only the exact shared secret admits a request`() {
        val marker = AdminNetworkMarker.enforced(secret)
        assertTrue(marker.admits(request(edge = arrayOf(secret))))
        assertFalse(marker.admits(request()))
        assertFalse(marker.admits(request(edge = arrayOf(secret + "x"))))
        assertFalse(marker.admits(request(edge = arrayOf(secret.dropLast(1)))))
        assertFalse(marker.admits(request(edge = arrayOf(""))))
        assertFalse(marker.admits(request(edge = arrayOf(secret.uppercase()))))
    }

    @Test fun `a repeated header counts as absent even when one value is right`() {
        val marker = AdminNetworkMarker.enforced(secret)
        assertFalse(marker.admits(request(edge = arrayOf(secret, secret))))
        assertFalse(marker.admits(request(edge = arrayOf("forged", secret))))
    }

    @Test fun `a blank secret admits nobody, not even a blank header`() {
        for (blank in listOf(null, "", "   ")) {
            val marker = AdminNetworkMarker.enforced(blank)
            assertFalse(marker.admits(request()))
            assertFalse(marker.admits(request(edge = arrayOf(""))))
            assertFalse(marker.admits(request(edge = arrayOf("   "))))
        }
    }

    @Test fun `an unenforced marker admits every request`() {
        assertTrue(AdminNetworkMarker.unenforced().admits(request()))
    }

    @Test fun `the filter records the origin and hides admin-only routes with a plain 404 from the public side`() {
        val filter = AdminNetworkFilter(AdminNetworkMarker.enforced(secret), listOf("/api/notification/admin/**"))
        for ((edge, inside) in listOf(emptyArray<String>() to false, arrayOf(secret) to true)) {
            val request = request("/api/auth/me", *edge)
            val chain = MockFilterChain()
            val response = MockHttpServletResponse()
            filter.doFilter(request, response, chain)
            assertEquals(inside, AdminNetworkFilter.viaAdminNetwork(request))
            assertEquals(request, chain.request, "an ordinary route always reaches the application")
            assertEquals(200, response.status)
        }
        val hidden = MockHttpServletResponse()
        val hiddenChain = MockFilterChain()
        filter.doFilter(request("/api/notification/admin/stream"), hidden, hiddenChain)
        assertEquals(404, hidden.status)
        assertEquals("""{"code":"NOT_FOUND","message":"No API route matches the request"}""", hidden.contentAsString)
        assertEquals(null, hiddenChain.request, "the request never reaches the application")
        val shown = MockHttpServletResponse()
        val shownChain = MockFilterChain()
        filter.doFilter(request("/api/notification/admin/stream", secret), shown, shownChain)
        assertEquals(200, shown.status)
        assertTrue(shownChain.request != null)
    }

    @Test fun `a request the filter never saw is not from the admin network`() {
        assertFalse(AdminNetworkFilter.viaAdminNetwork(MockHttpServletRequest()))
    }
}
