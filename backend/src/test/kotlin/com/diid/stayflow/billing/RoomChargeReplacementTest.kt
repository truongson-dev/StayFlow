package com.diid.stayflow.billing

import com.diid.stayflow.billing.application.command.DiscountChargeLine
import com.diid.stayflow.billing.application.command.ReplaceRoomChargesCommand
import com.diid.stayflow.billing.application.command.RoomChargeLine
import com.diid.stayflow.billing.application.service.replacementRoomCharges
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.Folio
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class RoomChargeReplacementTest {
    private val now = Instant.parse("2026-10-21T00:00:00Z")
    private val folio = Folio.open("folio", "hotel", "booking", now)
    private val command =
        ReplaceRoomChargesCommand(
            "hotel",
            "booking",
            listOf(RoomChargeLine("a", "A", 7), RoomChargeLine("b", "B", 13)),
            DiscountChargeLine("Full voucher", 20),
        )

    @Test fun `full voucher reprice preserves every distinct source identity without duplicating null-ref discounts`() {
        val original = replacementRoomCharges(command, { folio }, 8, now)
        val next = replacementRoomCharges(command, { folio }, 8, now.plusSeconds(60), original)
        assertEquals(4, next.size)
        assertEquals(4, next.map { it.id }.distinct().size)
        assertEquals(original.map { it.id }, next.map { it.id })
        assertEquals(0, next.sumOf { it.gross })
    }

    @Test fun `an ordinary edit and its preview retain the original captured room tax after hotel policy changes`() {
        val original = replacementRoomCharges(command.copy(discount = null), { folio }, 8, now)
        val next = replacementRoomCharges(command.copy(discount = null), { folio }, 10, now.plusSeconds(60), original)
        assertTrue(next.all { it.vatPercent == 8 })
        assertEquals(original.sumOf { it.gross }, next.sumOf { it.gross })
    }

    @Test fun `full voucher cancels each captured room tax when rooms were posted under different policies`() {
        val first = replacementRoomCharges(command.copy(rooms = command.rooms.take(1), discount = null), { folio }, 8, now)
        val second = replacementRoomCharges(command.copy(rooms = command.rooms.drop(1), discount = null), { folio }, 10, now)
        val next = replacementRoomCharges(command, { folio }, 10, now.plusSeconds(60), first + second)
        assertEquals(listOf(8, 10), next.filter { it.type == ChargeType.ROOM }.map { it.vatPercent })
        assertEquals(listOf(8, 10), next.filter { it.type == ChargeType.DISCOUNT }.map { it.vatPercent })
        assertEquals(0, next.sumOf { it.amount })
        assertEquals(0, next.sumOf { it.vatAmount })
    }
}
