package com.diid.stayflow.booking

import com.diid.stayflow.booking.adapter.outbound.persistence.mapper.ReservationPersistenceMapper
import com.diid.stayflow.booking.domain.exception.ReservationFailure
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.model.StayKind
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotSame
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.lang.reflect.Modifier
import java.time.Instant

class ReservationEncapsulationTest {
    private val now = Instant.parse("2026-09-07T00:00:00.123456Z")

    @Test fun `reservation identity and expiry have no public mutation entry points`() {
        val type = Reservation::class.java
        assertTrue(type.declaredConstructors.filterNot { it.isSynthetic }.all { Modifier.isPrivate(it.modifiers) })
        assertFalse(type.methods.any { it.name == "copy" || it.name.startsWith("set") })
        val reservation =
            Reservation.register(
                "stay",
                "room",
                now.plusSeconds(120),
                now,
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        val changed = reservation.updateExpiry(now.plusSeconds(180), now)
        assertEquals(reservation.id, changed.id)
        assertEquals(reservation.roomId, changed.roomId)
        assertNotEquals(reservation, changed)
        assertEquals(reservation.roomId, changed.close(now).roomId)
    }

    @Test fun `expired and closed historical rows retain exact precision and cannot reopen`() {
        val mapper = ReservationPersistenceMapper()
        for (history in listOf(
            Reservation.rehydrate(
                "expired",
                "room",
                now.minusSeconds(60),
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            ),
            Reservation
                .register(
                    "closed",
                    "room",
                    now.plusSeconds(60),
                    now,
                    code = "TEST0001",
                    accommodationId = "hotel",
                    kind = StayKind.GUEST_QR,
                ).close(now),
        )) {
            val restored = mapper.toDomain(mapper.toEntity(history))
            assertNotSame(history, restored)
            assertEquals(history, restored)
            assertEquals(history.hashCode(), restored.hashCode())
            assertEquals(history.expiresAt, restored.expiresAt)
            assertSame(restored, restored.close(now.plusSeconds(1)))
            assertThrows(ReservationFailure::class.java) { restored.updateExpiry(now.plusSeconds(60), now) }
        }
        assertThrows(ReservationFailure::class.java) {
            Reservation.register(
                "new",
                "room",
                now.minusSeconds(1),
                now,
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        }
    }
}
