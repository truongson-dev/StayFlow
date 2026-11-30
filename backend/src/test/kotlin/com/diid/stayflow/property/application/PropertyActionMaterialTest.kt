package com.diid.stayflow.property.application

import com.diid.stayflow.property.application.command.ActivateResourceCommand
import com.diid.stayflow.property.application.command.AvailabilityCommand
import com.diid.stayflow.property.application.command.DeleteResourceCommand
import com.diid.stayflow.property.application.command.PmsProfileCommand
import com.diid.stayflow.property.application.service.PropertyActionMaterial
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind
import com.diid.stayflow.property.domain.model.Room
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Test
import java.security.MessageDigest
import java.time.Instant

class PropertyActionMaterialTest {
    private val now = Instant.parse("2026-09-06T12:00:00Z")
    private val accommodation =
        Accommodation.create(
            "hotel",
            "owner",
            "Hotel",
            "H",
            "test",
            null,
            null,
            null,
            now = now,
            agencyId = "agency",
        )

    @Test fun `hotel scope stays stable across payload revisions but differs by operation and hotel`() {
        val binder = PropertyActionMaterial()
        val command = AvailabilityCommand(PropertyActor(PropertyActorKind.OWNER, "owner", null), "hotel", true)
        val original = binder.availability(command, accommodation)
        val changed =
            binder.availability(
                command,
                accommodation.changeDetails("New name", "H", "test", null, null, null, now.plusSeconds(1)),
            )
        assertEquals(original.operation, changed.operation)
        assertEquals(original.targetId, changed.targetId)
        assertNotEquals(original.binding, changed.binding)
        assertNotEquals(original.targetId, binder.availability(command.copy(accommodationId = "other"), accommodation).targetId)
        assertNotEquals(
            original.operation,
            binder.pmsProfile(PmsProfileCommand(command.actor, "hotel", "EXTERNAL"), accommodation).operation,
        )
    }

    @Test fun `action binding distinguishes scope action state actor and ambiguous text`() {
        val binder = PropertyActionMaterial()
        val command = AvailabilityCommand(PropertyActor(PropertyActorKind.OWNER, "owner", null), "hotel", true)
        val original = binder.availability(command, accommodation)
        assertNotEquals(original, binder.availability(command.copy(suspended = false), accommodation))
        assertNotEquals(original, binder.availability(command.copy(accommodationId = "another"), accommodation))
        assertNotEquals(original, binder.availability(command.copy(actor = command.actor.copy(id = "another")), accommodation))
        assertNotEquals(
            original,
            binder.availability(command, accommodation.changeDetails("Hotel", "H", "test", null, null, null, now.plusSeconds(1))),
        )
        assertNotEquals(
            binder.availability(command, accommodation.changeDetails("Hotel", "H", "test", null, null, null, now)),
            binder.availability(command, accommodation.changeDetails("Hotel", "H", "test", "", null, null, now)),
        )
        assertNotEquals(
            binder.availability(command, accommodation.changeDetails("a:b", "c", "test", null, null, null, now)),
            binder.availability(command, accommodation.changeDetails("a", "b:c", "test", null, null, null, now)),
        )
    }

    @Test fun `activation binding differs from deletion and tracks resource state`() {
        val binder = PropertyActionMaterial()
        val actor = PropertyActor(PropertyActorKind.OWNER, "owner", null)
        val room = Room.create("room", "hotel", "R", "Room", "type", "floor", "status", now).deactivate(now)
        val activation = ActivateResourceCommand(actor, "hotel", CatalogKind.ROOM, "room")
        val original = binder.activation(activation, accommodation, room)
        assertNotEquals(original, binder.deletion(DeleteResourceCommand(actor, "hotel", CatalogKind.ROOM, "room"), accommodation, room))
        assertNotEquals(original, binder.activation(activation, accommodation, room.activate(now.plusSeconds(1))))
        assertNotEquals(
            original,
            binder.activation(
                activation,
                accommodation,
                Room.create("room", "hotel", "R", "Room", "type", "floor-2", "status", now).deactivate(now),
            ),
        )
        assertNotEquals(original, binder.activation(activation.copy(resourceId = "other"), accommodation, room))
        assertNotEquals(original, binder.activation(activation.copy(actor = actor.copy(id = "another")), accommodation, room))
        assertNotEquals(
            original,
            binder.activation(activation, accommodation.changeDetails("Hotel", "H", "test", null, null, null, now.plusSeconds(1)), room),
        )
        assertEquals(original, binder.activation(activation, accommodation, room))
    }

    @Test fun `local actor kinds preserve material used by previously issued challenges`() {
        val command = AvailabilityCommand(PropertyActor(PropertyActorKind.OWNER, "owner", null), "hotel", true)
        val material = PropertyActionMaterial().availability(command, accommodation)
        val digest = MessageDigest.getInstance("SHA-256").digest(material.binding.toByteArray()).joinToString("") { "%02x".format(it) }
        assertEquals("865f1f501ed1ab181ef721cfaac5f5d85e41756bddf15c899e7bade824dc7429", digest)
        val room = Room.rehydrate("room", "hotel", "R", "Room", "type", "floor", "status", true, now, now)
        val deletion =
            PropertyActionMaterial().deletion(
                DeleteResourceCommand(command.actor, "hotel", CatalogKind.ROOM, "room"),
                accommodation,
                room,
            )
        assertEquals(
            "18:property-delete-v15:OWNER5:owner-1:5:hotel4:ROOM4:room5:hotel5:owner5:Hotel1:" +
                "H4:test-1:-1:-1:6:active-1:20:2026-09-06T12:00:00Z20:2026-09-06T12:00:00Z1:R4:tr" +
                "ue20:2026-09-06T12:00:00Z20:2026-09-06T12:00:00Z4:Room4:type5:floor6:status",
            deletion.binding,
        )
    }

    @Test fun `PMS profile binding tracks requested and current profile and differs from availability`() {
        val binder = PropertyActionMaterial()
        val actor = PropertyActor(PropertyActorKind.OWNER, "owner", null)
        val command = PmsProfileCommand(actor, "hotel", "StayFlow")
        val original = binder.pmsProfile(command, accommodation)
        assertEquals(original, binder.pmsProfile(command, accommodation))
        assertNotEquals(original, binder.pmsProfile(command.copy(profileId = null), accommodation))
        assertNotEquals(original, binder.pmsProfile(command.copy(profileId = "EXTERNAL"), accommodation))
        assertNotEquals(original, binder.pmsProfile(command.copy(accommodationId = "another"), accommodation))
        assertNotEquals(original, binder.pmsProfile(command.copy(actor = actor.copy(id = "another")), accommodation))
        assertNotEquals(original, binder.pmsProfile(command, accommodation.selectPmsProfile("EXTERNAL", now)))
        assertNotEquals(
            original,
            binder.pmsProfile(command, accommodation.changeDetails("Hotel", "H", "test", null, null, null, now, "Asia/Bangkok")),
        )
        assertNotEquals(original, binder.availability(AvailabilityCommand(actor, "hotel", true), accommodation))
    }
}
