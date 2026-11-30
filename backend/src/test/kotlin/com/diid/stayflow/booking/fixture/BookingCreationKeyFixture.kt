package com.diid.stayflow.booking.fixture

import org.springframework.test.web.servlet.request.RequestPostProcessor
import java.util.UUID

private val bookingCreation = Regex("^/api/booking/accommodations/[^/]+/bookings$")

/**
 * Booking creation requires `Idempotency-Key`. Tests that do not exercise replay get a fresh key per request, so two
 * identical bodies still open two bookings; a test that sets its own key keeps it.
 */
val bookingCreationKey =
    RequestPostProcessor { request ->
        val creation = request.method == "POST" && bookingCreation.matches(request.requestURI.orEmpty())
        if (creation && request.getHeader("Idempotency-Key") == null) request.addHeader("Idempotency-Key", "fixture-${UUID.randomUUID()}")
        request
    }
