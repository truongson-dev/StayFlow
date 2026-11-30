package com.diid.stayflow.inventory.domain.model

import com.diid.stayflow.inventory.domain.exception.invalidField
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** Who wrote an inventory record. */
data class InventoryActorRef(
    val type: String,
    val id: String,
) {
    init {
        if (type.isBlank() || id.isBlank()) invalidField("actor", "Actor is required")
    }
}

/** FRONT holds what is sold to guests (catalog items); INTERNAL holds consumables the hotel uses itself. */
enum class InventoryStore {
    FRONT,
    INTERNAL,
}

/** Inventory's view of an accommodation: its business time zone and whether StayFlow is its PMS. */
data class InventoryAccommodation(
    val id: String,
    val zone: ZoneId,
    val native: Boolean,
) {
    fun today(now: Instant): LocalDate = now.atZone(zone).toLocalDate()

    fun startOf(date: LocalDate): Instant = date.atStartOfDay(zone).toInstant()
}

/** Booking lifecycle of contract 03 §1, as inventory reads it through the booking context. */
enum class BookingStatus {
    HOLD,
    CONFIRMED,
    CHECKED_IN,
    CHECKED_OUT,
    CANCELLED,
    NO_SHOW,
}

data class InventoryBooking(
    val id: String,
    val code: String,
    val status: BookingStatus,
)

/** How a walk-in guest paid a served order; the same methods as a folio payment. */
enum class PaymentMethod {
    CASH,
    CARD,
    BANK_TRANSFER,
    EWALLET,
    OTA_COLLECT,
}

/** Page window of every list: `page ≥ 0`, `size` 1–100. */
data class InventoryPage(
    val page: Int,
    val size: Int,
) {
    init {
        if (page < 0) invalidField("page", "page must be 0 or more")
        if (size !in 1..100) invalidField("size", "size must be between 1 and 100")
    }

    val offset: Long get() = page.toLong() * size
}

/** One page of records; [hasNext] is known by reading one row past the page. */
data class InventorySlice<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
) {
    fun <R> map(transform: (T) -> R) = InventorySlice(items.map(transform), page, size, hasNext)

    companion object {
        fun <T> of(
            rows: List<T>,
            window: InventoryPage,
        ) = InventorySlice(rows.take(window.size), window.page, window.size, rows.size > window.size)
    }
}

fun <E : Enum<E>> parseEnum(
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

/** Whole-VND arithmetic; an overflow is reported as an invalid amount instead of wrapping. */
internal fun exactAmount(
    field: String,
    block: () -> Long,
): Long =
    try {
        block()
    } catch (overflow: ArithmeticException) {
        invalidField(field, "$field is out of range")
    }

/** Free-text limits; names and contact fields follow the table checks of the baseline. */
object InventoryTextLimits {
    const val NAME = 160
    const val PHONE = 40
    const val EMAIL = 254
    const val TAX_CODE = 40
    const val ADDRESS = 300
    const val UNIT = 40
    const val NOTE = 500
    const val REASON = 500
    const val QUERY = 100
}

/** Size limits of one document or order, so a single request cannot lock the whole catalog. */
object InventoryLimits {
    const val LINES = 200
    const val ORDER_ITEMS = 100
}

/** Client retry key of a walk-in payment; the fingerprint binds the key to one request body. */
data class InventoryIdempotency(
    val key: String,
    val fingerprint: String,
) {
    init {
        if (key.isBlank() || key.length > MAX_KEY) invalidField(HEADER, "$HEADER must be 1-$MAX_KEY characters")
    }

    companion object {
        const val HEADER = "Idempotency-Key"
        const val MAX_KEY = 200
    }
}
