package com.diid.stayflow.property.application

import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.service.ReadScopedRoomContextService
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.mockito.Mockito.inOrder
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.verifyNoMoreInteractions
import org.mockito.Mockito.`when`
import java.time.Instant

class ReadScopedRoomContextTest {
    private val accommodations = mock(AccommodationRepository::class.java)
    private val rooms = mock(RoomRepository::class.java)
    private val work =
        object : PropertyUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }
    private val service = ReadScopedRoomContextService(work, accommodations, rooms)
    private val now = Instant.parse("2026-09-06T12:00:00Z")

    @Test fun `locked read acquires scope before room and retains inactive room facts`() {
        `when`(
            accommodations.find("hotel", true),
        ).thenReturn(Accommodation.create("hotel", "owner", "Hotel", "H", "test", null, null, null, now = now, agencyId = "agency"))
        `when`(
            rooms.find("hotel", "room", true),
        ).thenReturn(Room.create("room", "hotel", "R", null, "type", "floor", "status", now).deactivate(now))
        val result = service.execute("hotel", "room", true)
        assertEquals("hotel", result?.accommodationId)
        assertEquals(false, result?.isActive)
        val order = inOrder(accommodations, rooms)
        order.verify(accommodations).find("hotel", true)
        order.verify(rooms).find("hotel", "room", true)
        verifyNoMoreInteractions(accommodations, rooms)
    }

    @Test fun `foreign scope read never falls back to global room lookup`() {
        `when`(rooms.findSnapshot("foreign", "room")).thenReturn(null)
        assertNull(service.execute("foreign", "room", false))
        verify(rooms).findSnapshot("foreign", "room")
        verifyNoMoreInteractions(rooms)
        verifyNoInteractions(accommodations)
    }

    @Test fun `missing scope stops locking read before room lookup`() {
        assertNull(service.execute("missing", "room", true))
        verify(accommodations).find("missing", true)
        verifyNoInteractions(rooms)
    }
}
