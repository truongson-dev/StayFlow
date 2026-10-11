package com.diid.stayflow.property.adapter

import com.diid.stayflow.property.adapter.outbound.crosscontext.StaffActivityAdapter
import com.diid.stayflow.property.application.port.outbound.PropertyAuditEvent
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind
import com.diid.stayflow.staff.application.command.AppendStaffActivityCommand
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class HotelPropertyAuditCaptureTest {
    private val now = Instant.parse("2026-10-18T00:00:00Z")

    @Test
    fun `owner changes enter hotel audit without inventing a staff activity`() {
        val events = mutableListOf<PropertyAuditEvent>()
        val legacy = mutableListOf<AppendStaffActivityCommand>()
        val adapter = StaffActivityAdapter({ legacy.add(it) }, { events.add(it) })
        adapter.append(
            PropertyActor(PropertyActorKind.OWNER, "owner", null),
            "hotel",
            "property.room.update",
            "ROOM",
            "room",
            now,
            mapOf("before.code" to "101", "after.code" to "102", "code" to "102"),
        )
        assertTrue(legacy.isEmpty())
        assertEquals("OWNER", events.single().actorType)
        assertEquals(mapOf("before" to "101", "after" to "102"), events.single().changes["code"])
        assertEquals(mapOf("code" to "102"), events.single().details)
    }

    @Test fun `unchanged catalog fields remain labels but never appear as changes`() {
        val events = mutableListOf<PropertyAuditEvent>()
        val adapter = StaffActivityAdapter({ error("owner has no legacy activity") }, { events.add(it) })
        adapter.append(
            PropertyActor(PropertyActorKind.OWNER, "owner", null),
            "hotel",
            "property.room.update",
            "ROOM",
            "room",
            now,
            mapOf(
                "code" to "101",
                "before.name" to "Deluxe",
                "after.name" to "Deluxe",
                "before.active" to "true",
                "after.active" to "false",
            ),
        )
        assertEquals(setOf("active"), events.single().changes.keys)
        assertEquals("Deluxe", events.single().details["name"])
        val recorded = mutableListOf<com.diid.stayflow.audit.application.command.RecordAuditEventCommand>()
        com.diid.stayflow.property.adapter.outbound.crosscontext
            .HotelPropertyAuditAdapter { recorded.add(it) }
            .record(events.single())
        assertEquals(
            "101 · Deluxe",
            recorded
                .single()
                .links
                .single()
                .entityLabel,
        )
    }

    @Test
    fun `pms source has a separate filter action and preserves legacy staff history`() {
        val events = mutableListOf<PropertyAuditEvent>()
        val legacy = mutableListOf<AppendStaffActivityCommand>()
        val adapter = StaffActivityAdapter({ legacy.add(it) }, { events.add(it) })
        adapter.append(
            PropertyActor(PropertyActorKind.STAFF, "staff", "hotel"),
            "hotel",
            "property.room.update",
            "ROOM",
            "room",
            now,
            mapOf("source" to "PMS"),
        )
        assertEquals("property.pms.sync.room", events.single().action)
        assertEquals("property.room.update", legacy.single().action)
    }

    @Test
    fun `audit failure propagates to the owning transaction`() {
        val adapter = StaffActivityAdapter({ error("legacy should not run") }, { throw IllegalStateException("audit unavailable") })
        assertThrows(IllegalStateException::class.java) {
            adapter.append(
                PropertyActor(PropertyActorKind.OWNER, "owner", null),
                "hotel",
                "property.room.update",
                "ROOM",
                "room",
                now,
                emptyMap(),
            )
        }
    }
}
