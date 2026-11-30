package com.diid.stayflow.einvoice.domain.service

import com.diid.stayflow.einvoice.domain.exception.invalidAmount
import com.diid.stayflow.einvoice.domain.model.EinvoiceLine
import java.time.LocalDate

/**
 * A line before numbering and tax: [unitPrice] is the pre-VAT price, negative for discounts. A folio line keeps the
 * folio's own [folioVat]; any other line is taxed at the invoice rate.
 */
data class DraftLine(
    val description: String,
    val unit: String?,
    val quantity: Int,
    val unitPrice: Long,
    val refType: String? = null,
    val refId: String? = null,
    val folioVat: LineVat? = null,
)

/** VAT of one line: [percent] 0–100, or null for a line not subject to VAT (printed as KCT) with [amount] 0. */
data class LineVat(
    val percent: Int?,
    val amount: Long,
)

/**
 * Folio charge as billing reports it: [amount] is signed and before VAT, [vat] what billing charged on it. A ROOM charge
 * refers to its booking room through [refType] `BOOKING_ROOM` and [refId].
 */
data class FolioCharge(
    val id: String,
    val type: String,
    val description: String,
    val amount: Long,
    val vat: LineVat,
    val refType: String? = null,
    val refId: String? = null,
)

/** One night a booking room's ROOM charge covers: [amount] before VAT, with the room type and room that hosted it. */
data class RoomNight(
    val date: LocalDate,
    val amount: Long,
    val roomType: String,
    val room: String?,
)

/** The priced nights of booking room [bookingRoomId]; empty when the room is not sold by the night (hourly plan). */
data class RoomStay(
    val bookingRoomId: String,
    val nights: List<RoomNight>,
)

data class EinvoiceTotals(
    val baseAmount: Long,
    val vatAmount: Long,
    val total: Long,
)

/**
 * VAT is added on top of pre-VAT prices (contract 07 §3): `vat = round(amount × pct / 100)` per line, a negative line
 * carries `−vat(|amount|)`, `total = amount + vat` and the header totals are the sums of the lines. Folio lines keep
 * the VAT billing charged, so a booking invoice totals what the guest paid.
 */
object EinvoiceAmounts {
    const val DEFAULT_UNIT = "Lần"
    const val NIGHT_UNIT = "Đêm"
    const val BOOKING_ROOM_REF = "BOOKING_ROOM"
    const val STAY_SERVICE = "Dịch vụ lưu trú"

    fun vat(
        amount: Long,
        percent: Int,
    ): Long {
        if (amount == 0L || percent <= 0) return 0
        return money {
            if (amount < 0) {
                Math.negateExact(vat(Math.negateExact(amount), percent))
            } else {
                Math.addExact(Math.multiplyExact(amount, percent.toLong()), 50L) / 100
            }
        }
    }

    fun lines(
        drafts: List<DraftLine>,
        vatPercent: Int,
        newId: () -> String,
    ): List<EinvoiceLine> =
        drafts.mapIndexed { index, draft ->
            val amount =
                try {
                    Math.multiplyExact(draft.unitPrice, draft.quantity.toLong())
                } catch (_: ArithmeticException) {
                    invalidAmount("Line amount is out of range", mapOf("line" to index + 1))
                }
            val lineVat = draft.folioVat ?: LineVat(vatPercent, vat(amount, vatPercent))
            EinvoiceLine(
                newId(),
                index + 1,
                draft.description,
                draft.unit?.trim()?.ifEmpty { null } ?: DEFAULT_UNIT,
                draft.quantity,
                draft.unitPrice,
                amount,
                lineVat.percent,
                lineVat.amount,
                money { Math.addExact(amount, lineVat.amount) },
                draft.refType,
                draft.refId,
            )
        }

    /**
     * Folio charges with a non-zero amount become lines with their own VAT. A ROOM charge of a booking room in [stays]
     * whose nights add up to it reads as nights (R7-05): one line per run of consecutive nights at one rate in one room,
     * `<room type> · <room> · dd/MM–dd/MM`, unit [NIGHT_UNIT], quantity the nights and unit price the nightly rate; the
     * charge's VAT is shared over the runs so they still add up to it. Any other charge is one line, quantity 1 and unit
     * price = amount.
     */
    fun fromFolio(
        charges: List<FolioCharge>,
        stays: List<RoomStay> = emptyList(),
    ): List<DraftLine> {
        val nights = stays.associate { it.bookingRoomId to it.nights }
        return charges
            .filter { it.amount != 0L || it.vat.amount != 0L }
            .flatMap { charge ->
                val stay = charge.refId?.takeIf { charge.type == "ROOM" && charge.refType == BOOKING_ROOM_REF }?.let(nights::get)
                stay?.let { nightLines(charge, it) } ?: listOf(
                    DraftLine(
                        charge.description.trim().ifEmpty { chargeLabel(charge.type) },
                        DEFAULT_UNIT,
                        1,
                        charge.amount,
                        charge.type,
                        charge.id,
                        charge.vat,
                    ),
                )
            }
    }

    /** Null when the nights do not explain the charge (a free night, or a charge posted before the stay changed). */
    private fun nightLines(
        charge: FolioCharge,
        nights: List<RoomNight>,
    ): List<DraftLine>? {
        if (nights.isEmpty() || nights.any { it.amount <= 0 } || nights.sumOf { it.amount } != charge.amount) return null
        val runs = mutableListOf<MutableList<RoomNight>>()
        for (night in nights.sortedBy { it.date }) {
            val last = runs.lastOrNull()?.last()
            val continues =
                last != null &&
                    last.date.plusDays(1) == night.date &&
                    last.amount == night.amount &&
                    last.roomType == night.roomType &&
                    last.room == night.room
            if (continues) runs.last().add(night) else runs.add(mutableListOf(night))
        }
        val vats = shareVat(charge.vat, runs.map { it.size * it.first().amount }) ?: return null
        return runs.mapIndexed { index, run ->
            val first = run.first()
            val period = "${dayMonth(first.date)}–${dayMonth(run.last().date.plusDays(1))}"
            val type =
                first.roomType
                    .trim()
                    .ifEmpty { charge.description.trim() }
                    .ifEmpty { chargeLabel(charge.type) }
            DraftLine(
                listOfNotNull(type, first.room?.trim()?.ifEmpty { null }, period).joinToString(" · "),
                NIGHT_UNIT,
                run.size,
                first.amount,
                charge.type,
                charge.id,
                vats[index],
            )
        }
    }

    /** Each run's VAT at the charge's rate; the last run takes the rounding left over, so the runs total the charge's VAT. */
    private fun shareVat(
        charged: LineVat,
        amounts: List<Long>,
    ): List<LineVat>? {
        val percent = charged.percent ?: return amounts.map { LineVat(null, 0) }
        val each = amounts.map { vat(it, percent) }
        val last = each.last() + charged.amount - each.sum()
        if (last < 0) return null
        return each.dropLast(1).map { LineVat(percent, it) } + LineVat(percent, last)
    }

    private fun dayMonth(date: LocalDate) = "%02d/%02d".format(date.dayOfMonth, date.monthValue)

    fun stayLine(amount: Long) = DraftLine(STAY_SERVICE, DEFAULT_UNIT, 1, amount)

    /** Header totals of the lines; the base must be positive and the VAT sum cannot turn negative. */
    fun totals(lines: List<EinvoiceLine>): EinvoiceTotals {
        val base = money { lines.fold(0L) { sum, line -> Math.addExact(sum, line.amount) } }
        val vatAmount = money { lines.fold(0L) { sum, line -> Math.addExact(sum, line.vatAmount) } }
        if (base <= 0) invalidAmount("The pre-VAT amount must be positive", mapOf("baseAmount" to base))
        if (vatAmount < 0) invalidAmount("The VAT amount cannot be negative", mapOf("vatAmount" to vatAmount))
        return EinvoiceTotals(base, vatAmount, money { Math.addExact(base, vatAmount) })
    }

    private fun money(block: () -> Long): Long =
        try {
            block()
        } catch (_: ArithmeticException) {
            invalidAmount("Invoice amount is out of range")
        }

    fun chargeLabel(type: String): String =
        when (type) {
            "ROOM" -> "Tiền phòng"
            "SURCHARGE" -> "Phụ thu"
            "DISCOUNT" -> "Giảm giá"
            else -> "Dịch vụ khách sạn"
        }
}
