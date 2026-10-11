package com.diid.stayflow.authentication.adapter.inbound.web.security

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletRequest

class GuestDeviceCookiePolicyTest {
    @Test fun `origin configuration normalizes base paths but rejects credentials queries fragments and public HTTP`() {
        val first = GuestDeviceCookiePolicy("https://guest.example.test:443/guest/path")
        assertEquals("https://guest.example.test", first.origin)
        assertEquals(first.cookieName, GuestDeviceCookiePolicy("https://guest.example.test/").cookieName)
        assertNotEquals(first.cookieName, GuestDeviceCookiePolicy("https://guest.example.test:10189/").cookieName)
        assertEquals("http://localhost:3010", GuestDeviceCookiePolicy("http://localhost:3010/base").origin)
        for (invalid in listOf(
            "http://guest.example.test",
            "https://user:password@guest.example.test",
            "https://guest.example.test/?a=b",
            "https://guest.example.test/#token",
            "file:///guest",
        )) {
            assertThrows(IllegalArgumentException::class.java) { GuestDeviceCookiePolicy(invalid) }
        }
    }

    @Test fun `unsafe requests require explicit guest intent trusted origin and safe fetch metadata`() {
        val policy = GuestDeviceCookiePolicy("https://guest.example.test")
        val request = MockHttpServletRequest("POST", "/api/task/accommodations/hotel/tasks")
        request.addHeader(GuestDeviceCookiePolicy.HEADER, "1")
        assertFalse(policy.allowed(request))
        request.addHeader("Origin", "https://guest.example.test")
        assertTrue(policy.allowed(request))
        request.addHeader("Sec-Fetch-Site", "cross-site")
        assertFalse(policy.allowed(request))
        request.removeHeader("Sec-Fetch-Site")
        request.removeHeader("Origin")
        request.addHeader("Origin", "https://guest.example.test:10189")
        assertFalse(policy.allowed(request))
        request.addHeader("X-Forwarded-Host", "guest.example.test")
        assertFalse(policy.allowed(request))
    }

    @Test fun `safe requests still require explicit guest intent and reject a supplied foreign origin`() {
        val policy = GuestDeviceCookiePolicy("https://guest.example.test")
        val request = MockHttpServletRequest("GET", GuestDeviceCookiePolicy.PATH)
        assertFalse(policy.allowed(request))
        request.addHeader(GuestDeviceCookiePolicy.HEADER, "1")
        assertTrue(policy.allowed(request))
        request.addHeader("Origin", "https://attacker.example.test")
        assertFalse(policy.allowed(request))
    }
}
