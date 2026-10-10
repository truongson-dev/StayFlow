package com.diid.stayflow.guest

import com.diid.stayflow.guest.adapter.outbound.realtime.CheckinHandoffSseConnections
import com.diid.stayflow.guest.application.command.GuestActor
import com.diid.stayflow.guest.application.command.SendCheckinHandoffCommand
import com.diid.stayflow.guest.application.command.SubscribeCheckinHandoffsCommand
import com.diid.stayflow.guest.application.port.outbound.CheckinHandoffSink
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodation
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodations
import com.diid.stayflow.guest.application.port.outbound.GuestAuthorization
import com.diid.stayflow.guest.application.port.outbound.GuestCurrentActor
import com.diid.stayflow.guest.application.port.outbound.GuestStreamIdentity
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.result.CheckinHandoffResult
import com.diid.stayflow.guest.application.result.GuestOperationException
import com.diid.stayflow.guest.application.service.CheckinHandoffAccess
import com.diid.stayflow.guest.application.service.CheckinHandoffStreamService
import com.diid.stayflow.guest.application.service.GuestBoundary
import com.diid.stayflow.guest.application.service.SendCheckinHandoffService
import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.guest.domain.exception.GuestFailureKind
import com.diid.stayflow.guest.domain.model.CheckinGroup
import com.diid.stayflow.guest.domain.model.CheckinGroupStatus
import com.diid.stayflow.guest.domain.model.GuestIdentity
import com.diid.stayflow.guest.domain.model.OtaSource
import com.diid.stayflow.guest.domain.model.RoomPreference
import com.diid.stayflow.guest.domain.model.StayPurpose
import com.diid.stayflow.guest.domain.port.outbound.CheckinGroupRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

class CheckinHandoffTest {
    private val now = Instant.parse("2026-09-28T10:00:00Z")
    private val actor = GuestActor("STAFF", "desk-a", "hotel-a")
    private var valid = true
    private var planEnded = false
    private val work =
        object : GuestUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()

            override fun <T> executeNew(block: () -> T): T = block()
        }
    private val connections = CheckinHandoffSseConnections()
    private val access =
        CheckinHandoffAccess(
            object : GuestAuthorization {
                override fun require(
                    actor: GuestActor,
                    accommodationId: String,
                    permission: String,
                ) {
                    if (planEnded) throw GuestFailure("SUBSCRIPTION_EXPIRED", GuestFailureKind.FORBIDDEN, "An assigned plan is required")
                    if (!valid ||
                        actor.accommodationId != accommodationId
                    ) {
                        throw GuestFailure("GUEST_FORBIDDEN", GuestFailureKind.FORBIDDEN, "Denied")
                    }
                }
            },
            GuestAccommodations { GuestAccommodation(it, true, ZoneOffset.UTC, it, native = true) },
        )
    private val identity =
        GuestStreamIdentity {
            if (!valid) error("Revoked")
            actor
        }
    private val streams = CheckinHandoffStreamService(identity, access, work, GuestBoundary(), connections)
    private val groups = mock(CheckinGroupRepository::class.java)
    private val people = mock(GuestIdentityRepository::class.java)
    private val send =
        SendCheckinHandoffService(
            work,
            GuestCurrentActor {
                actor
            },
            access,
            groups,
            people,
            connections,
            Clock.fixed(now, ZoneOffset.UTC),
            GuestBoundary(),
        )
    private val event = CheckinHandoffResult("handoff-1", "hotel-a", "group-1", "AB12CD", now)

    private fun group(
        status: CheckinGroupStatus = CheckinGroupStatus.SUBMITTED,
        expiry: Instant = now.plusSeconds(600),
    ) = CheckinGroup(
        "group-1",
        "hotel-a",
        "AB12CD",
        LocalDate.parse("2026-09-28"),
        LocalDate.parse("2026-09-29"),
        StayPurpose.LEISURE,
        RoomPreference.STANDARD,
        OtaSource.NOT_ONLINE,
        status,
        "digest",
        expiry,
        now,
        now,
    )

    private fun available(group: CheckinGroup = group()) {
        `when`(groups.findByCode("hotel-a", "AB12CD", false)).thenReturn(group)
        `when`(people.findByGroups("hotel-a", listOf("group-1"))).thenReturn(listOf(mock(GuestIdentity::class.java)))
    }

    @Test fun `handoff requires a connected desk and normalization never changes tenant`() {
        available()
        val absent = assertThrows<GuestOperationException> { send.execute(SendCheckinHandoffCommand("hotel-a", "ab12cd")) }
        assertEquals("GUEST_CHECKIN_DESK_OFFLINE", absent.code)
        val sink = Sink()
        streams.execute(SubscribeCheckinHandoffsCommand("hotel-a", "token"), sink)
        val result = send.execute(SendCheckinHandoffCommand("hotel-a", " ab12cd "))
        assertEquals("AB12CD", result.code)
        assertEquals(listOf(result), sink.events)
        assertTrue(sink.ready)
        assertThrows<GuestOperationException> { send.execute(SendCheckinHandoffCommand("hotel-b", "AB12CD")) }
        assertEquals(1, sink.events.size)
    }

    @Test fun `transport targets only the same staff and tenant and never replays to a later connection`() {
        val mine = Sink()
        val otherStaff = Sink()
        val otherHotel = Sink()
        connections.register("hotel-a", actor, mine)
        connections.register("hotel-a", actor.copy(id = "desk-b"), otherStaff)
        connections.register("hotel-b", actor.copy(accommodationId = "hotel-b"), otherHotel)
        assertEquals(1, connections.publish("hotel-a", actor, event))
        assertEquals(listOf(event), mine.events)
        assertTrue(otherStaff.events.isEmpty())
        assertTrue(otherHotel.events.isEmpty())
        val later = Sink()
        connections.register("hotel-a", actor, later)
        assertTrue(later.events.isEmpty())
    }

    @Test fun `revocation closes the desk before any new reference is sent`() {
        val sink = Sink()
        streams.execute(SubscribeCheckinHandoffsCommand("hotel-a", "token"), sink)
        valid = false
        assertEquals(0, connections.publish("hotel-a", actor, event))
        assertTrue(sink.closed)
        assertTrue(sink.events.isEmpty())
    }

    @Test fun `heartbeat rechecks access and disconnect-before-registration cannot leak`() {
        val sink = Sink()
        streams.execute(SubscribeCheckinHandoffsCommand("hotel-a", "token"), sink)
        valid = false
        streams.execute()
        assertTrue(sink.closed)
        val alreadyClosed = Sink().apply { close() }
        connections.register("hotel-a", actor, alreadyClosed)
        assertEquals(0, connections.publish("hotel-a", actor, event))
        assertFalse(alreadyClosed.ready)
    }

    @Test fun `heartbeat closes a desk stream of a hotel whose plan ended`() {
        val sink = Sink()
        streams.execute(SubscribeCheckinHandoffsCommand("hotel-a", "token"), sink)
        planEnded = true
        streams.execute()
        assertTrue(sink.closed)
        assertEquals(0, connections.publish("hotel-a", actor, event))
    }

    @Test fun `one broken desk does not prevent delivery to another and close removes it`() {
        val broken = Sink().apply { fail = true }
        val good = Sink()
        connections.register("hotel-a", actor, broken)
        connections.register("hotel-a", actor, good)
        assertEquals(1, connections.publish("hotel-a", actor, event))
        assertTrue(broken.closed)
        assertEquals(listOf(event), good.events)
        good.close()
        assertEquals(0, connections.publish("hotel-a", actor, event))
    }

    @Test fun `expired used absent and empty groups cannot be handed off`() {
        for (group in listOf(group(expiry = now), group(CheckinGroupStatus.USED))) {
            available(group)
            assertEquals(
                "GUEST_CHECKIN_GROUP_CLOSED",
                assertThrows<GuestOperationException> {
                    send.execute(SendCheckinHandoffCommand("hotel-a", "AB12CD"))
                }.code,
            )
        }
        available()
        `when`(people.findByGroups("hotel-a", listOf("group-1"))).thenReturn(emptyList())
        assertEquals(
            "GUEST_CHECKIN_GROUP_CLOSED",
            assertThrows<GuestOperationException> {
                send.execute(SendCheckinHandoffCommand("hotel-a", "AB12CD"))
            }.code,
        )
        assertEquals(
            "GUEST_NOT_FOUND",
            assertThrows<GuestOperationException> { send.execute(SendCheckinHandoffCommand("hotel-a", "ZX98YU")) }.code,
        )
        for (code in listOf(null, "", "AB12", "ABCDEFG", "A B12C", "ＡＢ１２ＣＤ")) {
            assertEquals(
                "GUEST_INVALID_INPUT",
                assertThrows<GuestOperationException> { send.execute(SendCheckinHandoffCommand("hotel-a", code)) }.code,
            )
        }
    }

    private class Sink : CheckinHandoffSink {
        val events = mutableListOf<CheckinHandoffResult>()
        var ready = false
        var closed = false
        var fail = false
        private val closeActions = mutableListOf<() -> Unit>()

        override fun send(event: CheckinHandoffResult) {
            if (fail) error("Disconnected")
            check(!closed)
            events += event
        }

        override fun pulse(ready: Boolean) {
            check(!closed)
            this.ready = this.ready || ready
        }

        override fun close() {
            if (!closed) {
                closed = true
                closeActions.toList().forEach { it() }
                closeActions.clear()
            }
        }

        override fun onClose(action: () -> Unit) {
            if (closed) action() else closeActions.add(action)
        }
    }
}
