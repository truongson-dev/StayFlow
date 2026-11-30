package com.diid.stayflow.finance.domain.model

import com.diid.stayflow.finance.domain.exception.invalidField
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/** Who wrote a finance record; system writes from other contexts carry the caller's actor when one exists. */
data class FinanceActorRef(
    val type: String,
    val id: String,
) {
    init {
        if (type.isBlank() || id.isBlank()) invalidField("actor", "Actor is required")
    }
}

/** `finance.cash_shift_mode` policy value. */
enum class CashShiftMode {
    OFF,
    DAILY,
    HANDOVER,
    ;

    companion object {
        fun of(value: String): CashShiftMode =
            entries.firstOrNull { it.name == value } ?: throw IllegalStateException("Unknown cash shift mode")
    }
}

/**
 * The accommodation's cash shift setting: the shift [mode] and the time of the next morning at which a business date's
 * cash day closes. Night staff keep working the shift they opened past midnight until then, as a business day closing
 * offset does in Mews and the end-of-day roll does in OPERA.
 */
data class CashShiftSettings(
    val mode: CashShiftMode,
    val businessDayClosesAt: LocalTime,
) {
    /** The business date whose cash day is still running at [now]: before [businessDayClosesAt] it is yesterday's. */
    fun cashDate(
        accommodation: FinanceAccommodation,
        now: Instant,
    ): LocalDate =
        now
            .atZone(accommodation.zone)
            .toLocalDateTime()
            .minusSeconds(businessDayClosesAt.toSecondOfDay().toLong())
            .toLocalDate()

    /**
     * The first instant at which the business day [date] can be closed: its cash day has then run to [businessDayClosesAt]
     * the next morning, so [cashDate] reaches the following date. It is also the cut-off of the closing checklist.
     */
    fun closableFrom(
        date: LocalDate,
        accommodation: FinanceAccommodation,
    ): Instant =
        date
            .plusDays(1)
            .atTime(businessDayClosesAt)
            .atZone(accommodation.zone)
            .toInstant()
}

/** Shared by payments, cash entries and settlements; only CASH moves the drawer. */
enum class PaymentMethod {
    CASH,
    CARD,
    BANK_TRANSFER,
    EWALLET,
    OTA_COLLECT,
    ;

    companion object {
        fun parse(
            value: String,
            field: String = "method",
        ): PaymentMethod = entries.firstOrNull { it.name == value } ?: invalidField(field, "Unknown payment method")
    }
}

internal fun <E : Enum<E>> parseEnum(
    entries: List<E>,
    value: String,
    field: String,
): E = entries.firstOrNull { it.name == value } ?: invalidField(field, "Unknown $field")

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

/** Free-text limits of finance records. */
object FinanceTextLimits {
    const val NOTE = 500
    const val REASON = 500
    const val REFERENCE = 120
    const val PARTY_NAME = 160
    const val CONTACT_NAME = 160
    const val CONTACT_PHONE = 40
    const val CONTACT_EMAIL = 254
}

/** Finance's view of an accommodation: its business time zone and whether StayFlow is its PMS. */
data class FinanceAccommodation(
    val id: String,
    val zone: ZoneId,
    val native: Boolean,
) {
    fun today(now: Instant): LocalDate = now.atZone(zone).toLocalDate()
}
