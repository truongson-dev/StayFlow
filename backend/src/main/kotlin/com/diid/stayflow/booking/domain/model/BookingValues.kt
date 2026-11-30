package com.diid.stayflow.booking.domain.model

import com.diid.stayflow.booking.domain.exception.invalidField
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/** Booking lifecycle of contract 03 §1. */
enum class BookingStatus {
    HOLD,
    CONFIRMED,
    CHECKED_IN,
    CHECKED_OUT,
    CANCELLED,
    NO_SHOW,
    ;

    /** Contract 03 §3: bookings and their dates, rooms and voucher change only before check-in. */
    val editable get() = this == HOLD || this == CONFIRMED

    /** Bookings in these states hold their assigned rooms for the stay window. */
    val holdsRooms get() = this == HOLD || this == CONFIRMED || this == CHECKED_IN

    companion object {
        fun parse(
            value: String,
            field: String,
        ): BookingStatus = entries.firstOrNull { it.name == value } ?: invalidField(field, "Unknown booking status")
    }
}

/** Same values as `guests.source`. */
enum class BookingSource {
    DIRECT,
    WALKIN,
    ZALO,
    FB,
    AGODA,
    BOOKING_COM,
    WEBSITE,
    OTA_OTHER,
    ;

    companion object {
        fun parse(
            value: String,
            field: String,
        ): BookingSource = entries.firstOrNull { it.name == value } ?: invalidField(field, "Unknown booking source")
    }
}

/**
 * How a room is priced. R5-24: the plan is a code, never folio text; a ROOM line is described by its room type and
 * each app names the plan and the nights in the reader's language.
 */
enum class RatePlan {
    HOUR,
    DAY,
    OVERNIGHT,
    ;

    companion object {
        fun parse(
            value: String,
            field: String,
        ): RatePlan = entries.firstOrNull { it.name == value } ?: invalidField(field, "Unknown rate plan")
    }
}

/**
 * One business date of a booking room's price as pricing quoted it, VND with seasons applied: one per night for DAY
 * and OVERNIGHT, the check-in date for HOUR. A room's dates sum to its `roomTotal`. [roomId] and [roomTypeId] name the
 * room that hosted a night slept before a room move (B39); null means the row's own room and type.
 */
data class PricedDate(
    val date: LocalDate,
    val amount: Long,
    val roomId: String? = null,
    val roomTypeId: String? = null,
) {
    /** The room type this date's night counts for in reports. */
    fun roomTypeOf(row: BookingRoom) = roomTypeId ?: row.roomTypeId

    companion object {
        /** One entry per date, amounts of the same date added up (keeping the room that hosted it), in date order. */
        fun merge(dates: List<PricedDate>): List<PricedDate> =
            dates
                .groupBy { it.date }
                .map { (date, same) ->
                    val host = same.firstOrNull { it.roomTypeId != null }
                    PricedDate(date, same.sumOf { it.amount }, host?.roomId, host?.roomTypeId)
                }.sortedBy { it.date }
    }
}

/** `PENDING` → `IN_HOUSE` → `CHECKED_OUT`, or `CANCELLED` by the desk, or `NO_SHOW` when the guest never arrived. */
enum class BookingRoomStatus {
    PENDING,
    IN_HOUSE,
    CHECKED_OUT,
    CANCELLED,
    NO_SHOW,
    ;

    /** A live row keeps its room; cancelled, no-show and checked-out rows release it. */
    val live get() = this == PENDING || this == IN_HOUSE

    /** A sold row: its price is on the folio. Cancelled and no-show rows owe at most their fee. */
    val charged get() = this == PENDING || this == IN_HOUSE || this == CHECKED_OUT
}

enum class AgeGroup {
    ADULT,
    CHILD,
}

/**
 * Who wrote a booking record: `OWNER` or `STAFF`; system jobs write without one. A `GUEST` (id = its reservation) only
 * requests its own checkout and never creates a booking.
 */
data class BookingActorRef(
    val type: String,
    val id: String,
) {
    init {
        if (type !in ACTOR_TYPES || id.isBlank()) invalidField("actor", "Bookings are written by an owner or staff member")
    }

    val guest get() = type == GUEST
    val staff get() = type == STAFF

    companion object {
        const val GUEST = "GUEST"
        const val STAFF = "STAFF"
        private val ACTOR_TYPES = setOf("OWNER", STAFF, GUEST)
    }
}

/** Booking's view of an accommodation: its business time zone and whether StayFlow is its PMS. */
data class BookingAccommodation(
    val id: String,
    val zone: ZoneId,
    val native: Boolean,
) {
    fun today(now: Instant): LocalDate = now.atZone(zone).toLocalDate()

    fun dateOf(instant: Instant): LocalDate = instant.atZone(zone).toLocalDate()

    fun startOf(date: LocalDate): Instant = date.atStartOfDay(zone).toInstant()

    /** The business date [instant] belongs to: before [closesAt] in the morning it is still the previous date's. */
    fun businessDate(
        instant: Instant,
        closesAt: LocalTime,
    ): LocalDate =
        instant
            .atZone(zone)
            .toLocalDateTime()
            .minusSeconds(closesAt.toSecondOfDay().toLong())
            .toLocalDate()

    /** When business date [date] closes: [closesAt] the next morning. */
    fun businessDayClose(
        date: LocalDate,
        closesAt: LocalTime,
    ): Instant =
        date
            .plusDays(1)
            .atTime(closesAt)
            .atZone(zone)
            .toInstant()
}

/**
 * Policy `booking.hold` (Q5/Q20) and the accommodation's business-day close
 * (`finance.cash_shift_mode.businessDayClosesAt`, the next morning) that ends a business date.
 */
data class BookingHoldPolicy(
    val holdMinutes: Int,
    val businessDayClosesAt: LocalTime,
) {
    /** When the business date of [postedAt] closes: a no-show posted then can be reinstated until this instant. */
    fun reinstateClosesAt(
        postedAt: Instant,
        accommodation: BookingAccommodation,
    ): Instant = accommodation.businessDayClose(accommodation.businessDate(postedAt, businessDayClosesAt), businessDayClosesAt)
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
