package com.diid.stayflow.shared.infrastructure.metrics

import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.springframework.http.server.observation.ServerRequestObservationContext
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.web.servlet.DispatcherServlet

class ExceptionCountingObservationHandlerTest {
    private val registry = SimpleMeterRegistry()
    private val handler = ExceptionCountingObservationHandler(OperationalMetrics(registry))

    private fun finish(
        status: Int,
        client: String? = null,
        error: Throwable? = null,
        parked: Throwable? = null,
    ) {
        val request = MockHttpServletRequest("GET", "/api/x")
        if (client != null) request.addHeader(ClientApp.HEADER, client)
        if (parked != null) request.setAttribute(DispatcherServlet.EXCEPTION_ATTRIBUTE, parked)
        val response = MockHttpServletResponse().also { it.status = status }
        val context = ServerRequestObservationContext(request, response)
        error?.let(context::setError)
        handler.onStop(context)
    }

    private fun count(
        exception: String,
        client: String,
    ) = registry
        .find(MetricNames.EXCEPTIONS)
        .tag("exception", exception)
        .tag("client", client)
        .counter()
        ?.count()

    @Test fun `a server error is counted by the simple class name of its exception and the calling app`() {
        finish(500, "mobile/0.1.13", error = IllegalStateException("boom"))
        finish(500, "mobile/0.1.13", error = IllegalStateException("again"))
        assertEquals(2.0, count("IllegalStateException", "mobile"))
    }

    @Test fun `an exception turned into a response by a handler is found on the request`() {
        finish(500, parked = UnsupportedOperationException("handled"))
        assertEquals(1.0, count("UnsupportedOperationException", "other"))
    }

    @Test fun `a 5xx without any exception is counted as none`() {
        finish(503, "pwa/1")
        assertEquals(1.0, count("none", "pwa"))
    }

    @Test fun `client errors and successes are not failures of the system`() {
        finish(400, error = IllegalArgumentException())
        finish(404)
        finish(200)
        assertNull(registry.find(MetricNames.EXCEPTIONS).counter())
    }
}
