package com.diid.stayflow.property.application

import com.diid.stayflow.property.application.port.outbound.PropertyAudit
import com.diid.stayflow.property.application.port.outbound.PropertyAuditEvent
import com.diid.stayflow.property.application.service.recordRoomTransition
import com.diid.stayflow.property.domain.model.Room
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class RoomTransitionAuditTest {
    @Test
    fun `system effects record only actual status transitions`() {
        val now = Instant.parse("2026-10-18T00:00:00Z")
        val room = Room.create("room", "hotel", "101", null, "type", "floor", "dirty", now)
        val events = mutableListOf<PropertyAuditEvent>()
        val audit = PropertyAudit { events.add(it) }
        audit.recordRoomTransition(room, room, "DIRTY", "DIRTY", "CLEANING_COMPLETED")
        assertTrue(events.isEmpty())
        val ready = room.changeDetails("101", null, "type", "floor", "ready", now.plusSeconds(1))
        audit.recordRoomTransition(room, ready, "DIRTY", "READY", "CLEANING_COMPLETED")
        assertEquals("SYSTEM", events.single().actorType)
        assertEquals(null, events.single().actorId)
        assertEquals("CLEANING_COMPLETED", events.single().details["source"])
        assertEquals(mapOf("before" to "DIRTY", "after" to "READY"), events.single().changes["status"])
    }
}
