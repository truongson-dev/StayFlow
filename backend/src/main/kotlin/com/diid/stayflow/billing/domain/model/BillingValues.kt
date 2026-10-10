package com.diid.stayflow.billing.domain.model

import com.diid.stayflow.billing.domain.exception.invalidField
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** Who wrote a billing record; system writes carry the caller's actor when one exists. */
data class BillingActorRef(
    val type: String,
    val id: String,
) {
    init {
        if (type.isBlank() || id.isBlank()) invalidField("actor", "Actor is required")
    }

    companion object {
        /** The author of a booking closure's money, or of its return, when no person is behind it. */
        val CLOSURE = BillingActorRef("SYSTEM", "booking-closure")
    }
}

/** Billing's view of an accommodation: its business time zone and whether StayFlow is its PMS. */
data class BillingAccommodation(
    val id: String,
    val zone: ZoneId,
    val native: Boolean,
) {
    fun today(now: Instant): LocalDate = now.atZone(zone).toLocalDate()

    fun startOf(date: LocalDate): Instant = date.atStartOfDay(zone).toInstant()
}

/** Booking lifecycle of contract 03 §1, as billing reads it through the booking context. */
enum class BillingAccountStatus {
    HOLD,
    CONFIRMED,
    CHECKED_IN,
    CHECKED_OUT,
    CANCELLED,
    NO_SHOW,
}

/** [channel] names the OTA a booking came from (`Agoda`, `Booking.com`, `OTA`); null for every other source. */
data class BillingAccount(
    val id: String,
    val code: String,
    val status: BillingAccountStatus,
    val channel: String? = null,
    val bookingId: String? = id,
    val settleAfterDeparture: Boolean = false,
)

/**
 * How money reaches the folio. [onAccount] methods bring none to the desk: the folio is settled by a finance
 * receivable instead of a cash book line — OTA_COLLECT against the OTA that collected from the guest, DIRECT_BILL
 * (the "Chuyển công nợ" transfer of the remaining balance) against the debtor the desk names.
 */
enum class PaymentMethod {
    CASH,
    CARD,
    BANK_TRANSFER,
    EWALLET,
    OTA_COLLECT,
    DIRECT_BILL,
    ;

    val onAccount: Boolean get() = this == OTA_COLLECT || this == DIRECT_BILL

    companion object {
        fun parse(value: String): PaymentMethod =
            entries.firstOrNull { it.name == value } ?: invalidField("method", "Unknown payment method")
    }
}

/**
 * The VAT of one checkout EXTRA line (CO-02), as booking's checkout records it: [HOTEL_RATE] the accommodation's
 * `tax.vat`; [FULL_RATE] the standard [STANDARD_PERCENT] while VAT is on, for goods under special consumption tax that
 * the 2025–2026 reduction to 8 % leaves out (NQ 204/2025/QH15, NĐ 174/2025/NĐ-CP); [NONE] no VAT (KCT, null percent), for
 * compensation of damage or loss (TT 219/2013 Art. 5.2).
 */
enum class ExtraVat {
    HOTEL_RATE,
    FULL_RATE,
    NONE,
    ;

    /** The line's VAT percent given the accommodation's [hotelPercent] (0 while VAT is off); null is KCT. */
    fun percent(hotelPercent: Int): Int? =
        when (this) {
            HOTEL_RATE -> hotelPercent
            FULL_RATE -> if (hotelPercent == 0) 0 else STANDARD_PERCENT
            NONE -> null
        }

    companion object {
        /** Luật Thuế GTGT 48/2024/QH15 Art. 9. */
        const val STANDARD_PERCENT = 10

        fun parse(
            value: String,
            field: String,
        ): ExtraVat = entries.firstOrNull { it.name == value } ?: invalidField(field, "Unknown VAT treatment")
    }
}

/** Cash book group finance files a payment under: before check-in a deposit, after it (or after cancellation) a room payment. */
enum class CashPurpose {
    DEPOSIT,
    ROOM_PAYMENT,
    REFUND,
}

internal fun optionalText(
    value: String?,
    field: String,
    max: Int,
): String? {
    val text = value?.trim()?.takeIf { it.isNotEmpty() } ?: return null
    if (text.length > max) invalidField(field, "$field is too long")
    return text
}

internal fun requiredText(
    value: String?,
    field: String,
    max: Int,
): String = optionalText(value, field, max) ?: invalidField(field, "$field is required")

/** Whole-VND arithmetic; an overflow is reported as an invalid amount instead of wrapping. */
internal fun exactAmount(block: () -> Long): Long =
    try {
        block()
    } catch (overflow: ArithmeticException) {
        invalidField("amount", "Amount is out of range")
    }

/** Free-text limits of billing records (charge descriptions follow the `folio_charges` check). */
object BillingTextLimits {
    const val DESCRIPTION = 300
    const val NOTE = 500
    const val REFERENCE = 120
    const val REF = 120

    /** The debtor of a receivable, as finance stores it. */
    const val PARTY_NAME = 160
}
