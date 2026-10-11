package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.DiscountChargeLine
import com.diid.stayflow.billing.application.command.ReplaceRoomChargesCommand
import com.diid.stayflow.billing.application.command.RoomChargeLine
import com.diid.stayflow.billing.domain.exception.BillingFailure
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.Vat
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class RoomChargeReplacementTest {
    private val now = Instant.parse("2026-10-17T00:00:00Z")
    private val folio = Folio.open("folio", "hotel", "booking", now)

    private fun replace(
        amounts: List<Long>,
        discount: Long?,
        vat: Int = 8,
    ) = replacementRoomCharges(
        ReplaceRoomChargesCommand(
            "hotel",
            "booking",
            amounts.mapIndexed {
                index,
                amount,
                ->
                RoomChargeLine("room-$index", "Room $index", amount)
            },
            discount?.let { DiscountChargeLine("Voucher", it) },
        ),
        { folio },
        vat,
        now,
    )

    @Test fun `full voucher cancels multiroom rounding in both directions`() {
        for (amount in listOf(100_006L, 100_007L)) {
            val legacyResidual = 2 * Vat.of(amount, 8) - Vat.of(2 * amount, 8)
            assertEquals(if (amount == 100_006L) -1L else 1L, legacyResidual)
            val lines = replace(listOf(amount, amount), 2 * amount)
            assertEquals(0L, lines.sumOf { it.amount })
            assertEquals(0L, lines.sumOf { it.vatAmount })
            assertEquals(0L, lines.sumOf { it.gross })
            assertEquals(2, lines.count { it.type == ChargeType.DISCOUNT })
        }
    }

    @Test fun `full voucher balances heterogeneous and zero room lines at supported rates`() {
        for (rate in listOf(0, 8, 10)) {
            val lines = replace(listOf(0L, 100_006L, 200_007L, 75_005L), 375_018L, rate)
            assertEquals(0L, lines.sumOf { it.gross })
            assertEquals(3, lines.count { it.type == ChargeType.DISCOUNT })
            lines.forEach { assertEquals(Vat.of(it.amount, rate), it.vatAmount) }
        }
    }

    @Test fun `partial discount splits by room price so each room carries its own share`() {
        val lines = replace(listOf(100_006L, 300_018L), 100_006L)
        val discounts = lines.filter { it.type == ChargeType.DISCOUNT }
        assertEquals(listOf("room-0", "room-1"), discounts.map { it.originReservationId })
        assertEquals(listOf(-25_001L, -75_005L), discounts.map { it.amount })
        assertEquals(-100_006L, discounts.sumOf { it.amount })
        assertEquals(listOf(-2_000L, -6_000L), discounts.map { it.vatAmount })
    }

    @Test fun `every room line records its own room`() {
        val rooms = replace(listOf(100L, 200L), null)
        assertEquals(listOf("room-0", "room-1"), rooms.map { it.originReservationId })
    }

    @Test fun `a discount on rooms priced zero is refused instead of being lost`() {
        assertThrows(BillingFailure::class.java) { replace(listOf(0L, 0L), 100L) }
    }

    @Test fun `one room full discount and absent discount preserve normal pricing`() {
        assertEquals(0L, replace(listOf(100_006L), 100_006L).sumOf { it.gross })
        val rooms = replace(listOf(100_006L, 100_006L), null)
        assertEquals(216_012L, rooms.sumOf { it.gross })
        assertEquals(listOf(ChargeType.ROOM, ChargeType.ROOM), rooms.map { it.type })
    }
}
