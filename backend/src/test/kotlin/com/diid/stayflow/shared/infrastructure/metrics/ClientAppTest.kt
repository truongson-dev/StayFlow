package com.diid.stayflow.shared.infrastructure.metrics

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class ClientAppTest {
    @Test fun `the four apps are named by the part before the version and the version is dropped`() {
        assertEquals("extension", ClientApp.of("extension/0.1.13"))
        assertEquals("mobile", ClientApp.of("mobile/0.1.13"))
        assertEquals("pwa", ClientApp.of("pwa/1.2.3-rc.4"))
        assertEquals("console", ClientApp.of("console/0.1.13"))
        assertEquals("console", ClientApp.of("Console"))
    }

    @Test fun `a missing, unknown or oversized header is other and can never mint a tag value`() {
        assertEquals("other", ClientApp.of(null))
        assertEquals("other", ClientApp.of(""))
        assertEquals("other", ClientApp.of("curl/8.0"))
        assertEquals("other", ClientApp.of("extension2/1"))
        assertEquals("other", ClientApp.of("extension/" + "9".repeat(100)))
    }

    @Test fun `known is null for everything that is not one of the four apps`() {
        assertEquals("pwa", ClientApp.known("pwa/0.1.13"))
        assertNull(ClientApp.known(null))
        assertNull(ClientApp.known("other"))
        assertNull(ClientApp.known("bot/1"))
    }
}
