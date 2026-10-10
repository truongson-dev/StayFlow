package com.diid.stayflow.pricing.domain.model

import com.diid.stayflow.pricing.domain.exception.invalid
import java.time.Instant

/** Money bound shared by every pricing amount (VND); it keeps stay arithmetic far from Long overflow. */
const val MAX_PRICING_AMOUNT = 100_000_000_000L

internal fun requireAmount(
    value: Long,
    field: String,
    min: Long = 0,
) {
    if (value !in min..MAX_PRICING_AMOUNT) invalid("$field must be between $min and $MAX_PRICING_AMOUNT", field)
}

/** The four sale prices of one room type, VND before VAT. */
data class RoomRatePrices(
    val priceDay: Long,
    val priceFirstHour: Long,
    val priceExtraHour: Long,
    val priceOvernight: Long,
) {
    init {
        requireAmount(priceDay, "priceDay")
        requireAmount(priceFirstHour, "priceFirstHour")
        requireAmount(priceExtraHour, "priceExtraHour")
        requireAmount(priceOvernight, "priceOvernight")
    }
}

class RoomTypeRate private constructor(
    val id: String,
    val accommodationId: String,
    val roomTypeId: String,
    val prices: RoomRatePrices,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    fun reprice(
        prices: RoomRatePrices,
        now: Instant,
    ) = RoomTypeRate(id, accommodationId, roomTypeId, prices, createdAt, now)

    companion object {
        fun create(
            id: String,
            accommodationId: String,
            roomTypeId: String,
            prices: RoomRatePrices,
            now: Instant,
        ) = RoomTypeRate(id, accommodationId, roomTypeId, prices, now, now)

        fun rehydrate(
            id: String,
            accommodationId: String,
            roomTypeId: String,
            prices: RoomRatePrices,
            createdAt: Instant,
            updatedAt: Instant,
        ) = RoomTypeRate(id, accommodationId, roomTypeId, prices, createdAt, updatedAt)
    }
}

/** Room type facts owned by Property; pricing only reads them. */
data class PricingRoomType(
    val id: String,
    val code: String,
    val name: String,
    val isActive: Boolean,
)
