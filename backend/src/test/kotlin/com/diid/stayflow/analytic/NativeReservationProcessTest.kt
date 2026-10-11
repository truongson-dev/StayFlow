package com.diid.stayflow.analytic

import com.diid.stayflow.analytic.domain.model.CheckInCase
import com.diid.stayflow.analytic.domain.model.CheckInFacts
import com.diid.stayflow.analytic.domain.model.CheckoutCase
import com.diid.stayflow.analytic.domain.model.CheckoutOpening
import com.diid.stayflow.analytic.domain.model.CheckoutRoom
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

class NativeReservationProcessTest {
    private val now = Instant.parse("2026-10-21T04:00:00Z")

    @Test fun `walk-in checkin process is identified by the actual reservation without a synthetic booking`() {
        val facts =
            CheckInFacts(
                null,
                "stay",
                "room",
                "stay",
                "WALKIN",
                "clerk",
                now,
                emptyList(),
                false,
                true,
                1,
                0,
                0,
                now.plusSeconds(86400),
            )
        val events = CheckInCase.record(facts) { UUID.randomUUID().toString() }
        assertTrue(events.isNotEmpty())
        assertTrue(events.all { it.attributes["booking_id"] == null })
        assertTrue(events.all { it.attributes["booking_room_id"] == "stay" })
        assertTrue(events.any { it.attributes["reservation_id"] == "stay" })
    }

    @Test fun `standalone checkout starts a room process with optional commercial origin`() {
        val drafts =
            CheckoutCase.open(
                CheckoutRoom(null, "stay", "room"),
                CheckoutOpening.GUEST,
                "stay",
                now,
                { UUID.randomUUID().toString() },
            )
        assertTrue(drafts.isNotEmpty())
        assertTrue(drafts.all { it.attributes["booking_id"] == null })
        assertTrue(drafts.all { it.attributes["booking_room_id"] == "stay" })
    }
}
