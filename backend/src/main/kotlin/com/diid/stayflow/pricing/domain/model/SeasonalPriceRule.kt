package com.diid.stayflow.pricing.domain.model

import com.diid.stayflow.pricing.domain.exception.invalid
import java.time.Instant
import java.time.LocalDate

/** A percentage uplift (or discount) over business dates, for one room type or, with a null type, for all. */
class SeasonalPriceRule private constructor(
    val id: String,
    val accommodationId: String,
    val name: String,
    val roomTypeId: String?,
    val fromDate: LocalDate,
    val toDate: LocalDate,
    val deltaPct: Int,
    val isActive: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        if (name.length !in 2..120) invalid("name must be 2 to 120 characters", "name")
        if (roomTypeId != null && roomTypeId.isBlank()) invalid("roomTypeId must not be blank", "roomTypeId")
        if (toDate < fromDate) invalid("toDate must not be before fromDate", "toDate")
        if (deltaPct !in MIN_DELTA_PCT..MAX_DELTA_PCT) invalid("deltaPct must be between $MIN_DELTA_PCT and $MAX_DELTA_PCT", "deltaPct")
    }

    /** Active, matching type, and [date] (one priced business date of a stay) lies within [fromDate, toDate]. */
    fun covers(
        roomTypeId: String,
        date: LocalDate,
    ) = isActive && (this.roomTypeId == null || this.roomTypeId == roomTypeId) && date in fromDate..toDate

    fun revise(
        name: String,
        roomTypeId: String?,
        fromDate: LocalDate,
        toDate: LocalDate,
        deltaPct: Int,
        isActive: Boolean,
        now: Instant,
    ) = SeasonalPriceRule(id, accommodationId, name.trim(), roomTypeId, fromDate, toDate, deltaPct, isActive, createdAt, now)

    companion object {
        const val MIN_DELTA_PCT = -90
        const val MAX_DELTA_PCT = 500

        fun create(
            id: String,
            accommodationId: String,
            name: String,
            roomTypeId: String?,
            fromDate: LocalDate,
            toDate: LocalDate,
            deltaPct: Int,
            isActive: Boolean,
            now: Instant,
        ) = SeasonalPriceRule(id, accommodationId, name.trim(), roomTypeId, fromDate, toDate, deltaPct, isActive, now, now)

        fun rehydrate(
            id: String,
            accommodationId: String,
            name: String,
            roomTypeId: String?,
            fromDate: LocalDate,
            toDate: LocalDate,
            deltaPct: Int,
            isActive: Boolean,
            createdAt: Instant,
            updatedAt: Instant,
        ) = SeasonalPriceRule(id, accommodationId, name, roomTypeId, fromDate, toDate, deltaPct, isActive, createdAt, updatedAt)
    }
}
