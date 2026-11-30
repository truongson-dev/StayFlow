package com.diid.stayflow.task

import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationBookingUseCase
import com.diid.stayflow.property.application.port.inbound.ReadScopedRoomContextUseCase
import com.diid.stayflow.property.application.result.RoomContextResult
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.staff.application.result.StaffIdentityContextResult
import com.diid.stayflow.task.adapter.outbound.crosscontext.HotelTaskAuditAdapter
import com.diid.stayflow.task.application.port.outbound.TaskAuditEvent
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.time.Instant

class HotelTaskAuditAdapterTest {
    @Test fun `captures room and staff names alongside unchanged identity snapshots`() {
        val result = record("hotel")
        assertEquals("102", result.links.single { it.entityType == "room" }.entityLabel)
        val roomChange = result.changes["roomId"] as Map<*, *>
        assertEquals("room-old", roomChange["before"])
        assertEquals("room-new", roomChange["after"])
        assertEquals("101", roomChange["beforeLabel"])
        assertEquals("102", roomChange["afterLabel"])
        val ownerChange = result.changes["ownerStaffId"] as Map<*, *>
        assertEquals("staff-old", ownerChange["before"])
        assertEquals("staff-new", ownerChange["after"])
        assertEquals("First housekeeper", ownerChange["beforeLabel"])
        assertEquals("Second housekeeper", ownerChange["afterLabel"])
        assertEquals(mapOf("before" to "BROADCASTED", "after" to "CLAIMED"), result.changes["status"])
        assertEquals("OWNER", result.actorType)
        assertEquals("owner", result.actorId)
    }

    @Test fun `foreign tenant lookup results never become labels`() {
        val result = record("foreign-hotel")
        assertNull(result.links.single { it.entityType == "room" }.entityLabel)
        for (field in listOf("roomId", "ownerStaffId")) {
            val change = result.changes[field] as Map<*, *>
            assertFalse(change.containsKey("beforeLabel"))
            assertFalse(change.containsKey("afterLabel"))
        }
        assertEquals("room-new", (result.changes["roomId"] as Map<*, *>)["after"])
    }

    @Test fun `missing references preserve event without invented labels`() {
        val result = record(null)
        assertNull(result.links.single { it.entityType == "room" }.entityLabel)
        assertFalse((result.changes["ownerStaffId"] as Map<*, *>).containsKey("afterLabel"))
        assertEquals("task", result.targetId)
    }

    private fun record(returnedHotel: String?): RecordAuditEventCommand {
        val recorded = mutableListOf<RecordAuditEventCommand>()
        val adapter =
            HotelTaskAuditAdapter(
                RecordAuditEventUseCase { recorded.add(it) },
                ReadReservationBookingUseCase { hotel, reservation ->
                    assertEquals("hotel", hotel)
                    assertEquals("stay", reservation)
                    null
                },
                object : ReadScopedRoomContextUseCase {
                    override fun execute(
                        accommodationId: String,
                        roomId: String,
                        lock: Boolean,
                    ): RoomContextResult? {
                        assertEquals("hotel", accommodationId)
                        assertFalse(lock)
                        return returnedHotel?.let {
                            RoomContextResult(roomId, it, true, if (roomId == "room-old") "101" else "102")
                        }
                    }
                },
                ReadStaffIdentityContextUseCase { query ->
                    assertEquals("hotel", query.accommodationId)
                    returnedHotel?.let {
                        StaffIdentityContextResult(
                            requireNotNull(query.staffId),
                            it,
                            "synthetic@example.test",
                            if (query.staffId == "staff-old") "First housekeeper" else "Second housekeeper",
                            true,
                        )
                    }
                },
            )
        adapter.record(
            TaskAuditEvent(
                "hotel",
                "task.reassign",
                "OWNER",
                "owner",
                "task",
                "task",
                Instant.parse("2026-10-18T00:00:00Z"),
                changes =
                    mapOf(
                        "roomId" to mapOf("before" to "room-old", "after" to "room-new"),
                        "ownerStaffId" to mapOf("before" to "staff-old", "after" to "staff-new"),
                        "status" to mapOf("before" to "BROADCASTED", "after" to "CLAIMED"),
                    ),
                links = listOf("room" to "room-new", "reservation" to "stay"),
            ),
        )
        return recorded.single()
    }
}
