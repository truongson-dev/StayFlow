package com.diid.stayflow.property.application

import com.diid.stayflow.property.application.command.DeleteResourceCommand
import com.diid.stayflow.property.application.command.VerifiedDeleteResourceCommand
import com.diid.stayflow.property.application.port.outbound.PropertyActionVerification
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.application.port.outbound.PropertyCleaningTasks
import com.diid.stayflow.property.application.port.outbound.PropertyStaffActivity
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.service.CatalogIntegrity
import com.diid.stayflow.property.application.service.CatalogWorkflow
import com.diid.stayflow.property.application.service.PropertyAccess
import com.diid.stayflow.property.application.service.PropertyActionMaterial
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.property.domain.service.CatalogPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.mockito.Mockito.inOrder
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.verifyNoMoreInteractions
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class CatalogDeletionLockOrderTest {
    @Test fun `direct deletion holds booking guard before checking references and never calls OTP`() {
        val now = Instant.parse("2026-10-17T00:00:00Z")
        val actor = PropertyActor(PropertyActorKind.OWNER, "owner", null)
        val command = DeleteResourceCommand(actor, "hotel", CatalogKind.ROOM, "room")
        val accommodation = Accommodation.create("hotel", "owner", "Hotel", "H", "test", null, null, null, now = now, agencyId = "agency")
        val room = Room.create("room", "hotel", "R", null, "type", "floor", "status", now)
        val access = mock(PropertyAccess::class.java)
        val integrity = mock(CatalogIntegrity::class.java)
        val verification = mock(PropertyActionVerification::class.java)
        val rooms = mock(RoomRepository::class.java)
        val activity = mock(PropertyStaffActivity::class.java)
        val material = PropertyActionMaterial()
        `when`(access.require(actor, "hotel", PropertyCapability.ROOM_DELETE)).thenReturn(accommodation)
        `when`(rooms.find("hotel", "room")).thenReturn(room)
        `when`(access.require(actor, "hotel", PropertyCapability.ROOM_DELETE, true)).thenReturn(accommodation)
        `when`(rooms.find("hotel", "room", true)).thenReturn(room)
        org.mockito.Mockito
            .doThrow(IllegalStateException("live reservation"))
            .`when`(integrity)
            .requireUnused(room, now)
        val work =
            object : PropertyUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()
            }
        val workflow =
            CatalogWorkflow(
                work,
                access,
                integrity,
                verification,
                material,
                Clock.fixed(now, ZoneOffset.UTC),
                CatalogPolicy(),
                activity,
                mock(PropertyCleaningTasks::class.java),
                mock(com.diid.stayflow.property.application.port.outbound.PropertyCapacity::class.java),
            )
        val failure =
            assertThrows(IllegalStateException::class.java) {
                workflow.delete(
                    VerifiedDeleteResourceCommand(command, "challenge", "invalid"),
                    rooms,
                ) { resource, at -> resource.deactivate(at) }
            }
        assertEquals("live reservation", failure.message)
        val order = inOrder(integrity, rooms)
        order.verify(rooms).find("hotel", "room")
        order.verify(integrity).lockBookings(CatalogKind.ROOM, "hotel", "room")
        order.verify(rooms).find("hotel", "room", true)
        order.verify(integrity).requireUnused(room, now)
        verifyNoInteractions(verification, activity)
        verifyNoMoreInteractions(rooms)
    }
}
