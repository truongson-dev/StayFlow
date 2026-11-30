package com.diid.stayflow.shared.infrastructure.metrics

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.springframework.http.server.observation.ServerRequestObservationContext
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse

class ClientTagObservationConventionTest {
    private val convention = ClientTagObservationConvention()

    private fun tags(header: String?): Map<String, String> {
        val request = MockHttpServletRequest("GET", "/api/x")
        if (header != null) request.addHeader(ClientApp.HEADER, header)
        val context = ServerRequestObservationContext(request, MockHttpServletResponse())
        return convention.getLowCardinalityKeyValues(context).associate { it.key to it.value }
    }

    @Test fun `http server requests carry the client app and keep Spring's own tags`() {
        val tags = tags("extension/0.1.13")
        assertEquals("extension", tags["client"])
        assertEquals("GET", tags["method"])
        assertEquals("200", tags["status"])
        assertEquals("none", tags["exception"])
    }

    @Test fun `the build version is never a tag value and a missing or foreign header is other`() {
        assertFalse(tags("mobile/0.1.13").values.any { it.contains("0.1.13") })
        assertEquals("other", tags(null)["client"])
        assertEquals("other", tags("Mozilla/5.0")["client"])
    }
}
