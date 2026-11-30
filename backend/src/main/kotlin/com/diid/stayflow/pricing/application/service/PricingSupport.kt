package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.command.PricingActor
import com.diid.stayflow.pricing.application.command.PricingChange
import com.diid.stayflow.pricing.application.port.outbound.PricingAuthorization
import com.diid.stayflow.pricing.application.query.PricingPageQuery
import com.diid.stayflow.pricing.application.result.PricedDateResult
import com.diid.stayflow.pricing.application.result.PricingOperationException
import com.diid.stayflow.pricing.application.result.PricingOperationFailureKind
import com.diid.stayflow.pricing.application.result.PricingPage
import com.diid.stayflow.pricing.application.result.RoomQuoteResult
import com.diid.stayflow.pricing.application.result.RoomRateResult
import com.diid.stayflow.pricing.application.result.RoomTypeRateResult
import com.diid.stayflow.pricing.application.result.SeasonResult
import com.diid.stayflow.pricing.application.result.StayQuoteResult
import com.diid.stayflow.pricing.application.result.VoucherResult
import com.diid.stayflow.pricing.domain.exception.PricingFailure
import com.diid.stayflow.pricing.domain.exception.invalid
import com.diid.stayflow.pricing.domain.model.PricingRoomType
import com.diid.stayflow.pricing.domain.model.RatePlan
import com.diid.stayflow.pricing.domain.model.RoomTypeRate
import com.diid.stayflow.pricing.domain.model.SeasonalPriceRule
import com.diid.stayflow.pricing.domain.model.StayQuote
import com.diid.stayflow.pricing.domain.model.Voucher
import com.diid.stayflow.pricing.domain.model.VoucherType
import com.diid.stayflow.pricing.domain.service.PricingArithmetic

/** Domain failures leave the context only as the public [PricingOperationException]. */
internal fun <T> pricingOperation(block: () -> T): T =
    try {
        block()
    } catch (failure: PricingFailure) {
        throw PricingOperationException(
            failure.code,
            PricingOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    }

class PricingAccess(
    private val authorization: PricingAuthorization,
) {
    /** Booking readers retain their existing preview. Independent reception additionally needs financial visibility. */
    fun requireStayPreview(
        actor: PricingActor,
        accommodationId: String,
    ) {
        requireScope(accommodationId)
        if (authorization.allows(actor, accommodationId, "booking.booking.read")) return
        authorization.require(actor, accommodationId, "booking.stay.check_in")
        authorization.require(actor, accommodationId, "billing.folio.read")
    }

    fun require(
        actor: PricingActor,
        accommodationId: String,
        permission: String,
    ) {
        requireScope(accommodationId)
        authorization.require(actor, accommodationId, permission)
    }
}

internal fun requireScope(accommodationId: String) {
    if (accommodationId.isBlank()) invalid("accommodationId is required", "accommodationId")
}

internal fun requireId(
    value: String,
    field: String,
) {
    if (value.isBlank()) invalid("$field is required", field)
}

/** Rows [offset, offset + size], one extra to learn whether a next page exists. */
internal data class PricingSlice(
    val page: Int,
    val size: Int,
) {
    val offset: Int get() = page * size
    val probe: Int get() = size + 1

    fun <T, R> page(
        rows: List<T>,
        map: (T) -> R,
    ) = PricingPage(rows.take(size).map(map), page, size, rows.size > size)

    companion object {
        fun of(query: PricingPageQuery): PricingSlice {
            if (query.page < 0 || query.page.toLong() * query.size > Int.MAX_VALUE) invalid("page must be 0 or more", "page")
            if (query.size !in 1..100) invalid("size must be between 1 and 100", "size")
            return PricingSlice(query.page, query.size)
        }
    }
}

/** The sent value (possibly null) of a PATCH field, or [current] when the field was absent. */
internal fun <T> PricingChange<T>?.orCurrent(current: T): T = if (this == null) current else value

internal fun ratePlan(value: String?): RatePlan? =
    value?.let { plan ->
        RatePlan.entries.firstOrNull { it.name == plan } ?: invalid("ratePlan must be HOUR, DAY or OVERNIGHT", "ratePlan")
    }

internal fun voucherType(value: String): VoucherType =
    VoucherType.entries.firstOrNull { it.name == value } ?: invalid("type must be PERCENT or FIXED", "type")

internal fun RoomTypeRate?.result(type: PricingRoomType) =
    RoomTypeRateResult(
        type.id,
        type.code,
        type.name,
        type.isActive,
        this?.let {
            RoomRateResult(it.prices.priceDay, it.prices.priceFirstHour, it.prices.priceExtraHour, it.prices.priceOvernight, it.updatedAt)
        },
    )

internal fun SeasonalPriceRule.result() = SeasonResult(id, name, roomTypeId, fromDate, toDate, deltaPct, isActive, createdAt, updatedAt)

internal fun Voucher.result() =
    VoucherResult(
        id,
        code,
        terms.type.name,
        terms.value,
        terms.maxDiscount,
        terms.minSpend,
        terms.validFrom,
        terms.validTo,
        terms.quota,
        usedCount,
        terms.isActive,
        version,
        createdAt,
        updatedAt,
    )

internal fun StayQuote.result() =
    StayQuoteResult(
        rooms.map { room ->
            RoomQuoteResult(
                room.roomTypeId,
                room.ratePlan.name,
                room.nights,
                room.hours,
                room.baseAmount,
                room.seasonPct,
                room.roomTotal,
                room.dates.map { PricedDateResult(it.date, it.seasonPct, it.amount) },
            )
        },
        nights,
        hours,
        subtotal,
        discount,
        total,
        voucherCode,
        vatPercent,
        vat,
        PricingArithmetic.plus(total, vat),
    )
