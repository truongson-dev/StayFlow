package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CheckoutChargeLineInput
import com.diid.stayflow.booking.application.port.outbound.CheckoutExtra
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.ExtraVat
import com.diid.stayflow.booking.domain.model.requiredText

/**
 * The desk's checkout EXTRA lines as the booking checkout's `charges` and a room leaving alone (CO-04) take them: at most
 * [MAX_LINES], each priced before VAT and naming its VAT (CO-02, `HOTEL_RATE` when absent).
 */
internal object CheckoutChargeLines {
    private const val MAX_LINES = 50
    private const val MAX_DESCRIPTION = 300
    private const val MAX_QUANTITY = 10_000L
    private const val MAX_UNIT_AMOUNT = 1_000_000_000_000L

    fun parse(lines: List<CheckoutChargeLineInput>?): List<CheckoutExtra> {
        val input = lines.orEmpty()
        if (input.size > MAX_LINES) invalidField("lines", "At most $MAX_LINES lines")
        return input.mapIndexed { index, line ->
            val field = "lines[$index]"
            val quantity = line.quantity ?: invalidField("$field.quantity", "quantity is required")
            if (quantity !in 1..MAX_QUANTITY) invalidField("$field.quantity", "quantity must be 1 to $MAX_QUANTITY")
            val unitAmount = line.unitAmount ?: invalidField("$field.unitAmount", "unitAmount is required")
            if (unitAmount !in 0..MAX_UNIT_AMOUNT) invalidField("$field.unitAmount", "unitAmount must be 0 to $MAX_UNIT_AMOUNT")
            CheckoutExtra(
                requiredText(line.description, "$field.description", MAX_DESCRIPTION),
                quantity.toInt(),
                unitAmount,
                line.vat?.let { ExtraVat.parse(it, "$field.vat") } ?: ExtraVat.HOTEL_RATE,
                line.bookingRoomId,
            )
        }
    }
}
