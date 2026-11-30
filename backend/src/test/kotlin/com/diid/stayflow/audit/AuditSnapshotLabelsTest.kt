package com.diid.stayflow.audit

import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.result.ActorContextResult
import com.diid.stayflow.authorization.adapter.outbound.crosscontext.HotelAuthorizationAuditAdapter
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationAuditEvent
import com.diid.stayflow.communication.adapter.outbound.crosscontext.HotelCommunicationAuditAdapter
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuditEvent
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.staff.adapter.outbound.crosscontext.HotelStaffAuditAdapter
import com.diid.stayflow.staff.application.port.outbound.StaffAuditEvent
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Instant

class AuditSnapshotLabelsTest {
    private val now = Instant.parse("2026-10-18T00:00:00Z")

    @Test fun `staff and permission events snapshot target staff name in scoped hotel including system shift expiry`() {
        val events = mutableListOf<RecordAuditEventCommand>()
        val writer = RecordAuditEventUseCase { events.add(it) }
        val actors =
            ReadActorContextUseCase { query ->
                assertEquals("STAFF", query.type)
                assertEquals("target", query.id)
                if (query.accommodationId ==
                    "hotel"
                ) {
                    ActorContextResult("STAFF", "target", "hotel", "synthetic@example.test", false, "Staff name")
                } else {
                    null
                }
            }
        HotelStaffAuditAdapter(writer, actors).record(
            StaffAuditEvent(
                "hotel",
                "staff.work_shift.expire",
                "SYSTEM",
                null,
                "work_shift",
                "shift",
                now,
                details = mapOf("staffId" to "target"),
            ),
        )
        val access =
            AuthorizationAuditEvent(
                "hotel",
                "authorization.permissions_set",
                "OWNER",
                "owner",
                "staff",
                "target",
                now,
                changes = mapOf("unchanged" to mapOf("before" to true, "after" to true), "metadata" to mapOf("changed" to true)),
            )
        HotelAuthorizationAuditAdapter(writer, actors).record(access)
        HotelAuthorizationAuditAdapter(writer, actors).record(access.copy(accommodationId = "other"))
        assertEquals("Staff name", events[0].links.single().entityLabel)
        assertEquals("Staff name", events[0].details["staffName"])
        assertEquals("Staff name", events[1].links.single().entityLabel)
        assertEquals(mapOf("metadata" to mapOf("changed" to true)), events[1].changes)
        assertNull(events[2].links.single().entityLabel)
    }

    @Test fun `channel label is scoped and contains no message or description payload`() {
        val repository = mock(ChannelRepository::class.java)
        `when`(
            repository.findScoped("hotel", "channel", false),
        ).thenReturn(Channel.createInternal("channel", "hotel", "Reception", "private description", 0, null, now))
        val events = mutableListOf<RecordAuditEventCommand>()
        val adapter = HotelCommunicationAuditAdapter(RecordAuditEventUseCase { events.add(it) }, repository)
        val event = CommunicationAuditEvent("hotel", "communication.channel.update", "OWNER", "owner", "channel", "channel", now)
        adapter.record(event)
        adapter.record(event.copy(accommodationId = "other"))
        assertEquals("Reception", events[0].links.single().entityLabel)
        assertEquals(emptyMap<String, Any?>(), events[0].details)
        assertNull(events[1].links.single().entityLabel)
        verify(repository).findScoped("hotel", "channel", false)
        verify(repository).findScoped("other", "channel", false)
    }
}
