package com.diid.stayflow.inventory

import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.result.ActorContextResult
import com.diid.stayflow.booking.application.port.inbound.BookingAuditLinksUseCase
import com.diid.stayflow.booking.application.result.BookingAuditLinksResult
import com.diid.stayflow.booking.application.result.BookingAuditRoomResult
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.HotelInventoryAuditAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.InventoryAuditItemLabels
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryGuestStay
import com.diid.stayflow.inventory.application.port.outbound.InventoryGuestStays
import com.diid.stayflow.inventory.domain.model.CatalogItem
import com.diid.stayflow.inventory.domain.model.ItemDetails
import com.diid.stayflow.inventory.domain.model.ItemGroup
import com.diid.stayflow.inventory.domain.model.ItemType
import com.diid.stayflow.inventory.domain.port.outbound.CatalogItemRepository
import com.diid.stayflow.inventory.domain.port.outbound.InternalItemRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.time.Instant

class HotelInventoryAuditAdapterTest {
    @Test fun `cash receipt captures scoped labels without attributing other booking rooms`() {
        val recorded = mutableListOf<RecordAuditEventCommand>()
        val adapter =
            HotelInventoryAuditAdapter(
                RecordAuditEventUseCase { recorded.add(it) },
                object : InventoryGuestStays {
                    override fun find(
                        accommodationId: String,
                        reservationId: String,
                    ): InventoryGuestStay {
                        assertEquals("hotel", accommodationId)
                        assertEquals("stay", reservationId)
                        return InventoryGuestStay(Instant.MAX, null, "room-1")
                    }

                    override fun lock(
                        accommodationId: String,
                        reservationId: String,
                    ): InventoryGuestStay? = error("Audit reads must not acquire stay locks")
                },
                BookingAuditLinksUseCase { hotel, booking ->
                    assertEquals("hotel", hotel)
                    assertEquals("booking", booking)
                    BookingAuditLinksResult(
                        booking,
                        "BK-001",
                        listOf(
                            BookingAuditRoomResult("room-1", "101"),
                            BookingAuditRoomResult("room-2", "102"),
                        ),
                    )
                },
                ReadActorContextUseCase { query ->
                    assertEquals("hotel", query.accommodationId)
                    assertEquals("STAFF", query.type)
                    assertEquals("collector", query.id)
                    ActorContextResult("STAFF", "collector", "hotel", "synthetic@example.test", true, "Housekeeper")
                },
                InventoryAuditItemLabels(mock(CatalogItemRepository::class.java), mock(InternalItemRepository::class.java)),
            )
        adapter.record(event())
        val result = recorded.single()
        assertEquals("collector", result.details["collectedBy"])
        assertEquals("Housekeeper", result.details["collectedByName"])
        assertEquals("DV001", result.links.single { it.entityType == "service_order" }.entityLabel)
        assertFalse(result.changes.containsKey("code"))
        assertEquals("BK-001", result.links.single { it.entityType == "booking" }.entityLabel)
        assertEquals("101", result.links.single { it.entityType == "room" }.entityLabel)
        assertFalse(result.links.any { it.entityId == "room-2" })
        assertEquals("payment", result.links.single { it.entityType == "payment" }.entityId)
    }

    @Test fun `missing scoped references preserve identifiers without invented labels`() {
        val recorded = mutableListOf<RecordAuditEventCommand>()
        val adapter =
            HotelInventoryAuditAdapter(
                RecordAuditEventUseCase { recorded.add(it) },
                object : InventoryGuestStays {
                    override fun find(
                        accommodationId: String,
                        reservationId: String,
                    ): InventoryGuestStay? = null

                    override fun lock(
                        accommodationId: String,
                        reservationId: String,
                    ): InventoryGuestStay? = error("Audit reads must not acquire stay locks")
                },
                BookingAuditLinksUseCase { _, _ -> null },
                ReadActorContextUseCase { null },
                InventoryAuditItemLabels(mock(CatalogItemRepository::class.java), mock(InternalItemRepository::class.java)),
            )
        adapter.record(event())
        val result = recorded.single()
        assertEquals("collector", result.details["collectedBy"])
        assertFalse(result.details.containsKey("collectedByName"))
        assertEquals("booking", result.links.single { it.entityType == "booking" }.entityId)
        assertNull(result.links.single { it.entityType == "booking" }.entityLabel)
        assertFalse(result.links.any { it.entityType == "room" })
    }

    @Test fun `line labels query only originating hotel and correct inventory store`() {
        val catalog = mock(CatalogItemRepository::class.java)
        val internal = mock(InternalItemRepository::class.java)
        val now = Instant.parse("2026-10-18T00:00:00Z")
        `when`(catalog.findAll("hotel", setOf("item"), false)).thenReturn(
            listOf(
                CatalogItem(
                    "item",
                    "hotel",
                    "SP001",
                    ItemType.GOODS,
                    ItemDetails("Water", ItemGroup.MINIBAR, "bottle", 10000, false, 0),
                    5,
                    true,
                    now,
                    now,
                ),
            ),
        )
        val labels = InventoryAuditItemLabels(catalog, internal)
        assertEquals(mapOf("item" to ("SP001" to "Water")), labels.find("hotel", false, setOf("item")))
        assertEquals(emptyMap<String, Pair<String, String>>(), labels.find("foreign", false, setOf("item")))
        verify(catalog).findAll("hotel", setOf("item"), false)
        verify(catalog).findAll("foreign", setOf("item"), false)
        verifyNoInteractions(internal)
    }

    private fun event() =
        InventoryAuditEvent(
            accommodationId = "hotel",
            actionCode = "service.cash_received",
            actorType = "STAFF",
            actorId = "receptionist",
            targetType = "service_order",
            targetId = "order",
            occurredAt = Instant.parse("2026-10-18T00:00:00Z"),
            before = mapOf("code" to "DV001", "total" to 30000L),
            after = mapOf("code" to "DV001", "total" to 30000L, "cashReceived" to true),
            details = mapOf("collectedBy" to "collector", "amount" to 30000L),
            links = mapOf("booking" to "booking", "reservation" to "stay", "payment" to "payment"),
        )
}
