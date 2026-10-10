package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.ReplaceRoomChargesCommand
import com.diid.stayflow.billing.domain.exception.invalidField
import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.FolioStatus
import com.diid.stayflow.billing.domain.model.ProRata
import com.diid.stayflow.billing.domain.model.Vat
import com.diid.stayflow.billing.domain.model.exactAmount
import java.time.Instant
import java.util.UUID

/**
 * Shared by write and preview; a discount lies on the rooms by room price, a full one mirrors each rounded room line.
 * A closed folio's lines are final: its discount stays as it is, what is left of the voucher lies on the rooms whose folio
 * is still open, up to their price, and any excess is lost.
 */
internal fun replacementRoomCharges(
    command: ReplaceRoomChargesCommand,
    folioOf: (String) -> Folio,
    vat: Int,
    now: Instant,
    previous: List<FolioCharge> = emptyList(),
): List<FolioCharge> {
    val available = previous.groupBy { Triple(it.type, it.ref, it.originReservationId) }.mapValues { it.value.toMutableList() }

    fun preserve(
        line: FolioCharge,
        capturedTax: Boolean = true,
    ): FolioCharge {
        val old = available[Triple(line.type, line.ref, line.originReservationId)]?.takeIf { it.isNotEmpty() }?.removeAt(0) ?: return line
        return line.copy(
            id = old.id,
            createdAt = old.createdAt,
            createdBy = old.createdBy,
            vatPercent = if (capturedTax) old.vatPercent else line.vatPercent,
            vatAmount = if (capturedTax) Vat.of(line.amount, old.vatPercent) else line.vatAmount,
        )
    }
    if (command.rooms
            .map { it.bookingRoomId }
            .toSet()
            .size != command.rooms.size
    ) {
        invalidField("rooms", "Each booking room is charged once")
    }
    val rooms =
        command.rooms.map { room ->
            FolioCharge
                .post(
                    UUID.randomUUID().toString(),
                    folioOf(room.bookingRoomId),
                    ChargeType.ROOM,
                    room.description,
                    1,
                    room.amount,
                    vat,
                    ChargeRef(ChargeRef.BOOKING_ROOM, room.bookingRoomId),
                    null,
                    now,
                    room.bookingRoomId,
                ).let { preserve(it) }
        }

    fun FolioCharge.onClosedFolio() = folioOf(originReservationId).status == FolioStatus.CLOSED
    val final = previous.filter { it.type == ChargeType.DISCOUNT && it.onClosedFolio() }
    val discount = command.discount?.takeIf { it.amount != 0L } ?: return rooms + final
    if (discount.amount < 0) invalidField("discount", "Discount is sent as a positive amount")
    val priced = rooms.filter { it.amount != 0L }
    if (priced.isEmpty()) invalidField("discount", "A discount needs a priced room")
    val paying = priced.filterNot { it.onClosedFolio() }
    val taken = exactAmount { final.fold(0L) { total, line -> Math.subtractExact(total, line.amount) } }
    val roomTotal = exactAmount { paying.fold(0L) { total, room -> Math.addExact(total, room.amount) } }
    val spread = minOf(exactAmount { Math.subtractExact(discount.amount, taken) }, roomTotal).coerceAtLeast(0L)
    if (spread == 0L) return rooms + final
    // A full voucher cancels the actual posted room lines, including their individual VAT rounding.
    val full = spread == roomTotal
    val shares = ProRata.split(spread, paying.map { it.amount })
    return rooms + final +
        paying.zip(shares).filter { (_, share) -> share != 0L }.map { (room, share) ->
            preserve(
                FolioCharge.post(
                    UUID.randomUUID().toString(),
                    folioOf(room.originReservationId),
                    ChargeType.DISCOUNT,
                    discount.description,
                    1,
                    -share,
                    if (full) room.vatPercent else vat,
                    null,
                    null,
                    now,
                    room.originReservationId,
                ),
                capturedTax = !full,
            )
        }
}
