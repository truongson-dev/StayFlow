package com.diid.stayflow.pricing

import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.pricing.adapter.outbound.crosscontext.HotelPricingAuditAdapter
import com.diid.stayflow.pricing.application.port.outbound.PricingAuditEvent
import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeFactsUseCase
import com.diid.stayflow.property.application.result.RoomTypeFactResult
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.time.Instant

class HotelPricingAuditAdapterTest {
    @Test fun `room rate captures hotel scoped room type label and never reuses another hotels label`() {
        val recorded = mutableListOf<RecordAuditEventCommand>()
        val adapter =
            HotelPricingAuditAdapter(
                RecordAuditEventUseCase { recorded.add(it) },
                object : ReadRoomTypeFactsUseCase {
                    override fun execute(accommodationId: String): List<RoomTypeFactResult> =
                        if (accommodationId == "hotel") {
                            listOf(RoomTypeFactResult("type", "DLX", "Deluxe", 2, 0, 3, 1, true))
                        } else {
                            emptyList()
                        }
                },
            )
        val event =
            PricingAuditEvent(
                "hotel",
                "pricing.rate.updated",
                "OWNER",
                "owner",
                "room_type_rate",
                "rate",
                Instant.parse("2026-10-18T00:00:00Z"),
                before = mapOf("priceDay" to 300000L),
                after = mapOf("priceDay" to 400000L),
                links = mapOf("room_type" to "type"),
            )
        adapter.record(event)
        adapter.record(event.copy(accommodationId = "other-hotel"))
        assertEquals("DLX · Deluxe", recorded[0].links.single().entityLabel)
        assertNull(recorded[1].links.single().entityLabel)
        assertEquals(mapOf("before" to 300000L, "after" to 400000L), recorded[0].changes["priceDay"])
    }
}
