package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.domain.model.RoomTypeRate
import com.diid.stayflow.pricing.domain.model.SeasonalPriceRule
import com.diid.stayflow.pricing.domain.model.Voucher

internal fun RoomTypeRate.auditSnapshot(): Map<String, Any?> =
    mapOf(
        "priceDay" to prices.priceDay,
        "priceFirstHour" to prices.priceFirstHour,
        "priceExtraHour" to prices.priceExtraHour,
        "priceOvernight" to prices.priceOvernight,
    )

internal fun SeasonalPriceRule.auditSnapshot(): Map<String, Any?> =
    mapOf(
        "name" to name,
        "roomTypeId" to roomTypeId,
        "fromDate" to fromDate.toString(),
        "toDate" to toDate.toString(),
        "deltaPct" to deltaPct,
        "isActive" to isActive,
    )

internal fun Voucher.auditSnapshot(): Map<String, Any?> =
    mapOf(
        "code" to code,
        "type" to terms.type.name,
        "value" to terms.value,
        "maxDiscount" to terms.maxDiscount,
        "minSpend" to terms.minSpend,
        "validFrom" to terms.validFrom?.toString(),
        "validTo" to terms.validTo?.toString(),
        "quota" to terms.quota,
        "isActive" to terms.isActive,
    )
