package com.diid.stayflow.billing.domain.model

import com.diid.stayflow.billing.domain.exception.invalid
import com.diid.stayflow.billing.domain.exception.invalidField
import java.time.Instant

/** ROOM and DISCOUNT belong to the booking and are replaced as a set; every other line is append-only. */
enum class ChargeType {
    ROOM,
    DISCOUNT,
    SURCHARGE,
    SERVICE,
    EXTRA,
    ADJUSTMENT,
    CANCELLATION_FEE,
    ;

    val bookingManaged: Boolean get() = this == ROOM || this == DISCOUNT

    /** No-show and cancellation fees compensate the hotel and are not subject to VAT. */
    val subjectToVat: Boolean get() = this != CANCELLATION_FEE

    companion object {
        fun parse(value: String): ChargeType = entries.firstOrNull { it.name == value } ?: invalidField("type", "Unknown charge type")
    }
}

/** What a line was written for, e.g. `BOOKING_ROOM`, `SERVICE_ORDER`, `EARLY_CHECK_IN`; one line per type and ref. */
data class ChargeRef(
    val type: String,
    val id: String,
) {
    init {
        if (type.isBlank() ||
            type.length > BillingTextLimits.REF
        ) {
            invalidField("refType", "refType must be 1-${BillingTextLimits.REF} characters")
        }
        if (id.isBlank() || id.length > BillingTextLimits.REF) invalidField("refId", "refId must be 1-${BillingTextLimits.REF} characters")
    }

    companion object {
        const val BOOKING_ROOM = "BOOKING_ROOM"
        const val SERVICE_ORDER = "SERVICE_ORDER"

        /** The part of a service order whose items carry no VAT; the rest stays on `SERVICE_ORDER`. */
        const val SERVICE_ORDER_VAT_EXEMPT = "SERVICE_ORDER_VAT_EXEMPT"
        const val CANCELLATION = "CANCELLATION"
        const val EARLY_CHECK_IN = "EARLY_CHECK_IN"
        const val LATE_CHECK_OUT = "LATE_CHECK_OUT"

        /** B74: the late check-out surcharge of one room leaving before the others (ref id = booking room). */
        const val ROOM_LATE_CHECK_OUT = "ROOM_LATE_CHECK_OUT"
        const val CHECKOUT_EXTRA = "CHECKOUT_EXTRA"

        /** CO-04: an EXTRA line of one room leaving alone (ref id = `bookingRoomId:n`); checkout charges leave it. */
        const val ROOM_CHECKOUT_EXTRA = "ROOM_CHECKOUT_EXTRA"
        const val FEE_WAIVER = "FEE_WAIVER"

        /** A shared folio correction survives changes to any optional booking provenance. Ref ID is the charge ID. */
        const val FOLIO_ADJUSTMENT = "FOLIO_ADJUSTMENT"
    }
}

/**
 * A signed folio line: DISCOUNT ≤ 0, ADJUSTMENT ≠ 0, every other type ≥ 0; `amount = quantity × unitAmount` before VAT.
 * [vatPercent] is the rate the line was posted at (null: not subject to VAT, KCT) and `vatAmount = vat(amount)`,
 * so the guest owes [gross]. Fees and their waivers are never subject to VAT.
 */
data class FolioCharge(
    val id: String,
    val accommodationId: String,
    val folioId: String,
    val type: ChargeType,
    val description: String,
    val quantity: Int,
    val unitAmount: Long,
    val amount: Long,
    val vatPercent: Int?,
    val vatAmount: Long,
    val ref: ChargeRef?,
    val createdBy: BillingActorRef?,
    val createdAt: Instant,
    val updatedAt: Instant,
    /** The room this line belongs to, set once and never changed; settlement routing never changes sales attribution. */
    val originReservationId: String,
    /** The kind of money of the line, which with its room says which folio holds it. */
    val moneyKind: MoneyKind,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank() || folioId.isBlank()) invalid("Invalid folio charge")
        if (originReservationId.isBlank()) invalid("Invalid charge reservation origin")
        if (MoneyKind.of(type)?.let { it != moneyKind } == true) invalid("Invalid charge kind of money")
        if (quantity < 1) invalidField("quantity", "Quantity must be at least 1")
        if (description.isBlank() || description.length > BillingTextLimits.DESCRIPTION) invalidField("description", "Invalid description")
        if (amount !=
            exactAmount { Math.multiplyExact(quantity.toLong(), unitAmount) }
        ) {
            invalid("Charge amount must equal quantity × unit amount")
        }
        val signed =
            when (type) {
                ChargeType.DISCOUNT -> amount <= 0
                ChargeType.ADJUSTMENT -> amount != 0L
                else -> amount >= 0
            }
        if (!signed) invalidField("amount", "Amount has the wrong sign for a $type line")
        if (vatPercent != null && vatPercent !in 0..100) invalidField("vatPercent", "VAT percent must be 0-100")
        if (vatPercent != null && (!type.subjectToVat || ref?.type == ChargeRef.FEE_WAIVER)) {
            invalid("Fees and fee waivers are not subject to VAT")
        }
        if (vatAmount != Vat.of(amount, vatPercent)) invalid("Charge VAT must equal the rounded VAT of its amount")
    }

    /** What the guest owes for the line: `amount + vatAmount`. */
    val gross: Long get() = exactAmount { Math.addExact(amount, vatAmount) }

    /**
     * A service order that changed or was cancelled rewrites its own line at its [quantity] (a one-item part); a
     * cancelled order becomes 0.
     */
    fun reprice(
        amount: Long,
        description: String?,
        now: Instant,
        quantity: Int = 1,
    ): FolioCharge {
        if (type != ChargeType.SERVICE) invalid("Only service lines are repriced")
        if (quantity < 1 || amount % quantity != 0L) invalid("Charge amount must equal quantity × unit amount")
        return copy(
            description = optionalText(description, "description", BillingTextLimits.DESCRIPTION) ?: this.description,
            quantity = quantity,
            unitAmount = amount / quantity,
            amount = amount,
            vatAmount = Vat.of(amount, vatPercent),
            updatedAt = maxOf(now, updatedAt),
        )
    }

    companion object {
        /** A manual correction of the price: any non-zero pre-VAT amount with a mandatory reason, kept as the line description. */
        fun adjustment(
            id: String,
            folio: Folio,
            amount: Long,
            vatPercent: Int?,
            reason: String?,
            actor: BillingActorRef,
            now: Instant,
            originReservationId: String,
            moneyKind: MoneyKind,
        ): FolioCharge {
            if (amount == 0L) invalidField("amount", "An adjustment must not be 0")
            val text = requiredText(reason, "reason", BillingTextLimits.DESCRIPTION)
            return post(id, folio, ChargeType.ADJUSTMENT, text, 1, amount, vatPercent, null, actor, now, originReservationId, moneyKind)
        }

        fun post(
            id: String,
            folio: Folio,
            type: ChargeType,
            description: String?,
            quantity: Int,
            unitAmount: Long,
            vatPercent: Int?,
            ref: ChargeRef?,
            actor: BillingActorRef?,
            now: Instant,
            originReservationId: String,
            moneyKind: MoneyKind = MoneyKind.of(type) ?: MoneyKind.STAY,
        ): FolioCharge {
            val amount = exactAmount { Math.multiplyExact(quantity.toLong(), unitAmount) }
            return FolioCharge(
                id,
                folio.accommodationId,
                folio.id,
                type,
                requiredText(description, "description", BillingTextLimits.DESCRIPTION),
                quantity,
                unitAmount,
                amount,
                vatPercent,
                Vat.of(amount, vatPercent),
                ref,
                actor,
                now,
                now,
                originReservationId,
                moneyKind,
            )
        }
    }
}

/** VAT on a pre-VAT amount, rounded half-up; a negative amount carries `−vat(|amount|)` and a line not subject to VAT none. */
object Vat {
    fun of(
        amount: Long,
        percent: Int?,
    ): Long {
        if (percent == null || percent <= 0 || amount == 0L) return 0
        if (amount < 0) return -of(-amount, percent)
        return exactAmount { Math.addExact(Math.multiplyExact(amount, percent.toLong()), 50L) / 100 }
    }
}
